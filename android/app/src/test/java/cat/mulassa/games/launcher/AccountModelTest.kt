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
    private var nowMillis = 0L
    private var challenges = 0
    private val sheet = AccountModel(mock(Activity::class.java), { nowMillis }) { _, _ -> "solved-${++challenges}" }
    private data class Request(val path: String, val bearer: String?, val body: JSONObject)
    private val calls = CopyOnWriteArrayList<Request>()
    private var alias: String? = null
    private var updateError: String? = null
    private var emailError: String? = null
    private var authError: Pair<Int, String>? = null
    private var rejectCode = false
    private var guestStillAnonymous = true
    private var deleteAccepted = true
    private var onDelete: () -> Unit = {}
    private val publicId = "player-public-id"
    private var tapStats = "[]"
    private var popBest = "[]"
    private var popCard = "[]"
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
                if (path == "/auth/v1/otp" || path == "/auth/v1/verify") authError?.let { (status, code) ->
                    return MockResponse.Builder().code(status).addHeader("Content-Type", "application/json")
                        .body(JSONObject().put("error_code", code).put("msg", "Rejected").toString()).build()
                }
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
                        org.json.JSONArray().put(JSONObject().put("alias", it).put("verified", false).put("public_id", publicId))
                    } ?: "[]"
                    "/rest/v1/rpc/my_stats" -> tapStats
                    "/rest/v1/rpc/my_pop" -> popBest
                    "/rest/v1/rpc/get_pop_player" -> if (body.optString("p_public_id") == publicId) popCard else "[]"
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
        sheet.editEmail(mail)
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

    @Test fun statsCombineOwnPublishedRunsAndRecords() = runBlocking {
        namedGuest()
        tapStats = """[{"buckets":{
            "drac/1/0":{"runs":7,"completed":3,"seconds":300,"best":{"score":610}},
            "mulassa/3/2":{"runs":4,"completed":2,"seconds":185,"best":{"score":810}},
            "practice":{"runs":99,"seconds":900,"best":{"score":9999}}},
            "days_played":8,"current_streak":2,"longest_streak":6}]"""
        popBest = """[{"score":3456,"position":12}]"""
        popCard = """[{"runs":9,"best":4567,"position":13,"seconds":88}]"""
        sheet.loadStats()
        assertEquals(Load.READY, sheet.load)
        val stats = requireNotNull(sheet.stats)
        assertEquals(20, stats.runs)
        assertEquals(2, stats.games)
        assertEquals(485L, stats.seconds)
        assertEquals(listOf(8, 2, 6), listOf(stats.days, stats.streak, stats.bestStreak))
        assertEquals(810 to 2, stats.tapBest to stats.tapLevel)
        assertEquals(3456 to 12L, stats.popScore to stats.popPosition)
        assertEquals(setOf("my_stats", "my_pop", "get_pop_player"), calls.map { it.path.substringAfterLast('/') }.toSet())
        assertTrue(calls.all { it.bearer == "Bearer token-$guest" })
    }

    @Test fun reopeningAndOfflineDiscardThePreviousStats() = runBlocking {
        namedGuest()
        sheet.loadStats()
        assertEquals(Load.READY, sheet.load)
        assertEquals(0, sheet.stats?.games)
        sheet.go(Page.DETAIL)
        assertEquals(Load.LOADING, sheet.load)
        assertNull(sheet.stats)
        server.close()
        serverRunning = false
        sheet.loadStats()
        assertEquals(Load.FAILED, sheet.load)
        assertNull(sheet.stats)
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

    private suspend fun join() {
        sheet.start(game, null)
        sheet.startCreate()
        assertEquals(Page.JOIN, sheet.page)
        sheet.editEmail(mail)
        sheet.sendCode()
        assertEquals(Page.CODE, sheet.page)
    }

    @Test fun abandoningJoinAfterOtpLeavesNoGuest() = runBlocking {
        join()
        sheet.back()
        sheet.back()
        assertEquals(Page.HOME, sheet.page)
        assertEquals("/auth/v1/otp", calls.single().path)
        val otp = calls.single().body
        assertTrue(otp.getBoolean("create_user"))
        assertEquals("solved-1", otp.getJSONObject("gotrue_meta_security").getString("captcha_token"))
        assertNull(SessionOwner(url, "public-test-key", store).snapshot())
    }

    @Test fun joinVerifiesEmailThenRetriesNicknameAsTheMember() = runBlocking {
        join()
        sheet.verify("123456")
        assertEquals("email", calls.single { it.path.endsWith("/verify") }.body.getString("type"))
        assertEquals(Page.CREATE, sheet.page)
        assertFalse(sheet.completed)
        for ((reason, message) in mapOf("leaderboard_alias_taken" to R.string.services_board_taken,
            "leaderboard_invalid_alias" to R.string.services_alias_blocked)) {
            updateError = reason
            sheet.create("Drac")
            assertEquals(message, sheet.error)
            assertEquals(Page.CREATE, sheet.page)
            assertEquals(member, owner.snapshot()?.userId)
        }
        updateError = null
        sheet.create("Castellera")
        assertEquals(List(3) { "Bearer token-$member" }, calls.filter { it.path.endsWith("/update_alias") }.map { it.bearer })
        assertEquals("Castellera", sheet.profile?.alias)
        assertTrue(sheet.completed)
    }

    @Test fun losingTheVerifiedSessionBeforeNamingCannotCreateAGuest() = runBlocking {
        join()
        sheet.verify("123456")
        owner.signOut()
        calls.clear()
        sheet.create("Drac")
        assertEquals(Page.CREATE, sheet.page)
        assertTrue(calls.all { it.path == "/auth/v1/logout" })
        assertNull(owner.snapshot())
    }

    @Test fun joinWithExistingNicknameFinishesAtHome() = runBlocking {
        alias = "Drac"
        join()
        sheet.verify("123456")
        assertEquals(Page.HOME, sheet.page)
        assertTrue(sheet.completed)
        assertEquals("Drac", sheet.profile?.alias)
    }

    @Test fun joinDeletesOnlyThePreviousUnnamedGuestAfterVerification() = runBlocking {
        owner.signInAnonymously("initial")
        join()
        assertEquals(guest, owner.snapshot()?.userId)
        assertFalse(calls.any { it.path.endsWith("/delete-player") })
        sheet.verify("123456")
        val after = calls.dropWhile { !it.path.endsWith("/verify") }.drop(1)
        assertEquals(listOf("/auth/v1/user", "/rest/v1/rpc/my_profile_v2", "/functions/v1/delete-player",
            "/rest/v1/rpc/my_profile_v2"), after.map { it.path })
        assertEquals(List(3) { "Bearer token-$guest" } + "Bearer token-$member", after.map { it.bearer })
        assertEquals(listOf(guest), SessionOwner(url, "public-test-key", store).pendingGone())
        assertEquals(member, owner.snapshot()?.userId)
    }

    @Test fun joinPreservesAGuestThatAcquiredANickname() = runBlocking {
        owner.signInAnonymously("initial")
        join()
        alias = "Drac"
        sheet.verify("123456")
        assertEquals(member, owner.snapshot()?.userId)
        assertFalse(calls.any { it.path.endsWith("/delete-player") })
        assertTrue(owner.pendingGone().isEmpty())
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
        nowMillis += 60_000
        sheet.sendCode()
        assertEquals("/auth/v1/user", calls.last().path)
        assertTrue(sheet.resent)
        assertEquals(R.string.ui_profile_lead_codeSent, sheet.codeLead)
        sheet.verify("123")
        assertEquals(R.string.launcher_account_invalidCode, sheet.error)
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
        assertEquals(R.string.launcher_account_invalidCode, sheet.error)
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

    @Test fun unknownRecoveryAddressesFollowTheSameResendAndBackFlow() = runBlocking {
        sheet.start(game, "recover")
        sheet.editEmail("missing@")
        sheet.sendCode()
        assertTrue(sheet.emailHint)
        assertNull(sheet.error)
        assertTrue(calls.isEmpty())
        sheet.editEmail(" Dancer\n@Example. invalid\t")
        assertFalse(sheet.emailHint)
        assertTrue(sheet.validEmail)
        authError = 422 to "otp_disabled"
        sheet.sendCode()
        assertEquals(Page.CODE, sheet.page)
        assertEquals(R.string.ui_profile_lead_codeMaybe, sheet.codeLead)
        assertEquals(mail, calls.single().body.getString("email"))
        assertEquals(60L, sheet.resendSeconds())
        nowMillis += 59_999
        sheet.sendCode()
        assertEquals(1, challenges)
        assertEquals(1L, sheet.resendSeconds())
        nowMillis++
        authError = 422 to "user_not_found"
        sheet.sendCode()
        assertEquals(2, challenges)
        assertTrue(sheet.resent)
        assertEquals(60L, sheet.resendSeconds())
        assertNull(sheet.error)
        sheet.back()
        assertEquals(Page.SIGNIN, sheet.page)
        assertEquals("Dancer@Example.invalid", sheet.email)
        assertFalse(sheet.resent)
    }

    @Test fun recoverShowsActionErrorsForTheOperationThatFailed() = runBlocking {
        sheet.start(game, "recover")
        sheet.editEmail(mail)
        for ((failure, message) in mapOf(
            (400 to "captcha_failed") to R.string.services_board_captcha_failed,
            (429 to "too_many_requests") to R.string.services_board_rate_limit,
            (422 to "over_email_send_rate_limit") to R.string.services_board_rate_limit,
            (503 to "unexpected_failure") to R.string.ui_profile_failed
        )) {
            authError = failure
            sheet.sendCode()
            assertEquals(Page.SIGNIN, sheet.page)
            assertEquals(failure.toString(), message, sheet.error)
        }
        authError = null
        sheet.sendCode()
        authError = 429 to "over_request_rate_limit"
        sheet.verify("123456")
        assertEquals(R.string.services_board_rate_limit, sheet.error)
        nowMillis += 60_000
        authError = 400 to "validation_failed"
        sheet.sendCode()
        assertEquals(R.string.ui_profile_failed, sheet.error)
        sheet.verify("123456")
        assertEquals(R.string.launcher_account_invalidCode, sheet.error)
        assertEquals(Page.CODE, sheet.page)
        server.close()
        serverRunning = false
        sheet.verify("123456")
        assertEquals(R.string.services_board_unavailable, sheet.error)
        sheet.back()
        assertNull(sheet.error)
    }

    @Test fun cancellingTheResendChallengeReturnsToTheAddressSilently() = runBlocking {
        var cancel = false
        val recovery = AccountModel(mock(Activity::class.java), { nowMillis }) { _, _ ->
            if (cancel) throw ChallengeCancelled()
            "solved"
        }
        recovery.start(game, "recover")
        recovery.editEmail(mail)
        recovery.sendCode()
        cancel = true
        nowMillis += 60_000
        recovery.sendCode()
        assertEquals(Page.SIGNIN, recovery.page)
        assertEquals(mail, recovery.email)
        assertNull(recovery.error)
        assertEquals(1, calls.size)
    }

    @Test fun recoverAndSignOutKeepStats() = runBlocking {
        sheet.start(game, "recover")
        assertEquals(Page.SIGNIN, sheet.page)
        sheet.editEmail(mail)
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
