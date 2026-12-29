import Foundation

// The languages the built app says it has, and the one iOS then shows it in on a few kinds of iPhones.
// The game's pages go by that too (PhoneSettingsPlugin.swift). Run by .github/workflows/ios.yml:
//   swift ios/checks/languages.swift <path to App.app>
let app = Bundle(path: CommandLine.arguments[1])!
let main = app.developmentLocalization ?? "none"
// (One with a folder of its own that Info.plist lists as well comes twice.)
let languages = [main] + Set(app.localizations).subtracting(["Base", main]).sorted()
print("The app has: \(languages.joined(separator: ", ")) (all: \(app.localizations.joined(separator: ", ")))")

/// The languages in an iPhone's settings, the first one first, and what the app should be in.
let phones: [([String], String)] = [
    (["en-US"], "en"), (["en-GB", "es-ES"], "en"), (["es-MX"], "es"), (["es-419", "en-US"], "es"), (["es-ES"], "es"),
    (["ca-ES", "es-ES", "en-GB"], "es"), (["fr-FR", "en-FR"], "en"), (["ja-JP"], "en")
]
var wrong = languages != ["en", "es"]
for (settings, expected) in phones {
    let got = Bundle.preferredLocalizations(from: languages, forPreferences: settings).first ?? "none"
    if got != expected { wrong = true }
    print("\(got == expected ? "ok  " : "WRONG") \(settings.joined(separator: ", ")): \(got)")
}
for key in ["NSLocationWhenInUseUsageDescription", "NSLocationAlwaysAndWhenInUseUsageDescription", "NSPhotoLibraryAddUsageDescription"] {
    let english = app.object(forInfoDictionaryKey: key) as? String ?? ""
    let file = app.url(forResource: "InfoPlist", withExtension: "strings", subdirectory: nil, localization: "es")
    let spanish = file.flatMap { NSDictionary(contentsOf: $0)?[key] as? String } ?? ""
    if english.isEmpty || spanish.isEmpty || english == spanish { wrong = true }
    print("\(key): \(spanish.isEmpty ? "NOT IN SPANISH" : String(spanish.prefix(60)))…")
}
exit(wrong ? 1 : 0)
