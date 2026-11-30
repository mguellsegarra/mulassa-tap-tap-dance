import Foundation

public enum MigrationStep: String, Error {
    case navigation, read, cleanup

    @MainActor
    public func wait<Value>(timeout: Duration = .seconds(10),
                            start: (@escaping @MainActor (Result<Value, Error>) -> Void) -> Void) async throws -> Value {
        try await withCheckedThrowingContinuation { continuation in
            var pending: CheckedContinuation<Value, Error>? = continuation
            // WebKit may reply after the deadline or omit its callback entirely.
            let limit = ContinuousClock.now + timeout
            let timer = Task {
                do { try await Task.sleep(until: limit, clock: .continuous) } catch { return }
                pending?.resume(throwing: self)
                pending = nil
            }
            start { result in
                timer.cancel()
                pending?.resume(with: ContinuousClock.now < limit ? result : .failure(self))
                pending = nil
            }
        }
    }
}
