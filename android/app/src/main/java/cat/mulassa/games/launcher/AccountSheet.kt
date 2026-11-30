package cat.mulassa.games.launcher

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import cat.mulassa.games.R
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

// F4: the Perfil's account rows and the pages pushed inside the same sheet (Account.kt runs the flows).

internal fun pageTitle(a: AccountModel) = when (a.page) {
    Page.HOME -> R.string.html_accountTitle
    Page.DETAIL -> R.string.launcher_stats_row
    Page.CREATE, Page.JOIN -> R.string.ui_profile_title_create
    Page.ACCOUNT -> R.string.launcher_account_title
    Page.EMAIL, Page.EXISTS -> R.string.ui_profile_title_link
    Page.CODE -> a.codeTitle
    Page.SIGNIN -> R.string.ui_profile_title_recover
    Page.SIGNOUT -> R.string.ui_profile_btn_signout
    Page.DELETE -> R.string.ui_profile_btn_delete
}

// A game's openAccount ({ what }): the same pages in the same sheet over the game; `done` gets whether the flow it asked for ended.
internal fun presentAccount(activity: android.app.Activity, game: GameAccount, what: String?, done: (Boolean) -> Unit) {
    val view = androidx.compose.ui.platform.ComposeView(activity)
    view.setContent {
        val a = androidx.compose.runtime.remember { AccountModel(activity) }
        var ready by androidx.compose.runtime.remember { mutableStateOf(false) }
        androidx.compose.runtime.LaunchedEffect(Unit) { a.start(game, what); ready = true }
        if (ready) SheetFrame(rememberSky(null).sheet, stringResource(pageTitle(a)), back = if (a.page == Page.HOME) null else a::back, dismiss = {
            (view.parent as? android.view.ViewGroup)?.removeView(view)
            done(a.completed)
        }) { if (a.page == Page.HOME) AccountHome(a, true) else AccountPage(a) }
    }
    activity.addContentView(view, android.view.ViewGroup.LayoutParams(android.view.ViewGroup.LayoutParams.MATCH_PARENT, android.view.ViewGroup.LayoutParams.MATCH_PARENT))
}

// F7 (owner, 30 Nov 2026): who the player is, loose and not tappable; one loud next step; then the statistics and the account.
@Composable
internal fun AccountHome(a: AccountModel, ready: Boolean) {
    val p = a.profile
    Identity(p, ready)
    if (!ready) return
    if (p == null) Button(stringResource(R.string.ui_profile_title_create), Style.PRIMARY, true, a::startCreate)
    else if (!p.verified) Button(stringResource(R.string.ui_profile_title_link), Style.PRIMARY, true) { a.go(Page.EMAIL) }
    Column(Modifier.card()) {
        SettingsRow(CHART, hex("#9b6bd6"), stringResource(R.string.launcher_stats_row), first = true, onClick = { a.go(Page.DETAIL) }) { Chevron() }
        if (p == null) SettingsRow(KEY, hex("#3fae5a"), stringResource(R.string.ui_profile_title_recover), onClick = { a.go(Page.SIGNIN) }) { Chevron() }
        else SettingsRow(PERSON, hex("#8a7a6a"), stringResource(R.string.launcher_account_title), onClick = { a.go(Page.ACCOUNT) }) { Chevron() }
    }
}

// The nickname (with the seal once confirmed) and its status, or «Sense perfil»; aligned with the cards' icons.
@Composable
private fun Identity(p: PlayerProfile?, ready: Boolean) = Column(Modifier.fillMaxWidth().padding(horizontal = M), verticalArrangement = Arrangement.spacedBy(2.dp)) {
    when {
        !ready -> Label("—", Fonts.baloo, 30.dp, Palette.cream)
        p != null -> PlayerName(p, 30.dp)
        else -> Label(stringResource(R.string.launcher_account_none), Fonts.baloo, 30.dp, Palette.cream.copy(alpha = 0.55f))
    }
}

@Composable
private fun PlayerName(p: PlayerProfile, size: Dp) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        BasicText(p.alias, Modifier.weight(1f, fill = false), style = TextStyle(fontFamily = Fonts.baloo,
            fontSize = size.fixed(), color = Palette.cream))
        if (p.verified) Check(20.dp)
    }
    Label(stringResource(if (p.verified) R.string.ui_profile_verified else R.string.ui_profile_guest),
        Fonts.balooBold, 15.dp, Palette.cream.copy(alpha = 0.7f))
}

// The confirmed mark (the badge art waits for F5: a badge shows the check meanwhile).
@Composable
private fun Check(size: Dp) = Box(Modifier.size(size).drawBehind {
    drawCircle(hex("#3aa5e8"))
    val s = this.size.width / 24
    drawPath(Path().apply { moveTo(7 * s, 12.5f * s); lineTo(10.5f * s, 16 * s); lineTo(17 * s, 8.5f * s) }, Color.White,
        style = Stroke(2.6f * s, cap = StrokeCap.Round, join = StrokeJoin.Round))
})

@Composable
internal fun AccountPage(a: AccountModel, model: Launcher? = null) {
    val scope = rememberCoroutineScope()
    fun act(block: suspend AccountModel.() -> Unit): () -> Unit = { scope.launch { a.block() } }
    when (a.page) {
        Page.HOME -> Unit
        Page.DETAIL -> StatsPage(a, model)
        Page.CREATE -> {
            var alias by rememberSaveable { mutableStateOf("") }
            Lead(R.string.launcher_account_createLead)
            Field(stringResource(R.string.html_profileAliasLabel), alias, stringResource(R.string.html_profileAliasPlaceholder), KeyboardType.Text) { alias = it; a.error = null }
            Act(a, R.string.ui_profile_btn_createProfile, act { create(alias) })
        }
        Page.EMAIL, Page.SIGNIN, Page.JOIN -> {
            val send = act { sendCode() }
            Lead(when (a.page) {
                Page.EMAIL -> R.string.launcher_account_confirmLead
                Page.JOIN -> R.string.launcher_account_signUpLead
                else -> R.string.launcher_account_recoverLead
            })
            Field(stringResource(R.string.html_profileMailLabel), a.email, stringResource(R.string.html_common_emailPlaceholder),
                KeyboardType.Email, enabled = !a.busy, submit = send, change = a::editEmail)
            if (a.emailHint) Note(stringResource(R.string.ui_profile_hint_email), center = true)
            Note(stringResource(R.string.html_rich_profileNote), center = true)
            Act(a, R.string.ui_profile_btn_sendCode, send, enabled = a.validEmail)
        }
        Page.CODE -> {
            var code by rememberSaveable(a.sentAt) { mutableStateOf("") }
            val check = act {
                if (code.length == 6) {
                    verify(code)
                    if (error == R.string.launcher_account_invalidCode) code = ""
                }
            }
            var seconds by remember(a.sentAt) { mutableStateOf(a.resendSeconds()) }
            LaunchedEffect(a.sentAt) {
                while (seconds > 0) {
                    delay(1000)
                    seconds = a.resendSeconds()
                }
            }
            Lead(a.codeLead, a.email)
            Field(stringResource(R.string.html_profileCodeLabel), code, stringResource(R.string.html_profileCodePlaceholder), KeyboardType.NumberPassword, enabled = !a.busy, submit = check) {
                code = it.filter { digit -> digit in '0'..'9' }.take(6)
                a.error = null
            }
            if (a.resent) Note(stringResource(R.string.ui_profile_note_resent), center = true)
            Act(a, R.string.ui_profile_btn_checkCode, check, enabled = code.length == 6)
            Button(if (seconds > 0) stringResource(R.string.ui_profile_btn_resendIn, seconds) else stringResource(R.string.ui_profile_btn_resend),
                Style.PLAIN, !a.busy && seconds == 0L, act { sendCode() })
            Button(stringResource(R.string.ui_profile_btn_changeMail), Style.PLAIN, !a.busy, a::back)
        }
        Page.EXISTS -> {
            Lead(R.string.launcher_account_existsLead, a.email.trim(), a.profile?.alias ?: stringResource(R.string.launcher_account_thisPhone))
            Act(a, R.string.launcher_account_switch, act { switchProfile() }, danger = true)
            Button(stringResource(R.string.launcher_account_keep), Style.PLAIN, !a.busy) { a.back() }
        }
        Page.ACCOUNT -> {
            Identity(a.profile, true)
            Column(Modifier.card()) {
                SettingsRow(EXIT, hex("#8a7a6a"), stringResource(R.string.ui_profile_btn_signout), first = true, onClick = { a.go(Page.SIGNOUT) }) { Chevron() }
                SettingsRow(TRASH, DANGER, stringResource(R.string.ui_profile_btn_delete), onClick = { a.go(Page.DELETE) }) { Chevron() }
            }
        }
        Page.SIGNOUT -> {
            val mail = a.session?.email.orEmpty()
            if (a.session?.anonymous == false && mail.isNotEmpty()) Lead(R.string.launcher_account_signoutLead, mail)
            else Lead(R.string.launcher_account_signoutGuest)
            Act(a, R.string.ui_profile_signout_yes, act { signOut() }, danger = true)
        }
        Page.DELETE -> {
            Lead(R.string.launcher_account_deleteLead)
            Act(a, R.string.ui_profile_delete_yes, act { delete() }, danger = true)
        }
    }
}

// The profile screen's header: the same identity as the Perfil's (F7: no avatar).
@Composable
internal fun Detail(p: PlayerProfile?) = Identity(p, true)

private val leadArgument = Regex("""%(\d+)[$]s""")

@Composable
private fun Lead(resource: Int, vararg values: String) {
    val format = stringResource(resource)
    val text = buildAnnotatedString {
        var start = 0
        for (match in leadArgument.findAll(format)) {
            append(format.substring(start, match.range.first))
            withStyle(SpanStyle(color = Palette.yellowHi, fontWeight = FontWeight.Bold)) {
                append(values[match.groupValues[1].toInt() - 1])
            }
            start = match.range.last + 1
        }
        append(format.substring(start))
    }
    BasicText(text, Modifier.fillMaxWidth().padding(horizontal = M),
    style = TextStyle(fontFamily = Fonts.balooBold, fontSize = 17.dp.fixed(), lineHeight = 23.dp.fixed(), color = Palette.cream.copy(alpha = 0.85f),
        textAlign = androidx.compose.ui.text.style.TextAlign.Center)) // centred as the title and the buttons, as on the web
}

@Composable
internal fun Note(text: String, center: Boolean = false) = BasicText(text, Modifier.fillMaxWidth().padding(horizontal = M),
    style = TextStyle(fontFamily = Fonts.balooBold, fontSize = 14.dp.fixed(), lineHeight = 19.dp.fixed(), color = Palette.cream.copy(alpha = 0.6f),
        textAlign = if (center) androidx.compose.ui.text.style.TextAlign.Center else androidx.compose.ui.text.style.TextAlign.Unspecified))

// A labelled field in a card, as the debug server's.
@Composable
private fun Field(label: String, value: String, placeholder: String?, type: KeyboardType, enabled: Boolean = true,
                  submit: (() -> Unit)? = null, change: (String) -> Unit) =
    Column(Modifier.fillMaxWidth().card().padding(horizontal = M, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Label(label, Fonts.balooBold, 13.dp, Palette.cream.copy(alpha = 0.7f))
        val modifier = if (type == KeyboardType.NumberPassword) Modifier.semantics { contentType = ContentType.SmsOtpCode } else Modifier
        BasicTextField(value, change, modifier.fillMaxWidth(), singleLine = true, enabled = enabled,
            textStyle = TextStyle(fontFamily = Fonts.baloo, fontSize = 20.dp.fixed(), color = Palette.cream),
            cursorBrush = SolidColor(Palette.yellowHi),
            keyboardOptions = KeyboardOptions(keyboardType = type, autoCorrectEnabled = false, imeAction = if (submit == null) ImeAction.Default else ImeAction.Send),
            keyboardActions = KeyboardActions(onSend = { submit?.invoke() }),
            decorationBox = { field -> Box { if (value.isEmpty() && placeholder != null) Label(placeholder, Fonts.baloo, 20.dp, Palette.cream.copy(alpha = 0.3f)); field() } })
    }

// The page's action, its error just above it; «Un moment…» while it runs.
@Composable
private fun Act(a: AccountModel, label: Int, onClick: () -> Unit, danger: Boolean = false, enabled: Boolean = true) {
    a.error?.let {
        BasicText(stringResource(it, 3, 16), Modifier.fillMaxWidth().padding(horizontal = M),
            style = TextStyle(fontFamily = Fonts.balooBold, fontSize = 15.dp.fixed(), lineHeight = 20.dp.fixed(), color = hex("#ff9d8a"), textAlign = androidx.compose.ui.text.style.TextAlign.Center))
    }
    Button(stringResource(if (a.busy) R.string.ui_profile_btn_working else label), if (danger) Style.DANGER else Style.PRIMARY, enabled) { if (!a.busy) onClick() } // busy keeps its colour: «Un moment…» says it
}

internal enum class Style { PRIMARY, DANGER, PLAIN, OUTLINE }

// As the language prompt's choices: a filled button on a hard darker edge, or a plain card one.
@Composable
internal fun Button(text: String, kind: Style, enabled: Boolean, onClick: () -> Unit) {
    val shape = RoundedCornerShape(16.dp)
    // a step not ready yet: clearly off, not a dimmed yellow
    val (fill, edge, ink) = if (!enabled) Triple(Palette.cream.copy(alpha = 0.06f), null, Palette.cream.copy(alpha = 0.35f)) else when (kind) {
        Style.PRIMARY -> Triple(Palette.yellow, hex("#b98a0c"), Palette.ink)
        Style.DANGER -> Triple(DANGER, hex("#9a2a20"), Palette.cream)
        Style.PLAIN -> Triple(Palette.cream.copy(alpha = 0.08f), null, Palette.cream)
        Style.OUTLINE -> Triple(Color.Transparent, null, Palette.cream)
    }
    Box(Modifier.fillMaxWidth().padding(top = 4.dp).squash(3.dp, enabled = enabled, onClick = onClick)) {
        if (edge != null) Box(Modifier.matchParentSize().offset(y = 3.dp).background(edge, shape))
        Box(Modifier.fillMaxWidth().heightIn(min = 52.dp).background(fill, shape)
            .then(if (edge == null && enabled) Modifier.border(1.5.dp, Palette.cream.copy(alpha = if (kind == Style.OUTLINE) 0.5f else 0.14f), shape) else Modifier),
            contentAlignment = Alignment.Center) {
            Label(text, Fonts.baloo, 19.dp, ink.copy(alpha = if (enabled) 1f else 0.6f), center = true)
        }
    }
}

private val DANGER = hex("#e0483a")
private val CHART = svg("M5 20V12M10 20V6M15 20v-6M20 20V9")
private val PERSON = svg("M8.5 8a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0M5 20c.5-4 3.3-6 7-6s6.5 2 7 6")
private val KEY = svg("M14 4h4.5a1.5 1.5 0 0 1 1.5 1.5v13a1.5 1.5 0 0 1 -1.5 1.5H14M9.5 7.5L14 12l-4.5 4.5M14 12H3.5")
private val EXIT = svg("M10 4H5.5A1.5 1.5 0 0 0 4 5.5v13A1.5 1.5 0 0 0 5.5 20H10M15.5 7.5L20 12l-4.5 4.5M20 12H9")
private val TRASH = svg("M4.5 7h15M10 11v6M14 11v6M6.5 7l1 13h9l1-13M9.5 7V4h5v3")
