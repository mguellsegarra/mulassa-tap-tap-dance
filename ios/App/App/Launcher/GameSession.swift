import Capacitor
import MulassaSession

@MainActor
final class GameSession: AccountHost {
    #if DEBUG
    static let build = NativeSessionBuild.debug
    #else
    static let build = NativeSessionBuild.release(receiptURL: Bundle.main.appStoreReceiptURL)
    #endif
    static var enabled: Bool { build.enabled(switchOn: UserDefaults.standard.bool(forKey: "native-session")) }
    var nativeAccountEnabled: Bool { Self.enabled }

    private struct Config: Decodable {
        let supabaseUrl: URL
        let publishableKey: String
        let turnstileSiteKey: String
        init(at root: URL) throws {
            self = try JSONDecoder().decode(Self.self, from: Data(contentsOf: root.appendingPathComponent("app-config.json")))
        }
    }
    private static var processOwner: SessionOwner?
    private static var endpoint: URL?
    private(set) var owner: SessionOwner?
    private var root: URL?
    private var siteKey = ""
    private(set) lazy var account = AccountModel(session: self) // the native Perfil (Account.swift)
    private var ensuring: Task<SessionOwner.Snapshot, Error>?
    private var generation = 0
    private var user: String?
    private(set) var fields: [String: Any] = [:]
    private weak var host: MulassaBridgeViewController?
    weak var launcher: Launcher? // the profile screen's game rows over a game

    func prepare(host: MulassaBridgeViewController, at directory: URL) async throws -> URL {
        self.host = host
        close()
        // Protect all rollback targets before the first migration can acquire ownership.
        let enabled = Self.enabled
        let adapter = enabled ? WebBundle.adapter(at: directory) : nil
        let restricted = host.hasFrameRestrictedBridge
        let owns = !enabled || !restricted || (adapter ?? 0) < 1 ? try SessionOwner.hasStoredOwnership() : false
        switch SessionGate.decide(enabled: enabled, adapter: adapter, frameRestricted: restricted, ownsSession: owns) {
        case .web: return directory
        case .unavailable: throw SessionOwner.Failure.unavailable
        case .migrate, .resetBundle: break
        }
        try host.protectSessionBundles(beforeMigration: true)
        guard let directory = host.bridge?.config.appLocation, (WebBundle.adapter(at: directory) ?? 0) >= 1
        else { throw SessionOwner.Failure.unavailable }
        let config = try Config(at: directory)
        let embedded = try Config(at: WebBundle.builtin)
        guard config.supabaseUrl == embedded.supabaseUrl, !config.publishableKey.isEmpty,
              config.supabaseUrl.scheme == "https" || ["localhost", "127.0.0.1"].contains(config.supabaseUrl.host ?? ""),
              Self.endpoint == nil || Self.endpoint == config.supabaseUrl,
              let game = host.webView, let origin = host.bridge?.config.serverURL else { throw SessionOwner.Failure.unavailable }
        let session = Self.processOwner ?? SessionOwner(supabaseUrl: config.supabaseUrl, publishableKey: config.publishableKey)
        Self.processOwner = session
        Self.endpoint = config.supabaseUrl
        try await MigrationDocument().migrate(owner: session, game: game, origin: origin)
        owner = session
        root = directory
        siteKey = config.turnstileSiteKey
        try await refresh(notify: false)
        return directory
    }

    func close() { owner = nil; root = nil; fields = [:] }

    func shell() -> [String: Any] {
        GameShell.data(language: AppLanguage.shared.code, defaults: .standard, account: fields)
    }

    func bootstrap() async throws -> [String: Any] {
        guard let owner else { return shell() }
        let state = try await owner.gameState()
        guard self.owner === owner else { throw SessionOwner.Failure.superseded }
        return GameShell.data(language: AppLanguage.shared.code, defaults: .standard, account: state.fields)
    }

    func refresh(notify: Bool = true) async throws {
        guard let owner else { return }
        let state = try await owner.gameState()
        let (session, current, gone) = (state.session, state.generation, state.gone)
        guard self.owner === owner else { throw SessionOwner.Failure.superseded }
        let previous = user, changed = generation != current
        fields = state.fields
        if notify {
            guard let host, host.view.window?.windowScene?.activationState == .foregroundActive else { return }
            // A signed-out profile still owns its stats. Only a recorded deletion tells the games to forget them.
            for id in gone {
                host.mulassa.notifyListeners("account", data: AccountEvent.fields(deleted: id, current: session?.userId,
                                            previous: previous, generation: current))
            }
            if changed, !(session == nil && previous.map(gone.contains) == true) {
                host.mulassa.notifyListeners("account", data: AccountEvent.fields(deleted: nil, current: session?.userId,
                                            previous: previous, generation: current), retainUntilConsumed: true)
            }
        }
        generation = current
        user = session?.userId
        if notify, account.loaded, account.session?.generation != session?.generation || account.session?.userId != session?.userId {
            await account.reload()
        }
    }

    // A session now, or the Turnstile sheet (over `presenter`) and a new guest. Callers joining an ensure in flight share it.
    func ensure(from presenter: UIViewController) async throws -> SessionOwner.Snapshot {
        guard let owner, let root else { throw SessionOwner.Failure.unavailable }
        if let session = try await owner.snapshot() { return session }
        if let ensuring { return try await ensuring.value }
        let start = try await owner.generation
        let task = Task {
            let token = try await CaptchaSheet().challenge(from: presenter, root: root, key: siteKey)
            guard Self.enabled, self.owner === owner, presenter.view.window != nil,
                  try await owner.generation == start else { throw CaptchaSheet.Failure.cancelled }
            return try await owner.signInAnonymously(captchaToken: token)
        }
        ensuring = task
        defer { ensuring = nil }
        return try await task.value
    }

    // A captcha token for an e-mail sign-in code (GoTrue asks one for every OTP sign-in).
    func captcha(from presenter: UIViewController) async throws -> String {
        guard let root else { throw SessionOwner.Failure.unavailable }
        return try await CaptchaSheet().challenge(from: presenter, root: root, key: siteKey)
    }

    func ensureAccountSession() async throws -> SessionOwner.Snapshot {
        do { return try await ensure(from: AccountModel.top) }
        catch is CaptchaSheet.Failure { throw AccountModel.Failure.cancelled }
    }

    func accountCaptcha() async throws -> String {
        do { return try await captcha(from: AccountModel.top) }
        catch is CaptchaSheet.Failure { throw AccountModel.Failure.cancelled }
    }

    func perform(_ name: String, call: CAPPluginCall) async {
        guard Self.enabled, let owner, root != nil, let host, host.presentingViewController != nil,
              let page = host.webView?.url, let origin = host.bridge?.config.serverURL, page.scheme == origin.scheme,
              page.host == origin.host, page.port == origin.port, WebBundle.isEntryPath(page.path),
              page.path != MulassaBridgeViewController.rest else { call.reject("unavailable", "unavailable"); return }
        do {
            let value: [String: Any]
            switch name {
            case "sessionToken":
                let token = try await owner.token(fresh: call.getBool("fresh") ?? false)
                value = ["token": token as Any? ?? NSNull()]
            case "ensureSession":
                value = try await ensure(from: host).gameFields
            case "signOut":
                if call.getBool("gone") == true {
                    guard let id = call.getString("userId"), let generation = call.getInt("generation") else {
                        throw SessionOwner.Failure.unavailable
                    }
                    guard try await owner.markGone(userId: id, generation: generation) else { call.resolve(); return }
                } else {
                    try await owner.signOut()
                }
                value = [:]
            case "ackGone":
                guard let id = call.getString("userId"), !id.isEmpty else { throw SessionOwner.Failure.unavailable }
                try await owner.ackGone(userId: id)
                call.resolve()
                return
            case "openAccount": value = await account.present(call.getString("what") ?? "", launcher: launcher)
            default: throw SessionOwner.Failure.unavailable
            }
            try await refresh()
            call.resolve(value)
        } catch {
            let code = error is CaptchaSheet.Failure ? "cancelled" : "unavailable"
            call.reject(code, code)
        }
    }
}
