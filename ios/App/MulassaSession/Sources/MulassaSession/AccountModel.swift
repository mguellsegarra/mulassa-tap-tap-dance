import Combine
import Foundation

@MainActor public protocol AccountHost: AnyObject {
    var nativeAccountEnabled: Bool { get }
    var owner: SessionOwner? { get }
    func ensureAccountSession() async throws -> SessionOwner.Snapshot
    func accountCaptcha() async throws -> String
}

public enum AccountRoute: Hashable { case detail, create, confirm, signIn, signOut, delete }

@MainActor public final class AccountModel: ObservableObject {
    public struct Profile: Equatable { public let alias: String; public let verified: Bool }
    public enum Failure: Error { case taken, blocked, code, noProfile, email, offline, failed, cancelled }
    public enum EmailStep { case confirm, signIn, switchGuest(SessionOwner.Snapshot?) }
    public enum ConfirmResult { case sent, exists(SessionOwner.Snapshot?) }

    @Published public private(set) var active = false
    @Published public private(set) var session: SessionOwner.Snapshot?
    @Published public private(set) var profile: Profile?
    @Published public private(set) var loaded = false
    @Published public var path: [AccountRoute] = []
    private var completed = false
    private unowned let game: any AccountHost
    public var prepare: () async -> Void = {}

    public init(session: any AccountHost) { game = session }

    public func reload() async {
        if game.nativeAccountEnabled { await prepare() }
        let owner = game.nativeAccountEnabled ? game.owner : nil
        active = owner != nil
        guard let owner else { session = nil; profile = nil; return }
        session = try? await owner.snapshot()
        profile = session == nil ? nil : try? await fetchProfile(owner)
        loaded = true
    }

    private func fetchProfile(_ owner: SessionOwner) async throws -> Profile? {
        let data = try await owner.accountRequest("rest/v1/rpc/my_profile_v2", as: owner.accountSnapshot())
        let json = try? JSONSerialization.jsonObject(with: data)
        let row = (json as? [[String: Any]])?.first ?? json as? [String: Any]
        guard let row, let alias = row["alias"] as? String, !alias.isEmpty else { return nil }
        return Profile(alias: alias, verified: row["verified"] as? Bool ?? false)
    }

    private func owned<T>(_ work: (SessionOwner) async throws -> T) async throws -> T {
        guard game.nativeAccountEnabled, let owner = game.owner else { throw Failure.offline }
        do { return try await work(owner) }
        catch let error as Failure { throw error }
        catch SessionOwner.Failure.rejected { throw Failure.code }
        catch { throw Failure.offline }
    }

    public func create(alias: String) async throws {
        try await owned { owner in
            let ensured = try await game.ensureAccountSession()
            let player = try await owner.accountSnapshot()
            guard ensured.generation == player.generation, ensured.userId == player.userId else { throw Failure.failed }
            _ = try await owner.accountRequest("rest/v1/rpc/update_alias", body: ["p_alias": alias], as: player)
        }
        completed = true
        await reload()
    }

    public func sendConfirm(email: String) async throws -> ConfirmResult {
        try await owned { owner in
            let before = try await owner.accountSnapshot()
            do { try await owner.changeEmail(email: email, generation: before.generation); return .sent }
            catch SessionOwner.Failure.exists { return .exists(before.anonymous ? before : nil) }
        }
    }

    public func sendSignIn(email: String) async throws {
        do { try await owned { try await $0.sendSignInCode(email: email, captchaToken: game.accountCaptcha()) } }
        catch Failure.code { throw Failure.noProfile }
    }

    public func verify(email: String, code: String, step: EmailStep) async throws {
        guard code.utf8.count == 6, code.utf8.allSatisfy({ (48...57).contains($0) }) else { throw Failure.code }
        try await owned { owner in
            let type: SessionOwner.CodeType
            var previous: SessionOwner.Snapshot?
            switch step {
            case .confirm: type = .emailChange
            case .signIn: type = .email
            case .switchGuest(let consent):
                type = .email
                if let consent, let current = try? await owner.accountSnapshot(), current.anonymous,
                   current.userId == consent.userId, current.generation == consent.generation { previous = current }
            }
            let now = try await owner.verifyCode(email: email, code: code, type: type)
            if let previous, now.userId != previous.userId, (try? await owner.stillGuest(previous)) == true {
                try? await owner.deletePlayer(previous)
            }
        }
        completed = true
        await reload()
    }

    public func signOut() async throws {
        try await owned { try await $0.signOut() }
        completed = true
        await reload()
    }

    public func delete() async throws {
        let deleted = try await owned { owner in
            let current = try await owner.accountSnapshot()
            try await owner.deletePlayer(current)
            return try await owner.markGone(userId: current.userId, generation: current.generation)
        }
        if deleted { completed = true }
        await reload()
    }

    public func openAccount(_ what: String, show: () async -> Void) async -> [String: Bool] {
        await reload()
        guard active else { return ["completed": false] }
        completed = false
        path = switch what {
        case "create", "prompt": session == nil || profile == nil ? [.create] : []
        case "link": profile != nil && session?.anonymous == true ? [.confirm] : []
        case "recover": [.signIn]
        default: []
        }
        await show()
        return ["completed": completed]
    }
}
