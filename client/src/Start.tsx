import { useEffect, useState } from 'react';
import { FRIEND_XP, INVITE_PIXELS } from '../../shared/levels';
import { inviterIn } from '../../shared/links';
import { TEAM_NAMES, type Friend, type Invites, type Team } from '../../shared/protocol';
import { api, type Invited } from './api';
import { ColorHelp } from './Display';
import { JoinFriend } from './Friends';
import { IconFriends, IconWalk } from './icons';
import { pasteInvitation, useLinkCopied } from './invitation';
import { t, type PlainKey } from './lang';
import { PageLink } from './Onboarding';
import { rich } from './rich';
import { TeamChoice } from './TeamChoice';
import { TeamScreen } from './TeamScreen';

/**
 * How someone new starts: the game opens on the live map with one button, and playing takes no account.
 * Start drawing asks for their location, makes them an account with a made-up name (the server's
 * /api/start), shows which team they are on, and then how to play (Tutorial.tsx), which they can skip;
 * after their first drawing they can sign in to keep it (KeepLand.tsx). While they draw, they are told
 * what to do next (coach.ts). Someone a friend has invited first picks that friend's team or another one.
 */

/** At the bottom of the first screen. `onStart` throws what the server has against it (a friend it doesn't know, say). */
export function StartCard({
  invitedBy,
  onStart,
  onLogin,
}: {
  /** Whose link opened the app, if one did. */
  invitedBy: string | null;
  onStart: (invited?: Invited) => Promise<void>;
  onLogin: () => void;
}) {
  /** Who invited them (null until they say someone did). */
  const [friend, setFriend] = useState(invitedBy);
  /** Who that is, after Start drawing: then they pick a team. */
  const [found, setFound] = useState<Friend | null>(null);
  useEffect(() => {
    if (!invitedBy) return;
    setFriend(invitedBy);
    setFound(null);
  }, [invitedBy]);
  /** They may have come by a friend's page, which copies the invitation: then the button for it is a big one. */
  const linkCopied = useLinkCopied();
  const invited = () => void pasteInvitation().then(setFriend);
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
  const start = (e: React.FormEvent) => {
    e.preventDefault();
    const name = friend?.trim();
    void run(name ? async () => setFound(await api.inviter(name)) : onStart);
  };
  if (found) {
    return (
      <section className="card start-card" aria-labelledby="which-team">
        <h1 id="which-team">{t('Which team do you want?')}</h1>
        <TeamChoice friend={found} busy={busy} onPick={(apart) => void run(() => onStart({ friend: found.username, apart }))} />
        {error && <p className="error" role="alert">{error}</p>}
        <div className="card-links">
          <button type="button" className="link" onClick={() => setFound(null)}>
            {t('Back')}
          </button>
        </div>
      </section>
    );
  }
  return (
    <form className="card start-card" onSubmit={start}>
      <h1>{t('Color the real world')}</h1>
      <p className="card-text">{t('Walk, run or ride. Everywhere you go turns your team’s color, and loops fill in.')}</p>
      {friend !== null && (
        <label className="field">
          <span>{t('Friend’s username')}</span>
          <input
            autoFocus={!friend}
            value={friend}
            onChange={(e) => setFriend(inviterIn(e.target.value))}
            placeholder={t('Who invited you?')}
            enterKeyHint="go"
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
          />
          <span className="field-note">
            {t('Next, you pick their team or a different one. Once you’ve drawn {n} pixels, you both get {xp} XP.', { n: INVITE_PIXELS, xp: FRIEND_XP })}
          </span>
        </label>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {friend === null && linkCopied && (
        <button type="button" className="secondary invited-btn" onClick={invited}>
          <IconFriends />
          {t('Invited by a friend?')}
        </button>
      )}
      <button className="primary card-btn" disabled={busy} aria-busy={busy}>
        <IconWalk />
        {busy ? t('Please wait…') : t('Start drawing')}
      </button>
      <div className="card-links">
        <button type="button" className="link" onClick={onLogin}>
          {t('I have an account')}
        </button>
        {friend === null && !linkCopied && (
          <button type="button" className="link" onClick={invited}>
            {t('Invited by a friend?')}
          </button>
        )}
      </div>
      <p className="card-fine">
        {rich('By playing, you agree to the <terms>Terms of use</terms> and <privacy>Privacy policy</privacy>.', {
          terms: (words) => <PageLink to="/terms">{words}</PageLink>,
          privacy: (words) => <PageLink to="/privacy">{words}</PageLink>,
        })}
      </p>
    </form>
  );
}

/** How to play, in two sentences. */
const HOW: Record<Team, PlainKey> = {
  red: 'Get moving and leave a red line. Come back to it, and everything inside turns red.',
  blue: 'Get moving and leave a blue line. Come back to it, and everything inside turns blue.',
  green: 'Get moving and leave a green line. Come back to it, and everything inside turns green.',
  yellow: 'Get moving and leave a yellow line. Come back to it, and everything inside turns yellow.',
};

/** Someone new is on a team: which, and the way into the tutorial. (Until they have drawn, they can still say who invited them.) */
export function MeetTeam({
  team,
  friend,
  token,
  onFriend,
  onTutorial,
  onSkip,
}: {
  team: Team;
  /** Who invited them. */
  friend?: Friend;
  token: string;
  /** They have said who invited them, and picked a team. */
  onFriend: (now: Invites) => void;
  onTutorial: () => void;
  /** Straight to drawing. */
  onSkip: () => void;
}) {
  /** Saying who invited them after all: the name to start with (null: not asked). */
  const [asked, setAsked] = useState<string | null>(null);
  return (
    <TeamScreen team={team}>
      <p className="tour-lead">
        {friend && (
          <b>
            {friend.team === team
              ? t('{friend} invited you, so you’re on the same team.', { friend: friend.username })
              : t('{friend} invited you, and is on Team {team}.', { friend: friend.username, team: t(TEAM_NAMES[friend.team]) })}{' '}
          </b>
        )}
        {t(HOW[team])}
      </p>
      <button className="tour-cta" onClick={onTutorial}>
        {t('Show me how')}
      </button>
      <button className="tour-skip-link" onClick={onSkip}>
        {t('Skip, I’ll figure it out')}
      </button>
      <p className="tour-fine">{t('Watch where you’re going, not your phone. In a car, let a passenger hold it.')}</p>
      {friend ? (
        <p className="tour-fine">{t('Once you’ve drawn {n} pixels, you and {friend} both get {xp} XP.', { n: INVITE_PIXELS, friend: friend.username, xp: FRIEND_XP })}</p>
      ) : asked !== null ? (
        <div className="tour-friend">
          <JoinFriend from={asked} team={team} token={token} onJoined={onFriend} />
        </div>
      ) : (
        <button className="tour-skip-link" onClick={() => void pasteInvitation().then(setAsked)}>
          {t('Invited by a friend?')}
        </button>
      )}
      <ColorHelp />
    </TeamScreen>
  );
}
