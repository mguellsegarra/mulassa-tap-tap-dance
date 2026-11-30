package cat.mulassa.games.launcher

import android.content.SharedPreferences
import android.content.Context
import android.content.pm.ApplicationInfo
import android.app.Activity
import cat.mulassa.games.session.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.*
import org.json.JSONObject
import java.security.MessageDigest

internal enum class SessionGate { WEB, RESET, ACTIVE, BLOCKED }

internal fun sessionGate(enabled: Boolean, adapter: Int, migrated: Boolean, embeddedAdapter: Int) = when {
    !enabled -> SessionGate.WEB
    embeddedAdapter < 1 -> if (migrated) SessionGate.BLOCKED else SessionGate.WEB
    adapter >= 1 -> SessionGate.ACTIVE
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
    private fun prefs(ctx: Context) = ctx.getSharedPreferences("launcher", Context.MODE_PRIVATE)
    fun enabled(ctx: Context) = ctx.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0 &&
        prefs(ctx).getBoolean("native-session", false)
    fun setEnabled(ctx: Context, on: Boolean) = prefs(ctx).edit().putBoolean("native-session", on).apply()

    private val lock = Mutex()
    val preparing get() = lock.isLocked
    private var shared: SessionOwner? = null
    private var project: String? = null

    internal fun adapter(ctx: Context, bundle: WebBundle) = bundle.open(ctx, "/catalogue.json")?.bufferedReader()?.use {
        runCatching { JSONObject(it.readText()).optInt("sessionAdapter") }.getOrDefault(0)
    } ?: 0

    fun ownsSession(ctx: Context): Boolean {
        // A staged import must also resume on a capable bundle.
        val stored = ctx.getSharedPreferences("mulassa-session", Context.MODE_PRIVATE)
        return stored.contains("owner") || stored.contains("legacy-staged")
    }

    fun launchBundle(ctx: Activity): WebBundle? {
        var bundle = WebBundle.active(ctx)
        val migrated = ownsSession(ctx)
        val embeddedAdapter = adapter(ctx, WebBundle(null))
        val activeAdapter = if (bundle.dir == null) embeddedAdapter else adapter(ctx, bundle)
        when (sessionGate(enabled(ctx), activeAdapter, migrated, embeddedAdapter)) {
            SessionGate.WEB -> return null
            SessionGate.RESET -> {
                LiveUpdate.resetToEmbedded(ctx)
                bundle = WebBundle.active(ctx)
                check(bundle.dir == null && adapter(ctx, bundle) >= 1)
            }
            SessionGate.BLOCKED -> error("No compatible embedded session adapter")
            SessionGate.ACTIVE -> Unit
        }
        LiveUpdate.guardRollback(ctx)
        return bundle
    }

    suspend fun prepare(ctx: Activity, bundle: WebBundle): GameAccount = lock.withLock {
        check(WebBundle.active(ctx).dir == bundle.dir)
        val config = JSONObject(bundle.open(ctx, "/app-config.json")!!.bufferedReader().use { it.readText() })
        val url = config.getString("supabaseUrl")
        val embedded = JSONObject(WebBundle(null).open(ctx, "/app-config.json")!!.bufferedReader().use { it.readText() })
        check(url == embedded.getString("supabaseUrl") && (project == null || project == url))
        val owner = shared ?: withContext(Dispatchers.IO) {
            SessionOwner(url, config.getString("publishableKey"), KeystoreSecureStore(ctx.applicationContext))
        }.also { shared = it; project = url }
        migrate(ctx.getSharedPreferences("mulassa-session", Context.MODE_PRIVATE), owner) { LegacyDocument(ctx) }
        GameAccount(owner, bundle, config.getString("turnstileSiteKey"), url, config.getString("publishableKey"))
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
