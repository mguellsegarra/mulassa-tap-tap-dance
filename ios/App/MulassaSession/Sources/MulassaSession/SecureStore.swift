import Auth
import Foundation
import Security

public struct SecureStore: AuthLocalStorage {
    public init() {}

    private func item(_ key: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: "cat.mulassa.games.session",
         kSecAttrAccount as String: key]
    }

    public func retrieve(key: String) throws -> Data? {
        var query = item(key)
        query[kSecReturnData as String] = true
        var data: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &data)
        if status == errSecItemNotFound { return nil }
        if status == errSecDecode { throw CocoaError(.fileReadCorruptFile) }
        guard status == errSecSuccess else { throw SessionOwner.Failure.storage }
        guard let bytes = data as? Data else { throw SessionOwner.Failure.storage }
        return bytes
    }

    public func store(key: String, value: Data) throws {
        let query = item(key)
        let attributes: [String: Any] = [
            kSecValueData as String: value,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        ]
        var status = SecItemUpdate(query as CFDictionary, attributes as CFDictionary)
        if status == errSecItemNotFound {
            status = SecItemAdd(query.merging(attributes) { _, new in new } as CFDictionary, nil)
        }
        guard status == errSecSuccess else { throw SessionOwner.Failure.storage }
    }

    public func remove(key: String) throws {
        let status = SecItemDelete(item(key) as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw SessionOwner.Failure.storage }
    }
}
