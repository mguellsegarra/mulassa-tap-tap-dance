package cat.mulassa.games.launcher

import androidx.lifecycle.lifecycleScope
import androidx.webkit.ScriptHandler
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import cat.mulassa.games.session.AccountState
import cat.mulassa.games.session.Snapshot
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONObject

// The launcher's side of the bridge: a game's way out (plassa/native.js exitGame) returns to it; the snapshot again for a
// WebView that ran no document-start script (plassa/native.js applyShell).
@CapacitorPlugin(name = "Mulassa")
class MulassaPlugin : Plugin() {
    interface Host { fun exitToLauncher(); fun getGameSession(): GameSession }

    private val game get() = (activity as Host).getGameSession()
    private lateinit var events: AccountEvents
    private var foreground = true
    private var shellScript: ScriptHandler? = null
    private fun updateDocument(snapshot: Snapshot?) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return
        shellScript?.remove()
        shellScript = WebViewCompat.addDocumentStartJavaScript(bridge.webView,
            LauncherShell.script(context, true, snapshot), setOf(GAME_ORIGIN))
    }
    internal fun startAccount(state: AccountState) {
        updateDocument(state.snapshot)
        events = AccountEvents(state.snapshot?.userId, state.generation)
    }

    private fun request(call: PluginCall, block: suspend () -> JSObject) {
        activity.lifecycleScope.launch {
            try { call.resolve(block()) }
            catch (_: ChallengeCancelled) { call.reject("Challenge cancelled", "cancelled") }
            catch (e: CancellationException) { throw e }
            catch (_: Exception) { call.reject("Session unavailable", "unavailable") }
        }
    }
    @PluginMethod(returnType = PluginMethod.RETURN_NONE)
    override fun addListener(call: PluginCall) {
        super.addListener(call)
        if (call.getString("eventName") == "account") resumeAccount()
    }

    private suspend fun syncAccount() {
        val owner = game.account?.owner ?: return
        if (!foreground) return
        events.deliver(owner.accountState(), hasListeners("account"), ::updateDocument) { event, retain ->
            notifyListeners("account", JSObject(event.toString()), retain)
        }
    }

    override fun handleOnPause() { foreground = false }
    override fun handleOnResume() {
        foreground = true
        resumeAccount()
    }
    private fun resumeAccount() {
        if (game.account != null) activity.lifecycleScope.launch {
            try { syncAccount() } catch (e: CancellationException) { throw e }
            catch (_: Exception) { /* Retry when the store is available again. */ }
        }
    }

    @PluginMethod
    fun sessionToken(call: PluginCall) = request(call) {
        val token = requireNotNull(game.account).owner.token(call.getBoolean("fresh", false) == true)
        syncAccount()
        JSObject().put("token", token ?: JSONObject.NULL)
    }

    @PluginMethod
    fun ensureSession(call: PluginCall) = request(call) {
        val snapshot = requireNotNull(game.account).ensure(activity)
        syncAccount()
        JSObject(snapshot.publicJson().toString())
    }

    @PluginMethod
    fun signOut(call: PluginCall) = request(call) {
        val owner = requireNotNull(game.account).owner
        if (call.data.length() == 0) owner.signOut()
        else {
            require(call.getBoolean("gone") == true)
            val removed = owner.markGone(requireNotNull(call.getString("userId")), requireNotNull(call.getInt("generation")))
            if (!removed) return@request JSObject()
        }
        syncAccount()
        JSObject()
    }

    @PluginMethod
    fun ackGone(call: PluginCall) = request(call) {
        requireNotNull(game.account).owner.ackGone(requireNotNull(call.getString("userId")))
        JSObject()
    }

    @PluginMethod
    fun openAccount(call: PluginCall) = openAccountSheet(call, game.account) { account, what, dismiss ->
        activity.runOnUiThread {
            presentAccount(activity, account, what) { completed ->
                activity.lifecycleScope.launch {
                    try { syncAccount() } catch (e: CancellationException) { throw e } catch (_: Exception) { /* resume retries it */ }
                    dismiss(completed)
                }
            }
        }
    }

    @PluginMethod
    fun bootstrap(call: PluginCall) = request(call) {
        val state = game.account?.owner?.accountState()
        LauncherShell.data(context, state != null, state?.snapshot).put("gone", JSArray(state?.gone.orEmpty()))
    }

    @PluginMethod
    fun exitToLauncher(call: PluginCall) {
        activity.runOnUiThread { (activity as? Host)?.exitToLauncher() }
        call.resolve()
    }
}

internal fun openAccountSheet(call: PluginCall, account: GameAccount?,
                              present: (GameAccount, String?, (Boolean) -> Unit) -> Unit) {
    fun resolve(completed: Boolean) = call.resolve(JSObject().put("completed", completed))
    if (account == null) resolve(false) else present(account, call.getString("what"), ::resolve)
}
