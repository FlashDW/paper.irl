import Capacitor
import StoreKit

/**
 * Apple's own "Enjoying paper.irl?" pop-up, with stars to tap (client/src/rating.ts says when; Apple
 * doesn't allow apps to make their own). iOS decides whether it really comes up: at most 3 times a
 * year, not for players who turned these off in Settings or rated the app already, and never in
 * TestFlight. It doesn't say what happened. (Builds run from Xcode, or in the simulator, always
 * show it.)
 */
@objc(RatingPlugin)
public class RatingPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RatingPlugin"
    public let jsName = "Rating"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "ask", returnType: CAPPluginReturnPromise)
    ]

    @objc func ask(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard let scene = self.bridge?.viewController?.view.window?.windowScene,
                  scene.activationState == .foregroundActive else { return call.reject("The app isn't on screen.") }
            AppStore.requestReview(in: scene)
            call.resolve()
        }
    }
}
