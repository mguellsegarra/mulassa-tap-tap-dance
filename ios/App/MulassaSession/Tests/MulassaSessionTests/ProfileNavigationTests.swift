import Foundation
import Testing

// The launcher is iOS-only. Inspect the declarations of the actual SwiftUI controls
// here; AccountSheetTests exercises their account state and destinations' operations.
struct ProfileNavigationTests {
    private func view(_ name: String) throws -> String {
        let app = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent()
            .deletingLastPathComponent().deletingLastPathComponent()
        let url = app.appendingPathComponent("App/Launcher/Account.swift")
        let source = try String(contentsOf: url, encoding: .utf8)
        let declaration = try #require(source.range(of: "struct \(name): View {"))
        let remainder = source[declaration.upperBound...]
        let end = try #require(remainder.range(of: "\n}"))
        return remainder[..<end.lowerBound].split(separator: "\n").map {
            String($0.components(separatedBy: "//")[0])
        }.joined(separator: "\n")
    }

    @Test func nextButtonLabelsItsDestination() throws {
        let rows = try view("AccountRows")
        #expect(rows.contains(#"route == .signUp ? "ui.profile.title.create" : "ui.profile.title.link""#))
        #expect(rows.contains("model.path.append(route)"))
    }

    @Test func accountContainsSignOutAndDelete() throws {
        let profile = try view("AccountRows")
        let account = try view("AccountScreen")
        #expect(profile.contains("link(.account, \"launcher.account.title\""))
        for (route, title) in [("signOut", "ui.profile.btn.signout"), ("delete", "ui.profile.btn.delete")] {
            #expect(account.contains("link(.\(route), \"\(title)\""))
            #expect(!profile.contains("link(.\(route),"))
        }
        #expect(try view("AccountDestination").contains("case .account: AccountScreen("))
    }

    @Test func identityHasNoTapAction() throws {
        let identity = try view("Identity")
        for screen in ["AccountRows", "AccountScreen"] {
            let source = try view(screen)
            // Everything around Identity up to its sibling control is part of the header.
            let sibling = screen == "AccountRows" ? "if model.loaded" : "link(.signOut"
            let end = try #require(source.range(of: sibling))
            let header = source[..<end.lowerBound]
            #expect(header.contains("Identity(profile:"))
            let pattern = #"\b(Button|AccountButton|NavigationLink|onTapGesture|gesture|simultaneousGesture|highPriorityGesture|accessibilityAction)\b"#
            #expect((header + identity).range(of: pattern, options: .regularExpression) == nil)
        }
    }
}
