// Tries out the app's Google sign-in code (ios/App/App/GoogleOAuth.swift) on a Mac, without an iPhone
// or Google: .github/workflows/ios.yml builds the two together and runs them.
import Foundation

var failures = 0
func check(_ what: String, _ ok: Bool) {
    print("\(ok ? "ok  " : "FAIL") \(what)")
    if !ok { failures += 1 }
}
func problem(_ work: () throws -> String) -> GoogleOAuth.Problem? {
    do { _ = try work(); return nil } catch { return error as? GoogleOAuth.Problem }
}
/// A web form's or address's fields, as the receiving end reads them.
func fields(_ query: String) -> [String: String] {
    Dictionary(uniqueKeysWithValues: URLComponents(string: "?" + query)!.queryItems!.map { ($0.name, $0.value!) })
}

// The example in RFC 7636, appendix B.
check("the hash of the secret is made as the standard says",
      GoogleOAuth.challenge(for: "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk") == "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")

for bad in ["", ".apps.googleusercontent.com", "123-abc", "123-abc.apps.googleusercontent.com.evil.example",
            "a b.apps.googleusercontent.com", "x/y.apps.googleusercontent.com", "io.github.flashdw.paperirl"] {
    check("not a Google client id: \"\(bad)\"", GoogleOAuth(clientId: bad) == nil)
}

let id = "1234567890-AbC123def.apps.googleusercontent.com"
let one = GoogleOAuth(clientId: id)!, two = GoogleOAuth(clientId: id)!
check("the answer comes to the client id backwards", one.scheme == "com.googleusercontent.apps.1234567890-abc123def")
check("the secret and state are long enough, and new every time",
      one.verifier.count == 43 && one.state.count == 43 && Set([one.verifier, two.verifier, one.state, two.state]).count == 4)

let page = URLComponents(url: one.page, resolvingAgainstBaseURL: false)!
check("Google's page", page.scheme == "https" && page.host == "accounts.google.com" && page.path == "/o/oauth2/v2/auth")
check("what the page is asked", fields(page.percentEncodedQuery!) == [
    "client_id": id, "redirect_uri": "\(one.scheme):/oauth2redirect", "response_type": "code",
    "scope": "openid email profile", "code_challenge": GoogleOAuth.challenge(for: one.verifier),
    "code_challenge_method": "S256", "state": one.state, "prompt": "select_account"
])
check("the secret itself isn't in it", !one.page.absoluteString.contains(one.verifier))

let back = "\(one.redirect)?state=\(one.state)"
check("the code is read from the answer", (try? one.code(from: URL(string: "\(back)&code=4%2F0Ab_c-d&scope=email%20openid")!)) == "4/0Ab_c-d")
check("saying no on Google's page is cancelling", problem { try one.code(from: URL(string: "\(back)&error=access_denied")!) } == .cancelled)
check("another error is one", problem { try one.code(from: URL(string: "\(back)&error=server_error")!) } == .failed("server_error"))
check("an answer without a code is refused", problem { try one.code(from: URL(string: back)!) } != nil)
check("an answer to another sign-in is refused", problem { try two.code(from: URL(string: "\(back)&code=x")!) } != nil)
check("an answer without a state is refused", problem { try one.code(from: URL(string: "\(one.redirect)?code=x")!) } != nil)

let request = one.tokenRequest(code: "4/0Ab+c d&e=f")
check("where the code is traded", request.url!.absoluteString == "https://oauth2.googleapis.com/token" && request.httpMethod == "POST")
check("what is sent", fields(String(data: request.httpBody!, encoding: .utf8)!) == [
    "client_id": id, "code": "4/0Ab+c d&e=f", "code_verifier": one.verifier,
    "grant_type": "authorization_code", "redirect_uri": one.redirect
])

func answer(_ status: Int, _ body: String) -> () throws -> String { { try GoogleOAuth.idToken(status: status, body: Data(body.utf8)) } }
check("the ID token is read from the answer", (try? answer(200, #"{"access_token":"a","id_token":"h.p.s"}"#)()) == "h.p.s")
check("Google saying no", problem(answer(400, #"{"error":"invalid_grant"}"#)) == .failed("HTTP 400 invalid_grant"))
check("an answer without one", problem(answer(200, #"{"access_token":"a"}"#)) != nil)
check("an answer that isn't JSON", problem(answer(502, "<html>")) != nil)

print(failures == 0 ? "All good." : "\(failures) failed.")
exit(failures == 0 ? 0 : 1)
