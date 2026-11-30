import Foundation
import Testing
import MulassaSession

let guestID = "aaaaaaaa-0000-0000-0000-000000000001"
let otherID = "bbbbbbbb-0000-0000-0000-000000000002"
private let mail = "player@example.invalid"

private func userJSON(_ id: String, guest: Bool) -> String {
    """
    {"id":"\(id)","aud":"authenticated","created_at":"2026-01-01T00:00:00Z","updated_at":"2026-01-01T00:00:00Z",
     "is_anonymous":\(guest),"email":"\(mail)","email_confirmed_at":\(guest ? "null" : "\"2026-01-02T00:00:00Z\"")}
    """
}

func sessionJSON(_ id: String = guestID, guest: Bool = true) -> String {
    """
    {"access_token":"token-\(id)","refresh_token":"refresh-\(id)","token_type":"bearer","expires_in":3600,
     "expires_at":4000000000,"user":\(userJSON(id, guest: guest))}
    """
}

struct Reply {
    let path: String
    let body: String
    let status: Int
    let method: String
    let player: String?
    let check: (URLRequest) async throws -> Void

    init(_ path: String, _ body: String = "{}", status: Int = 200, method: String = "POST",
         player: String? = nil, check: @escaping (URLRequest) async throws -> Void = { _ in }) {
        self.path = path
        self.body = body
        self.status = status
        self.method = method
        self.player = player
        self.check = check
    }

    static var signup: Self { Reply("/auth/v1/signup", sessionJSON()) }
    static func profile(_ id: String, verified: Bool = false) -> Self {
        Reply("/rest/v1/rpc/my_profile_v2", "[{\"alias\":\"Graller\",\"verified\":\(verified)}]", player: id)
    }
    static func code(_ type: String, id: String, accepted: Bool = true) -> Self {
        Reply("/auth/v1/verify", accepted ? sessionJSON(id, guest: false) : #"{"msg":"Invalid code","code":"otp_expired"}"#,
              status: accepted ? 200 : 403) { request in
            let body = try payload(request)
            #expect(body["email"] as? String == mail)
            #expect(body["token"] as? String == "123456")
            #expect(body["type"] as? String == type)
        }
    }
    static let exists = Reply("/auth/v1/user", #"{"msg":"Already registered","code":"email_exists"}"#,
                              status: 422, method: "PUT", player: guestID)
    static var signUpCode: Self {
        Reply("/auth/v1/otp") {
            let body = try payload($0)
            #expect(body["email"] as? String == mail)
            #expect(body["create_user"] as? Bool == true)
            #expect((body["gotrue_meta_security"] as? [String: String])?["captcha_token"] == "captcha")
        }
    }
    static func unnamed(_ id: String) -> Self {
        Reply("/rest/v1/rpc/my_profile_v2", "[]", player: id)
    }
    static let otp = Reply("/auth/v1/otp") { request in
        let body = try payload(request)
        #expect(body["email"] as? String == mail)
        #expect(body["create_user"] as? Bool == false)
    }
    static func delete(_ id: String, confirmed: Bool = true) -> Self {
        Reply("/functions/v1/delete-player", "{\"deleted\":\(confirmed)}", player: id)
    }
}

private func payload(_ request: URLRequest) throws -> [String: Any] {
    try #require(JSONSerialization.jsonObject(with: request.httpBody ?? Data()) as? [String: Any])
}

// All requests, including the SDK's GoTrue requests, end here. Check the order as well as the bearer.
actor Transport {
    var queue: [Reply]
    let ordered: Bool
    init(_ replies: [Reply], ordered: Bool) {
        queue = replies
        self.ordered = ordered
    }

    func fetch(_ request: URLRequest) async throws -> (Data, URLResponse) {
        let url = try #require(request.url)
        guard let index = ordered ? queue.indices.first : queue.firstIndex(where: { $0.path == url.path }) else {
            Issue.record("Unexpected request to \(url.path)")
            throw URLError(.badURL)
        }
        let next = queue.remove(at: index)
        #expect(url.path == next.path)
        #expect(request.httpMethod == next.method)
        if let player = next.player {
            #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer token-\(player)")
        }
        try await next.check(request)
        if next.status == 0 { throw URLError(.notConnectedToInternet) }
        let response = HTTPURLResponse(url: url, statusCode: next.status, httpVersion: nil, headerFields: ["X-Supabase-Api-Version": "2024-01-01"])!
        return (Data(next.body.utf8), response)
    }

    func assertFinished() { #expect(queue.map(\.path).isEmpty) }
}

@MainActor final class Host: AccountHost {
    let transport: Transport
    var owner: SessionOwner?
    lazy var model = AccountModel(session: self)
    private(set) var ensures = 0
    init(_ replies: [Reply], compatible: Bool = true, ordered: Bool = true) {
        let transport = Transport(replies, ordered: ordered)
        self.transport = transport
        owner = compatible ? SessionOwner(supabaseUrl: URL(string: "https://test.invalid")!, publishableKey: "test",
                                      store: FakeStore(), fetch: { try await transport.fetch($0) }) : nil
    }
    func ensureAccountSession() async throws -> SessionOwner.Snapshot {
        ensures += 1
        let owner = try #require(owner)
        if let current = try await owner.snapshot() { return current }
        return try await owner.signInAnonymously(captchaToken: "captcha")
    }
    func accountCaptcha() async throws -> String { "captcha" }
}

@Suite(.timeLimit(.minutes(1))) @MainActor struct AccountSheetTests {
    @Test func aliasParity() {
        for (raw, alias) in [(" A\u{300}nec ", "Ànec"), ("Coŀla", "Col·la"), ("Ma\u{200B}rc", "Marc"),
                             ("Marc–_Valls", "Marc-Valls"), ("Col.la", "Col·la"), ("Nazira", "Nazira")] {
            #expect(AliasRules.validate(raw).alias == alias)
        }
        for (raw, reason) in [("Pau! Pau", "chars"), ("a·b", "chars"), ("a b", "spaces"), ("12", "length"),
                              ("123", "letters"), ("Aaàá", "repeat"), ("Adm1n", "reserved"), ("p-u-t-a", "blocked")] {
            #expect(AliasRules.validate(raw).reason == reason)
        }
    }

    @Test func createAndMapErrors() async throws {
        let errors: [(Int, String, AccountModel.Failure?)] = [
            (200, "{}", nil), (409, #"{"code":"23505"}"#, .taken), (400, "leaderboard_alias_taken", .taken),
            (400, "leaderboard_invalid_alias", .blocked), (0, "", .offline)
        ]
        for (status, body, failure) in errors {
            let alias = Reply("/rest/v1/rpc/update_alias", body, status: status, player: guestID) {
                let body = try payload($0)
                #expect(body["p_alias"] as? String == "Graller")
            }
            let host = Host([.signup, alias] + (failure == nil ? [.profile(guestID)] : []))
            if let failure {
                await #expect(throws: failure) { try await host.model.create(alias: "Graller") }
            } else {
                try await host.model.create(alias: "Graller")
                #expect(host.model.profile?.alias == "Graller")
            }
            #expect(host.ensures == 1)
            await host.transport.assertFinished()
        }
    }

    @Test func abandonSignUpBeforeCode() async throws {
        let host = Host([.signUpCode])
        _ = try await host.model.sendSignUp(email: mail)
        #expect(try await host.owner?.snapshot() == nil)
        #expect(host.ensures == 0)
        await host.transport.assertFinished()
    }

    @Test func signUpNicknameRetriesAsVerifiedPlayer() async throws {
        let update = "/rest/v1/rpc/update_alias"
        let host = Host([.signUpCode, .code("email", id: otherID), .unnamed(otherID),
                         Reply(update, "leaderboard_alias_taken", status: 409, player: otherID),
                         Reply(update, "leaderboard_invalid_alias", status: 400, player: otherID),
                         Reply(update, player: otherID) {
                             let body = try payload($0)
                             #expect(body["p_alias"] as? String == "Graller")
                         },
                         .profile(otherID, verified: true)])
        let step = try await host.model.sendSignUp(email: mail)
        #expect(!host.model.needsSignUpNickname)
        try await host.model.verify(email: mail, code: "123456", step: step)
        let player = try #require(host.model.session)
        #expect(!player.anonymous && player.userId == otherID)
        for failure in [AccountModel.Failure.taken, .blocked] {
            await #expect(throws: failure) { try await host.model.create(alias: "Graller", confirmed: player) }
            #expect(host.model.needsSignUpNickname)
            #expect(try await host.owner?.snapshot() == player)
        }
        try await host.model.create(alias: "Graller", confirmed: player)
        #expect(host.model.profile?.alias == "Graller" && !host.model.needsSignUpNickname)
        #expect(host.ensures == 0)
        await host.transport.assertFinished()
    }

    @Test func existingAddressSkipsNickname() async throws {
        let host = Host([.signUpCode, .code("email", id: otherID), .profile(otherID, verified: true)])
        let step = try await host.model.sendSignUp(email: mail)
        try await host.model.verify(email: mail, code: "123456", step: step)
        #expect(!host.model.needsSignUpNickname)
        #expect(host.model.profile?.alias == "Graller")
        await host.transport.assertFinished()
    }

    enum GuestAtSwitch: CaseIterable { case unnamed, nowNamed, nowConfirmed, refusedDelete, replaced }
    @Test(arguments: GuestAtSwitch.allCases) func signUpRetiresOnlyOriginalUnnamedGuest(_ state: GuestAtSwitch) async throws {
        var replies: [Reply] = [.signup, .unnamed(guestID), .signUpCode]
        if state == .replaced { replies.append(.signup) } // same ID, newer generation
        replies.append(.code("email", id: otherID))
        if state != .replaced {
            replies.append(state == .nowNamed ? .profile(guestID) : .unnamed(guestID))
            if state != .nowNamed {
                replies.append(Reply("/auth/v1/user", userJSON(guestID, guest: state != .nowConfirmed), method: "GET", player: guestID))
                if state != .nowConfirmed { replies.append(.delete(guestID, confirmed: state != .refusedDelete)) }
            }
        }
        let host = Host(replies + [.profile(otherID, verified: true)])
        _ = try await host.ensureAccountSession()
        await host.model.reload()
        let step = try await host.model.sendSignUp(email: mail)
        if state == .replaced { _ = try await host.owner?.signInAnonymously(captchaToken: "new") }
        try await host.model.verify(email: mail, code: "123456", step: step)
        #expect(host.model.session?.userId == otherID)
        #expect(try await host.owner?.pendingGone() == (state == .unnamed ? [guestID] : []))
        await host.transport.assertFinished()
    }

    @Test func profileNextActionByAccountState() async throws {
        let host = Host([.signup, .profile(guestID), .code("email_change", id: guestID), .profile(guestID, verified: true)])
        await host.model.reload()
        #expect(host.model.nextProfileAction == .signUp)
        _ = try await host.ensureAccountSession()
        await host.model.reload()
        #expect(host.model.nextProfileAction == .confirm)
        try await host.model.verify(email: mail, code: "123456", step: .confirm)
        #expect(host.model.nextProfileAction == nil)
        await host.transport.assertFinished()
    }

    @Test func confirmEmail() async throws {
        let change = Reply("/auth/v1/user", userJSON(guestID, guest: true), method: "PUT", player: guestID) {
            let body = try payload($0)
            #expect(body["email"] as? String == mail)
        }
        let host = Host([.signup, change, .code("email_change", id: guestID), .profile(guestID, verified: true)])
        _ = try await host.ensureAccountSession()
        guard case .sent = try await host.model.sendConfirm(email: mail) else { Issue.record("Expected a code"); return }
        await #expect(throws: AccountModel.Failure.code) { try await host.model.verify(email: mail, code: "12345", step: .confirm) }
        try await host.model.verify(email: mail, code: "123456", step: .confirm)
        #expect(host.model.session?.email == mail)
        #expect(host.model.profile?.verified == true)
        await host.transport.assertFinished()
    }

    enum SwitchCase: CaseIterable { case keepGuest, abandonCode, rejected, switched, sameUser, confirmedElsewhere, replaced, wrongServerUser }

    @Test(arguments: SwitchCase.allCases) func switchGuest(_ outcome: SwitchCase) async throws {
        var replies: [Reply] = [.signup, .exists]
        if outcome != .keepGuest { replies.append(.otp) }
        if outcome != .keepGuest && outcome != .abandonCode {
            if outcome == .replaced { replies.append(Reply("/auth/v1/signup", sessionJSON(otherID))) }
            let id = outcome == .sameUser || outcome == .replaced ? guestID : otherID
            replies.append(.code("email", id: id, accepted: outcome != .rejected))
            if [.switched, .confirmedElsewhere, .wrongServerUser].contains(outcome) {
                let user = outcome == .wrongServerUser ? otherID : guestID
                replies.append(Reply("/auth/v1/user", userJSON(user, guest: outcome != .confirmedElsewhere), method: "GET", player: guestID))
            }
            if outcome == .switched { replies.append(.delete(guestID)) }
            if outcome != .rejected { replies.append(.profile(id, verified: true)) }
        }
        let host = Host(replies)
        let initial = try await host.ensureAccountSession()
        guard case .exists(let previous) = try await host.model.sendConfirm(email: mail) else {
            Issue.record("Expected the choice to keep or leave the guest"); return
        }
        if outcome != .keepGuest { try await host.model.sendSignIn(email: mail) }
        if outcome != .keepGuest && outcome != .abandonCode {
            if outcome == .replaced { _ = try await host.owner?.signInAnonymously(captchaToken: "captcha") }
            if outcome == .rejected {
                await #expect(throws: AccountModel.Failure.code) {
                    try await host.model.verify(email: mail, code: "123456", step: .switchGuest(previous))
                }
            } else {
                try await host.model.verify(email: mail, code: "123456", step: .switchGuest(previous))
                #expect(host.model.session?.anonymous == false)
            }
        }
        if [.keepGuest, .abandonCode, .rejected].contains(outcome) { #expect(try await host.owner?.snapshot() == initial) }
        await host.transport.assertFinished()
    }

    @Test func signInAndSignOut() async throws {
        let (loggedOut, signal) = AsyncStream<Void>.makeStream()
        let logout = Reply("/auth/v1/logout", player: otherID) { _ in signal.finish() }
        let host = Host([.otp, .code("email", id: otherID), .profile(otherID), logout])
        try await host.model.sendSignIn(email: mail)
        try await host.model.verify(email: mail, code: "123456", step: .signIn)
        #expect(host.model.session?.userId == otherID)
        try await host.model.signOut()
        #expect(host.model.session == nil && host.model.profile == nil)
        #expect(try await host.owner?.pendingGone() == [])
        for await _ in loggedOut {}
        await host.transport.assertFinished()
    }

    @Test func deleteRequiresAcknowledgement() async throws {
        for confirmed in [false, true] {
            let host = Host([.signup, .delete(guestID, confirmed: confirmed)])
            let initial = try await host.ensureAccountSession()
            if confirmed {
                try await host.model.delete()
                #expect(try await host.owner?.snapshot() == nil)
                #expect(try await host.owner?.generation == initial.generation + 1)
                #expect(try await host.owner?.pendingGone() == [guestID])
            } else {
                await #expect(throws: AccountModel.Failure.failed) { try await host.model.delete() }
                #expect(try await host.owner?.snapshot() == initial)
                #expect(try await host.owner?.pendingGone() == [])
            }
            await host.transport.assertFinished()
        }
    }

    @Test func lateDeleteKeepsNewGeneration() async throws {
        let (started, notify) = AsyncStream<Void>.makeStream()
        let (finish, release) = AsyncStream<Void>.makeStream()
        let deletion = Reply("/functions/v1/delete-player", #"{"deleted":true}"#, player: guestID) { _ in
            notify.finish()
            for await _ in finish {}
        }
        let host = Host([.signup, deletion, .signup, .profile(guestID)])
        _ = try await host.ensureAccountSession()
        async let deleting: Void = host.model.delete()
        for await _ in started {}
        let next = try await host.owner?.signInAnonymously(captchaToken: "next")
        release.finish()
        try await deleting
        #expect(host.model.session == next)
        #expect(try await host.owner?.pendingGone() == [])
        await host.transport.assertFinished()
    }

    @Test func openAccountResult() async throws {
        let host = Host([.signup, Reply("/rest/v1/rpc/update_alias", player: guestID), .profile(guestID), .profile(guestID),
                         .profile(guestID), .otp, .code("email", id: guestID), .profile(guestID)])
        let changed = await host.model.openAccount("create") {
            #expect(host.model.path == [.create])
            do { try await host.model.create(alias: "Graller") } catch { Issue.record(error) }
        }
        #expect(changed == ["completed": true])
        let cancelled = await host.model.openAccount("link") { #expect(host.model.path == [.confirm]) }
        #expect(cancelled == ["completed": false])
        // A completed recovery can return the same user and alias the sheet already displayed.
        let recovered = await host.model.openAccount("recover") {
            #expect(host.model.path == [.signIn])
            do {
                try await host.model.sendSignIn(email: mail)
                try await host.model.verify(email: mail, code: "123456", step: .signIn)
            } catch { Issue.record(error) }
        }
        #expect(recovered == ["completed": true])
        await host.transport.assertFinished()
    }

    @Test func freshProfilePreparesNativeOwner() async {
        let host = Host([], compatible: false)
        let prepared = Host([])
        host.model.prepare = { host.owner = prepared.owner }
        await host.model.reload()
        #expect(host.model.active && host.model.loaded)
    }

    @Test func incompatibleBundleKeepsWebAccount() async {
        let host = Host([], compatible: false)
        let result = await host.model.openAccount("recover") { Issue.record("Opened an inactive native sheet") }
        #expect(result == ["completed": false])
        #expect(!host.model.active && host.model.path.isEmpty)
        await host.transport.assertFinished()
        #expect(GameShell.data(language: "ca", defaults: .standard, account: [:])["covers"] as? [String] == ["language", "music"])
    }
}
