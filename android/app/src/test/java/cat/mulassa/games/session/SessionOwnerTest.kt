package cat.mulassa.games.session

import cat.mulassa.games.launcher.AccountEvents
import kotlinx.serialization.json.jsonPrimitive
import io.github.jan.supabase.auth.OtpType
import io.ktor.client.engine.mock.*
import io.ktor.client.request.*
import io.ktor.http.*
import kotlinx.coroutines.*
import org.junit.Assert.*
import org.junit.Test
import java.io.IOException
import java.util.concurrent.CopyOnWriteArrayList

private class MemoryStore : SecureStore {
    val values = mutableMapOf<String, String>()
    var fail: ((String, String?) -> Boolean)? = null
    var unreadable: String? = null
    var lostKey = false
    override fun replaceLostKey() { lostKey = false }
    override fun read(name: String): String? {
        if (unreadable == name) throw IOException("locked")
        if (lostKey && values.containsKey(name)) throw Unrecoverable()
        return values[name]
    }
    override fun write(name: String, value: String?) {
        if (fail?.invoke(name, value) == true) throw IOException("interrupted")
        if (lostKey && value != null) throw LostKey()
        if (value == null) values.remove(name) else values[name] = value
    }
}

class SessionOwnerTest {
    private val store = MemoryStore()
    private val paths = CopyOnWriteArrayList<String>()
    private var clock = System.currentTimeMillis() / 1000
    private fun session(id: String = "a", token: String = "first") =
        """{"access_token":"$token","refresh_token":"r-$token","expires_in":3600,"token_type":"bearer","user":{"id":"$id","aud":"authenticated","email":"pending@example.org","is_anonymous":true}}"""

    private fun owner(handler: suspend MockRequestHandleScope.(HttpRequestData) -> HttpResponseData =
        { respondJson(session(token = "rotated")) }): SessionOwner {
        val engine = MockEngine { request ->
            paths += request.url.encodedPath.substringAfterLast('/')
            handler(request)
        }
        return SessionOwner("https://unit.invalid", "mock-key", store, { clock }, engine)
    }

    private fun MockRequestHandleScope.respondJson(body: String, status: HttpStatusCode = HttpStatusCode.OK) =
        respond(body, status, headersOf(HttpHeaders.ContentType, "application/json"))

    private suspend fun seed() {
        owner { respondJson(session()) }.signInAnonymously("captcha")
        paths.clear()
    }

    @Test fun validRestoreIsLocal() = runBlocking {
        seed()
        val o = owner()
        assertEquals("", o.snapshot()?.email)
        assertEquals("first", o.token())
        assertTrue(paths.isEmpty())
    }

    @Test fun expiredRestoreRotatesOnce() = runBlocking {
        seed()
        clock += 3601
        assertEquals("rotated", owner().token())
        assertEquals(listOf("token"), paths)
    }

    @Test fun simultaneousFreshCallsShareRotation() = runBlocking {
        seed()
        val entered = CompletableDeferred<Unit>()
        val release = CompletableDeferred<Unit>()
        val o = owner {
            entered.complete(Unit)
            release.await()
            respondJson(session(token = "new"))
        }
        val a = async { o.token(true) }
        entered.await()
        val b = async(start = CoroutineStart.UNDISPATCHED) { o.token(true) }
        release.complete(Unit)
        assertEquals(listOf("new", "new"), awaitAll(a,b))
        assertEquals(listOf("token"), paths)
    }

    @Test fun logoutDiscardsLateRotation() = runBlocking {
        seed()
        val entered = CompletableDeferred<Unit>()
        val release = CompletableDeferred<Unit>()
        val o = owner {
            if (it.url.encodedPath.endsWith("/logout")) respondJson("{}")
            else {
                entered.complete(Unit)
                release.await()
                respondJson(session(token = "stale"))
            }
        }
        val job = async { o.token(true) }
        entered.await()
        o.signOut()
        release.complete(Unit)
        assertNull(job.await())
        assertNull(owner().snapshot())
    }

    @Test fun offlineAndServerFailureKeepSession() = runBlocking {
        seed()
        for (o in listOf(owner { throw IOException("offline") },
            owner { respondJson("{}", HttpStatusCode.ServiceUnavailable) })) {
            try { o.token(true); fail() } catch (_: Unavailable) {}
            assertEquals("first", owner().token())
        }
    }

    @Test fun rejectionPersistsGoneAndGenerationUntilAck() = runBlocking {
        seed()
        val o = owner { respondJson("""{"error_code":"refresh_token_not_found","msg":"gone"}""", HttpStatusCode.BadRequest) }
        assertNull(o.token(true))
        assertNull(owner().snapshot())
        assertEquals(listOf("a"), owner().pendingGone())
        val next = owner().signInAnonymously("captcha")
        assertEquals(3, next.generation)
        owner().ackGone("a")
        assertTrue(owner().pendingGone().isEmpty())
    }

    @Test fun goneSurvivesBootstrapAndDeliveryUntilThePageAcknowledgesThatUser() = runBlocking {
        val o = owner()
        o.markGone("a")
        o.markGone("b")
        val page = AccountEvents(null, 0)
        val received = mutableListOf<String>()
        suspend fun deliver(listening: Boolean) {
            page.deliver(o.accountState(), listening, {}) { event, _ ->
                assertEquals("gone", event.getValue("type").jsonPrimitive.content)
                received += event.getValue("userId").jsonPrimitive.content
            }
        }
        deliver(false)
        assertTrue(received.isEmpty())
        repeat(2) { deliver(true) }
        assertEquals(listOf("a", "b", "a", "b"), received)
        assertEquals(listOf("a", "b"), owner().accountState().gone)
        o.ackGone("a")
        received.clear()
        deliver(true)
        assertEquals(listOf("b"), received)
        assertEquals(listOf("b"), owner().accountState().gone)
    }

    @Test fun delayedPlayerRejectionOnlyClearsTheMatchingIdentityAndGeneration() = runBlocking {
        seed()
        val o = owner()
        val initial = requireNotNull(o.snapshot())
        assertFalse(o.markGone("other", initial.generation))
        assertFalse(o.markGone(initial.userId, initial.generation - 1))
        assertEquals(initial.userId, o.snapshot()?.userId)
        assertEquals(initial.generation, o.generation())
        assertTrue(o.pendingGone().isEmpty())

        assertTrue(o.markGone(initial.userId, initial.generation))
        assertNull(o.snapshot())
        assertEquals(initial.generation + 1, o.generation())
        assertEquals(listOf(initial.userId), owner().pendingGone())
        assertTrue(paths.isEmpty())
    }

    @Test fun verifyOnlyBumpsOnUserSwitch() = runBlocking {
        seed()
        val o = owner { respondJson(session("b")) }
        repeat(2) { assertEquals(2, o.verifyCode("b@example.org", "123456", OtpType.Email.EMAIL).generation) }
        assertEquals("b", owner().snapshot()?.userId)
    }

    @Test fun rotationBeforeCommitResumesStagedTokens() = runBlocking {
        store.fail = { key, _ -> key == "owner" }
        try { owner().importLegacy("old", "original"); fail() } catch (_: Storage) {}
        assertNotNull(store.read("legacy-staged"))
        store.fail = null
        val resumed = owner {
            assertTrue(it.body.toByteArray().decodeToString().contains("original"))
            respondJson(session())
        }.resumeLegacyImport()
        assertEquals(1, resumed?.generation)
        assertNull(store.read("legacy-staged"))
        assertEquals(listOf("token", "token"), paths)
    }

    @Test fun committedMigrationNeverTouchesStagedPairAgain() = runBlocking {
        store.fail = { key, value -> key == "legacy-staged" && value == null }
        try { owner().importLegacy("old", "original"); fail() } catch (_: Storage) {}
        val staged = store.read("legacy-staged")
        assertNotNull(staged)
        assertEquals("rotated", owner().importLegacy("other", "other")?.token)
        assertEquals(staged, store.read("legacy-staged"))
        assertEquals(listOf("token"), paths)
    }

    @Test fun rejectedLegacyIsConsumed() = runBlocking {
        val o = owner { respondJson("""{"error":"invalid_grant"}""", HttpStatusCode.Unauthorized) }
        assertNull(o.importLegacy("old", "invalid"))
        assertTrue(o.unrecoverable())
        assertNull(owner().importLegacy("old", "invalid"))
        assertEquals(listOf("token"), paths)
    }

    @Test fun otpAndSignupPassCaptchaAndOtpDisablesCreation() = runBlocking {
        val o = owner {
            val body = it.body.toByteArray().decodeToString()
            assertTrue(body.contains("\"captcha_token\":\"human\""))
            if (it.url.encodedPath.endsWith("/otp")) {
                assertTrue(body.contains("\"create_user\":false"))
                respondJson("{}")
            } else respondJson(session())
        }
        o.sendSignInCode("user@example.org", "human")
        assertNull(o.snapshot())
        o.signInAnonymously("human")
        assertEquals(listOf("otp", "signup"), paths)
    }

    @Test fun createCodeAllowsCreationAndLeavesNoSession() = runBlocking {
        val o = owner {
            val body = it.body.toByteArray().decodeToString()
            assertTrue(body.contains("\"create_user\":true"))
            assertTrue(body.contains("\"captcha_token\":\"human\""))
            respondJson("{}")
        }
        o.sendSignInCode("new@example.org", "human", create = true)
        assertNull(o.snapshot()) // abandoned before the code: no guest
        assertEquals(listOf("otp"), paths)
    }

    @Test fun changeEmailRefreshesBeforeUpdatingUser() = runBlocking {
        seed()
        clock += 3600
        val o = owner {
            if (it.url.encodedPath.endsWith("/token")) respondJson(session(token = "updated"))
            else {
                assertEquals("Bearer updated", it.headers[HttpHeaders.Authorization])
                respondJson("""{"id":"a","aud":"authenticated","email":"confirmed@example.org","email_confirmed_at":"2026-01-01T00:00:00Z"}""")
            }
        }
        o.changeEmail("confirmed@example.org")
        assertEquals(listOf("token", "user"), paths)
        assertEquals("confirmed@example.org", owner().snapshot()?.email)
    }

    @Test fun deletionSurvivesRestartAndIsIdempotent() = runBlocking {
        seed()
        owner().markGone("a")
        owner().markGone("a")
        assertNull(owner().snapshot())
        assertEquals(2, owner().generation())
        assertEquals(listOf("a"), owner().pendingGone())
    }

    @Test fun onlyExplicitRefreshRejectionsClearTheAccount() = runBlocking {
        seed()
        for ((body, status) in listOf("gateway" to 401, "{}" to 400, "" to 200,
            """{"error":"invalid_grant"}""" to 503)) {
            val o = owner { respondJson(body, HttpStatusCode.fromValue(status)) }
            try { o.token(true); fail() } catch (_: Unavailable) {}
            assertEquals("first", owner().token())
            assertEquals(1, o.generation())
            assertTrue(o.pendingGone().isEmpty())
        }
        assertNull(owner { respondJson("""{"error":"invalid_grant"}""", HttpStatusCode.BadRequest) }.token(true))
        assertEquals(listOf("a"), owner().pendingGone())
    }

    @Test fun foreignRotationCannotReplaceStoredUser() = runBlocking {
        seed()
        try { owner { respondJson(session("b")) }.token(true); fail() } catch (_: Unavailable) {}
        assertEquals("a", owner().snapshot()?.userId)
        assertEquals("first", owner().token())
    }

    @Test fun ordinaryTokenJoinsForcedRotation() = runBlocking {
        seed()
        val entered = CompletableDeferred<Unit>()
        val release = CompletableDeferred<Unit>()
        val o = owner { entered.complete(Unit); release.await(); respondJson(session(token = "new")) }
        val forced = async { o.token(true) }
        entered.await()
        val ordinary = async(start = CoroutineStart.UNDISPATCHED) { o.token() }
        release.complete(Unit)
        assertEquals(listOf("new", "new"), awaitAll(forced, ordinary))
        assertEquals(listOf("token"), paths)
    }

    @Test fun emailVerificationRequiresSessionButEmailChangeReloadsUser() = runBlocking {
        seed()
        val o = owner {
            if (it.url.encodedPath.endsWith("/user")) respondJson(confirmedUser)
            else respondJson("{}")
        }
        try { o.verifyCode("a@example.org", "123", OtpType.Email.EMAIL); fail() } catch (_: AuthRejected) {}
        val updated = o.verifyCode("a@example.org", "123", OtpType.Email.EMAIL_CHANGE)
        assertEquals("a@example.org", updated.email)
        assertEquals(1, updated.generation)
        assertEquals(updated.email, owner().snapshot()?.email)
    }

    private val confirmedUser = """{"id":"a","aud":"authenticated","email":"a@example.org","email_confirmed_at":"2026-01-01T00:00:00Z"}"""

    @Test fun concurrentEmailUpdateSurvivesRotation() = runBlocking {
        seed()
        val entered = CompletableDeferred<Unit>()
        val release = CompletableDeferred<Unit>()
        val o = owner {
            if (it.url.encodedPath.endsWith("/user")) {
                entered.complete(Unit)
                release.await()
                respondJson(confirmedUser)
            } else respondJson(session(token = "new"))
        }
        val update = async { o.changeEmail("a@example.org") }
        entered.await()
        try { withTimeout(2000) { o.token(true) } } finally { release.complete(Unit) }
        update.await()
        assertEquals("new", owner().token())
        assertEquals("a@example.org", owner().snapshot()?.email)
    }

    @Test fun signedInAccountPreventsStagedImport() = runBlocking {
        for (verify in listOf(false, true)) {
            store.values.clear()
            store.values["legacy-staged"] = """{"accessToken":"old","refreshToken":"old"}"""
            val o = owner { respondJson(session("signed")) }
            if (verify) o.verifyCode("a@example.org", "123", OtpType.Email.EMAIL)
            else o.signInAnonymously("captcha")
            paths.clear()
            assertEquals("signed", o.importLegacy("other", "other")?.userId)
            assertEquals("signed", owner().resumeLegacyImport()?.userId)
            assertTrue(paths.isEmpty())
        }
    }

    @Test fun corruptStagingIsConsumedOnce() = runBlocking {
        store.values["legacy-staged"] = "{"
        val o = owner()
        assertNull(o.resumeLegacyImport())
        assertTrue(o.unrecoverable())
        assertEquals(1, o.generation())
        assertNull(store.read("legacy-staged"))
        assertNull(owner().importLegacy("old","old"))
        assertTrue(paths.isEmpty())
    }

    @Test fun corruptRecordAndLostKeyAllowReplacementGuest() = runBlocking {
        for (lost in listOf(false, true)) {
            store.values["owner"] = "{"
            store.lostKey = lost
            val o = owner()
            assertNull(o.snapshot())
            assertTrue(o.unrecoverable())
            o.signInAnonymously("captcha")
            assertEquals("a", owner().snapshot()?.userId)
        }
    }

    @Test fun localReadsDuringLogoutAndEmptyTokenNeverWaitForNetwork() = runBlocking {
        seed()
        val entered = CompletableDeferred<Unit>()
        val release = CompletableDeferred<Unit>()
        val o = owner {
            entered.complete(Unit)
            release.await()
            throw IOException("offline")
        }
        val logout = async { o.signOut() }
        entered.await()
        try {
            withTimeout(2000) {
                logout.await()
                assertNull(owner().snapshot())
                assertNull(o.snapshot())
                assertNull(o.token())
                assertEquals(2, o.generation())
                repeat(2) { o.markGone("other") }
                assertEquals(listOf("other"), o.pendingGone())
            }
        } finally { release.complete(Unit) }
        logout.await()
        assertEquals(listOf("logout"), paths)
    }

    @Test fun goTrueCodeAlsoIdentifiesRefreshRejection() = runBlocking {
        seed()
        val o = owner { respondJson("""{"code":"session_expired"}""", HttpStatusCode.Forbidden) }
        assertNull(o.token(true))
        assertEquals(listOf("a"), o.pendingGone())
    }

    @Test fun lateImportCannotClearOrReplaceNewSignIn() = runBlocking {
        for (verify in listOf(false, true)) for (reject in listOf(false, true)) {
            store.values.clear()
            val entered = CompletableDeferred<Unit>()
            val release = CompletableDeferred<Unit>()
            val o = owner {
                if (it.url.encodedPath.endsWith("/token")) {
                    entered.complete(Unit)
                    release.await()
                    if (reject) respondJson("""{"error":"invalid_grant"}""", HttpStatusCode.BadRequest)
                    else respondJson(session("old"))
                } else respondJson(session("signed"))
            }
            val migration = async {
                try { o.importLegacy("old", "old"); fail() } catch (_: Superseded) {}
            }
            entered.await()
            try {
                withTimeout(2000) {
                    if (verify) o.verifyCode("a@example.org", "123", OtpType.Email.EMAIL)
                    else o.signInAnonymously("captcha")
                }
            } finally { release.complete(Unit) }
            migration.await()
            assertEquals("signed", owner().resumeLegacyImport()?.userId)
            assertEquals(1, o.generation())
        }
    }

    @Test fun rotationKeepsUserUpdatedDuringRequest() = runBlocking {
        seed()
        val updating = CompletableDeferred<Unit>()
        val rotating = CompletableDeferred<Unit>()
        val updated = CompletableDeferred<Unit>()
        val o = owner {
            if (it.url.encodedPath.endsWith("/user")) {
                updating.complete(Unit)
                rotating.await()
                respondJson(confirmedUser)
            } else {
                rotating.complete(Unit)
                updated.await()
                respondJson(session(token = "new"))
            }
        }
        val change = async { o.changeEmail("a@example.org") }
        updating.await()
        val rotate = async { o.token(true) }
        try { withTimeout(2000) { change.await() } } finally { updated.complete(Unit); rotating.complete(Unit) }
        assertEquals("new", rotate.await())
        assertEquals("a@example.org", owner().snapshot()?.email)
    }

    @Test fun offlineLogoutClearsDiskBeforeRequest() = runBlocking {
        seed()
        val request = CompletableDeferred<Pair<String?, Snapshot?>>()
        owner {
            request.complete(it.url.parameters["scope"] to owner().snapshot())
            throw IOException("offline")
        }.signOut()
        assertEquals("local" to null, withTimeout(2000) { request.await() })
        assertEquals(listOf("logout"), paths)
    }

    @Test fun logoutDoesNotRetryServerFailures() = runBlocking {
        seed()
        val received = CompletableDeferred<Unit>()
        val o = owner {
            received.complete(Unit)
            respondJson("{}", HttpStatusCode.ServiceUnavailable)
        }
        o.signOut()
        withTimeout(2000) { received.await() }
        assertEquals(listOf("logout"), paths)
        assertNull(owner().snapshot())
    }

    @Test fun transientOwnerReadRetriesWithoutReplacingAccount() = runBlocking {
        seed()
        owner().markGone("old")
        store.unreadable = "owner"
        val o = owner()
        try { o.signInAnonymously("captcha"); fail() } catch (_: Unavailable) {}
        try { o.signOut(); fail() } catch (_: Unavailable) {}
        try { o.unrecoverable(); fail() } catch (_: Unavailable) {}
        assertTrue(paths.isEmpty())
        store.unreadable = null
        assertFalse(o.unrecoverable())
        assertEquals("first", o.snapshot()?.token)
        assertEquals(1, o.generation())
        assertEquals(listOf("old"), o.pendingGone())
    }

    @Test fun blankStoredCredentialsBlockGuestReplacement() = runBlocking {
        seed()
        owner().markGone("old")
        val original = store.values.getValue("owner")
        for (token in listOf("first", "r-first")) {
            val damaged = original.replace("\"$token\"", "\" \"")
            assertNotEquals(original, damaged)
            store.values["owner"] = damaged
            val restored = owner()
            try { restored.signInAnonymously("captcha"); fail() } catch (_: Unavailable) {}
            assertEquals(damaged, store.read("owner"))
            assertTrue(paths.isEmpty())
            try { restored.snapshot(); fail() } catch (_: Unavailable) {}
        }
    }

    @Test fun supersededEmailChangeNeverRefreshesReplacement() = runBlocking {
        seed()
        val entered = CompletableDeferred<Unit>()
        val release = CompletableDeferred<Unit>()
        val o = owner {
            when (it.url.encodedPath.substringAfterLast('/')) {
                "verify" -> { entered.complete(Unit); release.await(); respondJson("{}") }
                "signup" -> respondJson(session("replacement"))
                else -> respondJson("""{"error":"invalid_grant"}""", HttpStatusCode.BadRequest)
            }
        }
        val verify = async {
            try { o.verifyCode("a@example.org", "123", OtpType.Email.EMAIL_CHANGE); fail() }
            catch (_: Superseded) {}
        }
        entered.await()
        try {
            o.signInAnonymously("captcha")
            clock += 3601
        } finally { release.complete(Unit) }
        verify.await()
        assertEquals(listOf("verify", "signup"), paths)
        assertEquals("replacement", owner().snapshot()?.userId)
        assertEquals(2, o.generation())
        assertTrue(o.pendingGone().isEmpty())
    }

    @Test fun blankCredentialsKeepPreviousSession() = runBlocking {
        seed()
        for (verify in listOf(false, true)) {
            val o = owner { respondJson(session("b").replace("r-first", "")) }
            try {
                if (verify) o.verifyCode("b@example.org", "123", OtpType.Email.EMAIL)
                else o.signInAnonymously("captcha")
                fail()
            } catch (_: Unavailable) {}
            assertEquals("first", owner().token())
            assertEquals(1, owner().generation())
        }
    }

    @Test fun verifyRefreshesExpiredBearer() = runBlocking {
        seed()
        val o = owner {
            when (it.url.encodedPath.substringAfterLast('/')) {
                "token" -> respondJson(session(token = "fresh"))
                "user" -> if (it.method == HttpMethod.Put || it.headers[HttpHeaders.Authorization] == "Bearer fresh") respondJson(confirmedUser)
                    else respondJson("{}", HttpStatusCode.Unauthorized)
                else -> respondJson("{}")
            }
        }
        o.changeEmail("a@example.org")
        clock += 3601
        assertEquals("a@example.org", o.verifyCode("a@example.org", "123", OtpType.Email.EMAIL_CHANGE).email)
        assertEquals(listOf("user", "verify", "token", "user"), paths)
    }

    @Test fun verifyReportsAnUnsavedRotation() = runBlocking {
        seed()
        val o = owner {
            when (it.url.encodedPath.substringAfterLast('/')) {
                "token" -> respondJson(session(token = "fresh"))
                "user" -> respondJson(confirmedUser)
                else -> respondJson("{}")
            }
        }
        o.changeEmail("a@example.org")
        clock += 3601
        store.fail = { _, _ -> true } // the server rotated the token; this device could not keep it
        try { o.verifyCode("a@example.org", "123", OtpType.Email.EMAIL_CHANGE); fail() } catch (_: Storage) {}
    }

    @Test fun rateLimitKeepsSession() = runBlocking {
        seed()
        val o = owner { respondJson("""{"code":"session_expired"}""", HttpStatusCode.TooManyRequests) }
        try { o.token(true); fail() } catch (_: Unavailable) {}
        assertEquals("first", owner().token())
        assertTrue(o.pendingGone().isEmpty())
    }

    @Test fun stagedReadFailureIsStorage() = runBlocking {
        store.unreadable = "legacy-staged"
        try { owner().importLegacy("old", "old"); fail() } catch (_: Storage) {}
        assertTrue(paths.isEmpty())
    }

    @Test fun foreignUserResponsesAreUnavailable() = runBlocking {
        seed()
        val o = owner {
            if (it.url.encodedPath.endsWith("/verify")) respondJson("{}")
            else respondJson(confirmedUser.replace("\"id\":\"a\"", "\"id\":\"b\""))
        }
        try { o.changeEmail("a@example.org"); fail() } catch (_: Unavailable) {}
        try { o.verifyCode("a@example.org", "123", OtpType.Email.EMAIL_CHANGE); fail() } catch (_: Unavailable) {}
        assertEquals("a", owner().snapshot()?.userId)
    }

    private fun slot(owner: SessionOwner, name: String) =
        SessionOwner::class.java.getDeclaredField(name).apply { isAccessible = true }.get(owner)

    @Test fun cancelledRefreshReleasesSlot() = runBlocking {
        seed()
        val o = owner { throw CancellationException("cancelled") }
        try { o.token(true); fail() } catch (_: CancellationException) {}
        assertNull(slot(o, "flight"))
    }

    @Test fun cancelledMigrationReleasesSlot() = runBlocking {
        val o = owner { throw CancellationException("cancelled") }
        try { o.importLegacy("old", "old"); fail() } catch (_: CancellationException) {}
        assertNull(slot(o, "migration"))
    }

    @Test fun completedJobsReleaseTheirSlots() = runBlocking {
        val o = owner { throw IOException("offline") }
        try { o.importLegacy("old", "old"); fail() } catch (_: Unavailable) {}
        assertNull(slot(o, "migration"))
        seed()
        val signed = owner { throw IOException("offline") }
        try { signed.token(true); fail() } catch (_: Unavailable) {}
        assertNull(slot(signed, "flight"))
    }

    @Test fun lateRejectionAfterLogoutLeavesGoneEmpty() = runBlocking {
        seed()
        val entered = CompletableDeferred<Unit>()
        val release = CompletableDeferred<Unit>()
        val o = owner {
            if (it.url.encodedPath.endsWith("/logout")) respondJson("{}")
            else {
                entered.complete(Unit)
                release.await()
                respondJson("""{"error":"invalid_grant"}""", HttpStatusCode.BadRequest)
            }
        }
        val rotating = async { o.token(true) }
        entered.await()
        o.signOut()
        release.complete(Unit)
        assertNull(rotating.await())
        assertTrue(owner().pendingGone().isEmpty())
        assertEquals(2, owner().generation())
    }
}
