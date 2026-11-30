@file:OptIn(kotlin.time.ExperimentalTime::class)

package cat.mulassa.games.session

import io.github.jan.supabase.auth.Auth
import io.github.jan.supabase.auth.OtpType
import io.github.jan.supabase.auth.OtpVerifyResult
import io.github.jan.supabase.auth.SignOutScope
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.auth.minimalConfig
import io.github.jan.supabase.auth.providers.builtin.OTP
import io.github.jan.supabase.auth.user.UserSession
import io.github.jan.supabase.createSupabaseClient
import io.github.jan.supabase.exceptions.RestException
import io.github.jan.supabase.logging.LogLevel
import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.engine.okhttp.OkHttp
import io.ktor.client.statement.bodyAsText
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.coroutines.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import java.io.IOException

internal class Unavailable(val status: Int? = null) : Exception("Session unavailable")
internal class Storage : Exception("Session write failed")
internal class Superseded : Exception("Account changed")
internal class AuthRejected(val status: Int, val code: String? = null) : Exception("Authentication rejected")
internal class Snapshot(val userId: String, val token: String, val anonymous: Boolean,
                        val email: String, val generation: Int)

@Serializable
private data class Record(val session: UserSession? = null, val generation: Int = 0,
                          val migrationDone: Boolean = false, val gone: Set<String> = emptySet())

@Serializable
private class LegacyPair(val accessToken: String, val refreshToken: String)

internal class AccountState(val snapshot: Snapshot?, val generation: Int, val gone: List<String>)

internal class SessionOwner(private val url: String, private val key: String, private val store: SecureStore,
                            private val nowSeconds: () -> Long = { System.currentTimeMillis() / 1000 },
                            engine: HttpClientEngine? = null) {
    private val rejectionCodes = setOf("refresh_token_not_found", "refresh_token_already_used",
        "session_not_found", "session_expired", "user_not_found", "user_banned")
    private val transport = engine ?: OkHttp.create { config { retryOnConnectionFailure(false) } }

    // The SDK mutates its active session on signup and verification. Isolate each request.
    private suspend fun <T> withAuth(session: UserSession? = null, block: suspend (Auth) -> T): T {
        val client = createSupabaseClient(url, key) {
            httpEngine = transport
            defaultLogLevel = LogLevel.NONE
            install(Auth) { minimalConfig() }
        }
        try {
            session?.let { client.auth.importSession(it, autoRefresh = false) }
            return block(client.auth)
        } finally { client.close() }
    }
    private val mutex = Mutex()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val json = Json { encodeDefaults = true; ignoreUnknownKeys = true }
    private var migration: Deferred<Snapshot?>? = null
    private var flight: Deferred<String?>? = null
    private var lostRecord = false

    suspend fun unrecoverable() = mutex.withLock {
        record // Retry a previously unavailable read.
        lostRecord
    }

    private var cached: Record? = loadRecord()
    private var record: Record
        get() = cached ?: (loadRecord() ?: throw Unavailable()).also { cached = it }
        set(value) { cached = value }

    private fun UserSession.valid() =
        !user?.id.isNullOrBlank() && accessToken.isNotBlank() && refreshToken.isNotBlank()

    private fun loadRecord(): Record? {
        return try {
            val stored = store.read("owner") ?: return Record()
            val restored = json.decodeFromString<Record>(stored)
            restored.session?.let {
                if (it.accessToken.isBlank() || it.refreshToken.isBlank()) return null
                if (it.user?.id.isNullOrBlank()) throw Unrecoverable()
            }
            restored
        } catch (_: Unrecoverable) {
            lostRecord = true
            Record()
        } catch (_: SerializationException) {
            lostRecord = true
            Record()
        } catch (_: IOException) {
            null // Retry on next access, before allowing any mutation.
        }
    }

    private fun write(key: String, value: String?) {
        try {
            try { store.write(key, value) }
            catch (_: LostKey) {
                store.replaceLostKey()
                store.write(key, value)
            }
        } catch (_: IOException) { throw Storage() }
    }

    private fun commit(next: Record) {
        if (next.session?.valid() == false) throw Unavailable()
        write("owner", json.encodeToString(next))
        record = next
    }

    private fun Record.snapshot(): Snapshot? {
        val s = session ?: return null
        val user = s.user ?: throw Unavailable()
        return Snapshot(user.id, s.accessToken, user.isAnonymous == true,
            user.email.takeIf { user.emailConfirmedAt != null }.orEmpty(), generation)
    }

    // One committed revision for the page's bootstrap and account notifications.
    suspend fun accountState() = mutex.withLock {
        val current = record
        AccountState(current.snapshot(), current.generation, current.gone.toList())
    }

    suspend fun snapshot() = mutex.withLock { record.snapshot() }

    suspend fun migrationDone() = mutex.withLock { record.migrationDone }

    suspend fun finishEmptyImport() = mutex.withLock {
        if (!record.migrationDone) finishMigration(null)
    }

    suspend fun generation() = mutex.withLock { record.generation }

    private suspend fun rotate(token: String): UserSession? = try {
        withAuth { it.refreshSession(token) }.also { if (!it.valid()) throw Unavailable() }
    } catch (e: RestException) {
        val body = try { json.parseToJsonElement(e.response.bodyAsText()) as? JsonObject }
            catch (_: SerializationException) { null }
        val code = (body?.get("code") as? JsonPrimitive)?.takeIf { it.isString }?.content
            ?: (body?.get("error_code") as? JsonPrimitive)?.content
        if (e.statusCode in setOf(400, 401, 403) && (code in rejectionCodes ||
                (body?.get("error") as? JsonPrimitive)?.content == "invalid_grant")) null
        else throw Unavailable()
    } catch (e: CancellationException) { throw e }
    catch (_: Exception) { throw Unavailable() }

    suspend fun token(fresh: Boolean = false, generation: Int? = null): String? {
        val job = mutex.withLock {
            val initial = record
            if (generation != null && initial.generation != generation) throw Superseded()
            val session = initial.session ?: return null
            flight?.takeIf { it.isActive }?.let { return@withLock it }
            if (!fresh && session.expiresAt.epochSeconds - nowSeconds() > 60) return session.accessToken
            scope.async {
                refresh(session, initial.generation)
            }.also { flight = it }
        }
        return job.await()
    }

    private suspend fun <T> rotateAndFinish(token: String, release: (Job) -> Unit,
                                            finish: (Result<UserSession?>) -> T): T {
        val job = currentCoroutineContext().job
        val result = runCatching { rotate(token) }
        return withContext(NonCancellable) {
            mutex.withLock {
                try {
                    job.ensureActive()
                    val failure = result.exceptionOrNull()
                    if (failure != null && failure !is Unavailable) throw failure
                    finish(result)
                } finally { release(job) }
            }
        }
    }

    private suspend fun refresh(session: UserSession, generation: Int): String? =
        rotateAndFinish(session.refreshToken, { if (flight === it) flight = null }) { result ->
            val current = record
            if (current.generation != generation || current.session?.refreshToken != session.refreshToken) {
                return@rotateAndFinish current.session?.accessToken
            }
            val rotated = result.getOrThrow()
            if (rotated == null) {
                commit(current.copy(session = null, generation = generation + 1,
                    gone = current.gone + requireNotNull(session.user).id))
                return@rotateAndFinish null
            }
            if (rotated.user?.id != session.user?.id) throw Unavailable()
            // An email update can complete while the refresh request is in flight.
            val refreshed = if (current.session === session) rotated else rotated.copy(user = current.session.user)
            commit(current.copy(session = refreshed))
            refreshed.accessToken
        }

    private suspend fun <T> request(block: suspend () -> T): T = try { block() }
    catch (e: CancellationException) { throw e }
    catch (e: AuthRejected) { throw e }
    // the owner's own outcomes (a rotation the device could not save, an account switch) stay what they are, as on iOS
    catch (e: Storage) { throw e }
    catch (e: Superseded) { throw e }
    catch (e: RestException) {
        if (e.statusCode !in 400..499) throw Unavailable(e.statusCode)
        val body = runCatching { json.parseToJsonElement(e.response.bodyAsText()) as? JsonObject }.getOrNull()
        val code = (body?.get("error_code") as? JsonPrimitive)?.content
            ?: (body?.get("code") as? JsonPrimitive)?.takeIf { it.isString }?.content
        throw AuthRejected(e.statusCode, code)
    }
    catch (_: Exception) { throw Unavailable() }

    private suspend fun <T, R> operation(initial: Record, call: suspend () -> T, finish: (Record, T) -> R): R {
        val result = try { Result.success(request(call)) }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) { Result.failure(e) }
        return mutex.withLock {
            if (record.generation != initial.generation) throw Superseded()
            finish(record, result.getOrThrow())
        }
    }

    private fun accept(current: Record, session: UserSession, bump: Boolean): Snapshot {
        val next = current.copy(session = session, migrationDone = true, generation = current.generation + if (bump) 1 else 0)
        val result = next.snapshot() ?: throw Unavailable()
        commit(next)
        flight = null
        return result
    }

    suspend fun signInAnonymously(captchaToken: String): Snapshot = operation(mutex.withLock { record }, {
        withAuth { auth ->
            auth.signInAnonymously(captchaToken = captchaToken)
            auth.currentSessionOrNull() ?: throw Unavailable()
        }
    }) { current, session -> accept(current, session, true) }

    // `create`: the Perfil's email-first «Crea el perfil» (F6) makes the user when the address has none; the session waits for the code
    suspend fun sendSignInCode(email: String, captchaToken: String, create: Boolean = false) = operation(mutex.withLock { record }, {
        withAuth { auth ->
            auth.signInWith(OTP) {
                this.email = email
                this.captchaToken = captchaToken
                createUser = create
            }
        }
    }) { _, _ -> Unit }

    suspend fun stillGuest(previous: Snapshot): Boolean = request {
        val user = withAuth { it.retrieveUser(previous.token) }
        user.id == previous.userId && user.isAnonymous == true
    }

    suspend fun changeEmail(email: String) {
        val start = generation()
        token(false, start)
        val initial = mutex.withLock {
            if (record.generation != start) throw Superseded()
            record
        }
        val session = initial.session ?: throw AuthRejected(401)
        operation(initial, {
            withAuth(session) { it.updateUser(updateCurrentUser = false) { this.email = email } }
        }) { current, user ->
            if (user.id != session.user?.id) throw Unavailable()
            commit(current.copy(session = current.session!!.copy(user = user)))
        }
    }

    suspend fun verifyCode(email: String, code: String, type: OtpType.Email): Snapshot {
        require(type == OtpType.Email.EMAIL || type == OtpType.Email.EMAIL_CHANGE)
        val initial = mutex.withLock { record }
        return operation(initial, {
            withAuth { auth ->
                when (val result = auth.verifyEmailOtp(type, email, code)) {
                    is OtpVerifyResult.Authenticated -> result.session to null
                    OtpVerifyResult.VerifiedNoSession -> {
                        if (type == OtpType.Email.EMAIL || initial.session == null) throw AuthRejected(400)
                        val bearer = token(false, initial.generation)
                        if (generation() != initial.generation) throw Superseded()
                        null to auth.retrieveUser(bearer ?: throw Unavailable())
                    }
                }
            }
        }) { current, (session, user) ->
            if (session != null) accept(current, session, session.user?.id != current.session?.user?.id)
            else {
                if (user == null || user.id != current.session?.user?.id) throw Unavailable()
                commit(current.copy(session = current.session.copy(user = user)))
                record.snapshot()!!
            }
        }
    }

    suspend fun signOut() {
        val session = mutex.withLock {
            val current = record
            commit(current.copy(session = null, generation = current.generation + 1, migrationDone = true))
            flight = null
            current.session
        } ?: return
        scope.launch {
            try { request { withAuth(session) { it.signOut(SignOutScope.LOCAL) } } }
            catch (_: Unavailable) { /* The durable logout already succeeded. */ }
            catch (_: AuthRejected) {}
        }
    }

    suspend fun importLegacy(accessToken: String, refreshToken: String) =
        migrate(LegacyPair(accessToken, refreshToken))

    suspend fun resumeLegacyImport() = migrate(null)

    private suspend fun migrate(input: LegacyPair?): Snapshot? {
        val job = mutex.withLock {
            val current = record
            if (current.migrationDone) return current.snapshot()
            migration?.takeIf { it.isActive }?.let { return@withLock it }
            val staged = try {
                store.read("legacy-staged")?.let { json.decodeFromString<LegacyPair>(it) }
            } catch (_: Unrecoverable) {
                return finishMigration(null)
            } catch (_: SerializationException) {
                return finishMigration(null)
            } catch (_: IOException) { throw Storage() }
            val pair = staged ?: input ?: return current.snapshot()
            if (staged == null) write("legacy-staged", json.encodeToString(pair))
            scope.async {
                rotateAndFinish(pair.refreshToken, { if (migration === it) migration = null }) { result ->
                    if (record.generation != current.generation || record.migrationDone) throw Superseded()
                    finishMigration(result.getOrThrow())
                }
            }.also { migration = it }
        }
        return job.await()
    }

    private fun finishMigration(session: UserSession?): Snapshot? {
        commit(record.copy(session = session, migrationDone = true, generation = record.generation + 1))
        flight = null
        if (session == null) lostRecord = true
        write("legacy-staged", null)
        return record.snapshot()
    }

    // A delayed server rejection may only remove the session that made the request.
    suspend fun markGone(userId: String, expectedGeneration: Int? = null) = mutex.withLock {
        val current = record
        if (expectedGeneration != null &&
            (current.generation != expectedGeneration || current.session?.user?.id != userId)) return@withLock false
        val deleted = current.session?.user?.id == userId
        if (!deleted && userId in current.gone) return@withLock false
        commit(current.copy(gone = current.gone + userId, session = current.session.takeUnless { deleted },
            generation = current.generation + if (deleted) 1 else 0))
        if (deleted) flight = null
        true
    }

    suspend fun pendingGone() = mutex.withLock { record.gone.toList() }
    suspend fun ackGone(userId: String) = mutex.withLock {
        val current = record
        if (userId in current.gone) commit(current.copy(gone = current.gone - userId))
    }
}
