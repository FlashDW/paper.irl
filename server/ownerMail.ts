import { TEAMS, TEAM_COLORS, TEAM_NAMES, type ReportReason, type Team } from '../shared/protocol.js';
import { colorToHex } from '../shared/grid.js';
import { Throttle } from './auth.js';
import type { ReportRow, Store } from './db.js';
import { esc } from './html.js';
import { mailCard, type Mail, type Mailer } from './mail.js';
import { knownZone, timeIn } from './zones.js';

/**
 * Emails to whoever looks after the game, so they needn't open it to know how it's going:
 * - a summary of the week, on Monday morning: who joined, how much was drawn and by whom;
 * - when a player is reported. A few at a time come in one email.
 * What they have told so far is kept in the database, so a restart repeats or skips nothing.
 */
export interface OwnerMailTimings {
  /** The summary goes out on Mondays from this hour on, where the owner's phone is… */
  hour: number;
  /** …or from this hour on in UTC, when that isn't known. */
  hourUtc: number;
  /** At most this many emails about reports… */
  reports: number;
  /** …within this long: reports after that wait, and come in one. */
  reportsMs: number;
  /** After an email couldn't be sent: try again after this long. */
  retryMs: number;
}
export const OWNER_MAIL_TIMINGS: OwnerMailTimings = {
  hour: 9,
  hourUtc: 14,
  reports: 6,
  reportsMs: 6 * 3600_000,
  retryMs: 10 * 60_000,
};

/** Where these emails go, and the time zone there (if it's known). */
export interface Owner {
  to: string[];
  zone?: string;
}

type Written = Omit<Mail, 'to'>;

const DAY = 24 * 3600_000;
/**
 * A summary is about two days at least: one that has just begun waits for the Monday after. (The game's
 * first start on a Sunday, or a phone taken to another time zone on a Monday.)
 */
const SHORTEST = 2 * DAY;
/** Monday 5 January 1970, as a day number (see shared/streak.ts). */
const FIRST_MONDAY = 4;

export class OwnerMail {
  private timings: OwnerMailTimings;
  private told: Throttle;
  private retryAt = { week: 0, reports: 0 };
  private busy = false;

  constructor(
    private store: Store,
    private mailer: Mailer,
    private owner: () => Owner,
    timings: Partial<OwnerMailTimings> = {},
    private now: () => number = Date.now,
  ) {
    this.timings = { ...OWNER_MAIL_TIMINGS, ...timings };
    this.told = new Throttle(this.timings.reports, this.timings.reportsMs);
    // The first time: the week begins now, and earlier reports are known already.
    if (store.state('week_began') === undefined) {
      store.startWeek(store.painted());
      store.setState('week_began', this.now());
    }
    if (store.state('reports_told') === undefined) store.setState('reports_told', store.reports(1)[0]?.at ?? 0);
  }

  /** Sends what is due (called every little while). */
  async tick(): Promise<void> {
    if (this.busy) return; // (the last ones are still on their way)
    this.busy = true;
    try {
      await this.tellReports();
      await this.tellWeek();
    } finally {
      this.busy = false;
    }
  }

  private async tellReports() {
    const now = this.now();
    if (now < this.retryAt.reports || this.told.retryAfter('', now)) return;
    const reports = this.store.reportsAfter(this.store.state('reports_told') ?? 0);
    if (!reports.length) return;
    const { to, zone } = this.owner();
    if (!to.length) return;
    if (!(await this.send(to, 'an email about reports', reportsMail(reports, zone)))) {
      this.retryAt.reports = now + this.timings.retryMs;
      return;
    }
    this.told.record('', now);
    this.store.setState('reports_told', reports[reports.length - 1].at);
  }

  private async tellWeek() {
    const now = this.now();
    if (now < this.retryAt.week) return;
    const { to, zone } = this.owner();
    const began = this.store.state('week_began')!;
    if (!to.length || this.weekOf(now, zone) <= this.weekOf(began + SHORTEST, zone)) return;
    const painted = this.store.painted();
    const drew = painted.filter((p) => p.n > 0);
    const drawn = drew.reduce((n, p) => n + p.n, 0);
    const before = this.store.state('week_drawn') ?? -1;
    const { teams, players } = this.store.worldLeaderboard(1);
    const mail = weekMail({
      from: began,
      to: now,
      zone,
      joined: this.store.joinedAfter(began),
      players,
      drew,
      drawn,
      before: before < 0 ? null : before,
      teams,
      reported: this.store.reportedPlayers(),
    });
    if (!(await this.send(to, 'the weekly summary', mail))) {
      this.retryAt.week = now + this.timings.retryMs;
      return;
    }
    this.store.startWeek(painted);
    this.store.setState('week_began', now);
    // (To compare the next one with, if this was about a week: the first one may be shorter.)
    this.store.setState('week_drawn', Math.abs(now - began - 7 * DAY) < 1.5 * DAY ? drawn : -1);
  }

  /** The number of the week a moment is in: they begin when the summary of the last one is due. */
  private weekOf(at: number, zone: string | undefined): number {
    const { day, hour } = timeIn(zone ?? 'UTC', at);
    const from = zone ? this.timings.hour : this.timings.hourUtc;
    return Math.floor(((day - FIRST_MONDAY) * 24 + hour - from) / (7 * 24));
  }

  /** Sends it to each of them: whether anyone got it. */
  private async send(to: string[], what: string, mail: Written): Promise<boolean> {
    const sent = await Promise.all(
      to.map(async (address) => {
        try {
          await this.mailer({ to: address, ...mail });
          return true;
        } catch (e) {
          console.warn(`[mail] could not send ${what}: ${(e as Error).message}`);
          return false;
        }
      }),
    );
    return sent.includes(true);
  }
}

// ---------- what they say ----------
const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const team = (t: Team) => `Team ${TEAM_NAMES[t]}`;
/** "Dec 28" */
const date = (at: number, zone = 'UTC') =>
  new Intl.DateTimeFormat('en-US', { timeZone: knownZone(zone), month: 'short', day: 'numeric' }).format(at);
/** "Dec 28, 3:12 PM EST" */
const dateTime = (at: number, zone = 'UTC') =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: knownZone(zone),
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  })
    .format(at)
    .replace(/\s/g, ' ');
/** What players typed: mail apps make links of anything like an address, and these shouldn't be tapped. */
const unlinked = (s: string) => s.replace(/\s+/g, ' ').replace(/[.:/@](?=\S)/g, '$&\u200b');

const P = 'margin:0 0 14px;font-size:15px;line-height:1.5';
const SMALL = 'margin:0;font-size:13px;line-height:1.5;color:#666';
const H = 'margin:24px 0 8px;font-size:15px;font-weight:700';

/** At most this many are named in an email. */
const REPORTS_SHOWN = 20;
const JOINED_SHOWN = 40;
const DREW_SHOWN = 5;

const REASON: Record<ReportReason, string> = { name: 'an offensive username', cheating: 'cheating', other: '' };
const HOW_TO =
  'To look into it, open paper.irl on your phone. Your profile lists the reports: there you can rename or remove a player, or dismiss a report when there’s nothing to do.';

/** Players were reported (the oldest report first). */
export function reportsMail(reports: ReportRow[], zone?: string): Written {
  const why = (r: ReportRow) => (REASON[r.reason] ? ` for ${REASON[r.reason]}` : '');
  const shown = reports.slice(0, REPORTS_SHOWN);
  const more = reports.length > shown.length ? `And ${count(reports.length - shown.length, 'more report')}.` : '';
  const by = (r: ReportRow) => `Reported by ${unlinked(r.reporter)}, ${dateTime(r.at, zone)}`;
  return {
    subject:
      reports.length === 1 ? `${reports[0].player} was reported on paper.irl${why(reports[0])}` : `${reports.length} new reports on paper.irl`,
    text:
      shown
        .map((r) => `${unlinked(r.player)} (${team(r.team)}) was reported${why(r)}.\n${r.note ? `“${unlinked(r.note)}”\n` : ''}${by(r)}`)
        .join('\n\n') + `\n\n${more ? `${more}\n\n` : ''}${HOW_TO}\n\n— paper.irl`,
    html: mailCard(
      shown
        .map(
          (r) => `<div style="margin:0 0 18px;padding:0 0 0 14px;border-left:4px solid ${colorToHex(TEAM_COLORS[r.team])}">
<p style="margin:0;font-size:15px;line-height:1.5"><b>${esc(unlinked(r.player))}</b> (${team(r.team)}) was reported${why(r)}.</p>
${r.note ? `<p style="margin:4px 0 0;font-size:15px;line-height:1.5">“${esc(unlinked(r.note))}”</p>` : ''}
<p style="${SMALL}">${esc(by(r))}</p>
</div>`,
        )
        .join('\n') +
        (more ? `<p style="${P}">${more}</p>` : '') +
        `<p style="${SMALL}">${HOW_TO}</p>`,
    ),
  };
}

/** A week of the game. */
export interface Week {
  from: number;
  to: number;
  zone?: string;
  /** Who joined in it, and how many players there are now. */
  joined: { username: string; team: Team }[];
  players: number;
  /** Who drew in it, the most first, and the pixels they drew together. */
  drew: { username: string; team: Team; n: number }[];
  drawn: number;
  /** Pixels drawn in the week before it (null: not known). */
  before: number | null;
  /** Pixels each team holds now. */
  teams: Record<Team, number>;
  /** Players with reports nobody has looked at. */
  reported: number;
}

export function weekMail(w: Week): Written {
  const from = date(w.from, w.zone);
  const joined = w.joined.length ? count(w.joined.length, 'new player') : 'no new players';
  const drawn = w.drawn ? `${count(w.drawn, 'pixel')} drawn` : 'nothing drawn';
  const names = w.joined.slice(0, JOINED_SHOWN).map((p) => `${unlinked(p.username)} (${TEAM_NAMES[p.team]})`);
  if (w.joined.length > names.length) names.push(`and ${count(w.joined.length - names.length, 'more', 'more')}`);
  const top = w.drew.slice(0, DREW_SHOWN);
  const most = Math.max(1, ...TEAMS.map((t) => w.teams[t]));
  const reports = w.reported
    ? `There are reports about ${count(w.reported, 'player')} to look at: your profile in the app lists them.`
    : '';
  const why = 'You get this on Mondays because your account looks after paper.irl.';
  const tile = (n: number, what: string, note: string) => `<td width="33%" style="padding:0 12px 0 0;vertical-align:top">
<div style="font-size:13px;color:#666;white-space:nowrap">${what}</div>
<div style="font-size:26px;font-weight:700;line-height:1.3">${n.toLocaleString('en-US')}</div>
<div style="font-size:12px;color:#666">${note}</div></td>`;
  const before = w.before === null ? '' : `${w.before.toLocaleString('en-US')} the week before`;
  return {
    subject: `paper.irl ${w.to - w.from < 9 * DAY ? 'this week' : `since ${from}`}: ${joined}, ${drawn}`,
    text: [
      `${from} to ${date(w.to, w.zone)}`,
      `New players: ${w.joined.length.toLocaleString('en-US')} (${w.players.toLocaleString('en-US')} in all)\n` +
        `Players who drew: ${w.drew.length.toLocaleString('en-US')}\n` +
        `Pixels drawn: ${w.drawn.toLocaleString('en-US')}${before && ` (${before})`}`,
      names.length ? `Who joined\n${names.join(', ')}` : '',
      top.length ? `Who drew the most\n${top.map((p, i) => `${i + 1}. ${unlinked(p.username)} (${TEAM_NAMES[p.team]}): ${count(p.n, 'pixel')}`).join('\n')}` : '',
      `Pixels each team holds now\n${TEAMS.map((t) => `${TEAM_NAMES[t]}: ${w.teams[t].toLocaleString('en-US')}`).join('\n')}`,
      reports,
      why,
      '— paper.irl',
    ]
      .filter(Boolean)
      .join('\n\n'),
    html: mailCard(`<p style="margin:0 0 16px;font-size:20px;font-weight:700">${from} to ${date(w.to, w.zone)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
${tile(w.joined.length, 'Joined', `${w.players.toLocaleString('en-US')} in all`)}
${tile(w.drew.length, 'Drew', `of ${count(w.players, 'player')}`)}
${tile(w.drawn, 'Pixels drawn', before)}
</tr></table>
${names.length ? `<p style="${H}">Who joined</p><p style="${P}">${names.map(esc).join(', ')}</p>` : ''}
${
  top.length
    ? `<p style="${H}">Who drew the most</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:15px;line-height:1.6">${top
        .map(
          (p, i) =>
            `<tr><td width="24" style="color:#666">${i + 1}</td><td><span style="display:inline-block;width:10px;height:10px;background:${colorToHex(TEAM_COLORS[p.team])}"></span> ${esc(unlinked(p.username))} <span style="color:#666">(${TEAM_NAMES[p.team]})</span></td><td align="right">${p.n.toLocaleString('en-US')}</td></tr>`,
        )
        .join('')}</table>`
    : ''
}
<p style="${H}">Pixels each team holds now</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:15px;line-height:1.7">${TEAMS.map(
      (t) =>
        `<tr><td width="58">${TEAM_NAMES[t]}</td><td>${
          w.teams[t]
            ? `<div style="width:${Math.max(1, Math.round((w.teams[t] / most) * 100))}%;height:12px;background:${colorToHex(TEAM_COLORS[t])};border-radius:0 4px 4px 0"></div>`
            : ''
        }</td><td align="right" width="80">${w.teams[t].toLocaleString('en-US')}</td></tr>`,
    ).join('')}</table>
${reports ? `<p style="margin:20px 0 0;font-size:15px;line-height:1.5">${reports}</p>` : ''}
<p style="margin:20px 0 0;font-size:13px;line-height:1.5;color:#666">${why}</p>`),
  };
}
