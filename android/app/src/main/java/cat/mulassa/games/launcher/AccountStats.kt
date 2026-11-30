package cat.mulassa.games.launcher

import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.background
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import cat.mulassa.games.R
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.text.NumberFormat

// F5: the profile screen (owner, 30 Nov 2026): the player, the account's numbers from the server (my_stats, my_pop), each game's record.

internal enum class Load { LOADING, READY, FAILED }

// Tap Tap Dance's numbers are my_stats' buckets ('<figure>/<version>/<level>', practice apart); Pop's are my_pop's best and
// place, and its published runs from get_pop_player. Partides adds both games' runs.
internal class PlayerStats(val runs: Int, val games: Int, val days: Int, val streak: Int, val bestStreak: Int, val seconds: Long,
                           val tapBest: Int?, val tapLevel: Int?, val popScore: Int?, val popPosition: Long?)

internal fun playerStats(mine: JSONObject?, pop: JSONObject?, card: JSONObject? = null): PlayerStats {
    val buckets = mine?.optJSONObject("buckets") ?: JSONObject()
    var tapRuns = 0; var seconds = 0L; var best: Pair<Int, Int>? = null
    for (key in buckets.keys()) {
        val b = buckets.optJSONObject(key) ?: continue
        if (key == "practice") continue
        tapRuns += b.optInt("runs"); seconds += b.optLong("seconds")
        val score = b.optJSONObject("best")?.optInt("score") ?: continue
        if (best == null || score > best.first) best = score to (key.substringAfterLast('/').toIntOrNull() ?: 0)
    }
    val popScore = pop?.takeIf { it.has("score") && !it.isNull("score") }?.optInt("score")
    val popRuns = card?.optInt("runs") ?: 0
    return PlayerStats(tapRuns + popRuns, (if (tapRuns > 0) 1 else 0) + (if (popRuns > 0 || popScore != null) 1 else 0),
        mine?.optInt("days_played") ?: 0, mine?.optInt("current_streak") ?: 0, mine?.optInt("longest_streak") ?: 0, seconds,
        best?.first, best?.second, popScore, pop?.optLong("position")?.takeIf { popScore != null })
}

private val LEVELS = intArrayOf(R.string.launcher_stats_easy, R.string.launcher_stats_normal, R.string.launcher_stats_hard)
// in the app's language (152.340 in Catalan), not the phone's
@Composable
private fun num(n: Number) = NumberFormat.getIntegerInstance(androidx.compose.ui.platform.LocalConfiguration.current.locales[0]).format(n)

@Composable
internal fun StatsPage(a: AccountModel, launcher: Launcher?) {
    val ctx = LocalContext.current
    // from a game's sheet there is no launcher: its catalogue is read here, only when this page opens
    val model = launcher ?: remember { Launcher(ctx).also { it.load() } }
    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) { a.loadStats() }
    Detail(a.profile)
    // offline: the message and the retry only, no numbers (owner, 30 Nov 2026)
    if (a.load == Load.FAILED) {
        Note(stringResource(R.string.launcher_stats_failed), center = true)
        Button(stringResource(R.string.launcher_stats_retry), Style.OUTLINE, true) { scope.launch { a.loadStats() } }
        return
    }
    val s = a.stats
    if (s == null) {
        val loading = stringResource(R.string.launcher_stats_loading)
        Box(Modifier.fillMaxWidth().card().padding(vertical = 24.dp), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(Modifier.size(24.dp).semantics { contentDescription = loading },
                color = Palette.cream, strokeWidth = 2.dp)
        }
        return
    }
    // U23: the runs are the number that matters; games and days sit smaller under it
    Column(Modifier.fillMaxWidth().card()) {
        Column(Modifier.fillMaxWidth().padding(vertical = 18.dp).semantics(mergeDescendants = true) {}, horizontalAlignment = Alignment.CenterHorizontally) {
            Label(num(s.runs), Fonts.baloo, 48.dp, Palette.yellowHi)
            Label(stringResource(R.string.launcher_profile_runs), Fonts.balooBold, 15.dp, Palette.cream.copy(alpha = 0.7f))
        }
        Box(Modifier.fillMaxWidth().height(1.dp).background(Palette.cream.copy(alpha = 0.1f)))
        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min)) {
            Small(num(s.games), R.string.launcher_profile_games, Modifier.weight(1f))
            Box(Modifier.width(1.dp).fillMaxHeight().background(Palette.cream.copy(alpha = 0.1f)))
            Small(num(s.days), R.string.launcher_profile_days, Modifier.weight(1f))
        }
    }
    if (s.games == 0) Note(stringResource(R.string.launcher_stats_empty), center = true)
    if (s.runs > 0) Column(Modifier.card()) {
        SettingsRow(null, null, stringResource(R.string.launcher_stats_streak), first = true) { Value(pluralStringResource(R.plurals.launcher_stats_days, s.streak, s.streak)) }
        SettingsRow(null, null, stringResource(R.string.launcher_stats_bestStreak)) { Value(pluralStringResource(R.plurals.launcher_stats_days, s.bestStreak, s.bestStreak)) }
        SettingsRow(null, null, stringResource(R.string.launcher_stats_time)) { Value(playTime(s.seconds)) }
    }
    val tapLevel = s.tapLevel?.let { stringResource(LEVELS[it.coerceIn(0, 2)]) }
    val popPlace = s.popPosition?.let { stringResource(R.string.launcher_stats_position, num(it)) }
    val tap = s.tapBest?.let { num(it) }; val pop = s.popScore?.let { num(it) }
    Section(stringResource(R.string.launcher_stats_records))
    Records(model) { id ->
        when {
            id == "tap" && tap != null -> tap to tapLevel
            id == "pop" && pop != null -> pop to popPlace
            else -> "—" to null
        }
    }
}

// a group's name above its card, as iOS's inset-grouped header; nudged down so it reads with that card, not the one above
@Composable
private fun Section(text: String) = Box(Modifier.fillMaxWidth().padding(start = M, top = 4.dp).offset(y = 8.dp).semantics { heading() }) {
    Label(text, Fonts.balooBold, 15.dp, Palette.cream.copy(alpha = 0.6f))
}

@Composable
private fun Small(value: String, label: Int, modifier: Modifier) =
    Column(modifier.padding(vertical = 14.dp).semantics(mergeDescendants = true) {}, horizontalAlignment = Alignment.CenterHorizontally) {
        Label(value, Fonts.baloo, 26.dp, Palette.yellowHi)
        Label(stringResource(label), Fonts.balooBold, 13.dp, Palette.cream.copy(alpha = 0.7f))
    }

@Composable
private fun Value(text: String) = Label(text, Fonts.balooBold, 17.dp, Palette.cream.copy(alpha = 0.6f))

// «3 h 12 min», «45 min», «menys d'1 min»: the total only, as the web's (stats-view.js playTime)
@Composable
private fun playTime(seconds: Long): String {
    val m = seconds / 60; val h = m / 60
    return when {
        h > 0 -> stringResource(R.string.launcher_stats_timeHm, num(h), m % 60)
        m > 0 -> stringResource(R.string.launcher_stats_timeM, m)
        else -> stringResource(R.string.launcher_stats_timeLt1)
    }
}
