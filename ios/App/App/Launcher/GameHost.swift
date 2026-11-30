import SwiftUI
import MulassaSession
import Capacitor
import WebKit

// The app's root (docs/app/native-shell.md, «Navigation»): the SwiftUI launcher, with the one game bridge kept warm behind it.
// A game opens in that bridge, presented full screen under the iris; Mulassa.exitToLauncher() brings the launcher back.
final class LauncherController: UIHostingController<LauncherRoot> {
    private let model: Launcher
    private let iris = IrisState()
    private let bridgeVC = MulassaBridgeViewController()
    private var irisWindow: UIWindow?
    private var splashWindow: UIWindow?
    private var busy = false
    private var loading: NSKeyValueObservation?
    private var webShell: String? // the last snapshot given to the web view

    init() {
        model = Launcher()
        super.init(rootView: LauncherRoot(model: model))
        bridgeVC.modalPresentationStyle = .fullScreen
        bridgeVC.onExit = { [weak self] in self?.exitGame() }
        bridgeVC.mayUpdate = { [weak self] id in self?.beginUpdate(id) ?? false }
        bridgeVC.onRested = { [weak self] in self?.endUpdate() }
        // Loading the bridge's view loads its plugins: Capgo picks the active bundle there, which the launcher then reads.
        bridgeVC.loadViewIfNeeded()
        WebBundle.registerFonts(from: bundleRoot)
        model.load(root: bundleRoot)
        // the account sheet's title in Baloo, as everything else (the fonts are registered just above)
        UINavigationBar.appearance().titleTextAttributes = [.font: UIFont(name: "Baloo2-ExtraBold", size: 18) ?? .boldSystemFont(ofSize: 18)]
        model.play = { [weak self] game, from, covered in self?.play(game, from: from, covered: covered) }
        // the Perfil readies the session owner from the active bundle, as a game's opening does; over a game it is ready already
        let account = bridgeVC.session.account
        account.prepare = { [weak self] in
            guard let self, presentedViewController !== bridgeVC, !busy else { return }
            let root = bundleRoot
            if let selected = try? await bridgeVC.session.prepare(host: bridgeVC, at: root), selected != root { model.load(root: selected) }
        }
        model.account = account
        bridgeVC.session.launcher = model
    }

    @MainActor required dynamic init?(coder: NSCoder) { fatalError("built in code") }

    // Cold start: the walking Mulassa (Splash.swift), continuing the launch screen, then a fade. In its own window from
    // the first frame (a subview of this hosting view ends up under SwiftUI's content).
    override func viewIsAppearing(_ animated: Bool) {
        super.viewIsAppearing(animated)
        // (a launcher made again in the same process shows no splash: its cartridges are there at once)
        if Splash.shown { model.arrived = true; return }
        guard let scene = view.window?.windowScene else { return }
        Splash.shown = true
        let w = UIWindow(windowScene: scene)
        w.windowLevel = .normal + 2 // over the iris's window too
        w.rootViewController = SplashHost { [weak self] in
            self?.model.arrived = true // the cartridges come in under the fading splash
            UIView.animate(withDuration: Splash.fade, animations: { self?.splashWindow?.alpha = 0 }) { _ in
                self?.splashWindow?.isHidden = true
                self?.splashWindow = nil
            }
        }
        w.isHidden = false // shown, never key: it swallows the taps until it has faded
        splashWindow = w
    }

    private var bundleRoot: URL {
        let path = bridgeVC.getServerBasePath()
        return path.isEmpty ? WebBundle.builtin : URL(fileURLWithPath: path)
    }

    override var supportedInterfaceOrientations: UIInterfaceOrientationMask {
        traitCollection.userInterfaceIdiom == .pad ? .all : .portrait
    }
    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    private func play(_ game: Game, from: CGPoint, covered: @escaping () -> Void) {
        // a cartridge seated while the bundle switches (its lift has already given up the taps): opened once the switch is done
        if updating { queued = { [weak self] in self?.replay(game.id, from: from, covered: covered) }; return }
        guard !busy else { return }
        busy = true
        let initial = bundleRoot
        let enabled = GameSession.enabled
        Task {
            let selected: URL
            do {
                defer { busy = false }
                selected = try await bridgeVC.session.prepare(host: bridgeVC, at: initial)
            } catch {
                if let step = error as? MigrationStep {
                    NSLog("[session] migration timed out during %@", step.rawValue)
                } else {
                    let cause = error as NSError
                    NSLog("[session] preparation failed (%@ %ld)", cause.domain, cause.code)
                }
                covered()
                return
            }
            if selected != initial { model.load(root: selected) }
            guard let current = model.games.first(where: { $0.id == game.id }), !current.soon,
                  selected.standardizedFileURL == bundleRoot.standardizedFileURL, GameSession.enabled == enabled else {
                covered(); return
            }
            openGame(current, from: from, covered: covered)
        }
    }

    func refreshGameSession() {
        if presentedViewController === bridgeVC { Task { try? await bridgeVC.session.refresh() } }
    }

    private func openGame(_ game: Game, from: CGPoint, covered: @escaping () -> Void) {
        guard !busy, !game.soon, let path = game.path, WebBundle.isEntryPath(path),
              let server = bridgeVC.bridge?.config.serverURL, let url = URL(string: path, relativeTo: server) else { return }
        busy = true
        tellShell()
        showIris(game, from: from)
        iris.forward { [weak self] in
            guard let self else { return }
            covered()
            Tilt.shared.set(game: true) // no sensor under a game
            bridgeVC.webView?.load(URLRequest(url: url))
            present(bridgeVC, animated: false) { self.liftIrisWhenLoaded() }
        }
    }

    // The iris stays over the game until its page has loaded (at most 3 s), so the web view's start never shows.
    private func liftIrisWhenLoaded() {
        var lifted = false
        let lift = { [weak self] in
            guard let self, !lifted else { return }
            lifted = true
            loading = nil
            UIView.animate(withDuration: 0.25, animations: { self.irisWindow?.alpha = 0 }) { _ in
                self.irisWindow?.isHidden = true
                self.iris.hop = false
                self.busy = false
            }
        }
        loading = bridgeVC.webView?.observe(\.isLoading, options: [.initial, .new]) { web, _ in
            if !web.isLoading { DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { lift() } }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) { lift() }
    }

    private func exitGame() {
        guard presentedViewController === bridgeVC, let game = iris.game else { return }
        busy = true
        showIris(game, from: iris.origin)
        iris.backward { [weak self] in
            self?.irisWindow?.isHidden = true
            self?.busy = false
        }
        dismiss(animated: false) { [weak self] in
            guard let self else { return }
            bridgeVC.session.close()
            Tilt.shared.set(game: false)
            // the page is stopped (its music, its frames) by loading the resting page, which checks for a live update again
            if let server = bridgeVC.bridge?.config.serverURL, let quiet = URL(string: MulassaBridgeViewController.rest, relativeTo: server) {
                bridgeVC.webView?.load(URLRequest(url: quiet))
            }
            model.load(root: bundleRoot) // a live update applied in the game switched the bundle
        }
    }

    // A live update downloaded by the resting page switches the bundle only here, with no game open or opening, and only to a
    // bundle whose catalogue this app can read (contract 6): until the page loads again from the new bundle, a seated cartridge
    // waits (10 s at most, should the page never come back).
    private var updating = false
    private var updates = 0 // which switch a 10 s guard belongs to: an older one's never ends a later one
    private var queued: (() -> Void)?
    private func beginUpdate(_ id: String) -> Bool {
        guard !busy, presentedViewController == nil, let dir = WebBundle.downloaded(id), WebBundle.catalogue(at: dir) != nil else { return false }
        if (WebBundle.adapter(at: dir) ?? 0) < 1,
           (try? SessionOwner.hasStoredOwnership()) != false { return false }
        busy = true
        updating = true
        updates += 1
        let mine = updates
        DispatchQueue.main.asyncAfter(deadline: .now() + 10) { [weak self] in if self?.updates == mine { self?.endUpdate() } }
        return true
    }
    private func endUpdate() {
        guard updating else { return }
        updating = false
        busy = false
        model.load(root: bundleRoot) // the new bundle's games, names and art
        let open = queued
        queued = nil
        open?()
    }
    // the seated game as the new catalogue has it; gone from it, the lift is let go and nothing opens
    private func replay(_ id: String, from: CGPoint, covered: @escaping () -> Void) {
        guard let game = model.games.first(where: { $0.id == id }), !game.soon else { covered(); return }
        play(game, from: from, covered: covered)
    }

    // The launcher's settings are the games' too (native-shell.md, contract 4): its language and music saved where the web reads
    // them (ui-language-v1, menu-music) before any of the page's scripts run, and what it covers, so a game hides those rows and
    // buttons (plassa native.js). A later script runs after the earlier ones, so a change adds one more.
    private func tellShell() {
        let shell = bridgeVC.session.shell()
        guard let data = try? JSONSerialization.data(withJSONObject: shell, options: [.sortedKeys]),
              let json = String(data: data, encoding: .utf8) else { return }
        let music = UserDefaults.standard.object(forKey: "launcher-music") as? Bool ?? true
        let quiet = GameShell.loggingScript(shell: shell, configured: bridgeVC.bridge?.config.loggingEnabled ?? false,
                                            nativeLogging: &CAPLog.enableLogging)
        // only the bundle's own pages (a WKUserScript has no origin filter); the code is a saved string: letters and dashes only
        guard let server = bridgeVC.bridge?.config.serverURL, let scheme = server.scheme, let host = server.host else { return }
        let origin = "\(scheme)://\(host)" + (server.port.map { ":\($0)" } ?? "") // a dev server's port too
        let code = AppLanguage.shared.code.range(of: "^[A-Za-z-]{2,12}$", options: .regularExpression) != nil ? AppLanguage.shared.code : AppLanguage.base
        let source = "if(location.origin==='\(origin)'){try{localStorage.setItem('ui-language-v1','\(code)');"
            + "localStorage.setItem('menu-music','\(music ? "on" : "off")')}catch(e){}"
            + "\(quiet)window.__mulassaShell=\(json)}"
        // shortcut: each change adds one more script (WKUserContentController removes only all of them, Capacitor's too);
        // the last one wins, and a session sees a few at most
        guard source != webShell, let scripts = bridgeVC.webView?.configuration.userContentController else { return }
        webShell = source
        scripts.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }

    private func showIris(_ game: Game, from: CGPoint) {
        if irisWindow == nil, let scene = view.window?.windowScene {
            let w = UIWindow(windowScene: scene)
            w.windowLevel = .normal + 1
            w.backgroundColor = .clear
            let host = IrisHost(rootView: IrisView(state: iris))
            host.view.backgroundColor = .clear
            w.rootViewController = host
            irisWindow = w
        }
        iris.game = game
        iris.image = model.images[game.id]
        iris.origin = from
        irisWindow?.alpha = 1
        irisWindow?.isHidden = false // shown, never key: it takes the taps while it plays, so nothing opens twice
    }
}

// Until SwiftUI's first draw (up to a second into a cold start) the window shows the launch screen's own picture, never empty.
private final class SplashHost: UIViewController {
    private let clock = SplashClock()
    private let walk: UIHostingController<SplashView>
    private let done: () -> Void
    private var link: CADisplayLink?, start: CFTimeInterval = 0, faded = false

    init(done: @escaping () -> Void) {
        self.done = done
        walk = UIHostingController(rootView: SplashView(clock: clock))
        super.init(nibName: nil, bundle: nil)
    }
    required init?(coder: NSCoder) { fatalError("built in code") }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        link = CADisplayLink(target: self, selector: #selector(tick))
        link?.add(to: .main, forMode: .common)
    }
    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        link?.invalidate()
    }
    @objc private func tick(_ l: CADisplayLink) {
        // the system keeps its launch picture up until the scene is active, so the walk (and the blend from rest) starts then
        if start == 0 { guard view.window?.windowScene?.activationState == .foregroundActive else { return }; start = l.timestamp }
        clock.t = l.timestamp - start
        if !faded, clock.t >= Splash.hold { faded = true; done() } // the catalogue was read before the first frame
        if view.window?.isHidden ?? true { l.invalidate() }
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        let bg = SplashArt.background
        view.backgroundColor = UIColor(red: CGFloat(bg >> 16) / 255, green: CGFloat(bg >> 8 & 255) / 255, blue: CGFloat(bg & 255) / 255, alpha: 1)
        let rest = UIImageView(image: UIImage(named: "Splash"))
        rest.contentMode = .center
        walk.view.backgroundColor = .clear
        for v in [rest, walk.view!] {
            v.frame = view.bounds
            v.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            view.addSubview(v)
        }
        addChild(walk)
        walk.didMove(toParent: self)
    }
    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask {
        traitCollection.userInterfaceIdiom == .pad ? .all : .portrait
    }
}

private final class IrisHost: UIHostingController<IrisView> {
    override var prefersStatusBarHidden: Bool { true }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .all }
}
