package cat.mulassa.games.launcher

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test

class PlayerStatsTest {
    @Test fun eitherPublishedRunsOrAScoreCountsPopOnce() {
        val score = JSONObject("""{"score":0,"position":1}""")
        val card = JSONObject("""{"runs":3}""")
        for ((best, runs) in listOf(score to null, null to card, score to card)) {
            val stats = playerStats(null, best, runs)
            assertEquals(1, stats.games)
            assertEquals(if (runs == null) 0 else 3, stats.runs)
        }
        val empty = playerStats(null, JSONObject("""{"score":null}"""), JSONObject("""{"runs":0}"""))
        assertEquals(0, empty.games)
        assertEquals(null, empty.popScore)
        assertEquals(null, empty.tapBest)
    }
}
