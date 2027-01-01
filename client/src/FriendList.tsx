import { useCallback, useEffect, useMemo, useState } from 'react';
import { FRIEND_XP } from '../../shared/levels';
import { inviterIn } from '../../shared/links';
import type { FriendAsked, Friends, Invites, LeaderboardEntry, PlayerStats, ServerConfig } from '../../shared/protocol';
import type { Alerts } from './alerts';
import { api } from './api';
import { isBlocked, setBlocked, useBlocked } from './blocked';
import { ContactFriends } from './ContactFriends';
import { FriendsCard } from './Friends';
import { IconBell, IconBoard, IconChevron, IconFriends, TeamDot } from './icons';
import { t } from './lang';
import { LevelTag } from './Levels';
import { Sheet } from './Sheet';

/**
 * Friends: another player becomes one once one of the two has asked and the other has said yes, or when
 * they join by an invitation (Friends.tsx). They have a leaderboard of their own (LeaderboardPanel).
 * Only you see who your friends are; the server keeps it (server/app.ts, "friends").
 */
type Someone = Pick<PlayerStats, 'username' | 'key'>;
export type Say = (text: string, tone?: 'info' | 'ok' | 'error') => void;
export type Relation = 'friends' | 'asking' | 'asked' | null;

export interface MyFriends {
  /** Not loaded yet, or not playing: null. */
  list: Friends | null;
  /** How many want to be your friend. */
  asking: number;
  /** Whether a player is a friend, wants to be, or has been asked. */
  relation: (player: Someone) => Relation;
  /** Asks someone, or says yes to them. */
  ask: (player: { username: string; key?: string }) => Promise<FriendAsked>;
  /** Not friends any more, a request taken back, or one refused. */
  drop: (player: Someone) => Promise<void>;
  /** They were blocked or unblocked here (blocked.ts): then their requests don't come either. */
  block: (player: Someone, on: boolean) => void;
  /** Looks for friends in your contacts from now on, and lets others find you in theirs. Or not any more. */
  lookInContacts: (on: boolean) => Promise<void>;
}

/** Your friends, looked up when the game connects (`live`), and again when there is news about them (`version`). */
export function useFriends(token: string | null, live: boolean, version: number): MyFriends {
  const [got, setGot] = useState<{ token: string; list: Friends } | null>(null);
  const blocked = useBlocked();
  useEffect(() => {
    if (!token || !live) return;
    let current = true;
    api.friends.list(token).then((list) => current && setGot({ token, list }), () => {});
    return () => {
      current = false;
    };
  }, [token, live, version]);
  const all = got && got.token === token ? got.list : null;
  // Someone you've blocked (before the server could know, say) doesn't get to ask.
  const unwanted = all?.asking.filter((p) => isBlocked(blocked, p)) ?? [];
  const unwantedKeys = unwanted.map((p) => p.key).join();
  useEffect(() => {
    if (token) for (const p of unwanted) void api.friends.block(token, p, true).then((list) => setGot({ token, list }), () => {});
  }, [token, unwantedKeys]);
  const list = useMemo(() => all && { ...all, asking: all.asking.filter((p) => !isBlocked(blocked, p)) }, [all, blocked]);

  const ask = useCallback(
    async (player: { username: string; key?: string }) => {
      const r = await api.friends.ask(token!, player);
      setGot({ token: token!, list: r.friends });
      // (Someone you want as a friend isn't blocked any more.)
      const them = [...r.friends.friends, ...r.friends.asked].find((p) => p.username === r.username);
      if (them) setBlocked(them, false);
      return r;
    },
    [token],
  );
  const drop = useCallback(async (player: Someone) => setGot({ token: token!, list: await api.friends.drop(token!, player) }), [token]);
  const block = useCallback(
    (player: Someone, on: boolean) => {
      if (token) void api.friends.block(token, player, on).then((l) => setGot({ token, list: l }), () => {});
    },
    [token],
  );
  const lookInContacts = useCallback(async (on: boolean) => setGot({ token: token!, list: await api.friends.lookInContacts(token!, on) }), [token]);
  const relation = useCallback(
    (player: Someone): Relation => {
      for (const is of ['friends', 'asking', 'asked'] as const) if (list?.[is].some((p) => p.key === player.key)) return is;
      return null;
    },
    [list],
  );
  return useMemo(() => ({ list, asking: list?.asking.length ?? 0, relation, ask, drop, block, lookInContacts }), [list, relation, ask, drop, block, lookInContacts]);
}

/** What to say once someone was asked. */
export const askedText = ({ username, state }: FriendAsked) =>
  state === 'friends' ? t('You and {name} are friends now!', { name: username }) : t('Friend request sent to {name}.', { name: username });

/** In your profile: opens your friends. */
export function FriendsButton({ friends, onOpen }: { friends: MyFriends; onOpen: () => void }) {
  const n = friends.list?.friends.length ?? 0;
  return (
    <button className="friends-open" onClick={onOpen}>
      <span className="friends-head">
        <span className="row-icon friends-icon">
          <IconFriends />
        </span>
        <span className="level-title">
          <b>{t('Friends')}</b>
          <span className="small muted">
            {friends.asking
              ? t('{n} {n|friend request|friend requests}', { n: friends.asking })
              : n
                ? t('{n} {n|friend|friends}', { n })
                : t('Add friends and see who holds the most pixels.')}
          </span>
        </span>
        {friends.asking > 0 && <span className="ask-count" aria-hidden>{friends.asking}</span>}
        <IconChevron />
      </span>
    </button>
  );
}

/** Works on one thing at a time, and says what went wrong. */
export function useWork(say: Say) {
  const [busy, setBusy] = useState(false);
  const work = async (what: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await what();
    } catch (e) {
      say((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };
  return { busy, work };
}

/** On another player's profile: asks them, or answers them. */
export function FriendActions({ player, friends, say }: { player: PlayerStats; friends: MyFriends; say: Say }) {
  const { busy, work } = useWork(say);
  /** "Remove friend" was tapped: once more, to be sure. */
  const [sure, setSure] = useState(false);
  if (!friends.list) return null;
  const is = friends.relation(player);
  const ask = () => work(async () => say(askedText(await friends.ask(player)), 'ok'));
  const drop = () => work(async () => (await friends.drop(player), setSure(false)));
  return (
    <div className="friend-actions">
      {is === 'asking' && <p className="small">{t('{name} wants to be your friend.', { name: player.username })}</p>}
      {is === 'asked' && <p className="small muted">{t('You sent a friend request.')}</p>}
      {is === 'friends' && <p className="small">{sure ? t('Remove {name} from your friends?', { name: player.username }) : t('You’re friends.')}</p>}
      <div className="pw-actions">
        {(is === null || is === 'asking') && (
          <button className="resume-btn" disabled={busy} onClick={ask}>
            <IconFriends />
            {is ? t('Accept') : t('Add friend')}
          </button>
        )}
        {(is === 'asking' || is === 'asked') && (
          <button className="chip" disabled={busy} onClick={drop}>
            {is === 'asking' ? t('Decline') : t('Cancel request')}
          </button>
        )}
        {is === 'friends' && (
          <button className={`chip${sure ? ' danger' : ''}`} disabled={busy} onClick={() => (sure ? void drop() : setSure(true))}>
            {t('Remove friend')}
          </button>
        )}
        {is === 'friends' && sure && (
          <button className="chip" onClick={() => setSure(false)}>
            {t('Cancel')}
          </button>
        )}
      </div>
    </div>
  );
}

/** A player in one of the lists: a tap opens their profile. `aka`: what you call them in your contacts. */
export function Row({ player, aka, onOpen, children }: { player: LeaderboardEntry; aka?: string; onOpen: (u: string) => void; children?: React.ReactNode }) {
  return (
    <li>
      <button className="friend-who" onClick={() => onOpen(player.username)}>
        <TeamDot team={player.team} />
        <span className="friend-name">
          {player.username}
          {aka && <span className="friend-aka">{aka}</span>}
        </span>
        <LevelTag level={player.level} />
      </button>
      {children && <span className="friend-does">{children}</span>}
    </li>
  );
}

/** Your friends: who wants to be one, asking someone, all of them, and inviting someone new to the game. */
export function FriendsPanel({
  me,
  token,
  config,
  friends,
  alerts,
  version,
  onBack,
  backTo,
  onClose,
  onBoard,
  onOpenPlayer,
  say,
}: {
  me: PlayerStats;
  token: string;
  config: ServerConfig | null;
  friends: MyFriends;
  alerts: Alerts;
  /** Goes up when there is news about them. */
  version: number;
  onBack: () => void;
  /** What the button back says: where it goes. */
  backTo: string;
  onClose: () => void;
  /** Opens the leaderboard of you and your friends. */
  onBoard: () => void;
  onOpenPlayer: (username: string) => void;
  say: Say;
}) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const { busy, work } = useWork(say);
  const { list } = friends;
  /** Who joined by your invitation, and who invited you. (Without an answer, there is still the button to invite someone.) */
  const [invites, setInvites] = useState<Invites | null>(null);
  const drawn = !!me.progress?.painted;
  useEffect(() => {
    let current = true;
    api.invites(token).then((i) => current && setInvites(i), () => {});
    return () => {
      current = false;
    };
  }, [token, version, drawn]);
  const joined = new Map(invites?.friends.map((f) => [f.username, f.counted]));

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      say(askedText(await friends.ask({ username: name.trim() })), 'ok');
      setName('');
    } catch (err) {
      setError((err as Error).message);
    }
  };
  return (
    <Sheet title={t('Friends')} tall onBack={onBack} backTo={backTo} onClose={onClose}>
      <div className="friends-page">
        {!!list?.asking.length && (
          <section>
            <h3>{t('Friend requests')}</h3>
            <ul className="group friend-list">
              {list.asking.map((p) => (
                <Row key={p.key} player={p} onOpen={onOpenPlayer}>
                  <button className="chip" disabled={busy} onClick={() => void work(() => friends.drop(p))} aria-label={t('Decline {name}', { name: p.username })}>
                    {t('Decline')}
                  </button>
                  <button
                    className="resume-btn"
                    disabled={busy}
                    onClick={() => void work(async () => say(askedText(await friends.ask(p)), 'ok'))}
                    aria-label={t('Accept {name}', { name: p.username })}
                  >
                    {t('Accept')}
                  </button>
                </Row>
              ))}
            </ul>
          </section>
        )}
        <form className="friend-form" onSubmit={add}>
          <label htmlFor="add-friend">
            <h3>{t('Add a friend')}</h3>
          </label>
          <div className="friend-row">
            <input
              id="add-friend"
              value={name}
              onChange={(e) => {
                setName(inviterIn(e.target.value));
                setError('');
              }}
              placeholder={t('Friend’s username')}
              aria-invalid={!!error}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
            />
            <button className="resume-btn" disabled={name.trim().length < 3}>
              {t('Send request')}
            </button>
          </div>
          {error && (
            <p className="small error" role="alert">
              {error}
            </p>
          )}
          <p className="small muted">{t('Or tap a player on a leaderboard, then “Add friend”.')}</p>
        </form>
        <ContactFriends me={me} token={token} friends={friends} onOpenPlayer={onOpenPlayer} say={say} />
        {alerts.canOffer('friend') && (
          <div className="group friend-alerts">
            <span className="row-icon bell-icon">
              <IconBell />
            </span>
            <span className="small">{t('Get a notification when someone wants to be your friend?')}</span>
            <button className="resume-btn" disabled={busy} onClick={() => void work(() => alerts.turnOn('friend'))}>
              {t('Turn on')}
            </button>
          </div>
        )}
        {list && (
          <section>
            <h3>{t('Your friends')}</h3>
            {list.friends.length ? (
              <>
                <ul className="group friend-list">
                  {list.friends.map((p) => (
                    <Row key={p.key} player={p} onOpen={onOpenPlayer}>
                      {joined.get(p.username) ? (
                        <span className="ach-xp">+{FRIEND_XP} XP</span>
                      ) : (
                        joined.has(p.username) && <span className="small muted">{t('Joined')}</span>
                      )}
                    </Row>
                  ))}
                </ul>
                <button className="chip" onClick={onBoard}>
                  <IconBoard />
                  {t('See the friends leaderboard')}
                </button>
              </>
            ) : (
              <p className="small muted">{t('None yet. Once you have some, a leaderboard shows who holds the most pixels.')}</p>
            )}
          </section>
        )}
        {!!list?.asked.length && (
          <section>
            <h3>{t('Requests you sent')}</h3>
            <ul className="group friend-list">
              {list.asked.map((p) => (
                <Row key={p.key} player={p} onOpen={onOpenPlayer}>
                  <button className="chip" disabled={busy} onClick={() => void work(() => friends.drop(p))} aria-label={t('Cancel your request to {name}', { name: p.username })}>
                    {t('Cancel request')}
                  </button>
                </Row>
              ))}
            </ul>
          </section>
        )}
        <FriendsCard me={me} token={token} config={config} invites={invites} onInvites={setInvites} say={say} />
      </div>
    </Sheet>
  );
}
