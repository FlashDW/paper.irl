import { useState } from 'react';
import { settingsNames, t } from './lang';
import { isApp } from './native';
import { Sheet } from './Panels';
import { rich } from './rich';

/** How to turn location back on, step by step (in the iPhone's settings). */
function Steps() {
  const { settings, whileUsing, precise } = settingsNames();
  return (
    <ol className="help-steps">
      <li>{rich('Open the <b>{settings}</b> app, then <b>Privacy & Security</b> → <b>Location Services</b>, and make sure it is on.', { settings })}</li>
      <li>
        {rich('Then <open>open paper.irl’s settings</open> → <b>Location</b>: choose <b>{whileUsing}</b>, and turn on <b>{precise}</b> (the map needs to know which street you are on).', {
          whileUsing,
          precise,
          open: (words) => (isApp ? <a className="link inline" href="app-settings:">{words}</a> : words),
        })}
      </li>
      <li>{rich('Come back here and tap <b>Try again</b>.')}</li>
    </ol>
  );
}

/**
 * Turning location on, when it is off (refused) or can't be found. Nothing asks a second
 * time once location was refused, so it has to be allowed again in the settings.
 */
export function LocationHelp({
  status,
  onRetry,
  onClose,
}: {
  status: 'denied' | 'unavailable';
  /** Looks again: whether location works now. */
  onRetry: () => Promise<boolean>;
  onClose: () => void;
}) {
  const [trying, setTrying] = useState(false);
  const [failed, setFailed] = useState(false);
  const retry = async () => {
    setTrying(true);
    setFailed(false);
    const ok = await onRetry();
    setTrying(false);
    if (!ok) setFailed(true);
  };
  return (
    <Sheet title={status === 'denied' ? t('Turn on location') : t('Can’t find your location')} onClose={onClose}>
      <div className="location-help">
        <p className="small">
          {t('paper.irl draws where you go, so it needs your location while it is open. It is only used to color the map: nobody can see which pixels are yours.')}
        </p>
        {status === 'unavailable' && (
          <p className="small muted">
            {t('Your device couldn’t tell where you are. Location may be off for the whole device, or the signal is weak (it is quicker outdoors).')}
          </p>
        )}
        <Steps />
        <button className="primary help-retry" onClick={retry} disabled={trying} aria-busy={trying}>
          {trying ? t('Looking for you…') : t('Try again')}
        </button>
        {failed && (
          <p className="small help-failed" role="status">
            {t('Still off. Check the steps above, then try again. Closing paper.irl and opening it again can help too.')}
          </p>
        )}
      </div>
    </Sheet>
  );
}
