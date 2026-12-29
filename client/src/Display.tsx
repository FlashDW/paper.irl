import { Switch } from './Switch';
import { setColorBlind, useColorBlind } from './teamColors';

/** In your profile: how the game looks on this device. */
export function DisplaySettings() {
  const colorBlind = useColorBlind();
  return (
    <div className="logins">
      <h4>Display</h4>
      <div className="login-row switch-row">
        <span className="switch-text">
          <span id="color-blind" className="login-name">Color-blind mode</span>
          <span id="color-blind-what" className="small muted">Team colors that are easier to tell apart, and a shape for each team.</span>
        </span>
        <Switch on={colorBlind} onFlip={setColorBlind} labelledBy="color-blind" describedBy="color-blind-what" />
      </div>
    </div>
  );
}

/** Where the teams' colors matter, for whoever can't tell them apart: turns color-blind mode on (or off again). */
export function ColorHelp() {
  const on = useColorBlind();
  return (
    <p className="small muted color-help">
      {on ? 'Color-blind mode is on.' : 'Hard to tell the teams’ colors apart?'}{' '}
      <button type="button" className="link inline" onClick={() => setColorBlind(!on)}>
        {on ? 'Turn it off' : 'Turn on color-blind mode'}
      </button>
    </p>
  );
}
