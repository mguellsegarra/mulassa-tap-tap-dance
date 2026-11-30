import SwiftUI
import MulassaSession

// F5: the profile screen, opened from the player row or «Les teves estadístiques»: the player, the runs as the number that
// matters, games and days beside it, then the streaks and time played, then each game's record. Server numbers only
// (PlayerStats); «—» where a game has none.
struct ProfileDetail: View {
    @ObservedObject var model: AccountModel
    let launcher: Launcher?

    var body: some View {
        List {
            Section { header }.listRowBackground(Color.clear)
            switch model.statsLoad {
            case .loading:
                Section { ProgressView().accessibilityLabel(Text("launcher.stats.loading")).frame(maxWidth: .infinity).padding(.vertical, 24) }
            case .failed(let failure):
                // only the message and the outlined retry, as the account sheets' plain button: nothing to show without the server
                Section {
                    VStack(spacing: 16) {
                        Text(failure == .offline ? "launcher.stats.offline" : "ui.profile.failed")
                            .font(.balooBold(17)).foregroundStyle(.secondary).multilineTextAlignment(.center).padding(.horizontal, 24)
                        AccountButton(title: "launcher.stats.retry", kind: .plain) { Task { await model.loadStats() } }
                    }
                    .frame(maxWidth: .infinity)
                }
                .listRowBackground(Color.clear)
                .listRowInsets(EdgeInsets())
            case .done(let stats):
                if stats.empty {
                    Section {
                        Text("launcher.stats.empty").font(.balooBold(17)).foregroundStyle(.secondary)
                            .multilineTextAlignment(.center).frame(maxWidth: .infinity).padding(.vertical, 12)
                    }
                } else {
                    Section { counters(stats) }
                    Section {
                        line("launcher.stats.streak", Text("launcher.stats.days \(stats.currentStreak)"))
                        line("launcher.stats.bestStreak", Text("launcher.stats.days \(stats.longestStreak)"))
                        line("launcher.stats.time", playTime(stats.seconds))
                    }
                }
                records(stats)
            }
        }
        .listStyle(.insetGrouped)
        .listSectionSpacing(20)
        .refreshable { await model.loadStats() }
        .task(id: model.statsKey) { await model.loadStats() }
        .navigationTitle(Text("launcher.stats.open"))
        .navigationBarTitleDisplayMode(.inline)
    }

    private var header: some View {
        VStack(spacing: 10) { // F7: no avatar in the Perfil
            if let profile = model.profile {
                VStack(spacing: 0) {
                    HStack(spacing: 8) {
                        Text(verbatim: profile.alias).font(.baloo(28)).foregroundStyle(Palette.cream)
                        if profile.verified {
                            Image(systemName: "checkmark.seal.fill").font(.system(size: 20)).foregroundStyle(Color(UIColor(hex: "#3aa5e8")))
                        }
                    }
                    Text(profile.verified ? "ui.profile.verified" : "ui.profile.guest").font(.balooBold(15)).foregroundStyle(.secondary)
                }
            }
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .combine)
    }

    // the runs loud; games and days quieter under them
    private func counters(_ stats: PlayerStats) -> some View {
        VStack(spacing: 14) {
            VStack(spacing: 0) {
                Text(verbatim: stats.runs.formatted()).font(.baloo(48)).foregroundStyle(Palette.yellowHi)
                Text("launcher.profile.runs").font(.balooBold(15)).foregroundStyle(.secondary)
            }
            Divider()
            HStack(spacing: 0) {
                small(stats.games, "launcher.stats.games")
                Divider().frame(height: 36)
                small(stats.daysPlayed, "launcher.stats.daysPlayed")
            }
        }
        .padding(.vertical, 8)
        .accessibilityElement(children: .combine)
    }

    private func small(_ n: Int, _ label: LocalizedStringKey) -> some View {
        VStack(spacing: 0) {
            Text(verbatim: n.formatted()).font(.baloo(26)).foregroundStyle(Palette.cream)
            Text(label).font(.balooBold(13)).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity)
    }

    private func playTime(_ seconds: Int) -> Text {
        let minutes = seconds / 60
        if minutes >= 60 { return Text("launcher.stats.timeHm \(minutes / 60) \(minutes % 60)") }
        if minutes > 0 { return Text("launcher.stats.timeM \(minutes)") }
        return Text("launcher.stats.timeLt1")
    }

    private func line(_ label: LocalizedStringKey, _ value: Text) -> some View {
        HStack {
            Text(label).font(.balooBold(17))
            Spacer()
            value.font(.baloo(17)).foregroundStyle(Palette.cream)
        }
        .accessibilityElement(children: .combine)
    }

    // one row per game in the catalogue that has a record kind; the rest wait for theirs
    @ViewBuilder private func records(_ stats: PlayerStats) -> some View {
        let games = (launcher?.games ?? []).filter { $0.id == "tap" || $0.id == "pop" }
        if !games.isEmpty {
            Section {
                ForEach(games) { game in
                    GameRow(game: game, image: launcher?.images[game.id]) { record(game.id, stats) }
                }
            } header: {
                Text("launcher.stats.records").font(.balooBold(15)).textCase(nil)
            }
        }
    }

    @ViewBuilder private func record(_ id: String, _ stats: PlayerStats) -> some View {
        let (score, note): (Int?, Text?) = switch id {
        case "tap": (stats.dance?.score, stats.dance.map { Text(LocalizedStringKey("launcher.stats.level." + String($0.level))) })
        default: (stats.pop?.score, stats.pop.map { Text("launcher.stats.position \($0.position)") })
        }
        VStack(alignment: .trailing, spacing: 0) {
            Text(verbatim: score?.formatted() ?? "—").font(.baloo(17)).foregroundStyle(Palette.yellowHi)
            if let note { note.font(.balooBold(13)).foregroundStyle(.secondary) }
        }
    }
}
