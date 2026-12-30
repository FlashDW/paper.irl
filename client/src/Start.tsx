import { useState } from 'react';
import { FRIEND_XP, INVITE_PIXELS } from '../../shared/levels';
import { inviterIn } from '../../shared/links';
import type { Invites, Team } from '../../shared/protocol';
import { ColorHelp } from './Display';
import { JoinFriend } from './Friends';
import { IconWalk } from './icons';
import { t, type PlainKey } from './lang';
import { PageLink } from './Onboarding';
import { rich } from './rich';
import { TeamScreen } from './TeamScreen';

/**
 * How someone new starts: the game opens on the live map with one button, and playing takes no account.
 * Start drawing asks for their location, makes them an account with a made-up name (the server's
 * /api/start), shows which team they are on, and then how to play (Tutorial.tsx), which they can skip;
 * after their first drawing they can sign in to keep it (KeepLand.tsx). While they draw, they are told
 * what to do next (coach.ts).
 */

/** At the bottom of the first screen. `onStart` throws what the server has against it (a friend it doesn't know, say). */
export function StartCard({ onStart, onLogin }: { onStart: (friend?: string) => Promise<void>; onLogin: () => void }) {
  /** Who invited them (null until they say someone did). */
  const [friend, setFriend] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onStart(friend?.trim() || undefined);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="card start-card" onSubmit={start}>
      <h1>{t('Color the real world')}</h1>
      <p className="card-text">{t('Walk, run or ride. Everywhere you go turns your team’s color, and loops fill in.')}</p>
      {friend !== null && (
        <label className="field">
          <span>{t('Friend’s username')}</span>
          <input
            autoFocus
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
            {t('You’ll join their team. Once you’ve drawn {n} pixels, you both get {xp} XP.', { n: INVITE_PIXELS, xp: FRIEND_XP })}
          </span>
        </label>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary card-btn" disabled={busy} aria-busy={busy}>
        <IconWalk />
        {busy ? t('Please wait…') : t('Start drawing')}
      </button>
      <div className="card-links">
        <button type="button" className="link" onClick={onLogin}>
          {t('I have an account')}
        </button>
        {friend === null && (
          <button type="button" className="link" onClick={() => setFriend('')}>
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

/** Someone new is on a team: which, and the way into the tutorial. (Until they have drawn, they can still join a friend's.) */
export function MeetTeam({
  team,
  friend,
  token,
  onFriend,
  onTutorial,
  onSkip,
}: {
  team: Team;
  /** Who invited them (then it's their team). */
  friend?: string;
  token: string;
  /** They have joined a friend's team instead. */
  onFriend: (now: Invites) => void;
  onTutorial: () => void;
  /** Straight to drawing. */
  onSkip: () => void;
}) {
  /** Saying who invited them after all. */
  const [asked, setAsked] = useState(false);
  return (
    <TeamScreen team={team}>
      <p className="tour-lead">
        {friend && <b>{t('{friend} invited you, so you’re on the same team.', { friend })} </b>}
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
        <p className="tour-fine">{t('Once you’ve drawn {n} pixels, you and {friend} both get {xp} XP.', { n: INVITE_PIXELS, friend, xp: FRIEND_XP })}</p>
      ) : asked ? (
        <div className="tour-friend">
          <JoinFriend team={team} token={token} onJoined={onFriend} />
        </div>
      ) : (
        <button className="tour-skip-link" onClick={() => setAsked(true)}>
          {t('Invited by a friend?')}
        </button>
      )}
      <ColorHelp />
    </TeamScreen>
  );
}
