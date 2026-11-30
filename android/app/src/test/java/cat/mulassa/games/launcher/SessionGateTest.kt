package cat.mulassa.games.launcher

import cat.mulassa.games.session.Snapshot
import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.json.JSONObject
import com.getcapacitor.CapConfig
import org.junit.Test

class SessionGateTest {
    @Test fun disabledAlwaysUsesWeb() {
        for (version in 0..2) for (migrated in listOf(false, true))
            assertEquals(SessionGate.WEB, sessionGate(false, version, migrated, 1))
    }

    @Test fun enabledRequiresCompatibleBundleAfterMigration() {
        assertEquals(SessionGate.WEB, sessionGate(true, 0, false, 1))
        assertEquals(SessionGate.RESET, sessionGate(true, 0, true, 1))
        for (migrated in listOf(false, true))
            assertEquals(SessionGate.ACTIVE, sessionGate(true, 2, migrated, 1))
    }

    @Test fun embeddedRollbackTargetMustDeclareTheAdapter() {
        for (active in 0..1) {
            assertEquals(SessionGate.WEB, sessionGate(true, active, false, embeddedAdapter = 0))
            assertEquals(SessionGate.BLOCKED, sessionGate(true, active, true, embeddedAdapter = 0))
        }
    }

    @Test fun captchaNeedsBothWebViewFeatures() {
        val listener = androidx.webkit.WebViewFeature.WEB_MESSAGE_LISTENER
        val script = androidx.webkit.WebViewFeature.DOCUMENT_START_SCRIPT
        for (available in listOf(emptySet(), setOf(listener), setOf(script), setOf(listener, script)))
            assertEquals(available.size == 2, supportsAccountBridge(available::contains, false, GAME_ORIGIN, null, emptyList()))
    }

    @Suppress("DEPRECATION")
    @Test fun gameConfigDisablesCapacitorResultLoggingEvenWhenRequested() {
        val json = JSONObject("""{"android":{"loggingBehavior":"production"}}""")
        assertTrue(CapConfig(null, json).isLoggingEnabled)
        configureGameBridge(json, "/index.html", 140)
        assertEquals("none", json.getJSONObject("android").getString("loggingBehavior"))
        assertFalse(CapConfig(null, json).isLoggingEnabled)
    }

    @Test fun nativeSessionRequiresMainFrameTransportRestrictedToTheGameOrigin() {
        assertTrue(supportsAccountBridge({ true }, false, GAME_ORIGIN, null, emptyList()))
        assertFalse(supportsAccountBridge({ false }, false, GAME_ORIGIN, null, emptyList()))
        assertFalse(supportsAccountBridge({ true }, true, GAME_ORIGIN, null, emptyList()))
        assertFalse(supportsAccountBridge({ true }, false, "https://other.invalid", null, emptyList()))
        assertFalse(supportsAccountBridge({ true }, false, GAME_ORIGIN, "https://other.invalid", emptyList()))
        assertFalse(supportsAccountBridge({ true }, false, GAME_ORIGIN, null, listOf("*")))
    }

    @Test fun signOutReportsAChangeWithoutDeletingStats() {
        val expected = """{"type":"changed","userId":null,"prevUserId":"old","generation":7}"""
        assertEquals(Json.parseToJsonElement(expected), accountEvent(null, "old", 7))
    }

    @Test fun rejectedRefreshNamesTheDeletedAccount() {
        val expected = """{"type":"gone","userId":"old","prevUserId":"old","generation":7}"""
        assertEquals(Json.parseToJsonElement(expected), accountEvent(null, "old", 7, gone = "old"))
    }

    @Test fun publicSnapshotContainsOnlyIdentityAndGeneration() {
        val snapshot = Snapshot("guest", "private-bearer", true, "", 3)
        assertEquals(Json.parseToJsonElement("""{"userId":"guest","anonymous":true,"email":"","generation":3}"""),
            snapshot.publicJson())
    }
}
