import UIKit
import Capacitor
import CapacitorUpdaterPlugin
import MulassaSession
import WebKit

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = LauncherController() // Launcher/GameHost.swift: the games open from it
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        (window?.rootViewController as? LauncherController)?.refreshGameSession()
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

// The games' bridge, kept warm by the launcher, with the app's own plugins registered on it.
class MulassaBridgeViewController: CAPBridgeViewController {
    static let rest = "/app/rest.html"
    private(set) var hasFrameRestrictedBridge = false
    let session = GameSession()
    let mulassa = MulassaPlugin()
    var onExit: (() -> Void)?
    var mayUpdate: ((String) -> Bool)? // the launcher lets a downloaded bundle (its id) in only when no game is opening (app/rest.html)
    var onRested: (() -> Void)?

    // Capgo's watchdog sets the bridge path itself, then asks this web view to load the game again.
    override func webView(with frame: CGRect, configuration: WKWebViewConfiguration) -> WKWebView {
        let web = GameWebView(frame: frame, configuration: configuration)
        web.host = self
        return web
    }

    @discardableResult
    func protectSessionBundles(beforeMigration: Bool = false) throws -> Bool {
        guard let bridge else { throw SessionOwner.Failure.unavailable }
        guard beforeMigration || (try? SessionOwner.hasStoredOwnership()) != false else { return false }
        let builtin = WebBundle.builtin
        let compatible = { (root: URL) in (WebBundle.adapter(at: root) ?? 0) >= 1 }
        guard SessionBundles.needsReset(defaults: .standard, serving: bridge.config.appLocation, builtin: builtin,
                                        downloaded: WebBundle.downloaded, compatible: compatible) else { return false }
        guard compatible(builtin), let updater = bridge.plugin(withName: "CapacitorUpdater") as? CapacitorUpdaterPlugin
        else { throw SessionOwner.Failure.unavailable }
        updater.implementation.reset(isInternal: true)
        _ = updater.implementation.setPreviewFallbackBundle(fallback: nil)
        bridge.setServerBasePath(builtin.path)
        return true
    }

    override open func capacitorDidLoad() {
        // CAPPluginCall has already lost WKFrameInfo. Restrict the active bridge at message receipt.
        if let webView, let original = webView.navigationDelegate as? WebViewDelegationHandler,
           let origin = bridge?.config.serverURL {
            let scripts = webView.configuration.userContentController
            scripts.removeScriptMessageHandler(forName: "bridge")
            scripts.add(GameBridgeMessages(original: original, origin: origin, host: self), name: "bridge")
            hasFrameRestrictedBridge = true
        }
        bridge?.registerPluginInstance(PowerPlugin())
        bridge?.registerPluginInstance(mulassa)
    }

    // It starts on the resting page, which only checks for live updates (the launcher loads each game into it), and without
    // the web splash: the launcher is what the player sees first.
    override open func instanceDescriptor() -> InstanceDescriptor {
        let descriptor = super.instanceDescriptor()
        descriptor.appStartPath = Self.rest
        var plugins = descriptor.pluginConfigurations
        var splash = plugins["SplashScreen"] as? [String: Any] ?? [:]
        splash["launchShowDuration"] = 0
        plugins["SplashScreen"] = splash
        #if DEBUG // a live-update site on the LAN over plain http (tools/app/live-server.mjs); store builds stay https only
        var updater = plugins["CapacitorUpdater"] as? [String: Any] ?? [:]
        updater["httpsOnly"] = false
        plugins["CapacitorUpdater"] = updater
        #endif
        descriptor.pluginConfigurations = plugins
        return descriptor
    }
}

private final class GameWebView: WKWebView {
    weak var host: MulassaBridgeViewController?

    override func load(_ request: URLRequest) -> WKNavigation? {
        guard let host, (try? host.protectSessionBundles()) != nil else { return nil }
        return super.load(request)
    }

    override func reload() -> WKNavigation? {
        guard let host, (try? host.protectSessionBundles()) != nil else { return nil }
        return super.reload()
    }
}

private final class GameBridgeMessages: NSObject, WKScriptMessageHandler {
    private weak var original: WebViewDelegationHandler?
    private let origin: URL
    private weak var host: MulassaBridgeViewController?
    init(original: WebViewDelegationHandler, origin: URL, host: MulassaBridgeViewController) {
        self.original = original
        self.origin = origin
        self.host = host
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        if GameSession.enabled {
            let frame = message.frameInfo
            guard frame.isMainFrame, let url = frame.request.url, url.scheme == origin.scheme,
                  url.host == origin.host, url.port == origin.port else { return }
        }
        if let call = message.body as? [String: Any], call["pluginId"] as? String == "CapacitorUpdater",
           call["methodName"] as? String == "notifyAppReady" {
            guard let host, let reset = try? host.protectSessionBundles() else { return }
            if reset {
                host.webView?.reload()
                return // readiness belongs to the replacement document
            }
        }
        original?.userContentController(controller, didReceive: message)
    }
}

// The launcher's side of the bridge: a game's way out (plassa/native.js exitGame) returns to it.
@objc(MulassaPlugin)
public class MulassaPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MulassaPlugin"
    public let jsName = "Mulassa"
    public let pluginMethods: [CAPPluginMethod] = ["exitToLauncher", "mayUpdate", "rested", "liveServer", "bootstrap", "sessionToken", "ensureSession", "signOut", "ackGone", "openAccount"].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }
    private var host: MulassaBridgeViewController? { bridge?.viewController as? MulassaBridgeViewController }

    @objc func bootstrap(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard let session = host?.session else { call.reject("unavailable", "unavailable"); return }
            do { call.resolve(try await session.bootstrap()) }
            catch { call.reject("unavailable", "unavailable") }
        }
    }
    private func invoke(_ name: String, _ call: CAPPluginCall) {
        Task { @MainActor in
            guard let session = host?.session else { call.reject("unavailable", "unavailable"); return }
            await session.perform(name, call: call)
        }
    }
    @objc func sessionToken(_ call: CAPPluginCall) { invoke("sessionToken", call) }
    @objc func ensureSession(_ call: CAPPluginCall) { invoke("ensureSession", call) }
    @objc func ackGone(_ call: CAPPluginCall) { invoke("ackGone", call) }
    @objc func signOut(_ call: CAPPluginCall) { invoke("signOut", call) }
    @objc func openAccount(_ call: CAPPluginCall) { invoke("openAccount", call) }

    @objc func exitToLauncher(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.host?.onExit?() }
        call.resolve()
    }
    @objc func mayUpdate(_ call: CAPPluginCall) {
        let id = call.getString("id") ?? ""
        DispatchQueue.main.async { call.resolve(["ok": self.host?.mayUpdate?(id) ?? false]) }
    }
    // Debug builds only: the live-update site typed in the account sheet (Sheets.swift), over the build's; empty: the build's.
    @objc func liveServer(_ call: CAPPluginCall) {
        #if DEBUG
        call.resolve(["url": UserDefaults.standard.string(forKey: Self.server)?.trimmingCharacters(in: .whitespaces) ?? ""])
        #else
        call.resolve(["url": ""])
        #endif
    }
    static let server = "mulassa-live-server"
    @objc func rested(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.host?.onRested?() }
        call.resolve()
    }
}

// Low Power Mode, which the page can only guess from its frames dropping to 30 (render-quality.js): asked at start, then told.
@objc(PowerPlugin)
public class PowerPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PowerPlugin"
    public let jsName = "Power"
    public let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "isLowPower", returnType: CAPPluginReturnPromise)]
    private var lowPower: Bool { ProcessInfo.processInfo.isLowPowerModeEnabled }

    override public func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(changed), name: .NSProcessInfoPowerStateDidChange, object: nil)
    }
    @objc private func changed() {
        notifyListeners("change", data: ["lowPower": lowPower])
    }
    @objc func isLowPower(_ call: CAPPluginCall) {
        call.resolve(["lowPower": lowPower])
    }
}
