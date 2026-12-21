import { useState } from 'react';
import { Download, Share, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { TRANSLATIONS } from '../i18n/translations';
import type { Locale } from '../types';

export function PWAInstallButton({ locale, compact = false }: { locale: Locale; compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const t = TRANSLATIONS[locale];

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {
          void install();
        }}
        className={
          compact
            ? 'inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#d6dedc] bg-white px-3 py-2 text-sm font-medium text-[#0f4c5c] transition-colors hover:bg-[#ecf0ee] dark:border-[#273438] dark:bg-[#172023] dark:text-[#66bccf] dark:hover:bg-[#1e2a2e]'
            : 'inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0f4c5c] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0b3a47] dark:bg-[#3f93a6] dark:text-[#0f1517] dark:hover:bg-[#5eb3c6]'
        }
      >
        <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="whitespace-nowrap">{t.installApp}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            compact
              ? 'inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#d6dedc] bg-white px-3 py-2 text-sm font-medium text-[#0f4c5c] transition-colors hover:bg-[#ecf0ee] dark:border-[#273438] dark:bg-[#172023] dark:text-[#66bccf] dark:hover:bg-[#1e2a2e]'
              : 'inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[#d6dedc] bg-white px-4 py-3 text-sm font-semibold text-[#1e2a2e] transition-colors hover:bg-[#ecf0ee] dark:border-[#273438] dark:bg-[#172023] dark:text-[#edf2f0] dark:hover:bg-[#1e2a2e]'
          }
        >
          <Share className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">{t.installOnIOS}</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="w-full max-w-sm rounded-2xl border border-[#d6dedc] bg-white p-6 shadow-xl dark:border-[#273438] dark:bg-[#172023]">
              <div className="flex items-start justify-between gap-4">
                <h3 id="ios-install-title" className="text-base font-bold text-[#1e2a2e] dark:text-[#edf2f0]">
                  {t.iosInstallTitle}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label={t.close}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#546469] hover:bg-[#ecf0ee] dark:text-[#95a6ab] dark:hover:bg-[#223035]"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <ol className="mt-4 space-y-3 text-sm leading-relaxed text-[#546469] dark:text-[#b4c2c6]">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-semibold text-[#0f4c5c] dark:text-[#66bccf]">1.</span>
                  <span>{t.iosInstallStep1}</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-semibold text-[#0f4c5c] dark:text-[#66bccf]">2.</span>
                  <span>{t.iosInstallStep2}</span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-6 min-h-[48px] w-full rounded-xl bg-[#0f4c5c] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0b3a47] dark:bg-[#3f93a6] dark:text-[#0f1517]"
              >
                {t.close}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator({ locale }: { locale: Locale }) {
  const isOnline = useOnlineStatus();
  const t = TRANSLATIONS[locale];

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print flex items-center justify-center gap-2 border-b border-amber-300 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
    >
      <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{t.offlineBanner}</span>
    </div>
  );
}
