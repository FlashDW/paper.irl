import { useEffect, useRef, useState } from 'react';
import type { Account, AuthResult, LoginProvider, OtherAccount, PlayerStats, ServerConfig } from '../../shared/protocol';
import { TEAM_NAMES } from '../../shared/protocol';
import { api, type ServerError, type SignInProof } from './api';
import { IconClose } from './icons';
import { t } from './lang';
import { rich } from './rich';
import { ProviderButtons } from './SignInButtons';

/**
 * Keeping an account that was made without signing in (isUnsaved): the login on this phone is the only
 * way into it, so after a drawing the game offers to add another. With Google or Apple, or with a
 * username and password, it is the same account from then on, with everything they drew. If that Google or
 * Apple login opens another account already, they have played before: they can go back to that one, and
 * what they drew comes along.
 */
const NAMES: Record<LoginProvider, string> = { google: 'Google', apple: 'Apple' };

type SignIn = ServerConfig['signIn'];

/** The offer, at the bottom of the screen. */
export function KeepCard({
  me,
  token,
  pixels,
  place,
  signIn,
  onSaved,
  onSwitch,
  onUsername,
  onLater,
}: {
  me: PlayerStats;
  token: string;
  /** How much land there is to keep. */
  pixels: number;
  /** Their place in the neighbourhood after this drawing (null: not known). */
  place: string | null;
  signIn: SignIn;
  /** Google or Apple open this account too from now on. */
  onSaved: (account: Account) => void;
  /** Back in the account they had (its login), with what they drew here. */
  onSwitch: (r: AuthResult) => void;
  /** With a username and password instead: see KeepForm. */
  onUsername: () => void;
  onLater: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** The account they had, and the proof that opens it. */
  const [had, setHad] = useState<{ provider: LoginProvider; proof: SignInProof; account: OtherAccount } | null>(null);
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const save = (provider: LoginProvider, proof: SignInProof) =>
    run(async () => {
      try {
        onSaved((await api.linkLogin(token, provider, proof)).account);
      } catch (e) {
        const { opens } = e as ServerError;
        if (!opens) throw e;
        setHad({ provider, proof, account: opens });
      }
    });
  const goBack = ({ provider, proof }: { provider: LoginProvider; proof: SignInProof }) =>
    run(async () => {
      const r = await api.signIn(provider, proof, token);
      if ('token' in r) onSwitch(r);
    });

  if (had) {
    const { username, team } = had.account;
    return (
      <section className="card" aria-labelledby="keep-title">
        <h2 id="keep-title">{t('You’ve played before')}</h2>
        <p className="card-text">
          {rich('Your {provider} account opens <b>{name}</b> on Team {team}. Go back to it, and what you drew here comes along, in its team’s color.', {
            provider: NAMES[had.provider],
            name: username,
            team: t(TEAM_NAMES[team]),
          })}
        </p>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary card-btn" disabled={busy} aria-busy={busy} onClick={() => void goBack(had)}>
          {busy ? t('Please wait…') : t('Go back to {name}', { name: username })}
        </button>
        <div className="card-links">
          <button className="link" disabled={busy} onClick={() => setHad(null)}>
            {t('Not now')}
          </button>
        </div>
      </section>
    );
  }
  const providers = signIn.google || signIn.apple;
  return (
    <section className="card" aria-labelledby="keep-title">
      <h2 id="keep-title">{pixels > 1 ? t('Keep your {n} pixels', { n: pixels }) : t('Keep your account')}</h2>
      {place && <p className="place-line" role="status">{place}</p>}
      <p className="card-text">
        {rich('You’re playing as <b>{name}</b>. Sign in so your land is still yours if you lose your phone.', { name: me.username })}
      </p>
      {error && <p className="error" role="alert">{error}</p>}
      <ProviderButtons google={signIn.google} apple={signIn.apple} busy={busy} onProof={save} onError={setError} />
      {!providers && (
        <button className="primary card-btn" onClick={onUsername}>
          {t('Use a username')}
        </button>
      )}
      <div className="card-links">
        {providers && (
          <button className="link" onClick={onUsername}>
            {t('Use a username')}
          </button>
        )}
        <button className="link" onClick={onLater}>
          {t('Later')}
        </button>
      </div>
    </section>
  );
}

/**
 * The same with a username and a password (`login`); or, once Google or Apple open the account, just the
 * name others see (`name`), instead of the made-up one.
 */
export function KeepForm({
  kind,
  me,
  token,
  withEmail,
  onRename,
  onAccount,
  onHadOne,
  onClose,
  onDone,
}: {
  kind: 'login' | 'name';
  me: PlayerStats;
  token: string;
  /** The server can send emails, to reset a forgotten password. */
  withEmail: boolean;
  /** Gives them that username, or throws why they can't have it. */
  onRename: (to: string) => Promise<void>;
  onAccount: (account: Account) => void;
  /** They have an account already, and want to log in to it. */
  onHadOne: () => void;
  onClose: () => void;
  /** `email`: where a link to confirm it went. */
  onDone: (email?: string) => void;
}) {
  const [name, setName] = useState(me.username);
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** An email the link has gone to already (when something after it went wrong, and they try again). */
  const sent = useRef<{ email: string; account: Account } | null>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const to = name.trim();
      if (to !== me.username) await onRename(to);
      const at = email.trim();
      if (kind === 'login') {
        if (at && sent.current?.email !== at) sent.current = { email: at, account: (await api.setEmail(token, at)).account };
        await api.setPassword(token, password);
        onAccount({ ...(sent.current?.account ?? me.account!), hasPassword: true });
      }
      onDone(kind === 'login' && at ? at : undefined);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  const title = kind === 'login' ? t('Pick a username and password') : t('Your land is safe');
  return (
    <div className="modal-backdrop">
      <form className="modal" onSubmit={submit} aria-label={title}>
        <button type="button" className="icon-btn ghost modal-close" onClick={onClose} aria-label={t('Close')}>
          <IconClose />
        </button>
        <h2 className="modal-title">{title}</h2>
        <p className="lead">
          {kind === 'login'
            ? t('With them you can log in on any phone and get back to your land.')
            : t('Now pick the name other players see on the leaderboards, or keep this one.')}
        </p>
        <label className="field">
          <span>{t('Username')}</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={20}
            autoComplete="username"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
          />
        </label>
        {kind === 'login' && (
          <label className="field">
            <span>{t('Password')}</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t('At least 6 characters')}
              autoComplete="new-password"
            />
          </label>
        )}
        {kind === 'login' && withEmail && (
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
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy || name.trim().length < 3 || (kind === 'login' && password.length < 6)}>
          {busy ? t('Please wait…') : kind === 'login' ? t('Save my account') : name.trim() === me.username ? t('Keep {name}', { name: me.username }) : t('Save')}
        </button>
        {kind === 'login' && (
          <button type="button" className="link" onClick={onHadOne}>
            {t('I have an account')}
          </button>
        )}
      </form>
    </div>
  );
}
