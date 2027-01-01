import { useState } from 'react';
import type { PlayerStats } from '../../shared/protocol';
import { isBlocked, useBlocked } from './blocked';
import { canReadContacts, useContacts, type Suggested } from './contacts';
import { askedText, Row, useWork, type MyFriends, type Say } from './FriendList';
import { t } from './lang';
import { rich } from './rich';
import { Switch } from './Switch';

/** Apple gives this kind of address to those who hide theirs: nobody has it in their contacts. */
const isHiddenEmail = (email: string) => /@privaterelay\.appleid\.com$/i.test(email);

const toSettings = (words: React.ReactNode) => <a className="link inline" href="app-settings:">{words}</a>;

/**
 * Among your friends: a switch that looks for more of them in your contacts, and lets players who have your
 * email in theirs find you. Below it, who was found and isn't your friend yet.
 */
export function ContactFriends({ me, token, friends, onOpenPlayer, say }: { me: PlayerStats; token: string; friends: MyFriends; onOpenPlayer: (u: string) => void; say: Say }) {
  const on = !!friends.list?.contacts;
  const contacts = useContacts(token, on);
  const blocked = useBlocked();
  const { busy, work } = useWork(say);
  /** The switch being flipped, and which way: it shows there at once, and goes back if that fails. */
  const [flipping, setFlipping] = useState<boolean | null>(null);
  /** They wanted to turn it on, and iOS doesn't let the app see the contacts. */
  const [refused, setRefused] = useState(false);
  if (!canReadContacts || !friends.list || !contacts.access) return null;

  const flip = (to: boolean) => {
    setFlipping(to);
    void work(async () => {
      if (to && (await contacts.ask()) === 'no') return setRefused(true);
      setRefused(false);
      await friends.lookInContacts(to);
    }).finally(() => setFlipping(null));
  };
  const { access } = contacts;
  const sees = access === 'all' || access === 'some';
  const found = contacts.found?.filter(({ player }) => friends.relation(player) === null && !isBlocked(blocked, player));
  const email = me.account?.email;
  return (
    <section className="contact-friends">
      <div className="group switch-row">
        <span className="switch-text">
          <h3 id="contacts-switch">{t('Friends from your contacts')}</h3>
          <span id="contacts-what" className="small muted">
            {on
              ? t('People who have your email in their contacts can find you too.')
              : t('See who in your contacts plays, and let people who have your email find you. Only scrambled emails are sent to check, and none of them are kept.')}
          </span>
        </span>
        <Switch on={flipping ?? on} busy={busy} onFlip={flip} labelledBy="contacts-switch" describedBy="contacts-what" />
      </div>
      {access === 'no' && (on || refused) && (
        <p className="small notice" role="status">
          {rich('Your iPhone doesn’t let Paper.irl see your contacts. <open>Open its settings</open> and turn on <b>Contacts</b>.', { open: toSettings })}
        </p>
      )}
      {on && access === 'ask' && (
        <button className="resume-btn contacts-look" disabled={busy} onClick={() => void work(contacts.ask)}>
          {t('Look in my contacts')}
        </button>
      )}
      {on && sees && (
        <>
          {!!found?.length && (
            <ul className="group friend-list">
              {found.map((s) => (
                <SuggestedRow key={s.player.key} {...s} busy={busy} onOpen={onOpenPlayer} onAdd={() => void work(async () => say(askedText(await friends.ask(s.player)), 'ok'))} />
              ))}
            </ul>
          )}
          {contacts.failed && !found ? (
            <p className="small error" role="alert">{t('Couldn’t check your contacts. Check your connection and try again.')}</p>
          ) : (
            !found?.length && (
              <p className="small muted" role="status">
                {found ? t('Nobody new right now. Your contacts show up here once they turn this on too.') : t('Looking in your contacts…')}
              </p>
            )
          )}
          {access === 'some' && (
            <p className="small muted">{rich('Paper.irl only sees the contacts you picked. <open>Pick more in its settings</open>.', { open: toSettings })}</p>
          )}
          {(!email || isHiddenEmail(email)) && (
            <p className="small notice">{t('Your account has no email that your friends would know, so they can’t find you yet. Add yours in Settings.')}</p>
          )}
        </>
      )}
    </section>
  );
}

function SuggestedRow({ name, player, busy, onOpen, onAdd }: Suggested & { busy: boolean; onOpen: (u: string) => void; onAdd: () => void }) {
  return (
    <Row player={player} aka={name} onOpen={onOpen}>
      <button className="resume-btn" disabled={busy} onClick={onAdd} aria-label={t('Send {name} a friend request', { name: player.username })}>
        {t('Add friend')}
      </button>
    </Row>
  );
}
