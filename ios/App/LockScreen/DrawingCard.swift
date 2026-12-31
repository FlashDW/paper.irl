import SwiftUI

/**
 * What the lock screen shows while the player draws: their team, how long it has been, and what they
 * have drawn. Once drawing has stopped by itself, why. (Not a word about iOS's Live Activities here, so
 * ios/checks/lockscreen.swift can make pictures of it on a Mac: those are in LockScreenBundle.swift.)
 */
struct DrawingCard: View {
    let now: DrawingNow
    /// Nothing has come from the app for a while: iOS closed it.
    var silent = false
    /// In the Dynamic Island there's less room: once it's over, why comes instead of the numbers.
    var short = false

    /// The room around it on the lock screen.
    static let margins = EdgeInsets(top: 14, leading: 16, bottom: 14, trailing: 16)

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                TeamMark(now: now, size: 17)
                Text(now.isOver(silent) ? now.words.stopped : now.words.title)
                    .font(.card(.headline))
                    .lineLimit(1)
                    .minimumScaleFactor(0.75)
                Spacer(minLength: 8)
                if !silent || now.ended != nil {
                    Stopwatch(now: now).font(.card(.headline)).foregroundStyle(.secondary)
                }
            }
            if let why = now.why(silent) {
                Text(why)
                    .font(.card(.subheadline))
                    .foregroundStyle(.secondary)
                    .lineLimit(2)
                    .minimumScaleFactor(0.75)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if !short || !now.isOver(silent) { Counts(now: now, small: now.isOver(silent)) }
        }
        // (iOS cuts off what is taller than 160 points.)
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
    }
}

extension DrawingNow {
    func isOver(_ silent: Bool) -> Bool { ended != nil || silent }
    func why(_ silent: Bool) -> String? { ended?.why ?? (silent ? words.closed : nil) }
}

extension Font {
    /// The iPhone's own sizes of text, which go by the player's settings.
    static func card(_ style: Font.TextStyle, design: Font.Design = .default) -> Font {
        #if os(macOS)
        // (For the pictures ios/checks/lockscreen.swift makes: a Mac's own are smaller.)
        let points: [Font.TextStyle: CGFloat] = [.title2: 22, .headline: 17, .subheadline: 15, .caption: 12]
        return .system(size: (points[style] ?? 17) * macTextScale, weight: style == .headline ? .semibold : .regular, design: design)
        #else
        return .system(style, design: design)
        #endif
    }
}
#if os(macOS)
/// How much bigger than usual the text in the pictures is.
var macTextScale: CGFloat = 1
#endif

/// The three numbers of the bar in the game: pixels, distance, loops.
struct Counts: View {
    let now: DrawingNow
    /// Smaller, to make room for why drawing stopped.
    let small: Bool

    var body: some View {
        HStack(alignment: .lastTextBaseline, spacing: 12) {
            count(now.paintedText, now.words.pixels)
            count(now.distanceText, now.words.distance)
            count(now.loopsText, now.words.loops)
        }
    }

    private func count(_ value: String, _ what: String) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(value)
                .font(.card(small ? .headline : .title2, design: .rounded).weight(.bold))
                .monospacedDigit()
                .contentTransition(.numericText())
            Text(what)
                .font(.card(.caption))
                .foregroundStyle(.secondary)
        }
        .lineLimit(1)
        .minimumScaleFactor(0.6)
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

/// How long the player has been drawing. It runs by itself, and stands still once drawing has stopped.
struct Stopwatch: View {
    let now: DrawingNow

    var body: some View {
        // (As wide as the longest time, or iOS gives it all the room there is.)
        Text("00:00:00")
            .hidden()
            .overlay(alignment: .trailing) {
                Text(timerInterval: now.since...now.since.addingTimeInterval(24 * 60 * 60),
                     pauseTime: now.ended.map { max($0.at, now.since) }, countsDown: false)
                    .multilineTextAlignment(.trailing)
            }
            .monospacedDigit()
            .lineLimit(1)
    }
}

/// The team: a pixel in its color or, in color-blind mode, its shape.
struct TeamMark: View {
    let now: DrawingNow
    let size: CGFloat

    var body: some View {
        Group {
            if let team = now.shape {
                TeamShape(team: team)
                    .fill(color)
                    // (An edge, so that the dark ones show on black, and the light ones on white.)
                    .overlay(TeamShape(team: team).stroke(Color.primary.opacity(0.55), lineWidth: size / 17))
            } else {
                RoundedRectangle(cornerRadius: size * 0.28, style: .continuous).fill(color)
            }
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }

    private var color: Color { now.teamColor }
}

extension DrawingNow {
    var teamColor: Color {
        Color(red: Double((color >> 16) & 255) / 255, green: Double((color >> 8) & 255) / 255, blue: Double(color & 255) / 255)
    }
}

/// Each team's shape, as in the game's lists (SHAPES in client/src/icons.tsx, on a square of 12 by 12).
struct TeamShape: Shape {
    let team: String

    func path(in rect: CGRect) -> Path {
        let side = min(rect.width, rect.height) / 12
        func point(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
            CGPoint(x: rect.midX + (x - 6) * side, y: rect.midY + (y - 6) * side)
        }
        var path = Path()
        switch team {
        case "red": path.addLines([point(6, 1.2), point(11, 10.4), point(1, 10.4)])
        case "yellow": path.addLines([point(6, 0.4), point(11.6, 6), point(6, 11.6), point(0.4, 6)])
        case "green":
            path.addEllipse(in: CGRect(origin: point(1.2, 1.2), size: CGSize(width: 9.6 * side, height: 9.6 * side)))
        default: path.addRect(CGRect(origin: point(1.7, 1.7), size: CGSize(width: 8.6 * side, height: 8.6 * side)))
        }
        path.closeSubpath()
        return path
    }
}
