package cat.mulassa.games.launcher

import android.content.Context
import android.util.AttributeSet
import android.webkit.WebView
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.getcapacitor.CapConfig
import com.getcapacitor.CapacitorWebView

// Capacitor does not expose which transport its MessageHandler actually installed.
class GameWebView(context: Context, attrs: AttributeSet) : CapacitorWebView(context, attrs) {
    internal var hasLegacyBridge = false
        private set

    private var holding = false
    private var pendingUrl: String? = null

    internal fun holdNavigation() { holding = true }
    internal fun resumeNavigation() {
        holding = false
        pendingUrl?.let { super.loadUrl(it) }
        pendingUrl = null
    }

    override fun loadUrl(url: String) {
        if (holding) pendingUrl = url else super.loadUrl(url)
    }

    override fun addJavascriptInterface(obj: Any, name: String) {
        if (name == "androidBridge") hasLegacyBridge = true
        super.addJavascriptInterface(obj, name)
    }
}

internal fun supportsAccountBridge(features: (String) -> Boolean, legacy: Boolean, origin: String,
                                   serverUrl: String?, allowNavigation: List<String>) =
    supportsCaptcha(features) && !legacy && origin == GAME_ORIGIN && serverUrl == null && allowNavigation.isEmpty()

internal fun supportsAccountBridge(config: CapConfig) = supportsAccountBridge(
    WebViewFeature::isFeatureSupported, config.isUsingLegacyBridge,
    "${config.androidScheme}://${config.hostname}", config.serverUrl, config.allowNavigation.orEmpty().toList())

// The launcher has no game bridge yet. Verify installation on its WebView before taking ownership.
internal fun launcherAccountBridge(ctx: Context): Boolean {
    if (!supportsAccountBridge(CapConfig.loadDefault(ctx))) return false
    val web = WebView(ctx)
    try {
        WebViewCompat.addWebMessageListener(web, "androidBridge", setOf(GAME_ORIGIN)) { _, _, _, _, _ -> }
        WebViewCompat.addDocumentStartJavaScript(web, "", setOf(GAME_ORIGIN))
        return true
    } finally { web.destroy() }
}

internal class AccountBridgeUnavailable : IllegalStateException("Native session requires an isolated game bridge")
