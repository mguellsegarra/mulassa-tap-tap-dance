package cat.mulassa.games.launcher

import android.content.SharedPreferences
import android.webkit.ValueCallback
import android.webkit.WebView
import cat.mulassa.games.session.SessionOwner
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.*
import org.junit.Assert.*
import org.junit.Test
import org.mockito.Mockito.*
import java.security.MessageDigest

@OptIn(ExperimentalCoroutinesApi::class)
class GameAccountLaunchTest {
    @Test fun ownedSessionCannotStartWebAtPreflightOrAfterBridgeInstallation() = runTest {
        for (supported in listOf(false, true)) {
            val failure = CompletableDeferred<Exception>()
            val events = mutableListOf<String>()
            val launch = GameAccountLaunch({ true }, { failure.complete(it) }, { events += "uncover" })
            launch.start({ true }, { supported }, { WebBundle(null) }, { events += "start web" }) {
                events += "hold"
                launch {
                    launch.finish({ false }, { events += "native" }, { events += "web auth" }, { events += "navigate" })
                }
            }
            runCurrent()
            assertEquals(if (supported) listOf("hold") else emptyList<String>(), events)
            assertTrue(failure.isCompleted)
            assertTrue(failure.await() is AccountBridgeUnavailable)
        }
    }

    @Test fun unownedSessionCanUseWebWhenInstalledBridgeIsUnavailable() = runTest {
        val events = mutableListOf<String>()
        val launch = GameAccountLaunch({ false }, { throw it }, { events += "uncover" })
        launch.finish({ false }, { fail("unexpected native migration") }, { events += "web auth" }, { events += "navigate" })
        assertEquals(listOf("web auth", "navigate", "uncover"), events)
    }

    @Test fun legacyReadAbortsAtTenSecondsWithCoverHeld() = runTest {
        // A stalled page load and a stalled JS callback share the same deadline.
        for (pageLoaded in listOf(false, true)) {
            val web = mock(WebView::class.java)
            val loaded = CompletableDeferred<Unit>()
            if (pageLoaded) loaded.complete(Unit)
            val document = LegacyDocument(web, loaded)
            val failure = CompletableDeferred<Exception>()
            var covered = true
            var navigated = false
            val gate = GameAccountLaunch({ true }, { failure.complete(it) }, { covered = false })
            backgroundScope.launch {
                gate.finish({ true }, { document.read() }, { fail("unexpected web auth") }, { navigated = true })
            }
            advanceTimeBy(9_999)
            runCurrent()
            assertFalse(failure.isCompleted)
            advanceTimeBy(1)
            runCurrent()
            assertTrue("deadline elapsed", failure.isCompleted)
            assertTrue(failure.await() is LegacyStorageTimeout)
            assertTrue("cover released during failed preparation", covered)
            assertFalse(navigated)
        }
    }

    @Test fun pendingCleanupSurvivesStalledRemovalAndClearsOnSuccessfulRetry() = runTest {
        val raw = "old account"
        val digest = MessageDigest.getInstance("SHA-256").digest(raw.toByteArray()).joinToString("") { "%02x".format(it) }
        val prefs = mock(SharedPreferences::class.java)
        val editor = mock(SharedPreferences.Editor::class.java)
        val marker = "legacy-cleanup"
        var pending: String? = digest
        `when`(prefs.contains(marker)).thenAnswer { pending != null }
        `when`(prefs.getString(marker, null)).thenAnswer { pending }
        `when`(prefs.edit()).thenReturn(editor)
        `when`(editor.remove(marker)).thenReturn(editor)
        `when`(editor.commit()).thenAnswer { pending = null; true }
        val owner = mock(SessionOwner::class.java)
        `when`(owner.migrationDone()).thenReturn(true)
        var removals = 0
        suspend fun migrate(acknowledgeRemoval: Boolean) {
            val web = mock(WebView::class.java)
            doAnswer {
                val script = it.getArgument<String>(0)
                val callback = it.getArgument<ValueCallback<String>>(1)
                if (script.contains("removeItem")) {
                    removals++
                    assertEquals("marker must survive until removal succeeds", digest, pending)
                    if (acknowledgeRemoval) callback.onReceiveValue("true")
                } else callback.onReceiveValue("""["old account"]""")
            }.`when`(web).evaluateJavascript(anyString(), any())
            NativeSessions.migrate(prefs, owner) { LegacyDocument(web, CompletableDeferred(Unit)) }
        }

        try {
            migrate(false)
            fail("unacknowledged removal succeeded")
        } catch (_: LegacyStorageTimeout) { }
        assertEquals(digest, pending)
        migrate(true)
        assertEquals(2, removals)
        verify(editor).remove(marker)
        assertNull(pending)
    }
}
