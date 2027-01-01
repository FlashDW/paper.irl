import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { IconBack, IconClose } from './icons';
import { t } from './lang';

/**
 * A panel over the map: on a phone a sheet at the bottom, like the iPhone's own. It comes up half high,
 * with the map in sight above it, or (`tall`) up to the top of the screen. Dragged by its top it goes
 * from one to the other, and dragged down it closes (also by what is in it, once that is scrolled to
 * its start). A wide screen has it at the side.
 */

const phone = () => window.innerWidth <= 720;
/** Motion the player doesn't want (their phone's Reduce Motion): then it's just there, and gone. */
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** How the iPhone's sheets move. */
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const COMES_MS = 420;
const GOES_MS = 220;
/** Another panel in its place within this long (your profile, then your settings) is the same sheet with something else in it. */
const SWAP_MS = 80;
/** A flick goes this much further than the finger did (ms at its speed). */
const FLICK_MS = 180;

/** The one on screen, and the last one that was. */
let open: HTMLElement | null = null;
let leaving: HTMLElement | null = null;
let last = { height: 0, at: -Infinity };

/** Slides the panel out, if there is one, and then does this (closing it, that is). */
export function leaveSheet(then: () => void, from = 0) {
  const el = open;
  if (!el || !phone() || still()) return then();
  if (leaving === el) return;
  leaving = el;
  el.animate([{ transform: `translateY(${from}px)` }, { transform: 'translateY(calc(100% + 40px))' }], { duration: GOES_MS, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' });
  el.previousElementSibling?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: GOES_MS, fill: 'forwards' });
  // (Not when the animation says it's done: with the app in the background, it wouldn't.)
  setTimeout(() => {
    leaving = null;
    if (open === el) then();
  }, GOES_MS - 10);
}

export function Sheet({
  title,
  subtitle,
  onBack,
  backTo,
  onClose,
  actions,
  footer,
  tall: startsTall = false,
  children,
}: {
  title: string;
  subtitle?: string;
  /** Opened from your profile (or another panel): a button goes back there. */
  onBack?: () => void;
  /** What that button says (not given: back to your profile). */
  backTo?: string;
  onClose: () => void;
  /** More buttons in the header, before Close. */
  actions?: React.ReactNode;
  /** Stays in sight below what scrolls. */
  footer?: React.ReactNode;
  /** On a phone, it starts as high as the screen: for what has nothing to do with the map. */
  tall?: boolean;
  children: React.ReactNode;
}) {
  const sheet = useRef<HTMLElement>(null);
  const [tall, setTall] = useState(startsTall);
  const now = useRef({ tall, onClose });
  now.current = { tall, onClose };
  const close = useCallback((from?: number) => leaveSheet(() => now.current.onClose(), from), []);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [close]);

  // It comes up from the bottom, or takes the place of the panel before it.
  useLayoutEffect(() => {
    const el = sheet.current!;
    open = el;
    if (phone() && !still()) {
      const before = performance.now() - last.at < SWAP_MS ? last.height : 0;
      if (before) {
        const height = el.offsetHeight;
        if (Math.abs(height - before) > 1) el.animate([{ height: `${before}px`, maxHeight: 'none' }, { height: `${height}px`, maxHeight: 'none' }], { duration: COMES_MS, easing: EASE });
        for (const part of el.querySelectorAll('.sheet-title, .sheet-body')) part.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' });
      } else {
        el.animate([{ transform: 'translateY(calc(100% + 40px))' }, { transform: 'none' }], { duration: COMES_MS, easing: EASE });
        el.previousElementSibling?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: COMES_MS });
      }
    }
    return () => {
      last = { height: leaving === el ? 0 : el.offsetHeight, at: performance.now() };
      if (open === el) open = null;
    };
  }, []);

  /** Goes to one of its two heights from wherever it is now. */
  const settle = useCallback((to: boolean, shift = 0) => {
    const el = sheet.current!;
    const from = el.offsetHeight;
    el.style.height = el.style.maxHeight = el.style.transform = '';
    if (to !== now.current.tall) flushSync(() => setTall(to));
    if (still()) return;
    el.animate(
      [
        { height: `${from}px`, maxHeight: 'none', transform: `translateY(${shift}px)` },
        { height: `${el.offsetHeight}px`, maxHeight: 'none', transform: 'none' },
      ],
      { duration: 360, easing: EASE },
    );
  }, []);

  // Dragging it.
  useEffect(() => {
    const el = sheet.current!;
    const body = el.querySelector('.sheet-body')!;
    let grip: { x: number; y: number; height: number; half: number; full: number; inBody: boolean } | null = null;
    let dragging = false;
    let shift = 0;
    let trace: { y: number; t: number }[] = [];
    const start = (e: TouchEvent) => {
      grip = null;
      dragging = false;
      const on = e.target as Element;
      if (!phone() || leaving || e.touches.length !== 1 || on.closest('input, select, textarea')) return;
      grip = { x: e.touches[0].clientX, y: e.touches[0].clientY, height: 0, half: 0, full: 0, inBody: !!on.closest('.sheet-body') };
    };
    const move = (e: TouchEvent) => {
      if (!grip) return;
      const { clientX, clientY } = e.touches[0];
      const dy = clientY - grip.y;
      if (!dragging) {
        // (In what scrolls, only pulling down from its start moves the sheet.)
        const sideways = Math.abs(clientX - grip.x) > Math.abs(dy);
        if (!e.cancelable || sideways || (grip.inBody && (body.scrollTop > 0 || dy <= 0))) return void (grip = null);
        dragging = true;
        trace = [];
        grip.y = clientY;
        grip.height = el.offsetHeight;
        // Its two heights, measured as they are.
        el.classList.add('tall');
        grip.full = el.offsetHeight;
        el.classList.remove('tall');
        grip.half = el.offsetHeight;
        el.classList.toggle('tall', now.current.tall);
      }
      e.preventDefault();
      trace.push({ y: clientY, t: e.timeStamp });
      trace = trace.filter((p) => e.timeStamp - p.t < 100);
      let want = grip.height - (clientY - grip.y);
      if (want > grip.full) want = grip.full + (want - grip.full) * 0.15;
      shift = Math.max(0, grip.half - want);
      el.style.maxHeight = 'none';
      el.style.height = `${Math.max(grip.half, Math.min(grip.full, want))}px`;
      el.style.transform = `translateY(${shift || Math.min(0, grip.full - want)}px)`;
    };
    const end = (e: TouchEvent) => {
      if (!grip || !dragging) return void (grip = null);
      const [a, b] = [trace[0], trace.at(-1)!];
      // (Held still before letting go: not a flick.)
      const speed = b.t > a.t && e.timeStamp - b.t < 80 ? (b.y - a.y) / (b.t - a.t) : 0;
      const { half, full } = grip;
      const goal = el.offsetHeight - shift - speed * FLICK_MS;
      grip = null;
      dragging = false;
      if (goal < half * 0.6) close(shift);
      else settle(goal > (half + full) / 2, shift);
      shift = 0;
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
    };
  }, [close, settle]);

  return (
    <>
      <div className={`sheet-scrim${tall ? ' on' : ''}`} onClick={() => close()} aria-hidden />
      <aside ref={sheet} className={`sheet${tall ? ' tall' : ''}`} role="dialog" aria-label={title}>
        <header className="sheet-head">
          <button className="sheet-grab" onClick={() => settle(!tall)} aria-label={tall ? t('Make this panel smaller') : t('Make this panel bigger')} />
          {onBack && (
            <button className="round-btn sheet-back" onClick={onBack} aria-label={backTo ?? t('Back to your profile')}>
              <IconBack />
            </button>
          )}
          <div className="sheet-title">
            <h2>{title}</h2>
            {subtitle && <p className="sheet-sub">{subtitle}</p>}
          </div>
          <div className="sheet-actions">
            {actions}
            <button className="round-btn sheet-close" onClick={() => close()} aria-label={t('Close')}>
              <IconClose />
            </button>
          </div>
        </header>
        <div className="sheet-body">{children}</div>
        {footer}
      </aside>
    </>
  );
}
