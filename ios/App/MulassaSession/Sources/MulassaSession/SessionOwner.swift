import Auth
import Foundation

// GoTrue writes sessions before returning them. Keep those writes private to the
// request until the owner checks its generation and commits to the Keychain.
private final class RequestStorage: AuthLocalStorage, @unchecked Sendable {
    private let lock = NSLock()
    private var values: [String: Data] = [:]
    func store(key: String, value: Data) { lock.withLock { values[key] = value } }
    func retrieve(key: String) -> Data? { lock.withLock { values[key] } }
    func remove(key: String) { lock.withLock { values[key] = nil } }
}

public actor SessionOwner {
    public enum Failure: Error { case unavailable, storage, rejected, superseded, exists, notFound, rateLimited, captchaFailed, authFailed }
    public enum CodeType { case email, emailChange }

    public struct Snapshot: Equatable, Sendable {
        public let userId: String
        public let token: String
        public let anonymous: Bool
        public let email: String
        public let generation: Int
    }

    private struct Record: Codable {
        var session: Session?
        var migrationDone = false
        var generation = 0
        var gone: [String] = []
    }

    private enum Verification: Error { case sessionless }

    private struct Legacy: Codable {
        let accessToken: String
        let refreshToken: String
    }

    private let store: any AuthLocalStorage
    private let url: URL
    private let key: String
    private let clock: @Sendable () -> Date
    private let fetch: AuthClient.FetchHandler
    private var lostRecord = false
    private var loaded = false
    private var record = Record()
    private var refresh: (generation: Int, task: Task<String?, Error>)?
    private var migration: (generation: Int, task: Task<Snapshot?, Error>)?

    public init(supabaseUrl: URL, publishableKey: String, store: any AuthLocalStorage = SecureStore(),
                clock: @escaping @Sendable () -> Date = { Date() },
                fetch: @escaping AuthClient.FetchHandler = { try await URLSession.shared.data(for: $0) }) {
        self.store = store
        url = supabaseUrl
        key = publishableKey
        self.clock = clock
        self.fetch = fetch
    }

    private static func validate(_ session: Session?) throws {
        guard let session else { return }
        guard !session.accessToken.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
              !session.refreshToken.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        else { throw Failure.unavailable }
    }

    private static func isCorrupt(_ error: Error) -> Bool {
        error is DecodingError || (error as? CocoaError)?.code == .fileReadCorruptFile
    }

    private func load() throws {
        guard !loaded else { return }
        do {
            let data = try store.retrieve(key: "record")
            let restored = try data.map { try JSONDecoder().decode(Record.self, from: $0) } ?? Record()
            try Self.validate(restored.session)
            record = restored
        } catch {
            guard Self.isCorrupt(error) else { throw Failure.unavailable }
            lostRecord = true
        }
        loaded = true
    }

    public var unrecoverable: Bool { get throws { try load(); return lostRecord } }

    private func client(session: Session? = nil) throws -> AuthClient {
        let storage = RequestStorage()
        if let session {
            storage.store(key: "session", value: try JSONEncoder().encode(session))
        }
        return AuthClient(configuration: .init(
            url: url.appendingPathComponent("auth/v1"), headers: ["apikey": key, "Authorization": "Bearer " + key],
            flowType: .implicit, storageKey: "session", localStorage: storage,
            fetch: { [fetch] request in
                let endpoint = request.url?.lastPathComponent
                if endpoint == "verify" {
                    let result = try await fetch(request)
                    if let status = (result.1 as? HTTPURLResponse)?.statusCode, (200..<300).contains(status) {
                        let body = try? JSONSerialization.jsonObject(with: result.0) as? [String: Any]
                        if result.0.isEmpty || body.map({ $0["access_token"] == nil && $0["user"] == nil }) == true {
                            throw Verification.sessionless
                        }
                    }
                    return result
                }
                guard endpoint == "token" || endpoint == "logout" else { return try await fetch(request) }
                // The SDK retries POSTs. A timeout can arrive after rotation or logout.
                let result: (Data, URLResponse)
                do { result = try await fetch(request) } catch { throw Failure.unavailable }
                guard let status = (result.1 as? HTTPURLResponse)?.statusCode else { throw Failure.unavailable }
                if !(200..<300).contains(status) {
                    if endpoint == "token", [400, 401, 403].contains(status), Self.tokenRejected(result.0) {
                        throw Failure.rejected
                    }
                    throw Failure.unavailable
                }
                return result
            },
            autoRefreshToken: false, emitLocalSessionAsInitialSession: true))
    }

    private func commit(_ change: (inout Record) -> Void) throws {
        try load()
        var next = record
        change(&next)
        try Self.validate(next.session)
        do { try store.store(key: "record", value: JSONEncoder().encode(next)) }
        catch { throw Failure.storage }
        record = next
    }

    public static func hasStoredOwnership() throws -> Bool {
        let store = SecureStore()
        if try store.retrieve(key: "legacy-staged") != nil { return true }
        guard let data = try store.retrieve(key: "record") else { return false }
        guard let record = try? JSONDecoder().decode(Record.self, from: data) else { return true }
        return record.migrationDone || record.session != nil
    }

    public func gameState() throws -> GameAccountState {
        try GameAccountState(session: snapshot(), generation: record.generation, gone: record.gone)
    }

    public var migrationDone: Bool { get throws { try load(); return record.migrationDone } }

    public func finishEmptyMigration() throws {
        try load()
        guard !record.migrationDone else { return }
        try commit { $0.migrationDone = true }
    }

    public var generation: Int { get throws { try load(); return record.generation } }

    private func snapshot(of session: Session) -> Snapshot {
        let user = session.user
        return Snapshot(userId: user.id.uuidString.lowercased(), token: session.accessToken,
                        anonymous: user.isAnonymous, email: user.emailConfirmedAt == nil ? "" : user.email ?? "",
                        generation: record.generation)
    }

    public func snapshot() throws -> Snapshot? { try load(); return record.session.map(snapshot(of:)) }

    public func token(fresh: Bool = false) async throws -> String? {
        try load()
        guard let session = record.session else { return nil }
        let start = try generation
        if let refresh, refresh.generation == start { return try await refresh.task.value }
        if !fresh, session.expiresAt - clock().timeIntervalSince1970 > 60 { return session.accessToken }
        let task = Task { try await refreshToken(session, start: start) }
        refresh = (start, task)
        return try await task.value
    }

    private func refreshToken(_ session: Session, start: Int) async throws -> String? {
        defer { if refresh?.generation == start { refresh = nil } }
        var updated: Session
        do { updated = try await client().refreshSession(refreshToken: session.refreshToken) }
        catch {
            guard start == record.generation, record.session?.refreshToken == session.refreshToken else { return record.session?.accessToken }
            guard (error as? Failure) == .rejected else { throw Failure.unavailable }
            try markGone(userId: session.user.id.uuidString.lowercased())
            return nil
        }
        guard start == record.generation, record.session?.refreshToken == session.refreshToken else { return record.session?.accessToken }
        guard updated.user.id == session.user.id else { throw Failure.unavailable }
        if let current = record.session, current.user != session.user { updated.user = current.user }
        try commit { $0.session = updated }
        return updated.accessToken
    }

    private static func tokenRejected(_ data: Data) -> Bool {
        guard let body = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return false }
        let code = body["code"] as? String ?? body["error_code"] as? String
        return body["error"] as? String == "invalid_grant" ||
            ["refresh_token_not_found", "refresh_token_already_used", "session_not_found",
             "session_expired", "user_not_found", "user_banned"].contains(code ?? "")
    }

    private func auth<T>(_ operation: () async throws -> T) async throws -> T {
        let start = try generation
        do {
            let result = try await operation()
            guard start == record.generation else { throw Failure.superseded }
            return result
        } catch {
            guard start == record.generation else { throw Failure.superseded }
            if case let AuthError.api(_, code, _, response) = error {
                guard (400..<500).contains(response.statusCode) else { throw Failure.authFailed }
                if response.statusCode == 429 { throw Failure.rateLimited }
                switch code {
                case .overRequestRateLimit, .overEmailSendRateLimit, .overSMSSendRateLimit: throw Failure.rateLimited
                case .otpDisabled, .userNotFound: throw Failure.notFound
                case .captchaFailed: throw Failure.captchaFailed
                case .emailExists: throw Failure.exists
                default: throw Failure.rejected
                }
            }
            if let failure = error as? Failure { throw failure }
            throw error is URLError ? Failure.unavailable : Failure.authFailed
        }
    }

    public func signInAnonymously(captchaToken: String) async throws -> Snapshot {
        let start = try generation
        let session = try await auth { try await client().signInAnonymously(captchaToken: captchaToken) }
        guard start == record.generation else { throw Failure.superseded }
        try commit {
            $0.session = session
            $0.generation += 1
            $0.migrationDone = true
        }
        return snapshot(of: session)
    }

    // create: the Perfil's email-first profile (F6) makes the user at the code, never before it
    public func sendSignInCode(email: String, captchaToken: String, create: Bool = false) async throws {
        try await auth {
            try await client().signInWithOTP(email: email, shouldCreateUser: create, captchaToken: captchaToken)
        }
    }

    public func verifyCode(email: String, code: String, type: CodeType) async throws -> Snapshot {
        let start = try generation
        let session: Session? = try await auth {
            do {
                return try await client().verifyOTP(email: email, token: code,
                                                    type: type == .email ? .email : .emailChange).session
            } catch Verification.sessionless {
                // GoTrue can acknowledge an email change without a session or user payload.
                return nil
            }
        }
        guard start == record.generation else { throw Failure.superseded }
        guard let session else {
            guard type == .emailChange, let current = record.session else { throw Failure.rejected }
            let bearer = try await token()
            guard start == record.generation else { throw Failure.superseded }
            guard let bearer else { throw Failure.unavailable }
            let user = try await auth { try await client().user(jwt: bearer) }
            guard start == record.generation else { throw Failure.superseded }
            guard user.id == current.user.id else { throw Failure.unavailable }
            try commit { $0.session?.user = user }
            return try snapshot()!
        }
        try commit {
            if $0.session?.user.id != session.user.id { $0.generation += 1 }
            $0.session = session
            $0.migrationDone = true
        }
        return snapshot(of: session)
    }

    public func changeEmail(email: String, generation expected: Int? = nil) async throws {
        let start = try generation
        guard expected == nil || expected == start else { throw Failure.superseded }
        _ = try await token()
        guard start == record.generation else { throw Failure.superseded }
        guard let session = record.session else { throw Failure.rejected }
        let user = try await auth { try await client(session: session).update(user: .init(email: email)) }
        guard start == record.generation else { throw Failure.superseded }
        guard user.id == session.user.id else { throw Failure.unavailable }
        try commit { $0.session?.user = user }
    }

    public func signOut() async throws {
        try load()
        let session = record.session
        try commit {
            $0.session = nil
            $0.generation += 1
            $0.migrationDone = true
        }
        if let session { Task { try? await client(session: session).signOut(scope: .local) } }
    }

    public func markGone(userId: String) throws {
        try load()
        let current = record.session?.user.id.uuidString.lowercased() == userId
        guard current || !record.gone.contains(userId) else { return }
        try commit {
            if !$0.gone.contains(userId) { $0.gone.append(userId) }
            if current {
                $0.session = nil
                $0.generation += 1
            }
        }
    }

    @discardableResult
    public func markGone(userId: String, generation: Int) throws -> Bool {
        try load()
        guard record.generation == generation, record.session?.user.id.uuidString.lowercased() == userId else { return false }
        try markGone(userId: userId)
        return true
    }

    public func pendingGone() throws -> [String] { try load(); return record.gone }
    public func ackGone(userId: String) throws {
        try load()
        guard record.gone.contains(userId) else { return }
        try commit { $0.gone.removeAll { $0 == userId } }
    }

    public func importLegacy(accessToken: String, refreshToken: String) async throws -> Snapshot? {
        try await importLegacy(Legacy(accessToken: accessToken, refreshToken: refreshToken))
    }

    public func resumeLegacyImport() async throws -> Snapshot? {
        try await importLegacy(nil)
    }

    private func importLegacy(_ supplied: Legacy?) async throws -> Snapshot? {
        try load()
        if record.migrationDone { return try snapshot() }
        let start = try generation
        if let migration, migration.generation == start { return try await migration.task.value }
        let staged: Legacy?
        do {
            staged = try store.retrieve(key: "legacy-staged").map { try JSONDecoder().decode(Legacy.self, from: $0) }
        } catch {
            guard Self.isCorrupt(error) else { throw Failure.storage }
            try commit {
                $0.migrationDone = true
                $0.generation += 1
            }
            lostRecord = true
            do { try store.remove(key: "legacy-staged") } catch { throw Failure.storage }
            return nil
        }
        guard let pair = staged ?? supplied else { return try snapshot() }
        if staged == nil {
            do { try store.store(key: "legacy-staged", value: JSONEncoder().encode(pair)) }
            catch { throw Failure.storage }
        }
        let task = Task { try await migrate(pair, start: start) }
        migration = (start, task)
        return try await task.value
    }

    private func migrate(_ pair: Legacy, start: Int) async throws -> Snapshot? {
        defer { if migration?.generation == start { migration = nil } }
        let session: Session?
        do { session = try await client().refreshSession(refreshToken: pair.refreshToken) }
        catch {
            guard start == record.generation else { throw Failure.superseded }
            guard (error as? Failure) == .rejected else { throw Failure.unavailable }
            session = nil
        }
        guard start == record.generation else { throw Failure.superseded }
        try commit {
            $0.session = session
            $0.migrationDone = true
            $0.generation += 1
        }
        if session == nil { lostRecord = true }
        do { try store.remove(key: "legacy-staged") } catch { throw Failure.storage }
        return try snapshot()
    }
}

extension SessionOwner {
    // Refresh first, but never let a refresh racing a switch lend the next player's credentials to an old action.
    func accountSnapshot() async throws -> Snapshot {
        let start = try generation
        _ = try await token()
        guard let current = try snapshot(), start == current.generation else { throw Failure.superseded }
        return current
    }

    func stillGuest(_ previous: Snapshot) async throws -> Bool {
        let user = try await client().user(jwt: previous.token)
        return user.id.uuidString.lowercased() == previous.userId && user.isAnonymous
    }

    func accountRequest(_ path: String, body: [String: String] = [:], as player: Snapshot) async throws -> Data {
        var request = URLRequest(url: url.appendingPathComponent(path))
        request.httpMethod = "POST"
        request.setValue(key, forHTTPHeaderField: "apikey")
        request.setValue("Bearer \(player.token)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(body)
        let (data, response) = try await fetch(request)
        guard let status = (response as? HTTPURLResponse)?.statusCode else { throw AccountModel.Failure.offline }
        guard (200..<300).contains(status) else {
            let text = String(decoding: data, as: UTF8.self)
            if text.contains("leaderboard_alias_taken") || text.contains("\"23505\"") { throw AccountModel.Failure.taken }
            if text.contains("leaderboard_invalid_alias") { throw AccountModel.Failure.blocked }
            throw AccountModel.Failure.failed
        }
        return data
    }

    func deletePlayer(_ player: Snapshot) async throws {
        struct Reply: Decodable { let deleted: Bool }
        let data = try await accountRequest("functions/v1/delete-player", as: player)
        guard (try? JSONDecoder().decode(Reply.self, from: data))?.deleted == true else { throw AccountModel.Failure.failed }
    }
}
