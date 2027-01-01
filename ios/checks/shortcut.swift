import Foundation

// What iOS will find in the built app for the Action button, Siri and the Shortcuts app
// (StartDrawingPlugin.swift): Xcode writes it into the app, and iOS reads it from there without opening
// the app. Run by .github/workflows/ios.yml:
//   swift ios/checks/shortcut.swift <path to App.app>
let app = Bundle(path: CommandLine.arguments[1])!
let file = app.bundleURL.appendingPathComponent("Metadata.appintents/extract.actionsdata")
guard let data = try? Data(contentsOf: file), let found = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
    print("WRONG the app has no shortcuts (\(file.lastPathComponent) isn't there, or isn't JSON)")
    exit(1)
}

/// Every text in it, however deep.
func texts(_ value: Any?) -> Set<String> {
    switch value {
    case let text as String: return [text]
    case let list as [Any]: return list.reduce(into: []) { $0.formUnion(texts($1)) }
    case let fields as [String: Any]: return texts(Array(fields.values))
    default: return []
    }
}
var wrong = false
func check(_ what: String, _ ok: Bool) {
    print("\(ok ? "ok   " : "WRONG") \(what)")
    if !ok { wrong = true }
}

let intent = "StartDrawingIntent"
let action = (found["actions"] as? [String: Any])?[intent] as? [String: Any]
let shortcuts = found["autoShortcuts"] as? [Any] ?? []
check("the app has the intent", action != nil)
check("it opens the app", (action?["openAppWhenRun"] as? NSNumber)?.boolValue == true)
check("it is the app's one shortcut", shortcuts.count == 1 && texts(shortcuts).contains(intent))

// In Spanish: its name, and each thing Siri listens for.
func spanish(_ name: String) -> [String: String] {
    app.url(forResource: name, withExtension: "strings", subdirectory: nil, localization: "es")
        .flatMap { NSDictionary(contentsOf: $0) as? [String: String] } ?? [:]
}
let phrases = spanish("AppShortcuts")
check("its name in Spanish: \(spanish("Localizable")["Start drawing"] ?? "none")", spanish("Localizable")["Start drawing"] != nil)
check("Siri listens in Spanish too: \(phrases.values.sorted().joined(separator: ", "))", !phrases.isEmpty)
for phrase in phrases.keys.sorted() { check("\"\(phrase)\" is one of the app's", texts(shortcuts).contains(phrase)) }

if let action = action, let text = try? JSONSerialization.data(withJSONObject: ["action": action, "shortcuts": shortcuts], options: [.prettyPrinted, .sortedKeys]) {
    print(String(decoding: text, as: UTF8.self))
}
exit(wrong ? 1 : 0)
