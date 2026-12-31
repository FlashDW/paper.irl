import Foundation
import Capacitor
import CoreLocation
import UIKit
import UserNotifications

/**
 * Keeps a walk being drawn going while Paper.irl is in the background: the phone locked, or another
 * app open. The game's page stops running there, so this records where the player goes, and sends it
 * to the game's server itself as it goes (every 10 seconds or so), which draws it at once: other
 * players see the walk as it happens. What can't be sent yet (no signal) is kept and sent later, or
 * handed to the page when it is back (`take`), with what the uploads drew, for the page to count
 * (client/src/backgroundTrip.ts).
 *
 * It records only between the page's `start` (the player tapped Start drawing) and `stop` (Stop
 * drawing), and only while the app is in the background: on screen, the page has the location
 * itself, and sends it. iOS shows the app is using location (the blue indicator) all the while. It
 * stops by itself once the player hasn't moved for an hour, or after 10 hours. The player gets a
 * notification then, and when the app was closed while drawing, unless they turned that off
 * (`setNotices`): the phone's own, so it comes without a signal too. All the while, the lock screen
 * shows the drawing and its count (`showProgress`; DrawingOnLockScreen.swift).
 *
 * What it records is kept in a file until it is sent or the page takes it, so a walk survives iOS
 * closing the app. The player's login, for sending, is only kept in memory.
 */
@objc(BackgroundTripPlugin)
public class BackgroundTripPlugin: CAPPlugin, CAPBridgedPlugin, CLLocationManagerDelegate {
    public let identifier = "BackgroundTripPlugin"
    public let jsName = "BackgroundTrip"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "take", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "handOver", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setNotices", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "showProgress", returnType: CAPPluginReturnPromise)
    ]

    /// A fix is kept if it is at least this precise (metres; the server draws with ±40 m)...
    private static let worstAccuracy: CLLocationAccuracy = 100
    /// ...and this far (metres) and this long (seconds) from the last one kept, or this long after it
    /// (standing still: the server joins fixes up to 2 minutes apart).
    private static let minMove: CLLocationDistance = 8
    private static let minGap: TimeInterval = 3
    private static let keepAlive: TimeInterval = 30
    /// It stops by itself once every fix for this long has been within this of one spot (metres, plus
    /// the fix's own accuracy)...
    private static let stillFor: TimeInterval = 60 * 60
    private static let stillRadius: CLLocationDistance = 50
    /// ...after this long in the background, or with this many fixes waiting to be sent.
    private static let longest: TimeInterval = 10 * 60 * 60
    private static let mostFixes = 15_000

    /// What is new goes to the server this often (seconds)...
    private static let uploadEvery: TimeInterval = 10
    /// ...at most this many fixes at a time (the server takes up to 500)...
    private static let uploadBatch = 250
    /// ...the first time this long after going into the background (the page hands over what it
    /// hadn't sent first: see `handOver`)...
    private static let firstUploadAfter: TimeInterval = 3
    /// ...and after one fails, again after 5, 10, 20 and 40 seconds, then every minute.
    private static let retryFirst: TimeInterval = 5
    private static let retryMost: TimeInterval = 60
    /// An upload gives up after this long without an answer (seconds).
    private static let uploadTimeout: TimeInterval = 10

    /// While recording in the background, the notification for "closed" waits this far ahead (seconds),
    /// and is put off again this often. If the app is closed without a word (iOS needed the memory, or
    /// it crashed), nothing puts it off any more, and iOS shows it...
    private static let closedAfter: TimeInterval = 5 * 60
    private static let putOffEvery: TimeInterval = 60
    /// ...or this soon after the app is told it is being closed (the player swiped it away).
    private static let closedSoon: TimeInterval = 1

    private enum Keys {
        static let trip = "paperirl.backgroundTrip.trip"
        static let stopped = "paperirl.backgroundTrip.stopped"
        static let sent = "paperirl.backgroundTrip.sent"
    }

    /// The notifications: drawing stopped by itself, and the app was closed while drawing.
    private enum Notices {
        static let stopped = "paperirl.drawing.stopped"
        static let closed = "paperirl.drawing.closed"
        static let all = [stopped, closed]
    }

    private let defaults = UserDefaults.standard
    private var manager: CLLocationManager?
    /// The trip being recorded (the page's id for it), 0 for none.
    private var trip: Double = 0
    private var recording = false
    /// Why recording stopped by itself ("still", "time", "full" or "denied"), if it did.
    private var stopped: String?
    /// Recorded, not sent or taken yet, in the order they were taken: [latitude, longitude, accuracy
    /// in metres, time in ms since 1970].
    private var fixes: [[Double]] = []
    private var lastKept: CLLocation?
    /// Where the player has been within reach of since (for stopping once they stay put).
    private var stillSince: CLLocation?
    /// When the app last went into the background.
    private var backgroundSince: Date?
    private var file: URL?

    /// What the notification says when drawing stops, by the reason (`stopped`, or "closed" for the
    /// app having been closed), from the page. Empty: the player doesn't want any.
    private var noticeTitle = ""
    private var noticeTexts: [String: String] = [:]
    /// Puts off the one for "closed" while recording in the background.
    private var putOffTimer: Timer?
    private var nextPutOff = Date.distantPast

    /// The drawing on the lock screen, and what it says when drawing stops by itself, by the reason.
    private let lockScreen = DrawingOnLockScreen()
    private var lockScreenReasons: [String: String] = [:]

    // Sending to the server.
    /// Where to send fixes (the server's TRIP_UPLOAD_PATH), and the player's login: from `start`.
    private var uploadURL: URL?
    private var token: String?
    /// The last fix of the trip the server has (sent from here, or by the page: see `handOver`). Each
    /// upload starts with it, so the line goes on from it even if the server has lost the trip since.
    private var sent: [Double]?
    private var uploading = false
    private var failures = 0
    private var nextUpload = Date.distantPast
    /// The server turned down this trip's uploads (signed out, or the player has started another trip
    /// since): the page sends what's left when it is back.
    private var refused = false
    /// Changes with the trip, so the answer to an upload for an earlier one is ignored.
    private var generation = 0
    /// `take`s waiting for an upload under way to finish.
    private var takesWaiting: [CAPPluginCall] = []
    /// What the uploads drew (the server's answers), for the page to count: a JSON array a line.
    private var drawnFile: URL?
    private lazy var session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = Self.uploadTimeout
        config.timeoutIntervalForResource = Self.uploadTimeout * 1.5
        config.waitsForConnectivity = false
        return URLSession(configuration: config)
    }()

    override public func load() {
        file = Self.fileURL("background-trip.bin")
        drawnFile = Self.fileURL("background-drawn.jsonl")
        trip = defaults.double(forKey: Keys.trip)
        stopped = defaults.string(forKey: Keys.stopped)
        sent = Self.fixFrom(defaults.array(forKey: Keys.sent))
        fixes = readFixes()
        // (Opened again after it was closed: the page says so itself.)
        takeBackNotices()
        lockScreen.clearLeftovers()
        #if DEBUG
        lockScreen.showDemoIfAsked()
        #endif
        NotificationCenter.default.addObserver(self, selector: #selector(didEnterBackground),
                                               name: UIApplication.didEnterBackgroundNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(willEnterForeground),
                                               name: UIApplication.willEnterForegroundNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(willTerminate),
                                               name: UIApplication.willTerminateNotification, object: nil)
        for change in [UIApplication.willResignActiveNotification, UIApplication.didBecomeActiveNotification] {
            NotificationCenter.default.addObserver(self, selector: #selector(screenChanged), name: change, object: nil)
        }
    }

    deinit {
        putOffTimer?.invalidate()
        NotificationCenter.default.removeObserver(self)
    }

    /// Starts recording for trip `trip` (going on with it if it is the one already recorded), sending
    /// it to `url` as the player whose login is `token`.
    @objc func start(_ call: CAPPluginCall) {
        guard let id = call.getDouble("trip"), id > 0 else {
            call.reject("No trip given.")
            return
        }
        var url: URL?
        if let given = call.getString("url"), let parsed = URL(string: given),
           let scheme = parsed.scheme?.lowercased(), scheme == "https" || scheme == "http" {
            url = parsed
        }
        var token: String?
        if let given = call.getString("token"), !given.isEmpty { token = given }
        DispatchQueue.main.async {
            if id != self.trip {
                // A new trip: anything recorded for another one goes.
                self.clear()
                self.lockScreen.end()
                self.trip = id
                self.defaults.set(id, forKey: Keys.trip)
            }
            self.uploadURL = url
            self.token = token
            self.refused = false
            self.failures = 0
            self.nextUpload = .distantPast
            self.setStopped(nil)
            self.recording = true
            self.begin()
            // (The phone locked right after the tap on Start drawing.)
            if UIApplication.shared.applicationState == .background { self.keepPuttingOff() }
            call.resolve(["background": Self.backgroundModeOn])
        }
    }

    /// Stops recording, and forgets what was recorded and not sent.
    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.end()
            self.lockScreen.end()
            self.clear()
            self.trip = 0
            self.defaults.removeObject(forKey: Keys.trip)
            self.uploadURL = nil
            self.token = nil
            self.setStopped(nil)
            self.takeBackNotices()
            call.resolve()
        }
    }

    /**
     * What the notification says when drawing stops by itself: its `title`, and `texts` by reason
     * ("still", "time", "full", "denied", or "closed"). No texts: the player doesn't want one.
     */
    @objc func setNotices(_ call: CAPPluginCall) {
        let title = call.getString("title") ?? ""
        let texts = (call.getObject("texts") ?? [:]).compactMapValues { $0 as? String }
        DispatchQueue.main.async {
            self.noticeTitle = title
            self.noticeTexts = texts
            if texts.isEmpty { self.takeBackNotices() }
            call.resolve()
        }
    }

    /**
     * What the lock screen shows of trip `trip` while it is recorded: what the player has drawn
     * (`painted` pixels, `meters`, `loops`), the team's `color` (0xRRGGBB) and, in color-blind mode, the
     * `shape` of the `team`, the `locale` numbers are written in, the `words` on it, and the `reasons`
     * it gives when drawing stops by itself (as for `setNotices`).
     */
    @objc func showProgress(_ call: CAPPluginCall) {
        let words = call.getObject("words") ?? [:]
        func word(_ key: String) -> String { words[key] as? String ?? "" }
        let id = call.getDouble("trip") ?? 0
        let reasons = (call.getObject("reasons") ?? [:]).compactMapValues { $0 as? String }
        let now = DrawingNow(
            words: .init(title: word("title"), stopped: word("stopped"), closed: reasons["closed"] ?? "",
                         pixels: word("pixels"), distance: word("distance"), loops: word("loops")),
            color: call.getInt("color") ?? 0, shape: call.getString("shape"), locale: call.getString("locale") ?? "en-US",
            // (The page's id for a trip is when it started.)
            since: min(Date(), Date(timeIntervalSince1970: id / 1000)),
            painted: call.getInt("painted") ?? 0, meters: call.getDouble("meters") ?? 0, loops: call.getInt("loops") ?? 0)
        DispatchQueue.main.async {
            defer { call.resolve() }
            guard self.recording, id > 0, id == self.trip else { return }
            self.lockScreenReasons = reasons
            self.lockScreen.show(now, trip: id)
        }
    }

    /**
     * What was recorded and not sent since the last time, handed over (and no longer kept here), with
     * what the uploads drew meanwhile, the last fix the server has, the trip it was all for, whether
     * recording is still going, and why it stopped if it stopped by itself. (After an upload under way.)
     */
    @objc func take(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if self.uploading {
                self.takesWaiting.append(call)
            } else {
                self.answer(call)
            }
        }
    }

    /**
     * The page going into the background hands over the fixes of trip `trip` it couldn't send (no
     * signal), and the last one the server had from it (`last`): they are sent from here, first.
     */
    @objc func handOver(_ call: CAPPluginCall) {
        let id = call.getDouble("trip") ?? 0
        let given = (call.getArray("fixes") ?? []).compactMap { Self.fixFrom($0 as? JSObject) }
        let last = Self.fixFrom(call.getObject("last"))
        DispatchQueue.main.async {
            defer { call.resolve() }
            guard id > 0, id == self.trip else { return }
            if let last = last, last[3] > (self.sent?[3] ?? 0) { self.setSent(last) }
            let after = self.sent?[3] ?? 0
            let add = given.filter { $0[3] > after }
            guard !add.isEmpty || self.fixes.contains(where: { $0[3] <= after }) else { return }
            var merged: [[Double]] = []
            for fix in (self.fixes + add).filter({ $0[3] > after }).sorted(by: { $0[3] < $1[3] })
            where merged.last?[3] != fix[3] {
                merged.append(fix)
            }
            self.fixes = merged
            self.rewriteFile()
        }
    }

    private func answer(_ call: CAPPluginCall) {
        var result: [String: Any] = [
            "trip": trip,
            "recording": recording,
            "fixes": fixes.map { Self.fixObject($0) },
            "drawn": readDrawn()
        ]
        if let sent = sent { result["sent"] = Self.fixObject(sent) }
        if let reason = stopped { result["stopped"] = reason }
        fixes = []
        remove(file)
        remove(drawnFile)
        lockScreen.taken()
        call.resolve(result)
    }

    private func answerTakes() {
        let calls = takesWaiting
        takesWaiting = []
        for call in calls { answer(call) }
    }

    // MARK: - Recording

    /// The app has the background location mode (Info.plist): without it, iOS would stop the app
    /// for asking to record in the background.
    private static let backgroundModeOn: Bool = {
        let modes = Bundle.main.object(forInfoDictionaryKey: "UIBackgroundModes") as? [String] ?? []
        return modes.contains("location")
    }()

    private func begin() {
        let m = manager ?? CLLocationManager()
        if manager == nil {
            m.delegate = self
            m.activityType = .fitness
            m.desiredAccuracy = kCLLocationAccuracyBest
            m.distanceFilter = kCLDistanceFilterNone
            m.pausesLocationUpdatesAutomatically = false
            manager = m
        }
        if Self.backgroundModeOn {
            m.allowsBackgroundLocationUpdates = true
            m.showsBackgroundLocationIndicator = true
        }
        // (Started while the app is on screen, so with "While Using" permission it carries on in the
        // background.)
        m.startUpdatingLocation()
    }

    private func end() {
        recording = false
        if let m = manager {
            m.stopUpdatingLocation()
            if Self.backgroundModeOn { m.allowsBackgroundLocationUpdates = false }
        }
        lastKept = nil
        stillSince = nil
        stopPuttingOff()
    }

    private func stopBySelf(_ reason: String) {
        // (On screen, the page has the location itself, and says what is wrong with it.)
        if UIApplication.shared.applicationState == .background { tellStopped(reason) }
        end()
        // (Without location updates iOS soon stops the app: this gives it the moment that takes.)
        let time = BackgroundTime()
        time.start("Paper.irl lock screen")
        lockScreen.stopped(why: lockScreenReasons[reason] ?? "") { DispatchQueue.main.async { time.finish() } }
        setStopped(reason)
        // What is left goes now (the app soon stops running, without location updates).
        nextUpload = .distantPast
        uploadIfDue()
    }

    private func setStopped(_ reason: String?) {
        stopped = reason
        if let reason = reason {
            defaults.set(reason, forKey: Keys.stopped)
        } else {
            defaults.removeObject(forKey: Keys.stopped)
        }
    }

    @objc private func didEnterBackground() {
        backgroundSince = Date()
        lastKept = nil
        stillSince = nil
        nextUpload = max(nextUpload, Date().addingTimeInterval(Self.firstUploadAfter))
        if recording { keepPuttingOff() }
    }

    @objc private func willEnterForeground() {
        backgroundSince = nil
        stopPuttingOff()
        // (The page says why drawing stopped, if it did.)
        takeBackNotices()
    }

    @objc private func screenChanged() {
        lockScreen.screenChanged()
    }

    /// The app is being closed while drawing: the lock screen says so, and the notification comes once
    /// it is gone.
    @objc private func willTerminate() {
        guard recording else { return }
        let set = DispatchGroup()
        set.enter()
        notify(Notices.closed, reason: "closed", after: Self.closedSoon) { set.leave() }
        set.enter()
        lockScreen.closing { set.leave() }
        // (Nothing runs after this, so it waits for iOS to have taken both. The answers come on other
        // threads.)
        _ = set.wait(timeout: .now() + 1)
        recording = false
    }

    public func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        // On screen the page has the location itself.
        guard recording, UIApplication.shared.applicationState == .background else { return }
        if backgroundSince == nil { backgroundSince = Date() }
        for location in locations {
            keep(location)
            if !recording { break }
        }
        if recording, let since = backgroundSince, Date().timeIntervalSince(since) >= Self.longest {
            stopBySelf("time")
        }
        if recording, Date() >= nextPutOff { putOffClosed() }
        uploadIfDue()
    }

    public func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        if recording, (error as? CLError)?.code == .denied { stopBySelf("denied") }
    }

    public func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let status = manager.authorizationStatus
        if recording, status == .denied || status == .restricted { stopBySelf("denied") }
    }

    private func keep(_ location: CLLocation) {
        let accuracy = location.horizontalAccuracy
        guard accuracy >= 0, accuracy <= Self.worstAccuracy, CLLocationCoordinate2DIsValid(location.coordinate),
              abs(location.timestamp.timeIntervalSinceNow) < 120 else { return }
        if let last = lastKept {
            let gap = location.timestamp.timeIntervalSince(last.timestamp)
            guard gap > 0 else { return }
            let moved = location.distance(from: last)
            guard (moved >= Self.minMove && gap >= Self.minGap) || gap >= Self.keepAlive else { return }
        }
        lastKept = location
        let fix = [location.coordinate.latitude, location.coordinate.longitude, accuracy,
                   (location.timestamp.timeIntervalSince1970 * 1000).rounded()]
        guard fix[3] > (fixes.last?[3] ?? sent?[3] ?? 0) else { return }
        fixes.append(fix)
        append(fix)

        if let still = stillSince, location.distance(from: still) <= Self.stillRadius + accuracy {
            if location.timestamp.timeIntervalSince(still.timestamp) >= Self.stillFor {
                stopBySelf("still")
                return
            }
        } else {
            stillSince = location
        }
        if fixes.count >= Self.mostFixes { stopBySelf("full") }
    }

    // MARK: - The notification that drawing stopped

    /// Sets the notification `id` with the text for `reason`: now, or `delay` seconds from now. One
    /// set before under the same name goes. `done` runs once iOS has taken it, on any thread.
    private func notify(_ id: String, reason: String, after delay: TimeInterval? = nil, done: (() -> Void)? = nil) {
        guard let text = noticeTexts[reason], !text.isEmpty else {
            done?()
            return
        }
        let content = UNMutableNotificationContent()
        content.title = noticeTitle
        content.body = text
        content.sound = .default
        var trigger: UNNotificationTrigger?
        if let delay = delay { trigger = UNTimeIntervalNotificationTrigger(timeInterval: delay, repeats: false) }
        let request = UNNotificationRequest(identifier: id, content: content, trigger: trigger)
        UNUserNotificationCenter.current().add(request) { error in
            if let error = error { CAPLog.print("BackgroundTrip: couldn't set the notification: \(error)") }
            done?()
        }
    }

    /// Drawing stopped by itself in the background: says so at once.
    private func tellStopped(_ reason: String) {
        guard noticeTexts[reason] != nil else { return }
        // (Without location updates iOS soon stops the app: this gives it the moment it takes to set
        // this one, and to take back the one for "closed", see `end`.)
        let time = BackgroundTime()
        time.start("Paper.irl drawing stopped")
        notify(Notices.stopped, reason: reason)
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) { time.finish() }
    }

    /// Recording in the background: the notification for "closed" waits a few minutes ahead from now
    /// on, for as long as the app is there to put it off.
    private func keepPuttingOff() {
        // (Without the background mode iOS stops the app here, which isn't closing it.)
        guard Self.backgroundModeOn else { return }
        putOffTimer?.invalidate()
        putOffTimer = Timer.scheduledTimer(withTimeInterval: Self.putOffEvery, repeats: true) { [weak self] _ in
            self?.putOffClosed()
        }
        putOffClosed()
    }

    private func putOffClosed() {
        // (Not once the app is being closed: that has set it for right after, see `willTerminate`.)
        guard recording else { return }
        nextPutOff = Date().addingTimeInterval(Self.putOffEvery)
        // (One that came while iOS had the app asleep was wrong: it goes.)
        UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: [Notices.closed])
        notify(Notices.closed, reason: "closed", after: Self.closedAfter) { [weak self] in
            // (Back on screen, or stopped, just then: taken back once more, now that iOS has it.)
            DispatchQueue.main.async {
                if let self = self, self.putOffTimer == nil { self.stopPuttingOff() }
            }
        }
    }

    private func stopPuttingOff() {
        putOffTimer?.invalidate()
        putOffTimer = nil
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [Notices.closed])
    }

    /// The ones waiting, and the ones shown, go.
    private func takeBackNotices() {
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: Notices.all)
        center.removeDeliveredNotifications(withIdentifiers: Notices.all)
    }

    // MARK: - Sending

    /**
     * Sends the oldest fixes waiting to the server, when it is time to: while the app is in the
     * background (on screen, the page sends them), one upload at a time, every 10 seconds or so, at
     * once while there is a backlog, and less often while the server can't be reached.
     */
    private func uploadIfDue() {
        guard !uploading, !refused, !fixes.isEmpty, let url = uploadURL, let token = token,
              UIApplication.shared.applicationState == .background, Date() >= nextUpload else { return }
        let batch = Array(fixes.prefix(Self.uploadBatch))
        var sending = batch
        if let last = sent, last[3] < batch[0][3] { sending.insert(last, at: 0) }
        // (Each fix says how long ago it was taken: the server times it by its own clock.)
        let now = (Date().timeIntervalSince1970 * 1000).rounded()
        let out: [[String: Double]] = sending.map { f in
            ["lat": f[0], "lng": f[1], "accuracy": f[2], "age": max(0, now - f[3])]
        }
        let body: [String: Any] = ["trip": trip, "fixes": out]
        guard let data = try? JSONSerialization.data(withJSONObject: body) else { return }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.httpBody = data
        uploading = true
        let gen = generation
        send(request) { [weak self] data, response, error in
            self?.uploaded(batch, generation: gen, data: data, response: response, error: error)
        }
    }

    /// One request, with time to finish if the app stops getting location updates meanwhile. `done`
    /// runs on the main queue.
    private func send(_ request: URLRequest, done: @escaping (Data?, URLResponse?, Error?) -> Void) {
        let time = BackgroundTime()
        let task = session.dataTask(with: request) { data, response, error in
            DispatchQueue.main.async {
                done(data, response, error)
                time.finish()
            }
        }
        time.start("Paper.irl trip upload") { task.cancel() }
        task.resume()
    }

    private func uploaded(_ batch: [[Double]], generation gen: Int, data: Data?, response: URLResponse?, error: Error?) {
        uploading = false
        defer {
            // (A page waiting to take what's left gets it now; otherwise the next upload, if it's time.)
            if takesWaiting.isEmpty {
                uploadIfDue()
            } else {
                answerTakes()
            }
        }
        // (Stopped, or another trip started, meanwhile.)
        guard gen == generation else { return }
        let http = response as? HTTPURLResponse
        let status = error == nil ? (http?.statusCode ?? 0) : 0
        switch status {
        case 200:
            failures = 0
            if let data = data, let reply = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
               let drawn = reply["drawn"] as? [Any], !drawn.isEmpty {
                appendDrawn(drawn)
                lockScreen.add(drawn)
            }
            let times = Set(batch.map { $0[3] })
            fixes.removeAll { times.contains($0[3]) }
            rewriteFile()
            if let last = batch.last, last[3] > (sent?[3] ?? 0) { setSent(last) }
            nextUpload = fixes.count >= Self.uploadBatch ? .distantPast : Date().addingTimeInterval(Self.uploadEvery)
        case 400, 401, 403, 409:
            // Signed out, or the player has started another trip since: the page sends the rest.
            refused = true
        default:
            // No signal, or the server is busy or restarting: again in a while.
            failures += 1
            var wait = min(Self.retryMost, Self.retryFirst * pow(2.0, Double(failures - 1)))
            if status == 429 || status == 503, let header = http?.value(forHTTPHeaderField: "Retry-After"), let asked = Double(header) {
                wait = asked
            }
            nextUpload = Date().addingTimeInterval(min(max(wait, 1), Self.retryMost * 5))
        }
    }

    private func setSent(_ fix: [Double]) {
        sent = fix
        defaults.set(fix, forKey: Keys.sent)
    }

    // MARK: - The files

    /// 4 numbers a fix (see `fixes`), 8 bytes each.
    private static let fixSize = 4 * MemoryLayout<Double>.size
    /// (Written to with the phone locked: readable once it has been unlocked since it started.)
    private static let protection = FileProtectionType.completeUntilFirstUserAuthentication

    private static func fileURL(_ name: String) -> URL? {
        guard let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first else { return nil }
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent(name)
    }

    /// Adds `data` at the end of `file`.
    private func append(_ data: Data, to file: URL?) {
        guard let file = file else { return }
        if !FileManager.default.fileExists(atPath: file.path) {
            FileManager.default.createFile(atPath: file.path, contents: nil, attributes: [.protectionKey: Self.protection])
        }
        guard let handle = try? FileHandle(forWritingTo: file) else { return }
        defer { try? handle.close() }
        do {
            try handle.seekToEnd()
            try handle.write(contentsOf: data)
        } catch {
            CAPLog.print("BackgroundTrip: couldn't save to \(file.lastPathComponent): \(error)")
        }
    }

    private func append(_ fix: [Double]) {
        append(fix.withUnsafeBufferPointer { Data(buffer: $0) }, to: file)
    }

    /// The file holds `fixes` again (after some were sent, or handed over).
    private func rewriteFile() {
        guard let file = file else { return }
        guard !fixes.isEmpty else { return remove(file) }
        let data = fixes.flatMap { $0 }.withUnsafeBufferPointer { Data(buffer: $0) }
        do {
            try data.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        } catch {
            CAPLog.print("BackgroundTrip: couldn't save the fixes: \(error)")
        }
    }

    private func readFixes() -> [[Double]] {
        guard let file = file, let data = try? Data(contentsOf: file) else { return [] }
        var out: [[Double]] = []
        data.withUnsafeBytes { bytes in
            var offset = 0
            // (A fix cut short by the app closing mid-write is left out.)
            while offset + Self.fixSize <= bytes.count {
                let fix = (0..<4).map { bytes.loadUnaligned(fromByteOffset: offset + $0 * 8, as: Double.self) }
                if fix.allSatisfy({ $0.isFinite }) { out.append(fix) }
                offset += Self.fixSize
            }
        }
        return out
    }

    private func appendDrawn(_ drawn: [Any]) {
        guard JSONSerialization.isValidJSONObject(drawn), var line = try? JSONSerialization.data(withJSONObject: drawn) else { return }
        line.append(0x0A)
        append(line, to: drawnFile)
    }

    private func readDrawn() -> [Any] {
        guard let file = drawnFile, let data = try? Data(contentsOf: file) else { return [] }
        var out: [Any] = []
        // (A line cut short by the app closing mid-write is left out.)
        for line in data.split(separator: 0x0A) {
            if let steps = try? JSONSerialization.jsonObject(with: Data(line)) as? [Any] { out.append(contentsOf: steps) }
        }
        return out
    }

    private func remove(_ file: URL?) {
        guard let file = file else { return }
        try? FileManager.default.removeItem(at: file)
    }

    /// Forgets the trip's fixes, what was drawn of it, and the last fix the server has.
    private func clear() {
        generation += 1
        fixes = []
        remove(file)
        remove(drawnFile)
        sent = nil
        defaults.removeObject(forKey: Keys.sent)
        refused = false
        failures = 0
    }

    // MARK: - Fixes to and from the page

    private static func fixObject(_ f: [Double]) -> [String: Double] {
        ["lat": f[0], "lng": f[1], "accuracy": f[2], "t": f[3]]
    }

    private static func number(_ v: Any?) -> Double? {
        if let n = v as? NSNumber { return n.doubleValue }
        return v as? Double
    }

    /// A fix from the page ({ lat, lng, accuracy, t }), or as saved ([lat, lng, accuracy, t]), if it
    /// is a whole one.
    private static func fixFrom(_ raw: Any?) -> [Double]? {
        let values: [Double?]
        if let o = raw as? [String: Any] {
            values = [number(o["lat"]), number(o["lng"]), number(o["accuracy"]), number(o["t"])]
        } else if let a = raw as? [Any], a.count == 4 {
            values = a.map { number($0) }
        } else {
            return nil
        }
        let fix = values.compactMap { $0 }
        guard fix.count == 4, fix.allSatisfy({ $0.isFinite }), abs(fix[0]) <= 90, abs(fix[1]) <= 180,
              fix[2] >= 0, fix[3] > 0 else { return nil }
        return fix
    }
}

/// Something under way that should finish even if the app is about to stop running in the background
/// (an upload, say): the time iOS gives it, ended once.
private final class BackgroundTime {
    private var task: UIBackgroundTaskIdentifier = .invalid

    /// `late`: iOS gives it no more time.
    func start(_ name: String, late: @escaping () -> Void = {}) {
        task = UIApplication.shared.beginBackgroundTask(withName: name) {
            late()
            self.finish()
        }
    }

    func finish() {
        guard task != .invalid else { return }
        UIApplication.shared.endBackgroundTask(task)
        task = .invalid
    }
}
