import React, { useState } from 'react';
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from 'firebase/auth';
import {
  Building2,
  ChevronLeft,
  ChevronRight,
  FileCheck2,
  Globe,
  HardHat,
  History,
  KeyRound,
  LogOut,
  MapPin,
  Moon,
  Phone,
  Shield,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ALGERIAN_WILAYAS } from '../i18n/translations';
import { auth, getFriendlyErrorMessage } from '../lib/firebase';
import { FIELD_LIMITS, getPasswordStrength } from '../lib/validation';
import { updateOrganization } from '../services/orgService';
import type { Site } from '../types';
import { PWAInstallButton } from './PWAControls';

export function MoreView({
  sites = [],
  onOpenSites,
  onOpenMembers,
  onOpenAudit,
  onOpenPtw,
}: {
  sites?: Site[];
  onOpenSites: () => void;
  onOpenMembers: () => void;
  onOpenAudit: () => void;
  onOpenPtw?: () => void;
}) {
  const { organization, member, locale, setLocale, theme, setTheme, t, notify, refreshSession, handleSignOut } =
    useApp();
  const isManager = member?.role === 'manager';
  const isSupervisor = member?.role === 'supervisor';
  const isManagedSup = member?.accountType === 'supervisor_managed';
  const ForwardIcon = locale === 'ar' ? ChevronLeft : ChevronRight;

  const [editOrgOpen, setEditOrgOpen] = useState(false);
  const [orgName, setOrgName] = useState(organization?.name ?? '');
  const [employerNumber, setEmployerNumber] = useState(organization?.employerNumber ?? '');
  const [wilaya, setWilaya] = useState(organization?.wilaya ?? '16 - الجزائر');
  const [busy, setBusy] = useState(false);

  // Change password state (managed supervisors)
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdError, setPwdError] = useState('');

  const openEditOrg = () => {
    setOrgName(organization?.name ?? '');
    setEmployerNumber(organization?.employerNumber ?? '');
    setWilaya(organization?.wilaya ?? '16 - الجزائر');
    setEditOrgOpen(true);
  };

  const handleSaveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organization) return;
    if (orgName.trim().length < FIELD_LIMITS.orgNameMin || employerNumber.trim().length < FIELD_LIMITS.employerNumberMin) {
      notify('error', t.errRequiredField);
      return;
    }
    setBusy(true);
    try {
      await updateOrganization({
        orgId: organization.id,
        name: orgName,
        employerNumber,
        wilaya,
      });
      setEditOrgOpen(false);
      notify('success', t.orgUpdatedSuccess);
      await refreshSession();
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const roleLabel =
    member?.role === 'manager'
      ? t.roleManager
      : member?.role === 'supervisor'
      ? t.roleSupervisor
      : t.roleViewer;

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError('');
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.email) {
      setPwdError(t.errSessionExpired);
      return;
    }
    if (newPwd.length < FIELD_LIMITS.supervisorPasswordMin) {
      setPwdError(t.supPasswordMinHint);
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdError(t.supPasswordMismatch);
      return;
    }
    setPwdBusy(true);
    try {
      const cred = EmailAuthProvider.credential(currentUser.email, currentPwd);
      await reauthenticateWithCredential(currentUser, cred);
      await updatePassword(currentUser, newPwd);
      setCurrentPwd('');
      setNewPwd('');
      setConfirmPwd('');
      notify('success', t.supPasswordSavedToast);
    } catch (err) {
      setPwdError(getFriendlyErrorMessage(err, locale));
    } finally {
      setPwdBusy(false);
    }
  };

  const pwdStrength = getPasswordStrength(newPwd);
  const pwdStrengthLabel =
    pwdStrength.level === 'strong'
      ? t.supPasswordStrengthStrong
      : pwdStrength.level === 'fair'
      ? t.supPasswordStrengthFair
      : t.supPasswordStrengthWeak;
  const pwdStrengthColor =
    pwdStrength.level === 'strong'
      ? 'bg-emerald-600 dark:bg-emerald-400'
      : pwdStrength.level === 'fair'
      ? 'bg-amber-500 dark:bg-amber-400'
      : 'bg-rose-500 dark:bg-rose-400';

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{t.moreTitle}</h1>

      {onOpenPtw && (
        <section className="overflow-hidden rounded-2xl border border-[#d6dedc] bg-white dark:border-[#273438] dark:bg-[#172023]">
          <button
            type="button"
            onClick={onOpenPtw}
            className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 text-start hover:bg-[#f9fbfa] dark:hover:bg-[#1c282c]"
          >
            <span className="flex items-center gap-3 text-sm font-bold text-[#0f4c5c] dark:text-[#8fd3e2]">
              <FileCheck2 className="h-5 w-5" aria-hidden="true" />
              {t.moreOpenPtw}
            </span>
            <ForwardIcon className="h-5 w-5 text-[#546469]" aria-hidden="true" />
          </button>
        </section>
      )}

      {isSupervisor ? (
        <>
          {/* Supervisor Profile Card */}
          <section className="space-y-3 rounded-2xl border border-[#d6dedc] bg-white p-5 dark:border-[#273438] dark:bg-[#172023]">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#e2eef1] text-[#0f4c5c] dark:bg-[#1e353b] dark:text-[#66bccf]">
                <HardHat className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-bold text-[#1e2a2e] dark:text-[#edf2f0]">
                  {member?.displayName}
                </h2>
                <p className="mt-0.5 text-xs text-[#546469] dark:text-[#95a6ab]">
                  <span>{organization?.name}</span>
                  <span className="mx-2 opacity-50" aria-hidden="true">·</span>
                  <span>{roleLabel}</span>
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#546469] dark:text-[#95a6ab]">
                  {member?.username && (
                    <span dir="ltr" className="font-mono font-semibold text-[#0f4c5c] dark:text-[#66bccf]">
                      @{member.username}
                    </span>
                  )}
                  {member?.phone && (
                    <span className="inline-flex items-center gap-1" dir="ltr">
                      <Phone className="h-3 w-3" aria-hidden="true" />
                      {member.phone}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="border-t border-[#e3eae8] pt-3 dark:border-[#243237]">
              <p className="mb-2 text-xs font-semibold text-[#546469] dark:text-[#95a6ab]">
                {t.supAssignedSitesTitle}
              </p>
              {sites.filter((s) => s.status === 'active').length === 0 ? (
                <p className="text-xs text-[#546469] dark:text-[#95a6ab]">{t.supAssignedSitesEmpty}</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {sites
                    .filter((s) => s.status === 'active')
                    .map((s) => (
                      <span
                        key={s.id}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#f4f6f5] px-2.5 py-1 text-xs font-medium text-[#1e2a2e] dark:bg-[#0f1517] dark:text-[#edf2f0]"
                      >
                        <MapPin className="h-3.5 w-3.5 text-[#0f4c5c] dark:text-[#66bccf]" aria-hidden="true" />
                        {s.name}
                      </span>
                    ))}
                </div>
              )}
            </div>
          </section>

          {/* Supervisor Change Password */}
          {isManagedSup && (
            <section className="rounded-2xl border border-[#d6dedc] bg-white p-5 dark:border-[#273438] dark:bg-[#172023]">
              <div className="mb-3 flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#0f4c5c] dark:text-[#66bccf]" aria-hidden="true" />
                <h2 className="text-sm font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{t.supChangePwdTitle}</h2>
              </div>
              <form onSubmit={(e) => { void handleChangePassword(e); }} className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium">{t.supCurrentPasswordLabel}</label>
                  <input
                    type="password"
                    dir="ltr"
                    required
                    value={currentPwd}
                    onChange={(e) => setCurrentPwd(e.target.value)}
                    autoComplete="current-password"
                    className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">{t.supNewPasswordLabel}</label>
                  <input
                    type="password"
                    dir="ltr"
                    required
                    minLength={FIELD_LIMITS.supervisorPasswordMin}
                    value={newPwd}
                    onChange={(e) => setNewPwd(e.target.value)}
                    autoComplete="new-password"
                    className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                  />
                  {newPwd.length > 0 && (
                    <div className="mt-1.5 space-y-1">
                      <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[#e3e9ea] dark:bg-[#233135]">
                        <div
                          className={`h-full transition-all ${pwdStrengthColor}`}
                          style={{ width: `${Math.max(20, (pwdStrength.score / 4) * 100)}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-[#546469] dark:text-[#95a6ab]">{pwdStrengthLabel}</p>
                    </div>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">{t.supConfirmPasswordLabel}</label>
                  <input
                    type="password"
                    dir="ltr"
                    required
                    minLength={FIELD_LIMITS.supervisorPasswordMin}
                    value={confirmPwd}
                    onChange={(e) => setConfirmPwd(e.target.value)}
                    autoComplete="new-password"
                    className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                  />
                </div>
                {pwdError && (
                  <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 dark:bg-rose-950/50 dark:text-rose-200">
                    {pwdError}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={pwdBusy}
                  className="min-h-[48px] w-full rounded-xl bg-[#0f4c5c] px-4 text-sm font-semibold text-white hover:bg-[#0b3a47] disabled:opacity-60 dark:bg-[#3f93a6] dark:text-[#0f1517]"
                >
                  {pwdBusy ? t.saving : t.supSavePasswordBtn}
                </button>
              </form>
            </section>
          )}
        </>
      ) : (
        <>
          {/* Organization Info */}
          <section className="rounded-2xl border border-[#d6dedc] bg-white p-5 dark:border-[#273438] dark:bg-[#172023]">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#e2eef1] text-[#0f4c5c] dark:bg-[#1e353b] dark:text-[#66bccf]">
                  <Building2 className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{organization?.name}</h2>
                  <p className="mt-1 text-xs text-[#546469] dark:text-[#95a6ab]">
                    <span dir="ltr" className="font-mono">{organization?.employerNumber}</span>
                    <span className="mx-2 opacity-50" aria-hidden="true">·</span>
                    <span>{organization?.wilaya}</span>
                  </p>
                </div>
              </div>
              {isManager && (
                <button
                  type="button"
                  onClick={openEditOrg}
                  className="min-h-[44px] shrink-0 rounded-xl border border-[#d6dedc] px-3.5 text-sm font-medium hover:bg-[#f4f6f5] dark:border-[#324247] dark:hover:bg-[#1f2d32]"
                >
                  {t.edit}
                </button>
              )}
            </div>
          </section>

          {/* Management Links */}
          <section className="divide-y divide-[#e3eae8] overflow-hidden rounded-2xl border border-[#d6dedc] bg-white dark:divide-[#243237] dark:border-[#273438] dark:bg-[#172023]">
            <button
              type="button"
              onClick={onOpenSites}
              className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 text-start hover:bg-[#f9fbfa] dark:hover:bg-[#1c282c]"
            >
              <span className="flex items-center gap-3 text-sm font-semibold">
                <MapPin className="h-5 w-5 text-[#0f4c5c] dark:text-[#66bccf]" aria-hidden="true" />
                {t.sitesTitle}
              </span>
              <ForwardIcon className="h-5 w-5 text-[#546469]" aria-hidden="true" />
            </button>

            {isManager && (
              <>
                <button
                  type="button"
                  onClick={onOpenMembers}
                  className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 text-start hover:bg-[#f9fbfa] dark:hover:bg-[#1c282c]"
                >
                  <span className="flex items-center gap-3 text-sm font-semibold">
                    <Users className="h-5 w-5 text-[#0f4c5c] dark:text-[#66bccf]" aria-hidden="true" />
                    {t.membersTitle}
                  </span>
                  <ForwardIcon className="h-5 w-5 text-[#546469]" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={onOpenAudit}
                  className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 text-start hover:bg-[#f9fbfa] dark:hover:bg-[#1c282c]"
                >
                  <span className="flex items-center gap-3 text-sm font-semibold">
                    <History className="h-5 w-5 text-[#0f4c5c] dark:text-[#66bccf]" aria-hidden="true" />
                    {t.auditLogTitle}
                  </span>
                  <ForwardIcon className="h-5 w-5 text-[#546469]" aria-hidden="true" />
                </button>
              </>
            )}
          </section>
        </>
      )}

      {/* Preferences */}
      <section className="space-y-3 rounded-2xl border border-[#d6dedc] bg-white p-5 dark:border-[#273438] dark:bg-[#172023]">
        <h2 className="text-sm font-bold text-[#546469] dark:text-[#95a6ab]">{t.preferencesTitle}</h2>

        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-2.5 text-sm font-medium">
            <Globe className="h-4 w-4 text-[#0f4c5c] dark:text-[#66bccf]" aria-hidden="true" />
            {t.language}
          </span>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#e6ecea] p-1 dark:bg-[#0f1517]">
            <button
              type="button"
              onClick={() => setLocale('ar')}
              className={`min-h-[40px] rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                locale === 'ar'
                  ? 'bg-white text-[#0f4c5c] shadow-sm dark:bg-[#243237] dark:text-[#edf2f0]'
                  : 'text-[#546469] dark:text-[#95a6ab]'
              }`}
            >
              {t.arabic}
            </button>
            <button
              type="button"
              onClick={() => setLocale('fr')}
              className={`min-h-[40px] rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                locale === 'fr'
                  ? 'bg-white text-[#0f4c5c] shadow-sm dark:bg-[#243237] dark:text-[#edf2f0]'
                  : 'text-[#546469] dark:text-[#95a6ab]'
              }`}
            >
              {t.french}
            </button>
          </div>
        </div>

        <div className="h-px bg-[#e3eae8] dark:bg-[#243237]" />

        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-2.5 text-sm font-medium">
            {theme === 'light' ? (
              <Sun className="h-4 w-4 text-amber-600" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4 text-[#66bccf]" aria-hidden="true" />
            )}
            {t.theme}
          </span>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#e6ecea] p-1 dark:bg-[#0f1517]">
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`min-h-[40px] rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                theme === 'light'
                  ? 'bg-white text-[#0f4c5c] shadow-sm dark:bg-[#243237] dark:text-[#edf2f0]'
                  : 'text-[#546469] dark:text-[#95a6ab]'
              }`}
            >
              {t.lightMode}
            </button>
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`min-h-[40px] rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                theme === 'dark'
                  ? 'bg-white text-[#0f4c5c] shadow-sm dark:bg-[#243237] dark:text-[#edf2f0]'
                  : 'text-[#546469] dark:text-[#95a6ab]'
              }`}
            >
              {t.darkMode}
            </button>
          </div>
        </div>

        <PWAInstallButton locale={locale} />
      </section>

      {/* Security Notice */}
      <section className="flex items-start gap-3 rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023]">
        <Shield className="mt-0.5 h-5 w-5 shrink-0 text-[#0f4c5c] dark:text-[#66bccf]" aria-hidden="true" />
        <div>
          <p className="text-sm font-semibold">{t.securityNoteTitle}</p>
          <p className="mt-1 text-xs leading-relaxed text-[#546469] dark:text-[#b4c2c6]">
            {t.securityNoteDesc}
          </p>
        </div>
      </section>

      {/* Account & Sign Out */}
      <section className="rounded-2xl border border-[#d6dedc] bg-white p-5 dark:border-[#273438] dark:bg-[#172023]">
        <p className="text-sm font-semibold text-[#1e2a2e] dark:text-[#edf2f0]">{member?.displayName}</p>
        <p className="mt-0.5 text-xs text-[#546469] dark:text-[#95a6ab]">
          <span dir="ltr" className="font-mono">
            {isManagedSup && member?.username ? `@${member.username}` : member?.email}
          </span>
          <span className="mx-2 opacity-50" aria-hidden="true">·</span>
          <span>{roleLabel}</span>
        </p>

        <button
          type="button"
          onClick={() => {
            void handleSignOut();
          }}
          className="mt-4 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-red-200 px-4 py-3 text-sm font-semibold text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>{t.signOut}</span>
        </button>
      </section>

      <p className="text-center text-xs text-[#546469] dark:text-[#95a6ab]">{t.unofficialNote}</p>

      {/* Edit Organization Modal */}
      {editOrgOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-org-title"
        >
          <div className="w-full max-w-md rounded-t-3xl border border-[#d6dedc] bg-white p-6 shadow-xl dark:border-[#273438] dark:bg-[#172023] sm:rounded-2xl">
            <div className="flex items-center justify-between">
              <h2 id="edit-org-title" className="text-lg font-bold">{t.editOrgButton}</h2>
              <button
                type="button"
                onClick={() => setEditOrgOpen(false)}
                aria-label={t.close}
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#546469] hover:bg-[#ecf0ee]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                void handleSaveOrg(e);
              }}
              className="mt-4 space-y-4"
            >
              <div>
                <label htmlFor="edit-org-name" className="mb-1.5 block text-sm font-medium">
                  {t.orgNameLabel}
                </label>
                <input
                  id="edit-org-name"
                  type="text"
                  required
                  minLength={FIELD_LIMITS.orgNameMin}
                  maxLength={FIELD_LIMITS.orgNameMax}
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                />
              </div>

              <div>
                <label htmlFor="edit-org-emp" className="mb-1.5 block text-sm font-medium">
                  {t.employerNumberLabel}
                </label>
                <input
                  id="edit-org-emp"
                  type="text"
                  dir="ltr"
                  required
                  minLength={FIELD_LIMITS.employerNumberMin}
                  maxLength={FIELD_LIMITS.employerNumberMax}
                  value={employerNumber}
                  onChange={(e) => setEmployerNumber(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-start font-mono text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                />
              </div>

              <div>
                <label htmlFor="edit-org-wilaya" className="mb-1.5 block text-sm font-medium">
                  {t.wilayaLabel}
                </label>
                <select
                  id="edit-org-wilaya"
                  value={wilaya}
                  onChange={(e) => setWilaya(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                >
                  {ALGERIAN_WILAYAS.map((w) => {
                    const val = `${w.code} - ${w.ar}`;
                    return (
                      <option key={w.code} value={val}>
                        {w.code} · {locale === 'ar' ? w.ar : w.fr}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditOrgOpen(false)}
                  className="min-h-[48px] flex-1 rounded-xl border border-[#d6dedc] px-4 text-sm font-semibold dark:border-[#324247]"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[48px] flex-1 rounded-xl bg-[#0f4c5c] px-4 text-sm font-semibold text-white hover:bg-[#0b3a47] disabled:opacity-60 dark:bg-[#3f93a6] dark:text-[#0f1517]"
                >
                  {busy ? t.saving : t.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
