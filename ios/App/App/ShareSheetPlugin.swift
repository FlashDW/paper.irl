import Capacitor
import LinkPresentation
import UIKit

/**
 * Apple's share sheet (`share` in client/src/native.ts), for a picture of what the player drew or a
 * text that invites a friend. It goes from their phone to the app they pick there, and nowhere else.
 */
@objc(ShareSheetPlugin)
public class ShareSheetPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ShareSheetPlugin"
    public let jsName = "ShareSheet"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise)
    ]

    /// Shares `image` (a PNG, in base64) or `text`, which the sheet calls `title`. Once they are done with
    /// the sheet, it answers whether it was `shared` (sent, copied or saved).
    @objc func share(_ call: CAPPluginCall) {
        let title = call.getString("title") ?? "paper.irl"
        let picture = call.getString("image").flatMap { Data(base64Encoded: $0) }.flatMap { UIImage(data: $0) }
        let content: Any
        if let picture {
            content = picture
        } else if let text = call.getString("text") {
            content = text
        } else {
            return call.reject("There is nothing to share.")
        }
        Task { @MainActor in
            // (Tapped twice: the sheet is there already.)
            guard let screen = self.bridge?.viewController, screen.presentedViewController == nil else {
                return call.resolve(["shared": false])
            }
            let item = SharedItem(content, title: title, icon: picture ?? Self.appIcon)
            let sheet = UIActivityViewController(activityItems: [item], applicationActivities: nil)
            var answered = false
            let answer = { (shared: Bool) in
                guard !answered else { return }
                answered = true
                call.resolve(["shared": shared])
            }
            sheet.completionWithItemsHandler = { [weak sheet] activity, shared, _, _ in
                if shared || activity == nil { return answer(shared) }
                // Backing out of the app they picked, they are at the sheet again: not done, unless it is
                // closing too.
                DispatchQueue.main.asyncAfter(deadline: .now() + 1) {
                    if sheet?.presentingViewController == nil { answer(false) }
                }
            }
            // (Where it comes up as a bubble, as on a Mac, that has to point at something.)
            sheet.popoverPresentationController?.sourceView = screen.view
            sheet.popoverPresentationController?.sourceRect = CGRect(x: screen.view.bounds.midX, y: screen.view.bounds.maxY - 120, width: 0, height: 0)
            if title == "save", let picture {
                UIImageWriteToSavedPhotosAlbum(picture, nil, nil, nil)
                print("[share] save: asked to add it to the photos")
                return
            }
            screen.present(sheet, animated: true) {
                print("[share] \(title): open")
                DispatchQueue.main.asyncAfter(deadline: .now() + 20) {
                    sheet.dismiss(animated: true) { answer(false) }
                }
            }
        }
    }

    // (Only on this throwaway branch: opens the sheet by itself, whatever the page does, to look at it.)
    override public func load() {
        let size = CGSize(width: 1080, height: 1350)
        let picture = UIGraphicsImageRenderer(size: size).pngData { c in
            UIColor.white.setFill()
            c.fill(CGRect(origin: .zero, size: size))
            UIColor.systemBlue.setFill()
            c.fill(CGRect(x: 240, y: 300, width: 600, height: 500))
        }
        let invitation = "Join my team on paper.irl, the game where you color in the real world by moving around it! When you sign up, enter my username (wren) and we both get 100 XP.\nhttps://apps.apple.com/app/paper-irl/id6850892519"
        DispatchQueue.main.asyncAfter(deadline: .now() + 12) {
            self.ask("Nothing", [:]) {
                self.ask("Join my team on paper.irl", ["text": invitation]) {
                    self.ask("save", ["image": picture.base64EncodedString()]) {}
                }
            }
        }
    }

    private func ask(_ title: String, _ what: [String: Any], then: @escaping () -> Void) {
        var options = what
        options["title"] = title
        let call = CAPPluginCall(callbackId: "test", methodName: "share", options: JSTypes.coerceDictionaryToJSObject(options) ?? [:], success: { (result: CAPPluginCallResult?, _: CAPPluginCall?) in
            print("[share] \(title): answered \(String(describing: result?.data))")
            then()
        }, error: { (error: CAPPluginCallError?) in
            print("[share] \(title): refused, \(error?.message ?? "")")
            then()
        })
        if let call { share(call) }
    }

    private static var appIcon: UIImage? {
        let icons = Bundle.main.infoDictionary?["CFBundleIcons"] as? [String: Any]
        let files = (icons?["CFBundlePrimaryIcon"] as? [String: Any])?["CFBundleIconFiles"] as? [String]
        return files?.last.flatMap { UIImage(named: $0) }
    }
}

/// What is shared, with the title and the small picture at the top of the sheet.
private final class SharedItem: NSObject, UIActivityItemSource {
    private let content: Any
    private let title: String
    private let icon: UIImage?

    init(_ content: Any, title: String, icon: UIImage?) {
        self.content = content
        self.title = title
        self.icon = icon
    }

    func activityViewControllerPlaceholderItem(_ controller: UIActivityViewController) -> Any { content }

    func activityViewController(_ controller: UIActivityViewController, itemForActivityType activity: UIActivity.ActivityType?) -> Any? { content }

    /// (Of an email.)
    func activityViewController(_ controller: UIActivityViewController, subjectForActivityType activity: UIActivity.ActivityType?) -> String { title }

    func activityViewControllerLinkMetadata(_ controller: UIActivityViewController) -> LPLinkMetadata? {
        let about = LPLinkMetadata()
        about.title = title
        about.iconProvider = icon.map { NSItemProvider(object: $0) }
        return about
    }
}
