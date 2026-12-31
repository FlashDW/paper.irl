import Foundation

/**
 * The drawing under way, as the lock screen shows it (DrawingCard.swift): all it needs, words included,
 * so that it is in the language and the colors the game is in. The app keeps it up to date
 * (App/DrawingOnLockScreen.swift). It says nothing about where the player is.
 *
 * (iOS takes at most 4 KB of it.)
 */
struct DrawingNow: Codable, Hashable {
    /// The words on it, from the game's page (`LOCK_SCREEN` in client/src/trip.ts).
    struct Words: Codable, Hashable {
        /// "Drawing · Team Green".
        var title: String
        /// "Drawing stopped".
        var stopped: String
        /// What to do when Paper.irl was closed while drawing.
        var closed: String
        /// What the numbers are.
        var pixels: String
        var distance: String
        var loops: String
    }

    /// That it is over, and why.
    struct Ended: Codable, Hashable {
        var at: Date
        var why: String
    }

    var words: Words
    /// The team's color, as the game shows it (0xRRGGBB).
    var color: Int
    /// In color-blind mode, the team whose shape to show ("red", "blue", "green" or "yellow").
    var shape: String?
    /// How numbers are written ("en-US").
    var locale: String
    /// When the player tapped Start drawing.
    var since: Date
    /// What they have drawn since: pixels, metres, and loops that took something.
    var painted: Int
    var meters: Double
    var loops: Int
    var ended: Ended?

    private var writing: Locale { Locale(identifier: locale) }

    /// "1,284".
    var paintedText: String { painted.formatted(.number.locale(writing)) }
    /// The same where there is little room: "13K".
    var paintedShort: String { painted < 10_000 ? paintedText : painted.formatted(.number.notation(.compactName).locale(writing)) }
    /// "800 m", "12.5 km" (the same as `formatDistance` in shared/levels.ts).
    var distanceText: String {
        guard meters >= 1000 else { return "\(Int(meters)) m" }
        let km = (meters / 100).rounded(.down) / 10
        return "\(km.formatted(.number.precision(.fractionLength(0...1)).locale(writing))) km"
    }
    var loopsText: String { loops.formatted(.number.locale(writing)) }
}
