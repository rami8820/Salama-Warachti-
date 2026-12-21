import React from 'react';
import { AlertOctagon, RotateCw } from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import type { Locale } from '../types';

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Unhandled UI Error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      const savedLocale: Locale =
        typeof window !== 'undefined' && window.localStorage.getItem('sw_locale') === 'fr' ? 'fr' : 'ar';
      const t = TRANSLATIONS[savedLocale];

      return (
        <div
          dir={savedLocale === 'ar' ? 'rtl' : 'ltr'}
          className="flex min-h-screen items-center justify-center bg-[#f4f6f5] p-6 text-[#1e2a2e] dark:bg-[#0f1517] dark:text-[#edf2f0]"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#d6dedc] bg-white p-6 text-center dark:border-[#273438] dark:bg-[#172023]">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300">
              <AlertOctagon className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-lg font-bold">{t.errorBoundaryTitle}</h1>
            <p className="mt-2 text-sm text-[#546469] dark:text-[#95a6ab]">{t.errorBoundaryDesc}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0f4c5c] px-4 py-3 text-sm font-semibold text-white hover:bg-[#0b3a47]"
            >
              <RotateCw className="h-4 w-4" aria-hidden="true" />
              <span>{t.reloadApp}</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
