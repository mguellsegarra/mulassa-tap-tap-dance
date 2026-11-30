@file:OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package cat.mulassa.games.launcher

import androidx.compose.foundation.layout.requiredWidth
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.Alignment
import androidx.annotation.DrawableRes
import cat.mulassa.games.R
import androidx.compose.animation.core.Easing
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.InfiniteTransition
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.StartOffset
import androidx.compose.animation.core.StartOffsetType
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsIgnoringVisibility
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import java.util.Calendar
import kotlin.math.PI
import kotlin.math.acos
import kotlin.math.cos
import kotlin.math.sin
import kotlinx.coroutines.delay

// The sky by the device's hour (ronda-10's SKY and sky()): dawn, morning, midday, afternoon and sunset, night. Keyframes
// blended in RGB into a 3-stop gradient with static stars, recomputed every 5 minutes. Over it, ronda-14's B1 «Cel en
// calma» (SkyLife): drifting clouds (ronda-15: five soft shapes) and twinkling stars, on layer translation and alpha only (no sun or moon: the owner wants the header clear).
@Immutable
data class Sky(val top: Color, val mid: Color, val bottom: Color, val stars: Float, val clouds: Float, val hour: Float = 12f) {
    val sheet get() = top.mix(hex("#0b0f22"), 0.55f)
}

private class Key(val h: Float, top: String, mid: String, bottom: String, stars: Float, clouds: Float) {
    val sky = Sky(hex(top), hex(mid), hex(bottom), stars, clouds)
}

private val SKY = listOf( // hour, top, middle, bottom, stars, clouds
    Key(0f, "#0a1430", "#16244f", "#27386d", 1f, 0f), Key(5f, "#0d1838", "#1d2c5c", "#33427a", 0.9f, 0f),
    Key(6.5f, "#3a4a8c", "#c98aa6", "#ffc9a0", 0.25f, 0.35f), Key(8.5f, "#6fb2ea", "#a9d6f3", "#f3e6d6", 0f, 0.8f),
    Key(13f, "#4a9be4", "#86c6f1", "#d6eefb", 0f, 1f), Key(15.5f, "#5a9fdc", "#a9c9e6", "#f5dcc0", 0f, 0.85f),
    Key(17f, "#4b4c99", "#d77a8c", "#ffb878", 0.1f, 0.45f), Key(18f, "#1f2558", "#5b3f78", "#a8607a", 0.6f, 0.1f),
    Key(19f, "#0c1634", "#1a2853", "#2c3c70", 1f, 0f), Key(24f, "#0a1430", "#16244f", "#27386d", 1f, 0f),
)

fun skyAt(hour: Float): Sky {
    val h = hour.mod(24f)
    val k = SKY.indexOfFirst { it.h > h }
    val a = SKY[k - 1]; val b = SKY[k]; val t = (h - a.h) / (b.h - a.h)
    val x = a.sky; val y = b.sky
    return Sky(x.top.mix(y.top, t), x.mid.mix(y.mid, t), x.bottom.mix(y.bottom, t), x.stars + (y.stars - x.stars) * t, x.clouds + (y.clouds - x.clouds) * t, h)
}

private fun now(): Float = Calendar.getInstance().run { get(Calendar.HOUR_OF_DAY) + get(Calendar.MINUTE) / 60f }

// The keys' hours are a winter day's; the owner wants the sky to follow the sun over Valls. Each inner key sits on the
// day's real event (night ends, sunrise, 2 h later, solar noon, 2 h before sunset, sunset, civil dusk, night), and the
// clock hour between two events is mapped linearly between their keys.
fun clock(h: Float, sun: List<Double>): Float {
    val xs = listOf(0.0) + sun + 24.0; val ys = SKY.map { it.h }
    if (xs.zipWithNext().any { (a, b) -> a >= b }) return h // a time zone far from Valls
    val k = xs.indexOfFirst { it > h }.let { if (it < 0) xs.size - 1 else it }; val a = maxOf(k - 1, 0)
    return (ys[a] + (ys[k] - ys[a]) * (h - xs[a]) / (xs[k] - xs[a])).toFloat()
}

// NOAA's approximation (a minute or two off) for Valls, in the device's local time with its summer time.
fun vallsSun(c: Calendar = Calendar.getInstance()): List<Double> {
    val g = 2 * PI / 365 * (c.get(Calendar.DAY_OF_YEAR) - 1)
    val eq = 229.18 * (0.000075 + 0.001868 * cos(g) - 0.032077 * sin(g) - 0.014615 * cos(2 * g) - 0.040849 * sin(2 * g))
    val dec = 0.006918 - 0.399912 * cos(g) + 0.070257 * sin(g) - 0.006758 * cos(2 * g) + 0.000907 * sin(2 * g) -
        0.002697 * cos(3 * g) + 0.00148 * sin(3 * g)
    val lat = 41.2864 * PI / 180; val zone = c.timeZone.getOffset(c.timeInMillis) / 3600000.0
    val noon = (720 - 4 * 1.2497 - eq) / 60 + zone
    fun half(alt: Double) = acos((sin(alt * PI / 180) - sin(lat) * sin(dec)) / (cos(lat) * cos(dec))) * 12 / PI
    val rise = half(-0.833); val civil = half(-6.0); val dark = half(-18.0)
    return listOf(noon - dark, noon - rise, noon - rise + 2, noon, noon + rise - 2, noon + rise, noon + civil, noon + dark)
}

// `hour` fixes the sky (a debug build's preview extra); otherwise it follows the clock.
@Composable
fun rememberSky(hour: Float?): Sky {
    var sky by remember { mutableStateOf(skyAt(clock(hour ?: now(), vallsSun()))) }
    LaunchedEffect(hour) { // a debug `hour` previews that hour of today
        while (true) { sky = skyAt(clock(hour ?: now(), vallsSun())); delay(5 * 60 * 1000L) }
    }
    return sky
}

// Valls at the foot of the sky (ronda 41; tools/app/valls-skyline.py draws both): a row of the town's landmarks, drawn
// once by day (near white, lit by the hour) and once by night (floodlit, as the bell tower is every night); the two cross
// with the stars. A fifth wider than the screen (Sant Joan's tower, at its centre, rises between the two columns of a
// phone) and a little lower, so the lean never shows its ends. It goes with the lean, as the clouds. The owner: a
// backdrop, never as present as the cartridges (75 % by day; 80 % by night, or its floodlights are lost).
@Composable
fun BoxScope.Town(sky: Sky) {
    val place = Modifier.align(Alignment.BottomCenter).requiredWidth(LocalConfiguration.current.screenWidthDp.dp * 1.2f).graphicsLayer {
        translationX = (Tilt.x * Tilt.TOWN[0]).dp.toPx(); translationY = (Tilt.y * Tilt.TOWN[1]).dp.toPx() + 5.dp.toPx()
    }
    Image(painterResource(R.drawable.valls), null, place, contentScale = ContentScale.FillWidth, alpha = 0.75f * (1f - sky.stars),
        colorFilter = ColorFilter.tint(townLight(sky.hour), BlendMode.Modulate))
    Image(painterResource(R.drawable.valls_nit), null, place, contentScale = ContentScale.FillWidth, alpha = 0.8f * sky.stars)
}

// The hour's light on the day drawing: a soft peach in the morning, the midday sun's pale yellow, a warmer early
// afternoon, and from half past two towards a dusky rose silhouette against the sunset.
private fun townLight(h: Float): Color {
    val sun = hex("#fff0c2"); val late = hex("#ffdcae")
    return when {
        h < 13f -> hex("#ffe3c4").mix(sun, ((h - 6.5f) / 6.5f).coerceIn(0f, 1f))
        h < 14.5f -> sun.mix(late, (h - 13f) / 1.5f)
        else -> late.mix(hex("#c98f86"), ((h - 14.5f) / 2.5f).coerceAtMost(1f))
    }
}

// The gradient and the static stars (three tiled dot grids), as the prototype's CSS layers. B1 draws its own clouds.
fun Modifier.sky(sky: () -> Sky) = drawBehind {
    val s = sky()
    drawRect(Brush.verticalGradient(0f to s.top, 0.55f to s.mid, 1f to s.bottom))
    if (s.stars > 0.01f) for (f in STARS) dots(f, s.stars)
}

private data class Stars(val tile: Offset, val at: Offset, val r: Float, val a: Float, val c: Color = Color.White)
private val STARS = listOf(
    Stars(Offset(97f, 89f), Offset(0.2f, 0.3f), 0.6f, 1f),
    Stars(Offset(131f, 113f), Offset(0.7f, 0.6f), 0.5f, 1f),
    Stars(Offset(173f, 157f), Offset(0.4f, 0.8f), 0.8f, 0.53f),
)
// B1's twinkling fields: two layers breathing out of step, two tiled patterns each
private val TWINKLE = listOf(
    listOf(Stars(Offset(83f, 71f), Offset(0.3f, 0.4f), 1f, 1f), Stars(Offset(149f, 127f), Offset(0.8f, 0.2f), 0.85f, 1f, hex("#fffbe0"))),
    listOf(Stars(Offset(109f, 97f), Offset(0.6f, 0.7f), 0.9f, 1f), Stars(Offset(191f, 163f), Offset(0.15f, 0.15f), 1.15f, 1f, hex("#e8f0ff"))),
)

private fun DrawScope.dots(f: Stars, alpha: Float = 1f) {
    val tw = f.tile.x * density; val th = f.tile.y * density
    var y = 0f
    while (y < size.height) {
        var x = 0f
        while (x < size.width) { drawCircle(f.c.copy(alpha = f.a * alpha), f.r * density, Offset(x + f.at.x * tw, y + f.at.y * th)); x += tw }
        y += th
    }
}

// ---- ronda-14 B1 «Cel en calma». Every layer is drawn once; the motion only changes graphicsLayer translation, scale and
// alpha, read inside the layer block (no recomposition per frame). The frame clock stops while the activity is stopped
// (background, or a game on top).

private val CSS_EASE = CubicBezierEasing(0.42f, 0f, 0.58f, 1f) // CSS ease-in-out

// y (from the status bar's foot, a share of the height, or from the bottom), cloud, width (at most 160), seconds per crossing, start (0..1), opacity
private class Lane(val fromTop: Float = -1f, val share: Float = -1f, val fromBottom: Float = -1f, @DrawableRes val c: Int, val w: Float, val s: Int, val p: Float, val o: Float)
// ronda-15: soft pre-rendered clouds (design/…/ronda-15/clouds/make_clouds.py, style S1), the same bitmaps as iOS
private val LANES = listOf(
    Lane(fromBottom = 150f, c = R.drawable.cloud_long, w = 80f, s = 160, p = 0.3f, o = 0.5f), // far: small, slow
    Lane(share = 0.4f, c = R.drawable.cloud_round, w = 64f, s = 150, p = 0.75f, o = 0.45f),
    Lane(fromBottom = 58f, c = R.drawable.cloud_wisp, w = 96f, s = 170, p = 0.62f, o = 0.5f),
    Lane(fromBottom = 110f, c = R.drawable.cloud_tall, w = 140f, s = 80, p = 0.55f, o = 0.9f), // near: big, quicker
    Lane(share = 0.62f, c = R.drawable.cloud_twin, w = 140f, s = 95, p = 0.4f, o = 0.8f),
    Lane(fromBottom = 44f, c = R.drawable.cloud_long, w = 160f, s = 75, p = 0.12f, o = 0.9f),
)

// a 0..1 loop starting `at` of the way in
@Composable
private fun InfiniteTransition.loop(ms: Int, at: Float = 0f, easing: Easing = LinearEasing, reverse: Boolean = false): State<Float> =
    animateFloat(0f, 1f, infiniteRepeatable(tween(ms, easing = easing), if (reverse) RepeatMode.Reverse else RepeatMode.Restart,
        StartOffset((at * ms).toInt(), StartOffsetType.FastForward)), label = "sky")

@Composable
fun BoxScope.SkyLife(sky: Sky) {
    val top = WindowInsets.statusBarsIgnoringVisibility.asPaddingValues().calculateTopPadding() // the bar's room even while the iris hides it: no jump on return
    val t = rememberInfiniteTransition(label = "sky")
    BoxWithConstraints(Modifier.matchParentSize()) {
        val w = maxWidth; val h = maxHeight
        if (sky.clouds > 0.01f) Box(Modifier.fillMaxSize().graphicsLayer { alpha = sky.clouds }) {
            for (l in LANES) {
                val y = when { l.fromTop >= 0 -> top + l.fromTop.dp; l.share >= 0 -> h * l.share; else -> h - l.fromBottom.dp }
                val q = t.loop(l.s * 1000, l.p)
                // enters fully hidden on the left, leaves fully hidden on the right
                val img = painterResource(l.c)
                Image(img, null, Modifier.offset(y = y).size(l.w.dp, l.w.dp * img.intrinsicSize.height / img.intrinsicSize.width).graphicsLayer {
                    alpha = l.o; translationX = (q.value * (w + 160.dp).toPx()) - l.w.dp.toPx()
                })
            }
        }
        if (sky.stars > 0.01f) Box(Modifier.fillMaxSize().graphicsLayer { alpha = sky.stars }) {
            for ((k, fields) in TWINKLE.withIndex()) {
                val q = t.loop(3200, k * 0.5f, CSS_EASE, reverse = true)
                Canvas(Modifier.fillMaxSize().graphicsLayer { alpha = 0.1f + 0.9f * q.value }) { fields.forEach { dots(it) } }
            }
            // a shooting star: invisible for 86 % of a 9 s cycle, then one fast 260 dp streak down-left
            run {
                val q = t.loop(9000)
                Canvas(Modifier.offset(w * 0.84f, top + 15.dp).size(110.dp, 2.dp).graphicsLayer {
                    val f = q.value; val d = 260.dp.toPx() * cl((f - 0.86f) / 0.1f)
                    alpha = when { f < 0.86f -> 0f; f < 0.88f -> (f - 0.86f) / 0.02f; f < 0.96f -> 1 - (f - 0.88f) / 0.08f; else -> 0f }
                    rotationZ = 155f; translationX = d * cos(155 * PI / 180).toFloat(); translationY = d * sin(155 * PI / 180).toFloat()
                }) { drawRoundRect(Brush.horizontalGradient(listOf(Color.Transparent, Color.White)), cornerRadius = CornerRadius(size.height / 2)) }
            }
        }
    }
}

private fun cl(v: Float) = v.coerceIn(0f, 1f)

