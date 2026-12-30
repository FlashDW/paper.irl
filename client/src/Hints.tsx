import { useState } from 'react';
import type { Team } from '../../shared/protocol';
import { laterTimes, type Hint, type Later } from './coach';
import { t, type PlainKey } from './lang';
import { rich } from './rich';
import { teamStyle } from './TeamScreen';

/** What someone new is told while they draw (when: coach.ts), right above the drawing bar. */
const GO: Record<Team, PlainKey> = {
  red: 'Now get moving! You leave a red line behind you.',
  blue: 'Now get moving! You leave a blue line behind you.',
  green: 'Now get moving! You leave a green line behind you.',
  yellow: 'Now get moving! You leave a yellow line behind you.',
};
const BACK: Record<Team, PlainKey> = {
  red: 'Nice line! Now get back to where you started, and everything inside turns red.',
  blue: 'Nice line! Now get back to where you started, and everything inside turns blue.',
  green: 'Nice line! Now get back to where you started, and everything inside turns green.',
  yellow: 'Nice line! Now get back to where you started, and everything inside turns yellow.',
};

export function HintBubble({
  hint,
  team,
  locked,
  onAtHome,
}: {
  hint: Hint;
  team: Team;
  /** Drawing goes on with the phone locked. */
  locked: boolean;
  /** Tapped by someone who can't go out now (not given: there is nothing to offer them). */
  onAtHome?: () => void;
}) {
  return (
    <div key={hint} className="hint" style={teamStyle(team)} role="status">
      <b>{t(hint === 'go' ? GO[team] : BACK[team])}</b>
      {hint === 'go' && (
        <span>
          {locked ? t('You can lock your phone: it keeps drawing.') : t('Keep Paper.irl open, with the screen on.')}
          {onAtHome && (
            <>
              {' '}
              <button className="link inline" onClick={onAtHome}>
                {t('Not out right now?')}
              </button>
            </>
          )}
        </span>
      )}
    </div>
  );
}

/** For someone new who is at home: a reminder, at a time they pick. */
export function AtHomeCard({
  onPick,
  onGoing,
}: {
  /** Sets the reminder. False if the iPhone doesn't let the game send notifications. */
  onPick: (later: Later) => Promise<boolean>;
  onGoing: () => void;
}) {
  const times = laterTimes();
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState('');
  const pick = async (label: Later['label']) => {
    setBusy(true);
    setError('');
    try {
      // (By the clock as it is now: the card may have been open for a while.)
      const now = laterTimes();
      setBlocked(!(await onPick(now.find((later) => later.label === label) ?? now[0])));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card" aria-labelledby="home-title">
      <h2 id="home-title">{t('Not out right now?')}</h2>
      <p className="card-text">
        {rich('A pixel is about 15 meters wide, so there’s nothing to color from the couch. <b>Get a reminder for your first loop:</b>')}
      </p>
      {blocked && (
        <p className="small notice" role="alert">
          {rich('Your iPhone doesn’t let Paper.irl send notifications. <open>Open its settings</open>, tap <b>Notifications</b> and allow them.', {
            open: (words) => <a className="link inline" href="app-settings:">{words}</a>,
          })}
        </p>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="card-times">
        {times.map(({ label }) => (
          <button key={label} disabled={busy} onClick={() => void pick(label)}>
            {t(label)}
          </button>
        ))}
      </div>
      <div className="card-links">
        <button className="link" onClick={onGoing}>
          {t('I’m heading out now')}
        </button>
      </div>
    </section>
  );
}
