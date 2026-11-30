import Foundation

// F5: the profile screen's numbers, from the server only (the native session's bearer): my_stats (Tap Tap Dance's buckets
// '<figure>/<version>/<level>' and the played days, as src/services/leaderboard-own.js reads it) and my_pop (Pop's best and
// position) and get_pop_player (Pop's published runs, the only Pop runs the server keeps). The practice bucket stays out,
// as the web's statsData does.
public struct PlayerStats: Equatable {
    public struct Best: Equatable { public let score: Int; public let level: Int }
    public struct Pop: Equatable { public let score: Int; public let position: Int }
    public var runs = 0, seconds = 0, daysPlayed = 0, currentStreak = 0, longestStreak = 0
    public var dance: Best?
    public var pop: Pop?
    private var danceRuns = 0, popRuns = 0
    public var games: Int { (danceRuns > 0 ? 1 : 0) + (popRuns > 0 || pop != nil ? 1 : 0) }
    public var empty: Bool { games == 0 }

    public init() {}

    init(stats: Any?, pop: Any?, popPlayer: Any?) {
        let number = { (v: Any?) in (v as? NSNumber)?.intValue ?? Int(v as? String ?? "") }
        let int = { (v: Any?) in number(v) ?? 0 }
        let first = { (v: Any?) in (v as? [[String: Any]])?.first ?? v as? [String: Any] }
        if let row = first(stats) {
            for (key, value) in row["buckets"] as? [String: [String: Any]] ?? [:] where key != "practice" {
                danceRuns += int(value["runs"]); seconds += int(value["seconds"])
                if let best = value["best"] as? [String: Any], let score = number(best["score"]),
                   score > (dance?.score ?? -1) {
                    dance = Best(score: score, level: int(key.split(separator: "/").last.map(String.init)))
                }
            }
            daysPlayed = int(row["days_played"]); currentStreak = int(row["current_streak"]); longestStreak = int(row["longest_streak"])
        }
        if let row = first(pop), let score = number(row["score"]) {
            self.pop = Pop(score: score, position: int(row["position"]))
        }
        popRuns = int(first(popPlayer)?["runs"])
        runs = danceRuns + popRuns
    }
}

extension AccountModel {
    public enum StatsLoad: Equatable { case loading, done(PlayerStats), failed(Failure) }

    public struct StatsKey: Equatable, Sendable {
        let generation: Int
        let userId: String
        let publicId: String?
    }

    public var statsKey: StatsKey? {
        guard let session, let profile else { return nil }
        return StatsKey(generation: session.generation, userId: session.userId, publicId: profile.publicId)
    }

    public func loadStats() async {
        guard game.nativeAccountEnabled, let owner = game.owner, let key = statsKey else { return }
        let result: StatsLoad
        do {
            let player = try await owner.accountSnapshot()
            guard key.userId == player.userId, key.generation == player.generation else { throw Failure.cancelled }
            async let stats = owner.accountRequest("rest/v1/rpc/my_stats", as: player)
            async let pop = owner.accountRequest("rest/v1/rpc/my_pop", as: player)
            @Sendable func popRuns() async throws -> Data? {
                guard let publicId = key.publicId else { return nil }
                return try await owner.accountRequest("rest/v1/rpc/get_pop_player", body: ["p_public_id": publicId], as: player)
            }
            async let popPlayer = popRuns()
            let json = { (d: Data?) in try d.map { try JSONSerialization.jsonObject(with: $0) } }
            result = try await .done(PlayerStats(stats: json(stats), pop: json(pop), popPlayer: json(popPlayer)))
        } catch is URLError {
            result = .failed(.offline)
        } catch SessionOwner.Failure.unavailable {
            result = .failed(.offline)
        } catch {
            result = .failed(error as? Failure ?? .failed)
        }
        let current = try? await owner.snapshot()
        guard game.nativeAccountEnabled, game.owner === owner, statsKey == key else { return }
        guard current?.userId == key.userId, current?.generation == key.generation else {
            await reload()
            return
        }
        statsLoad = result
    }
}
