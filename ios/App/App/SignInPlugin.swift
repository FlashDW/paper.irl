import AuthenticationServices
import Capacitor
import Foundation
import UIKit

/**
 * "Continue with Apple" and "Continue with Google" in the app (client/src/appSignIn.ts). The website's
 * buttons can't be used here: Google doesn't open its sign-in page inside apps. Each opens the
 * iPhone's own sheet and answers with an ID token, which the page sends to the game's server.
 *
 * It fails with one of these codes, for the page to put into words: CANCELLED (the player closed the
 * sheet), OFFLINE, BUSY (one is open already) or FAILED.
 */
@objc(SignInPlugin)
public class SignInPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SignInPlugin"
    public let jsName = "SignIn"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "apple", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "google", returnType: CAPPluginReturnPromise)
    ]

    /// The sign-in under way (used on the main thread only). Kept here, as iOS doesn't keep them.
    private var appleCall: CAPPluginCall?
    private var appleSheet: ASAuthorizationController?
    private var googleSheet: ASWebAuthenticationSession?

    private var window: UIWindow { bridge?.viewController?.view.window ?? UIWindow() }

    /// Answers with `token`, `code` (one-time, for the server: see server/apple.ts) and, the first time
    /// only, the player's `name`.
    @objc func apple(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.appleCall == nil, self.googleSheet == nil else { return call.reject("A sign-in is already open.", "BUSY") }
            let request = ASAuthorizationAppleIDProvider().createRequest()
            request.requestedScopes = [.fullName, .email]
            let sheet = ASAuthorizationController(authorizationRequests: [request])
            sheet.delegate = self
            sheet.presentationContextProvider = self
            self.appleCall = call
            self.appleSheet = sheet
            sheet.performRequests()
        }
    }

    private func appleDone(_ answer: (CAPPluginCall) -> Void) {
        let call = appleCall
        appleCall = nil
        appleSheet = nil
        if let call { answer(call) }
    }

    /// Answers with `token`. `clientId`: the app's own client id with Google.
    @objc func google(_ call: CAPPluginCall) {
        guard let oauth = GoogleOAuth(clientId: call.getString("clientId") ?? "") else {
            return call.reject("Not a Google client id.", "FAILED")
        }
        DispatchQueue.main.async {
            guard self.appleCall == nil, self.googleSheet == nil else { return call.reject("A sign-in is already open.", "BUSY") }
            let sheet = ASWebAuthenticationSession(url: oauth.page, callbackURLScheme: oauth.scheme) { answer, error in
                DispatchQueue.main.async {
                    self.googleSheet = nil
                    guard let answer else { return self.reject(call, error) }
                    do {
                        self.trade(try oauth.code(from: answer), of: oauth, for: call)
                    } catch {
                        self.reject(call, error)
                    }
                }
            }
            sheet.presentationContextProvider = self
            self.googleSheet = sheet
            if !sheet.start() {
                self.googleSheet = nil
                call.reject("Couldn't open Google's page.", "FAILED")
            }
        }
    }

    /// Trades the code Google gave for an ID token, and answers with it.
    private func trade(_ code: String, of oauth: GoogleOAuth, for call: CAPPluginCall) {
        URLSession.shared.dataTask(with: oauth.tokenRequest(code: code)) { body, response, error in
            guard let body, let response = response as? HTTPURLResponse else { return self.reject(call, error) }
            do {
                call.resolve(["token": try GoogleOAuth.idToken(status: response.statusCode, body: body)])
            } catch {
                self.reject(call, error)
            }
        }.resume()
    }

    private func reject(_ call: CAPPluginCall, _ error: Error?) {
        let cancelled = (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin
            || (error as? ASAuthorizationError)?.code == .canceled
            || (error as? GoogleOAuth.Problem) == .cancelled
        let code = cancelled ? "CANCELLED" : error is URLError ? "OFFLINE" : "FAILED"
        if code == "FAILED" { CAPLog.print("[sign-in] \(String(describing: error))") }
        call.reject(error?.localizedDescription ?? "Something went wrong.", code)
    }
}

extension SignInPlugin: ASAuthorizationControllerDelegate {
    public func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        appleDone { call in
            guard let account = authorization.credential as? ASAuthorizationAppleIDCredential,
                  let token = account.identityToken.flatMap({ String(data: $0, encoding: .utf8) }) else {
                return call.reject("Apple gave no token.", "FAILED")
            }
            var answer = ["token": token]
            answer["code"] = account.authorizationCode.flatMap { String(data: $0, encoding: .utf8) }
            let name = [account.fullName?.givenName, account.fullName?.familyName].compactMap { $0 }.joined(separator: " ")
            if !name.isEmpty { answer["name"] = name }
            call.resolve(answer)
        }
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        appleDone { call in reject(call, error) }
    }
}

extension SignInPlugin: ASAuthorizationControllerPresentationContextProviding, ASWebAuthenticationPresentationContextProviding {
    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor { window }
    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor { window }
}
