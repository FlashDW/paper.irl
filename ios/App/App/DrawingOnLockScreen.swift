import ActivityKit
import Capacitor
import UIKit

/**
 * The drawing under way on the lock screen, and beside the camera of the iPhones that have a Dynamic
 * Island (a Live Activity; what it looks like: LockScreen/). BackgroundTripPlugin.swift says what to
 * show.
 *
 * The game's page counts while the app is on screen, and says so (`show`). In the background it stands
 * still: then what the uploads drew is added here (`add`), until the page has taken it (`taken`).
 *
 * iOS only lets an app start one while it is on screen, and takes it away after 8 hours. A player can
 * swipe it away (it stays away for that drawing), or turn them off in Settings: drawing goes on just
 * the same. All of this runs on the main thread.
 */
final class DrawingOnLockScreen {
    /// If nothing comes from the app for this long (seconds), iOS has closed it, and the card says so...
    private static let silentAfter: TimeInterval = 5 * 60
    /// ...so it hears this often that the app is still there.
    private static let refreshEvery: TimeInterval = 60
    /// New counts go to it at most this often.
    private static let atMostEvery: TimeInterval = 5
    /// Closed by the player: the card goes once the drawing can't be carried on any more
    /// (RESUME_MAX_MS in client/src/trip.ts).
    private static let closedFor: TimeInterval = 30 * 60

    private var activity: Activity<DrawingAttributes>?
    /// The trip shown (the page's id for it), 0 for none.
    private var trip: Double = 0
    /// What the page last said...
    private var page: DrawingNow?
    /// ...and what the uploads have drawn that the page hasn't counted yet.
    private var painted = 0
    private var meters = 0.0
    private var loops = 0
    /// What the card shows, and since when.
    private var shown: DrawingNow?
    private var shownAt = Date.distantPast
    private var refreshTimer: Timer?
    private var soonTimer: Timer?
    /// What iOS was last asked to do: one thing at a time, in order.
    private var last: Task<Void, Never>?

    /// The app was just opened: cards of an earlier time it ran go (the page offers to carry on).
    func clearLeftovers() {
        for old in Activity<DrawingAttributes>.activities { dismiss(old) }
    }

    /// The page's count for trip `trip`.
    func show(_ now: DrawingNow, trip: Double) {
        if trip != self.trip { end() }
        self.trip = trip
        page = now
        if refreshTimer == nil {
            refreshTimer = Timer.scheduledTimer(withTimeInterval: Self.refreshEvery, repeats: true) { [weak self] _ in self?.update() }
        }
        startIfNeeded()
        updateSoon()
    }

    /// What an upload drew (the server's answer: DrawnStep in shared/protocol.ts), counted the way the
    /// page does (`addSteps` in client/src/trip.ts).
    func add(_ drawn: [Any]) {
        for case let step as [String: Any] in drawn {
            func number(_ key: String) -> Double { (step[key] as? NSNumber)?.doubleValue ?? 0 }
            painted += Int(number("painted"))
            meters += number("meters")
            // (Big ones, filled in later, count once the page hears they are done.)
            let big = step["bigLoops"] == nil ? (number("filling") > 0 ? 1 : 0) : number("bigLoops")
            if number("filled") > 0 { loops += Int(max(0, number("loops") - big)) }
        }
        updateSoon()
    }

    /// The page takes what the uploads drew: from here on it is in its count.
    func taken() {
        page = counted
        (painted, meters, loops) = (0, 0, 0)
    }

    /// The app is leaving the screen, or is back on it.
    func screenChanged() {
        guard page != nil else { return }
        startIfNeeded()
        update()
    }

    /// Drawing stopped by itself: the card says `why`, until the player opens the app (or for 4 hours).
    /// `done` runs once iOS has it, on any thread.
    func stopped(why: String, done: @escaping () -> Void) {
        finish(why: why, keep: .default, done: done)
    }

    /// The app is being closed while drawing: the card says so. `done` runs once iOS has it, on any thread.
    func closing(done: @escaping () -> Void) {
        finish(why: page?.words.closed ?? "", keep: .after(Date().addingTimeInterval(Self.closedFor)), done: done)
    }

    /// Drawing is over: the card goes at once.
    func end() {
        forget()
        if let old = activity { dismiss(old) }
        activity = nil
    }

    // MARK: -

    /// The page's count, with what the uploads have drawn since.
    private var counted: DrawingNow? {
        guard var now = page else { return nil }
        now.painted += painted
        now.meters += meters
        now.loops += loops
        return now
    }

    private func content(_ now: DrawingNow) -> ActivityContent<DrawingNow> {
        ActivityContent(state: now, staleDate: now.ended == nil ? Date().addingTimeInterval(Self.silentAfter) : nil)
    }

    private func startIfNeeded() {
        // (iOS ended it, after 8 hours: a new one takes over. Swiped away, it stays away.)
        if let old = activity {
            guard old.activityState == .ended else { return }
            dismiss(old)
            activity = nil
        }
        guard let now = counted, UIApplication.shared.applicationState != .background,
              ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        do {
            activity = try Activity.request(attributes: DrawingAttributes(trip: trip), content: content(now))
            (shown, shownAt) = (now, Date())
            CAPLog.print("[lock screen] started")
        } catch {
            CAPLog.print("[lock screen] couldn't start: \(error)")
        }
    }

    /// Shows the counts as they are now, and that the app is still there.
    private func update() {
        soonTimer?.invalidate()
        soonTimer = nil
        guard let activity = activity, let now = counted else { return }
        (shown, shownAt) = (now, Date())
        let latest = content(now)
        next { await activity.update(latest) }
    }

    /// The same if they have changed: at once, or a few seconds after the last time.
    private func updateSoon() {
        guard soonTimer == nil, activity != nil, counted != shown else { return }
        let wait = shownAt.addingTimeInterval(Self.atMostEvery).timeIntervalSinceNow
        guard wait > 0 else { return update() }
        soonTimer = Timer.scheduledTimer(withTimeInterval: wait, repeats: false) { [weak self] _ in self?.update() }
    }

    private func finish(why: String, keep: ActivityUIDismissalPolicy, done: @escaping () -> Void) {
        let now = counted
        forget()
        guard let activity = activity, var now = now else { return done() }
        now.ended = DrawingNow.Ended(at: Date(), why: why)
        let latest = content(now)
        next {
            await activity.end(latest, dismissalPolicy: keep)
            done()
        }
    }

    private func forget() {
        refreshTimer?.invalidate()
        refreshTimer = nil
        soonTimer?.invalidate()
        soonTimer = nil
        trip = 0
        page = nil
        shown = nil
        (painted, meters, loops) = (0, 0, 0)
    }

    private func dismiss(_ old: Activity<DrawingAttributes>) {
        next { await old.end(nil, dismissalPolicy: .immediate) }
    }

    private func next(_ work: @escaping () async -> Void) {
        last = Task.detached { [last] in
            await last?.value
            await work()
        }
    }
}

#if DEBUG
extension DrawingOnLockScreen {
    /// For the check on GitHub's Macs (.github/workflows/ios.yml), which opens the app with
    /// `-LockScreenDemo YES`: a made-up drawing, without the page or the server. Not in the app people get.
    func showDemoIfAsked() {
        guard UserDefaults.standard.bool(forKey: "LockScreenDemo") else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) {
            let since = Date().addingTimeInterval(-754)
            let words = DrawingNow.Words(title: "Drawing · Team Green", stopped: "Drawing stopped", closed: "Paper.irl was closed. Open it to keep drawing.",
                                         pixels: "Pixels", distance: "Distance", loops: "Loops")
            self.show(DrawingNow(words: words, color: 0x2e9d48, shape: nil, locale: "en-US", since: since, painted: 1204, meters: 1180, loops: 1),
                      trip: since.timeIntervalSince1970 * 1000)
            self.add([["painted": 80, "meters": 64, "loops": 1, "filled": 71]])
        }
    }
}
#endif
