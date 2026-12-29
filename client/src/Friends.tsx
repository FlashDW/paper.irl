import { useEffect, useState } from 'react';
import { FRIEND_XP, INVITE_PIXELS } from '../../shared/levels';
import { everyStore, inviterIn, joinLink } from '../../shared/links';
import { TEAM_NAMES, type Invites, type PlayerStats, type ServerConfig } from '../../shared/protocol';
import { api } from './api';
import { IconFriends, TeamDot } from './icons';
import { pageLink, t } from './lang';
import { canShare, SERVER, share } from './native';

/**
 * Playing with friends: an invitation is a text with the player's username, which the friend enters
 * when they sign up, and a link to the player's own page on the game's website (server/invite.ts).
 * The friend joins the player's team, and once they have drawn INVITE_PIXELS pixels, both get FRIEND_XP.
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
  `${t('Join my team on paper.irl, the game where you color in the real world by moving around it! When you sign up, enter my username ({name}) and we both get {xp} XP.', { name: username, xp: FRIEND_XP })}\n` +
  inviteLink(username, config);

/** Opens the share sheet with the invitation. */
export const invite = (username: string, config: ServerConfig | null) =>
  share({ title: t('Join my team on paper.irl'), text: inviteText(username, config) });

/** The card that offers it after drawing: until they have sent an invitation from it, or closed it. */
const OFFER_KEY = 'paperirl.invite';
export const inviteOffer = {
  open: () => localStorage.getItem(OFFER_KEY) !== 'no',
  close: () => localStorage.setItem(OFFER_KEY, 'no'),
};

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

  /** The name being typed in for "Invited by a friend?" (null: not opened). */
  const [friend, setFriend] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const now = await api.joinFriend(token, friend ?? '');
      setInvites(now);
      setFriend(null);
      say(now.by?.username ? t('You’re on {name}’s team now!', { name: now.by.username }) : t('You’re on your friend’s team now!'), 'ok');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="friends-card">
      <div className="friends-head">
        <IconFriends />
        <span className="level-title">
          <b>{t('Play with friends')}</b>
          <span className="small muted">
            {t('They join your team, and you both get {xp} XP once they’ve drawn {n} pixels.', { xp: FRIEND_XP, n: INVITE_PIXELS })}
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
        (friend === null ? (
          <button className="link small-link friend-link" onClick={() => setFriend('')}>
            {t('Invited by a friend?')}
          </button>
        ) : (
          <form className="friend-form" onSubmit={join}>
            <label htmlFor="friend-name" className="small">
              {t('Enter their username to join their team (you’re on Team {team} now).', { team: t(TEAM_NAMES[me.team]) })}
            </label>
            <div className="friend-row">
              <input
                id="friend-name"
                autoFocus
                value={friend}
                onChange={(e) => setFriend(inviterIn(e.target.value))}
                placeholder={t('Friend’s username')}
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
              />
              <button className="resume-btn" disabled={busy || friend.trim().length < 3}>
                {t('Join')}
              </button>
            </div>
            {error && <p className="error">{error}</p>}
          </form>
        ))}
    </div>
  );
}
