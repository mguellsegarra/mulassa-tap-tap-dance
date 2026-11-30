package cat.mulassa.games.launcher

import android.app.Activity
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import cat.mulassa.games.R
import cat.mulassa.games.session.AuthRejected
import cat.mulassa.games.session.Snapshot
import cat.mulassa.games.session.Unavailable
import io.github.jan.supabase.auth.OtpType
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

// F4: the Perfil's native account (docs/app/native-shell.md), only while native auth is active. The session owner (F2) keeps
// the session; this holds what the sheet shows and runs its flows: create, confirm the e-mail, sign in, sign out, delete.
// F7: JOIN is the email-first «Crea el perfil» (F6: email, code, then the nickname on CREATE); ACCOUNT holds sign out and delete
internal enum class Page { HOME, DETAIL, CREATE, JOIN, EMAIL, CODE, EXISTS, SIGNIN, ACCOUNT, SIGNOUT, DELETE }

internal class PlayerProfile(val alias: String, val verified: Boolean, val badgeId: String?, val publicId: String?)

private class Refused(val status: Int, val body: String) : Exception("Server refused")
private class Invalid(val text: Int) : Exception()
private val addressPattern = Regex("""^[^@\s]+@[^@\s]+\.[^@\s]+$""")

internal class AccountModel(private val activity: Activity,
                            private val nowMillis: () -> Long = { System.nanoTime() / 1_000_000 },
                            private val captcha: suspend (Activity, GameAccount) -> String = ::challenge) {
    var account by mutableStateOf<GameAccount?>(null); private set
    var session by mutableStateOf<Snapshot?>(null); private set
    var profile by mutableStateOf<PlayerProfile?>(null); private set
    var page by mutableStateOf(Page.HOME)
    var busy by mutableStateOf(false); private set
    var error by mutableStateOf<Int?>(null)
    var email by mutableStateOf(""); private set
    var emailHint by mutableStateOf(false); private set
    val validEmail get() = addressPattern.matches(email)
    var sentAt by mutableStateOf(0L); private set
    var resent by mutableStateOf(false); private set
    // F5: the profile screen's numbers, read from the server each time it opens
    var stats by mutableStateOf<PlayerStats?>(null); private set
    var load by mutableStateOf(Load.LOADING); private set
    // what a game's openAccount answers: the flow it asked for reached its end
    var completed = false; private set
    private var gameNickname = false
    private var codeType = OtpType.Email.EMAIL_CHANGE
    private var codeFrom = Page.EMAIL // the code page keeps its flow's title
    private var leave: Snapshot? = null // the guest the player agreed to give up for the profile that owns the address

    val codeTitle get() = when (codeFrom) {
        Page.SIGNIN -> R.string.ui_profile_title_recover
        Page.JOIN -> R.string.ui_profile_title_create
        else -> R.string.ui_profile_title_link
    }
    val codeLead get() = if (codeFrom == Page.SIGNIN) R.string.ui_profile_lead_codeMaybe else R.string.ui_profile_lead_codeSent

    fun editEmail(value: String) {
        email = value.filterNot(Char::isWhitespace)
        emailHint = false
        error = null
    }

    fun resendSeconds() = ((60_000 - (nowMillis() - sentAt)).coerceAtLeast(0) + 999) / 1000

    // The launcher can be the first screen to migrate an account, before a game opens.
    suspend fun start() {
        val bundle = try {
            if (!launcherAccountBridge(activity)) return
            NativeSessions.launchBundle(activity)
        } catch (_: Exception) { null } ?: return
        account = try { NativeSessions.prepare(activity, bundle) } catch (e: CancellationException) { throw e } catch (_: Exception) { null }
        refresh()
    }

    // A game's: its bridge already prepared the account.
    suspend fun start(game: GameAccount, what: String?) {
        account = game
        refresh()
        page = when (what) {
            "recover" -> if (session == null) Page.SIGNIN else Page.HOME
            "link" -> if (profile?.verified == false) Page.EMAIL else Page.HOME
            else -> if (profile == null) Page.CREATE else Page.HOME
        }
        gameNickname = page == Page.CREATE
    }

    suspend fun refresh() {
        val a = account ?: return
        session = runCatching { a.owner.snapshot() }.getOrNull()
        profile = if (session == null) null else runCatching {
            JSONArray(rpc(a, "my_profile_v2", JSONObject())).optJSONObject(0)?.let {
                PlayerProfile(it.getString("alias"), it.optBoolean("verified"), it.optString("badge_id").takeIf { b -> b.isNotEmpty() && b != "null" },
                    it.optString("public_id").takeIf { id -> id.isNotEmpty() && id != "null" })
            }
        }.getOrNull()
    }

    // my_stats (no profile yet: nothing played), my_pop and Pop's published runs (get_pop_player) side by side; a failure keeps nothing stale
    suspend fun loadStats() {
        val a = account ?: return
        load = Load.LOADING; stats = null // never the last visit's numbers while these load
        if (session == null) { stats = playerStats(null, null); load = Load.READY; return } // no profile: nothing played yet
        stats = try {
            kotlinx.coroutines.coroutineScope {
                val mine = async {
                    try { JSONArray(rpc(a, "my_stats", JSONObject())).optJSONObject(0) }
                    catch (e: Refused) { if ("leaderboard_auth_profile_missing" in e.body) null else throw e }
                }
                val pop = async { JSONArray(rpc(a, "my_pop", JSONObject())).optJSONObject(0) }
                // Pop keeps no per-account counter: its run count is on the public card, by this player's own public id
                val card = async { profile?.publicId?.let { JSONArray(rpc(a, "get_pop_player", JSONObject().put("p_public_id", it))).optJSONObject(0) } }
                playerStats(mine.await(), pop.await(), card.await())
            }
        } catch (e: CancellationException) { throw e } catch (_: Exception) { null }
        load = if (stats != null) Load.READY else Load.FAILED
    }

    fun go(to: Page) {
        if (to == Page.DETAIL) { stats = null; load = Load.LOADING }
        error = null
        emailHint = false
        resent = false
        page = to
    }

    fun back() {
        if (!busy) go(when (page) { Page.CODE -> codeFrom; Page.EXISTS -> Page.EMAIL; Page.SIGNOUT, Page.DELETE -> Page.ACCOUNT; else -> Page.HOME })
    }

    // F6: a profile starts with a confirmed address; an address already confirmed here (left at the nickname) goes straight to it
    fun startCreate() {
        gameNickname = false
        go(if (session?.anonymous == false) Page.CREATE else Page.JOIN)
    }

    private suspend fun run(verifying: Boolean = false, block: suspend (GameAccount) -> Unit) {
        val a = account ?: return
        if (busy) return
        busy = true; error = null; resent = false
        try { block(a) }
        catch (e: CancellationException) { throw e }
        catch (_: ChallengeCancelled) {}
        catch (e: Invalid) { error = e.text }
        catch (e: Refused) { error = refusal(e) }
        catch (e: AuthRejected) {
            val code = e.code.orEmpty()
            error = when {
                e.status == 429 || (code.startsWith("over_") && code.endsWith("_rate_limit")) -> R.string.services_board_rate_limit
                code == "captcha_failed" -> R.string.services_board_captcha_failed
                verifying && (code == "otp_expired" || e.status in 400..499) -> R.string.launcher_account_invalidCode
                else -> R.string.ui_profile_failed
            }
        }
        catch (e: Unavailable) { error = if (e.status != null) R.string.ui_profile_failed else R.string.services_board_unavailable }
        catch (_: Exception) { error = R.string.services_board_unavailable }
        finally { busy = false }
    }

    private fun refusal(e: Refused) = when {
        "leaderboard_alias_taken" in e.body || "23505" in e.body -> R.string.services_board_taken
        "leaderboard_invalid_alias_spaces" in e.body -> R.string.services_alias_spaces
        "leaderboard_invalid_alias" in e.body -> R.string.services_alias_blocked
        e.status == 429 -> R.string.services_board_rate_limit
        e.status >= 500 -> R.string.services_board_server
        else -> R.string.ui_profile_failed
    }

    suspend fun create(alias: String) = run { a ->
        val name = normalizedAlias(alias)
        aliasProblem(name)?.let { throw Invalid(it) }
        val expected = if (gameNickname) a.ensure(activity, captcha)
            else session?.takeUnless { it.anonymous } ?: throw Invalid(R.string.services_board_session)
        val token = a.owner.token(generation = expected.generation) ?: throw Invalid(R.string.services_board_session)
        call(a, "/rest/v1/rpc/update_alias", token, JSONObject().put("p_alias", name))
        refresh()
        completed = true
        go(Page.HOME)
    }

    // The guest's address: attached to this profile, or, when it already owns one, the «exists» choice.
    suspend fun sendCode() = run { a ->
        if (!validEmail) { emailHint = true; return@run }
        val resend = page == Page.CODE
        if (resend && resendSeconds() > 0) return@run
        val mail = email.lowercase()
        if (!resend) leave = null
        if (resend && codeType == OtpType.Email.EMAIL) return@run signInCode(a, mail, codeFrom)
        if (page == Page.JOIN) {
            leave = session?.takeIf { it.anonymous && profile == null }
            return@run signInCode(a, mail, Page.JOIN)
        }
        val previous = a.owner.snapshot()
        if (!resend && (page == Page.SIGNIN || previous == null)) return@run signInCode(a, mail, Page.SIGNIN)
        try { a.owner.changeEmail(mail) }
        catch (e: AuthRejected) {
            if (e.code != "email_exists") throw e
            leave = previous?.takeIf { it.anonymous }
            return@run go(Page.EXISTS)
        }
        codeSent(OtpType.Email.EMAIL_CHANGE, Page.EMAIL)
    }

    // «exists»: switch to the profile that owns the address; this guest goes once the code switches.
    suspend fun switchProfile() = run { a ->
        signInCode(a, email.lowercase(), Page.EMAIL)
    }

    private suspend fun signInCode(a: GameAccount, mail: String, from: Page) {
        val token = try { captcha(activity, a) }
        catch (e: ChallengeCancelled) {
            if (page == Page.CODE) go(from)
            throw e
        }
        catch (e: CancellationException) { throw e }
        catch (_: IllegalStateException) { throw Invalid(R.string.services_board_captcha_failed) }
        try { a.owner.sendSignInCode(mail, token, create = from == Page.JOIN) }
        catch (e: AuthRejected) {
            if (e.status != 422 || e.code !in setOf("otp_disabled", "user_not_found")) throw e
        }
        codeSent(OtpType.Email.EMAIL, from)
    }

    private fun codeSent(type: OtpType.Email, from: Page) {
        val resend = page == Page.CODE
        codeType = type; codeFrom = from
        sentAt = nowMillis()
        go(Page.CODE)
        resent = resend
    }

    suspend fun verify(code: String) = run(verifying = true) { a ->
        if (code.length != 6 || code.any { it !in '0'..'9' }) throw Invalid(R.string.launcher_account_invalidCode)
        val left = leave?.let { agreed ->
            a.owner.snapshot()?.takeIf { it.anonymous && it.userId == agreed.userId && it.generation == agreed.generation }
        }
        val now = a.owner.verifyCode(email.lowercase(), code, codeType)
        // the guest given up, deleted with its own bearer (nobody could reach it again); a failure leaves it idle until purged
        if (left != null && now.userId != left.userId) try {
            if (a.owner.stillGuest(left)) {
                // A failed or stale profile lookup can also have shown the create button.
                val canDelete = codeFrom != Page.JOIN || JSONArray(call(a, "/rest/v1/rpc/my_profile_v2", left.token, JSONObject())).length() == 0
                if (canDelete && deletePlayer(a, left.token)) a.owner.markGone(left.userId)
            }
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { /* A failed cleanup cannot undo a verified sign-in. */ }
        leave = null
        refresh()
        // a new address still needs its nickname; one that already had a profile just signed in
        if (codeFrom == Page.JOIN && profile == null) return@run go(Page.CREATE)
        completed = true
        go(Page.HOME)
    }

    suspend fun signOut() = run { a ->
        a.owner.signOut()
        completed = true
        refresh()
        go(Page.HOME)
    }

    // As the web's deleteProfile: pinned to the account just read, then that very session marked gone.
    suspend fun delete() = run { a ->
        val now = session ?: return@run go(Page.HOME)
        val token = a.owner.token() ?: throw Invalid(R.string.services_board_session)
        val current = a.owner.snapshot()
        if (current?.generation != now.generation || current.userId != now.userId || current.token != token)
            throw Invalid(R.string.services_board_session)
        if (!deletePlayer(a, token)) throw Invalid(R.string.ui_profile_failed)
        completed = a.owner.markGone(now.userId, now.generation)
        refresh()
        go(Page.HOME)
    }

    private suspend fun deletePlayer(a: GameAccount, token: String) =
        JSONObject(call(a, "/functions/v1/delete-player", token, JSONObject())).optBoolean("deleted")

    private suspend fun rpc(a: GameAccount, name: String, body: JSONObject): String =
        call(a, "/rest/v1/rpc/$name", a.owner.token() ?: throw AuthRejected(401), body)

    private suspend fun call(a: GameAccount, path: String, bearer: String, body: JSONObject): String = withContext(Dispatchers.IO) {
        (URL(a.url.trimEnd('/') + path).openConnection() as HttpURLConnection).run {
            try {
                requestMethod = "POST"; doOutput = true; connectTimeout = 15_000; readTimeout = 15_000
                setRequestProperty("apikey", a.key)
                setRequestProperty("Authorization", "Bearer $bearer")
                setRequestProperty("Content-Type", "application/json")
                outputStream.use { it.write(body.toString().toByteArray()) }
                val status = responseCode
                val text = (if (status < 400) inputStream else errorStream)?.bufferedReader()?.use { it.readText() }.orEmpty()
                if (status >= 400) throw Refused(status, text)
                text
            } finally { disconnect() }
        }
    }
}
