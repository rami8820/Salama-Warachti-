import React, { useState } from 'react';
import { AlertTriangle, Building2, CheckCircle2, LogOut, MailOpen } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ALGERIAN_WILAYAS } from '../i18n/translations';
import { getFriendlyErrorMessage } from '../lib/firebase';
import { FIELD_LIMITS } from '../lib/validation';
import {
  acceptInviteAtomically,
  createOrganizationWithFounder,
  getInviteDaysRemaining,
  isInviteExpired,
} from '../services/orgService';
import type { Invite, MemberRole } from '../types';
import { BrandMark } from './BrandMark';

export function OnboardingScreen() {
  const { user, locale, theme, t, pendingInvites, notify, refreshSession, handleSignOut } = useApp();
  const [orgName, setOrgName] = useState('');
  const [employerNumber, setEmployerNumber] = useState('');
  const [wilaya, setWilaya] = useState('16 - الجزائر');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const roleLabel = (role: MemberRole) => {
    if (role === 'manager') return t.roleManager;
    if (role === 'supervisor') return t.roleSupervisor;
    return t.roleViewer;
  };

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.email) return;
    setError(null);

    if (
      orgName.trim().length < FIELD_LIMITS.orgNameMin ||
      employerNumber.trim().length < FIELD_LIMITS.employerNumberMin ||
      wilaya.trim().length < FIELD_LIMITS.wilayaMin
    ) {
      setError(t.errRequiredField);
      return;
    }

    setBusy(true);
    try {
      await createOrganizationWithFounder({
        uid: user.uid,
        email: user.email,
        displayName: user.displayName || user.email.split('@')[0],
        orgName,
        employerNumber,
        wilaya,
        locale,
        theme,
      });
      await refreshSession(user);
    } catch (err) {
      setError(getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptInvite = async (invite: Invite) => {
    if (!user?.email) return;
    if (isInviteExpired(invite)) {
      setError(t.errInviteExpired);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await acceptInviteAtomically({
        invite,
        uid: user.uid,
        email: user.email,
        displayName: user.displayName || user.email.split('@')[0],
        locale,
        theme,
      });
      notify('success', t.auditActionInviteAccepted);
      await refreshSession(user);
    } catch (err) {
      setError(getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f6f5] px-4 py-8 text-[#1e2a2e] dark:bg-[#0f1517] dark:text-[#edf2f0]">
      <div className="mx-auto max-w-xl">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <BrandMark size={38} />
            <span className="text-lg font-bold text-[#0f4c5c] dark:text-[#edf2f0]">{t.appName}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              void handleSignOut();
            }}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#d6dedc] bg-white px-3.5 text-sm font-medium text-[#546469] hover:bg-[#ecf0ee] dark:border-[#273438] dark:bg-[#172023] dark:text-[#95a6ab]"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>{t.signOut}</span>
          </button>
        </div>

        <div className="mt-8">
          <h1 className="text-2xl font-bold">{t.onboardingTitle}</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[#546469] dark:text-[#b4c2c6]">
            {t.onboardingDesc}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Pending Invites */}
        {pendingInvites.length > 0 && (
          <section className="mt-6 space-y-3">
            {pendingInvites.map((invite) => {
              const expired = isInviteExpired(invite);
              const daysLeft = getInviteDaysRemaining(invite);
              return (
                <div
                  key={invite.id}
                  className={`rounded-2xl border p-5 ${
                    expired
                      ? 'border-red-200 bg-red-50/70 dark:border-red-900 dark:bg-red-950/30'
                      : 'border-[#b9d4da] bg-[#eef5f7] dark:border-[#284750] dark:bg-[#14252b]'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        expired
                          ? 'bg-red-600 text-white dark:bg-red-700'
                          : 'bg-[#0f4c5c] text-white dark:bg-[#3f93a6] dark:text-[#0f1517]'
                      }`}
                    >
                      <MailOpen className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2
                        className={`text-base font-bold ${
                          expired ? 'text-red-900 dark:text-red-200' : 'text-[#0f4c5c] dark:text-[#edf2f0]'
                        }`}
                      >
                        {expired ? t.inviteExpiredBadge : t.pendingInviteTitle}
                      </h2>
                      <p className="mt-1 text-sm text-[#1e2a2e] dark:text-[#c7d6da]">
                        {invite.organizationName}
                        <span className="mx-2 opacity-40" aria-hidden="true">·</span>
                        <span>
                          {t.pendingInviteDesc} {roleLabel(invite.role)}
                        </span>
                      </p>
                      <p className="mt-1 text-xs text-[#546469] dark:text-[#95a6ab]">
                        {expired
                          ? t.inviteExpiredOnboardingNote
                          : daysLeft !== null
                          ? daysLeft === 0
                            ? t.inviteExpiresToday
                            : t.inviteExpiresInDays.replace('{days}', String(daysLeft))
                          : t.inviteValidityHint}
                      </p>
                    </div>
                  </div>
                  {!expired && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        void handleAcceptInvite(invite);
                      }}
                      className="mt-4 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0f4c5c] px-4 py-3 text-sm font-semibold text-white hover:bg-[#0b3a47] disabled:opacity-60 dark:bg-[#3f93a6] dark:text-[#0f1517]"
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      <span>{t.acceptInviteButton}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </section>
        )}

        {/* Create Organization Form */}
        <section className="mt-6 rounded-2xl border border-[#d6dedc] bg-white p-6 shadow-sm dark:border-[#273438] dark:bg-[#172023]">
          <div className="flex items-center gap-2.5">
            <Building2 className="h-5 w-5 text-[#0f4c5c] dark:text-[#66bccf]" aria-hidden="true" />
            <h2 className="text-base font-bold">{t.createOrgTitle}</h2>
          </div>

          <form
            onSubmit={(e) => {
              void handleCreateOrg(e);
            }}
            className="mt-5 space-y-4"
          >
            <div>
              <label htmlFor="org-name" className="mb-1.5 block text-sm font-medium">
                {t.orgNameLabel}
              </label>
              <input
                id="org-name"
                type="text"
                required
                minLength={FIELD_LIMITS.orgNameMin}
                maxLength={FIELD_LIMITS.orgNameMax}
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                placeholder={t.orgNamePlaceholder}
                className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
              />
            </div>

            <div>
              <label htmlFor="org-employer" className="mb-1.5 block text-sm font-medium">
                {t.employerNumberLabel}
              </label>
              <input
                id="org-employer"
                type="text"
                dir="ltr"
                required
                minLength={FIELD_LIMITS.employerNumberMin}
                maxLength={FIELD_LIMITS.employerNumberMax}
                value={employerNumber}
                onChange={(e) => setEmployerNumber(e.target.value)}
                placeholder={t.employerNumberPlaceholder}
                className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-start font-mono text-sm dark:border-[#324247] dark:bg-[#0f1517]"
              />
            </div>

            <div>
              <label htmlFor="org-wilaya" className="mb-1.5 block text-sm font-medium">
                {t.wilayaLabel}
              </label>
              <select
                id="org-wilaya"
                value={wilaya}
                onChange={(e) => setWilaya(e.target.value)}
                required
                className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
              >
                {ALGERIAN_WILAYAS.map((w) => {
                  const value = `${w.code} - ${w.ar}`;
                  return (
                    <option key={w.code} value={value}>
                      {w.code} · {locale === 'ar' ? w.ar : w.fr}
                    </option>
                  );
                })}
              </select>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="mt-2 min-h-[48px] w-full rounded-xl bg-[#0f4c5c] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0b3a47] disabled:opacity-60 dark:bg-[#3f93a6] dark:text-[#0f1517] dark:hover:bg-[#5eb3c6]"
            >
              {busy ? t.saving : t.createOrgButton}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
