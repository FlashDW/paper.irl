import { FRIEND_XP, INVITE_PIXELS } from '../../shared/levels';
import { TEAMS, TEAM_NAMES, type AuthResult, type Friend, type Invites, type Team } from '../../shared/protocol';
import { IconClose, TeamDot } from './icons';
import { t } from './lang';

/**
 * Someone a friend has invited picks: that friend's team, or another one (the server's choice: the
 * smallest of the other three). It makes no difference to the XP they both get.
 */
export function TeamChoice({
  friend,
  mine,
  busy,
  onPick,
}: {
  friend: Friend;
  /** The team they are on, if they have started already: unless it's their friend's, "a different team" is that one. */
  mine?: Team;
  busy: boolean;
  /** `apart`: not on their friend's team. */
  onPick: (apart: boolean) => void;
}) {
  const stays = mine && mine !== friend.team;
  return (
    <div className="team-choice">
      <p>
        <b>{t('{friend} invited you.', { friend: friend.username })}</b>{' '}
        {t('Whichever you pick, you both get {xp} XP once you’ve drawn {n} pixels.', { xp: FRIEND_XP, n: INVITE_PIXELS })}
      </p>
      <button type="button" disabled={busy} onClick={() => onPick(false)}>
        <span className="team-choice-mark" aria-hidden>
          <TeamDot team={friend.team} />
        </span>
        <span>
          <b>{t('Same team as {friend}', { friend: friend.username })}</b>
          <span>{t('Team {team}', { team: t(TEAM_NAMES[friend.team]) })}</span>
        </span>
      </button>
      <button type="button" disabled={busy} onClick={() => onPick(true)}>
        <span className="team-choice-mark" aria-hidden>
          {(stays ? [mine] : TEAMS.filter((other) => other !== friend.team)).map((other) => (
            <TeamDot key={other} team={other} />
          ))}
        </span>
        <span>
          <b>{t('A different team')}</b>
          <span>{stays ? t('You stay on Team {team}', { team: t(TEAM_NAMES[mine]) }) : t('The smallest of the other three')}</span>
        </span>
      </button>
    </div>
  );
}

/** The same in a window of its own: a friend's link has opened the app, and they have an account already. */
export function InvitedModal({ onClose, error, ...choice }: Parameters<typeof TeamChoice>[0] & { error: string; onClose: () => void }) {
  return (
    <div className="modal-backdrop over-tour">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="invited-title">
        <button className="icon-btn ghost modal-close" onClick={onClose} aria-label={t('Close')}>
          <IconClose />
        </button>
        <h2 id="invited-title" className="modal-title">
          {t('Which team do you want?')}
        </h2>
        <TeamChoice {...choice} />
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </div>
  );
}

/** The friend a new player was invited by. */
export const inviterOf = (r: AuthResult): Friend | undefined => (r.friend && r.friendTeam ? { username: r.friend, team: r.friendTeam } : undefined);
/** The same for one who has said so after all. */
export const inviterIs = ({ by }: Invites): Friend | undefined => (by?.username && by.team ? { username: by.username, team: by.team } : undefined);

/** What to say once they have picked. */
export function onTeamText(now: Invites) {
  const by = inviterIs(now);
  if (!by) return t('You’re on Team {team}', { team: t(TEAM_NAMES[now.team]) });
  return by.team === now.team
    ? t('You’re on {name}’s team now!', { name: by.username })
    : t('You’re on Team {team}, and {name} is on Team {other}.', { team: t(TEAM_NAMES[now.team]), name: by.username, other: t(TEAM_NAMES[by.team]) });
}
