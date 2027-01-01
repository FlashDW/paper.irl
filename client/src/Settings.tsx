import { useEffect, useState } from 'react';
import type { Account, LoginProvider, PlayerStats, ServerConfig } from '../../shared/protocol';
import { isUnsaved, noLogin } from '../../shared/protocol';
import type { Alerts, NoticeKind } from './alerts';
import { api, type SignInProof } from './api';
import { DisplaySettings } from './Display';
import { IconChevron } from './icons';
import { pageLink, t, type PlainKey } from './lang';
import { SERVER } from './native';
import { KeepAccount } from './Panels';
import { rich } from './rich';
import { Sheet } from './Sheet';
import { SignInButton } from './SignInButtons';
import { canSetSiriPhrase, readSiriPhrase, setSiriPhrase } from './siriPhrase';
import { Switch } from './Switch';

/** Logging out. From an account they haven't signed in to, there would be no way back: that asks first. */
function LogOut({ username, unsaved, onSignOut, onKeep }: { username: string; unsaved: boolean; onSignOut: () => void; onKeep: () => void }) {
  const [asked, setAsked] = useState(false);
  if (!asked || !unsaved) {
    return (
      <button className="row-btn danger" onClick={() => (unsaved ? setAsked(true) : onSignOut())}>
        {t('Log out on this device')}
      </button>
    );
  }
  return (
    <div className="pw-form delete-account" role="alert">
      <p className="small">
        {rich('<b>Log out of {name}?</b> It’s only on this phone, so there’s no way back into it after that. Sign in first to keep your land.', { name: username })}
      </p>
      <div className="pw-actions wrap">
        <button className="secondary" onClick={onKeep}>
          {t('Sign in')}
        </button>
        <button className="chip danger" onClick={onSignOut}>
          {t('Log out anyway')}
        </button>
        <button className="link" onClick={() => setAsked(false)}>
          {t('Cancel')}
        </button>
      </div>
    </div>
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
      <button className="row-btn danger" onClick={() => setOpen(true)}>
        {t('Delete account…')}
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
        {rich('<b>Delete your account?</b> Your pixels come off the map, and your account, trips, achievements, email and sign-ins are erased for good. This can’t be undone.')}
      </p>
      {hasPassword ? (
        <input
          type="password"
          placeholder={t('Your password')}
          aria-label={t('Your password')}
          value={proof}
          onChange={(e) => setProof(e.target.value)}
          autoComplete="current-password"
        />
      ) : (
        <input
          placeholder={t('Type {name} to confirm', { name: username })}
          aria-label={t('Your username')}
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
          {busy ? t('Deleting…') : t('Delete my account')}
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
          {t('Cancel')}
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
          ? t('Password changed. Your other devices were logged out.')
          : hasPassword
            ? t('Password changed.')
            : t('Password saved. You can now log in on your other devices.'),
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="pw-form" onSubmit={submit}>
      {nudge && <p className="small notice">{t('Set a password so you can log in to this account on your other devices.')}</p>}
      {hasPassword && (
        <input type="password" placeholder={t('Current password')} value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
      )}
      <input
        type="password"
        placeholder={hasPassword ? t('New password') : t('Password (6+ characters)')}
        value={next}
        onChange={(e) => setNext(e.target.value)}
        autoComplete="new-password"
      />
      {error && <p className="small error">{error}</p>}
      <div className="pw-actions">
        <button className="secondary" disabled={busy || next.length < 6 || (hasPassword && !current)}>
          {busy ? t('Saving…') : hasPassword ? t('Change password') : t('Set password')}
        </button>
        {onCancel && (
          <button type="button" className="link" onClick={onCancel}>
            {t('Cancel')}
          </button>
        )}
      </div>
    </form>
  );
}

const NOTICE_TEXT: Record<NoticeKind, { when: PlainKey; what: PlainKey }> = {
  land: {
    when: 'Your land is taken',
    what: 'When another team takes some of your pixels: at most every few hours, and never at night.',
  },
  streak: {
    when: 'Your streak is about to end',
    what: 'A reminder in the evening if you haven’t drawn that day.',
  },
  friend: {
    when: 'Friend requests',
    what: 'When someone wants to be your friend, or accepts your request. Never at night.',
  },
  stopped: {
    when: 'Drawing stops by itself',
    what: 'If you haven’t moved for an hour with your phone locked, for example, or Paper.irl was closed while you were drawing.',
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
    setNote(t('Lock your phone now: the test comes in about 5 seconds.'));
    try {
      await api.alerts.test(token);
      setNote(t('The test is sent.'));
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
    <section className="section">
      <h4>{t('Notifications')}</h4>
      {note && <p className="small ok-note" role="status">{note}</p>}
      {error && <p className="small error" role="alert">{error}</p>}
      {alerts.kinds.some((k) => alerts.state(k) === 'blocked') && (
        <p className="small notice" role="status">
          {rich('Your iPhone doesn’t let Paper.irl send notifications. <open>Open its settings</open>, tap <b>Notifications</b> and allow them.', {
            open: (words) => <a className="link inline" href="app-settings:">{words}</a>,
          })}
        </p>
      )}
      <div className="group">
        {alerts.kinds.map((kind) => {
          const { when, what } = NOTICE_TEXT[kind];
          return (
            <div key={kind} className="login-row switch-row">
              <span className="switch-text">
                <span id={`notice-${kind}`} className="login-name">{t(when)}</span>
                <span id={`notice-${kind}-what`} className="small muted">{t(what)}</span>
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
          <button className="row-btn" disabled={testing} onClick={() => void test()}>
            {t('Send a test notification')}
          </button>
        )}
      </div>
    </section>
  );
}

/** What to say to Siri to start drawing: with the game's name in it or, once they have added it, their own words. */
function SiriSettings() {
  const [phrase, setPhrase] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => void readSiriPhrase().then(setPhrase, () => {}), []);
  const change = async () => {
    setBusy(true);
    setFailed(false);
    try {
      setPhrase(await setSiriPhrase());
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="section">
      <h4>Siri</h4>
      <div className="group">
        <div className="login-row">
          <div className="login-head">
            <span className="login-name">{t('Start drawing with Siri')}</span>
            <span className="login-actions">
              <button className="chip" disabled={busy} onClick={() => void change()}>
                {phrase ? t('Change') : t('Set up')}
              </button>
            </span>
          </div>
          <span className="small muted login-what">
            {phrase
              ? t('Say “{phrase}”.', { phrase })
              : t('Say “Start drawing in Paper.irl”. To say only “Start drawing”, tap Set up once.')}
          </span>
          {failed && (
            <p className="small error" role="alert">
              {t('That didn’t work. You can do it in the Shortcuts app: make a shortcut with Start drawing from Paper.irl, and name it what you want to say.')}
            </p>
          )}
        </div>
      </div>
    </section>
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
    act(() => api.setEmail(token, email), t('We sent a link to {email}. Open it to confirm your email.', { email }), () => setEditingEmail(false));
  const connect = (p: LoginProvider, proof: SignInProof) =>
    act(() => api.linkLogin(token, p, proof), t('{name} is connected. You can log in with it from now on.', { name: PROVIDER_NAMES[p] }));
  const providers = (['google', 'apple'] as const).filter((p) => account.logins.includes(p) || signIn?.[p]);
  const emailShown = !!(signIn?.email || account.email || account.pendingEmail);
  const noWayIn = noLogin(account);
  return (
    <section className="section">
      <h4>{t('Logging in')}</h4>
      {note && <p className="small ok-note" role="status">{note}</p>}
      {error && <p className="small error" role="alert">{error}</p>}

      <div className="group">
        {emailShown && (
          <div className="login-row">
            <div className="login-head">
              <span className="login-name">{t('Email')}</span>
              {!editingEmail && (
                <span className="login-actions">
                  {signIn?.email && (
                    <button className="chip" disabled={busy} onClick={() => { setDraft(account.pendingEmail ?? ''); setEditingEmail(true); setNote(''); setError(''); }}>
                      {account.email || account.pendingEmail ? t('Change') : t('Add')}
                    </button>
                  )}
                  {account.email && (
                    <button className="chip" disabled={busy} onClick={() => act(() => api.setEmail(token, null), t('Your email is removed.'))}>
                      {t('Remove')}
                    </button>
                  )}
                </span>
              )}
            </div>
            <span className="small muted login-what">
              {account.email ?? t('None yet. Add one to reset your password if you forget it, and to get news about the game.')}
            </span>
            {account.pendingEmail && !editingEmail && (
              <p className="small notice login-pending">
                {rich('Waiting for you to confirm <b>{email}</b>: open the link we sent there.', { email: account.pendingEmail })}{' '}
                <button className="link inline" disabled={busy} onClick={() => sendLink(account.pendingEmail!)}>{t('Send again')}</button>
                {' · '}
                <button className="link inline" disabled={busy} onClick={() => act(() => api.cancelEmail(token), t('Cancelled.'))}>{t('Cancel')}</button>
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
                  placeholder={t('you@example.com')}
                  maxLength={254}
                  autoComplete="email"
                  autoCapitalize="off"
                  spellCheck={false}
                />
                <div className="pw-actions">
                  <button className="secondary" disabled={busy || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.trim())}>
                    {busy ? t('Sending…') : t('Send confirmation link')}
                  </button>
                  <button type="button" className="link" onClick={() => setEditingEmail(false)}>
                    {t('Cancel')}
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
                      className="chip"
                      disabled={busy}
                      onClick={() => act(() => api.unlinkLogin(token, p), t('{name} is disconnected.', { name: PROVIDER_NAMES[p] }))}
                    >
                      {t('Disconnect')}
                    </button>
                  </span>
                )}
              </div>
              <span className="small muted login-what">{on ? t('Connected') : t('Not connected. Connect it to log in with {name} too.', { name: PROVIDER_NAMES[p] })}</span>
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
            <span className="login-name">{t('Password')}</span>
            {!noWayIn && !showPw && (
              <span className="login-actions">
                <button className="chip" onClick={() => { setShowPw(true); setNote(''); setError(''); }}>
                  {account.hasPassword ? t('Change') : t('Set one')}
                </button>
              </span>
            )}
          </div>
          {!noWayIn && !showPw && <span className="small muted login-what">{account.hasPassword ? t('Set') : t('None')}</span>}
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
    </section>
  );
}

/** Behind the gear in your profile: what you can change, and your account. */
export function SettingsPanel({
  me,
  token,
  config,
  alerts,
  onBack,
  onClose,
  onAccount,
  onKeep,
  onSignOut,
  onDeleted,
}: {
  me: PlayerStats;
  token: string;
  /** What the server says about itself: here, the ways to log in. */
  config: ServerConfig | null;
  /** Alerts on this phone. */
  alerts: Alerts;
  /** Back to your profile. */
  onBack: () => void;
  onClose: () => void;
  /** Your ways to log in changed. */
  onAccount: (a: Account) => void;
  /** Someone who plays without having signed in wants to (see KeepLand.tsx). */
  onKeep: () => void;
  onSignOut: () => void;
  /** Your account was deleted. */
  onDeleted: () => void;
}) {
  const { account } = me;
  const unsaved = !!account && isUnsaved(account);
  return (
    <Sheet title={t('Settings')} tall onBack={onBack} onClose={onClose}>
      <div className="settings">
        {alerts.kinds.length > 0 && <NotificationSettings token={token} alerts={alerts} canTest={!!(me.isAdmin || me.canSetLocation)} />}
        {canSetSiriPhrase && <SiriSettings />}
        <DisplaySettings />
        {unsaved && <KeepAccount onKeep={onKeep} />}
        {account && !unsaved && <LoginMethods token={token} account={account} signIn={config?.signIn ?? null} onAccount={onAccount} />}
        <section className="section">
          <div className="group">
            {(
              [
                ['/privacy', t('Privacy policy')],
                ['/terms', t('Terms of use')],
                ['/support', t('Help')],
              ] as const
            ).map(([page, name]) => (
              <a key={page} className="row-btn" href={SERVER + pageLink(page)} target="_blank" rel="noopener">
                {name}
                <IconChevron />
              </a>
            ))}
          </div>
          <p className="group-note">{t('Nobody can see which pixels are yours: the map only shows each pixel’s team. Leaderboards list how many you hold.')}</p>
        </section>
        <section className="section">
          <div className="group">
            <LogOut username={me.username} unsaved={unsaved} onSignOut={onSignOut} onKeep={onKeep} />
            {account && <DeleteAccount token={token} username={me.username} hasPassword={account.hasPassword} onDeleted={onDeleted} />}
          </div>
        </section>
      </div>
    </Sheet>
  );
}
