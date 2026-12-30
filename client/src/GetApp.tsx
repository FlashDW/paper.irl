import { useEffect } from 'react';
import { everyStore } from '../../shared/links';
import { IconClose, Logo } from './icons';
import { t } from './lang';

/** On the website: where to get the app, as playing takes it. */

/** Whether this is the phone to get it on. */
const onIPhone = /iPhone|iPod/.test(navigator.userAgent);

/** To the app's App Store page: right away on an iPhone, and otherwise after saying it's for one (`onAsk`). */
export function GetAppButton({ className, storeUrl, onAsk }: { className: string; storeUrl: string | null | undefined; onAsk: () => void }) {
  if (!storeUrl) return null;
  return (
    <a
      className={`${className} get-app-btn`}
      href={everyStore(storeUrl)}
      onClick={(e) => {
        if (onIPhone) return;
        e.preventDefault();
        onAsk();
      }}
    >
      {t('Get the app')}
    </a>
  );
}

/** For everyone not on an iPhone: a code that opens the App Store on one. */
export function GetApp({ storeUrl, onClose }: { storeUrl: string; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal get-app" role="dialog" aria-modal="true" aria-labelledby="get-app-title">
        <button className="icon-btn ghost modal-close" onClick={onClose} aria-label={t('Close')} autoFocus>
          <IconClose />
        </button>
        <Logo size={44} />
        <h2 className="modal-title" id="get-app-title">
          {t('Get Paper.irl on your iPhone')}
        </h2>
        <p className="lead">{t('Point your iPhone’s camera at this code to open it in the App Store. It’s free.')}</p>
        <img src="/get-the-app.svg" alt={t('A code to scan, for the App Store')} width={196} height={196} />
        <a className="link" href={everyStore(storeUrl)} target="_blank" rel="noopener">
          {t('See it on the App Store')}
        </a>
        <p className="small muted">{t('You play by going places, so Paper.irl is an app for iPhone only for now.')}</p>
      </div>
    </div>
  );
}
