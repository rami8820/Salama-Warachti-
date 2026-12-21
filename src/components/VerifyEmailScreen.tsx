import { useEffect, useState } from 'react';
import { sendEmailVerification } from 'firebase/auth';
import { AlertTriangle, CheckCircle2, LogOut, MailCheck, RefreshCw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { auth, getFriendlyErrorMessage } from '../lib/firebase';

const RESEND_COOLDOWN_SECONDS = 60;

function readInitialCooldown(uid?: string): number {
  if (!uid || typeof window === 'undefined') return 0;
  try {
    const raw = window.sessionStorage.getItem(`sw_verify_sent_${uid}`);
    if (!raw) return 0;
    const elapsedSec = Math.floor((Date.now() - Number(raw)) / 1000);
    return elapsedSec >= 0 && elapsedSec < RESEND_COOLDOWN_SECONDS
      ? RESEND_COOLDOWN_SECONDS - elapsedSec
      : 0;
  } catch {
    return 0;
  }
}

export function VerifyEmailScreen() {
  const { user, locale, t, notify, refreshSession, handleSignOut } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState<number>(() => readInitialCooldown(user?.uid));

  useEffect(() => {
    setCooldown(readInitialCooldown(user?.uid));
  }, [user?.uid]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const handleResend = async () => {
    if (!auth.currentUser || cooldown > 0) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await sendEmailVerification(auth.currentUser);
      try {
        window.sessionStorage.setItem(`sw_verify_sent_${auth.currentUser.uid}`, String(Date.now()));
      } catch {
        // Ignore storage restrictions.
      }
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setNotice(t.verifyEmailSentToast);
      notify('success', t.verifyEmailSentToast);
    } catch (err) {
      setError(getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const handleCheck = async () => {
    if (!auth.currentUser) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      if (auth.currentUser.emailVerified) {
        await refreshSession(auth.currentUser);
      } else {
        setError(t.emailStillUnverified);
      }
    } catch (err) {
      setError(getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const descriptionText = t.verifyEmailDesc.replace('{email}', user?.email || '');

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f4f6f5] p-4 dark:bg-[#0f1517]">
      <div className="w-full max-w-md rounded-2xl border border-[#d6dedc] bg-white p-6 shadow-sm dark:border-[#273438] dark:bg-[#172023] sm:p-8">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
          <MailCheck className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-xl font-bold text-[#1e2a2e] dark:text-[#edf2f0]">
          {t.verifyEmailTitle}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#546469] dark:text-[#b4c2c6]">
          {descriptionText}
        </p>
        {user?.email && (
          <p
            dir="ltr"
            className="mt-3 rounded-lg bg-[#ecf0ee] px-3 py-2 text-start font-mono text-xs text-[#1e2a2e] dark:bg-[#0f1517] dark:text-[#edf2f0]"
          >
            {user.email}
          </p>
        )}

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{notice}</span>
          </div>
        )}

        <div className="mt-6 space-y-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              void handleCheck();
            }}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0f4c5c] px-4 py-3 text-sm font-semibold text-white hover:bg-[#0b3a47] disabled:opacity-60 dark:bg-[#3f93a6] dark:text-[#0f1517]"
          >
            <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{t.checkVerification}</span>
          </button>

          <button
            type="button"
            disabled={busy || cooldown > 0}
            onClick={() => {
              void handleResend();
            }}
            className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-white px-4 py-3 text-sm font-semibold text-[#1e2a2e] hover:bg-[#ecf0ee] disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#324247] dark:bg-[#1e2a2e] dark:text-[#edf2f0]"
          >
            {cooldown > 0
              ? t.resendVerificationCooldown.replace('{seconds}', String(cooldown))
              : t.resendVerification}
          </button>

          <button
            type="button"
            onClick={() => {
              void handleSignOut();
            }}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-medium text-[#546469] hover:bg-[#ecf0ee] dark:text-[#95a6ab] dark:hover:bg-[#1e2a2e]"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>{t.signOut}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
