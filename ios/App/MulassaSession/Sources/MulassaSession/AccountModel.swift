import Combine
import Foundation

@MainActor public protocol AccountHost: AnyObject {
    var owner: SessionOwner? { get }
    func ensureAccountSession() async throws -> SessionOwner.Snapshot
    func accountCaptcha() async throws -> String
}

public enum AccountRoute: Hashable { case detail, account, create, signUp, confirm, signIn, signOut, delete }

@MainActor public final class AccountModel: ObservableObject {
    public struct Profile: Equatable { public let alias: String; public let verified: Bool; public var publicId: String? = nil }
    public enum Failure: Error { case taken, blocked, code, rateLimit, captcha, offline, failed, cancelled }
    public enum EmailStep { case confirm, signIn, signUp(SessionOwner.Snapshot?), switchGuest(SessionOwner.Snapshot?) }
    public enum ConfirmResult { case sent, exists(SessionOwner.Snapshot?) }

    @Published public private(set) var active = false
    @Published public private(set) var session: SessionOwner.Snapshot?
    @Published public private(set) var profile: Profile?
    @Published public private(set) var loaded = false
    @Published public var path: [AccountRoute] = []
    @Published public internal(set) var statsLoad = StatsLoad.loading
    public var nextProfileAction: AccountRoute? {
        guard let session, let profile else { return .signUp }
        return session.anonymous && !profile.verified ? .confirm : nil
    }
    public var needsSignUpNickname: Bool { session?.anonymous == false && profile == nil }

    private var reloadNumber = 0
    private var completed = false
    unowned let game: any AccountHost
    public var prepare: () async -> Void = {}

    public init(session: any AccountHost) { game = session }

    public func reload() async {
        reloadNumber += 1
        let number = reloadNumber
        await prepare()
        guard number == reloadNumber else { return }
        let owner = game.owner
        active = owner != nil
        let next = try? await owner?.snapshot()
        guard number == reloadNumber else { return }
        if next?.generation != session?.generation || next?.userId != session?.userId || next == nil {
            statsLoad = next == nil ? .done(PlayerStats()) : .loading
            profile = nil
        }
        session = next
        guard let owner else { return }
        if let next {
            let fetched = try? await fetchProfile(owner, for: next)
            let current = try? await owner.snapshot()
            guard number == reloadNumber, game.owner === owner,
                  current?.userId == next.userId, current?.generation == next.generation else { return }
            if fetched == nil { statsLoad = .done(PlayerStats()) }
            else if profile == nil || profile?.publicId != fetched?.publicId { statsLoad = .loading }
            profile = fetched
        }
        loaded = true
    }

    private func fetchProfile(_ owner: SessionOwner, for expected: SessionOwner.Snapshot) async throws -> Profile? {
        let player = try await owner.accountSnapshot()
        guard player.userId == expected.userId, player.generation == expected.generation else { throw Failure.cancelled }
        return try await readProfile(owner, as: player)
    }

    private func readProfile(_ owner: SessionOwner, as player: SessionOwner.Snapshot) async throws -> Profile? {
        let data = try await owner.accountRequest("rest/v1/rpc/my_profile_v2", as: player)
        let json = try JSONSerialization.jsonObject(with: data)
        let row = (json as? [[String: Any]])?.first ?? json as? [String: Any]
        if let rows = json as? [[String: Any]], rows.isEmpty { return nil }
        guard let row, let value = row["alias"] else { throw Failure.failed }
        if value is NSNull { return nil }
        guard let alias = value as? String else { throw Failure.failed }
        guard !alias.isEmpty else { return nil }
        return Profile(alias: alias, verified: row["verified"] as? Bool ?? false, publicId: row["public_id"] as? String)
    }

    private func owned<T>(_ work: (SessionOwner) async throws -> T) async throws -> T {
        guard let owner = game.owner else { throw Failure.offline }
        do { return try await work(owner) }
        catch let error as Failure { throw error }
        catch SessionOwner.Failure.rateLimited { throw Failure.rateLimit }
        catch SessionOwner.Failure.captchaFailed { throw Failure.captcha }
        catch SessionOwner.Failure.unavailable { throw Failure.offline }
        catch is URLError { throw Failure.offline }
        catch { throw Failure.failed }
    }

    public func create(alias: String, confirmed: SessionOwner.Snapshot? = nil) async throws {
        try await owned { owner in
            let ensured: SessionOwner.Snapshot
            if let confirmed {
                guard !confirmed.anonymous else { throw Failure.cancelled }
                ensured = confirmed
            } else {
                ensured = try await game.ensureAccountSession()
            }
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
        try await owned { owner in
            let token = try await game.accountCaptcha()
            do { try await owner.sendSignInCode(email: email, captchaToken: token) }
            catch SessionOwner.Failure.notFound { return } // Keep address lookup private.
        }
    }

    public func sendSignUp(email: String) async throws -> EmailStep {
        let guest = session?.anonymous == true && profile == nil ? session : nil
        try await owned { owner in
            try await owner.sendSignInCode(email: email, captchaToken: try await game.accountCaptcha(), create: true)
        }
        return .signUp(guest)
    }

    public func verify(email: String, code: String, step: EmailStep) async throws {
        guard code.utf8.count == 6, code.utf8.allSatisfy({ (48...57).contains($0) }) else { throw Failure.code }
        try await owned { owner in
            let type: SessionOwner.CodeType
            var previous: SessionOwner.Snapshot?
            switch step {
            case .confirm: type = .emailChange
            case .signIn: type = .email
            case .switchGuest(let consent), .signUp(let consent):
                type = .email
                if let consent, let current = try? await owner.accountSnapshot(), current.anonymous,
                   current.userId == consent.userId, current.generation == consent.generation { previous = current }
            }
            let now: SessionOwner.Snapshot
            do { now = try await owner.verifyCode(email: email, code: code, type: type) }
            catch SessionOwner.Failure.rejected, SessionOwner.Failure.notFound, SessionOwner.Failure.exists { throw Failure.code }
            guard let previous, now.userId != previous.userId else { return }
            // A failed profile load can look like a missing nickname. Only retire a known unnamed guest.
            do {
                if case .signUp = step, try await readProfile(owner, as: previous) != nil { return }
                guard try await owner.stillGuest(previous) else { return }
                try await owner.deletePlayer(previous)
            } catch {
                return // Verification already switched accounts. A failed cleanup must not undo that sign-in.
            }
            try await owner.markGone(userId: previous.userId)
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
