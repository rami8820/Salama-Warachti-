import React, { useState } from 'react';
import { CheckCircle2, KeyRound, LogOut, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getFriendlyErrorMessage } from '../lib/firebase';
import { FIELD_LIMITS, getPasswordStrength } from '../lib/validation';
import { completeSupervisorFirstPasswordChange } from '../services/supervisorService';
import { BrandMark } from './BrandMark';

export function SupervisorPasswordSetupScreen() {
  const { member, organization, t, locale, notify, refreshSession, handleSignOut } = useApp();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const strength = getPasswordStrength(newPassword);
  const strengthLabel =
    strength.level === 'strong'
      ? t.supPasswordStrengthStrong
      : strength.level === 'fair'
        ? t.supPasswordStrengthFair
        : t.supPasswordStrengthWeak;

  const strengthColor =
    strength.level === 'strong'
      ? 'bg-emerald-600 dark:bg-emerald-400'
      : strength.level === 'fair'
        ? 'bg-amber-500 dark:bg-amber-400'
        : 'bg-rose-500 dark:bg-rose-400';

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    if (!member) return;

    if (newPassword.length < FIELD_LIMITS.supervisorPasswordMin) {
      setErrorMsg(t.supPasswordMinHint);
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg(t.supPasswordMismatch);
      return;
    }

    setBusy(true);
    try {
      await completeSupervisorFirstPasswordChange({ member, newPassword });
      notify('success', t.supPasswordSavedToast);
      await refreshSession();
    } catch (err) {
      setErrorMsg(getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#f4f6f5] px-4 py-8 dark:bg-[#0f1517]">
      <div className="w-full max-w-md rounded-xl border border-[#d6dedf] bg-white p-6 shadow-sm dark:border-[#2a383c] dark:bg-[#172023]">
        <div className="mb-6 flex flex-col items-center text-center">
          <BrandMark size={44} />
          <div className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-[#eef5f6] px-2.5 py-1 text-xs font-semibold text-[#0f4c5c] dark:bg-[#183037] dark:text-[#6ab7c7]">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{organization?.name || t.appName}</span>
          </div>
          <h1 className="mt-3 text-xl font-bold text-[#142024] dark:text-[#eaf0f1]">{t.supSetupTitle}</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[#546469] dark:text-[#95a6ab]">
            {t.supSetupSubtitle}
          </p>
          {member?.username && (
            <p className="mt-2 font-mono text-xs font-semibold text-[#0f4c5c] dark:text-[#6ab7c7]" dir="ltr">
              @{member.username}
            </p>
          )}
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-[#142024] dark:text-[#eaf0f1]">
              {t.supNewPasswordLabel}
            </label>
            <input
              type="password"
              dir="ltr"
              required
              minLength={FIELD_LIMITS.supervisorPasswordMin}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              className="min-h-[48px] w-full rounded-lg border border-[#cbd5d7] bg-white px-3.5 text-base text-[#142024] outline-none focus:border-[#0f4c5c] focus:ring-2 focus:ring-[#0f4c5c]/20 dark:border-[#324348] dark:bg-[#0f1517] dark:text-[#eaf0f1]"
            />
            {newPassword.length > 0 && (
              <div className="mt-2 space-y-1">
                <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[#e3e9ea] dark:bg-[#233135]">
                  <div
                    className={`h-full transition-all duration-200 ${strengthColor}`}
                    style={{ width: `${Math.max(20, (strength.score / 4) * 100)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs text-[#546469] dark:text-[#95a6ab]">
                  <span>{strengthLabel}</span>
                  <span dir="ltr">
                    {newPassword.length}/{FIELD_LIMITS.supervisorPasswordMin}+
                  </span>
                </div>
              </div>
            )}
            <p className="mt-1 text-xs text-[#546469] dark:text-[#95a6ab]">{t.supPasswordMinHint}</p>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-[#142024] dark:text-[#eaf0f1]">
              {t.supConfirmPasswordLabel}
            </label>
            <input
              type="password"
              dir="ltr"
              required
              minLength={FIELD_LIMITS.supervisorPasswordMin}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              className="min-h-[48px] w-full rounded-lg border border-[#cbd5d7] bg-white px-3.5 text-base text-[#142024] outline-none focus:border-[#0f4c5c] focus:ring-2 focus:ring-[#0f4c5c]/20 dark:border-[#324348] dark:bg-[#0f1517] dark:text-[#eaf0f1]"
            />
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-[#0f4c5c] px-4 text-sm font-semibold text-white transition hover:bg-[#0b3b47] disabled:opacity-60 dark:bg-[#3f93a6] dark:text-[#0b1416] dark:hover:bg-[#53a6b8]"
          >
            {busy ? <KeyRound className="h-4 w-4 animate-pulse" /> : <CheckCircle2 className="h-4 w-4" />}
            <span>{busy ? t.saving : t.supSavePasswordBtn}</span>
          </button>
        </form>

        <button
          type="button"
          onClick={() => void handleSignOut()}
          className="mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg border border-[#d6dedf] text-sm font-medium text-[#546469] hover:bg-[#f4f6f5] dark:border-[#2a383c] dark:text-[#95a6ab] dark:hover:bg-[#1e2a2e]"
        >
          <LogOut className="h-4 w-4" />
          <span>{t.signOut}</span>
        </button>
      </div>
    </div>
  );
}
