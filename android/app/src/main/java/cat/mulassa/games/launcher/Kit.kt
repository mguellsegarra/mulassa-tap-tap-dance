package cat.mulassa.games.launcher

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em

// Text in points, as iOS's fixedSize fonts: the cartridges and buttons are drawn to measure, not to the system text size.
@Composable
fun Dp.fixed(): TextUnit = with(LocalDensity.current) { (value * density).toSp() }

@Composable
fun Label(text: String, family: FontFamily, size: Dp, color: Color, modifier: Modifier = Modifier, kern: Dp = 0.dp, center: Boolean = false) {
    val sp = size.fixed()
    BasicText(text, modifier, style = TextStyle(fontFamily = family, fontSize = sp, color = color, letterSpacing = (kern.value / size.value).em,
        textAlign = if (center) androidx.compose.ui.text.style.TextAlign.Center else androidx.compose.ui.text.style.TextAlign.Unspecified),
        maxLines = if (center) Int.MAX_VALUE else 1, softWrap = center, overflow = androidx.compose.ui.text.style.TextOverflow.Visible)
}

// Pressed: it sinks onto its edge and squashes, then springs back (iOS's Squash).
fun Modifier.squash(depth: Dp = 3.dp, role: Role = Role.Button, enabled: Boolean = true, onClick: () -> Unit): Modifier = composed {

    val source = remember { MutableInteractionSource() }
    val pressed by source.collectIsPressedAsState()
    val amount by animateFloatAsState(if (pressed) 1f else 0f,
        if (pressed) tween(60) else spring(dampingRatio = 0.45f, stiffness = 247f), label = "squash")
    // The sheet records its children for the blurred header. Invalidate that drawing on every spring frame.
    drawWithContent {
        val progress = amount
        val dy = progress * depth.toPx()
        withTransform({
            translate(top = dy)
            scale(1f + 0.04f * progress, 1f - 0.07f * progress, Offset(size.width / 2f, size.height))
        }) { this@drawWithContent.drawContent() }
    }.clickable(source, null, enabled = enabled, role = role, onClick = onClick)
}
