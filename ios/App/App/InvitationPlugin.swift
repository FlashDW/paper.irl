import Capacitor
import UIKit

/**
 * A friend's invitation, without typing their username (client/src/invitation.ts). It gets here in two ways:
 * - Their link (paperirl.com/join/ and their username) opened the app, which iOS does once the app is
 *   installed (applinks in App.entitlements, and /.well-known/apple-app-site-association on the server).
 * - The App Store doesn't pass on where someone came from, so the page behind the link copies it, and
 *   the app can paste it. iOS asks the player first, so that only happens once they tap for it. Whether
 *   what they copied looks like a link at all can be told without reading it.
 */
@objc(InvitationPlugin)
public class InvitationPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "InvitationPlugin"
    public let jsName = "Invitation"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "linkCopied", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "paste", returnType: CAPPluginReturnPromise)
    ]

    override public func load() {
        // (The second one: from Safari's banner on that page.)
        for name in [Notification.Name.capacitorOpenUniversalLink, Notification.Name.capacitorOpenURL] {
            NotificationCenter.default.addObserver(self, selector: #selector(opened(_:)), name: name, object: nil)
        }
    }

    @objc private func opened(_ notification: Notification) {
        guard let about = notification.object as? [String: Any], let url = about["url"] as? URL else { return }
        // (Kept until the page listens: the link may be what started the app.)
        notifyListeners("opened", data: ["url": url.absoluteString], retainUntilConsumed: true)
    }

    /// Whether what was last copied is probably a link. This doesn't read it, so iOS doesn't ask.
    @objc func linkCopied(_ call: CAPPluginCall) {
        let link: Set<PartialKeyPath<UIPasteboard.DetectedValues>> = [\.probableWebURL]
        UIPasteboard.general.detectPatterns(for: link) { result in
            if case .success(let found) = result {
                call.resolve(["link": !found.isEmpty])
            } else {
                call.resolve(["link": false])
            }
        }
    }

    /// Reads it. iOS asks the player whether that's fine, and this waits for their answer (empty if not).
    @objc func paste(_ call: CAPPluginCall) {
        DispatchQueue.global(qos: .userInitiated).async {
            call.resolve(["text": UIPasteboard.general.string ?? ""])
        }
    }
}
