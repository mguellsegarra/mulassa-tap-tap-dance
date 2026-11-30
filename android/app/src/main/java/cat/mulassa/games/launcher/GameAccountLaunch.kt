package cat.mulassa.games.launcher

import kotlinx.coroutines.CancellationException

// Preflight runs synchronously in onCreate. Recheck the installed transport before releasing navigation.
internal class GameAccountLaunch(
    private val ownsSession: () -> Boolean,
    private val abort: (Exception) -> Unit,
    private val releaseCover: () -> Unit,
) {
    private fun available(isolated: Boolean): Boolean {
        val owned = ownsSession()
        if (!isolated && owned) throw AccountBridgeUnavailable()
        return isolated
    }

    fun start(enabled: () -> Boolean, supported: () -> Boolean, selectBundle: () -> WebBundle?,
              startWeb: () -> Unit, startHeld: (WebBundle) -> Unit) {
        val bundle = try {
            if (enabled() && available(supported())) selectBundle() else null
        } catch (e: Exception) { abort(e); return }
        if (bundle == null) startWeb() else startHeld(bundle)
    }

    suspend fun finish(isolated: () -> Boolean, prepareNative: suspend () -> Unit,
                       prepareWeb: () -> Unit, resume: () -> Unit) {
        try {
            if (available(isolated())) prepareNative() else prepareWeb()
            resume()
            releaseCover()
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) { abort(e) }
    }
}
