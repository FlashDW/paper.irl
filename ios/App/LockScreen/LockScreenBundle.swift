import ActivityKit
import SwiftUI
import WidgetKit

/**
 * The part of the app that iOS shows outside of it while the player draws (a Live Activity): a card on
 * the lock screen, and the pixels drawn so far beside the camera of the iPhones with a Dynamic Island.
 * Tapping any of it opens the app. The app starts it, keeps it up to date and ends it
 * (App/DrawingOnLockScreen.swift).
 */
@main
struct LockScreenBundle: WidgetBundle {
    var body: some Widget {
        DrawingActivity()
    }
}

struct DrawingActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: DrawingAttributes.self) { context in
            DrawingCard(now: context.state, silent: context.isStale).padding(DrawingCard.margins)
        } dynamicIsland: { context in
            let now = context.state
            let over = now.isOver(context.isStale)
            return DynamicIsland {
                // (Held down: the same as on the lock screen.)
                DynamicIslandExpandedRegion(.bottom) {
                    DrawingCard(now: now, silent: context.isStale, short: true)
                }
            } compactLeading: {
                TeamMark(now: now, size: 15).padding(.leading, 4)
            } compactTrailing: {
                Group {
                    if over {
                        Image(systemName: "pause.fill").accessibilityLabel(now.words.stopped)
                    } else {
                        Text(now.paintedShort)
                            .monospacedDigit()
                            .contentTransition(.numericText())
                            .accessibilityLabel("\(now.words.title), \(now.words.pixels): \(now.paintedText)")
                    }
                }
                .font(.subheadline.weight(.semibold))
                .padding(.trailing, 4)
            } minimal: {
                TeamMark(now: now, size: 15)
            }
            .keylineTint(now.teamColor)
        }
    }
}
