import { useEffect, useState, type ReactNode } from 'react';
import { FRIEND_XP, INVITE_PIXELS } from '../../shared/levels';
import { inviterIn } from '../../shared/links';
import type { AuthResult, Friend, LoginProvider, ServerConfig } from '../../shared/protocol';
import { api, type Invited, type ServerError, type SignInProof } from './api';
import { IconClose, Logo } from './icons';
import { pasteInvitation } from './invitation';
import { pageLink, t } from './lang';
import { rich } from './rich';
import { ProviderButtons } from './SignInButtons';
import { TeamChoice } from './TeamChoice';
import { isApp, SERVER } from './native';

type View = 'create' | 'login' | 'forgot' | 'sent' | 'pick';

export const PageLink = ({ to, children }: { to: string; children: ReactNode }) => (
  <a className="link small-link" href={SERVER + pageLink(to)} target="_blank" rel="noopener">
    {children}
  </a>
);

/**
 * Logging in, or signing up: with Google or Apple, or a username and password (and an email, to reset a
 * forgotten password). It opens from "I have an account"; to play, nobody has to sign up first (Start.tsx).
 * `onClose` (the × or Escape) puts it away. With a new account (`created`) they still have to be shown
 * their team.
 */
export function Onboarding({
  signIn,
  from,
  invitedBy,
  onDone,
  onClose,
}: {
  signIn: ServerConfig['signIn'];
  /**
   * They have been playing here without signing in (its login), and want their own account back: only
   * logging in, with its username. What they drew comes along. (Google and Apple: see KeepCard.)
   */
  from?: string;
  /** Whose link opened the app, if one did. */
  invitedBy: string | null;
  onDone: (r: AuthResult, created: boolean) => void;
  onClose: () => void;
}) {
  const [view, setView] = useState<View>('login');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [login, setLogin] = useState('');
  /** Who invited them (null until they say someone did). */
  const [friend, setFriend] = useState(invitedBy);
  /** Who that is, once the rest is filled in: then they pick a team, which makes the account. */
  const [found, setFound] = useState<Friend | null>(null);
  useEffect(() => {
    if (!invitedBy) return;
    setFriend(invitedBy);
    setFound(null);
  }, [invitedBy]);
  const [error, setError] = useState('');
  const [taken, setTaken] = useState(false);
  const [busy, setBusy] = useState(false);
  /** After a first Google or Apple sign-in: the name to pick, and the server's ticket for it. */
  const [newcomer, setNewcomer] = useState<{ ticket: string; provider: LoginProvider; email: string | null } | null>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  const go = (v: View) => {
    setView(v);
    setError('');
    setTaken(false);
  };

  const run = async (work: () => Promise<void>, onError?: (err: ServerError) => void) => {
    setBusy(true);
    setError('');
    setTaken(false);
    try {
      await work();
    } catch (err) {
      setError((err as Error).message);
      onError?.(err as ServerError);
    } finally {
      setBusy(false);
    }
  };

  /** Makes the account. (If something is wrong with it, they are back at the form, which says what.) */
  const create = (invited?: Invited) => {
    if (view === 'create') {
      run(
        async () => onDone(await api.register(name.trim(), password, email.trim() || undefined, invited), true),
        (err) => {
          setFound(null);
          setTaken(err.status === 409 && err.field !== 'email');
        },
      );
    } else if (newcomer) {
      run(
        async () => onDone(await api.finishSignIn(newcomer.ticket, name.trim(), invited), true),
        (err) => {
          setFound(null);
          // The ticket lasts 15 minutes: after that, start again from the provider's button.
          if (err.expired) {
            setNewcomer(null);
            setView('create');
          }
        },
      );
    }
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (view === 'create' || view === 'pick') {
      const inviter = friend?.trim();
      if (inviter) run(async () => setFound(await api.inviter(inviter)));
      else create();
    } else if (view === 'login') {
      run(async () => onDone(await api.login(name.trim(), password, from), false));
    } else if (view === 'forgot') {
      run(async () => {
        await api.forgotPassword(login.trim());
        go('sent');
      });
    }
  };

  const withProvider = (provider: LoginProvider, proof: SignInProof) =>
    run(async () => {
      const r = await api.signIn(provider, proof);
      if ('needsName' in r) {
        setNewcomer({ ticket: r.ticket, provider, email: r.email });
        setName(r.suggestion);
        setView('pick');
      } else {
        onDone(r, !!r.created);
      }
    });

  const providerName = newcomer?.provider === 'apple' ? 'Apple' : 'Google';
  const label =
    view === 'create' ? t('Create account') : view === 'login' ? t('Log in') : view === 'pick' ? t('Pick a username') : t('Reset your password');
  const ready =
    view === 'create'
      ? name.trim().length >= 3 && password.length >= 6
      : view === 'login'
        ? name.trim().length >= 3 && password.length >= 1
        : view === 'forgot'
          ? login.trim().length >= 3
          : view === 'pick'
            ? name.trim().length >= 3
            : false;

  if (found) {
    return (
      <div className="modal-backdrop">
        <div className="modal" role="dialog" aria-labelledby="which-team">
          <button className="icon-btn ghost modal-close" onClick={onClose} aria-label={t('Close')}>
            <IconClose />
          </button>
          <h2 id="which-team" className="modal-title">
            {t('Which team do you want?')}
          </h2>
          <TeamChoice friend={found} busy={busy} onPick={(apart) => create({ friend: found.username, apart })} />
          <button className="link" onClick={() => setFound(null)}>
            {t('Back')}
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="modal-backdrop">
      <form className="modal" onSubmit={submit} aria-label={label}>
        <button type="button" className="icon-btn ghost modal-close" onClick={onClose} aria-label={t('Close')}>
          <IconClose />
        </button>
        <div className="brand big">
          <Logo size={28} />
          <span>Paper.irl</span>
        </div>

        {(view === 'create' || view === 'login') && (
          <>
            {from ? (
              <>
                <h2 className="modal-title">{t('Log in')}</h2>
                <p className="lead">{t('What you’ve drawn here comes along, in the color of that account’s team.')}</p>
              </>
            ) : (
              <>
                <div className="tabs" role="tablist">
                  <button type="button" role="tab" aria-selected={view === 'login'} className={view === 'login' ? 'active' : ''} onClick={() => go('login')}>
                    {t('Log in')}
                  </button>
                  <button type="button" role="tab" aria-selected={view === 'create'} className={view === 'create' ? 'active' : ''} onClick={() => go('create')}>
                    {t('Create account')}
                  </button>
                </div>
                <ProviderButtons google={signIn.google} apple={signIn.apple} busy={busy} or onProof={withProvider} onError={setError} />
              </>
            )}
            <label className="field">
              <span>{view === 'login' && signIn.email ? t('Username or email') : t('Username')}</span>
              <input
                autoFocus={!isApp && !signIn.google && !signIn.apple}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={view === 'create' ? t('e.g. pixelwalker') : signIn.email ? t('Your username or email') : t('Your username')}
                maxLength={view === 'login' ? 254 : 20}
                autoComplete="username"
                autoCapitalize="off"
                spellCheck={false}
              />
            </label>
            {/* Not a <label> around it all: the Forgot button would take the label from the input. */}
            <div className="field">
              <span className="field-head">
                <label htmlFor="onb-password">{t('Password')}</label>
                {view === 'login' && signIn.email && (
                  <button type="button" className="link small-link" onClick={() => { setLogin(name.trim()); go('forgot'); }}>
                    {t('Forgot password?')}
                  </button>
                )}
              </span>
              <input
                id="onb-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={view === 'create' ? t('At least 6 characters') : t('Your password')}
                autoComplete={view === 'create' ? 'new-password' : 'current-password'}
              />
            </div>
            {view === 'create' && signIn.email && (
              <label className="field">
                <span>
                  {t('Email')} <span className="optional">{t('(optional)')}</span>
                </span>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t('For lost passwords and news')}
                  maxLength={254}
                  autoComplete="email"
                  autoCapitalize="off"
                  spellCheck={false}
                />
              </label>
            )}
          </>
        )}

        {view === 'forgot' && (
          <>
            <h2 className="modal-title">{t('Reset your password')}</h2>
            <p className="lead">
              {t('Enter your username or your account’s email. If the account has a confirmed email, we’ll send it a link to set a new password.')}
            </p>
            <label className="field">
              <span>{t('Username or email')}</span>
              <input
                autoFocus
                value={login}
                onChange={(e) => setLogin(e.target.value)}
                maxLength={254}
                autoComplete="username"
                autoCapitalize="off"
                spellCheck={false}
              />
            </label>
          </>
        )}

        {view === 'sent' && (
          <>
            <h2 className="modal-title">{t('Check your email')}</h2>
            <p className="lead">
              {t('If that account has a confirmed email, a link to set a new password is on its way. It works for an hour. Nothing there? Look in your spam folder.')}
            </p>
            <p className="small muted">
              {signIn.google || signIn.apple
                ? t('No email on your account? Add one in your profile’s settings on a device where you’re still logged in, or sign in with Google or Apple if you connected them.')
                : t('No email on your account? Add one in your profile’s settings on a device where you’re still logged in.')}
            </p>
          </>
        )}

        {view === 'pick' && newcomer && (
          <>
            <h2 className="modal-title">{t('Pick a username')}</h2>
            <p className="lead">
              {newcomer.email
                ? t('You’re signing in with {provider} for the first time. Other players see this name on the leaderboards, never your email.', { provider: providerName })
                : t('You’re signing in with {provider} for the first time. Other players see this name on the leaderboards, never your account.', { provider: providerName })}
            </p>
            <label className="field">
              <span>{t('Username')}</span>
              <input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={20}
                autoComplete="username"
                autoCapitalize="off"
                spellCheck={false}
              />
            </label>
          </>
        )}

        {(view === 'create' || view === 'pick') &&
          (friend === null ? (
            <button type="button" className="link small-link friend-link" onClick={() => void pasteInvitation().then(setFriend)}>
              {t('Invited by a friend?')}
            </button>
          ) : (
            <label className="field">
              <span>
                {t('Friend’s username')} <span className="optional">{t('(optional)')}</span>
              </span>
              <input
                autoFocus={!friend}
                value={friend}
                onChange={(e) => setFriend(inviterIn(e.target.value))}
                placeholder={t('Who invited you?')}
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
              />
              <span className="field-note">
                {t('Next, you pick their team or a different one. Once you’ve drawn {n} pixels, you both get {xp} XP.', { n: INVITE_PIXELS, xp: FRIEND_XP })}
              </span>
            </label>
          ))}

        {error && (
          <p className="error">
            {error}
            {taken && (
              <>
                {' '}
                <button type="button" className="link inline" onClick={() => go('login')}>
                  {t('Is it yours? Log in')}
                </button>
              </>
            )}
          </p>
        )}

        {view !== 'sent' && (
          <button className="primary" disabled={busy || !ready}>
            {busy
              ? t('Please wait…')
              : view === 'create' || view === 'pick'
                ? t('Create account')
                : view === 'login'
                  ? t('Log in')
                  : t('Send link')}
          </button>
        )}
        {(view === 'forgot' || view === 'sent' || view === 'pick') && (
          <button
            type="button"
            className={view === 'sent' ? 'primary' : 'link'}
            onClick={() => {
              setNewcomer(null);
              go(view === 'pick' ? 'create' : 'login');
            }}
          >
            {view === 'pick' ? t('Cancel') : t('Back to log in')}
          </button>
        )}

        {(view === 'create' || view === 'pick') && (
          <ul className="fineprint">
            <li>{t('Other players never see your dot, and the map never shows who drew a pixel: only its team.')}</li>
            <li>{t('Watch where you’re going, not your phone. In a car, let a passenger hold the phone: never use it while driving.')}</li>
          </ul>
        )}
        {view !== 'sent' && (
          <p className="modal-privacy">
            {view === 'create' || view === 'pick' ? (
              rich('By making an account, you agree to the <terms>Terms of use</terms> and <privacy>Privacy policy</privacy>.', {
                terms: (words) => <PageLink to="/terms">{words}</PageLink>,
                privacy: (words) => <PageLink to="/privacy">{words}</PageLink>,
              })
            ) : (
              <>
                <PageLink to="/terms">{t('Terms of use')}</PageLink>
                {' · '}
                <PageLink to="/privacy">{t('Privacy policy')}</PageLink>
              </>
            )}
          </p>
        )}
      </form>
    </div>
  );
}
