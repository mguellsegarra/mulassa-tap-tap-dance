package cat.mulassa.games.launcher

import android.app.Activity
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import cat.mulassa.games.R
import cat.mulassa.games.session.AuthRejected
import cat.mulassa.games.session.Snapshot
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
internal enum class Page { HOME, DETAIL, CREATE, EMAIL, CODE, EXISTS, SIGNIN, SIGNOUT, DELETE }

internal class PlayerProfile(val alias: String, val verified: Boolean, val badgeId: String?, val publicId: String?)

private class Refused(val status: Int, val body: String) : Exception("Server refused")
private class Invalid(val text: Int) : Exception()

internal fun showsNativeProfile(enabled: Boolean, ready: Boolean, account: GameAccount?) =
    enabled && (!ready || account != null)

internal class AccountModel(private val activity: Activity,
                            private val captcha: suspend (Activity, GameAccount) -> String = ::challenge) {
    var account by mutableStateOf<GameAccount?>(null); private set
    var session by mutableStateOf<Snapshot?>(null); private set
    var profile by mutableStateOf<PlayerProfile?>(null); private set
    var page by mutableStateOf(Page.HOME)
    var busy by mutableStateOf(false); private set
    var error by mutableStateOf<Int?>(null)
    var email by mutableStateOf("")
    // F5: the profile screen's numbers, read from the server each time it opens
    var stats by mutableStateOf<PlayerStats?>(null); private set
    var load by mutableStateOf(Load.LOADING); private set
    // what a game's openAccount answers: the flow it asked for reached its end
    var completed = false; private set
    private var codeType = OtpType.Email.EMAIL_CHANGE
    private var codeFrom = Page.EMAIL // the code page keeps its flow's title
    private var leave: Snapshot? = null // the guest the player agreed to give up for the profile that owns the address

    val codeTitle get() = if (codeFrom == Page.SIGNIN) R.string.ui_profile_title_recover else R.string.ui_profile_title_link

    // The launcher's own: active only with the debug switch and a capable bundle; any failure leaves the sheet as before.
    suspend fun start() {
        val bundle = try { NativeSessions.launchBundle(activity) } catch (_: Exception) { null } ?: return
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
        page = to
    }

    fun back() = go(when (page) { Page.CODE -> codeFrom; Page.EXISTS -> Page.EMAIL; else -> Page.HOME })

    private suspend fun run(block: suspend (GameAccount) -> Unit) {
        val a = account ?: return
        if (busy) return
        busy = true; error = null
        try { block(a) }
        catch (e: CancellationException) { throw e }
        catch (_: ChallengeCancelled) {}
        catch (e: Invalid) { error = e.text }
        catch (e: Refused) { error = refusal(e) }
        catch (e: AuthRejected) { error = if (page == Page.CODE) R.string.services_board_code else R.string.ui_profile_failed }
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
        a.ensure(activity, captcha)
        rpc(a, "update_alias", JSONObject().put("p_alias", name))
        refresh()
        completed = true
        go(Page.HOME)
    }

    // The guest's address: attached to this profile, or, when it already owns one, the «exists» choice.
    suspend fun sendCode() = run { a ->
        val mail = checkEmail()
        leave = null
        val previous = a.owner.snapshot()
        if (page == Page.SIGNIN || previous == null) return@run signInCode(a, mail, Page.SIGNIN)
        try { a.owner.changeEmail(mail) }
        catch (e: AuthRejected) {
            if (e.code != "email_exists") throw e
            leave = previous.takeIf { it.anonymous }
            return@run go(Page.EXISTS)
        }
        codeType = OtpType.Email.EMAIL_CHANGE; codeFrom = Page.EMAIL
        go(Page.CODE)
    }

    // «exists»: switch to the profile that owns the address; this guest goes once the code switches.
    suspend fun switchProfile() = run { a ->
        signInCode(a, checkEmail(), Page.EMAIL)
    }

    private suspend fun signInCode(a: GameAccount, mail: String, from: Page) {
        a.owner.sendSignInCode(mail, captcha(activity, a))
        codeType = OtpType.Email.EMAIL; codeFrom = from
        go(Page.CODE)
    }

    suspend fun verify(code: String) = run { a ->
        val digits = code.filter { it.isDigit() }
        if (digits.length != 6) throw Invalid(R.string.services_board_code)
        val left = leave?.let { agreed ->
            a.owner.snapshot()?.takeIf { it.anonymous && it.userId == agreed.userId && it.generation == agreed.generation }
        }
        val now = a.owner.verifyCode(email.trim(), digits, codeType)
        // the guest given up, deleted with its own bearer (nobody could reach it again); a failure leaves it idle until purged
        if (left != null && now.userId != left.userId) try {
            if (a.owner.stillGuest(left) && deletePlayer(a, left.token)) a.owner.markGone(left.userId)
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { /* A failed cleanup cannot undo a verified sign-in. */ }
        leave = null
        refresh()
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

    private fun checkEmail(): String {
        val mail = email.trim()
        if (!Regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$").matches(mail)) throw Invalid(R.string.services_board_email)
        return mail
    }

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
