package cat.mulassa.games.launcher

import android.app.Activity
import android.app.Dialog
import android.net.Uri
import android.view.Gravity
import android.view.ViewGroup
import android.webkit.*
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import kotlinx.coroutines.CompletableDeferred
import org.json.JSONObject

internal class ChallengeCancelled : Exception()

internal fun supportsCaptcha(supported: (String) -> Boolean) =
    supported(WebViewFeature.WEB_MESSAGE_LISTENER) && supported(WebViewFeature.DOCUMENT_START_SCRIPT)

internal suspend fun challenge(ctx: Activity, account: GameAccount): String {
    check(supportsCaptcha(WebViewFeature::isFeatureSupported) && account.siteKey.isNotBlank())
    val url = Uri.parse("$GAME_ORIGIN/app/captcha.html").buildUpon()
        .appendQueryParameter("sitekey", account.siteKey).appendQueryParameter("lang", AppLanguage.code).build()
    val page = account.bundle.open(ctx, "/app/captcha.html")!!.use { it.readBytes() }
    val result = CompletableDeferred<String>()
    val dialog = Dialog(ctx)
    val web = WebView(ctx)
    try {
        web.settings.apply { javaScriptEnabled = true; allowFileAccess = false; allowContentAccess = false }
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) =
                request.isForMainFrame || request.url.scheme != "https" || request.url.host != "challenges.cloudflare.com"
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                when {
                    request.isForMainFrame && request.url == url -> WebResourceResponse("text/html", "UTF-8", page.inputStream())
                    request.url.scheme == "https" && request.url.host == "challenges.cloudflare.com" -> null
                    else -> WebResourceResponse("text/plain", "UTF-8", 403, "Forbidden", emptyMap(), null)
                }
        }
        WebViewCompat.addWebMessageListener(web, "MulassaCaptchaPort", setOf(GAME_ORIGIN)) { _, message, _, main, _ ->
            if (main) {
                val msg = runCatching { JSONObject(message.data.orEmpty()) }.getOrNull()
                val token = msg?.optString("token").orEmpty()
                if (msg?.optString("type") == "token" && token.isNotBlank()) result.complete(token)
                else result.completeExceptionally(IllegalStateException("Challenge unavailable"))
            }
        }
        WebViewCompat.addDocumentStartJavaScript(web,
            "window.MulassaCaptcha={post:m=>window.MulassaCaptchaPort.postMessage(m)}", setOf(GAME_ORIGIN))
        dialog.setContentView(web)
        dialog.setOnCancelListener { result.completeExceptionally(ChallengeCancelled()) }
        dialog.window?.setGravity(Gravity.BOTTOM)
        dialog.show()
        dialog.window?.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, (ctx.resources.displayMetrics.density * 320).toInt())
        web.loadUrl(url.toString())
        return result.await()
    } finally {
        dialog.dismiss()
        (web.parent as? ViewGroup)?.removeView(web)
        web.destroy()
    }
}
