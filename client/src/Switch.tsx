/** An on/off switch, like the iPhone's own. `labelledBy`, `describedBy`: ids of the texts next to it. */
export function Switch({ on, busy, onFlip, labelledBy, describedBy }: { on: boolean; busy?: boolean; onFlip: (on: boolean) => void; labelledBy: string; describedBy?: string }) {
  return (
    <button
      type="button"
      role="switch"
      className="switch"
      aria-checked={on}
      aria-busy={busy}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onClick={() => !busy && onFlip(!on)}
    >
      <span />
    </button>
  );
}
