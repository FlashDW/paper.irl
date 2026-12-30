import Capacitor
import Foundation
import UserNotifications

/**
 * A reminder to go out and draw, at a time the player picked (client/src/reminder.ts): a notification
 * this iPhone shows by itself, so it comes with the app closed, and without a signal too. There is one
 * at most: setting another replaces it. (The page asks for permission to send notifications first.)
 */
@objc(ReminderPlugin)
public class ReminderPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ReminderPlugin"
    public let jsName = "Reminder"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise)
    ]

    private static let id = "paperirl.reminder"

    /// `at`: when (milliseconds since 1970); `title` and `body`: what it says.
    @objc func set(_ call: CAPPluginCall) {
        guard let at = call.getDouble("at"), let title = call.getString("title"), let body = call.getString("body") else {
            return call.reject("A reminder needs a time and a text.")
        }
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = .default
        let wait = max(1, Date(timeIntervalSince1970: at / 1000).timeIntervalSinceNow)
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: wait, repeats: false)
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: Self.id, content: content, trigger: trigger)) { error in
            if let error = error { call.reject(error.localizedDescription) } else { call.resolve() }
        }
    }

    /// Takes it back, also if it has come already.
    @objc func cancel(_ call: CAPPluginCall) {
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: [Self.id])
        center.removeDeliveredNotifications(withIdentifiers: [Self.id])
        call.resolve()
    }
}
