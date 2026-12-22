import { createPrivateKey, sign, type KeyObject } from 'node:crypto';

/**
 * Disconnecting players from Apple. Apple asks apps with Sign in with Apple to end the connection
 * themselves when a player deletes their account (or stops using Apple to log in), so paper.irl no
 * longer shows as connected in their Apple Account. For that, the iPhone app sends the one-time code
 * Apple gives with a sign-in, the server trades it for a token (`exchange`), keeps that with the
 * account, and hands it back to Apple when the time comes (`revoke`).
 * (developer.apple.com, technote TN3194)
 */

/** The app's bundle ID: who its Apple sign-ins are for (as in capacitor.config.json). */
export const APP_BUNDLE_ID = 'io.github.flashdw.paperirl';

/** A "Sign in with Apple" key from the Apple Developer account. */
export interface AppleKey {
  teamId: string;
  keyId: string;
  key: KeyObject;
}

/**
 * The key from its three settings: the team's and key's IDs and the .p8 file's text, whose lines may
 * have been lost in pasting (joined, or with "\n" written out). Null if one is missing or isn't right.
 */
export function readAppleKey(teamId?: string, keyId?: string, p8?: string): AppleKey | null {
  const team = teamId?.trim() ?? '', id = keyId?.trim() ?? '';
  if (!/^[A-Z0-9]{10}$/.test(team) || !/^[A-Z0-9]{10}$/.test(id) || !p8) return null;
  const body = p8.replace(/\\n/g, '\n').replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/[\s"']+/g, '');
  try {
    const key = createPrivateKey({ key: Buffer.from(body, 'base64'), format: 'der', type: 'pkcs8' });
    if (key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') return null;
    return { teamId: team, keyId: id, key };
  } catch {
    return null;
  }
}

const URL_BASE = 'https://appleid.apple.com';
/** Trying again to disconnect a player when Apple can't be reached: after this long each time. */
const RETRY_MS = [30_000, 10 * 60_000];

class AppleError extends Error {
  constructor(
    message: string,
    /** Whether trying again later may help (not when Apple says no). */
    readonly temporary: boolean,
    /** Apple's word for what is wrong. */
    readonly reason?: string,
  ) {
    super(message);
  }
}

export class AppleAccess {
  constructor(
    private apple: AppleKey,
    private fetcher: (url: string, init: RequestInit) => Promise<Response> = fetch,
    private retryMs = RETRY_MS,
  ) {}

  /** Proof that a request comes from this game: a short-lived token signed with the key. */
  private secret(clientId: string): string {
    const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const now = Math.floor(Date.now() / 1000);
    const body = `${part({ alg: 'ES256', kid: this.apple.keyId })}.${part({
      iss: this.apple.teamId,
      iat: now,
      exp: now + 300,
      aud: URL_BASE,
      sub: clientId,
    })}`;
    return `${body}.${sign('sha256', Buffer.from(body), { key: this.apple.key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
  }

  private async post(path: string, clientId: string, fields: Record<string, string>): Promise<Response> {
    let r: Response;
    try {
      r = await this.fetcher(`${URL_BASE}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: clientId, client_secret: this.secret(clientId), ...fields }).toString(),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (e) {
      throw new AppleError((e as Error).message, true);
    }
    if (r.ok) return r;
    // (Apple says why in one word, such as invalid_client for a wrong key; never anything private.)
    const { error } = (await r.json().catch(() => ({}))) as { error?: unknown };
    const reason = typeof error === 'string' ? error.slice(0, 60) : undefined;
    throw new AppleError(`HTTP ${r.status}${reason ? ` ${reason}` : ''}`, r.status >= 500 || r.status === 429, reason);
  }

  /**
   * Whether Apple takes the key, found out by trading in a made-up code: with a good key it's the
   * code that is refused (invalid_grant), otherwise whoever asks (invalid_client). Yes, too, if Apple
   * can't be reached: nothing says it's wrong.
   */
  async works(clientId: string): Promise<boolean> {
    try {
      await this.exchange(clientId, 'is-this-key-right');
    } catch (e) {
      return (e as AppleError).reason !== 'invalid_client';
    }
    return true;
  }

  /** Trades the one-time code from a sign-in (good for 5 minutes) for the token that ends it later. */
  async exchange(clientId: string, code: string): Promise<string> {
    const r = await this.post('/auth/token', clientId, { grant_type: 'authorization_code', code });
    const { refresh_token: token } = (await r.json()) as { refresh_token?: unknown };
    if (typeof token !== 'string' || !token) throw new AppleError('no refresh token in the answer', false);
    return token;
  }

  /** Ends a player's connection with Apple (trying again for a while if Apple can't be reached). */
  async revoke(clientId: string, token: string): Promise<void> {
    for (let i = 0; ; i++) {
      try {
        await this.post('/auth/revoke', clientId, { token, token_type_hint: 'refresh_token' });
        return;
      } catch (e) {
        if (!(e instanceof AppleError && e.temporary) || i >= this.retryMs.length) throw e;
        await new Promise((r) => setTimeout(r, this.retryMs[i]).unref());
      }
    }
  }
}
