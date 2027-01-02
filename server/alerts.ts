import { friendAskText, friendYesText, joinedText, streakEndText, takenText } from '../shared/alerts.js';
import type { Team } from '../shared/protocol.js';
import { Throttle } from './auth.js';
import type { FriendLoss, Friendship, Loss, Painted, SavedAlert, Store } from './db.js';
import { WORDS, type Words } from './lang.js';
import type { Pusher } from './push.js';
import { timeIn } from './zones.js';

/**
 * Alerts on players' iPhones, in the language each has the game in, and each kind only for those who
 * turned it on:
 * - when another team takes their land (LandAlerts). Losses are added up by team (kept in the database,
 *   so a restart doesn't lose them) and told in one go: once the other team has been quiet for a bit, not
 *   too often, and never at night where the player's phone is. Each alert is about one team. Friends who
 *   took some are named, but only a while after they were there;
 * - when their streak is about to end (StreakAlerts): in the evening, if they haven't drawn that day;
 * - when someone asks to be their friend, or says yes to that (FriendAlerts): at once, but not at night;
 * - for whoever looks after the game, when someone makes an account (JoinAlerts): at once, at any hour.
 */
export interface AlertTimings {
  /** Fewer pixels than this, taken by one team, aren't worth an alert: they count toward the next one about it. */
  minPixels: number;
  /** Wait until nothing was taken for this long (someone walking takes pixels one by one)… */
  quietMs: number;
  /** …but no longer than this since they started. */
  longestMs: number;
  /**
   * An alert that names a friend waits until they have taken nothing for this long: it says where, too,
   * and nobody is to be followed with it.
   */
  friendMs: number;
  /** At least this long between two alerts to the same player. */
  gapMs: number;
  /** The hours of the day (on the player's phone) alerts may come: from, and until before. */
  day: [from: number, until: number];
  /** After Apple couldn't be reached: try again after this long. */
  retryMs: number;
  /** An alert to try them out comes after this long: time to lock the phone, to see it arrive. */
  testMs: number;
  /** The hours of the day to say that a streak is about to end: from, and until before. */
  evening: [from: number, until: number];
  /** At most this many alerts about new players… */
  joins: number;
  /** …within this long: who joins after that waits, and they come in one. */
  joinsMs: number;
}
export const ALERT_TIMINGS: AlertTimings = {
  minPixels: 10,
  quietMs: 5 * 60_000,
  longestMs: 30 * 60_000,
  friendMs: 3600_000,
  gapMs: 3 * 3600_000,
  day: [8, 22],
  retryMs: 10 * 60_000,
  testMs: 5000,
  evening: [18, 21],
  joins: 10,
  joinsMs: 3600_000,
};

/** Which of the pixels someone just drew are inside a loop: those from an index on, and the loop's id. */
export interface LoopCells {
  from: number;
  id: number;
}

export class LandAlerts {
  private timings: AlertTimings;
  /** Players an alert is on its way to. */
  private sending = new Set<number>();
  private retryAt = new Map<number, number>();

  constructor(
    private store: Store,
    private push: Pusher,
    timings: Partial<AlertTimings> = {},
    private now: () => number = Date.now,
  ) {
    this.timings = { ...ALERT_TIMINGS, ...timings };
  }

  /**
   * `team` turned these pixels its color: counts them for the players it took them from, and keeps which
   * they were. `loop`: those from an index on are inside a loop that was closed (with its id).
   */
  taken(painted: Painted[], team: Team, byPlayer: number, loop?: LoopCells) {
    const cells = new Map<number, { list: Painted[]; trail: number }>();
    for (const [i, p] of painted.entries()) {
      if (p.prevOwnerId === null || p.prevOwnerId === byPlayer || p.prevTeam === team) continue;
      let lost = cells.get(p.prevOwnerId);
      if (!lost) cells.set(p.prevOwnerId, (lost = { list: [], trail: 0 }));
      lost.list.push(p);
      if (!loop || i < loop.from) lost.trail++;
    }
    for (const [id, { list, trail }] of cells) {
      if (!this.store.hasPushDevice(id)) continue;
      const all = list.map((p) => p.pixel);
      if (trail) this.store.keepLost(id, byPlayer, team, 0, all.slice(0, trail));
      if (trail < all.length) this.store.keepLost(id, byPlayer, team, loop!.id, all.slice(trail));
      const middle = all[all.length >> 1];
      this.store.addLoss(id, team, list.length, middle, this.now(), this.timings.quietMs);
      if (this.store.areFriends(id, byPlayer)) this.store.addFriendLoss(id, { id: byPlayer, team, n: list.length, last_at: this.now() });
    }
  }

  /** Sends the alerts that are due (called every little while). */
  async tick(): Promise<void> {
    const now = this.now();
    const t = this.timings;
    const due: Promise<void>[] = [];
    for (const id of this.store.playersWithLosses()) {
      if (this.sending.has(id) || (this.retryAt.get(id) ?? 0) > now) continue;
      const devices = this.store.pushDevices(id);
      if (!devices.length) {
        this.store.clearLosses(id); // (logged out, or turned them off)
        continue;
      }
      const losses = this.store.losses(id);
      // About the team that took the most, and only that one. What others took waits for an alert of its
      // own: a few pixels from hours ago would put a team in this one that wasn't there.
      const most = losses.reduce((a, b) => (b.n > a.n ? b : a));
      if (most.n < t.minPixels) continue;
      const last = Math.max(...losses.map((l) => l.last_at));
      const since = Math.min(...losses.filter((l) => l.last_at > last - t.quietMs).map((l) => l.since));
      if (now - last < t.quietMs && now - since < t.longestMs) continue;
      const friends = this.store.friendLosses(id).filter((f) => f.team === most.team);
      if (friends.some((f) => now - f.last_at < t.friendMs)) continue;
      const before = this.store.lastAlert(id);
      if (before && now - before.at < t.gapMs) continue;
      const { hour } = timeIn(devices[0].zone, now);
      if (hour < t.day[0] || hour >= t.day[1]) continue;
      due.push(this.send(id, devices, most, friends, before));
    }
    await Promise.all(due);
  }

  private async send(id: number, devices: ReturnType<Store['pushDevices']>, loss: Loss, friends: FriendLoss[], before: SavedAlert | null) {
    this.sending.add(id);
    try {
      const { team, n, x, y } = loss;
      const taken: SavedAlert['taken'] = { [team]: n };
      // Counted as told before Apple answers, so pixels taken meanwhile go toward the next one.
      const at = this.now();
      this.store.saveAlert(id, { at, taken, friends: friends.map(({ id, team, n }) => ({ id, team, n })), x, y });
      this.store.lostTold(id, team, at);
      this.store.clearLosses(id, team);
      const named = this.store.friendsNamed(id, friends);
      const note = (t: Words) => ({ title: takenText(taken, t, named), body: t('Tap to see where, and go take them back.'), kind: 'land' });
      const results = await Promise.all(devices.map((d) => this.deliver(d.device, note(WORDS[d.lang]))));
      this.retryAt.delete(id);
      if (results.includes('sent') || !results.includes('later')) return this.store.dropLost(id, at);
      // Nobody was told: as if it hadn't been tried (unless the account went meanwhile).
      if (!this.store.playerById(id)) return;
      this.store.saveAlert(id, before);
      this.store.lostTold(id, team, at, false);
      this.store.addLoss(id, team, n, loss, loss.last_at, 0, loss);
      for (const f of friends) if (this.store.areFriends(id, f.id)) this.store.addFriendLoss(id, f);
      this.retryAt.set(id, this.now() + this.timings.retryMs);
    } finally {
      this.sending.delete(id);
    }
  }

  private async deliver(device: string, note: Parameters<Pusher['send']>[1]) {
    const result = await this.push.send(device, note);
    if (result === 'gone') this.store.dropPushDevice(device);
    return result;
  }

  /** An alert to try them out, to this phone. */
  async test(device: string, t: Words) {
    await new Promise((r) => setTimeout(r, this.timings.testMs));
    return this.deliver(device, { title: t('Notifications are working'), body: t('This is how they look on your iPhone.'), kind: 'test' });
  }
}

export class StreakAlerts {
  private timings: AlertTimings;
  private sending = new Set<number>();
  private retryAt = new Map<number, number>();

  constructor(
    private store: Store,
    private push: Pusher,
    timings: Partial<AlertTimings> = {},
    private now: () => number = Date.now,
  ) {
    this.timings = { ...ALERT_TIMINGS, ...timings };
  }

  /** Sends the reminders that are due (called every little while). */
  async tick(): Promise<void> {
    const now = this.now();
    const [from, until] = this.timings.evening;
    const due: Promise<void>[] = [];
    // (Somewhere it may still be the day before yesterday here.)
    for (const s of this.store.streaksToRemind(Math.floor(now / 86_400_000) - 2)) {
      if (this.sending.has(s.id) || (this.retryAt.get(s.id) ?? 0) > now) continue;
      const devices = this.store.pushDevices(s.id, 'streak');
      if (!devices.length) continue;
      const { day, hour } = timeIn(devices[0].zone, now);
      // Only if yesterday was the last: otherwise they drew today already, or it is over.
      if (s.last !== day - 1 || s.reminded === day || hour < from || hour >= until) continue;
      due.push(this.send(s.id, s.days, day, devices));
    }
    await Promise.all(due);
  }

  private async send(id: number, days: number, day: number, devices: ReturnType<Store['pushDevices']>) {
    this.sending.add(id);
    try {
      const results = await Promise.all(devices.map((d) => this.push.send(d.device, { ...streakEndText(days, WORDS[d.lang]), kind: 'streak' })));
      results.forEach((r, i) => r === 'gone' && this.store.dropPushDevice(devices[i].device));
      if (results.includes('later') && !results.includes('sent')) {
        this.retryAt.set(id, this.now() + this.timings.retryMs);
        return;
      }
      this.retryAt.delete(id);
      this.store.streakReminded(id, day);
    } finally {
      this.sending.delete(id);
    }
  }
}

/** An alert about another player still comes when the phone has been off for a day. */
const KEEP_JOINED_S = 24 * 3600;

export class FriendAlerts {
  private timings: AlertTimings;
  /** Players an alert is on its way to. */
  private sending = new Set<number>();
  private retryAt = new Map<number, number>();

  constructor(
    private store: Store,
    private push: Pusher,
    timings: Partial<AlertTimings> = {},
    private now: () => number = Date.now,
  ) {
    this.timings = { ...ALERT_TIMINGS, ...timings };
  }

  /** Tells of the requests, and yeses, that nobody has heard of yet (called when there is one, and every little while). */
  async tick(): Promise<void> {
    const now = this.now();
    const [from, until] = this.timings.day;
    const due = new Map<number, { news: Friendship[]; devices: ReturnType<Store['pushDevices']> }>();
    for (const f of this.store.friendsToTell()) {
      const id = f.state === 'asked' ? f.to : f.by;
      if (this.sending.has(id) || (this.retryAt.get(id) ?? 0) > now) continue;
      const devices = this.store.pushDevices(id, 'friend');
      // (Without a phone that wants them, there is nothing to tell later either: the app shows it.)
      if (!devices.length) this.store.friendTold(f);
      const hour = devices.length ? timeIn(devices[0].zone, now).hour : 0;
      if (!devices.length || hour < from || hour >= until) continue;
      const there = due.get(id);
      if (there) there.news.push(f);
      else due.set(id, { news: [f], devices });
    }
    await Promise.all([...due].map(([id, { news, devices }]) => this.send(id, news, devices)));
  }

  private async send(id: number, news: Friendship[], devices: ReturnType<Store['pushDevices']>) {
    this.sending.add(id);
    try {
      for (const f of news) {
        const other = this.store.playerById(f.by === id ? f.to : f.by);
        if (!other) continue; // (their account went meanwhile)
        const text = f.state === 'asked' ? friendAskText : friendYesText;
        const note = { kind: 'friend', replaces: `friend-${other.id}`, keep: KEEP_JOINED_S };
        const results = await Promise.all(devices.map((d) => this.push.send(d.device, { ...text(other.username, WORDS[d.lang]), ...note })));
        results.forEach((r, i) => r === 'gone' && this.store.dropPushDevice(devices[i].device));
        if (results.includes('later') && !results.includes('sent')) {
          this.retryAt.set(id, this.now() + this.timings.retryMs);
          return;
        }
        this.retryAt.delete(id);
        this.store.friendTold(f);
      }
    } finally {
      this.sending.delete(id);
    }
  }
}

export class JoinAlerts {
  private timings: AlertTimings;
  private told: Throttle;
  private retryAt = 0;
  private busy = false;

  constructor(
    private store: Store,
    private push: Pusher,
    /** Whoever looks after the game. */
    private owners: () => { id: number }[],
    timings: Partial<AlertTimings> = {},
    private now: () => number = Date.now,
  ) {
    this.timings = { ...ALERT_TIMINGS, ...timings };
    this.told = new Throttle(this.timings.joins, this.timings.joinsMs);
    // The first time: the players there are already are no news.
    if (store.state('joined_told') === undefined) store.setState('joined_told', store.newestPlayer());
  }

  /** Tells who has joined since the last one (called when someone does, and every little while). */
  async tick(): Promise<void> {
    if (this.busy) return; // (the last one is still on its way: who joined since comes after it)
    const since = this.store.state('joined_told')!;
    const joined = this.store.playersAfter(since);
    if (!joined.length) return;
    const told = () => this.store.setState('joined_told', joined.at(-1)!.id);
    const devices = this.owners().flatMap((p) => this.store.pushDevices(p.id, 'joined')).map((d) => d.device);
    // Turned off: these aren't told later either, once it is on again.
    if (!devices.length) return told();
    const now = this.now();
    if (now < this.retryAt || this.told.retryAfter('', now)) return;
    this.busy = true;
    try {
      const note = {
        ...joinedText(joined, this.store.playerCount()),
        kind: 'joined',
        ...(joined.length === 1 && { player: joined[0].username }),
        // Each stays there until it's looked at. (One sent again, not knowing whether it came, takes its own place.)
        replaces: `joined-${since}`,
        keep: KEEP_JOINED_S,
      };
      const results = await Promise.all(devices.map((d) => this.push.send(d, note)));
      results.forEach((r, i) => r === 'gone' && this.store.dropPushDevice(devices[i]));
      if (results.includes('later') && !results.includes('sent')) {
        this.retryAt = now + this.timings.retryMs;
        return;
      }
      this.told.record('', now);
      told();
    } finally {
      this.busy = false;
    }
  }
}
