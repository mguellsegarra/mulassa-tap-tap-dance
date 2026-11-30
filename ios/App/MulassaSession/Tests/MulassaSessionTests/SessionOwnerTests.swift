import Auth
import Foundation
import JavaScriptCore
import Testing
import MulassaSession

final class FakeStore: AuthLocalStorage, @unchecked Sendable {
    var items: [String: Data] = [:]
    var unreadableRecord = false
    var lockedKey: String?
    var failCommit = false
    var failCleanup = false

    func store(key: String, value: Data) throws {
        if failCommit && key == "record" { throw SessionOwner.Failure.storage }
        items[key] = value
    }
    func retrieve(key: String) throws -> Data? {
        if lockedKey == key { throw CocoaError(.fileReadNoPermission) }
        if unreadableRecord && key == "record" { throw CocoaError(.fileReadCorruptFile) }
        return items[key]
    }
    func remove(key: String) throws {
        if failCleanup { throw SessionOwner.Failure.storage }
        items[key] = nil
    }
}

private final class GoTrue: URLProtocol, @unchecked Sendable {
    static var reply: (URLRequest) async throws -> (Int, Data) = { _ in throw URLError(.badURL) }
    static var headers: [String: String]? // as GoTrue's own, when a test needs them
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func startLoading() {
        Task {
            do {
                let (status, bytes) = try await Self.reply(request)
                let response = HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: Self.headers)!
                client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
                client?.urlProtocol(self, didLoad: bytes)
                client?.urlProtocolDidFinishLoading(self)
            } catch { client?.urlProtocol(self, didFailWithError: error) }
        }
    }
    override func stopLoading() {}
}

private let first = "aaaaaaaa-0000-0000-0000-000000000001"
private let second = "bbbbbbbb-0000-0000-0000-000000000002"

private func session(_ token: String, user: String = first, expires: Int = 4_000_000_000) -> Data {
    Data("""
    {"access_token":"\(token)","refresh_token":"r-\(token)","token_type":"bearer",
     "expires_in":3600,"expires_at":\(expires),"user":{"id":"\(user)","aud":"authenticated",
     "created_at":"2026-01-01T00:00:00Z","updated_at":"2026-01-01T00:00:00Z","email":"pending@example.invalid"}}
    """.utf8)
}

private func owner(_ store: FakeStore = FakeStore(),
                   clock: @escaping @Sendable () -> Date = { Date(timeIntervalSince1970: 2_000_000_000) }) throws -> SessionOwner {
    let config = URLSessionConfiguration.ephemeral
    config.protocolClasses = [GoTrue.self]
    let transport = URLSession(configuration: config)
    return SessionOwner(supabaseUrl: URL(string: "https://test.invalid")!, publishableKey: "test", store: store,
                            clock: clock,
                            fetch: { try await transport.data(for: $0) })
}

private actor Gate {
    private var waiters: [CheckedContinuation<Void, Never>] = []
    private var open = false
    func wait() async {
        if !open { await withCheckedContinuation { waiters.append($0) } }
    }
    func release() { open = true; waiters.forEach { $0.resume() }; waiters = [] }
}

@Suite(.serialized)
struct SessionOwnerTests {
    private func signedIn(_ store: FakeStore = FakeStore(), expires: Int = 4_000_000_000) async throws -> SessionOwner {
        GoTrue.reply = { request in
            #expect(request.url?.lastPathComponent == "signup")
            return (200, session("old", expires: expires))
        }
        let subject = try owner(store)
        let initial = try await subject.signInAnonymously(captchaToken: "test")
        #expect(initial.email == "")
        return subject
    }

    @Test func lockedRecordRecovers() async throws {
        let store = FakeStore()
        let original = try await signedIn(store)
        let before = try await original.snapshot()
        try await original.markGone(userId: second)
        store.lockedKey = "record"
        let restored = try owner(store)
        await #expect(throws: SessionOwner.Failure.unavailable) {
            _ = try await restored.signInAnonymously(captchaToken: "test")
        }
        await #expect(throws: SessionOwner.Failure.unavailable) { _ = try await restored.token() }
        store.lockedKey = nil
        #expect(try await restored.snapshot() == before)
        #expect(try await restored.pendingGone() == [second])
        #expect(try await restored.unrecoverable == false)
    }

    @Test func blankRefreshResponseKeepsAccount() async throws {
        let store = FakeStore()
        let subject = try await signedIn(store)
        GoTrue.reply = { _ in
            var body = try #require(JSONSerialization.jsonObject(with: session("bad")) as? [String: Any])
            body["refresh_token"] = ""
            return (200, try JSONSerialization.data(withJSONObject: body))
        }
        await #expect(throws: SessionOwner.Failure.unavailable) { _ = try await subject.token(fresh: true) }
        #expect(try await owner(store).snapshot()?.token == "old")
    }

    @Test func blankStoredCredentialsAreUnavailable() async throws {
        let store = FakeStore()
        _ = try await signedIn(store)
        let bytes = try #require(store.items["record"])
        for field in ["accessToken", "refreshToken"] {
            var record = try #require(JSONSerialization.jsonObject(with: bytes) as? [String: Any])
            var saved = try #require(record["session"] as? [String: Any])
            #expect(saved[field] != nil)
            saved[field] = "  "
            record["session"] = saved
            let invalid = try JSONSerialization.data(withJSONObject: record)
            store.items["record"] = invalid
            let restored = try owner(store)
            await #expect(throws: SessionOwner.Failure.unavailable) { _ = try await restored.snapshot() }
            #expect(store.items["record"] == invalid)
        }
    }

    @Test func expiredEmailChangeVerification() async throws {
        let store = FakeStore()
        let sending = try await signedIn(store, expires: 2_000_001_000)
        GoTrue.reply = { request in
            #expect(request.httpMethod == "PUT")
            return (200, try confirmedUser())
        }
        try await sending.changeEmail(email: "c@example.invalid")
        let subject = try owner(store, clock: { Date(timeIntervalSince1970: 2_000_002_000) })
        GoTrue.reply = { request in
            switch request.url?.lastPathComponent {
            case "verify": return (200, Data())
            case "token": return (200, session("fresh"))
            default:
                #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer fresh")
                return (200, try confirmedUser())
            }
        }
        let result = try await subject.verifyCode(email: "c@example.invalid", code: "123456", type: .emailChange)
        #expect(result.token == "fresh" && result.generation == 1)
    }

    @Test func mismatchedUserAndUnreadableStage() async throws {
        let subject = try await signedIn()
        GoTrue.reply = { request in
            if request.url?.lastPathComponent == "verify" { return (200, Data()) }
            let bytes = try confirmedUser()
            return (200, Data(String(decoding: bytes, as: UTF8.self).replacingOccurrences(of: first, with: second).utf8))
        }
        await #expect(throws: SessionOwner.Failure.unavailable) { try await subject.changeEmail(email: "a@example.invalid") }
        await #expect(throws: SessionOwner.Failure.unavailable) {
            _ = try await subject.verifyCode(email: "a@example.invalid", code: "123456", type: .emailChange)
        }
        let store = FakeStore()
        store.lockedKey = "legacy-staged"
        await #expect(throws: SessionOwner.Failure.storage) { _ = try await owner(store).resumeLegacyImport() }
        #expect(store.items["record"] == nil)
    }

    @Test func restoreValidAndExpired() async throws {
        for (expires, calls) in [(2_000_000_061, 0), (2_000_000_060, 1), (1_999_999_999, 1)] {
            let store = FakeStore()
            _ = try await signedIn(store, expires: expires)
            var count = 0
            GoTrue.reply = { request in
                #expect(request.url?.lastPathComponent == "token")
                count += 1
                return (200, session("fresh"))
            }
            let restored = try owner(store)
            #expect(try await restored.snapshot()?.token == "old")
            #expect(try await restored.token() == (calls == 0 ? "old" : "fresh"))
            #expect(count == calls)
        }
    }

    @Test func concurrentRefresh() async throws {
        let subject = try await signedIn()
        let started = Gate(), finish = Gate()
        var count = 0
        GoTrue.reply = { _ in
            count += 1
            await started.release()
            await finish.wait()
            return (200, session("fresh"))
        }
        async let one = subject.token(fresh: true)
        await started.wait()
        // The release task inherits the owner actor and runs after token suspends.
        @Sendable func join(_ owner: isolated SessionOwner) async throws -> String? {
            Task { _ = owner; await finish.release() }
            return try await owner.token()
        }
        async let two = join(subject)
        let tokens = try await [one, two]
        #expect(tokens == ["fresh", "fresh"])
        #expect(count == 1)
    }

    @Test func signOutDuringRefreshOffline() async throws {
        let store = FakeStore()
        let subject = try await signedIn(store)
        let started = Gate(), finish = Gate(), logout = Gate()
        GoTrue.reply = { request in
            if request.url?.lastPathComponent == "logout" {
                #expect(request.url?.query == "scope=local")
                #expect(try await owner(store).snapshot() == nil)
                await logout.release()
                throw URLError(.notConnectedToInternet)
            }
            await started.release()
            await finish.wait()
            return (200, session("late"))
        }
        async let token = subject.token(fresh: true)
        await started.wait()
        try await subject.signOut()
        await logout.wait()
        await finish.release()
        let late = try await token
        #expect(late == nil)
        #expect(try await owner(store).snapshot() == nil)
        #expect(try await subject.generation == 2)
    }

    @Test func offlineAndServerFailureKeepSession() async throws {
        let store = FakeStore()
        let subject = try await signedIn(store)
        for offline in [false, true] {
            var calls = 0
            GoTrue.reply = { request in
                #expect(request.url?.lastPathComponent == "token")
                calls += 1
                if offline { throw URLError(.notConnectedToInternet) }
                return (503, Data())
            }
            await #expect(throws: SessionOwner.Failure.unavailable) { _ = try await subject.token(fresh: true) }
            #expect(try await owner(store).snapshot()?.token == "old")
            #expect(calls == 1)
        }
    }

    @Test func rejectedRefreshAndGoneSurviveRestart() async throws {
        let store = FakeStore()
        let subject = try await signedIn(store)
        GoTrue.reply = { _ in (400, Data(#"{"error":"invalid_grant"}"#.utf8)) }
        #expect(try await subject.token(fresh: true) == nil)
        let restarted = try owner(store)
        #expect(try await restarted.generation == 2)
        #expect(try await restarted.pendingGone() == [first])
        try await restarted.ackGone(userId: first)
        #expect(try await owner(store).pendingGone().isEmpty)
    }

    @Test func verifySwitchesUser() async throws {
        let subject = try await signedIn()
        GoTrue.reply = { _ in (200, session("verified", user: second)) }
        let verified = try await subject.verifyCode(email: "user@example.invalid", code: "123456", type: .email)
        #expect(verified.userId == second && verified.generation == 2)
    }

    @Test func migrationResumesAfterRotation() async throws {
        let store = FakeStore()
        store.failCommit = true
        var tokens: [String] = []
        GoTrue.reply = { request in
            let stream = try #require(request.httpBodyStream)
            stream.open()
            defer { stream.close() }
            let bytes = try Data(reading: stream)
            let payload = try #require(JSONSerialization.jsonObject(with: bytes) as? [String: String])
            tokens.append(try #require(payload["refresh_token"]))
            return (200, session("rotated"))
        }
        let subject = try owner(store)
        await #expect(throws: SessionOwner.Failure.storage) {
            _ = try await subject.importLegacy(accessToken: "old", refreshToken: "original")
        }
        #expect(try await subject.snapshot() == nil)
        store.failCommit = false
        let result = try await owner(store).resumeLegacyImport()
        #expect(result?.token == "rotated")
        #expect(tokens == ["original", "original"])
        #expect(store.items["legacy-staged"] == nil)
    }

    @Test func migrationResumesAfterCommit() async throws {
        let store = FakeStore()
        store.failCleanup = true
        var calls = 0
        GoTrue.reply = { _ in calls += 1; return (200, session("rotated")) }
        let subject = try owner(store)
        await #expect(throws: SessionOwner.Failure.storage) {
            _ = try await subject.importLegacy(accessToken: "old", refreshToken: "original")
        }
        let result = try await owner(store).importLegacy(accessToken: "other", refreshToken: "other")
        #expect(result?.token == "rotated" && result?.generation == 1)
        #expect(calls == 1)
    }

    @Test func refreshFailuresKeepStoredAccount() async throws {
        for (status, body) in [(429, #"{"code":"session_expired"}"#), (401, "gateway"), (403, "{}"), (200, ""), (200, "bad")] {
            let store = FakeStore()
            let subject = try await signedIn(store)
            GoTrue.reply = { _ in (status, Data(body.utf8)) }
            await #expect(throws: SessionOwner.Failure.unavailable) { _ = try await subject.token(fresh: true) }
            let restored = try owner(store)
            #expect(try await restored.snapshot()?.token == "old")
            #expect(try await restored.pendingGone().isEmpty)
            #expect(try await restored.generation == 1)
        }
    }

    @Test func refreshCannotSwitchUser() async throws {
        let store = FakeStore()
        let subject = try await signedIn(store)
        GoTrue.reply = { _ in (200, session("wrong", user: second)) }
        await #expect(throws: SessionOwner.Failure.unavailable) { _ = try await subject.token(fresh: true) }
        let snapshot = try await owner(store).snapshot()
        #expect(snapshot?.userId == first && snapshot?.token == "old")
    }

    private func confirmedUser() throws -> Data {
        let json = try #require(JSONSerialization.jsonObject(with: session("any")) as? [String: Any])
        var user = try #require(json["user"] as? [String: Any])
        user["email"] = "changed@example.invalid"
        user["email_confirmed_at"] = "2026-01-01T00:00:00Z"
        return try JSONSerialization.data(withJSONObject: user)
    }

    @Test func refreshPreservesChangedEmail() async throws {
        let store = FakeStore()
        let subject = try await signedIn(store)
        let updating = Gate(), refreshed = Gate(), finish = Gate()
        GoTrue.reply = { request in
            if request.httpMethod == "PUT" {
                await updating.release()
                await refreshed.wait()
                return (200, try confirmedUser())
            }
            await refreshed.release()
            await finish.wait()
            return (200, session("fresh"))
        }
        async let change: Void = subject.changeEmail(email: "changed@example.invalid")
        await updating.wait()
        async let refreshedToken = subject.token(fresh: true)
        try await change
        await finish.release()
        let fresh = try await refreshedToken
        #expect(fresh == "fresh")
        #expect(try await owner(store).snapshot()?.email == "changed@example.invalid")
    }

    @Test func sessionlessVerification() async throws {
        let subject = try await signedIn()
        GoTrue.reply = { request in
            if request.url?.lastPathComponent == "user" { return (200, try confirmedUser()) }
            return (200, Data(#"{"code":200,"msg":"accepted"}"#.utf8))
        }
        await #expect(throws: SessionOwner.Failure.rejected) {
            _ = try await subject.verifyCode(email: "changed@example.invalid", code: "123456", type: .email)
        }
        let verified = try await subject.verifyCode(email: "changed@example.invalid", code: "123456", type: .emailChange)
        #expect(verified.token == "old" && verified.generation == 1 && verified.email == "changed@example.invalid")
    }

    @Test func signInFinishesMigration() async throws {
        for verify in [true, false] {
            for reject in [true, false] {
                let store = FakeStore()
                store.items["legacy-staged"] = Data(#"{"accessToken":"a","refreshToken":"r"}"#.utf8)
                let subject = try owner(store)
                GoTrue.reply = { _ in (200, session("signed")) }
                let signed = verify
                    ? try await subject.verifyCode(email: "user@example.invalid", code: "123456", type: .email)
                    : try await subject.signInAnonymously(captchaToken: "test")
                GoTrue.reply = { _ in
                    Issue.record("Migration contacted GoTrue after sign-in")
                    return reject ? (400, Data(#"{"error":"invalid_grant"}"#.utf8)) : (200, session("legacy"))
                }
                #expect(try await subject.importLegacy(accessToken: "a", refreshToken: "r") == signed)
                #expect(try await owner(store).resumeLegacyImport() == signed)
            }
        }
    }

    @Test func emptyTokenAndNoncurrentGone() async throws {
        GoTrue.reply = { _ in Issue.record("Unexpected network request"); throw URLError(.badURL) }
        let empty = try owner()
        #expect(try await empty.token() == nil)
        let store = FakeStore()
        let subject = try await signedIn(store)
        try await subject.markGone(userId: second)
        store.failCommit = true
        try await subject.markGone(userId: second)
        #expect(try await subject.pendingGone() == [second])
        #expect(try await subject.snapshot()?.generation == 1)
    }

    // GoTrue's answer for an address with no profile, as it sends it to supabase-swift's 2024-01-01 API version
    @Test func unknownAddressIsNotFound() async throws {
        GoTrue.headers = ["X-Supabase-Api-Version": "2024-01-01"]
        defer { GoTrue.headers = nil }
        GoTrue.reply = { _ in (422, Data(#"{"code":"otp_disabled","message":"Signups not allowed for otp"}"#.utf8)) }
        await #expect(throws: SessionOwner.Failure.notFound) {
            try await owner().sendSignInCode(email: "ningu@example.invalid", captchaToken: "captcha")
        }
    }

    @Test func sendSignInCodeDoesNotCreateUser() async throws {
        GoTrue.reply = { request in
            #expect(request.url?.lastPathComponent == "otp")
            let stream = try #require(request.httpBodyStream)
            stream.open()
            defer { stream.close() }
            let body = try #require(JSONSerialization.jsonObject(with: Data(reading: stream)) as? [String: Any])
            #expect(body["create_user"] as? Bool == false)
            #expect(body["email"] as? String == "test@example.invalid")
            #expect((body["gotrue_meta_security"] as? [String: String])?["captcha_token"] == "captcha")
            return (200, Data("{}".utf8))
        }
        try await owner().sendSignInCode(email: "test@example.invalid", captchaToken: "captcha")
    }

    // F6: only the Perfil's email-first create asks GoTrue to make the user, and stores no session before the code
    @Test func sendSignUpCodeCreatesUserWithoutSession() async throws {
        GoTrue.reply = { request in
            let stream = try #require(request.httpBodyStream)
            stream.open()
            defer { stream.close() }
            let body = try #require(JSONSerialization.jsonObject(with: Data(reading: stream)) as? [String: Any])
            #expect(body["create_user"] as? Bool == true)
            #expect((body["gotrue_meta_security"] as? [String: String])?["captcha_token"] == "captcha")
            return (200, Data("{}".utf8))
        }
        let subject = try owner()
        try await subject.sendSignInCode(email: "test@example.invalid", captchaToken: "captcha", create: true)
        #expect(try await subject.snapshot() == nil)
    }

    @Test func lateRejectionAfterSignOut() async throws {
        let subject = try await signedIn()
        let started = Gate(), finish = Gate(), logout = Gate(), offline = Gate()
        var calls = 0
        GoTrue.reply = { request in
            if request.url?.lastPathComponent == "logout" {
                calls += 1
                await logout.release()
                await offline.wait()
                throw URLError(.notConnectedToInternet)
            }
            await started.release()
            await finish.wait()
            return (400, Data(#"{"error":"invalid_grant"}"#.utf8))
        }
        async let token = subject.token(fresh: true)
        await started.wait()
        async let signout: Void = subject.signOut()
        await logout.wait()
        #expect(try await subject.snapshot() == nil)
        #expect(try await subject.generation == 2)
        #expect(try await subject.pendingGone().isEmpty)
        let watchdog = Task {
            try await Task.sleep(nanoseconds: 2_000_000_000)
            Issue.record("signOut waited for the logout response")
            await offline.release()
        }
        try await signout
        watchdog.cancel()
        await offline.release()
        #expect(calls == 1)
        await finish.release()
        let late = try await token
        #expect(late == nil)
        #expect(try await subject.pendingGone().isEmpty)
    }

    @Test func corruptRecordAndUnreadableKeyStartEmpty() async throws {
        for unreadable in [false, true] {
            let store = FakeStore()
            store.items["record"] = Data("invalid".utf8)
            store.unreadableRecord = unreadable
            let restored = try owner(store)
            #expect(try await restored.snapshot() == nil)
            #expect(try await restored.unrecoverable)
        }
    }

    @Test func corruptStageFinishesMigration() async throws {
        let store = FakeStore()
        store.items["legacy-staged"] = Data("invalid".utf8)
        let restored = try owner(store)
        #expect(try await restored.resumeLegacyImport() == nil)
        #expect(try await restored.unrecoverable)
        #expect(store.items["legacy-staged"] == nil)
        let restarted = try owner(store)
        #expect(try await restarted.generation == 1)
        GoTrue.reply = { _ in Issue.record("Retried completed migration"); return (503, Data()) }
        #expect(try await restarted.importLegacy(accessToken: "a", refreshToken: "r") == nil)
    }

    @Test func supersededMigrationCannotReplaceSignIn() async throws {
        let store = FakeStore()
        let subject = try owner(store)
        let started = Gate(), finish = Gate()
        GoTrue.reply = { request in
            if request.url?.lastPathComponent == "signup" { return (200, session("signed")) }
            await started.release()
            await finish.wait()
            return (200, session("legacy", user: second))
        }
        let migration = Task { try await subject.importLegacy(accessToken: "a", refreshToken: "r") }
        await started.wait()
        let signed = try await subject.signInAnonymously(captchaToken: "test")
        await finish.release()
        await #expect(throws: SessionOwner.Failure.superseded) { _ = try await migration.value }
        #expect(try await owner(store).resumeLegacyImport() == signed)
    }

    @Test func empty401RetainsStagedCredential() async throws {
        let store = FakeStore()
        let subject = try owner(store)
        GoTrue.reply = { _ in (401, Data()) }
        await #expect(throws: SessionOwner.Failure.unavailable) {
            _ = try await subject.importLegacy(accessToken: "a", refreshToken: "r")
        }
        #expect(try await subject.generation == 0 && store.items["legacy-staged"] != nil)
        GoTrue.reply = { _ in (200, session("resumed")) }
        #expect(try await owner(store).resumeLegacyImport()?.token == "resumed")
    }

    @Test func migrationRejected() async throws {
        GoTrue.reply = { _ in (401, Data(#"{"code":"refresh_token_not_found"}"#.utf8)) }
        let subject = try owner()
        #expect(try await subject.importLegacy(accessToken: "old", refreshToken: "lost") == nil)
        #expect(try await subject.generation == 1)
        #expect(try await subject.unrecoverable)
    }
}

private extension Data {
    init(reading stream: InputStream) throws {
        var data = Data(), buffer = [UInt8](repeating: 0, count: 1024)
        while true {
            let size = stream.read(&buffer, maxLength: buffer.count)
            guard size >= 0 else { throw URLError(.cannotDecodeContentData) }
            if size == 0 { break }
            data.append(buffer, count: size)
        }
        self = data
    }
}

extension SessionOwnerTests {
    @Test func nativeBundleRequiresAdapterAndValidConfig() throws {
        func capable(_ adapter: Int?, url: String = "https://test.invalid", key: String = "key", captcha: String = "site") throws -> Bool {
            let data = try JSONEncoder().encode(["supabaseUrl": url, "publishableKey": key, "turnstileSiteKey": captcha])
            return SessionConfig.read(data, adapter: adapter) != nil
        }
        #expect(try capable(1))
        #expect(try capable(2, url: "http://127.0.0.1:54321"))
        #expect(try !capable(nil))
        #expect(try !capable(0))
        #expect(try !capable(1, key: " "))
        #expect(try !capable(1, captcha: ""))
        #expect(try !capable(1, url: "http://test.invalid"))
        #expect(try !capable(1, url: "https:///missing-host"))
    }

    @Test(arguments: [false, true]) func compatibleBundlesUseNativeAuthByDefault(owns: Bool) {
        #expect(SessionGate.decide(capable: true, embeddedCapable: true, frameRestricted: true, ownsSession: owns) == .migrate)
    }

    @Test(arguments: [false, true]) func incompatibleDownloadResetsBeforeMigrationOrPlay(owns: Bool) {
        #expect(SessionGate.decide(capable: false, embeddedCapable: true, frameRestricted: true, ownsSession: owns) == .resetBundle)
    }

    @Test(arguments: [false, true]) func incompatibleEmbeddedBundleCannotHostNativeAuth(owns: Bool) {
        #expect(SessionGate.decide(capable: true, embeddedCapable: false, frameRestricted: true, ownsSession: owns)
                == (owns ? .unavailable : .web))
    }

    @Test func publicSessionFields() async throws {
        let subject = try await signedIn()
        let state = try await subject.gameState()
        let fields = try #require(state.session).gameFields
        #expect(Set(fields.keys) == Set(["userId", "anonymous", "email", "generation"]))
        #expect(fields["generation"] as? Int == state.generation)
        #expect(fields["userId"] as? String == first)
        #expect(JSONSerialization.isValidJSONObject(fields))
    }

    @Test func missingPlayerIsBoundToIdentityAndPersistsUntilAcknowledged() async throws {
        let store = FakeStore()
        let subject = try await signedIn(store)
        let initial = try await subject.gameState()
        try await subject.markGone(userId: second, generation: initial.generation)
        try await subject.markGone(userId: first, generation: initial.generation - 1)
        let unchanged = try await subject.gameState()
        #expect(unchanged.session == initial.session && unchanged.gone.isEmpty)
        try await subject.markGone(userId: first, generation: initial.generation)
        let restored = try owner(store)
        let after = try await restored.gameState()
        #expect(after.session == nil && after.generation == initial.generation + 1)
        #expect(after.fields["gone"] as? [String] == [first])
        try await restored.ackGone(userId: second)
        #expect(try await restored.gameState().fields["gone"] as? [String] == [first])
        try await restored.ackGone(userId: first)
        #expect(try await owner(store).gameState().gone.isEmpty)
    }

    @Test func emptyMigrationSurvivesRestart() async throws {
        let store = FakeStore()
        try await owner(store).finishEmptyMigration()
        let restored = try owner(store)
        #expect(try await restored.migrationDone)
        #expect(try await restored.snapshot() == nil)
    }
}

@Test func signOutPreservesStatsAndDeletionNamesTheLostOwner() {
    let logout = AccountEvent.fields(deleted: nil, current: nil, previous: first, generation: 2)
    #expect(logout["type"] as? String == "changed")
    #expect(logout["userId"] is NSNull)
    #expect(logout["prevUserId"] as? String == first)
    let gone = AccountEvent.fields(deleted: first, current: second, previous: first, generation: 3)
    #expect(gone["type"] as? String == "gone")
    #expect(gone["userId"] as? String == first)
}

@Test func checksEveryCapgoReloadTargetIncludingTheServedDirectory() {
    let suite = UUID().uuidString
    let defaults = UserDefaults(suiteName: suite)!
    defer { defaults.removePersistentDomain(forName: suite) }
    let root = URL(fileURLWithPath: "/bundles")
    let embedded = root.appendingPathComponent("builtin")
    let current = root.appendingPathComponent("active")
    func needsReset(serving: URL) -> Bool {
        SessionBundles.needsReset(defaults: defaults, serving: serving, builtin: embedded,
                                  downloaded: { root.appendingPathComponent($0) },
                                  compatible: { ["active", "builtin"].contains($0.lastPathComponent) })
    }
    #expect(!needsReset(serving: current))
    for key in ["pastVersion", "nextVersion", "previewFallbackVersion", "serverBasePath"] {
        defaults.set(key == "serverBasePath" ? "/bundles/old" : "old", forKey: key)
        #expect(needsReset(serving: current))
        defaults.removeObject(forKey: key)
    }
    #expect(needsReset(serving: root.appendingPathComponent("old")))
}

@Test func restingBootstrapPreservesLauncherPreferences() {
    let suite = UUID().uuidString
    let defaults = UserDefaults(suiteName: suite)!
    defer { defaults.removePersistentDomain(forName: suite) }
    #expect(GameShell.data(language: "ca", defaults: defaults, account: [:])["music"] as? Bool == true)
    defaults.set(false, forKey: "launcher-music")
    let shell = GameShell.data(language: "es", defaults: defaults, account: [:])
    #expect(shell["language"] as? String == "es")
    #expect(shell["music"] as? Bool == false)
}

@Test func migrationRequiresAFrameRestrictedBridge() {
    #expect(SessionGate.decide(capable: true, embeddedCapable: true, frameRestricted: false, ownsSession: false) == .web)
    #expect(SessionGate.decide(capable: true, embeddedCapable: true, frameRestricted: false, ownsSession: true) == .unavailable)
}

@Test func nativeSessionDisablesBothCapacitorResultLoggers() throws {
    let js = try #require(JSContext())
    for active in [false, true] {
        let shell = GameShell.data(language: "ca", defaults: .standard, account: active ? ["sessionVersion": 1] : [:])
        js.evaluateScript("var window = this; window.Capacitor = { isLoggingEnabled: true }")
        var nativeLogging = true
        let script = GameShell.loggingScript(shell: shell, configured: true, nativeLogging: &nativeLogging)
        js.evaluateScript(script)
        #expect(js.exception == nil)
        #expect(nativeLogging == !active)
        #expect(js.evaluateScript("window.Capacitor.isLoggingEnabled").toBool() == !active)
    }
}
