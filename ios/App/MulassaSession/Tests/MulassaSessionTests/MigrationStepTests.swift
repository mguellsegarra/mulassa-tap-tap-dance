import MulassaSession
import Testing

@Test(arguments: [MigrationStep.navigation, .read, .cleanup])
@MainActor func lateDocumentCallbackCannotCompleteMigration(_ step: MigrationStep) async throws {
    var lateReply: ((Result<String, Error>) -> Void)?
    var documentReplied = false
    var commits: [String] = []
    do {
        let value = try await step.wait(timeout: .zero) { reply in
            lateReply = reply
            // A late WebKit reply also keeps the unbounded implementation from hanging this test.
            Task {
                try? await Task.sleep(for: .milliseconds(100))
                documentReplied = true
                reply(.success("stale"))
            }
        }
        commits.append(value)
    } catch let timeout as MigrationStep {
        #expect(timeout == step)
        #expect(!documentReplied)
        lateReply?(.success("stale"))
    }
    #expect(commits.isEmpty)
    commits.append(try await step.wait { $0(.success("retry")) })
    #expect(commits == ["retry"])
}
