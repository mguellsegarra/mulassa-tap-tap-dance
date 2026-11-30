package cat.mulassa.games.launcher

import android.app.Activity
import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.res.AssetManager
import java.io.File
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.Mockito.*
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class NativeBundleTest {
    private val activity = spy(Robolectric.buildActivity(Activity::class.java).get())
    private val assets = mock(AssetManager::class.java)
    private val config = """{"supabaseUrl":"https://example.test","publishableKey":"test-key","turnstileSiteKey":"test-site"}"""
    init {
        doReturn(assets).`when`(activity).assets
        `when`(assets.open("public/catalogue.json")).thenAnswer { """{"sessionAdapter":1}""".byteInputStream() }
        `when`(assets.open("public/app-config.json")).thenAnswer { config.byteInputStream() }
    }

    @Test fun freshInstallSelectsEmbeddedForNativeAuthInReleaseAndDebug() {
        for (flags in listOf(0, ApplicationInfo.FLAG_DEBUGGABLE)) {
            doReturn(ApplicationInfo().apply { this.flags = flags }).`when`(activity).applicationInfo
            assertNull(requireNotNull(NativeSessions.launchBundle(activity)).dir)
        }
    }

    @Test fun alreadyActiveIncapableBundleUsesWebUntilNativeOwnsTheSession() {
        val dir = File(activity.filesDir, "versions/legacy").apply { mkdirs() }
        File(dir, "catalogue.json").writeText("{}")
        val info = activity.packageManager.getPackageInfo(activity.packageName, 0)
        activity.getSharedPreferences("CapWebViewSettings", Context.MODE_PRIVATE).edit()
            .putString("lastBinaryVersionCode", info.longVersionCode.toString())
            .putString("lastBinaryVersionName", info.versionName.orEmpty())
            .putString("serverBasePath", dir.path).commit()
        assertNull(NativeSessions.launchBundle(activity))
        assertEquals(dir, WebBundle.active(activity).dir)
        activity.getSharedPreferences("mulassa-session", Context.MODE_PRIVATE).edit()
            .putString("owner", "owned").commit()
        assertNull(requireNotNull(NativeSessions.launchBundle(activity)).dir)
        assertNull(WebBundle.active(activity).dir)
    }

    @Test fun invalidConfigLeavesWebOwnershipAloneAndBlocksAnOwnedSession() {
        val invalid = listOf("{}", config.replace("test-key", ""), config.replace("https://example.test", "invalid"))
        val prefs = activity.getSharedPreferences("mulassa-session", Context.MODE_PRIVATE)
        for (json in invalid) {
            `when`(assets.open("public/app-config.json")).thenAnswer { json.byteInputStream() }
            assertNull(NativeSessions.launchBundle(activity))
            prefs.edit().putString("legacy-staged", "pending").commit()
            assertThrows(IllegalStateException::class.java) { NativeSessions.launchBundle(activity) }
            prefs.edit().remove("legacy-staged").commit()
        }
    }

    @Test fun compatibleUpdateMustPointAtEmbeddedProject() {
        val dir = File(activity.filesDir, "versions/new").apply { mkdirs() }
        File(dir, "catalogue.json").writeText("""{"sessionAdapter":1}""")
        val file = File(dir, "app-config.json")
        file.writeText(config.replace("example.test", "other.test"))
        assertFalse(NativeSessions.acceptsUpdate(activity, WebBundle(dir)))
        file.writeText(config)
        assertTrue(NativeSessions.acceptsUpdate(activity, WebBundle(dir)))
    }

    @Test fun incapableUpdateCannotReplaceEmbeddedBeforeFirstGame() {
        val dir = File(activity.filesDir, "versions/old").apply { mkdirs() }
        File(dir, "index.html").writeText("old game")
        File(dir, "catalogue.json").writeText("""{"schema":1,"minBridge":1,"games":[]}""")
        assertFalse(LiveUpdate.use(activity, "old", "old-build"))
        assertTrue(activity.getSharedPreferences("CapWebViewSettings", Context.MODE_PRIVATE)
            .getString("serverBasePath", "").isNullOrEmpty())
    }
}
