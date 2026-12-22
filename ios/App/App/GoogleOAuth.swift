import CryptoKit
import Foundation

/**
 * One sign-in with Google, the way Google has it for iPhone apps: its own page opens in a browser
 * sheet (SignInPlugin.swift), comes back to the app with a one-time code, and the app trades the code
 * for an ID token, which the game's server checks (server/oauth.ts). There's no secret in the app:
 * the code only works together with a random one made here for each sign-in (PKCE, RFC 7636).
 *
 * Nothing here needs an iPhone, so GitHub's Mac tries it out by itself (ios/checks/main.swift).
 */
struct GoogleOAuth {
    enum Problem: Error, Equatable {
        case cancelled
        /// What went wrong, for the log.
        case failed(String)
    }

    let clientId: String
    /// The secret of this sign-in: Google sees only its hash until the code is traded in.
    let verifier: String
    /// Comes back with the answer, so an answer to anything else is refused.
    let state: String

    /// Nil unless `clientId` is one of Google's.
    init?(clientId: String) {
        let suffix = ".apps.googleusercontent.com"
        let name = clientId.dropLast(suffix.count)
        let plain = CharacterSet(charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_")
        guard clientId.hasSuffix(suffix), !name.isEmpty, name.unicodeScalars.allSatisfy(plain.contains) else { return nil }
        self.clientId = clientId
        verifier = Self.random()
        state = Self.random()
    }

    /// The address Google sends the answer to: the client id backwards, which only this app opens.
    var scheme: String { clientId.split(separator: ".").reversed().joined(separator: ".").lowercased() }
    var redirect: String { "\(scheme):/oauth2redirect" }

    /// Google's sign-in page. It always asks which account, so a player can pick another one.
    var page: URL {
        var parts = URLComponents(string: "https://accounts.google.com/o/oauth2/v2/auth")!
        parts.queryItems = [
            URLQueryItem(name: "client_id", value: clientId),
            URLQueryItem(name: "redirect_uri", value: redirect),
            URLQueryItem(name: "response_type", value: "code"),
            URLQueryItem(name: "scope", value: "openid email profile"),
            URLQueryItem(name: "code_challenge", value: Self.challenge(for: verifier)),
            URLQueryItem(name: "code_challenge_method", value: "S256"),
            URLQueryItem(name: "state", value: state),
            URLQueryItem(name: "prompt", value: "select_account")
        ]
        return parts.url!
    }

    /// The one-time code in the address Google came back to.
    func code(from answer: URL) throws -> String {
        let items = URLComponents(url: answer, resolvingAgainstBaseURL: false)?.queryItems ?? []
        func value(_ name: String) -> String? { items.first { $0.name == name }?.value }
        guard value("state") == state else { throw Problem.failed("the answer isn't to this sign-in") }
        if let error = value("error") { throw error == "access_denied" ? Problem.cancelled : Problem.failed(error) }
        guard let code = value("code"), !code.isEmpty else { throw Problem.failed("no code in the answer") }
        return code
    }

    /// The request that trades the code for an ID token.
    func tokenRequest(code: String) -> URLRequest {
        var request = URLRequest(url: URL(string: "https://oauth2.googleapis.com/token")!, timeoutInterval: 20)
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        let fields = [
            ("client_id", clientId), ("code", code), ("code_verifier", verifier),
            ("grant_type", "authorization_code"), ("redirect_uri", redirect)
        ]
        let plain = CharacterSet(charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~")
        request.httpBody = Data(
            fields.map { "\($0)=\($1.addingPercentEncoding(withAllowedCharacters: plain)!)" }.joined(separator: "&").utf8
        )
        return request
    }

    /// The ID token in Google's answer to that.
    static func idToken(status: Int, body: Data) throws -> String {
        let answer = (try? JSONSerialization.jsonObject(with: body)) as? [String: Any]
        guard status == 200, let token = answer?["id_token"] as? String, !token.isEmpty else {
            throw Problem.failed("HTTP \(status) \(answer?["error"] as? String ?? "")")
        }
        return token
    }

    static func challenge(for verifier: String) -> String { base64url(Data(SHA256.hash(data: Data(verifier.utf8)))) }

    /// 32 random bytes from the system's secure generator, as 43 letters, digits, - and _.
    private static func random() -> String { base64url(SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) }) }

    private static func base64url(_ data: Data) -> String {
        data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }
}
