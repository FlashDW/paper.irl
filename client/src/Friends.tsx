import { useCallback, useEffect, useState } from 'react';
import { FRIEND_XP, INVITE_PIXELS } from '../../shared/levels';
import { everyStore, inviterIn, joinLink } from '../../shared/links';
import { TEAM_NAMES, type Friend, type Invites, type PlayerStats, type ServerConfig, type Team } from '../../shared/protocol';
import { api } from './api';
import { IconFriends, TeamDot } from './icons';
import { pasteInvitation } from './invitation';
import { pageLink, t } from './lang';
import { canShare, SERVER, share } from './native';
import { onTeamText, TeamChoice } from './TeamChoice';

/**
 * Playing with friends: an invitation is a text with a link to the player's own page on the game's
 * website (server/invite.ts), which brings the friend to the app with it (invitation.ts).
 * The friend picks the player's team or another one (TeamChoice.tsx), and once they have drawn
 * INVITE_PIXELS pixels, both get FRIEND_XP.
 */

/** Where an invitation leads: without a website, right to the App Store (or whatever there is). */
const inviteLink = (username: string, config: ServerConfig | null) =>
  config?.site
    ? pageLink(joinLink(config.site, username))
    : config?.app.storeUrl
      ? everyStore(config.app.storeUrl)
      : SERVER || location.origin;

/** The text that goes to a friend. (Apps show the page a text ends with as a card.) */
export const inviteText = (username: string, config: ServerConfig | null) =>
  `${
    config?.site
      ? t('Come play Paper.irl with me! It’s the game where you color in the real world by moving around it. Start with my link, and we both get {xp} XP.', { xp: FRIEND_XP })
      : t('Come play Paper.irl with me! It’s the game where you color in the real world by moving around it. At the start, tap “Invited by a friend?” and enter my username ({name}): we both get {xp} XP.', { name: username, xp: FRIEND_XP })
  }\n` +
  inviteLink(username, config);

/** Opens the share sheet with the invitation. */
export const invite = (username: string, config: ServerConfig | null) =>
  share({ title: t('Come play Paper.irl with me'), text: inviteText(username, config) });

/** The card that offers it after drawing: until they have sent an invitation from it, or closed it. */
const OFFER_KEY = 'paperirl.invite';
export const inviteOffer = {
  open: () => localStorage.getItem(OFFER_KEY) !== 'no',
  close: () => localStorage.setItem(OFFER_KEY, 'no'),
};

/** Saying who invited you after all, and picking their team or another one. */
export function JoinFriend({
  from,
  team,
  token,
  onJoined,
}: {
  /** The name from their invitation, if there was one to paste ('' if not). */
  from: string;
  team: Team;
  token: string;
  onJoined: (now: Invites) => void;
}) {
  const [friend, setFriend] = useState(from);
  /** Who that is, once they are found: then it's which team. */
  const [found, setFound] = useState<Friend | null>(null);
  /** (It's taller than the form was: all of it comes into view.) */
  const showAll = useCallback((el: HTMLDivElement | null) => el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const join = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => setFound(await api.inviter(friend, token)));
  };
  if (found) {
    return (
      <div className="friend-form" ref={showAll}>
        <TeamChoice
          friend={found}
          mine={team}
          busy={busy}
          onPick={(apart) => void run(async () => onJoined(await api.joinFriend(token, { friend: found.username, apart })))}
        />
        {error && <p className="error">{error}</p>}
        <button className="link small-link friend-link" onClick={() => setFound(null)}>
          {t('Back')}
        </button>
      </div>
    );
  }
  return (
    <form className="friend-form" onSubmit={join}>
      <label htmlFor="friend-name" className="small">
        {t('Enter their username, then pick their team or a different one (you’re on Team {team} now).', { team: t(TEAM_NAMES[team]) })}
      </label>
      <div className="friend-row">
        <input
          id="friend-name"
          autoFocus={!from}
          value={friend}
          onChange={(e) => setFriend(inviterIn(e.target.value))}
          placeholder={t('Friend’s username')}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
        />
        <button className="resume-btn" disabled={busy || friend.trim().length < 3}>
          {t('Next')}
        </button>
      </div>
      {error && <p className="error">{error}</p>}
    </form>
  );
}

/** In your profile: invite a friend, who has joined, and (before you've drawn anything) who invited you. */
export function FriendsCard({
  me,
  token,
  config,
  version,
  onOpenPlayer,
  say,
}: {
  me: PlayerStats;
  token: string;
  config: ServerConfig | null;
  /** Goes up when there is news about them. */
  version: number;
  onOpenPlayer: (username: string) => void;
  say: (text: string, tone?: 'info' | 'ok' | 'error') => void;
}) {
  const [invites, setInvites] = useState<Invites | null>(null);
  const drawn = !!me.progress?.painted;
  useEffect(() => {
    let current = true;
    // (Without an answer, there is still the button to invite someone.)
    api.invites(token).then((i) => current && setInvites(i), () => {});
    return () => {
      current = false;
    };
  }, [token, version, drawn]);

  /** "Invited by a friend?" was tapped: the name to start with. */
  const [joining, setJoining] = useState<string | null>(null);
  const joined = (now: Invites) => {
    setInvites(now);
    setJoining(null);
    say(onTeamText(now), 'ok');
  };

  return (
    <div className="friends-card">
      <div className="friends-head">
        <IconFriends />
        <span className="level-title">
          <b>{t('Play with friends')}</b>
          <span className="small muted">
            {t('They pick your team or a different one, and you both get {xp} XP once they’ve drawn {n} pixels.', { xp: FRIEND_XP, n: INVITE_PIXELS })}
          </span>
        </span>
        {canShare && (
          <button className="resume-btn" onClick={() => void invite(me.username, config).catch(() => say(t('Couldn’t open the share sheet. Try again.'), 'error'))}>
            {t('Invite')}
          </button>
        )}
      </div>
      {!!invites?.friends.length && (
        <ul className="friend-list">
          {invites.friends.map((f) => (
            <li key={f.username}>
              <button onClick={() => onOpenPlayer(f.username)}>
                <TeamDot team={f.team} />
                <span className="friend-name">{f.username}</span>
                {f.counted ? <span className="ach-xp">+{FRIEND_XP} XP</span> : <span className="small muted">{t('Joined')}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {invites?.by?.username && (
        <p className="small muted friend-by">
          {t('{friend} invited you.', { friend: invites.by.username })}
          {!invites.by.counted && ` ${t('Draw {n} pixels, and you both get {xp} XP.', { n: INVITE_PIXELS, xp: FRIEND_XP })}`}
        </p>
      )}
      {invites?.canJoin &&
        (joining !== null ? (
          <JoinFriend from={joining} team={me.team} token={token} onJoined={joined} />
        ) : (
          <button className="link small-link friend-link" onClick={() => void pasteInvitation().then(setJoining)}>
            {t('Invited by a friend?')}
          </button>
        ))}
    </div>
  );
}
