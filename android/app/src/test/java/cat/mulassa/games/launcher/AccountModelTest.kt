package cat.mulassa.games.launcher

import android.app.Activity
import cat.mulassa.games.R
import cat.mulassa.games.session.SessionOwner
import cat.mulassa.games.session.SecureStore
import mockwebserver3.*
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.*
import org.junit.Test
import org.mockito.Mockito.mock
import java.util.concurrent.CopyOnWriteArrayList

class AccountModelTest {
    private val mail = "dancer@example.invalid"
    private val guest = "old-guest"
    private val member = "returning-member"
    private val server = MockWebServer().apply { start() }
    private val url = server.url("/").toString().trimEnd('/')
    private val store = object : SecureStore {
        val records = mutableMapOf<String, String>()
        override fun read(name: String) = records[name]
        override fun write(name: String, value: String?) { if (value == null) records.remove(name) else records[name] = value }
        override fun replaceLostKey() = error("unexpected key loss")
    }
    private val owner = SessionOwner(url, "public-test-key", store)
    private val game = GameAccount(owner, WebBundle(null), "challenge-key", url, "public-test-key")
    private val sheet = AccountModel(mock(Activity::class.java)) { _, _ -> "solved" }
    private data class Request(val path: String, val bearer: String?, val body: JSONObject)
    private val calls = CopyOnWriteArrayList<Request>()
    private var alias: String? = null
    private var updateError: String? = null
    private var emailError: String? = null
    private var rejectCode = false
    private var guestStillAnonymous = true
    private var deleteAccepted = true
    private var onDelete: () -> Unit = {}
    private var serverRunning = true

    private fun user(id: String, anonymous: Boolean) = JSONObject().put("id", id)
        .put("aud", "authenticated").put("is_anonymous", anonymous)
    private fun session(id: String, anonymous: Boolean) = JSONObject()
        .put("access_token", "token-$id").put("refresh_token", "refresh-$id")
        .put("expires_in", 3600).put("token_type", "bearer").put("user", user(id, anonymous))

    init {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val path = request.url.encodedPath
                val body = JSONObject(request.body?.utf8().orEmpty().ifBlank { "{}" })
                val bearer = request.headers["Authorization"]
                calls += Request(path, bearer, body)
                var status = 200
                val result: Any = when (path) {
                    "/auth/v1/signup" -> session(guest, true)
                    "/auth/v1/user" -> if (request.method == "PUT" && emailError != null) {
                        status = 422
                        JSONObject().put("error_code", emailError).put("msg", "Rejected")
                    } else user(guest, guestStillAnonymous)
                    "/auth/v1/otp", "/auth/v1/logout" -> "{}"
                    "/auth/v1/verify" -> if (rejectCode) {
                        status = 400
                        """{"error_code":"otp_expired","msg":"Expired"}"""
                    } else session(if (body.optString("type") == "email_change") guest else member, false)
                    "/rest/v1/rpc/update_alias" -> if (updateError != null) {
                        status = 400
                        JSONObject().put("message", updateError)
                    } else {
                        alias = body.getString("p_alias")
                        "{}"
                    }
                    "/rest/v1/rpc/my_profile_v2" -> alias?.let {
                        org.json.JSONArray().put(JSONObject().put("alias", it).put("verified", false))
                    } ?: "[]"
                    "/functions/v1/delete-player" -> { onDelete(); JSONObject().put("deleted", deleteAccepted) }
                    else -> { status = 404; "{}" }
                }
                return MockResponse.Builder().code(status).addHeader("Content-Type", "application/json").body(result.toString()).build()
            }
        }
    }

    @After fun stop() { if (serverRunning) server.close() }

    private suspend fun namedGuest() {
        owner.signInAnonymously("initial")
        alias = "Drac"
        sheet.start(game, "link")
        assertEquals(Page.EMAIL, sheet.page)
        sheet.email = mail
        calls.clear()
    }

    private suspend fun chooseExisting() {
        namedGuest()
        emailError = "email_exists"
        sheet.sendCode()
        assertEquals(Page.EXISTS, sheet.page)
        sheet.switchProfile()
        assertEquals(Page.CODE, sheet.page)
        assertFalse(sheet.completed)
        assertEquals(listOf("/auth/v1/user", "/auth/v1/otp"), calls.map { it.path })
        assertEquals(mail, calls.last().body.getString("email"))
    }

    @Test fun createEnsuresSessionBeforeSavingNormalizedAlias() = runBlocking {
        sheet.start(game, "prompt")
        assertEquals(Page.CREATE, sheet.page)
        assertFalse(sheet.completed)
        sheet.create("Pa·u")
        assertEquals(R.string.services_alias_chars, sheet.error)
        assertTrue(calls.isEmpty())
        sheet.create("  Col.la  ")
        assertEquals(listOf("/auth/v1/signup", "/rest/v1/rpc/update_alias", "/rest/v1/rpc/my_profile_v2"), calls.map { it.path })
        assertEquals("Bearer token-$guest", calls[1].bearer)
        assertEquals("Col·la", sheet.profile?.alias)
        assertEquals(Page.HOME, sheet.page)
        assertTrue(sheet.completed)
    }

    @Test fun createMapsTakenInvalidAndOffline() = runBlocking {
        sheet.start(game, "create")
        for ((reason, message) in mapOf("leaderboard_alias_taken" to R.string.services_board_taken,
            "leaderboard_invalid_alias" to R.string.services_alias_blocked)) {
            updateError = reason
            sheet.create("Drac")
            assertEquals(reason, message, sheet.error)
            assertFalse(sheet.completed)
        }
        server.close()
        serverRunning = false
        sheet.create("Drac")
        assertEquals(R.string.services_board_unavailable, sheet.error)
        assertEquals(Page.CREATE, sheet.page)
    }

    @Test fun confirmUsesEmailChangeAndKeepsIdentity() = runBlocking {
        namedGuest()
        emailError = "validation_failed"
        sheet.sendCode()
        assertEquals(Page.EMAIL, sheet.page)
        emailError = null
        sheet.sendCode()
        assertEquals(mail, calls.last().body.getString("email"))
        assertEquals(Page.CODE, sheet.page)
        sheet.verify("123")
        assertEquals(R.string.services_board_code, sheet.error)
        assertFalse(sheet.completed)
        sheet.verify("123456")
        val otp = calls.single { it.path == "/auth/v1/verify" }.body
        assertEquals(listOf(mail, "123456", "email_change"), listOf("email", "token", "type").map(otp::getString))
        assertEquals(guest, owner.snapshot()?.userId)
        assertTrue(sheet.completed)
    }

    @Test fun switchDeletesOnlyVerifiedAbandonedGuest() = runBlocking {
        chooseExisting()
        rejectCode = true
        sheet.verify("111111")
        assertEquals(R.string.services_board_code, sheet.error)
        assertEquals(guest, owner.snapshot()?.userId)
        assertFalse(sheet.completed)
        assertFalse(calls.any { it.path.endsWith("/delete-player") })
        rejectCode = false
        calls.clear()
        sheet.verify("222222")
        assertEquals(listOf("/auth/v1/verify", "/auth/v1/user", "/functions/v1/delete-player", "/rest/v1/rpc/my_profile_v2"), calls.map { it.path })
        assertEquals("email", calls.first().body.getString("type"))
        assertEquals(listOf("Bearer token-$guest", "Bearer token-$guest", "Bearer token-$member"), calls.drop(1).map { it.bearer })
        assertEquals(member, owner.snapshot()?.userId)
        assertEquals(listOf(guest), owner.pendingGone())
        assertTrue(sheet.completed)
    }

    @Test fun cancelledSwitchOrFormerGuestKeepsProfile() = runBlocking {
        chooseExisting()
        sheet.back()
        assertEquals(Page.EMAIL, sheet.page)
        assertEquals(guest, owner.snapshot()?.userId)
        assertFalse(calls.any { it.path.endsWith("/delete-player") })
        sheet.sendCode()
        sheet.switchProfile()
        guestStillAnonymous = false
        sheet.verify("123456")
        assertEquals(member, owner.snapshot()?.userId)
        assertTrue(owner.pendingGone().isEmpty())
        assertFalse(calls.any { it.path.endsWith("/delete-player") })
    }

    @Test fun recoverAndSignOutKeepStats() = runBlocking {
        sheet.start(game, "recover")
        assertEquals(Page.SIGNIN, sheet.page)
        sheet.email = mail
        sheet.sendCode()
        sheet.verify("123456")
        assertEquals(member, owner.snapshot()?.userId)
        val nextSheet = AccountModel(mock(Activity::class.java))
        nextSheet.start(game, null)
        assertFalse(nextSheet.completed)
        nextSheet.signOut()
        assertTrue(nextSheet.completed)
        assertNull(owner.snapshot())
        assertTrue(owner.pendingGone().isEmpty())
        assertFalse(calls.any { it.path.endsWith("/delete-player") })
    }

    @Test fun staleDeletionCannotClearReplacementSession() = runBlocking {
        namedGuest()
        onDelete = { runBlocking { owner.signInAnonymously("new-generation") } }
        sheet.delete()
        assertEquals(guest, owner.snapshot()?.userId)
        assertTrue(owner.pendingGone().isEmpty())
        assertFalse(sheet.completed)

        // The sheet still shows the old guest while another game recovers its member.
        owner.verifyCode(mail, "123456", io.github.jan.supabase.auth.OtpType.Email.EMAIL)
        calls.clear()
        sheet.delete()
        assertFalse(calls.any { it.path.endsWith("/delete-player") })
        assertEquals(member, owner.snapshot()?.userId)
    }

    @Test fun deleteRequiresServerConfirmationBeforeMarkingCurrentSessionGone() = runBlocking {
        namedGuest()
        sheet.go(Page.DELETE)
        val generation = owner.generation()
        deleteAccepted = false
        sheet.delete()
        assertEquals(guest, owner.snapshot()?.userId)
        assertFalse(sheet.completed)
        deleteAccepted = true
        sheet.delete()
        assertEquals(List(2) { "Bearer token-$guest" }, calls.filter { it.path.endsWith("/delete-player") }.map { it.bearer })
        assertNull(owner.snapshot())
        assertEquals(generation + 1, owner.generation())
        assertEquals(listOf(guest), owner.pendingGone())
        assertTrue(sheet.completed)
    }
}
