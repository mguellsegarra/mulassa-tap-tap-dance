package cat.mulassa.games.launcher

import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Column
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import cat.mulassa.games.R
import org.junit.After
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.Mockito.*
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class StatsPageTest {
    @get:Rule val ui = createEmptyComposeRule()
    private val controller = Robolectric.buildActivity(ComponentActivity::class.java)
    private val activity get() = controller.get()

    @After fun close() { controller.pause().stop().destroy() }

    @Test fun bothProfileRowsOpenStats() {
        controller.setup()
        val account = spy(AccountModel(activity))
        doReturn(PlayerProfile("Drac", true, null, "pub")).`when`(account).profile
        val launcher = Launcher(activity)
        activity.setContent {
            Column {
                if (account.page == Page.HOME) AccountHome(account, true) else AccountPage(account, launcher)
            }
        }
        for (label in listOf("Drac", activity.getString(R.string.launcher_stats_row))) {
            ui.onNodeWithText(label).performClick()
            ui.onNodeWithContentDescription(activity.getString(R.string.launcher_stats_loading)).assertExists()
            ui.runOnIdle { account.back() }
        }
    }

    @Test fun switchOffKeepsCountersAndRecordsOnProfile() {
        controller.setup()
        NativeSessions.setEnabled(activity, false)
        val launcher = spy(Launcher(activity))
        val game = Game("pop", false, "/pop", false, mapOf("ca" to "Mulassa Pop"), null, "#123456", "#ffffff", null, "")
        doReturn(listOf(game)).`when`(launcher).games
        activity.setContent { Sheets(launcher, "1.0", rememberSky(12f), true) {} }
        ui.onNodeWithText(activity.getString(R.string.launcher_profile_runs)).assertExists()
        ui.onNodeWithText("Mulassa Pop").assertExists()
        ui.onNodeWithText(activity.getString(R.string.launcher_stats_row)).assertDoesNotExist()
    }

    @Test fun loadingEmptyAndOfflineShowTheirOwnContent() {
        controller.setup()
        val model = mock(AccountModel::class.java)
        doReturn(PlayerProfile("Drac", true, null, "pub")).`when`(model).profile
        val launcher = Launcher(activity)
        var state by androidx.compose.runtime.mutableStateOf(Load.LOADING)
        val empty = playerStats(null, null)
        doAnswer { state }.`when`(model).load
        doAnswer { if (state == Load.READY) empty else null }.`when`(model).stats
        activity.setContent { Column { StatsPage(model, launcher) } }
        val runs = activity.getString(R.string.launcher_profile_runs)
        val loading = activity.getString(R.string.launcher_stats_loading)
        ui.onNodeWithContentDescription(loading).assertExists()
        ui.onAllNodesWithText("—").assertCountEquals(0)
        ui.onNodeWithText(runs).assertDoesNotExist()

        ui.runOnIdle { state = Load.READY }
        ui.onNodeWithText(activity.getString(R.string.launcher_stats_empty)).assertExists()
        ui.onNodeWithText(activity.getString(R.string.launcher_stats_streak)).assertDoesNotExist()

        ui.runOnIdle { state = Load.FAILED }
        ui.onNodeWithText(activity.getString(R.string.launcher_stats_failed)).assertExists()
        ui.onNodeWithText(activity.getString(R.string.launcher_stats_retry)).assertExists()
        ui.onNodeWithText(runs).assertDoesNotExist()
        ui.onNodeWithContentDescription(loading).assertDoesNotExist()
    }
}
