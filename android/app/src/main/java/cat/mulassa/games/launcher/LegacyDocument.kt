package cat.mulassa.games.launcher

import android.content.Context
import android.webkit.WebView
import android.webkit.WebViewClient
import kotlinx.coroutines.CompletableDeferred
import java.io.IOException
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONArray

internal const val GAME_ORIGIN = "https://app.mulassa.cat"

internal class LegacyStorageTimeout : IOException("Legacy storage timed out")

// A binary-owned blank document. loadDataWithBaseURL gives it the game origin in the default WebView store.
internal class LegacyDocument(private val web: WebView, private val loaded: CompletableDeferred<Unit>) {
    constructor(ctx: Context) : this(WebView(ctx), CompletableDeferred()) {
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            blockNetworkLoads = true
            allowFileAccess = false
            allowContentAccess = false
        }
        web.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView, url: String) { loaded.complete(Unit) }
        }
        web.loadDataWithBaseURL("$GAME_ORIGIN/app/migration.html", "<!doctype html><title></title>", "text/html", "UTF-8", null)
    }

    private suspend fun eval(script: String): String = withTimeoutOrNull(10_000) {
        loaded.await()
        val result = CompletableDeferred<String>()
        web.evaluateJavascript(script) { result.complete(it) }
        result.await()
    } ?: throw LegacyStorageTimeout()
    suspend fun read(): String? {
        val result = JSONArray(eval("[window.legacy = localStorage.getItem('mulassa-leaderboard-session')]"))
        return if (result.isNull(0)) null else result.getString(0)
    }
    suspend fun removeIfUnchanged() {
        check(eval("""(()=>{const k='mulassa-leaderboard-session';if(localStorage.getItem(k)===window.legacy)localStorage.removeItem(k);return true})()""") == "true")
    }
    fun close() = web.destroy()
}
