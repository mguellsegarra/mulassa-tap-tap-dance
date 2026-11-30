import Foundation
import Testing
@testable import MulassaSession

@Suite(.timeLimit(.minutes(1))) @MainActor struct PlayerStatsTests {
    private let publicId = "cccccccc-0000-0000-0000-000000000003"

    private func profile(_ player: String) -> Reply {
        Reply("/rest/v1/rpc/my_profile_v2", #"[{"alias":"Graller","public_id":"\#(publicId)"}]"#, player: player)
    }

    private func popPlayer(runs: Int) -> Reply {
        let expectedId = publicId
        return Reply("/rest/v1/rpc/get_pop_player", #"[{"runs":\#(runs),"best":999,"position":99}]"#, player: guestID) {
            let data = try #require($0.httpBody)
            #expect(try JSONDecoder().decode([String: String].self, from: data) == ["p_public_id": expectedId])
        }
    }

    @Test func totalsAndRecordsFromOwnRPCs() async throws {
        let tap = #"""
        [{"days_played":11,"current_streak":2,"longest_streak":7,"buckets":{
          "practice":{"runs":50,"seconds":800,"best":{"score":9000}},
          "mulassa/1/3":{"runs":2,"seconds":25,"best":{"score":31}},
          "drac/1/1":{"runs":4,"seconds":16,"best":{"score":72}}
        }}]
        """#
        let host = Host([.signup, profile(guestID), Reply("/rest/v1/rpc/my_stats", tap, player: guestID),
                         Reply("/rest/v1/rpc/my_pop", #"[{"score":42,"position":3}]"#, player: guestID),
                         popPlayer(runs: 5)], ordered: false)
        _ = try await host.ensureAccountSession()
        await host.model.reload()
        await host.model.loadStats()
        guard case .done(let stats) = host.model.statsLoad else { Issue.record("Expected loaded stats"); return }
        #expect(stats.runs == 11 && stats.games == 2)
        #expect(stats.seconds == 41 && stats.daysPlayed == 11)
        #expect(stats.currentStreak == 2 && stats.longestStreak == 7)
        #expect(stats.dance?.score == 72 && stats.dance?.level == 1)
        #expect(stats.pop?.score == 42 && stats.pop?.position == 3)
        await host.transport.assertFinished()
    }

    @Test func gamesWithRunsOrScore() {
        let tap = ["buckets": ["drac/1/2": ["runs": 1, "best": ["score": 0]]]]
        let dance = PlayerStats(stats: tap, pop: [], popPlayer: [])
        #expect(dance.games == 1 && dance.dance?.score == 0)
        let runs = PlayerStats(stats: [], pop: [["score": NSNull()]], popPlayer: [["runs": 3]])
        #expect(runs.games == 1 && runs.runs == 3 && !runs.empty && runs.pop == nil)
        let score = PlayerStats(stats: [], pop: [["score": 23, "position": 5]], popPlayer: [])
        #expect(score.games == 1 && !score.empty && score.runs == 0)
    }

    @Test func loadingOfflineAndEmptyOnRetry() async throws {
        let (started, signal) = AsyncStream<Void>.makeStream()
        let (finish, release) = AsyncStream<Void>.makeStream()
        let offline = Reply("/rest/v1/rpc/my_stats", status: 0) { _ in
            signal.finish()
            for await _ in finish {}
        }
        let pop = Reply("/rest/v1/rpc/my_pop", "[]")
        let practice = Reply("/rest/v1/rpc/my_stats", #"[{"buckets":{"practice":{"runs":7,"seconds":61}}}]"#)
        let host = Host([.signup, .profile(guestID), offline, pop, practice, pop], ordered: false)
        _ = try await host.ensureAccountSession()
        await host.model.reload()
        async let load: Void = host.model.loadStats()
        for await _ in started {}
        #expect(host.model.statsLoad == .loading)
        release.finish()
        await load
        #expect(host.model.statsLoad == .failed(.offline))
        await host.model.loadStats()
        guard case .done(let stats) = host.model.statsLoad else { Issue.record("Expected empty stats after retry"); return }
        #expect(stats.empty && stats.runs == 0 && stats.seconds == 0)
        await host.transport.assertFinished()
    }

    @Test func switchOffSkipsStats() async throws {
        let host = Host([.signup, profile(guestID)])
        _ = try await host.ensureAccountSession()
        await host.model.reload()
        host.nativeAccountEnabled = false
        await host.model.loadStats()
        await host.model.reload()
        #expect(!host.model.active && host.model.profile == nil)
        await host.transport.assertFinished()
    }

    @Test func differentUserAtSameGeneration() async throws {
        let old = Host([.signup, profile(guestID)])
        let new = Host([Reply("/auth/v1/signup", sessionJSON(otherID)), .profile(otherID)])
        let first = try await old.ensureAccountSession()
        let second = try await new.ensureAccountSession()
        #expect(first.generation == second.generation && first.userId != second.userId)
        await old.model.reload()
        old.owner = new.owner
        await old.model.loadStats()
        #expect(old.model.session?.userId == otherID && old.model.profile?.publicId == nil)
        #expect(old.model.statsLoad == .loading)
        await old.transport.assertFinished()
        await new.transport.assertFinished()
    }

    @Test func lateProfileCannotReplaceNewAccount() async throws {
        let (started, signal) = AsyncStream<Void>.makeStream()
        let (finish, release) = AsyncStream<Void>.makeStream()
        let old = profile(guestID)
        let late = Reply(old.path, old.body, player: guestID) { _ in
            signal.finish()
            for await _ in finish {}
        }
        let host = Host([.signup, late, Reply("/auth/v1/signup", sessionJSON(otherID)),
                         Reply(old.path, #"[{"alias":"Pastoret","public_id":"new-public-id"}]"#, player: otherID)])
        _ = try await host.ensureAccountSession()
        async let first: Void = host.model.reload()
        for await _ in started {}
        _ = try await host.owner?.signInAnonymously(captchaToken: "next")
        await host.model.reload()
        release.finish()
        await first
        #expect(host.model.session?.userId == otherID && host.model.profile?.publicId == "new-public-id")
        await host.transport.assertFinished()
    }

    @Test(arguments: [true, false]) func switchDropsOldStats(sameUser: Bool) async throws {
        let next = sameUser ? guestID : otherID
        let (started, signal) = AsyncStream<Void>.makeStream()
        let (finish, release) = AsyncStream<Void>.makeStream()
        let old = Reply("/rest/v1/rpc/my_stats", #"[{"buckets":{"drac/1/3":{"runs":15}}}]"#, player: guestID)
        let delayed = Reply(old.path, old.body, player: guestID) { _ in
            signal.finish()
            for await _ in finish {}
        }
        let pop = Reply("/rest/v1/rpc/my_pop", "[]", player: guestID)
        let host = Host([.signup, .profile(guestID), old, pop, delayed, pop,
                         Reply("/auth/v1/signup", sessionJSON(next)), .profile(next),
                         Reply(old.path, "[]", player: next), Reply(pop.path, "[]", player: next)], ordered: false)
        _ = try await host.ensureAccountSession()
        await host.model.reload()
        await host.model.loadStats()
        guard case .done(let first) = host.model.statsLoad, first.runs == 15 else { Issue.record("Missing initial stats"); return }
        let oldKey = host.model.statsKey
        async let refresh: Void = host.model.loadStats()
        for await _ in started {}
        _ = try await host.owner?.signInAnonymously(captchaToken: "next")
        await host.model.reload()
        #expect(host.model.statsKey != oldKey && host.model.statsLoad == .loading)
        await host.model.loadStats()
        release.finish()
        await refresh
        #expect(host.model.statsLoad == .done(PlayerStats()))
        await host.transport.assertFinished()
    }
}
