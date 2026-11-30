import Foundation

public struct SessionConfig: Decodable {
    public let supabaseUrl: URL
    public let publishableKey: String
    public let turnstileSiteKey: String

    public static func read(_ data: Data, adapter: Int?) -> Self? {
        guard (adapter ?? 0) >= 1, let config = try? JSONDecoder().decode(Self.self, from: data),
              !config.publishableKey.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
              !config.turnstileSiteKey.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }
        let url = config.supabaseUrl
        guard let host = url.host, !host.isEmpty, url.user == nil, url.password == nil, url.query == nil, url.fragment == nil,
              url.scheme == "https" || (url.scheme == "http" && ["localhost", "127.0.0.1"].contains(host)) else { return nil }
        return config
    }
}

public enum SessionGate {
    case web, migrate, resetBundle, unavailable

    public static func decide(capable: Bool, embeddedCapable: Bool, frameRestricted: Bool,
                              ownsSession: @autoclosure () throws -> Bool) rethrows -> Self {
        guard frameRestricted, embeddedCapable else { return try ownsSession() ? .unavailable : .web }
        return capable ? .migrate : .resetBundle
    }
}

public struct GameAccountState: Sendable {
    public let session: SessionOwner.Snapshot?
    public let generation: Int
    public let gone: [String]

    public var fields: [String: Any] {
        ["sessionVersion": 1, "session": session?.gameFields as Any? ?? NSNull(), "gone": gone]
    }
}

extension SessionOwner.Snapshot {
    // Only sessionToken returns a bearer across the bridge.
    public var gameFields: [String: Any] {
        ["userId": userId, "email": email, "anonymous": anonymous, "generation": generation]
    }
}

public enum AccountEvent {
    public static func fields(deleted: String?, current: String?, previous: String?, generation: Int) -> [String: Any] {
        ["type": deleted == nil ? "changed" : "gone", "userId": (deleted ?? current) as Any? ?? NSNull(),
         "prevUserId": previous as Any? ?? NSNull(), "generation": generation]
    }
}

public enum SessionBundles {
    // Capgo persists the current path, but stores bundle IDs for every other rollback target.
    public static func needsReset(defaults: UserDefaults, serving: URL, builtin: URL,
                                  downloaded: (String) -> URL?, compatible: (URL) -> Bool) -> Bool {
        var ids = ["pastVersion", "nextVersion", "previewFallbackVersion"].compactMap { defaults.string(forKey: $0) }
        if let path = defaults.string(forKey: "serverBasePath"), !path.isEmpty {
            ids.append(URL(fileURLWithPath: path).lastPathComponent)
        }
        var roots = Set([serving.standardizedFileURL, builtin.standardizedFileURL])
        for id in ids where id != "builtin" {
            guard let root = downloaded(id) else { return true }
            roots.insert(root.standardizedFileURL)
        }
        return !roots.allSatisfy(compatible)
    }
}

public enum GameShell {
    // Capacitor logs plugin results in both Swift and JavaScript in debug builds.
    public static func loggingScript(shell: [String: Any], configured: Bool, nativeLogging: inout Bool) -> String {
        let active = shell["sessionVersion"] != nil
        nativeLogging = !active && configured
        return active ? "if(window.Capacitor)window.Capacitor.isLoggingEnabled=false;" : ""
    }

    public static func data(language: String, defaults: UserDefaults, account: [String: Any]) -> [String: Any] {
        func on(_ key: String) -> Bool { defaults.object(forKey: key) as? Bool ?? true }
        var shell = account
        shell["covers"] = account.isEmpty ? ["language", "music"] : ["language", "music", "account"]
        shell["language"] = language
        shell["music"] = on("launcher-music")
        shell["sound"] = on("launcher-sound")
        shell["vibration"] = on("launcher-haptics")
        return shell
    }
}
