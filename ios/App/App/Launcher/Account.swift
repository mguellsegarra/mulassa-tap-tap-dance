import SwiftUI
import MulassaSession

// F4: the Perfil's account part while native auth is active: the player from
// my_profile_v2, and the flows the web's profile-ui.js has (create, confirm e-mail, sign in by code, sign out, delete), on the
// session owner (GameSession) and the same RPCs. Shared wording uses the web catalogue keys.
extension AccountModel {
    // The topmost controller: the account sheet (launcher) or the account sheet over a game; the captcha sheet goes over it.
    static var top: UIViewController {
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        var vc = scene?.windows.first { $0.isKeyWindow }?.rootViewController ?? UIViewController()
        while let next = vc.presentedViewController, !next.isBeingDismissed { vc = next }
        return vc
    }

    func present(_ what: String, launcher: Launcher?) async -> [String: Bool] {
        await openAccount(what) {
            await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
                let sheet = UIHostingController(rootView: AccountGameSheet(model: self, launcher: launcher, closed: { done.resume() }))
                Self.top.present(sheet, animated: true)
            }
        }
    }
}

extension AccountModel.Failure {
    var message: LocalizedStringKey {
        switch self {
        case .taken: "services.board.taken"
        case .blocked: "services.alias.blocked"
        case .code: "services.board.code"
        case .rateLimit: "services.board.rate_limit"
        case .captcha: "services.board.captcha_failed"
        case .offline: "services.board.unavailable"
        case .failed: "ui.profile.failed"
        case .cancelled: ""
        }
    }
}

// F7: the Perfil's account part while native auth is active (Sheets.swift): the player loose on the sheet, one loud next
// step, then one card. No avatar; the identity is the nickname, its seal and its status.
struct AccountRows: View {
    @ObservedObject var model: AccountModel

    var body: some View {
        Section {
            VStack(alignment: .leading, spacing: 16) {
                Identity(profile: model.profile).padding(.horizontal, identityInset)
                    .opacity(model.loaded || model.profile != nil ? 1 : 0)
                if model.loaded, let route = model.nextProfileAction {
                    AccountButton(title: route == .signUp ? "ui.profile.title.create" : "ui.profile.title.link") { model.path.append(route) }
                }
            }
        }
        .listRowBackground(Color.clear)
        .listRowInsets(EdgeInsets())
        Section {
            link(.detail, "launcher.stats.open", "#f0a51a", "chart.bar.fill")
            if model.profile == nil { link(.signIn, "ui.profile.title.recover", "#3fae5a", "key.fill") }
            else { link(.account, "launcher.account.title", "#8a7a66", "person.fill") }
        }
    }

}

// the rows' content edge in an inset-grouped list: the identity lines up with the swatches under it
private let identityInset: CGFloat = 20

private func link(_ route: AccountRoute, _ label: LocalizedStringKey, _ color: String, _ symbol: String) -> some View {
    NavigationLink(value: route) {
        HStack(spacing: 12) { Swatch(color: color, symbol: symbol); Text(label).font(.balooBold(17)) }
    }
}

// The player as the Perfil and «Compte» show it: nickname (+ seal), status under it; «Sense perfil» in its place.
struct Identity: View {
    let profile: AccountModel.Profile?
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let profile {
                HStack(spacing: 8) {
                    Text(verbatim: profile.alias).font(.baloo(30)).foregroundStyle(Palette.cream).lineLimit(1).minimumScaleFactor(0.6)
                    if profile.verified {
                        Image(systemName: "checkmark.seal.fill").font(.system(size: 20)).foregroundStyle(Color(UIColor(hex: "#3aa5e8")))
                    }
                }
                Text(profile.verified ? "ui.profile.verified" : "ui.profile.guest").font(.balooBold(15)).foregroundStyle(.secondary)
            } else {
                Text("launcher.account.none").font(.baloo(30)).foregroundStyle(.secondary)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

// «Compte»: the identity again, then signing out and deleting the profile.
private struct AccountScreen: View {
    @ObservedObject var model: AccountModel
    var body: some View {
        List {
            Section { Identity(profile: model.profile).padding(.horizontal, identityInset) }
                .listRowBackground(Color.clear).listRowInsets(EdgeInsets())
            Section {
                link(.signOut, "ui.profile.btn.signout", "#8a7a66", "rectangle.portrait.and.arrow.right")
                link(.delete, "ui.profile.btn.delete", "#e2483d", "trash.fill")
            }
        }
        .listStyle(.insetGrouped)
        .contentMargins(.top, 8, for: .scrollContent) // F7: the player right under the title, as the mockup
        .buttonStyle(.plain)
        .navigationTitle(Text("launcher.account.title"))
        .navigationBarTitleDisplayMode(.inline)
    }
}

// The account's navigation, on the model's path so a button (not only a row) can push and a flow can go back to the top.
struct AccountStack<Content: View>: View {
    @ObservedObject var model: AccountModel
    let launcher: Launcher?
    @ViewBuilder let content: () -> Content
    var body: some View {
        NavigationStack(path: $model.path) {
            content().navigationDestination(for: AccountRoute.self) { AccountDestination(model: model, route: $0, launcher: launcher) }
        }
    }
}

struct AccountDestination: View {
    @ObservedObject var model: AccountModel
    let route: AccountRoute
    let launcher: Launcher? // the games' names and art for the records
    var body: some View {
        switch route {
        case .detail: ProfileDetail(model: model, launcher: launcher)
        case .account: AccountScreen(model: model)
        case .create: CreateProfile(model: model)
        case .signUp: EmailCode(model: model, mode: .signUp)
        case .confirm: EmailCode(model: model, mode: .confirm)
        case .signIn: EmailCode(model: model, mode: .signIn)
        case .signOut, .delete: ConfirmAction(model: model, delete: route == .delete)
        }
    }
}

// The Perfil's player part: the native rows while native auth is active, else the sheet's own (Sheets.swift).
struct AccountPart<Legacy: View>: View {
    @ObservedObject var model: AccountModel
    @ViewBuilder let legacy: () -> Legacy
    var body: some View {
        if model.active { AccountRows(model: model) } else { legacy() }
    }
}

// One form step, as Android's (AccountSheet.kt): the lead, the field cards, the error just above the action, the buttons.
private struct Step<Content: View>: View {
    let title: LocalizedStringKey
    let lead: Text
    @ViewBuilder let content: () -> Content
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                lead.font(.balooBold(17)).lineSpacing(3).foregroundStyle(Palette.cream.opacity(0.85)).padding(.horizontal, 16)
                    .multilineTextAlignment(.center).frame(maxWidth: .infinity) // centred as the title and the buttons, as on the web
                content()
            }
            .padding(16)
        }
        .background(Color(UIColor.systemGroupedBackground))
        .navigationTitle(Text(title))
        .navigationBarTitleDisplayMode(.inline)
    }
}

// The action's error (a local check's or the server's), just above it.
private struct Problem: View {
    let note: LocalizedStringKey?
    let error: AccountModel.Failure?
    var body: some View {
        if let message = note ?? (error == .cancelled ? nil : error?.message) {
            Text(message).font(.balooBold(15)).foregroundStyle(Color(UIColor(hex: "#ff9d8a"))).padding(.horizontal, 16)
                .multilineTextAlignment(.center).frame(maxWidth: .infinity)
        }
    }
}

private struct Note: View {
    let text: LocalizedStringKey
    var body: some View {
        Text(text).font(.balooBold(14)).foregroundStyle(Palette.cream.opacity(0.6)).padding(.horizontal, 16)
            .multilineTextAlignment(.center).frame(maxWidth: .infinity)
    }
}

// As the language prompt's choices: a filled button on a hard darker edge, or a plain card one.
struct AccountButton: View {
    enum Kind { case primary, danger, plain }
    let title: LocalizedStringKey
    var kind = Kind.primary
    var busy = false
    let action: () -> Void
    @Environment(\.isEnabled) private var enabled
    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 16)
        let off = !enabled && !busy // a step not ready yet: clearly off, not a dimmed yellow
        let (fill, edge, ink): (Color, Color, Color) = if off { (Palette.cream.opacity(0.06), .clear, Palette.cream.opacity(0.6)) } else {
            switch kind {
            case .primary: (Color(Palette.yellow), Palette.yellowLo, Palette.ink)
            case .danger: (Color(UIColor(hex: "#e0483a")), Color(UIColor(hex: "#9a2a20")), Palette.cream)
            case .plain: (Palette.cream.opacity(0.08), .clear, Palette.cream)
            }
        }
        Button(action: action) {
            Text(busy ? "ui.profile.btn.working" : title).font(.baloo(19)).foregroundStyle(ink.opacity(busy ? 0.6 : 1))
                .frame(maxWidth: .infinity, minHeight: 52)
                .background(shape.fill(fill))
                .overlay(shape.strokeBorder(Palette.cream.opacity(kind == .plain && !off ? 0.14 : 0), lineWidth: 1.5)) // off: no edge, unlike a live plain one
                .background(shape.fill(edge).offset(y: 3)) // the hard drop edge
                .contentShape(Rectangle())
        }
        .buttonStyle(Squash())
        .disabled(busy)
        .padding(.top, 4)
    }
}

// A labelled field in a card, as the debug server's.
private struct Field<Input: View>: View {
    let label: LocalizedStringKey
    @ViewBuilder let input: () -> Input
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(.balooBold(13)).foregroundStyle(Palette.cream.opacity(0.7))
            input().font(.baloo(20)).foregroundStyle(Palette.cream).textInputAutocapitalization(.never).autocorrectionDisabled()
        }
        .padding(.horizontal, 16).padding(.vertical, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 18).fill(Palette.cream.opacity(0.08)))
        .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(Palette.cream.opacity(0.14), lineWidth: 1.5))
    }
}

private func input(_ text: Binding<String>, _ prompt: LocalizedStringKey) -> some View {
    TextField(text: text, prompt: Text(prompt).foregroundStyle(Palette.cream.opacity(0.3))) { EmptyView() }
}

private struct CreateProfile: View {
    @ObservedObject var model: AccountModel
    var confirmed: SessionOwner.Snapshot? = nil
    @Environment(\.dismiss) private var dismiss
    @ViewState private var alias = ""
    @ViewState private var error: AccountModel.Failure?
    @ViewState private var local: LocalizedStringKey?
    @ViewState private var busy = false
    var body: some View {
        Step(title: "ui.profile.title.create", lead: Text("launcher.account.createLead")) {
            Field(label: "html.profileAliasLabel") { input($alias, "html.profileAliasPlaceholder").submitLabel(.done).onSubmit(send) }
            Problem(note: local, error: error)
            AccountButton(title: "ui.profile.btn.createProfile", busy: busy, action: send)
        }
        .navigationBarBackButtonHidden(busy)
        .onChange(of: alias) { local = nil; error = nil }
    }
    private func send() {
        guard !busy else { return }
        let submitted = alias
        let result = AliasRules.validate(submitted)
        guard let clean = result.alias else { local = aliasProblem(result.reason); return }
        local = nil; error = nil; busy = true
        Task {
            defer { busy = false }
            do { try await model.create(alias: clean, confirmed: confirmed); dismiss() }
            catch {
                if alias == submitted { self.error = error as? AccountModel.Failure ?? .failed }
            }
        }
    }
}

// Confirm this guest's e-mail (email_change), sign in on a new phone (email), or (F6) create a confirmed profile: the
// address's code makes or enters its user, then the nickname if it has none. The «exists» choice in between.
private func highlight(_ value: String) -> Text {
    Text(verbatim: value).bold().foregroundColor(Palette.yellowHi)
}

private struct EmailCode: View {
    @ObservedObject var model: AccountModel
    enum Mode { case confirm, signIn, signUp }
    let mode: Mode
    @Environment(\.dismiss) private var dismiss
    private enum Phase { case email, exists, code, nickname }
    @ViewState private var phase: Phase
    @ViewState private var email = ""
    @ViewState private var code = ""
    @ViewState private var guest: SessionOwner.Snapshot?
    @ViewState private var step = AccountModel.EmailStep.confirm
    @ViewState private var emailHint = false
    @ViewState private var resent = false
    @ViewState private var resendAfter = Date.distantPast
    @ViewState private var error: AccountModel.Failure?
    @ViewState private var busy = false

    init(model: AccountModel, mode: Mode) {
        self.model = model
        self.mode = mode
        // signed in with an address but no nickname yet (left at that step): straight to it
        _phase = ViewState(initialValue: mode == .signUp && model.needsSignUpNickname ? .nickname : .email)
    }

    private var title: LocalizedStringKey {
        switch mode {
        case .signUp: "ui.profile.title.create"
        case .signIn: "ui.profile.title.recover"
        case .confirm: recovering ? "ui.profile.title.recover" : "ui.profile.title.link"
        }
    }

    var body: some View {
        Group {
            switch phase {
            case .email:
                Step(title: title, lead: Text(mode == .signIn ? "launcher.account.recoverLead"
                                              : mode == .signUp ? "launcher.account.signUpLead" : "launcher.account.confirmLead")) {
                    Field(label: "html.profileMailLabel") {
                        input(emailInput, "html.common.emailPlaceholder").keyboardType(.emailAddress).textContentType(.emailAddress)
                            .submitLabel(.send).onSubmit(sendEmail)
                            .disabled(busy)
                    }
                    if emailHint { Note(text: "\(String(localized: "ui.profile.hint.email"))") } // as is: the example is no mail link
                    Note(text: "html.rich.profileNote")
                    Problem(note: nil, error: error)
                    AccountButton(title: "ui.profile.btn.sendCode", busy: busy, action: sendEmail)
                        .disabled(address == nil)
                }
            case .exists: // as Android: entering that profile deletes this guest; keeping it goes back to the address
                Step(title: "ui.profile.title.link",
                     lead: Text("launcher.account.existsLead \(highlight(email)) \(highlight(model.profile?.alias ?? String(localized: "launcher.account.thisPhone")))")) {
                    Problem(note: nil, error: error)
                    AccountButton(title: "launcher.account.switch", kind: .danger, busy: busy) { sendSignIn(step: .switchGuest(guest)) }
                    AccountButton(title: "launcher.account.keep", kind: .plain, action: changeEmail).disabled(busy)
                }
            case .code:
                Step(title: title, lead: recovering && mode != .signUp ? Text("ui.profile.lead.codeMaybe \(highlight(email))")
                                                                       : Text("ui.profile.lead.codeSent \(highlight(email))")) {
                    Field(label: "html.profileCodeLabel") {
                        TextField("html.profileCodeLabel", text: codeInput, prompt: Text("html.profileCodePlaceholder").foregroundStyle(Palette.cream.opacity(0.3)))
                            .keyboardType(.numberPad).textContentType(.oneTimeCode).disabled(busy)
                    }
                    if resent { Note(text: "ui.profile.note.resent") }
                    Problem(note: error == .code ? "launcher.account.invalidCode" : nil, error: error) // the app has the resend button: name it
                    AccountButton(title: "ui.profile.btn.checkCode", busy: busy, action: verify)
                        .disabled(code.count != 6)
                    TimelineView(.periodic(from: .now, by: 1)) { context in
                        let seconds = max(0, Int(ceil(resendAfter.timeIntervalSince(context.date))))
                        AccountButton(title: seconds > 0 ? "ui.profile.btn.resendIn \(seconds)" : "ui.profile.btn.resend",
                                      kind: .plain, action: resend)
                            .disabled(seconds > 0 || busy)
                    }
                    AccountButton(title: "ui.profile.btn.changeMail", kind: .plain, action: changeEmail).disabled(busy)
                }
            case .nickname: // already signed in: leaving here keeps the confirmed address, «Crea el perfil» comes back to this
                if let player = model.session { CreateProfile(model: model, confirmed: player) }
            }
        }
        .navigationBarBackButtonHidden(busy || phase == .code)
        .toolbar {
            if phase == .code {
                ToolbarItem(placement: .topBarLeading) {
                    Button(action: changeEmail) {
                        Label("ui.profile.btn.changeMail", systemImage: "chevron.backward")
                    }
                    .disabled(busy)
                }
            }
        }
    }

    private var emailInput: Binding<String> {
        Binding(get: { email }, set: {
            email = $0.filter { !$0.isWhitespace }
            emailHint = false
            error = nil
        })
    }

    private var codeInput: Binding<String> {
        Binding(get: { code }, set: {
            code = String($0.filter { $0.isASCII && $0.isNumber }.prefix(6))
            error = nil
        })
    }

    private var recovering: Bool {
        if case .confirm = step { return false }
        return true
    }

    private var address: String? {
        let a = email.lowercased()
        return a.range(of: #"^[^@\s]+@[^@\s]+\.[^@\s]+$"#, options: .regularExpression) == nil ? nil : a
    }
    private func run(_ work: @escaping () async throws -> Void) {
        guard !busy else { return }
        error = nil; resent = false; busy = true
        Task {
            defer { busy = false }
            do { try await work() }
            catch AccountModel.Failure.cancelled { changeEmail() }
            catch {
                let failure = error as? AccountModel.Failure ?? .failed
                if failure == .code { code = "" }
                self.error = failure
            }
        }
    }
    private func sendEmail() {
        guard !busy else { return }
        guard let address else { emailHint = true; return }
        email = address
        if mode == .signIn { return sendSignIn(step: .signIn) }
        if mode == .signUp {
            return run {
                sent(step: try await model.sendSignUp(email: address))
            }
        }
        run {
            let result = try await model.sendConfirm(email: address)
            switch result {
            case .sent: sent(step: .confirm)
            case .exists(let previous): guest = previous; phase = .exists
            }
        }
    }
    private func sendSignIn(step: AccountModel.EmailStep) {
        let address = email
        run {
            try await model.sendSignIn(email: address)
            sent(step: step)
        }
    }
    private func sent(step: AccountModel.EmailStep) {
        resent = phase == .code
        self.step = step
        resendAfter = Date.now.addingTimeInterval(60)
        code = ""; phase = .code
    }
    private func resend() {
        guard Date.now >= resendAfter else { return }
        if recovering && mode != .signUp { sendSignIn(step: step) }
        else { sendEmail() }
    }
    private func changeEmail() {
        code = ""; error = nil; resent = false; guest = nil; phase = .email
    }
    private func verify() {
        guard code.count == 6 else { return }
        run {
            try await model.verify(email: email, code: code, step: step)
            if mode == .signUp, model.needsSignUpNickname { phase = .nickname } else { dismiss() }
        }
    }
}

private struct ConfirmAction: View {
    @ObservedObject var model: AccountModel
    let delete: Bool
    @ViewState private var error: AccountModel.Failure?
    @ViewState private var busy = false
    var body: some View {
        Step(title: delete ? "ui.profile.btn.delete" : "ui.profile.btn.signout", lead: lead) {
            Problem(note: nil, error: error)
            AccountButton(title: delete ? "ui.profile.delete.yes" : "ui.profile.signout.yes", kind: .danger, busy: busy, action: send)
        }
        .navigationBarBackButtonHidden(busy)
    }
    private var lead: Text {
        if delete { return Text("launcher.account.deleteLead") }
        if model.session?.anonymous == false, let mail = model.session?.email, !mail.isEmpty {
            return Text("launcher.account.signoutLead \(highlight(mail))")
        }
        return Text("launcher.account.signoutGuest")
    }
    private func send() {
        guard !busy else { return }
        error = nil; busy = true
        Task {
            defer { busy = false }
            do { try await (delete ? model.delete() : model.signOut()); model.path = [] } // «Compte» has no account left
            catch { self.error = error as? AccountModel.Failure ?? .failed }
        }
    }
}

// The account part over a game (openAccount): only the account rows, the game keeps its own settings.
struct AccountGameSheet: View {
    @ObservedObject var model: AccountModel
    let launcher: Launcher?
    let closed: () -> Void
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        AccountStack(model: model, launcher: launcher) {
            List { AccountRows(model: model) }
                .listStyle(.insetGrouped)
                .contentMargins(.top, 8, for: .scrollContent) // F7: the player right under the title, as the mockup
                .buttonStyle(.plain)
                .navigationTitle(Text("html.accountTitle"))
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .confirmationAction) {
                        Button { dismiss() } label: { Text("html.attr.close").font(.balooBold(17)) }
                    }
                }
        }
        .preferredColorScheme(.dark)
        .tint(Palette.yellowHi)
        .onDisappear(perform: closed)
    }
}

private func aliasProblem(_ reason: String?) -> LocalizedStringKey {
    switch reason {
    case "chars": "services.alias.chars"
    case "spaces": "services.alias.spaces"
    case "length": "services.alias.length \(3) \(16)"
    case "letters": "services.alias.letters"
    case "repeat": "services.alias.repeat"
    default: "services.alias.blocked"
    }
}
