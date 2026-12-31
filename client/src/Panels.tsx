import { useEffect, useState } from 'react';
import type {
  AreaScope,
  BoardScope,
  Leaderboard,
  Period,
  PlayerStats,
  ReportedPlayer,
  ReportReason,
  ServerConfig,
  Team,
} from '../../shared/protocol';
import { isUnsaved, noLogin, TEAMS, TEAM_NAMES } from '../../shared/protocol';
import { api } from './api';
import { ColorHelp } from './Display';
import { FriendActions, FriendsButton, type MyFriends } from './FriendList';
import { IconBack, IconClose, IconFriends, IconHelp, IconSettings, TeamDot } from './icons';
import { countryName, t, type PlainKey } from './lang';
import { AchievementList, LevelCard, levelLine, LevelTag, StreakCard, StreakStat } from './Levels';
import { rich } from './rich';
import { isBlocked, keepBlocked, setBlocked, useBlocked } from './blocked';
import { viewOnly } from './native';
import { useColorBlind } from './teamColors';
import { distanceText, num } from './text';

export function Sheet({
  title,
  subtitle,
  onBack,
  backTo,
  onClose,
  actions,
  footer,
  children,
}: {
  title: string;
  subtitle?: string;
  /** Opened from your profile (or another panel): a button goes back there. */
  onBack?: () => void;
  /** What that button says (not given: back to your profile). */
  backTo?: string;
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
        {onBack && (
          <button className="icon-btn ghost sheet-back" onClick={onBack} aria-label={backTo ?? t('Back to your profile')}>
            <IconBack />
          </button>
        )}
        <div className="sheet-title">
          <h2>{title}</h2>
          {subtitle && <p className="sheet-sub">{subtitle}</p>}
        </div>
        <div className="sheet-actions">
          {actions}
          <button className="icon-btn ghost" onClick={onClose} aria-label={t('Close')}>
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
  const total = TEAMS.reduce((n, team) => n + teams[team], 0);
  const order = [...TEAMS].sort((a, b) => teams[b] - teams[a]);
  return (
    <div className="team-score">
      <div className="team-score-bar" aria-hidden>
        {total ? TEAMS.map((team) => <span key={team} className={team} style={{ width: `${(teams[team] / total) * 100}%` }} />) : <span className="none" />}
      </div>
      <div className="team-score-labels">
        {order.map((team) => (
          <span key={team}>
            <TeamDot team={team} /> {t(TEAM_NAMES[team])} <b>{num(teams[team])}</b>
          </span>
        ))}
      </div>
    </div>
  );
}

// (On the website, only the big ones: it doesn't know where you are, and doesn't show strangers who
// draws in which neighbourhood.)
const SCOPE_TABS: { id: BoardScope; label: PlainKey }[] = [
  ...(viewOnly
    ? []
    : ([
        { id: 'hood', label: 'Local' },
        { id: 'city', label: 'City' },
      ] as const)),
  { id: 'country', label: 'Country' },
  { id: 'world', label: 'World' },
];
/** With the others, once you play. */
const FRIENDS_TAB = { id: 'friends', label: 'Friends' } as const;
const PERIOD_TABS: { id: Period; label: PlainKey }[] = [
  { id: 'day', label: 'Day' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'year', label: 'Year' },
  { id: 'all', label: 'All time' },
];
const PERIOD_TEXT: Record<Exclude<Period, 'all'>, PlainKey> = {
  day: 'in the past day',
  week: 'in the past week',
  month: 'in the past 30 days',
  year: 'in the past year',
};
const AREA_WORD = { hood: 'neighborhood', city: 'city', country: 'country' } as const satisfies Record<AreaScope, PlainKey>;

/** Says which area a board is for, or why it has none yet. */
function AreaLine({ scope, board, state }: { scope: AreaScope; board: Leaderboard | null; state: BoardState }) {
  const word = t(AREA_WORD[scope]);
  if (state === 'error' && !board) return <span className="muted">{t('Couldn’t load this leaderboard.')}</span>;
  if (!board) return <span className="muted">{t('Finding your {word}…', { word })}</span>;
  const area = board.area;
  if (!area) return null;
  if (area.id) return <span className="area-title">{scope === 'country' ? countryName(area.id, area.name) : area.name}</span>;
  const status = area.status;
  const why =
    status === 'pending'
      ? t('Looking up your {word} on OpenStreetMap…', { word })
      : status === 'failed'
        ? t('Couldn’t reach OpenStreetMap to find your {word}. Trying again shortly.', { word })
        : status === 'off'
          ? scope === 'hood'
            ? null
            : scope === 'city'
              ? t('City leaderboards are turned off on this server.')
              : t('Country leaderboards are turned off on this server.')
          : scope === 'hood'
            ? t('OpenStreetMap has no neighborhood or town boundary here.')
            : scope === 'city'
              ? t('OpenStreetMap has no city here.')
              : t('OpenStreetMap has no country here.');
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
  requests,
  onFriends,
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
  /** How many want to be your friend. */
  requests: number;
  /** Opens your friends, to add one or answer. */
  onFriends: () => void;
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
  const area = scope === 'world' || scope === 'friends' ? null : scope;
  // (With nobody else on it, a friends' board says how to get some.)
  const alone = board?.scope === 'friends' && board.players < 2;
  const rows = alone ? [] : (board?.entries ?? []);
  const blocked = useBlocked();
  useEffect(() => keepBlocked(board?.entries ?? []), [board]);
  // Equal scores share a rank (1, 1, 3), matching the rank on profiles.
  const ranks: number[] = [];
  rows.forEach((r, i) => ranks.push(i > 0 && r.value === rows[i - 1].value ? ranks[i - 1] : i + 1));
  const when = period === 'all' ? '' : t(PERIOD_TEXT[period]);
  const you = board?.you;
  const n = board?.players ?? 0;
  const players = !board
    ? null
    : scope === 'friends'
      ? null // (they are all there to see)
      : scope === 'world'
        ? when
          ? t('{n} {n|player|players} drew {when}', { n, when })
          : t('{n} {n|player|players} on Paper.irl', { n })
        : when
          ? t('{n} {n|player|players} drew here {when}', { n, when })
          : t('{n} {n|player|players} drew here', { n });
  // Your own place stays in sight, however far down the list you are.
  const mine = me && you && !alone && (
    <div className="board-me">
      <span className="name">
        {t('You')} <LevelTag level={me.level} />
      </span>
      <span className="muted">{you.rank ? `#${num(you.rank)}` : '—'}</span>
      <span className="value">{num(you.value)}</span>
    </div>
  );
  return (
    <Sheet title={t('Leaderboard')} subtitle={t('Who holds the most pixels')} onClose={onClose} footer={mine}>
      <div className="tabs scopes" role="tablist" aria-label={t('Area')}>
        {(me && !viewOnly ? [...SCOPE_TABS, FRIENDS_TAB] : SCOPE_TABS).map(({ id, label }) => (
          <button key={id} role="tab" aria-selected={scope === id} className={scope === id ? 'active' : ''} onClick={() => onScope(id)}>
            {t(label)}
            {id === 'friends' && requests > 0 && <span className="ask-count" aria-label={t('{n} {n|friend request|friend requests}', { n: requests })}>{requests}</span>}
          </button>
        ))}
      </div>
      <div className="periods" role="radiogroup" aria-label={t('Time frame')}>
        {PERIOD_TABS.map(({ id, label }) => (
          <button key={id} role="radio" aria-checked={period === id} className={period === id ? 'active' : ''} onClick={() => onPeriod(id)}>
            {t(label)}
          </button>
        ))}
      </div>
      {area && (picked || !viewOnly) && (
        <div className="area-name">
          <AreaLine scope={area} board={board} state={state} />
          {(board?.area?.id || picked) && (
            <span className="area-actions">
              {board?.area?.id && (
                <button className="link small-link" onClick={onShowOnMap}>
                  {t('Show on map')}
                </button>
              )}
              {picked && !viewOnly && (
                <button className="link small-link" onClick={onBackToMine}>
                  {t('Back to your {word}', { word: t(AREA_WORD[area]) })}
                </button>
              )}
            </span>
          )}
        </div>
      )}
      {board && scope !== 'friends' && <TeamScore teams={board.teams} />}
      {viewOnly && <ColorHelp />}
      {(board || state === 'loading' || !viewOnly) && !alone && (
        <p className="muted small">
          {period === 'all'
            ? t('Pixels each player holds right now: ones they drew that no other team has drawn over since.')
            : t('Pixels each player still holds that they drew {when}.', { when })}
        </p>
      )}
      <ol className={`board${state === 'loading' && board ? ' stale' : ''}`}>
        {!board && state === 'loading' && <li className="empty muted">{t('Loading…')}</li>}
        {alone && <li className="empty muted">{t('Here you see who’s ahead: you or your friends. Add one to start.')}</li>}
        {board && !alone && rows.length === 0 && (
          <li className="empty muted">{period === 'all' ? t('No pixels here yet. Be the first.') : t('Nobody has drawn here {when}. Be the first.', { when })}</li>
        )}
        {rows.map((r, i) => (
          <li key={r.username} className={r.username === me?.username ? 'me' : ''}>
            <button onClick={() => onOpenPlayer(r.username)}>
              <span className="rank">{r.value ? ranks[i] : '—'}</span>
              <span className="name">
                <TeamDot team={r.team} />
                {r.username !== me?.username && isBlocked(blocked, r) ? (
                  <span className="blocked-name">{t('Blocked player')}</span>
                ) : (
                  <>
                    <span className="who">{r.username}</span>
                    <LevelTag level={r.level} />
                  </>
                )}
              </span>
              <span className="value">{num(r.value)}</span>
            </button>
          </li>
        ))}
      </ol>
      {players && <p className="muted small center">{players}</p>}
      {scope === 'friends' && board && (
        <button className="resume-btn board-friends" onClick={onFriends}>
          <IconFriends />
          {requests ? t('{n} {n|friend request|friend requests}', { n: requests }) : t('Add friends')}
        </button>
      )}
      {area && (
        <p className="muted small map-hint">
          {mapNote ??
            `${t('Tap any {word} on the map to see its leaderboard.', { word: t(AREA_WORD[area]) })} ${t('Each is colored by the team with the most pixels there.')}`}
          {viewOnly && ` ${t('The app also has leaderboards for cities and neighborhoods.')}`}
        </p>
      )}
      {area && mapStatus && (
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
  if (locked) return <p className="small muted own-name">{t('The game’s owner gave you this username, so you can’t change it.')}</p>;
  if (draft === null) {
    return (
      <button className="link small-link own-name" onClick={() => setDraft(username)}>
        {t('Change username')}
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
        <b>{t('New username')}</b>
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
        {t('3–20 letters, numbers, dots, dashes or underscores. You can change it twice a day. Someone else can take your old one.')}
      </p>
      <div className="pw-actions">
        <button className="secondary" disabled={busy || draft.trim().length < 3 || draft.trim() === username}>
          {busy ? t('Saving…') : t('Save')}
        </button>
        <button type="button" className="link" onClick={close}>
          {t('Cancel')}
        </button>
      </div>
    </form>
  );
}

/** In the profile and settings of someone who hasn't signed in: only this phone can get back into their account. */
export function KeepAccount({ onKeep }: { onKeep: () => void }) {
  return (
    <div className="keep-account">
      <span>
        <b>{t('Sign in to keep this account')}</b>
        <span className="small">{t('Right now it’s only on this phone.')}</span>
      </span>
      <button className="resume-btn" onClick={onKeep}>
        {t('Sign in')}
      </button>
    </div>
  );
}

type Say = (text: string, tone?: 'ok' | 'info' | 'error') => void;

const REPORT_REASONS: { id: ReportReason; label: PlainKey }[] = [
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
        {rich('<b>Report this player?</b> Tell us what’s wrong. Reports are private: the player isn’t told who sent one.')}
      </p>
      <div className="report-reasons" role="radiogroup" aria-label={t('Why')}>
        {REPORT_REASONS.map((r) => (
          <label key={r.id}>
            <input type="radio" name="reason" checked={reason === r.id} onChange={() => setReason(r.id)} /> {t(r.label)}
          </label>
        ))}
      </div>
      <textarea
        placeholder={t('Anything else we should know? (optional)')}
        aria-label={t('Note')}
        maxLength={300}
        rows={3}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      {error && <p className="small error">{error}</p>}
      <div className="pw-actions">
        <button className="secondary" disabled={busy || !reason}>
          {busy ? t('Sending…') : t('Send report')}
        </button>
        <button type="button" className="link" onClick={onCancel}>
          {t('Cancel')}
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
  onBlock,
  onReported,
}: {
  player: PlayerStats;
  token: string | null;
  blocked: boolean;
  onBlock: (on: boolean) => void;
  onReported: () => void;
}) {
  const [reporting, setReporting] = useState(false);
  const [sent, setSent] = useState(false);
  return (
    <div className="player-actions">
      {sent && (
        <p className="small ok-note" role="status">
          {blocked ? t('Thanks. Your report was sent.') : t('Thanks. Your report was sent. You can also block this player to hide their name from you.')}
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
              {t('Report…')}
            </button>
          )}
          <button className="link small-link" onClick={() => onBlock(!blocked)}>
            {blocked ? t('Unblock') : t('Block')}
          </button>
        </div>
      )}
      {!token && <p className="small muted">{t('Log in to report a player.')}</p>}
      {!reporting && (
        <p className="small muted">
          {blocked
            ? t('You blocked this player: their name is hidden from you on this device.')
            : t('Blocking hides their name from you on this device, and they can’t send you friend requests. They are not told.')}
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
  friends,
  onFriends,
  today,
  onKeep,
  onRename,
  onTutorial,
  onSettings,
  onOpenPlayer,
  say,
}: {
  username: string;
  me: PlayerStats | null;
  token: string | null;
  players: number | undefined;
  onClose: () => void;
  friends: MyFriends;
  /** Opens them. */
  onFriends: () => void;
  /** Today's day number (see shared/streak.ts). */
  today: number;
  /** Someone who plays without having signed in wants to (see KeepLand.tsx). */
  onKeep: () => void;
  /** Gives you another username, or throws why you can't have it. */
  onRename: (to: string) => Promise<void>;
  /** Shows how to play again. */
  onTutorial: () => void;
  /** Opens your settings. */
  onSettings: () => void;
  /** Opens another player's profile (a friend's, or from the owner's list of reports, or after renaming one). */
  onOpenPlayer: (u: string) => void;
  /** Shows a short message. */
  say: Say;
}) {
  const isMe = me?.username === username;
  const unsaved = !!me?.account && isUnsaved(me.account);
  const shapes = useColorBlind();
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
      title={isMe ? t('Your profile') : t('Player')}
      onClose={onClose}
      actions={
        isMe &&
        token && (
          <>
            <button className="icon-btn ghost head-btn" onClick={onSettings} aria-label={t('Settings')} title={t('Settings')}>
              <IconSettings />
              {!unsaved && me?.account && noLogin(me.account) && <span className="nudge-dot" title={t('Set a password to play on your other devices')} />}
            </button>
            <button className="icon-btn ghost head-btn" onClick={onTutorial} aria-label={t('How to play')} title={t('How to play')}>
              <IconHelp />
            </button>
          </>
        )
      }
    >
      {err && <p className="muted">{err}</p>}
      {s && (
        <div className="profile">
          <div className={`avatar ${s.team}`} aria-hidden>
            {blocked ? '?' : s.username.slice(0, 1).toUpperCase()}
          </div>
          <h3>{blocked ? t('Blocked player') : s.username}</h3>
          {isMe && token && me?.account && <Username username={me.username} locked={!!me.account.nameLocked} onRename={onRename} />}
          <span className={`team-badge ${s.team}`}>
            {shapes && <TeamDot team={s.team} />}
            {t('Team {team}', { team: t(TEAM_NAMES[s.team]) })}
          </span>
          {isMe && token && unsaved && <KeepAccount onKeep={onKeep} />}
          {isMe && me?.progress ? (
            <LevelCard counts={me.progress} />
          ) : (
            typeof s.level === 'number' && <p className="level-line">{levelLine(s.level)}</p>
          )}
          {isMe && me?.progress && me.streak !== undefined && <StreakCard streak={me.streak} best={me.progress.streak} today={today} />}
          {isMe && token && <FriendsButton friends={friends} onOpen={onFriends} />}
          {!isMe && !viewOnly && token && !blocked && <FriendActions key={`friend:${s.key}`} player={s} friends={friends} say={say} />}
          <div className="stats">
            <div className="stat">
              <span className="stat-value">{num(s.owned)}</span>
              <span className="stat-label">{t('Pixels held')}</span>
              <span className="stat-rank">
                {s.owned === 0 ? t('Not ranked yet') : players ? t('#{rank} of {n}', { rank: s.rank, n: players }) : `#${num(s.rank)}`}
              </span>
            </div>
            {isMe && me?.progress && (
              <div className="stat">
                <span className="stat-value">{distanceText(me.progress.distance)}</span>
                <span className="stat-label">{t('Traveled while drawing')}</span>
                <span className="stat-rank">{t('{n} {n|pixel|pixels} drawn', { n: me.progress.painted })}</span>
              </div>
            )}
            {!isMe && s.streakDays !== undefined && <StreakStat days={s.streakDays} />}
          </div>
          {isMe && me?.progress && <AchievementList counts={me.progress} />}
          {!isMe && !viewOnly && (
            <PlayerActions
              key={`actions:${s.username}`}
              player={s}
              token={token}
              blocked={blocked}
              onBlock={(on) => {
                setBlocked(s, on);
                friends.block(s, on);
              }}
              onReported={() => setReported((n) => n + 1)}
            />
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
          {isMe && token && me?.isAdmin && <OwnerReports token={token} onOpenPlayer={onOpenPlayer} />}
        </div>
      )}
    </Sheet>
  );
}
