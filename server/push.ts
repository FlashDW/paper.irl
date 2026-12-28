import { connect, type ClientHttp2Session } from 'node:http2';
import { sign } from 'node:crypto';
import type { AppleKey } from './apple.js';

/**
 * Notifications on players' iPhones, through Apple's push service (APNs). The iPhone app gets an
 * address for its phone from Apple (a device token) and gives it to the server, which hands Apple the
 * alert and that address; proof that it's this game asking is a short-lived token signed with an
 * "Apple Push Notifications" key. (developer.apple.com, "Sending notification requests to APNs")
 */

export interface PushNote {
  title: string;
  body: string;
  /** What it is about, for the app: an AlertKind, or 'test'. */
  kind: string;
  /** The player it is about, if it's about one: the app opens their profile when it's tapped. */
  player?: string;
  /** A newer alert takes the place of one not looked at yet that has the same (not given: the last of its kind). */
  replaces?: string;
  /** Not delivered any more after this many seconds, if the phone is off, say (not given: KEEP_S). */
  keep?: number;
}
/** sent; gone: this phone no longer takes them (forget its address); later: it may work another time. */
export type PushResult = 'sent' | 'gone' | 'later';
export interface Pusher {
  /** Whether Apple takes the key: until then, the app doesn't offer alerts. */
  ready: boolean;
  send(device: string, note: PushNote): Promise<PushResult>;
}

const APPLE = 'https://api.push.apple.com';
/** Apple takes the same proof for an hour, and refuses new ones more often than every 20 minutes. */
const PROOF_MS = 45 * 60_000;
/** An alert Apple can't deliver within this long (the phone is off) is dropped, not delivered at night. */
const KEEP_S = 2 * 3600;

export class ApplePush implements Pusher {
  ready = false;
  private session: ClientHttp2Session | null = null;
  private proof: { text: string; at: number } | null = null;
  private warned = new Set<string>();

  constructor(
    private apple: AppleKey,
    /** The app's bundle ID. */
    private topic: string,
    private base = APPLE,
  ) {}

  private bearer(): string {
    if (!this.proof || Date.now() - this.proof.at > PROOF_MS) {
      const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
      const body = `${part({ alg: 'ES256', kid: this.apple.keyId })}.${part({ iss: this.apple.teamId, iat: Math.floor(Date.now() / 1000) })}`;
      const signature = sign('sha256', Buffer.from(body), { key: this.apple.key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
      this.proof = { text: `${body}.${signature}`, at: Date.now() };
    }
    return this.proof.text;
  }

  /** The connection to Apple: opened when needed, and closed after a minute without use. */
  private connection(): ClientHttp2Session {
    if (this.session && !this.session.closed && !this.session.destroyed) return this.session;
    const s = connect(this.base);
    const forget = () => {
      if (this.session === s) this.session = null;
    };
    s.on('error', forget); // (the request on it fails too, and says why)
    s.on('goaway', forget);
    s.on('close', forget);
    s.setTimeout(60_000, () => s.close());
    s.unref();
    return (this.session = s);
  }

  private request(device: string, note: PushNote): Promise<{ status: number; reason: string }> {
    return new Promise((resolve, reject) => {
      const r = this.connection().request({
        ':method': 'POST',
        ':path': `/3/device/${device}`,
        authorization: `bearer ${this.bearer()}`,
        'apns-topic': this.topic,
        'apns-push-type': 'alert',
        'apns-priority': '10',
        'apns-expiration': String(Math.floor(Date.now() / 1000) + (note.keep ?? KEEP_S)),
        'apns-collapse-id': note.replaces ?? note.kind,
        'content-type': 'application/json',
      });
      let status = 0, answer = '';
      r.setEncoding('utf8');
      r.setTimeout(15_000, () => r.destroy(new Error('no answer from Apple')));
      r.on('response', (h) => (status = Number(h[':status'])));
      r.on('data', (d: string) => (answer += d));
      r.on('error', reject);
      r.on('close', () => reject(new Error('the connection to Apple closed')));
      r.on('end', () => {
        let reason = '';
        try {
          reason = String(JSON.parse(answer).reason ?? '').slice(0, 60);
        } catch {}
        if (status) resolve({ status, reason });
      });
      const { title, body, kind, player } = note;
      r.end(JSON.stringify({ aps: { alert: { title, body }, sound: 'default', 'thread-id': kind }, kind, player }));
    });
  }

  private async ask(device: string, note: PushNote): Promise<{ status: number; reason: string } | null> {
    for (let tries = 0; tries < 2; tries++) {
      try {
        const r = await this.request(device, note);
        if (r.reason !== 'ExpiredProviderToken') return r;
        this.proof = null;
      } catch {
        // A connection that went stale, say: once more, on a new one.
        this.session?.destroy();
        this.session = null;
      }
    }
    return null;
  }

  async send(device: string, note: PushNote): Promise<PushResult> {
    const r = await this.ask(device, note);
    if (!r) return 'later';
    if (r.status === 200) return 'sent';
    if (r.status === 410 || r.reason === 'BadDeviceToken' || r.reason === 'DeviceTokenNotForTopic') return 'gone';
    const why = `HTTP ${r.status}${r.reason ? ` ${r.reason}` : ''}`;
    if (!this.warned.has(why)) console.warn(`[alerts] Apple didn't take an alert: ${why}`);
    this.warned.add(why);
    return 'later';
  }

  /**
   * Finds out whether Apple takes the key, by writing to a made-up phone: with a good key, that is
   * what's wrong. Sets `ready`, and returns what Apple said if it's a no ('' if it can't be reached).
   */
  async check(): Promise<string | null> {
    const r = await this.ask('0'.repeat(64), { title: '', body: '', kind: 'check' });
    this.ready = r?.status === 200 || r?.status === 410 || r?.reason === 'BadDeviceToken' || r?.reason === 'DeviceTokenNotForTopic';
    return this.ready ? null : r ? r.reason || `HTTP ${r.status}` : '';
  }

  close() {
    this.session?.destroy();
    this.session = null;
  }
}
