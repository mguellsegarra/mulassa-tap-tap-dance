package cat.mulassa.games.launcher

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.BottomSheetDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.material3.ripple
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.BlurEffect
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.TileMode
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import cat.mulassa.games.R
import kotlinx.coroutines.launch

// TODO(store): the Play listing is derived from the package; confirm it once the app is published.
private const val STORE_URL = "https://play.google.com/store/apps/details?id=cat.mulassa.games"

// Ronda 31: the account sheet, opened by the home's avatar, as the App Store's on iOS: a platform bottom sheet at full
// height (Material's scrim; swipe, back and the X dismiss it) with the title and the close button in a fixed header, and
// one scrolling body: the player, the profile's counters, then the settings. The card is ours inside a clear Material surface.
@Composable
fun Sheets(model: Launcher, version: String, sky: Sky, open: Boolean, dismiss: () -> Unit) {
    if (!open) return
    val ctx = LocalContext.current
    val activity = ctx as android.app.Activity
    // F4: the native account, only with the debug switch and a capable bundle (AccountModel.start); otherwise as before
    val native = remember { NativeSessions.enabled(ctx) }
    val account = remember { AccountModel(activity) }
    var ready by remember { mutableStateOf(!native) }
    LaunchedEffect(Unit) { if (native) { account.start(); ready = true } }
    val page = account.page
    SheetFrame(sky.sheet, stringResource(pageTitle(account)), back = if (page == Page.HOME) null else account::back, dismiss = dismiss) {
        if (page != Page.HOME) AccountPage(account, model)
        else {
            // F5: with the native account the records move to the profile screen
            if (showsNativeProfile(native, ready, account.account)) AccountHome(account, ready) else { Profile(); Records(model) }
            Settings(model, version)
            // last, as iOS (owner, 30 Nov 2026); shortcut: no ime insets reach the sheet, so the keyboard covers this field while typing; fine for debug
            if (ctx.applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE != 0) LiveServer(ctx)
        }
    }
}

// Ronda 31: the account sheet, opened by the home's avatar, as the App Store's on iOS: a platform bottom sheet at full
// height (Material's scrim; swipe, back and the X dismiss it) with the title and the close button in a fixed header, and
// one scrolling body. The card is ours inside a clear Material surface. Also a game's account sheet (openAccount).
// `back`: a page pushed inside the sheet; the header's left button and the system Back return from it.
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun SheetFrame(color: Color, title: String, back: (() -> Unit)?, dismiss: () -> Unit, content: @Composable () -> Unit) {
    val state = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val scope = rememberCoroutineScope()
    // slides the sheet away first; dropping it at once would cut the animation
    val close: () -> Unit = { scope.launch { state.hide(); dismiss() } } // a hide cut short by a swipe or Back: Material dismisses
    // no MaterialTheme here: without a ripple, the handle and the rows press as Compose's grey debug box
    CompositionLocalProvider(LocalIndication provides ripple()) { ModalBottomSheet(dismiss, sheetState = state, shape = sheetShape,
        containerColor = Color.Transparent, contentColor = Palette.cream, scrimColor = hex("#0a0603").copy(alpha = 0.6f),
        dragHandle = null, contentWindowInsets = { WindowInsets(0) }) {
        androidx.activity.compose.BackHandler(back != null) { back?.invoke() }
        Box(Modifier.fillMaxHeight().background(color, sheetShape).windowInsetsPadding(BottomSheetDefaults.windowInsets)) {
            // As the App Store's sheet: the body scrolls under the header, which shows it blurred and fading out, never cut straight.
            val body = rememberGraphicsLayer()
            var header by remember { mutableIntStateOf(0) }
            val top = with(LocalDensity.current) { header.toDp() }
            val scroll = rememberScrollState()
            // iOS's hairline under the bar, once the body runs under it
            val line by androidx.compose.animation.core.animateFloatAsState(if (scroll.value > 0) 1f else 0f, label = "line")
            SheetBody(top, scroll, Modifier.drawWithContent { body.record { this@drawWithContent.drawContent() }; drawLayer(body) }) { content() }
            ScrollEdge(body, color, Modifier.fillMaxWidth().height(top))
            Box(Modifier.fillMaxWidth().onSizeChanged { header = it.height }
                .drawBehind { drawRect(Palette.cream.copy(alpha = 0.12f * line), Offset(0f, size.height - density), Size(size.width, density)) }) {
                Column {
                    BottomSheetDefaults.DragHandle(Modifier.align(Alignment.CenterHorizontally), color = Palette.cream.copy(alpha = 0.35f))
                    // the title centred between two 44 dp columns, so a long one never runs under the X
                    Row(Modifier.fillMaxWidth().padding(horizontal = M).height(44.dp), verticalAlignment = Alignment.CenterVertically) {
                        if (back != null) RoundButton(BACK, stringResource(R.string.launcher_account_back), onClick = back) else Spacer(Modifier.size(44.dp))
                        Box(Modifier.weight(1f).semantics { heading() }, contentAlignment = Alignment.Center) { Label(title, Fonts.baloo, 22.dp, Palette.cream) }
                        RoundButton(CLOSE, stringResource(R.string.html_attr_close), onClick = close)
                    }
                }
            }
        }
    } }
}

private val sheetShape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp)

@Composable
private fun SheetBody(top: Dp, scroll: androidx.compose.foundation.ScrollState, modifier: Modifier, content: @Composable () -> Unit) {
    Column(modifier.verticalScroll(scroll).padding(start = M, end = M, top = top + M, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(M)) { content() }
}

// The header's backdrop: the sheet's colour with the body drawn again on it, blurred (Android 12+; older ones get only the tint) and tinted with the
// sheet's colour, down to the hairline that shows once the body runs under it (iOS's bar).
@Composable
private fun ScrollEdge(body: androidx.compose.ui.graphics.layer.GraphicsLayer, tint: Color, modifier: Modifier) {
    val blur = android.os.Build.VERSION.SDK_INT >= 31
    Box(modifier.graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }.drawWithContent {
        drawContent() // as iOS: blurred down to the hairline, the body sharp below it; a few pixels soften the edge before the line shows
        drawRect(Brush.verticalGradient(0.9f to Color.Black, 1f to Color.Transparent), blendMode = BlendMode.DstIn)
    }.background(tint)) { // opaque where it is not fading: the sharp body under it stays hidden
        Box(Modifier.matchParentSize().clipToBounds().graphicsLayer { if (blur) renderEffect = BlurEffect(20.dp.toPx(), 20.dp.toPx(), TileMode.Clamp) }
            .drawBehind { drawLayer(body) })
        Box(Modifier.matchParentSize().background(tint.copy(alpha = if (blur) 0.45f else 0.8f)))
    }
}

// The player's avatar: no session on the native side yet (native-shell.md), so a person glyph.
@Composable
fun Avatar(size: Dp) = Box(Modifier.size(size).drawBehind {
    val r = this.size.minDimension / 2
    drawCircle(hex("#2a1a10").copy(alpha = 0.35f), r)
    drawCircle(Palette.cream.copy(alpha = 0.85f), r - 0.75f * density, style = Stroke(1.5f * density))
    val s = this.size.width / 24
    drawCircle(Palette.cream, 3.4f * s, Offset(12 * s, 9.6f * s))
    drawPath(Path().apply { moveTo(6.4f * s, 18.4f * s); cubicTo(6.8f * s, 14.6f * s, 17.2f * s, 14.6f * s, 17.6f * s, 18.4f * s); close() }, Palette.cream)
})

// ---- Perfil without the native account. Counters wait for the native session and records (native-shell.md, phases 3-4): a dash until then.
@Composable
private fun Profile() {
    Row(Modifier.fillMaxWidth().card().padding(M), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
        Avatar(56.dp)
        Label("—", Fonts.baloo, 22.dp, Palette.cream)
    }
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        listOf(R.string.launcher_profile_runs, R.string.launcher_profile_games, R.string.launcher_profile_days).map { stringResource(it) }.forEach { label ->
            Column(Modifier.weight(1f).card().padding(vertical = 12.dp, horizontal = 4.dp),
                horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Label("—", Fonts.baloo, 26.dp, Palette.yellowHi)
                Label(label, Fonts.balooBold, 13.dp, Palette.cream.copy(alpha = 0.7f))
            }
        }
    }
}

// each game's record (its value and a smaller line under it), «—» without the native account (as iOS's sheet)
@Composable
internal fun Records(model: Launcher, record: (String) -> Pair<String, String?> = { "—" to null }) {
    val played = model.games.filter { !it.soon }
    if (played.isNotEmpty()) Column(Modifier.fillMaxWidth().card()) {
        played.forEachIndexed { k, game ->
            Row(Modifier.fillMaxWidth().heightIn(min = 52.dp).drawBehind { if (k > 0) drawRect(Palette.cream.copy(alpha = 0.1f), size = Size(size.width, density)) }
                .padding(horizontal = M, vertical = 8.dp).semantics(mergeDescendants = true) {}, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Box(Modifier.size(32.dp).clip(RoundedCornerShape(9.dp)).background(game.tint)) {
                    model.images[game.id]?.let { Image(it, null, Modifier.matchParentSize(), contentScale = ContentScale.Crop) }
                }
                Box(Modifier.weight(1f)) { Label(game.title, Fonts.baloo, 17.dp, Palette.cream) }
                val (value, under) = record(game.id)
                Column(horizontalAlignment = Alignment.End) {
                    Label(value, Fonts.baloo, 17.dp, Palette.yellowHi)
                    under?.let { Label(it, Fonts.balooBold, 13.dp, Palette.cream.copy(alpha = 0.6f)) }
                }
            }
        }
    }
}

// ---- Ajustos
@Composable
private fun Settings(model: Launcher, version: String) {
    val ctx = LocalContext.current
    Column(Modifier.card()) {
        ToggleRow(SOUND, hex("#f0a51a"), stringResource(R.string.launcher_settings_sound), model.sound, first = true) { model.sound = it }
        ToggleRow(MUSIC, hex("#e45aa8"), stringResource(R.string.pop_music), model.music) { model.music = it }
        ToggleRow(PHONE, hex("#3aa5e8"), stringResource(R.string.launcher_settings_vibration), model.vibration) { model.vibration = it }
        // shortcut: shows the app's language (the resources' endonym); no picker until the native settings (phase 4)
        SettingsRow(GLOBE, hex("#3fae5a"), stringResource(R.string.ui_lang_title)) { Label(stringResource(R.string.lang_endonym), Fonts.balooBold, 17.dp, Palette.cream.copy(alpha = 0.6f)) } // read-only: no arrow
    }
    Column(Modifier.card()) {
        SettingsRow(STAR, Palette.yellow, stringResource(R.string.launcher_settings_rateApp), first = true, onClick = { rate(ctx) }) { Chevron() }
        SettingsRow(SHARE, Palette.pink, stringResource(R.string.launcher_settings_shareApp), onClick = { share(ctx) }) { Chevron() }
    }
    // shortcut: Ajuda and Privadesa have no native page yet; the rows name where they will go, with no arrow (as iOS)
    Column(Modifier.card()) {
        SettingsRow(null, null, stringResource(R.string.launcher_settings_help), first = true) {}
        SettingsRow(null, null, stringResource(R.string.html_common_privacy)) {}
    }
    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
        Label("Mulassa Games $version", Fonts.balooBold, 13.dp, Palette.cream.copy(alpha = 0.55f))
    }
}

// No in-app review library in the app: the Play listing itself, in the Play app when it is there.
private fun rate(ctx: Context) {
    val market = Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=${ctx.packageName}"))
    try { ctx.startActivity(market) } catch (_: ActivityNotFoundException) { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(STORE_URL))) }
}

private fun share(ctx: Context) =
    ctx.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, STORE_URL), null))

// A card: a faint cream wash with a faint cream rim.
// Debug builds only, not player copy: the live-update site (LiveUpdate.server), checked again on the launcher's next start.
@Composable
private fun LiveServer(ctx: Context) {
    var enabled by remember { androidx.compose.runtime.mutableStateOf(NativeSessions.enabled(ctx)) }
    var url by androidx.compose.runtime.saveable.rememberSaveable { androidx.compose.runtime.mutableStateOf(LiveUpdate.server(ctx)) }
    // as iOS: the caption above one card, the switch then the field
    Label("Servidor d'actualitzacions (debug)", Fonts.balooBold, 13.dp, Palette.cream.copy(alpha = 0.7f), Modifier.padding(horizontal = M))
    Column(Modifier.card()) {
        ToggleRow(PHONE, Palette.yellow, "native-session", enabled, first = true) {
            NativeSessions.setEnabled(ctx, it)
            enabled = it
        }
        androidx.compose.foundation.text.BasicTextField(url, { url = it; LiveUpdate.server(ctx, it) },
            Modifier.fillMaxWidth().heightIn(min = 52.dp).drawBehind { drawRect(Palette.cream.copy(alpha = 0.1f), size = Size(size.width, density)) }
                .padding(horizontal = M, vertical = 15.dp), singleLine = true,
            textStyle = androidx.compose.ui.text.TextStyle(fontFamily = Fonts.balooBold, fontSize = 17.dp.fixed(), color = Palette.cream),
            cursorBrush = androidx.compose.ui.graphics.SolidColor(Palette.yellowHi),
            keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(keyboardType = androidx.compose.ui.text.input.KeyboardType.Uri, autoCorrectEnabled = false),
            decorationBox = { field -> Box { if (url.isEmpty()) Label("el del bundle (version.json)", Fonts.balooBold, 17.dp, Palette.cream.copy(alpha = 0.35f)); field() } })
    }
}

internal fun Modifier.card() = drawBehind {
    val r = CornerRadius(18 * density); val w = 1.5f * density
    drawRoundRect(Palette.cream.copy(alpha = 0.08f), cornerRadius = r)
    drawRoundRect(Palette.cream.copy(alpha = 0.14f), Offset(w / 2, w / 2), Size(size.width - w, size.height - w), CornerRadius(r.x - w / 2), style = Stroke(w))
}

@Composable
internal fun SettingsRow(icon: Path?, color: Color?, label: String, first: Boolean = false, onClick: (() -> Unit)? = null, checked: Boolean? = null,
                        end: @Composable RowScope.() -> Unit) {
    Row(Modifier.fillMaxWidth().heightIn(min = 52.dp)
        .then(when { // a switch says whether it is on (TalkBack), a button only that it acts
            checked != null && onClick != null -> Modifier.toggleable(checked, role = Role.Switch) { onClick() }
            onClick != null -> Modifier.clickable(role = Role.Button, onClick = onClick)
            else -> Modifier
        })
        .drawBehind { if (!first) drawRect(Palette.cream.copy(alpha = 0.1f), size = Size(size.width, density)) }
        .padding(horizontal = M), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        if (icon != null && color != null) Box(Modifier.size(32.dp).drawBehind { drawRoundRect(color, cornerRadius = CornerRadius(9 * density)) }, contentAlignment = Alignment.Center) {
            Box(Modifier.size(20.dp).drawBehind { icon24(icon, Palette.ink, 2.2f) })
        }
        Box(Modifier.weight(1f)) { Label(label, Fonts.baloo, 17.dp, Palette.cream) }
        end()
    }
}

@Composable
private fun ToggleRow(icon: Path, color: Color, label: String, on: Boolean, first: Boolean = false, set: (Boolean) -> Unit) =
    SettingsRow(icon, color, label, first, onClick = { set(!on) }, checked = on) {
        Box(Modifier.size(51.dp, 31.dp).drawBehind {
            val d = density
            drawRoundRect(if (on) hex("#6fbf4a") else Palette.cream.copy(alpha = 0.2f), cornerRadius = CornerRadius(16 * d))
            drawCircle(Color.White, 13.5f * d, Offset(if (on) size.width - 15.5f * d else 15.5f * d, size.height / 2))
        })
    }

@Composable
internal fun Chevron() = Box(Modifier.size(9.dp, 14.dp).drawBehind {
    val s = size.width / 9
    drawPath(Path().apply { moveTo(1.5f * s, 1.5f * s); lineTo(7 * s, 7 * s); lineTo(1.5f * s, 12.5f * s) }, Palette.cream.copy(alpha = 0.5f), style = Stroke(2.2f * density))
})

// A round header button: cream ring on dark, a hard drop edge, a line icon.
@Composable
internal fun RoundButton(icon: Path, label: String, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Box(modifier.size(44.dp).semantics { contentDescription = label }.squash(2.dp, onClick = onClick).drawBehind {
        val r = size.minDimension / 2; val d = density
        drawCircle(Color.Black.copy(alpha = 0.5f), r, center + Offset(0f, 3 * d))
        drawCircle(hex("#3a2414"), r)
        drawCircle(Palette.cream, r - d, style = Stroke(2 * d))
    }, contentAlignment = Alignment.Center) {
        Box(Modifier.size(24.dp).drawBehind { icon24(icon, Palette.cream, 2.2f) })
    }
}

// ronda-10's icons, on 24×24
internal fun svg(d: String) = PathParser().parsePathString(d).toPath()
private val CLOSE = svg("M7 7l10 10M17 7L7 17")
private val BACK = svg("M14.5 5.5L8 12l6.5 6.5")
private val SOUND = svg("M4 9.5h4l5-4.5v14l-5-4.5H4zM16.5 9a4.5 4.5 0 0 1 0 6")
private val MUSIC = svg("M9 18V5l11-2v13M3 18a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M14 16a3 3 0 1 0 6 0a3 3 0 1 0 -6 0")
private val PHONE = svg("M10 3.5h4a2 2 0 0 1 2 2v13a2 2 0 0 1 -2 2h-4a2 2 0 0 1 -2 -2v-13a2 2 0 0 1 2 -2zM4.5 8.5v7M19.5 8.5v7")
private val GLOBE = svg("M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M3 12h18M12 3c2.8 3 2.8 15 0 18M12 3c-2.8 3-2.8 15 0 18")
private val STAR = svg("M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z")
private val SHARE = svg("M12 15V3.5M7.5 8L12 3.5L16.5 8M5 12v7.5h14V12")
