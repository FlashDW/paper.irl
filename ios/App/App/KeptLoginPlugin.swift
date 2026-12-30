import Capacitor
import Foundation
import Security

/**
 * Keeps this iPhone's login in its Keychain (client/src/keptLogin.ts). What the game's pages store goes
 * with the app when that is deleted, and iOS may clear it when the phone runs out of space; for someone
 * playing without having signed in, that login is the only way into their account. From the Keychain
 * it can be put back. It also comes along to a new iPhone, with a transfer or an encrypted backup.
 * Logging out in the game takes it out.
 */
@objc(KeptLoginPlugin)
public class KeptLoginPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "KeptLoginPlugin"
    public let jsName = "KeptLogin"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "keep", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "forget", returnType: CAPPluginReturnPromise)
    ]

    /// The one item this is about.
    private let item: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        // (Not what players read. It stays as it is: with another one, saved logins aren't found.)
        kSecAttrService as String: "paper.irl",
        kSecAttrAccount as String: "login"
    ]

    /// The login, if there is one (`{}` if not).
    @objc func read(_ call: CAPPluginCall) {
        var query = item
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var found: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &found)
        if status == errSecSuccess, let data = found as? Data, let login = String(data: data, encoding: .utf8) {
            call.resolve(["login": login])
        } else if status == errSecSuccess || status == errSecItemNotFound {
            call.resolve([:])
        } else {
            refuse(call, status)
        }
    }

    /// Keeps this one, instead of the one before.
    @objc func keep(_ call: CAPPluginCall) {
        guard let login = call.getString("login"), !login.isEmpty else { return call.reject("There is no login to keep.") }
        let value: [String: Any] = [
            kSecValueData as String: Data(login.utf8),
            // (Not only while the phone is unlocked: iOS may open the app before that.)
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock
        ]
        var status = SecItemUpdate(item as CFDictionary, value as CFDictionary)
        if status == errSecItemNotFound {
            status = SecItemAdd(item.merging(value) { _, new in new } as CFDictionary, nil)
        }
        if status == errSecSuccess { call.resolve() } else { refuse(call, status) }
    }

    @objc func forget(_ call: CAPPluginCall) {
        let status = SecItemDelete(item as CFDictionary)
        if status == errSecSuccess || status == errSecItemNotFound { call.resolve() } else { refuse(call, status) }
    }

    private func refuse(_ call: CAPPluginCall, _ status: OSStatus) {
        let why = (SecCopyErrorMessageString(status, nil) as String?) ?? "no reason given"
        call.reject("The Keychain said no: \(why) (\(status))")
    }
}
