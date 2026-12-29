import Capacitor
import UIKit

/**
 * What the game's pages go by on this iPhone (client/src/native.ts): whether Settings > Accessibility >
 * Display & Text Size > Differentiate Without Color is on, and the language iOS shows this app in (the
 * same as in its permission questions; a player can pick one for the app alone in Settings). A page
 * can't see the first by itself. Both can only change outside the app, so the pages ask again when
 * it comes back.
 */
@objc(PhoneSettingsPlugin)
public class PhoneSettingsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PhoneSettingsPlugin"
    public let jsName = "PhoneSettings"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise)
    ]

    @objc func read(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            call.resolve([
                "withoutColor": UIAccessibility.shouldDifferentiateWithoutColor,
                "language": Bundle.main.preferredLocalizations.first ?? "en"
            ])
        }
    }
}
