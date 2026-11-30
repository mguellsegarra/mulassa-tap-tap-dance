import SwiftUI
import CoreText
import MulassaSession

// The games catalogue (docs/app/native-shell.md, contract 6), read from the web bundle the game bridge serves: a live
// update brings new games and art without a store release.
struct Game: Decodable, Identifiable, Equatable {
    let id: String
    let soon: Bool
    let path: String?
    let isNew: Bool
    let name: [String: String?]
    let short: String?
    let color: String
    let ink: String
    let category: String?
    let art: String
    var layers: Layers? // the art in two planes, for the grid's parallax; without both of them the game shows `art`
    struct Layers: Decodable, Equatable { let back: String?, front: String? } // optional: half a pair must not void the whole catalogue
    var desc: [String: String?]? // one line about the game, shown under it when lifted; absent from older catalogues
    var age: Int? // the youngest player it suits, shown beside the category when lifted

    // in the app's language, Catalan when the catalogue lacks it
    @MainActor var title: String { Self.local(name) ?? id }
    @MainActor var blurb: String? { desc.flatMap(Self.local) }
    @MainActor private static func local(_ m: [String: String?]) -> String? { (m[AppLanguage.shared.code] ?? nil) ?? (m[AppLanguage.base] ?? nil) }
    @MainActor var label: String { soon ? Bundle.main.localizedString(forKey: "ui.select.aviat", value: nil, table: nil) : short ?? title } // one word for every game to come, as Android
    var tint: UIColor { UIColor(hex: color) }
}

private struct CatalogueFile: Decodable {
    let schema: Int
    let sessionAdapter: Int?
    let minBridge: Int
    let games: [Game]
}

enum WebBundle {
    static let bridgeVersion = 1
    static let builtin = Bundle.main.resourceURL!.appendingPathComponent("public")

    // Games the shell can show from the bundle at `root`; an unreadable or too-new catalogue reads as the app's own copy.
    static func games(at root: URL) -> (root: URL, games: [Game]) {
        for dir in [root, builtin] {
            if let games = catalogue(at: dir) { return (dir, games) }
        }
        return (builtin, [])
    }

    // The bundle's own catalogue, or nil when it is unreadable or needs a newer bridge (contract 6): such a bundle is never switched to.
    static let embeddedSession = readSession(at: builtin)

    static func sessionConfig(at dir: URL) -> SessionConfig? {
        guard let embeddedSession else { return nil }
        if dir.standardizedFileURL.path == builtin.standardizedFileURL.path { return embeddedSession }
        guard let config = readSession(at: dir), config.supabaseUrl == embeddedSession.supabaseUrl else { return nil }
        return config
    }

    private static func readSession(at dir: URL) -> SessionConfig? {
        guard let data = try? Data(contentsOf: dir.appendingPathComponent("app-config.json")) else { return nil }
        return SessionConfig.read(data, adapter: file(at: dir)?.sessionAdapter)
    }

    static func catalogue(at dir: URL) -> [Game]? {
        file(at: dir)?.games.filter { $0.soon || isEntryPath($0.path) }
    }

    private static func file(at dir: URL) -> CatalogueFile? {
        guard let data = try? Data(contentsOf: dir.appendingPathComponent("catalogue.json")),
              let file = try? JSONDecoder().decode(CatalogueFile.self, from: data),
              file.schema == 1, file.minBridge <= bridgeVersion else { return nil }
        return file
    }

    // A game opens only at a page inside the bundle: never another origin or a path that climbs out of it.
    static func isEntryPath(_ path: String?) -> Bool {
        guard let path, path.hasPrefix("/"), !path.hasPrefix("//"), path.hasSuffix(".html"), !path.contains("..") else { return false }
        return path.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber || "/._-".contains($0)) }
    }

    // Where Capgo keeps a downloaded bundle (CapgoUpdater.resolveBundleDirectory, Library/NoCloud/ionic_built_snapshots/<id>),
    // its ids being letters and digits. To check again on a Capgo upgrade, as LiveUpdate.kt's `versions/<id>` on Android.
    static func downloaded(_ id: String) -> URL? {
        guard !id.isEmpty, id.allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber) }),
              let library = FileManager.default.urls(for: .libraryDirectory, in: .userDomainMask).first else { return nil }
        return library.appendingPathComponent("NoCloud/ionic_built_snapshots/\(id)")
    }

    // a picture inside the bundle: a path that climbs out of it reads as missing
    static func image(_ path: String, in root: URL) -> UIImage? {
        guard !path.contains("..") else { return nil }
        return UIImage(contentsOfFile: root.appendingPathComponent(String(path.drop { $0 == "/" })).path)?.preparingForDisplay()
    }

    // The game's own faces (public/fonts), registered once from whichever bundle the app starts with.
    static func registerFonts(from root: URL) {
        for name in ["baloo-2-latin"] {
            let url = root.appendingPathComponent("fonts/\(name).woff2")
            CTFontManagerRegisterFontsForURL((FileManager.default.fileExists(atPath: url.path) ? url
                : builtin.appendingPathComponent("fonts/\(name).woff2")) as CFURL, .process, nil)
        }
    }
}

extension Font {
    static func baloo(_ size: CGFloat) -> Font { .custom("Baloo2-ExtraBold", fixedSize: size) }
    static func balooBold(_ size: CGFloat) -> Font { .custom("Baloo2-Bold", fixedSize: size) }
}

extension UIColor {
    convenience init(hex: String) {
        let v = UInt32(hex.dropFirst(), radix: 16) ?? 0
        self.init(red: CGFloat(v >> 16 & 255) / 255, green: CGFloat(v >> 8 & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1)
    }
    // CSS color-mix(in srgb, self (1 - t), other t)
    func mix(_ other: UIColor, _ t: CGFloat) -> UIColor {
        var a = (CGFloat(0), CGFloat(0), CGFloat(0), CGFloat(0)), b = a
        getRed(&a.0, green: &a.1, blue: &a.2, alpha: &a.3)
        other.getRed(&b.0, green: &b.1, blue: &b.2, alpha: &b.3)
        return UIColor(red: a.0 + (b.0 - a.0) * t, green: a.1 + (b.1 - a.1) * t, blue: a.2 + (b.2 - a.2) * t, alpha: 1)
    }
}

enum Palette {
    static let cream = Color(UIColor(hex: "#fff3d6"))
    static let ink = Color(UIColor(hex: "#2a1608"))
    static let brown = Color(UIColor(hex: "#3a2208"))
    static let yellow = UIColor(hex: "#f5c518")
    static let yellowHi = Color(UIColor(hex: "#ffe26a"))
    static let yellowLo = Color(UIColor(hex: "#b47d07"))
}
