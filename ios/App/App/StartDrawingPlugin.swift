import AppIntents
import Capacitor

/**
 * "Start drawing" outside the app: for the Action button (Settings > Action Button > Shortcut), Siri, and
 * the Shortcuts app. iOS finds it by itself once the app is installed. It opens Paper.irl, and the game's
 * page starts the drawing as its own button does (client/src/startShortcut.ts).
 *
 * In Spanish: es.lproj/Localizable.strings, and AppShortcuts.strings for what Siri listens for.
 */
struct StartDrawingIntent: AppIntent {
    static let title: LocalizedStringResource = "Start drawing"
    static let description = IntentDescription("Opens Paper.irl and starts drawing where you go.")

    /// The app comes on screen first (iOS asks to unlock the phone for that): up to iOS 18...
    static let openAppWhenRun = true
    /// ...and from iOS 26 on.
    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .foreground(.immediate) }

    @MainActor
    func perform() async throws -> some IntentResult {
        StartDrawingAsk.ask()
        return .result()
    }
}

struct PaperIRLShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: StartDrawingIntent(),
            phrases: [
                "Start drawing in \(.applicationName)",
                "Start drawing with \(.applicationName)",
                "Draw in \(.applicationName)"
            ],
            shortTitle: "Start drawing",
            systemImageName: "scribble.variable"
        )
    }
}

/// That it was asked for, until the page has taken it: it may be what opened the app, before there is a
/// page. All on the main thread.
enum StartDrawingAsk {
    static let asked = Notification.Name("PaperIRLStartDrawingAsked")
    /// (Not taken by then, e.g. as the page couldn't load: starting would come as a surprise.)
    private static let lasts: TimeInterval = 60
    private static var at: Date?

    static func ask() {
        at = Date()
        NotificationCenter.default.post(name: asked, object: nil)
    }

    /// Whether it was asked for (then it no longer is).
    static func take() -> Bool {
        defer { at = nil }
        guard let at = at else { return false }
        return Date().timeIntervalSince(at) < lasts
    }
}

/// Tells the page: `asked` when it happens, and the page then takes it, as it does when it has loaded.
@objc(StartDrawingPlugin)
public class StartDrawingPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "StartDrawingPlugin"
    public let jsName = "StartDrawing"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "take", returnType: CAPPluginReturnPromise)
    ]

    override public func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(asked), name: StartDrawingAsk.asked, object: nil)
        #if DEBUG
        // For the check on GitHub's Macs (.github/workflows/ios.yml), which opens the app with
        // `-StartDrawingDemo YES`: as if the Action button had opened it. Not in the app people get.
        if UserDefaults.standard.bool(forKey: "StartDrawingDemo") {
            Task { _ = try? await StartDrawingIntent().perform() }
        }
        #endif
    }

    @objc private func asked() {
        notifyListeners("asked", data: [:])
    }

    @objc func take(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            call.resolve(["asked": StartDrawingAsk.take()])
        }
    }
}
