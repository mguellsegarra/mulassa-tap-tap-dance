import Foundation
import JavaScriptCore

// Use the same validator and word lists as the web. Only its reason and normalized alias cross into the native sheet.
@MainActor public enum AliasRules {
    private static let check: JSValue = {
        let context = JSContext()!
        let script = Bundle.module.url(forResource: "alias-check", withExtension: "js")!
        context.evaluateScript(try! String(contentsOf: script, encoding: .utf8))
        return context.objectForKeyedSubscript("checkAlias")
    }()

    public static func validate(_ input: String) -> (alias: String?, reason: String?) {
        let result = check.call(withArguments: [input])
        guard let result, result.forProperty("ok")?.toBool() == true else {
            return (nil, result?.forProperty("reason")?.toString() ?? "chars")
        }
        return (result.forProperty("alias")?.toString(), nil)
    }
}
