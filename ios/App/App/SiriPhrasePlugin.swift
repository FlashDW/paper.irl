import Capacitor
import Intents
import IntentsUI

/**
 * "Start drawing" said to Siri without the game's name. What an app gives Siri by itself has to have its
 * name in it (StartDrawingPlugin.swift); a phrase the player adds doesn't. So the game's settings
 * (client/src/siriPhrase.ts) open Apple's own screen for that, with the words filled in. iOS keeps the
 * phrase, and hands the app what it stands for, an activity, when the player says it (SceneDelegate.swift).
 */
@objc(SiriPhrasePlugin)
public class SiriPhrasePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SiriPhrasePlugin"
    public let jsName = "SiriPhrase"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise)
    ]

    /// What the phrase stands for (NSUserActivityTypes in Info.plist has it too).
    static let activity = "io.github.flashdw.paperirl.start-drawing"

    /// Apple's screen is open for this call.
    private var setting: CAPPluginCall?

    /// The player's own phrase, if they have added one.
    @objc func read(_ call: CAPPluginCall) {
        Self.find { added, _ in call.resolve(Self.answer(added)) }
    }

    /// Opens Apple's screen: to add a phrase or, if there is one, to change or delete it. Once the player
    /// is done with it, it answers as `read` does.
    @objc func set(_ call: CAPPluginCall) {
        Self.find { added, _ in
            DispatchQueue.main.async {
                // (Tapped twice: the screen is there already.)
                guard let screen = self.bridge?.viewController, screen.presentedViewController == nil else {
                    return call.resolve(Self.answer(added))
                }
                self.setting = call
                screen.present(self.appleScreen(for: added), animated: true)
            }
        }
    }

    private func appleScreen(for added: INVoiceShortcut?) -> UIViewController {
        let screen: UIViewController
        if let added {
            let edit = INUIEditVoiceShortcutViewController(voiceShortcut: added)
            edit.delegate = self
            screen = edit
        } else {
            let activity = NSUserActivity(activityType: Self.activity)
            // (The words on the game's own button, in the language iOS has the app in.)
            let words = String(localized: "Start drawing")
            activity.title = words
            activity.suggestedInvocationPhrase = words
            activity.persistentIdentifier = Self.activity
            activity.isEligibleForPrediction = true
            let add = INUIAddVoiceShortcutViewController(shortcut: INShortcut(userActivity: activity))
            add.delegate = self
            screen = add
        }
        screen.modalPresentationStyle = .formSheet
        screen.presentationController?.delegate = self
        return screen
    }

    private static func find(_ then: @escaping (INVoiceShortcut?, Error?) -> Void) {
        INVoiceShortcutCenter.shared.getAllVoiceShortcuts { all, error in
            then(all?.first { $0.shortcut.userActivity?.activityType == activity }, error)
        }
    }

    private static func answer(_ added: INVoiceShortcut?) -> [String: Any] {
        added.map { ["phrase": $0.invocationPhrase] } ?? [:]
    }

    /// The player is done with Apple's screen (or it failed: then the page says how to do it by hand). If
    /// Apple's screen didn't say what the phrase is now, iOS is asked.
    private func done(_ screen: UIViewController?, now answer: [String: Any]? = nil, error: Error? = nil) {
        let call = setting
        setting = nil
        screen?.dismiss(animated: true)
        if let error {
            call?.reject(error.localizedDescription)
            return
        }
        if let answer {
            call?.resolve(answer)
            return
        }
        Self.find { added, _ in call?.resolve(Self.answer(added)) }
    }

    #if DEBUG
    /// For the check on GitHub's Macs (.github/workflows/ios.yml), which opens the app with
    /// `-SiriPhraseDemo YES`: Apple's screen, as if the player had tapped for it. Not in the app people get.
    override public func load() {
        guard UserDefaults.standard.bool(forKey: "SiriPhraseDemo") else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 5) {
            Self.find { added, error in
                CAPLog.print("[siri] phrase: \(added?.invocationPhrase ?? "none"), \(error.map { "error: \($0)" } ?? "no error")")
                DispatchQueue.main.async {
                    self.bridge?.viewController?.present(self.appleScreen(for: added), animated: true) { CAPLog.print("[siri] screen open") }
                }
            }
        }
    }
    #endif
}

extension SiriPhrasePlugin: INUIAddVoiceShortcutViewControllerDelegate, INUIEditVoiceShortcutViewControllerDelegate, UIAdaptivePresentationControllerDelegate {
    public func addVoiceShortcutViewController(_ controller: INUIAddVoiceShortcutViewController, didFinishWith voiceShortcut: INVoiceShortcut?, error: Error?) {
        done(controller, now: voiceShortcut.map(Self.answer), error: error)
    }

    public func addVoiceShortcutViewControllerDidCancel(_ controller: INUIAddVoiceShortcutViewController) {
        done(controller)
    }

    public func editVoiceShortcutViewController(_ controller: INUIEditVoiceShortcutViewController, didUpdate voiceShortcut: INVoiceShortcut?, error: Error?) {
        done(controller, now: voiceShortcut.map(Self.answer), error: error)
    }

    public func editVoiceShortcutViewController(_ controller: INUIEditVoiceShortcutViewController, didDeleteVoiceShortcutWithIdentifier deletedVoiceShortcutIdentifier: UUID) {
        done(controller, now: [:])
    }

    public func editVoiceShortcutViewControllerDidCancel(_ controller: INUIEditVoiceShortcutViewController) {
        done(controller)
    }

    /// Swiped away.
    public func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        done(nil)
    }
}
