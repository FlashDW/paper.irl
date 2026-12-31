import Capacitor
import Contacts

/**
 * The iPhone's contacts, to find friends who play (client/src/contacts.ts). They are only read once the
 * player has turned that on, and iOS asks them first. The page gets names and email addresses, and
 * nothing else; what it sends to the server has no names, and codes in place of the addresses.
 */
@objc(ContactFriendsPlugin)
public class ContactFriendsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ContactFriendsPlugin"
    public let jsName = "ContactFriends"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "access", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ask", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise)
    ]

    /// What the player lets the app see: "all" of them, "some" (iOS 18 lets them pick), "no", or "ask" (not asked yet).
    private var allowed: String {
        let status = CNContactStore.authorizationStatus(for: .contacts)
        if #available(iOS 18.0, *), status == .limited { return "some" }
        switch status {
        case .authorized: return "all"
        case .notDetermined: return "ask"
        default: return "no"
        }
    }

    @objc func access(_ call: CAPPluginCall) {
        call.resolve(["access": allowed])
    }

    /// iOS asks the player, the first time only. This waits for the answer.
    @objc func ask(_ call: CAPPluginCall) {
        CNContactStore().requestAccess(for: .contacts) { _, _ in
            call.resolve(["access": self.allowed])
        }
    }

    /// The contacts with an email address: names and addresses.
    @objc func read(_ call: CAPPluginCall) {
        DispatchQueue.global(qos: .userInitiated).async {
            let wanted: [CNKeyDescriptor] = [
                CNContactFormatter.descriptorForRequiredKeys(for: .fullName),
                CNContactEmailAddressesKey as CNKeyDescriptor
            ]
            var people: [[String: Any]] = []
            do {
                try CNContactStore().enumerateContacts(with: CNContactFetchRequest(keysToFetch: wanted)) { contact, _ in
                    let emails = contact.emailAddresses.map { $0.value as String }
                    if emails.isEmpty { return }
                    people.append(["name": CNContactFormatter.string(from: contact, style: .fullName) ?? "", "emails": emails])
                }
                call.resolve(["people": people])
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }
}
