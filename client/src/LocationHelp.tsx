import { useEffect, useRef, useState } from 'react';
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
        {rich('Then <open>open Paper.irl’s settings</open> → <b>Location</b>: choose <b>{whileUsing}</b>, and turn on <b>{precise}</b> (the map needs to know which street you are on).', {
          whileUsing,
          precise,
          open: (words) => (isApp ? <a className="link inline" href="app-settings:">{words}</a> : words),
        })}
      </li>
      <li>{rich('Come back here and tap <b>Try again</b>.')}</li>
    </ol>
  );
}

/** The same for a location that is only rough (see isRough): the switch for it, or going outside. */
function RoughSteps() {
  return (
    <ol className="help-steps">
      <li>
        {rich('<open>Open Paper.irl’s settings</open> → <b>Location</b>, and turn on <b>{precise}</b>.', {
          precise: settingsNames().precise,
          open: (words) => (isApp ? <a className="link inline" href="app-settings:">{words}</a> : words),
        })}
      </li>
      <li>{t('Is it on already? Then go outside: your iPhone finds you better there.')}</li>
      <li>{rich('Come back here and tap <b>Try again</b>.')}</li>
    </ol>
  );
}

/**
 * Turning location on, when it is off (refused), can't be found, or is too rough to draw with. Nothing
 * asks a second time once location was refused, so it has to be allowed again in the settings.
 */
export function LocationHelp({
  status,
  onRetry,
  onClose,
}: {
  status: 'denied' | 'unavailable' | 'rough';
  /** Looks again: whether location works now. */
  onRetry: () => Promise<boolean>;
  onClose: () => void;
}) {
  const [trying, setTrying] = useState(false);
  const [failed, setFailed] = useState(false);
  // (On a small phone, the answer would be below the screen's edge.)
  const answer = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    answer.current?.closest('.sheet-body')?.scrollTo({ top: 9999, behavior: 'smooth' });
  }, [failed]);
  const retry = async () => {
    setTrying(true);
    setFailed(false);
    const ok = await onRetry();
    setTrying(false);
    if (!ok) setFailed(true);
  };
  return (
    <Sheet title={status === 'denied' ? t('Turn on location') : status === 'rough' ? t('Your location is too rough') : t('Can’t find your location')} onClose={onClose}>
      <div className="location-help">
        <p className="small">
          {status === 'rough'
            ? t('Your iPhone only tells Paper.irl roughly where you are. The map can’t know which street you’re on, so nothing is drawn.')
            : t('Paper.irl draws where you go, so it needs your location while it is open. It is only used to color the map: nobody can see which pixels are yours.')}
        </p>
        {status === 'unavailable' && (
          <p className="small muted">
            {t('Your device couldn’t tell where you are. Location may be off for the whole device, or the signal is weak (it is quicker outdoors).')}
          </p>
        )}
        {status === 'rough' ? <RoughSteps /> : <Steps />}
        <button className="primary help-retry" onClick={retry} disabled={trying} aria-busy={trying}>
          {trying ? t('Looking for you…') : t('Try again')}
        </button>
        {failed && (
          <p className="small help-failed" role="status" ref={answer}>
            {status === 'rough'
              ? t('Still too rough. Check the steps above, then try again.')
              : t('Still off. Check the steps above, then try again. Closing Paper.irl and opening it again can help too.')}
          </p>
        )}
      </div>
    </Sheet>
  );
}
