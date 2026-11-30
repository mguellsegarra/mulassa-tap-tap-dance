import CryptoKit
import MulassaSession
import WebKit

// A separate web view shares only the game's origin and storage. Its scheme handler serves
// a constant document from the binary, so neither OTA scripts nor Capacitor plugins run.
@MainActor
final class MigrationDocument: NSObject, WKURLSchemeHandler, WKNavigationDelegate {
    private var loaded: (@MainActor (Result<Void, Error>) -> Void)?
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        task.didReceive(URLResponse(url: url, mimeType: "text/html", expectedContentLength: -1, textEncodingName: "utf-8"))
        task.didReceive(Data("<!doctype html><title>Migration</title>".utf8))
        task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
    private func finish(_ result: Result<Void, Error>) { loaded?(result); loaded = nil }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { finish(.success(())) }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { finish(.failure(error)) }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { finish(.failure(error)) }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { finish(.failure(SessionOwner.Failure.unavailable)) }

    func migrate(owner: SessionOwner, game: WKWebView, origin: URL) async throws {
        let store = SecureStore()
        let marker = "legacy-cleanup-digest"
        var digest = try store.retrieve(key: marker)
        if try await owner.migrationDone, digest == nil { return }
        guard let scheme = origin.scheme, !WKWebView.handlesURLScheme(scheme) else { throw SessionOwner.Failure.unavailable }
        let config = WKWebViewConfiguration()
        config.websiteDataStore = game.configuration.websiteDataStore
        config.setURLSchemeHandler(self, forURLScheme: scheme)
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        defer {
            loaded = nil
            web.navigationDelegate = nil
            web.stopLoading()
        }
        try await MigrationStep.navigation.wait { reply in
            loaded = reply
            if web.load(URLRequest(url: origin.appendingPathComponent("migration.html"))) == nil {
                finish(.failure(SessionOwner.Failure.unavailable))
            }
        }
        let key = "mulassa-leaderboard-session"
        let value: String? = try await MigrationStep.read.wait { reply in
            web.callAsyncJavaScript("return localStorage.getItem(key)", arguments: ["key": key], in: nil, in: .page) { result in
                reply(result.flatMap { value in
                    if let value = value as? String { return .success(value) }
                    if value is NSNull { return .success(nil) }
                    return .failure(SessionOwner.Failure.unavailable)
                })
            }
        }
        _ = try await owner.resumeLegacyImport()
        let hash = value.map { Data(SHA256.hash(data: Data($0.utf8))) }
        if try await !owner.migrationDone {
            if let hash { try store.store(key: marker, value: hash); digest = hash }
            if let value, let obj = try? JSONSerialization.jsonObject(with: Data(value.utf8)) as? [String: Any],
               let access = obj["access_token"] as? String, !access.isEmpty,
               let refresh = obj["refresh_token"] as? String, !refresh.isEmpty {
                _ = try await owner.importLegacy(accessToken: access, refreshToken: refresh)
            } else {
                try await owner.finishEmptyMigration()
            }
        }
        if let value, digest == hash {
            try await MigrationStep.cleanup.wait { reply in
                web.callAsyncJavaScript("if(localStorage.getItem(key) === value) localStorage.removeItem(key)",
                                        arguments: ["key": key, "value": value], in: nil, in: .page) {
                    reply($0.map { _ in () })
                }
            }
        }
        if digest != nil { try store.remove(key: marker) }
    }
}

@MainActor
final class CaptchaSheet: UIViewController, WKScriptMessageHandler, WKNavigationDelegate, UIAdaptivePresentationControllerDelegate {
    enum Failure: Error { case cancelled }
    private var result: CheckedContinuation<String, Error>?
    private let web = WKWebView(frame: .zero, configuration: {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        return config
    }())
    private var page: URL?

    func challenge(from presenter: UIViewController, root: URL, key: String) async throws -> String {
        guard presenter.view.window != nil, presenter.presentedViewController == nil, !key.isEmpty else { throw SessionOwner.Failure.unavailable }
        var url = URLComponents(string: "https://app.mulassa.cat/app/captcha.html")!
        url.queryItems = [URLQueryItem(name: "sitekey", value: key), URLQueryItem(name: "lang", value: AppLanguage.shared.code)]
        page = url.url
        let html = try String(contentsOf: root.appendingPathComponent("app/captcha.html"), encoding: .utf8)
        web.navigationDelegate = self
        web.configuration.userContentController.add(self, name: "mulassaCaptcha")
        view = web
        navigationItem.leftBarButtonItem = UIBarButtonItem(systemItem: .cancel, primaryAction: UIAction { [weak self] _ in self?.cancel() })
        let sheet = UINavigationController(rootViewController: self)
        return try await withCheckedThrowingContinuation { continuation in
            result = continuation
            sheet.presentationController?.delegate = self
            presenter.present(sheet, animated: true) { self.web.loadSimulatedRequest(URLRequest(url: url.url!), responseHTML: html) }
        }
    }
    private func cancel() { finish(.failure(Failure.cancelled)) }
    private func finish(_ value: Result<String, Error>) {
        guard let result else { return }
        self.result = nil
        web.configuration.userContentController.removeScriptMessageHandler(forName: "mulassaCaptcha")
        if navigationController?.presentingViewController != nil {
            navigationController?.dismiss(animated: true) { result.resume(with: value) }
        } else { result.resume(with: value) }
    }
    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) { cancel() }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url == page,
              let body = message.body as? [String: String] else { return }
        if body["type"] == "token", let token = body["token"], !token.isEmpty { finish(.success(token)) }
        // only a script that never loaded is the network; Turnstile's own errors and expiry are a refused check
        else if body["type"] == "error", body["code"] == "load" { finish(.failure(SessionOwner.Failure.unavailable)) }
        else { finish(.failure(SessionOwner.Failure.captchaFailed)) }
    }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.targetFrame?.isMainFrame == false || action.request.url == page ? .allow : .cancel)
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { finish(.failure(error)) }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { finish(.failure(error)) }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { finish(.failure(SessionOwner.Failure.unavailable)) }
}
