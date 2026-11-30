import SwiftUI
import MulassaSession

// F4: the Perfil's account part while native auth is active (debug switch + a bundle with sessionAdapter): the player from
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

    func present(_ what: String) async -> [String: Bool] {
        await openAccount(what) {
            await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
                let sheet = UIHostingController(rootView: AccountGameSheet(model: self, closed: { done.resume() }))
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
        case .noProfile: "services.board.noprofile"
        case .email: "services.board.email"
        case .offline: "services.board.unavailable"
        case .failed: "ui.profile.failed"
        case .cancelled: ""
        }
    }
}

// The rows that replace the player and its counters in the Perfil (Sheets.swift) while native auth is active.
struct AccountRows: View {
    @ObservedObject var model: AccountModel

    var body: some View {
        Section {
            if let profile = model.profile {
                NavigationLink(value: AccountRoute.detail) { PlayerRow(profile: profile, size: 56) }
            } else {
                NavigationLink(value: AccountRoute.create) {
                    HStack(spacing: 14) {
                        Avatar(size: 56)
                        Text("launcher.account.create").font(.baloo(22)).foregroundStyle(Palette.cream)
                    }
                    .padding(.vertical, 4)
                }
            }
        }
        if model.loaded { Section { actions } }
    }

    @ViewBuilder private var actions: some View {
        if model.session == nil || model.profile == nil {
            link(.signIn, "ui.profile.title.recover", "#3fae5a", "key.fill")
        }
        if model.profile != nil, model.session?.anonymous == true {
            link(.confirm, "ui.profile.btn.link", "#3aa5e8", "envelope.fill")
        }
        if model.session != nil, model.profile != nil {
            link(.signOut, "ui.profile.btn.signout", "#8a7a66", "rectangle.portrait.and.arrow.right")
            link(.delete, "ui.profile.btn.delete", "#e2483d", "trash.fill")
        }
    }

    private func link(_ route: AccountRoute, _ label: LocalizedStringKey, _ color: String, _ symbol: String) -> some View {
        NavigationLink(value: route) {
            HStack(spacing: 12) { Swatch(color: color, symbol: symbol); Text(label).font(.balooBold(17)) }
        }
    }
}

struct PlayerRow: View {
    let profile: AccountModel.Profile
    var size: CGFloat
    var body: some View {
        HStack(spacing: 14) {
            Avatar(size: size)
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 6) {
                    Text(verbatim: profile.alias).font(.baloo(22)).foregroundStyle(Palette.cream)
                    if profile.verified {
                        Image(systemName: "checkmark.seal.fill").font(.system(size: 17)).foregroundStyle(Color(UIColor(hex: "#3aa5e8")))
                    }
                }
                Text(profile.verified ? "ui.profile.verified" : "ui.profile.guest").font(.balooBold(15)).foregroundStyle(.secondary)
            }
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
    }
}

struct AccountDestination: View {
    @ObservedObject var model: AccountModel
    let route: AccountRoute
    var body: some View {
        switch route {
        case .detail: ProfileDetail(model: model)
        case .create: CreateProfile(model: model)
        case .confirm: EmailCode(model: model, signIn: false)
        case .signIn: EmailCode(model: model, signIn: true)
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

// F5 fills it with the statistics; for now the name and its mark only.
private struct ProfileDetail: View {
    @ObservedObject var model: AccountModel
    var body: some View {
        VStack(spacing: 10) {
            Avatar(size: 96)
            if let profile = model.profile {
                HStack(spacing: 8) {
                    Text(verbatim: profile.alias).font(.baloo(30)).foregroundStyle(Palette.cream)
                    if profile.verified {
                        Image(systemName: "checkmark.seal.fill").font(.system(size: 22)).foregroundStyle(Color(UIColor(hex: "#3aa5e8")))
                    }
                }
                Text(profile.verified ? "ui.profile.verified" : "ui.profile.guest").font(.balooBold(17)).foregroundStyle(.secondary)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .padding(.top, 32)
        .background(Color(UIColor.systemGroupedBackground))
        .navigationTitle(Text("html.accountTitle"))
        .navigationBarTitleDisplayMode(.inline)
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
        }
    }
}

private struct Note: View {
    let text: LocalizedStringKey
    var body: some View {
        Text(text).font(.balooBold(14)).foregroundStyle(Palette.cream.opacity(0.6)).padding(.horizontal, 16)
    }
}

// As the language prompt's choices: a filled button on a hard darker edge, or a plain card one.
private struct AccountButton: View {
    enum Kind { case primary, danger, plain }
    let title: LocalizedStringKey
    var kind = Kind.primary
    var busy = false
    let action: () -> Void
    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 16)
        let (fill, edge, ink): (Color, Color, Color) = switch kind {
        case .primary: (Color(Palette.yellow), Palette.yellowLo, Palette.ink)
        case .danger: (Color(UIColor(hex: "#e0483a")), Color(UIColor(hex: "#9a2a20")), Palette.cream)
        case .plain: (Palette.cream.opacity(0.08), .clear, Palette.cream)
        }
        Button(action: action) {
            Text(busy ? "ui.profile.btn.working" : title).font(.baloo(19)).foregroundStyle(ink.opacity(busy ? 0.6 : 1))
                .frame(maxWidth: .infinity, minHeight: 52)
                .background(shape.fill(fill))
                .overlay(shape.strokeBorder(Palette.cream.opacity(kind == .plain ? 0.14 : 0), lineWidth: 1.5))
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
            do { try await model.create(alias: clean); dismiss() }
            catch {
                if alias == submitted { self.error = error as? AccountModel.Failure ?? .failed }
            }
        }
    }
}

// Confirm this guest's e-mail (email_change), or sign in on a new phone (email). The «exists» choice in between.
private func highlight(_ value: String) -> Text {
    Text(verbatim: value).bold().foregroundColor(Palette.yellowHi)
}

private struct EmailCode: View {
    @ObservedObject var model: AccountModel
    let signIn: Bool
    @Environment(\.dismiss) private var dismiss
    private enum Phase { case email, exists, code }
    @ViewState private var phase = Phase.email
    @ViewState private var email = ""
    @ViewState private var code = ""
    @ViewState private var guest: SessionOwner.Snapshot?
    @ViewState private var step = AccountModel.EmailStep.confirm
    @ViewState private var error: AccountModel.Failure?
    @ViewState private var busy = false

    var body: some View {
        Group {
            switch phase {
            case .email:
                Step(title: signIn ? "ui.profile.title.recover" : "ui.profile.title.link",
                     lead: Text(signIn ? "launcher.account.recoverLead" : "launcher.account.confirmLead")) {
                    Field(label: "html.profileMailLabel") {
                        input($email, "html.common.emailPlaceholder").keyboardType(.emailAddress).textContentType(.emailAddress)
                            .submitLabel(.send).onSubmit(sendEmail)
                    }
                    Note(text: "html.rich.profileNote")
                    Problem(note: nil, error: error)
                    AccountButton(title: "ui.profile.btn.sendCode", busy: busy, action: sendEmail)
                }
            case .exists: // as Android: entering that profile deletes this guest; keeping it goes back to the address
                Step(title: "ui.profile.title.link",
                     lead: Text("launcher.account.existsLead \(highlight(email)) \(highlight(model.profile?.alias ?? String(localized: "launcher.account.thisPhone")))")) {
                    Problem(note: nil, error: error)
                    AccountButton(title: "launcher.account.switch", kind: .danger, busy: busy) { sendSignIn(step: .switchGuest(guest)) }
                    AccountButton(title: "launcher.account.keep", kind: .plain) { error = nil; phase = .email }.disabled(busy)
                }
            case .code:
                Step(title: recovering ? "ui.profile.title.recover" : "ui.profile.title.link",
                     lead: Text("ui.profile.lead.codeSent \(highlight(email))")) {
                    Field(label: "html.profileCodeLabel") {
                        TextField("html.profileCodeLabel", text: $code, prompt: Text(verbatim: "")).keyboardType(.numberPad).textContentType(.oneTimeCode)
                            .onChange(of: code) { _, v in code = String(v.filter(\.isNumber).prefix(6)) }
                    }
                    Problem(note: nil, error: error)
                    AccountButton(title: "ui.profile.btn.checkCode", busy: busy, action: verify)
                }
            }
        }
        .navigationBarBackButtonHidden(busy)
        .onChange(of: email) { error = nil }
        .onChange(of: code) { error = nil }
    }

    private var recovering: Bool {
        if case .confirm = step { return false }
        return true
    }

    private var address: String? {
        let a = email.trimmingCharacters(in: .whitespaces).lowercased()
        return a.range(of: #"^[^@\s]+@[^@\s]+\.[^@\s]+$"#, options: .regularExpression) == nil ? nil : a
    }
    private func run(_ work: @escaping () async throws -> Void) {
        guard !busy else { return }
        let submitted = (email, code)
        error = nil; busy = true
        Task {
            defer { busy = false }
            do { try await work() }
            catch {
                if (email, code) == submitted { self.error = error as? AccountModel.Failure ?? .failed }
            }
        }
    }
    private func sendEmail() {
        guard let address else { error = .email; return }
        email = address
        if signIn { return sendSignIn(step: .signIn) }
        run {
            let result = try await model.sendConfirm(email: address)
            guard email == address else { return }
            switch result {
            case .sent: step = .confirm; code = ""; phase = .code
            case .exists(let previous): guest = previous; phase = .exists
            }
        }
    }
    private func sendSignIn(step: AccountModel.EmailStep) {
        let address = email
        run {
            try await model.sendSignIn(email: address)
            guard email == address else { return }
            self.step = step; code = ""; phase = .code
        }
    }
    private func verify() {
        guard code.count == 6 else { error = .code; return }
        run {
            try await model.verify(email: email, code: code, step: step)
            dismiss()
        }
    }
}

private struct ConfirmAction: View {
    @ObservedObject var model: AccountModel
    let delete: Bool
    @Environment(\.dismiss) private var dismiss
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
            do { try await (delete ? model.delete() : model.signOut()); dismiss() }
            catch { self.error = error as? AccountModel.Failure ?? .failed }
        }
    }
}

// The account part over a game (openAccount): only the account rows, the game keeps its own settings.
struct AccountGameSheet: View {
    @ObservedObject var model: AccountModel
    let closed: () -> Void
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        NavigationStack(path: $model.path) {
            List { AccountRows(model: model) }
                .listStyle(.insetGrouped)
                .buttonStyle(.plain)
                .navigationDestination(for: AccountRoute.self) { AccountDestination(model: model, route: $0) }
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
