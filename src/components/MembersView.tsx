import React, { useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Edit3,
  HardHat,
  KeyRound,
  Mail,
  MessageCircle,
  Phone,
  Power,
  RefreshCw,
  Share2,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatDateTime } from '../i18n/translations';
import { getFriendlyErrorMessage, getTechnicalErrorCode } from '../lib/firebase';
import { FIELD_LIMITS, isValidEmail, normalizeEmail } from '../lib/validation';
import {
  createInvite,
  getInviteDaysRemaining,
  isInviteExpired,
  removeMember,
  revokeInvite,
  updateMember,
} from '../services/orgService';
import {
  checkEmailPasswordProviderEnabled,
  createManagedSupervisor,
  rotateSupervisorAliasAndCode,
  setSupervisorStatus,
  updateSupervisorDetails,
} from '../services/supervisorService';
import type { Invite, Member, MemberRole, MemberStatus, Site } from '../types';
import { ConfirmDialog } from './ConfirmDialog';

export function MembersView({
  members,
  invites,
  sites,
  onChanged,
  onBack,
  loading,
}: {
  members: Member[];
  invites: Invite[];
  sites: Site[];
  onChanged: () => Promise<void>;
  onBack?: () => void;
  loading: boolean;
}) {
  const { organization, member: currentMember, locale, t, notify } = useApp();
  const isManager = currentMember?.role === 'manager';
  const BackIcon = locale === 'ar' ? ChevronRight : ChevronLeft;
  const activeSites = sites.filter((s) => s.status === 'active');

  // Invite modal state
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invEmail, setInvEmail] = useState('');
  const [invRole, setInvRole] = useState<MemberRole>('supervisor');
  const [invSites, setInvSites] = useState<string[]>([]);

  // Edit member modal state
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState<MemberRole>('supervisor');
  const [editStatus, setEditStatus] = useState<MemberStatus>('active');
  const [editSites, setEditSites] = useState<string[]>([]);

  // Share dialog state
  const [shareInvite, setShareInvite] = useState<Invite | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Managed supervisor modals & state
  const [supCreateOpen, setSupCreateOpen] = useState(false);
  const [supEditTarget, setSupEditTarget] = useState<Member | null>(null);
  const [supFirstName, setSupFirstName] = useState('');
  const [supLastName, setSupLastName] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supSites, setSupSites] = useState<string[]>([]);
  const [supShareData, setSupShareData] = useState<{
    name: string;
    username: string;
    joinCode: string;
  } | null>(null);
  const [supConfirm, setSupConfirm] = useState<{
    kind: 'disable' | 'enable' | 'regen' | 'reset';
    target: Member;
  } | null>(null);
  const [supFormError, setSupFormError] = useState<{
    message: string;
    code?: string | null;
    showEnableSteps?: boolean;
  } | null>(null);
  const [supActionError, setSupActionError] = useState<{
    message: string;
    code?: string | null;
    showEnableSteps?: boolean;
  } | null>(null);
  const [providerStatus, setProviderStatus] = useState<
    'idle' | 'checking' | 'enabled' | 'disabled' | 'unknown'
  >('idle');

  const [removeTarget, setRemoveTarget] = useState<Member | null>(null);
  const [busy, setBusy] = useState(false);

  const managedSupervisors = members.filter(
    (m) => m.accountType === 'supervisor_managed' && !m.replacedByUid
  );
  const standardMembers = members.filter((m) => m.accountType !== 'supervisor_managed');

  const roleLabel = (role: MemberRole) =>
    role === 'manager' ? t.roleManager : role === 'supervisor' ? t.roleSupervisor : t.roleViewer;

  const canSystemShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const buildInviteMessage = (invite: Invite): string => {
    const appLink = typeof window !== 'undefined' ? window.location.origin : '';
    return t.inviteShareMessageTemplate
      .replace('{org}', invite.organizationName || organization?.name || '')
      .replace('{role}', roleLabel(invite.role))
      .replace('{email}', invite.email)
      .replace('{link}', appLink);
  };

  const copyText = async (text: string, idKey: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const el = document.createElement('textarea');
        el.value = text;
        el.setAttribute('readonly', '');
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(el);
        if (!ok) throw new Error('copy-failed');
      }
      setCopiedId(idKey);
      notify('success', t.inviteCopiedToast);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === idKey ? null : prev));
      }, 2000);
    } catch {
      notify('error', t.inviteCopyFailed);
    }
  };

  const handleSystemShare = async (invite: Invite) => {
    if (!canSystemShare) return;
    try {
      await navigator.share({
        title: t.appName,
        text: buildInviteMessage(invite),
      });
    } catch (err) {
      // Ignore user cancellation of native share sheet.
      if (err instanceof Error && err.name === 'AbortError') return;
      notify('error', t.inviteCopyFailed);
    }
  };

  const toggleSiteSelection = (id: string, list: string[], setter: (next: string[]) => void) => {
    if (list.includes(id)) {
      setter(list.filter((item) => item !== id));
    } else if (list.length < FIELD_LIMITS.siteIdsMax) {
      setter([...list, id]);
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organization || !currentMember) return;
    const cleanEmail = normalizeEmail(invEmail);

    if (!isValidEmail(cleanEmail)) {
      notify('error', t.errInvalidEmail);
      return;
    }
    if (members.some((m) => m.email === cleanEmail)) {
      notify('error', t.errAlreadyInOrg);
      return;
    }
    if (invites.some((i) => i.email === cleanEmail && i.status === 'pending' && !isInviteExpired(i))) {
      notify('error', t.errDuplicateInvite);
      return;
    }
    if (invRole === 'supervisor' && activeSites.length === 0) {
      notify('error', t.errNoSitesForSupervisor);
      return;
    }

    setBusy(true);
    try {
      const created = await createInvite({
        org: organization,
        actor: currentMember,
        email: cleanEmail,
        role: invRole,
        siteIds: invSites,
      });
      setInviteOpen(false);
      setInvEmail('');
      setInvSites([]);
      setInvRole('supervisor');
      setShareInvite(created);
      notify('success', t.inviteSentSuccess);
      await onChanged();
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (invite: Invite) => {
    if (!organization || !currentMember) return;
    setBusy(true);
    try {
      await revokeInvite({ orgId: organization.id, actor: currentMember, invite });
      notify('success', t.inviteRevokedSuccess);
      await onChanged();
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const openEditMember = (m: Member) => {
    setEditingMember(m);
    setEditName(m.displayName);
    setEditRole(m.role);
    setEditStatus(m.status);
    setEditSites(m.siteIds || []);
  };

  const handleUpdateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organization || !currentMember || !editingMember) return;
    if (editName.trim().length < FIELD_LIMITS.displayNameMin) {
      notify('error', t.errRequiredField);
      return;
    }
    setBusy(true);
    try {
      await updateMember({
        orgId: organization.id,
        actor: currentMember,
        target: editingMember,
        role: editRole,
        status: editStatus,
        siteIds: editSites,
        displayName: editName,
      });
      setEditingMember(null);
      notify('success', t.memberUpdatedSuccess);
      await onChanged();
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveConfirm = async () => {
    if (!organization || !currentMember || !removeTarget) return;
    if (removeTarget.uid === currentMember.uid) {
      notify('error', t.errSelfRemovalBlocked);
      return;
    }
    setBusy(true);
    try {
      await removeMember({ orgId: organization.id, actor: currentMember, target: removeTarget });
      setRemoveTarget(null);
      notify('success', t.memberRemovedSuccess);
      await onChanged();
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const buildSupervisorMessage = (data: { name: string; username: string; joinCode: string }): string => {
    const appLink = typeof window !== 'undefined' ? window.location.origin : '';
    return t.supShareMessageTemplate
      .replace('{name}', data.name)
      .replace('{org}', organization?.name || '')
      .replace('{username}', data.username)
      .replace('{code}', data.joinCode)
      .replace('{url}', appLink);
  };

  const handleSupervisorSystemShare = async (data: { name: string; username: string; joinCode: string }) => {
    if (!canSystemShare) return;
    try {
      await navigator.share({
        title: t.appName,
        text: buildSupervisorMessage(data),
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      notify('error', t.inviteCopyFailed);
    }
  };

  const buildSupErrorState = (err: unknown) => {
    const code = getTechnicalErrorCode(err);
    const isDisabled = code === 'auth/operation-not-allowed';
    return {
      message: isDisabled ? t.supProviderDisabledTitle : getFriendlyErrorMessage(err, locale),
      code,
      showEnableSteps: isDisabled,
    };
  };

  const runProviderCheck = async (): Promise<'enabled' | 'disabled' | 'unknown'> => {
    setProviderStatus('checking');
    const status = await checkEmailPasswordProviderEnabled();
    setProviderStatus(status);
    if (status === 'disabled') {
      setSupFormError({
        message: t.supProviderDisabledTitle,
        code: 'auth/operation-not-allowed',
        showEnableSteps: true,
      });
    } else if (status === 'enabled') {
      setSupFormError((prev) => (prev?.showEnableSteps ? null : prev));
      setSupActionError((prev) => (prev?.showEnableSteps ? null : prev));
    }
    return status;
  };

  const openSupCreate = () => {
    setSupFirstName('');
    setSupLastName('');
    setSupPhone('');
    setSupSites(activeSites.length === 1 ? [activeSites[0].id] : []);
    setSupFormError(null);
    setSupCreateOpen(true);
    void runProviderCheck();
  };

  const openSupEdit = (m: Member) => {
    setSupEditTarget(m);
    const parts = (m.displayName || '').split(' ');
    setSupFirstName(m.firstName || parts[0] || '');
    setSupLastName(m.lastName || parts.slice(1).join(' ') || '');
    setSupPhone(m.phone || '');
    setSupSites(m.siteIds || []);
    setSupFormError(null);
  };

  const handleCreateSupervisor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organization || !currentMember) return;
    setSupFormError(null);
    if (!supFirstName.trim() || !supLastName.trim()) {
      setSupFormError({ message: t.errRequiredField });
      return;
    }
    if (supSites.length === 0) {
      setSupFormError({ message: t.supSitesRequiredHint });
      return;
    }
    setBusy(true);
    try {
      const check = await runProviderCheck();
      if (check === 'disabled') {
        return;
      }
      const result = await createManagedSupervisor({
        org: organization,
        actor: currentMember,
        firstName: supFirstName,
        lastName: supLastName,
        phone: supPhone,
        siteIds: supSites,
      });
      setSupCreateOpen(false);
      setSupFormError(null);
      setSupActionError(null);
      setSupShareData({
        name: result.member.displayName,
        username: result.username,
        joinCode: result.joinCode,
      });
      notify('success', t.supCreatedToast);
      try {
        await onChanged();
      } catch {
        // Keep the one-time credentials dialog open even if list refresh fails.
      }
    } catch (err) {
      const state = buildSupErrorState(err);
      setSupFormError(state);
      notify('error', state.message);
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateSupervisor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organization || !currentMember || !supEditTarget) return;
    setSupFormError(null);
    if (!supFirstName.trim() || !supLastName.trim()) {
      setSupFormError({ message: t.errRequiredField });
      return;
    }
    if (supSites.length === 0) {
      setSupFormError({ message: t.supSitesRequiredHint });
      return;
    }
    setBusy(true);
    try {
      await updateSupervisorDetails({
        orgId: organization.id,
        actor: currentMember,
        target: supEditTarget,
        firstName: supFirstName,
        lastName: supLastName,
        phone: supPhone,
        siteIds: supSites,
      });
      setSupEditTarget(null);
      setSupFormError(null);
      notify('success', t.supUpdatedToast);
      await onChanged();
    } catch (err) {
      const state = buildSupErrorState(err);
      setSupFormError(state);
      notify('error', state.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSupConfirmAction = async () => {
    if (!organization || !currentMember || !supConfirm) return;
    const { kind, target } = supConfirm;
    setSupActionError(null);
    setBusy(true);
    try {
      if (kind === 'disable' || kind === 'enable') {
        await setSupervisorStatus({
          orgId: organization.id,
          actor: currentMember,
          target,
          status: kind === 'disable' ? 'disabled' : 'active',
        });
        notify('success', t.supStatusUpdatedToast);
      } else {
        const check = await runProviderCheck();
        if (check === 'disabled') {
          setSupActionError({
            message: t.supProviderDisabledTitle,
            code: 'auth/operation-not-allowed',
            showEnableSteps: true,
          });
          setSupConfirm(null);
          return;
        }
        const res = await rotateSupervisorAliasAndCode({
          org: organization,
          actor: currentMember,
          target,
          reason: kind === 'reset' ? 'reset' : 'regenerate',
        });
        setSupConfirm(null);
        setSupShareData({
          name: res.member.displayName,
          username: res.member.username || target.username || '',
          joinCode: res.joinCode,
        });
        notify('success', t.supCodeRotatedToast);
        try {
          await onChanged();
        } catch {
          // Keep the one-time credentials dialog open even if list refresh fails.
        }
        return;
      }
      setSupConfirm(null);
      await onChanged();
    } catch (err) {
      const state = buildSupErrorState(err);
      setSupActionError(state);
      setSupConfirm(null);
      notify('error', state.message);
    } finally {
      setBusy(false);
    }
  };

  if (!isManager) {
    return (
      <div className="rounded-2xl border border-[#d6dedc] bg-white p-6 text-center dark:border-[#273438] dark:bg-[#172023]">
        <Users className="mx-auto h-7 w-7 text-[#546469] dark:text-[#95a6ab]" aria-hidden="true" />
        <p className="mt-3 text-sm text-[#546469] dark:text-[#b4c2c6]">{t.errPermissionDenied}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label={t.back}
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#d6dedc] bg-white text-[#1e2a2e] hover:bg-[#ecf0ee] dark:border-[#273438] dark:bg-[#172023] dark:text-[#edf2f0]"
            >
              <BackIcon className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
          <div>
            <h1 className="text-xl font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{t.membersTitle}</h1>
            <p className="text-sm text-[#546469] dark:text-[#95a6ab]">{t.membersSubtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openSupCreate}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-[#0f4c5c] bg-white px-4 py-2.5 text-sm font-semibold text-[#0f4c5c] transition-colors hover:bg-[#eef5f7] dark:border-[#3f93a6] dark:bg-[#172023] dark:text-[#66bccf]"
          >
            <HardHat className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">{t.supAddBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => setInviteOpen(true)}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#0f4c5c] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0b3a47] dark:bg-[#3f93a6] dark:text-[#0f1517]"
          >
            <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">{t.inviteMember}</span>
          </button>
        </div>
      </div>

      {/* Managed Supervisors (No Email) */}
      <section className="space-y-2.5">
        <div>
          <h2 className="text-sm font-semibold text-[#546469] dark:text-[#95a6ab]">
            {t.supSectionTitle} ({managedSupervisors.length})
          </h2>
          <p className="text-xs text-[#546469] dark:text-[#95a6ab]">{t.supSectionHint}</p>
        </div>

        {supActionError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="font-semibold">{supActionError.message}</p>
              {supActionError.showEnableSteps && (
                <p className="text-xs leading-relaxed" dir="auto">
                  {t.supProviderDisabledSteps}
                </p>
              )}
              {supActionError.code && (
                <p className="font-mono text-[11px] opacity-80" dir="ltr">
                  {t.supTechnicalCodeLabel}: {supActionError.code}
                </p>
              )}
              {supActionError.showEnableSteps && (
                <button
                  type="button"
                  disabled={providerStatus === 'checking'}
                  onClick={() => {
                    void runProviderCheck();
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 text-xs font-semibold text-red-800 hover:bg-red-100 disabled:opacity-60 dark:border-red-800 dark:bg-red-950 dark:text-red-200"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${providerStatus === 'checking' ? 'animate-spin' : ''}`} aria-hidden="true" />
                  <span>{t.supRecheckProviderBtn}</span>
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSupActionError(null)}
              aria-label={t.close}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg hover:bg-red-100 dark:hover:bg-red-900/40"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {loading ? (
          <div className="h-20 animate-pulse rounded-2xl bg-[#e6ecea] dark:bg-[#172023]" />
        ) : managedSupervisors.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#c7d2cf] bg-white p-5 text-center text-sm text-[#546469] dark:border-[#2e3d42] dark:bg-[#172023] dark:text-[#95a6ab]">
            {t.supNoSupervisorsYet}
          </div>
        ) : (
          <div className="divide-y divide-[#e3eae8] overflow-hidden rounded-2xl border border-[#d6dedc] bg-white dark:divide-[#243237] dark:border-[#273438] dark:bg-[#172023]">
            {managedSupervisors.map((sup) => {
              const isActive = sup.status === 'active';
              return (
                <div key={sup.uid} className="space-y-3 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <HardHat className="h-4 w-4 shrink-0 text-[#0f4c5c] dark:text-[#66bccf]" aria-hidden="true" />
                        <span className="truncate text-base font-semibold text-[#1e2a2e] dark:text-[#edf2f0]">
                          {sup.displayName}
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                            isActive
                              ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'bg-red-50 text-red-800 dark:bg-red-950/50 dark:text-red-300'
                          }`}
                        >
                          {isActive ? t.active : t.disabled}
                        </span>
                        {sup.mustChangePassword && isActive && (
                          <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                            {t.supBadgeMustChangePwd}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#546469] dark:text-[#95a6ab]">
                        {sup.username && (
                          <span dir="ltr" className="font-mono font-semibold text-[#0f4c5c] dark:text-[#66bccf]">
                            @{sup.username}
                          </span>
                        )}
                        {sup.phone && (
                          <span className="inline-flex items-center gap-1" dir="ltr">
                            <Phone className="h-3 w-3" aria-hidden="true" />
                            {sup.phone}
                          </span>
                        )}
                        <span>{sup.siteIds.length} {t.assignedSitesCount}</span>
                        <span>
                          {t.supLastLoginLabel}:{' '}
                          <span className="font-mono tabular-nums">
                            {sup.lastLoginAt ? formatDateTime(sup.lastLoginAt, locale) : t.supNeverLoggedIn}
                          </span>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => openSupEdit(sup)}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#d6dedc] px-3 text-xs font-semibold text-[#1e2a2e] hover:bg-[#f4f6f5] dark:border-[#324247] dark:text-[#edf2f0] dark:hover:bg-[#1f2d32]"
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.supActionEdit}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        setSupConfirm({ kind: isActive ? 'disable' : 'enable', target: sup })
                      }
                      className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${
                        isActive
                          ? 'border-red-200 text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300'
                          : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-900 dark:text-emerald-300'
                      }`}
                    >
                      <Power className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isActive ? t.supActionDisable : t.supActionEnable}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setSupConfirm({ kind: 'regen', target: sup })}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#b9d4da] bg-[#eef5f7] px-3 text-xs font-semibold text-[#0f4c5c] hover:bg-[#e1eff2] dark:border-[#284750] dark:bg-[#14252b] dark:text-[#66bccf]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.supActionRegenCode}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setSupConfirm({ kind: 'reset', target: sup })}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300"
                    >
                      <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.supActionResetPwd}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Pending Invites */}
      <section className="space-y-2.5">
        <h2 className="text-sm font-semibold text-[#546469] dark:text-[#95a6ab]">
          {t.pendingInvitesSection} ({invites.length})
        </h2>

        {loading ? (
          <div className="h-16 animate-pulse rounded-2xl bg-[#e6ecea] dark:bg-[#172023]" />
        ) : invites.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#c7d2cf] bg-white p-5 text-center text-sm text-[#546469] dark:border-[#2e3d42] dark:bg-[#172023] dark:text-[#95a6ab]">
            {t.noInvitesYet}
          </div>
        ) : (
          <div className="divide-y divide-[#e3eae8] overflow-hidden rounded-2xl border border-[#d6dedc] bg-white dark:divide-[#243237] dark:border-[#273438] dark:bg-[#172023]">
            {invites.map((inv) => {
              const expired = isInviteExpired(inv);
              const daysLeft = getInviteDaysRemaining(inv);
              const isCopied = copiedId === inv.id;
              return (
                <div key={inv.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Mail className="h-4 w-4 shrink-0 text-[#0f4c5c] dark:text-[#66bccf]" aria-hidden="true" />
                      <span dir="ltr" className="truncate font-mono text-sm font-medium text-[#1e2a2e] dark:text-[#edf2f0]">
                        {inv.email}
                      </span>
                    </div>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#546469] dark:text-[#95a6ab]">
                      <span>{roleLabel(inv.role)}</span>
                      <span className="opacity-50" aria-hidden="true">·</span>
                      <span>
                        {inv.role === 'supervisor'
                          ? `${inv.siteIds.length} ${t.assignedSitesCount}`
                          : t.allSitesAccess}
                      </span>
                      <span className="opacity-50" aria-hidden="true">·</span>
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          expired
                            ? 'text-red-700 dark:text-red-300'
                            : daysLeft !== null && daysLeft <= 2
                            ? 'text-amber-700 dark:text-amber-300'
                            : ''
                        }`}
                      >
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {expired
                            ? t.inviteExpiredBadge
                            : daysLeft !== null
                            ? daysLeft === 0
                              ? t.inviteExpiresToday
                              : t.inviteExpiresInDays.replace('{days}', String(daysLeft))
                            : t.inviteValidityHint}
                        </span>
                      </span>
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {!expired && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            void copyText(buildInviteMessage(inv), inv.id);
                          }}
                          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#d6dedc] px-3.5 text-sm font-medium text-[#1e2a2e] hover:bg-[#f4f6f5] dark:border-[#324247] dark:text-[#edf2f0] dark:hover:bg-[#1f2d32]"
                        >
                          {isCopied ? (
                            <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                          ) : (
                            <Copy className="h-4 w-4" aria-hidden="true" />
                          )}
                          <span>{t.inviteCopyButton}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setShareInvite(inv)}
                          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#b9d4da] bg-[#eef5f7] px-3.5 text-sm font-medium text-[#0f4c5c] hover:bg-[#e1eff2] dark:border-[#284750] dark:bg-[#14252b] dark:text-[#66bccf]"
                        >
                          <Share2 className="h-4 w-4" aria-hidden="true" />
                          <span>{t.inviteShareButton}</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        void handleRevoke(inv);
                      }}
                      className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-red-200 px-3.5 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"
                    >
                      <Ban className="h-4 w-4" aria-hidden="true" />
                      <span>{t.cancel}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Active Members */}
      <section className="space-y-2.5">
        <h2 className="text-sm font-semibold text-[#546469] dark:text-[#95a6ab]">
          {t.activeMembersSection} ({standardMembers.length})
        </h2>

        {loading ? (
          <div className="space-y-3">
            {[1, 2].map((i) => (
              <div key={i} className="h-20 animate-pulse rounded-2xl bg-[#e6ecea] dark:bg-[#172023]" />
            ))}
          </div>
        ) : standardMembers.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#c7d2cf] bg-white p-6 text-center text-sm text-[#546469] dark:border-[#2e3d42] dark:bg-[#172023]">
            {t.noMembersFound}
          </div>
        ) : (
          <div className="divide-y divide-[#e3eae8] overflow-hidden rounded-2xl border border-[#d6dedc] bg-white dark:divide-[#243237] dark:border-[#273438] dark:bg-[#172023]">
            {standardMembers.map((m) => {
              const isSelf = m.uid === currentMember?.uid;
              return (
                <div key={m.uid} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-base font-semibold text-[#1e2a2e] dark:text-[#edf2f0]">
                        {m.displayName}
                      </span>
                      {isSelf && (
                        <span className="text-xs font-medium text-[#0f4c5c] dark:text-[#66bccf]">
                          ({t.youBadge})
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-[#546469] dark:text-[#95a6ab]">
                      <span dir="ltr" className="font-mono">{m.email}</span>
                      <span className="mx-2 opacity-50" aria-hidden="true">·</span>
                      <span>{roleLabel(m.role)}</span>
                      <span className="mx-2 opacity-50" aria-hidden="true">·</span>
                      <span>{m.status === 'active' ? t.active : t.disabled}</span>
                      {m.role === 'supervisor' && (
                        <>
                          <span className="mx-2 opacity-50" aria-hidden="true">·</span>
                          <span>{m.siteIds.length} {t.assignedSitesCount}</span>
                        </>
                      )}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditMember(m)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#d6dedc] px-3.5 text-sm font-medium text-[#1e2a2e] hover:bg-[#f4f6f5] dark:border-[#324247] dark:text-[#edf2f0] dark:hover:bg-[#1f2d32]"
                    >
                      <Edit3 className="h-4 w-4" aria-hidden="true" />
                      <span>{t.edit}</span>
                    </button>
                    {!isSelf && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setRemoveTarget(m)}
                        aria-label={t.remove}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Invite Modal */}
      {inviteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="invite-modal-title"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-[#d6dedc] bg-white p-6 shadow-xl dark:border-[#273438] dark:bg-[#172023] sm:rounded-2xl">
            <div className="flex items-center justify-between">
              <h2 id="invite-modal-title" className="text-lg font-bold">{t.inviteMember}</h2>
              <button
                type="button"
                onClick={() => setInviteOpen(false)}
                aria-label={t.close}
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#546469] hover:bg-[#ecf0ee]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                void handleCreateInvite(e);
              }}
              className="mt-4 space-y-4"
            >
              <div>
                <label htmlFor="invite-email" className="mb-1.5 block text-sm font-medium">
                  {t.inviteEmailLabel}
                </label>
                <input
                  id="invite-email"
                  type="email"
                  dir="ltr"
                  required
                  maxLength={FIELD_LIMITS.emailMax}
                  value={invEmail}
                  onChange={(e) => setInvEmail(e.target.value)}
                  placeholder="supervisor@company.dz"
                  className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-start font-mono text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                />
              </div>

              <div>
                <label htmlFor="invite-role" className="mb-1.5 block text-sm font-medium">
                  {t.inviteRoleLabel}
                </label>
                <select
                  id="invite-role"
                  value={invRole}
                  onChange={(e) => setInvRole(e.target.value as MemberRole)}
                  className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                >
                  <option value="supervisor">{t.roleSupervisor}</option>
                  <option value="viewer">{t.roleViewer}</option>
                  <option value="manager">{t.roleManager}</option>
                </select>
                <p className="mt-1.5 text-xs text-[#546469] dark:text-[#95a6ab]">
                  {invRole === 'manager'
                    ? t.roleManagerDesc
                    : invRole === 'supervisor'
                    ? t.roleSupervisorDesc
                    : t.roleViewerDesc}
                </p>
              </div>

              {invRole === 'supervisor' ? (
                <div>
                  <span className="mb-2 block text-sm font-medium">{t.inviteSitesLabel}</span>
                  {activeSites.length === 0 ? (
                    <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                      {t.inviteSelectSitesHint}
                    </p>
                  ) : (
                    <div className="max-h-48 space-y-2 overflow-y-auto rounded-xl border border-[#d6dedc] p-2.5 dark:border-[#324247]">
                      {activeSites.map((s) => (
                        <label
                          key={s.id}
                          className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-[#f4f6f5] dark:hover:bg-[#1f2d32]"
                        >
                          <input
                            type="checkbox"
                            checked={invSites.includes(s.id)}
                            onChange={() => toggleSiteSelection(s.id, invSites, setInvSites)}
                            className="h-5 w-5 accent-[#0f4c5c]"
                          />
                          <span className="text-sm">{s.name}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-[#546469] dark:text-[#95a6ab]">{t.inviteAllSitesNote}</p>
              )}

              <p className="text-xs text-[#546469] dark:text-[#95a6ab]">{t.inviteValidityHint}</p>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setInviteOpen(false)}
                  className="min-h-[48px] flex-1 rounded-xl border border-[#d6dedc] px-4 text-sm font-semibold hover:bg-[#f4f6f5] dark:border-[#324247]"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[48px] flex-1 rounded-xl bg-[#0f4c5c] px-4 text-sm font-semibold text-white hover:bg-[#0b3a47] disabled:opacity-60 dark:bg-[#3f93a6] dark:text-[#0f1517]"
                >
                  {busy ? t.saving : t.sendInvite}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Member Modal */}
      {editingMember && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-member-title"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-[#d6dedc] bg-white p-6 shadow-xl dark:border-[#273438] dark:bg-[#172023] sm:rounded-2xl">
            <div className="flex items-center justify-between">
              <h2 id="edit-member-title" className="text-lg font-bold">{t.editMemberTitle}</h2>
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                aria-label={t.close}
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#546469] hover:bg-[#ecf0ee]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                void handleUpdateMember(e);
              }}
              className="mt-4 space-y-4"
            >
              <div>
                <label htmlFor="edit-member-name" className="mb-1.5 block text-sm font-medium">
                  {t.fullNameLabel}
                </label>
                <input
                  id="edit-member-name"
                  type="text"
                  required
                  minLength={FIELD_LIMITS.displayNameMin}
                  maxLength={FIELD_LIMITS.displayNameMax}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                />
              </div>

              {editingMember.uid !== currentMember?.uid && (
                <>
                  <div>
                    <label htmlFor="edit-member-role" className="mb-1.5 block text-sm font-medium">
                      {t.inviteRoleLabel}
                    </label>
                    <select
                      id="edit-member-role"
                      value={editRole}
                      onChange={(e) => setEditRole(e.target.value as MemberRole)}
                      className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                    >
                      <option value="manager">{t.roleManager}</option>
                      <option value="supervisor">{t.roleSupervisor}</option>
                      <option value="viewer">{t.roleViewer}</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="edit-member-status" className="mb-1.5 block text-sm font-medium">
                      {t.memberStatusLabel}
                    </label>
                    <select
                      id="edit-member-status"
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value as MemberStatus)}
                      className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                    >
                      <option value="active">{t.active}</option>
                      <option value="disabled">{t.disabled}</option>
                    </select>
                  </div>

                  {editRole === 'supervisor' && activeSites.length > 0 && (
                    <div>
                      <span className="mb-2 block text-sm font-medium">{t.inviteSitesLabel}</span>
                      <div className="max-h-48 space-y-2 overflow-y-auto rounded-xl border border-[#d6dedc] p-2.5 dark:border-[#324247]">
                        {activeSites.map((s) => (
                          <label
                            key={s.id}
                            className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-[#f4f6f5] dark:hover:bg-[#1f2d32]"
                          >
                            <input
                              type="checkbox"
                              checked={editSites.includes(s.id)}
                              onChange={() => toggleSiteSelection(s.id, editSites, setEditSites)}
                              className="h-5 w-5 accent-[#0f4c5c]"
                            />
                            <span className="text-sm">{s.name}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingMember(null)}
                  className="min-h-[48px] flex-1 rounded-xl border border-[#d6dedc] px-4 text-sm font-semibold hover:bg-[#f4f6f5] dark:border-[#324247]"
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

      {/* Share Invite Dialog */}
      {shareInvite && (() => {
        const shareMessage = buildInviteMessage(shareInvite);
        const whatsAppUrl = `https://wa.me/?text=${encodeURIComponent(shareMessage)}`;
        const isModalCopied = copiedId === `modal_${shareInvite.id}`;
        return (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="share-invite-title"
          >
            <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-[#d6dedc] bg-white p-6 shadow-xl dark:border-[#273438] dark:bg-[#172023] sm:rounded-2xl">
              <div className="flex items-center justify-between gap-2">
                <h2 id="share-invite-title" className="text-lg font-bold text-[#1e2a2e] dark:text-[#edf2f0]">
                  {t.inviteShareTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setShareInvite(null)}
                  aria-label={t.close}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#546469] hover:bg-[#ecf0ee]"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <p className="mt-1.5 text-sm leading-relaxed text-[#546469] dark:text-[#b4c2c6]">
                {t.inviteShareSubtitle}
              </p>

              <textarea
                readOnly
                value={shareMessage}
                rows={7}
                onFocus={(e) => e.currentTarget.select()}
                className="mt-4 w-full resize-none rounded-xl border border-[#d6dedc] bg-[#f9fbfa] p-3 text-sm leading-relaxed text-[#1e2a2e] dark:border-[#324247] dark:bg-[#0f1517] dark:text-[#edf2f0]"
              />

              <div className="mt-4 space-y-2.5">
                <button
                  type="button"
                  onClick={() => {
                    void copyText(shareMessage, `modal_${shareInvite.id}`);
                  }}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0f4c5c] px-4 py-3 text-sm font-semibold text-white hover:bg-[#0b3a47] dark:bg-[#3f93a6] dark:text-[#0f1517]"
                >
                  {isModalCopied ? (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Copy className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{t.inviteCopyButton}</span>
                </button>

                <a
                  href={whatsAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden="true" />
                  <span>{t.inviteWhatsAppButton}</span>
                </a>

                {canSystemShare && (
                  <button
                    type="button"
                    onClick={() => {
                      void handleSystemShare(shareInvite);
                    }}
                    className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[#d6dedc] bg-white px-4 py-3 text-sm font-semibold text-[#1e2a2e] hover:bg-[#f4f6f5] dark:border-[#324247] dark:bg-[#1e2a2e] dark:text-[#edf2f0]"
                  >
                    <Share2 className="h-4 w-4" aria-hidden="true" />
                    <span>{t.inviteSystemShareButton}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShareInvite(null)}
                  className="min-h-[44px] w-full rounded-xl px-4 text-sm font-medium text-[#546469] hover:bg-[#ecf0ee] dark:text-[#95a6ab] dark:hover:bg-[#1f2d32]"
                >
                  {t.close}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Create / Edit Managed Supervisor Modal */}
      {(supCreateOpen || supEditTarget) && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-[#d6dedc] bg-white p-6 shadow-xl dark:border-[#273438] dark:bg-[#172023] sm:rounded-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">
                {supCreateOpen ? t.supCreateTitle : t.supEditTitle}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setSupCreateOpen(false);
                  setSupEditTarget(null);
                  setSupFormError(null);
                }}
                aria-label={t.close}
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#546469] hover:bg-[#ecf0ee]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {supCreateOpen && providerStatus === 'checking' && !supFormError && (
              <p className="mt-3 text-xs text-[#546469] dark:text-[#95a6ab]">
                {t.supCheckingProvider}
              </p>
            )}

            {supFormError && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/60 dark:text-red-200"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="font-semibold">{supFormError.message}</p>
                  {supFormError.showEnableSteps && (
                    <p className="text-xs leading-relaxed" dir="auto">
                      {t.supProviderDisabledSteps}
                    </p>
                  )}
                  {supFormError.code && (
                    <p className="font-mono text-[11px] opacity-80" dir="ltr">
                      {t.supTechnicalCodeLabel}: {supFormError.code}
                    </p>
                  )}
                  {supFormError.showEnableSteps && (
                    <button
                      type="button"
                      disabled={providerStatus === 'checking'}
                      onClick={() => {
                        void runProviderCheck();
                      }}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 text-xs font-semibold text-red-800 hover:bg-red-100 disabled:opacity-60 dark:border-red-800 dark:bg-red-950 dark:text-red-200"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${providerStatus === 'checking' ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span>{t.supRecheckProviderBtn}</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            <form
              onSubmit={(e) => {
                void (supCreateOpen ? handleCreateSupervisor(e) : handleUpdateSupervisor(e));
              }}
              className="mt-4 space-y-4"
              noValidate
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-sm font-medium">{t.supFirstNameLabel}</label>
                  <input
                    type="text"
                    required
                    maxLength={50}
                    value={supFirstName}
                    onChange={(e) => setSupFirstName(e.target.value)}
                    className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium">{t.supLastNameLabel}</label>
                  <input
                    type="text"
                    required
                    maxLength={50}
                    value={supLastName}
                    onChange={(e) => setSupLastName(e.target.value)}
                    className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium">{t.supPhoneOptionalLabel}</label>
                <input
                  type="tel"
                  dir="ltr"
                  maxLength={FIELD_LIMITS.phoneMax}
                  value={supPhone}
                  onChange={(e) => setSupPhone(e.target.value)}
                  placeholder="0550 00 00 00"
                  className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-start font-mono text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                />
              </div>

              <div>
                <span className="mb-2 block text-sm font-medium">{t.inviteSitesLabel}</span>
                {activeSites.length === 0 ? (
                  <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                    {t.errNoSitesForSupervisor}
                  </p>
                ) : (
                  <div className="max-h-48 space-y-2 overflow-y-auto rounded-xl border border-[#d6dedc] p-2.5 dark:border-[#324247]">
                    {activeSites.map((s) => (
                      <label
                        key={s.id}
                        className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-[#f4f6f5] dark:hover:bg-[#1f2d32]"
                      >
                        <input
                          type="checkbox"
                          checked={supSites.includes(s.id)}
                          onChange={() => toggleSiteSelection(s.id, supSites, setSupSites)}
                          className="h-5 w-5 accent-[#0f4c5c]"
                        />
                        <span className="text-sm">{s.name}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setSupCreateOpen(false);
                    setSupEditTarget(null);
                    setSupFormError(null);
                  }}
                  className="min-h-[48px] flex-1 rounded-xl border border-[#d6dedc] px-4 text-sm font-semibold hover:bg-[#f4f6f5] dark:border-[#324247]"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={
                    busy ||
                    activeSites.length === 0 ||
                    (supCreateOpen && providerStatus === 'checking')
                  }
                  className="min-h-[48px] flex-1 rounded-xl bg-[#0f4c5c] px-4 text-sm font-semibold text-white hover:bg-[#0b3a47] disabled:opacity-60 dark:bg-[#3f93a6] dark:text-[#0f1517]"
                >
                  {busy ? t.saving : t.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* One-time Supervisor Share Credentials Dialog */}
      {supShareData && (() => {
        const msg = buildSupervisorMessage(supShareData);
        const waUrl = `https://wa.me/?text=${encodeURIComponent(msg)}`;
        const isCopied = copiedId === `sup_${supShareData.username}`;
        return (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-[#d6dedc] bg-white p-6 shadow-xl dark:border-[#273438] dark:bg-[#172023] sm:rounded-2xl">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-[#1e2a2e] dark:text-[#edf2f0]">
                  {t.supShareDialogTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setSupShareData(null)}
                  aria-label={t.close}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#546469] hover:bg-[#ecf0ee]"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <p className="mt-1.5 text-sm leading-relaxed text-amber-800 dark:text-amber-300">
                {t.supShareDialogSubtitle}
              </p>

              <div className="mt-4 space-y-3 rounded-xl border border-[#d6dedc] bg-[#f4f6f5] p-3.5 dark:border-[#2a383c] dark:bg-[#0f1517]">
                <div>
                  <span className="block text-[11px] text-[#546469] dark:text-[#95a6ab]">
                    {t.supShareFullNameLabel}
                  </span>
                  <span className="block text-sm font-semibold text-[#1e2a2e] dark:text-[#edf2f0]">
                    {supShareData.name}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 border-t border-[#d6dedc] pt-2.5 dark:border-[#2a383c]">
                  <div>
                    <span className="block text-[11px] text-[#546469] dark:text-[#95a6ab]">
                      {t.supUsernameLabel}
                    </span>
                    <span dir="ltr" className="block font-mono text-sm font-bold text-[#0f4c5c] dark:text-[#66bccf]">
                      {supShareData.username}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-[#546469] dark:text-[#95a6ab]">
                      {t.supShareCodeLabel}
                    </span>
                    <span dir="ltr" className="block font-mono text-base font-bold tracking-wider text-[#1e2a2e] dark:text-[#edf2f0]">
                      {supShareData.joinCode}
                    </span>
                  </div>
                </div>
                <div className="border-t border-[#d6dedc] pt-2.5 dark:border-[#2a383c]">
                  <span className="block text-[11px] text-[#546469] dark:text-[#95a6ab]">
                    {t.supShareAppLinkLabel}
                  </span>
                  <span dir="ltr" className="block break-all font-mono text-xs text-[#1e2a2e] dark:text-[#edf2f0]">
                    {typeof window !== 'undefined' ? window.location.origin : ''}
                  </span>
                </div>
              </div>

              <textarea
                readOnly
                value={msg}
                rows={7}
                onFocus={(e) => e.currentTarget.select()}
                className="mt-3 w-full resize-none rounded-xl border border-[#d6dedc] bg-[#f9fbfa] p-3 text-sm leading-relaxed text-[#1e2a2e] dark:border-[#324247] dark:bg-[#0f1517] dark:text-[#edf2f0]"
              />

              <div className="mt-4 space-y-2.5">
                <button
                  type="button"
                  onClick={() => {
                    void copyText(msg, `sup_${supShareData.username}`);
                  }}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0f4c5c] px-4 py-3 text-sm font-semibold text-white hover:bg-[#0b3a47] dark:bg-[#3f93a6] dark:text-[#0f1517]"
                >
                  {isCopied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                  <span>{t.inviteCopyButton}</span>
                </button>

                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden="true" />
                  <span>{t.inviteWhatsAppButton}</span>
                </a>

                {canSystemShare && (
                  <button
                    type="button"
                    onClick={() => {
                      void handleSupervisorSystemShare(supShareData);
                    }}
                    className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[#d6dedc] bg-white px-4 py-3 text-sm font-semibold text-[#1e2a2e] hover:bg-[#f4f6f5] dark:border-[#324247] dark:bg-[#1e2a2e] dark:text-[#edf2f0]"
                  >
                    <Share2 className="h-4 w-4" aria-hidden="true" />
                    <span>{t.inviteSystemShareButton}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setSupShareData(null)}
                  className="min-h-[44px] w-full rounded-xl px-4 text-sm font-medium text-[#546469] hover:bg-[#ecf0ee] dark:text-[#95a6ab] dark:hover:bg-[#1f2d32]"
                >
                  {t.close}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      <ConfirmDialog
        open={Boolean(supConfirm)}
        title={
          supConfirm?.kind === 'disable'
            ? t.supActionDisable
            : supConfirm?.kind === 'enable'
            ? t.supActionEnable
            : supConfirm?.kind === 'reset'
            ? t.supActionResetPwd
            : t.supActionRegenCode
        }
        description={
          supConfirm?.kind === 'disable'
            ? t.supConfirmDisable
            : supConfirm?.kind === 'enable'
            ? t.supConfirmEnable
            : supConfirm?.kind === 'reset'
            ? t.supConfirmResetPwd
            : t.supConfirmRegenCode
        }
        confirmLabel={t.confirm}
        cancelLabel={t.cancel}
        destructive={supConfirm?.kind === 'disable' || supConfirm?.kind === 'reset'}
        busy={busy}
        onConfirm={() => {
          void handleSupConfirmAction();
        }}
        onCancel={() => setSupConfirm(null)}
      />

      <ConfirmDialog
        open={Boolean(removeTarget)}
        title={t.removeMemberConfirmTitle}
        description={t.removeMemberConfirmDesc}
        confirmLabel={t.remove}
        cancelLabel={t.cancel}
        destructive
        busy={busy}
        onConfirm={() => {
          void handleRemoveConfirm();
        }}
        onCancel={() => setRemoveTarget(null)}
      />
    </div>
  );
}
