import { useState } from 'react';
import { Sheet } from './Panels';
import { isApp } from './native';

/** How to turn location back on, step by step (in the iPhone's settings). */
function Steps() {
  return (
    <ol className="help-steps">
      <li>
        Open the <b>Settings</b> app, then <b>Privacy &amp; Security</b> → <b>Location Services</b>, and make sure it is on.
      </li>
      <li>
        Then {isApp ? <a className="link inline" href="app-settings:">open paper.irl’s settings</a> : <>open <b>Settings</b> → <b>Apps</b> → <b>paper.irl</b></>}{' '}
        → <b>Location</b>: choose <b>While Using the App</b>, and turn on <b>Precise Location</b> (the map needs to know
        which street you are on).
      </li>
      <li>
        Come back here and tap <b>Try again</b>.
      </li>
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
    <Sheet title={status === 'denied' ? 'Turn on location' : 'Can’t find your location'} onClose={onClose}>
      <div className="location-help">
        <p className="small">
          paper.irl draws where you go, so it needs your location while it is open. It is only used to color the map: nobody can
          see which pixels are yours.
        </p>
        {status === 'unavailable' && (
          <p className="small muted">Your device couldn't tell where you are. Location may be off for the whole device, or the signal is weak (it is quicker outdoors).</p>
        )}
        <Steps />
        <button className="primary help-retry" onClick={retry} disabled={trying} aria-busy={trying}>
          {trying ? 'Looking for you…' : 'Try again'}
        </button>
        {failed && (
          <p className="small help-failed" role="status">
            Still off. Check the steps above, then try again. {isApp ? 'Closing and opening paper.irl again' : 'Reloading the page'} can help too.
          </p>
        )}
      </div>
    </Sheet>
  );
}
