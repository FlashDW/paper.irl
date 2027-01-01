import { isLang, LANGS, LANGUAGES } from '../../shared/i18n';
import { Flag } from './icons';
import { chooseLang, chosenLang, lang, t } from './lang';
import { Switch } from './Switch';
import { setColorBlind, useColorBlind } from './teamColors';

/** In your settings: how the game looks on this device. */
export function DisplaySettings() {
  const colorBlind = useColorBlind();
  return (
    <section className="section">
      <h4>{t('Display')}</h4>
      <div className="group">
        <div className="login-row switch-row">
          <span className="switch-text">
            <span id="color-blind" className="login-name">{t('Color-blind mode')}</span>
            <span id="color-blind-what" className="small muted">{t('Team colors that are easier to tell apart, and a shape for each team.')}</span>
          </span>
          <Switch on={colorBlind} onFlip={setColorBlind} labelledBy="color-blind" describedBy="color-blind-what" />
        </div>
        <div className="login-row switch-row">
          <label htmlFor="language" className="login-name">{t('Language')}</label>
          <select id="language" className="choice" value={chosenLang() ?? ''} onChange={(e) => chooseLang(isLang(e.target.value) ? e.target.value : null)}>
            <option value="">{t('Same as your iPhone')}</option>
            {LANGS.map((l) => (
              <option key={l} value={l} lang={l}>{LANGUAGES[l]}</option>
            ))}
          </select>
        </div>
      </div>
    </section>
  );
}

/** On the website: the same page in the other language, behind its flag. */
export function LanguageLink({ className = '' }: { className?: string }) {
  const other = LANGS.find((l) => l !== lang())!;
  return (
    <a className={`pill-btn lang-btn${className}`} href={`/?lang=${other}`} hrefLang={other} lang={other} aria-label={LANGUAGES[other]} title={LANGUAGES[other]}>
      <Flag lang={other} />
    </a>
  );
}

/** Where the teams' colors matter, for whoever can't tell them apart: turns color-blind mode on (or off again). */
export function ColorHelp() {
  const on = useColorBlind();
  return (
    <p className="small muted color-help">
      {on ? t('Color-blind mode is on.') : t('Hard to tell the teams’ colors apart?')}{' '}
      <button type="button" className="link inline" onClick={() => setColorBlind(!on)}>
        {on ? t('Turn it off') : t('Turn on color-blind mode')}
      </button>
    </p>
  );
}
