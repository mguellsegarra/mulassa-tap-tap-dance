package cat.mulassa.games.launcher

import android.content.SharedPreferences
import android.content.Context
import android.app.Activity
import cat.mulassa.games.session.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.*
import org.json.JSONObject
import java.net.URI
import java.security.MessageDigest

internal enum class SessionGate { WEB, RESET, ACTIVE, BLOCKED }

internal fun sessionGate(capable: Boolean, migrated: Boolean, embeddedCapable: Boolean) = when {
    !embeddedCapable -> if (migrated) SessionGate.BLOCKED else SessionGate.WEB
    capable -> SessionGate.ACTIVE
    migrated -> SessionGate.RESET
    else -> SessionGate.WEB
}

internal fun Snapshot.publicJson() = buildJsonObject {
    put("userId", userId)
    put("anonymous", anonymous)
    put("email", email)
    put("generation", generation)
}

internal data class GameAccount(val owner: SessionOwner, val bundle: WebBundle, val siteKey: String,
                                 val url: String, val key: String)

private val ensureLock = Mutex()

// The session, made on demand behind the native Turnstile sheet: the game's ensureSession and the Perfil's «Crea» share it.
internal suspend fun GameAccount.ensure(activity: Activity, captcha: suspend (Activity, GameAccount) -> String = ::challenge): Snapshot = ensureLock.withLock {
    owner.snapshot() ?: run {
        val generation = owner.generation()
        val token = captcha(activity, this)
        check(generation == owner.generation())
        owner.signInAnonymously(token)
    }
}

internal object NativeSessions {
    private val lock = Mutex()
    val preparing get() = lock.isLocked
    private var shared: SessionOwner? = null
    private var project: String? = null

    private fun adapter(ctx: Context, bundle: WebBundle) = bundle.open(ctx, "/catalogue.json")?.bufferedReader()?.use {
        runCatching { JSONObject(it.readText()).optInt("sessionAdapter") }.getOrDefault(0)
    } ?: 0

    private class Config(val url: String, val key: String, val siteKey: String)

    // A downloaded bundle may rotate public keys but must still address the embedded project.
    private fun config(ctx: Context, bundle: WebBundle): Config? {
        if (adapter(ctx, bundle) < 1) return null
        return runCatching {
            val json = JSONObject(bundle.open(ctx, "/app-config.json")!!.bufferedReader().use { it.readText() })
            val url = json.get("supabaseUrl") as String
            val uri = URI(url)
            require(uri.host != null && uri.userInfo == null && uri.query == null && uri.fragment == null)
            require(uri.scheme == "https" || (uri.scheme == "http" && uri.host in setOf("127.0.0.1", "localhost")))
            val key = json.get("publishableKey") as String
            val siteKey = json.get("turnstileSiteKey") as String
            require(key.isNotBlank() && siteKey.isNotBlank())
            Config(url, key, siteKey)
        }.getOrNull()
    }

    private fun compatibleConfig(ctx: Context, bundle: WebBundle, embedded: Config?): Config? {
        if (embedded == null || bundle.dir == null) return embedded
        return config(ctx, bundle)?.takeIf { it.url == embedded.url }
    }

    private fun gate(ctx: Context, bundle: WebBundle): SessionGate {
        val embedded = config(ctx, WebBundle(null))
        return sessionGate(compatibleConfig(ctx, bundle, embedded) != null, ownsSession(ctx), embedded != null)
    }

    // A capable binary keeps its session support even before the first game or migration.
    fun acceptsUpdate(ctx: Context, bundle: WebBundle): Boolean {
        val embedded = config(ctx, WebBundle(null)) ?: return !ownsSession(ctx)
        return compatibleConfig(ctx, bundle, embedded) != null
    }

    fun ownsSession(ctx: Context): Boolean {
        // A staged import must also resume on a capable bundle.
        val stored = ctx.getSharedPreferences("mulassa-session", Context.MODE_PRIVATE)
        return stored.contains("owner") || stored.contains("legacy-staged")
    }

    fun launchBundle(ctx: Activity): WebBundle? {
        var bundle = WebBundle.active(ctx)
        when (gate(ctx, bundle)) {
            SessionGate.WEB -> return null
            SessionGate.RESET -> {
                LiveUpdate.resetToEmbedded(ctx)
                bundle = WebBundle.active(ctx)
                check(bundle.dir == null && gate(ctx, bundle) == SessionGate.ACTIVE)
            }
            SessionGate.BLOCKED -> error("No compatible embedded session adapter")
            SessionGate.ACTIVE -> Unit
        }
        LiveUpdate.guardRollback(ctx)
        return bundle
    }

    suspend fun prepare(ctx: Activity, bundle: WebBundle): GameAccount = lock.withLock {
        check(WebBundle.active(ctx).dir == bundle.dir)
        val config = requireNotNull(compatibleConfig(ctx, bundle, config(ctx, WebBundle(null))))
        val url = config.url
        check(project == null || project == url)
        val owner = shared ?: withContext(Dispatchers.IO) {
            SessionOwner(url, config.key, KeystoreSecureStore(ctx.applicationContext))
        }.also { shared = it; project = url }
        migrate(ctx.getSharedPreferences("mulassa-session", Context.MODE_PRIVATE), owner) { LegacyDocument(ctx) }
        GameAccount(owner, bundle, config.siteKey, url, config.key)
    }

    internal suspend fun migrate(prefs: SharedPreferences, owner: SessionOwner, openDocument: () -> LegacyDocument) {
        val pending = "legacy-cleanup"
        if (owner.migrationDone() && !prefs.contains(pending)) return
        val doc = openDocument()
        try {
            val raw = doc.read()
            val digest = raw?.let { MessageDigest.getInstance("SHA-256").digest(it.toByteArray()).joinToString("") { b -> "%02x".format(b) } }
            if (!owner.migrationDone()) {
                if (!prefs.contains(pending) && digest != null) check(prefs.edit().putString(pending, digest).commit())
                owner.resumeLegacyImport()
                if (!owner.migrationDone()) {
                    val pair = raw?.let { runCatching { JSONObject(it) }.getOrNull() }
                    val access = (pair?.opt("access_token") as? String).orEmpty()
                    val refresh = (pair?.opt("refresh_token") as? String).orEmpty()
                    if (access.isEmpty() || refresh.isEmpty()) owner.finishEmptyImport()
                    else owner.importLegacy(access, refresh)
                }
            }
            if (raw != null && digest == prefs.getString(pending, null)) doc.removeIfUnchanged()
            check(prefs.edit().remove(pending).commit())
        } finally { doc.close() }
    }
}
