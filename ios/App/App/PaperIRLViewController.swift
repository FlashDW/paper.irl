import UIKit
import Capacitor

/// The app's screen: Capacitor's, with the app's own plugins added (the npm ones register themselves).
class PaperIRLViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(BackgroundTripPlugin())
        bridge?.registerPluginInstance(SignInPlugin())
        bridge?.registerPluginInstance(RatingPlugin())
        bridge?.registerPluginInstance(ShareSheetPlugin())
        bridge?.registerPluginInstance(PhoneSettingsPlugin())
        bridge?.registerPluginInstance(KeptLoginPlugin())
        bridge?.registerPluginInstance(ReminderPlugin())
        bridge?.registerPluginInstance(InvitationPlugin())
        bridge?.registerPluginInstance(ContactFriendsPlugin())
        bridge?.registerPluginInstance(StartDrawingPlugin())
        bridge?.registerPluginInstance(SiriPhrasePlugin())
    }
}
