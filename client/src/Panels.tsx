import { useEffect, useState } from 'react';
import type {
  Account,
  BoardScope,
  Leaderboard,
  LoginProvider,
  Period,
  PlayerStats,
  ReportedPlayer,
  ReportReason,
  ServerConfig,
  Team,
} from '../../shared/protocol';
import { TEAMS, TEAM_NAMES } from '../../shared/protocol';
import { formatDistance } from '../../shared/levels';
import type { Alerts, NoticeKind } from './alerts';
import { api, type SignInProof } from './api';
import { FriendsCard } from './Friends';
import { IconClose, IconHelp, TeamDot } from './icons';
import { AchievementList, LevelCard, levelLine, LevelTag, StreakCard } from './Levels';
import { SignInButton } from './SignInButtons';
import { isBlocked, keepBlocked, setBlocked, useBlocked } from './blocked';
import { SERVER, viewOnly } from './native';

const fmt = (n: number) => n.toLocaleString();

export function Sheet({
  title,
  subtitle,
  onClose,
  actions,
  footer,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  /** More buttons in the header, before Close. */
  actions?: React.ReactNode;
  /** Stays in sight below what scrolls. */
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <aside className="sheet" role="dialog" aria-label={title}>
      <header className="sheet-head">
        <div>
          <h2>{title}</h2>
          {subtitle && <p className="sheet-sub">{subtitle}</p>}
        </div>
        <div className="sheet-actions">
          {actions}
          <button className="icon-btn ghost" onClick={onClose} aria-label="Close">
            <IconClose />
          </button>
        </div>
      </header>
      <div className="sheet-body">{children}</div>
      {footer}
    </aside>
  );
}

/** The four teams' pixels: a bar split between them, and each team's count (leader first). */
export function TeamScore({ teams }: { teams: Record<Team, number> }) {
  const total = TEAMS.reduce((n, t) => n + teams[t], 0);
  const order = [...TEAMS].sort((a, b) => teams[b] - teams[a]);
  return (
    <div className="team-score">
      <div className="team-score-bar" aria-hidden>
        {total ? TEAMS.map((t) => <span key={t} className={t} style={{ width: `${(teams[t] / total) * 100}%` }} />) : <span className="none" />}
      </div>
      <div className="team-score-labels">
        {order.map((t) => (
          <span key={t}>
            <TeamDot team={t} /> {TEAM_NAMES[t]} <b>{fmt(teams[t])}</b>
          </span>
        ))}
      </div>
    </div>
  );
}

// (On the website, only the big ones: it doesn't know where you are, and doesn't show strangers who
// draws in which neighbourhood.)
const SCOPE_TABS: { id: BoardScope; label: string }[] = [
  ...(viewOnly
    ? []
    : ([
        { id: 'hood', label: 'Local' },
        { id: 'city', label: 'City' },
      ] as const)),
  { id: 'country', label: 'Country' },
  { id: 'world', label: 'World' },
];
const PERIOD_TABS: { id: Period; label: string }[] = [
  { id: 'day', label: 'Day' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'year', label: 'Year' },
  { id: 'all', label: 'All time' },
];
const PERIOD_TEXT: Record<Period, string> = {
  day: 'in the past day',
  week: 'in the past week',
  month: 'in the past 30 days',
  year: 'in the past year',
  all: '',
};
const AREA_WORD: Record<'hood' | 'city' | 'country', string> = { hood: 'neighbourhood', city: 'city', country: 'country' };

/** Says which area a board is for, or why it has none yet. */
function AreaLine({ scope, board, state }: { scope: Exclude<BoardScope, 'world'>; board: Leaderboard | null; state: BoardState }) {
  const word = AREA_WORD[scope];
  if (state === 'error' && !board) return <span className="muted">Couldn't load this leaderboard.</span>;
  if (!board) return <span className="muted">Finding your {word}…</span>;
  const area = board.area;
  if (!area) return null;
  if (area.id) return <span className="area-title">{area.name}</span>;
  const status = area.status;
  const why =
    status === 'pending'
      ? `Looking up your ${word} on OpenStreetMap…`
      : status === 'failed'
        ? `Couldn't reach OpenStreetMap to find your ${word}. Trying again shortly.`
        : status === 'off'
          ? scope === 'hood'
            ? null
            : `${word[0].toUpperCase()}${word.slice(1)} leaderboards are turned off on this server.`
          : scope === 'hood'
            ? 'OpenStreetMap has no neighbourhood or town boundary here.'
            : `OpenStreetMap has no ${word} here.`;
  return (
    <>
      <span className="area-title">{area.name}</span>
      {why && <span className="muted small area-status">{why}</span>}
    </>
  );
}

export type BoardState = 'loading' | 'ready' | 'error';

export function LeaderboardPanel({
  scope,
  onScope,
  period,
  onPeriod,
  board,
  state,
  me,
  onClose,
  onOpenPlayer,
  picked,
  onBackToMine,
  onShowOnMap,
  mapNote,
  mapStatus,
}: {
  scope: BoardScope;
  onScope: (s: BoardScope) => void;
  period: Period;
  onPeriod: (p: Period) => void;
  /** The board for this area and time frame, once loaded. */
  board: Leaderboard | null;
  state: BoardState;
  me: PlayerStats | null;
  onClose: () => void;
  onOpenPlayer: (u: string) => void;
  /** The board is for an area picked on the map, not the one you are in. */
  picked: boolean;
  onBackToMine: () => void;
  onShowOnMap: () => void;
  /** Why no borders are drawn (e.g. zoomed out too far). */
  mapNote: string | null;
  /** Borders still loading here, or not loaded yet (shown under the hint). */
  mapStatus: string | null;
}) {
  const rows = board?.entries ?? [];
  const blocked = useBlocked();
  useEffect(() => keepBlocked(board?.entries ?? []), [board]);
  // Equal scores share a rank (1, 1, 3), matching the rank on profiles.
  const ranks: number[] = [];
  rows.forEach((r, i) => ranks.push(i > 0 && r.value === rows[i - 1].value ? ranks[i - 1] : i + 1));
  const when = PERIOD_TEXT[period];
  const you = board?.you;
  const players = board
    ? scope === 'world' && period === 'all'
      ? `${fmt(board.players)} ${board.players === 1 ? 'player' : 'players'} on paper.irl`
      : [fmt(board.players), board.players === 1 ? 'player' : 'players', 'drew', scope === 'world' ? '' : 'here', when].filter(Boolean).join(' ')
    : null;
  // Your own place stays in sight, however far down the list you are.
  const mine = me && you && (
    <div className="board-me">
      <span className="name">
        You <LevelTag level={me.level} />
      </span>
      <span className="muted">{you.rank ? `#${fmt(you.rank)}` : '—'}</span>
      <span className="value">{fmt(you.value)}</span>
    </div>
  );
  return (
    <Sheet title="Leaderboard" subtitle="Who holds the most pixels" onClose={onClose} footer={mine}>
      <div className="tabs scopes" role="tablist" aria-label="Area">
        {SCOPE_TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={scope === t.id} className={scope === t.id ? 'active' : ''} onClick={() => onScope(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="periods" role="radiogroup" aria-label="Time frame">
        {PERIOD_TABS.map((t) => (
          <button key={t.id} role="radio" aria-checked={period === t.id} className={period === t.id ? 'active' : ''} onClick={() => onPeriod(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      {scope !== 'world' && (picked || !viewOnly) && (
        <div className="area-name">
          <AreaLine scope={scope} board={board} state={state} />
          {(board?.area?.id || picked) && (
            <span className="area-actions">
              {board?.area?.id && (
                <button className="link small-link" onClick={onShowOnMap}>
                  Show on map
                </button>
              )}
              {picked && !viewOnly && (
                <button className="link small-link" onClick={onBackToMine}>
                  Back to your {AREA_WORD[scope]}
                </button>
              )}
            </span>
          )}
        </div>
      )}
      {board && <TeamScore teams={board.teams} />}
      {(board || state === 'loading' || !viewOnly) && (
        <p className="muted small">
          {period === 'all'
            ? 'Pixels each player holds right now: ones they drew that no other team has drawn over since.'
            : `Pixels each player still holds that they drew ${when}.`}
        </p>
      )}
      <ol className={`board${state === 'loading' && board ? ' stale' : ''}`}>
        {!board && state === 'loading' && <li className="empty muted">Loading…</li>}
        {board && rows.length === 0 && (
          <li className="empty muted">{period === 'all' ? 'No pixels here yet. Be the first.' : `Nobody has drawn here ${when}. Be the first.`}</li>
        )}
        {rows.map((r, i) => (
          <li key={r.username} className={r.username === me?.username ? 'me' : ''}>
            <button onClick={() => onOpenPlayer(r.username)}>
              <span className="rank">{r.value ? ranks[i] : '—'}</span>
              <span className="name">
                <TeamDot team={r.team} />
                {r.username !== me?.username && isBlocked(blocked, r) ? (
                  <span className="blocked-name">Blocked player</span>
                ) : (
                  <>
                    <span className="who">{r.username}</span>
                    <LevelTag level={r.level} />
                  </>
                )}
              </span>
              <span className="value">{fmt(r.value)}</span>
            </button>
          </li>
        ))}
      </ol>
      {players && <p className="muted small center">{players}</p>}
      {scope !== 'world' && (
        <p className="muted small map-hint">
          {mapNote ?? `Tap any ${AREA_WORD[scope]} on the map to see its leaderboard.`}
          {!mapNote && ' Each is colored by the team with the most pixels there.'}
          {viewOnly && ' The app also has leaderboards for cities and neighborhoods.'}
        </p>
      )}
      {scope !== 'world' && mapStatus && (
        <p className="muted small map-status" role="status">
          {mapStatus}
        </p>
      )}
    </Sheet>
  );
}

/** Under your username in your profile: changing it, or why you can't (`locked`: the owner gave it to you). */
function Username({ username, locked, onRename }: { username: string; locked: boolean; onRename: (to: string) => Promise<void> }) {
  /** The one being typed (null: not changing it). */
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (locked) return <p className="small muted own-name">The game’s owner gave you this username, so you can’t change it.</p>;
  if (draft === null) {
    return (
      <button className="link small-link own-name" onClick={() => setDraft(username)}>
        Change username
      </button>
    );
  }
  const close = () => {
    setDraft(null);
    setError('');
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onRename(draft.trim());
      close();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="pw-form own-name-form" onSubmit={submit}>
      <label className="small" htmlFor="new-username">
        <b>New username</b>
      </label>
      <input
        id="new-username"
        autoFocus
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          setError('');
        }}
        aria-describedby="new-username-note"
        aria-invalid={!!error}
        maxLength={20}
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
      />
      {error && (
        <p className="small error" role="alert">
          {error}
        </p>
      )}
      <p id="new-username-note" className="small muted">
        3–20 letters, numbers, dots, dashes or underscores. You can change it twice a day. Someone else can take your old one.
      </p>
      <div className="pw-actions">
        <button className="secondary" disabled={busy || draft.trim().length < 3 || draft.trim() === username}>
          {busy ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="link" onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Deleting your account, behind a confirmation: your password, or your username typed out. */
function DeleteAccount({
  token,
  username,
  hasPassword,
  onDeleted,
}: {
  token: string;
  username: string;
  hasPassword: boolean;
  onDeleted: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [proof, setProof] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!open) {
    return (
      <button className="link danger small-link" onClick={() => setOpen(true)}>
        Delete account…
      </button>
    );
  }
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.deleteAccount(token, hasPassword ? { password: proof } : { username: proof });
      onDeleted();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  return (
    <form className="pw-form delete-account" onSubmit={submit}>
      <p className="small">
        <strong>Delete your account?</strong> Your pixels come off the map, and your account, trips, achievements, email
        and sign-ins are erased for good. This can't be undone.
      </p>
      {hasPassword ? (
        <input
          type="password"
          placeholder="Your password"
          aria-label="Your password"
          value={proof}
          onChange={(e) => setProof(e.target.value)}
          autoComplete="current-password"
        />
      ) : (
        <input
          placeholder={`Type ${username} to confirm`}
          aria-label="Your username"
          value={proof}
          onChange={(e) => setProof(e.target.value)}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
        />
      )}
      {error && <p className="small error">{error}</p>}
      <div className="pw-actions">
        <button className="danger-btn" disabled={busy || !proof.trim()}>
          {busy ? 'Deleting…' : 'Delete my account'}
        </button>
        <button
          type="button"
          className="link"
          onClick={() => {
            setOpen(false);
            setProof('');
            setError('');
          }}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function PasswordForm({
  token,
  hasPassword,
  nudge,
  onDone,
  onCancel,
}: {
  token: string;
  hasPassword: boolean;
  /** Say why to set one (there is no other way to log in to this account). */
  nudge?: boolean;
  onDone: (message: string) => void;
  onCancel?: () => void;
}) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await api.setPassword(token, next, hasPassword ? current : undefined);
      onDone(
        r.signedOutOthers
          ? 'Password changed. Your other devices were logged out.'
          : hasPassword
            ? 'Password changed.'
            : 'Password saved. You can now log in on your other devices.',
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="pw-form" onSubmit={submit}>
      {nudge && <p className="small notice">Set a password so you can log in to this account on your other devices.</p>}
      {hasPassword && (
        <input type="password" placeholder="Current password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
      )}
      <input
        type="password"
        placeholder={hasPassword ? 'New password' : 'Password (6+ characters)'}
        value={next}
        onChange={(e) => setNext(e.target.value)}
        autoComplete="new-password"
      />
      {error && <p className="small error">{error}</p>}
      <div className="pw-actions">
        <button className="secondary" disabled={busy || next.length < 6 || (hasPassword && !current)}>
          {busy ? 'Saving…' : hasPassword ? 'Change password' : 'Set password'}
        </button>
        {onCancel && (
          <button type="button" className="link" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

/** An on/off switch, like the iPhone's own. `labelledBy`, `describedBy`: ids of the texts next to it. */
function Switch({ on, busy, onFlip, labelledBy, describedBy }: { on: boolean; busy?: boolean; onFlip: (on: boolean) => void; labelledBy: string; describedBy?: string }) {
  return (
    <button
      type="button"
      role="switch"
      className="switch"
      aria-checked={on}
      aria-busy={busy}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onClick={() => !busy && onFlip(!on)}
    >
      <span />
    </button>
  );
}

const NOTICE_TEXT: Record<NoticeKind, { when: string; what: string }> = {
  land: {
    when: 'Your land is taken',
    what: 'When another team takes some of your pixels: at most every few hours, and never at night.',
  },
  streak: {
    when: 'Your streak is about to end',
    what: 'A reminder in the evening if you haven’t drawn that day.',
  },
  stopped: {
    when: 'Drawing stops by itself',
    what: 'If you haven’t moved for an hour with your phone locked, for example, or paper.irl was closed while you were drawing.',
  },
  joined: {
    when: 'A new account is made',
    what: 'With their username, right away, day or night. Only you have this switch.',
  },
};

/** The notifications this iPhone gets, each with a switch. `canTest`: may send one to try them out. */
function NotificationSettings({ token, alerts, canTest }: { token: string; alerts: Alerts; canTest: boolean }) {
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  /** The switch being flipped, and which way: it shows there at once, and goes back if that fails. */
  const [flipping, setFlipping] = useState<{ kind: NoticeKind; on: boolean } | null>(null);
  const [testing, setTesting] = useState(false);
  const flip = async (kind: NoticeKind, on: boolean) => {
    if (flipping) return;
    setFlipping({ kind, on });
    setError('');
    setNote('');
    try {
      await (on ? alerts.turnOn(kind) : alerts.turnOff(kind));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setFlipping(null);
    }
  };
  const test = async () => {
    setTesting(true);
    setError('');
    setNote('Lock your phone now: the test comes in about 5 seconds.');
    try {
      await api.alerts.test(token);
      setNote('The test is sent.');
    } catch (e) {
      setNote('');
      setError((e as Error).message);
    } finally {
      setTesting(false);
    }
  };
  // (The test comes from the server, like these. The phone makes the other one itself.)
  const testable = canTest && alerts.kinds.some((k) => k !== 'stopped' && alerts.state(k) === 'on');
  return (
    <div className="logins">
      <h4>Notifications</h4>
      {note && <p className="small ok-note" role="status">{note}</p>}
      {error && <p className="small error" role="alert">{error}</p>}
      {alerts.kinds.some((k) => alerts.state(k) === 'blocked') && (
        <p className="small notice" role="status">
          Your iPhone doesn’t let paper.irl send notifications.{' '}
          <a className="link inline" href="app-settings:">Open its settings</a>, tap <b>Notifications</b> and allow them.
        </p>
      )}
      {alerts.kinds.map((kind) => {
        const { when, what } = NOTICE_TEXT[kind];
        return (
          <div key={kind} className="login-row switch-row">
            <span className="switch-text">
              <span id={`notice-${kind}`} className="login-name">{when}</span>
              <span id={`notice-${kind}-what`} className="small muted">{what}</span>
            </span>
            <Switch
              on={flipping?.kind === kind ? flipping.on : alerts.state(kind) === 'on'}
              busy={flipping?.kind === kind}
              onFlip={(on) => void flip(kind, on)}
              labelledBy={`notice-${kind}`}
              describedBy={`notice-${kind}-what`}
            />
          </div>
        );
      })}
      {testable && (
        <button className="link small-link notice-test" disabled={testing} onClick={() => void test()}>
          Send a test notification
        </button>
      )}
    </div>
  );
}

const PROVIDER_NAMES: Record<LoginProvider, string> = { google: 'Google', apple: 'Apple' };

/** Your ways to log in: email (for resetting the password), Google, Apple, and the password. */
function LoginMethods({
  token,
  account,
  signIn,
  onAccount,
}: {
  token: string;
  account: Account;
  signIn: ServerConfig['signIn'] | null;
  onAccount: (a: Account) => void;
}) {
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editingEmail, setEditingEmail] = useState(false);
  const [draft, setDraft] = useState('');
  const [showPw, setShowPw] = useState(false);
  const act = async (work: () => Promise<{ account: Account }>, done: string, after?: () => void) => {
    setBusy(true);
    setError('');
    setNote('');
    try {
      onAccount((await work()).account);
      setNote(done);
      after?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const sendLink = (email: string) =>
    act(() => api.setEmail(token, email), `We sent a link to ${email}. Open it to confirm your email.`, () => setEditingEmail(false));
  const connect = (p: LoginProvider, proof: SignInProof) =>
    act(() => api.linkLogin(token, p, proof), `${PROVIDER_NAMES[p]} is connected. You can log in with it from now on.`);
  const providers = (['google', 'apple'] as const).filter((p) => account.logins.includes(p) || signIn?.[p]);
  const emailShown = !!(signIn?.email || account.email || account.pendingEmail);
  const noWayIn = !account.hasPassword && !account.logins.length;
  return (
    <div className="logins">
      <h4>Logging in</h4>
      {note && <p className="small ok-note" role="status">{note}</p>}
      {error && <p className="small error" role="alert">{error}</p>}

      {emailShown && (
        <div className="login-row">
          <div className="login-head">
            <span className="login-name">Email</span>
            {!editingEmail && (
              <span className="login-actions">
                {signIn?.email && (
                  <button className="link small-link" disabled={busy} onClick={() => { setDraft(account.pendingEmail ?? ''); setEditingEmail(true); setNote(''); setError(''); }}>
                    {account.email || account.pendingEmail ? 'Change' : 'Add'}
                  </button>
                )}
                {account.email && (
                  <button className="link small-link" disabled={busy} onClick={() => act(() => api.setEmail(token, null), 'Your email is removed.')}>
                    Remove
                  </button>
                )}
              </span>
            )}
          </div>
          <span className="small muted login-what">
            {account.email ?? 'None yet. Add one to reset your password if you forget it, and to get news about the game.'}
          </span>
          {account.pendingEmail && !editingEmail && (
            <p className="small notice login-pending">
              Waiting for you to confirm <b>{account.pendingEmail}</b>: open the link we sent there.{' '}
              <button className="link inline" disabled={busy} onClick={() => sendLink(account.pendingEmail!)}>Send again</button>
              {' · '}
              <button className="link inline" disabled={busy} onClick={() => act(() => api.cancelEmail(token), 'Cancelled.')}>Cancel</button>
            </p>
          )}
          {editingEmail && (
            <form
              className="pw-form"
              onSubmit={(e) => {
                e.preventDefault();
                sendLink(draft.trim());
              }}
            >
              <input
                type="email"
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="you@example.com"
                maxLength={254}
                autoComplete="email"
                autoCapitalize="off"
                spellCheck={false}
              />
              <div className="pw-actions">
                <button className="secondary" disabled={busy || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.trim())}>
                  {busy ? 'Sending…' : 'Send confirmation link'}
                </button>
                <button type="button" className="link" onClick={() => setEditingEmail(false)}>
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {providers.map((p) => {
        const on = account.logins.includes(p);
        const id = signIn?.[p];
        return (
          <div className="login-row" key={p}>
            <div className="login-head">
              <span className="login-name">{PROVIDER_NAMES[p]}</span>
              {on && (
                <span className="login-actions">
                  <button
                    className="link small-link"
                    disabled={busy}
                    onClick={() => act(() => api.unlinkLogin(token, p), `${PROVIDER_NAMES[p]} is disconnected.`)}
                  >
                    Disconnect
                  </button>
                </span>
              )}
            </div>
            <span className="small muted login-what">{on ? 'Connected' : `Not connected. Connect it to log in with ${PROVIDER_NAMES[p]} too.`}</span>
            {!on && id && (
              <div className={`login-connect${busy ? ' busy' : ''}`}>
                <SignInButton provider={p} clientId={id} onProof={(proof) => connect(p, proof)} onError={setError} />
              </div>
            )}
          </div>
        );
      })}

      <div className="login-row">
        <div className="login-head">
          <span className="login-name">Password</span>
          {!noWayIn && !showPw && (
            <span className="login-actions">
              <button className="link small-link" onClick={() => { setShowPw(true); setNote(''); setError(''); }}>
                {account.hasPassword ? 'Change' : 'Set one'}
              </button>
            </span>
          )}
        </div>
        {!noWayIn && !showPw && <span className="small muted login-what">{account.hasPassword ? 'Set' : 'None'}</span>}
        {(noWayIn || showPw) && (
          <PasswordForm
            token={token}
            hasPassword={account.hasPassword}
            nudge={noWayIn}
            onCancel={noWayIn ? undefined : () => setShowPw(false)}
            onDone={(n) => {
              setShowPw(false);
              setNote(n);
              setError('');
              onAccount({ ...account, hasPassword: true });
            }}
          />
        )}
      </div>
    </div>
  );
}

type Say = (text: string, tone?: 'ok' | 'info' | 'error') => void;

const REPORT_REASONS: { id: ReportReason; label: string }[] = [
  { id: 'name', label: 'Offensive username' },
  { id: 'cheating', label: 'Cheating (faking their location)' },
  { id: 'other', label: 'Something else' },
];
const REASON_TEXT: Record<ReportReason, string> = { name: 'Offensive username', cheating: 'Cheating', other: 'Something else' };

/** How long ago, in words: "just now", "5 min ago", "3 h ago", "2 days ago". */
const ago = (at: number) => {
  const min = Math.round((Date.now() - at) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return `${d} ${d === 1 ? 'day' : 'days'} ago`;
};

/** Reporting a player to whoever looks after the game: why, and a note. */
function ReportForm({ token, player, onSent, onCancel }: { token: string; player: PlayerStats; onSent: () => void; onCancel: () => void }) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason) return;
    setBusy(true);
    setError('');
    try {
      await api.report(token, player, reason, note.trim());
      onSent();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  return (
    <form className="pw-form report-form" onSubmit={submit}>
      <p className="small">
        <strong>Report this player?</strong> Tell us what's wrong. Reports are private: the player isn't told who sent one.
      </p>
      <div className="report-reasons" role="radiogroup" aria-label="Why">
        {REPORT_REASONS.map((r) => (
          <label key={r.id}>
            <input type="radio" name="reason" checked={reason === r.id} onChange={() => setReason(r.id)} /> {r.label}
          </label>
        ))}
      </div>
      <textarea
        placeholder="Anything else we should know? (optional)"
        aria-label="Note"
        maxLength={300}
        rows={3}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      {error && <p className="small error">{error}</p>}
      <div className="pw-actions">
        <button className="secondary" disabled={busy || !reason}>
          {busy ? 'Sending…' : 'Send report'}
        </button>
        <button type="button" className="link" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** What you can do about another player: report them, block them (hide their name from you). */
function PlayerActions({
  player,
  token,
  blocked,
  onReported,
}: {
  player: PlayerStats;
  token: string | null;
  blocked: boolean;
  onReported: () => void;
}) {
  const [reporting, setReporting] = useState(false);
  const [sent, setSent] = useState(false);
  return (
    <div className="player-actions">
      {sent && (
        <p className="small ok-note" role="status">
          Thanks. Your report was sent{blocked ? '.' : '. You can also block this player to hide their name from you.'}
        </p>
      )}
      {reporting && token ? (
        <ReportForm
          token={token}
          player={player}
          onSent={() => {
            setReporting(false);
            setSent(true);
            onReported();
          }}
          onCancel={() => setReporting(false)}
        />
      ) : (
        <div className="pw-actions">
          {token && !sent && (
            <button className="link small-link" onClick={() => setReporting(true)}>
              Report…
            </button>
          )}
          <button className="link small-link" onClick={() => setBlocked(player, !blocked)}>
            {blocked ? 'Unblock' : 'Block'}
          </button>
        </div>
      )}
      {!token && <p className="small muted">Log in to report a player.</p>}
      {!reporting && (
        <p className="small muted">
          {blocked
            ? 'You blocked this player: their name is hidden from you on this device.'
            : 'Blocking hides their name from you on this device. They are not told.'}
        </p>
      )}
    </div>
  );
}

/**
 * For whoever looks after the game, on another player's profile: their reports, rename, remove,
 * and a link to set a new password for a player who forgot theirs and got in touch.
 */
function OwnerTools({
  player,
  token,
  version,
  onRenamed,
  onRemoved,
  say,
}: {
  player: PlayerStats;
  token: string;
  /** Changes when a report is sent from this profile (to show it too). */
  version: number;
  onRenamed: (to: string) => void;
  onRemoved: () => void;
  say: Say;
}) {
  const { username, key } = player;
  /** The reports about them, and their names. */
  const [about, setAbout] = useState<ReportedPlayer | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  /** What to confirm before it's done. */
  const [confirm, setConfirm] = useState<null | 'rename' | 'remove'>(null);
  const [resetUrl, setResetUrl] = useState('');
  useEffect(() => {
    let current = true;
    setResetUrl('');
    api.admin.player(token, { username, key }).then(
      (r) => current && setAbout(r.player),
      (e: Error) => current && setError(e.message),
    );
    return () => {
      current = false;
    };
  }, [username, key, token, version]);
  const act = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="owner-tools">
      <h4>Owner tools</h4>
      {about && <ReportList reports={about.reports} empty="Nobody has reported this player." />}
      {about && <NamesBefore player={about} />}
      {about?.nameLocked && (
        <p className="small muted">
          You gave them this name, so they can’t change it.{' '}
          <button
            className="link inline"
            disabled={busy}
            onClick={() =>
              act(async () => {
                await api.admin.unlockName(token, player);
                setAbout({ ...about, nameLocked: undefined });
                say(`${username} can change their username again.`, 'ok');
              })
            }
          >
            Let them change it
          </button>
        </p>
      )}
      {error && <p className="small error" role="alert">{error}</p>}
      {confirm === 'rename' ? (
        <div className="pw-form report-form">
          <p className="small">
            <strong>Give {username} a plain name?</strong> They’ll be called “player” and a number. They can’t change that
            themselves, and nobody can use their old name.
          </p>
          <div className="pw-actions">
            <button
              className="secondary"
              disabled={busy}
              onClick={() =>
                act(async () => {
                  const r = await api.admin.rename(token, player);
                  say(`${username} is now ${r.username}.`, 'ok');
                  onRenamed(r.username);
                })
              }
            >
              {busy ? 'Changing…' : 'Give a plain name'}
            </button>
            <button className="link" onClick={() => setConfirm(null)}>
              Cancel
            </button>
          </div>
        </div>
      ) : confirm === 'remove' ? (
        <div className="pw-form delete-account">
          <p className="small">
            <strong>Remove {username}?</strong> Their account and pixels are deleted for good, as if they deleted it themselves.
          </p>
          <div className="pw-actions">
            <button
              className="danger-btn"
              disabled={busy}
              onClick={() =>
                act(async () => {
                  await api.admin.remove(token, player);
                  say(`${username} was removed.`, 'ok');
                  onRemoved();
                })
              }
            >
              {busy ? 'Removing…' : 'Remove player'}
            </button>
            <button className="link" onClick={() => setConfirm(null)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="pw-actions wrap">
          <button className="link small-link" disabled={busy} onClick={() => setConfirm('rename')}>
            Give a plain name…
          </button>
          {!!about?.reports.length && (
            <button
              className="link small-link"
              disabled={busy}
              onClick={() =>
                act(async () => {
                  await api.admin.dismiss(token, player);
                  setAbout({ ...about, reports: [] });
                  say('Reports dismissed.', 'ok');
                })
              }
            >
              Dismiss reports
            </button>
          )}
          <button
            className="link small-link"
            disabled={busy}
            onClick={() =>
              act(async () => {
                setResetUrl((await api.admin.resetLink(token, player)).url);
              })
            }
          >
            Password reset link
          </button>
          <button className="link small-link danger" disabled={busy} onClick={() => setConfirm('remove')}>
            Remove player…
          </button>
        </div>
      )}
      {resetUrl && (
        <>
          <label className="field">
            <span>Password reset link</span>
            <input readOnly value={resetUrl} onFocus={(e) => e.currentTarget.select()} spellCheck={false} />
          </label>
          <p className="small muted">
            Send it to {username} only once you're sure the account is theirs. It works once, within a day, and logs
            them out on their other devices.{' '}
            <button
              className="link inline"
              onClick={() => {
                const copied = navigator.clipboard?.writeText(resetUrl);
                if (!copied) return say('Select the link and copy it.', 'error');
                copied.then(
                  () => say('Link copied.', 'ok'),
                  () => say('Select the link and copy it.', 'error'),
                );
              }}
            >
              Copy it
            </button>
          </p>
        </>
      )}
    </div>
  );
}

/** What a player was called before, if they had other usernames. */
function NamesBefore({ player: { formerly } }: { player: ReportedPlayer }) {
  return formerly ? <p className="small muted names-before">Before: {formerly.join(', ')}</p> : null;
}

function ReportList({ reports, empty }: { reports: ReportedPlayer['reports']; empty: string }) {
  if (!reports.length) return <p className="small muted">{empty}</p>;
  return (
    <ul className="report-list">
      {reports.map((r) => (
        <li key={`${r.by}-${r.at}`} className="small">
          <b>{REASON_TEXT[r.reason] ?? r.reason}</b>
          {r.note && <> · “{r.note}”</>}
          <span className="muted"> · {r.by}, {ago(r.at)}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * For whoever looks after the game, on their own profile: the players others have reported, and
 * any player's profile by name (e.g. to send a password reset link to a player who got in touch).
 */
function OwnerReports({ token, onOpenPlayer }: { token: string; onOpenPlayer: (u: string) => void }) {
  const [players, setPlayers] = useState<ReportedPlayer[] | null>(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [notFound, setNotFound] = useState('');
  useEffect(() => {
    let current = true;
    api.admin.reports(token).then(
      (r) => current && setPlayers(r.players),
      (e: Error) => current && setError(e.message),
    );
    return () => {
      current = false;
    };
  }, [token]);
  return (
    <div className="owner-tools">
      <h4>Reports</h4>
      {error && <p className="small error">{error}</p>}
      {!players && !error && <p className="small muted">Loading…</p>}
      {players?.length === 0 && <p className="small muted">No reports right now.</p>}
      {players?.map((p) => (
        <div key={p.key} className="reported">
          <div className="reported-head">
            <button className="link" onClick={() => onOpenPlayer(p.username)}>
              <TeamDot team={p.team} /> {p.username}
            </button>
            <button
              className="link small-link"
              onClick={() =>
                api.admin.dismiss(token, p).then(
                  () => setPlayers((list) => list?.filter((q) => q.key !== p.key) ?? null),
                  (e: Error) => setError(e.message),
                )
              }
            >
              Dismiss
            </button>
          </div>
          <ReportList reports={p.reports} empty="" />
          <NamesBefore player={p} />
        </div>
      ))}
      {!!players?.length && <p className="small muted">Open a player to rename or remove them; Dismiss when there's nothing to do.</p>}
      <form
        className="find-player"
        onSubmit={(e) => {
          e.preventDefault();
          setNotFound('');
          // (Also by a username they had before, if nobody else has it now.)
          api.admin.player(token, { username: name.trim() }).then(
            (r) => onOpenPlayer(r.player.username),
            (err: Error) => setNotFound(err.message),
          );
        }}
      >
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Any player's username"
          aria-label="Open a player's profile by username"
          maxLength={20}
          autoCapitalize="off"
          autoComplete="off"
          spellCheck={false}
        />
        <button className="link small-link" disabled={!name.trim()}>
          Open
        </button>
      </form>
      {notFound && <p className="small error" role="alert">{notFound}</p>}
    </div>
  );
}

export function ProfilePanel({
  username,
  me,
  token,
  players,
  onClose,
  onSignOut,
  onDeleted,
  config,
  friendNews,
  alerts,
  today,
  onAccount,
  onRename,
  onTutorial,
  onOpenPlayer,
  say,
}: {
  username: string;
  me: PlayerStats | null;
  token: string | null;
  players: number | undefined;
  onClose: () => void;
  onSignOut: () => void;
  /** Your account was deleted. */
  onDeleted: () => void;
  /** What the server says about itself: the ways to log in, and where to invite friends to. */
  config: ServerConfig | null;
  /** Goes up when there is news about friends you invited. */
  friendNews: number;
  /** Alerts on this phone. */
  alerts: Alerts;
  /** Today's day number (see shared/streak.ts). */
  today: number;
  /** Your ways to log in changed. */
  onAccount: (a: Account) => void;
  /** Gives you another username, or throws why you can't have it. */
  onRename: (to: string) => Promise<void>;
  /** Shows how to play again. */
  onTutorial: () => void;
  /** Opens another player's profile (a friend's, or from the owner's list of reports, or after renaming one). */
  onOpenPlayer: (u: string) => void;
  /** Shows a short message. */
  say: Say;
}) {
  const isMe = me?.username === username;
  const [reported, setReported] = useState(0);
  const [other, setOther] = useState<PlayerStats | null>(null);
  const blockedList = useBlocked();
  const blocked = !isMe && !!other && isBlocked(blockedList, other);
  useEffect(() => keepBlocked(other ? [other] : []), [other]);
  const [err, setErr] = useState('');
  useEffect(() => {
    setErr('');
    if (isMe) return;
    setOther(null);
    // (Another player opened meanwhile: this answer is old news.)
    let current = true;
    api.player(username).then(
      (p) => current && setOther(p),
      (e: Error) => current && setErr(e.message),
    );
    return () => {
      current = false;
    };
  }, [username, isMe]);
  const s = isMe ? me : other;
  return (
    <Sheet
      title={isMe ? 'Your profile' : 'Player'}
      onClose={onClose}
      actions={
        isMe &&
        token && (
          <button className="icon-btn ghost help-btn" onClick={onTutorial} aria-label="How to play" title="How to play">
            <IconHelp />
          </button>
        )
      }
    >
      {err && <p className="muted">{err}</p>}
      {s && (
        <div className="profile">
          <div className={`avatar ${s.team}`} aria-hidden>
            {blocked ? '?' : s.username.slice(0, 1).toUpperCase()}
          </div>
          <h3>{blocked ? 'Blocked player' : s.username}</h3>
          {isMe && token && me?.account && <Username username={me.username} locked={!!me.account.nameLocked} onRename={onRename} />}
          <span className={`team-badge ${s.team}`}>Team {TEAM_NAMES[s.team]}</span>
          {isMe && me?.progress ? (
            <LevelCard counts={me.progress} />
          ) : (
            typeof s.level === 'number' && <p className="level-line">{levelLine(s.level)}</p>
          )}
          {isMe && me?.progress && me.streak !== undefined && <StreakCard streak={me.streak} best={me.progress.streak} today={today} />}
          {isMe && me && token && <FriendsCard me={me} token={token} config={config} version={friendNews} onOpenPlayer={onOpenPlayer} say={say} />}
          <div className="stats">
            <div className="stat">
              <span className="stat-value">{fmt(s.owned)}</span>
              <span className="stat-label">Pixels held</span>
              <span className="stat-rank">{s.owned > 0 ? `#${fmt(s.rank)}${players ? ` of ${fmt(players)}` : ''}` : 'Not ranked yet'}</span>
            </div>
            {isMe && me?.progress && (
              <div className="stat">
                <span className="stat-value">{formatDistance(me.progress.distance)}</span>
                <span className="stat-label">Travelled while drawing</span>
                <span className="stat-rank">{fmt(me.progress.painted)} pixels drawn</span>
              </div>
            )}
          </div>
          {isMe && me?.progress && <AchievementList counts={me.progress} />}
          {!isMe && !viewOnly && (
            <PlayerActions key={`actions:${s.username}`} player={s} token={token} blocked={blocked} onReported={() => setReported((n) => n + 1)} />
          )}
          {!isMe && token && me?.isAdmin && (
            <OwnerTools
              key={`owner:${s.username}`}
              player={s}
              token={token}
              version={reported}
              say={say}
              onRenamed={onOpenPlayer}
              onRemoved={onClose}
            />
          )}
          {isMe && (
            <p className="small muted privacy-note">
              Nobody can see which pixels are yours: the map only shows each pixel's team. Leaderboards list how many you hold.{' '}
              <a className="link inline" href={`${SERVER}/privacy`} target="_blank" rel="noopener">
                Privacy policy
              </a>
              {' · '}
              <a className="link inline" href={`${SERVER}/terms`} target="_blank" rel="noopener">
                Terms of use
              </a>
              {' · '}
              <a className="link inline" href={`${SERVER}/support`} target="_blank" rel="noopener">
                Help
              </a>
            </p>
          )}
          {isMe && token && me?.isAdmin && <OwnerReports token={token} onOpenPlayer={onOpenPlayer} />}
          {isMe && token && (
            <div className="account">
              {alerts.kinds.length > 0 && <NotificationSettings token={token} alerts={alerts} canTest={!!(me?.isAdmin || me?.canSetLocation)} />}
              {me?.account && <LoginMethods token={token} account={me.account} signIn={config?.signIn ?? null} onAccount={onAccount} />}
              <button className="link danger" onClick={onSignOut}>Log out on this device</button>
              {me?.account && (
                <DeleteAccount token={token} username={me.username} hasPassword={me.account.hasPassword} onDeleted={onDeleted} />
              )}
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}
