import { ChevronLeft, ChevronRight, History } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatDateTime } from '../i18n/translations';
import type { AuditAction, AuditLogEntry } from '../types';

export function AuditLogView({
  entries,
  loading,
  onBack,
}: {
  entries: AuditLogEntry[];
  loading: boolean;
  onBack?: () => void;
}) {
  const { locale, t } = useApp();
  const BackIcon = locale === 'ar' ? ChevronRight : ChevronLeft;

  const actionLabel = (action: AuditAction): string => {
    switch (action) {
      case 'org.created': return t.auditActionOrgCreated;
      case 'site.created': return t.auditActionSiteCreated;
      case 'site.updated': return t.auditActionSiteUpdated;
      case 'site.archived': return t.auditActionSiteArchived;
      case 'site.restored': return t.auditActionSiteRestored;
      case 'site.seeded': return t.auditActionSiteSeeded;
      case 'member.invited': return t.auditActionMemberInvited;
      case 'member.updated': return t.auditActionMemberUpdated;
      case 'member.removed': return t.auditActionMemberRemoved;
      case 'invite.revoked': return t.auditActionInviteRevoked;
      case 'invite.accepted': return t.auditActionInviteAccepted;
      case 'template.created': return t.auditActionTemplateCreated;
      case 'template.updated': return t.auditActionTemplateUpdated;
      case 'template.duplicated': return t.auditActionTemplateDuplicated;
      case 'template.archived': return t.auditActionTemplateArchived;
      case 'template.restored': return t.auditActionTemplateRestored;
      case 'template.seeded': return t.auditActionTemplateSeeded;
      case 'inspection.created': return t.auditActionInspectionCreated;
      case 'action.updated': return t.auditActionActionUpdated;
      case 'action.completed': return t.auditActionActionCompleted;
      case 'accident.created': return t.auditActionAccidentCreated;
      case 'accident.declared': return t.auditActionAccidentDeclared;
      case 'near_miss.created': return t.auditActionNearMissCreated;
      case 'schedule.created': return t.auditActionScheduleCreated;
      case 'schedule.updated': return t.auditActionScheduleUpdated;
      case 'schedule.paused': return t.auditActionSchedulePaused;
      case 'schedule.restored': return t.auditActionScheduleRestored;
      case 'supervisor.created': return t.auditActionSupervisorCreated;
      case 'supervisor.updated': return t.auditActionSupervisorUpdated;
      case 'supervisor.disabled': return t.auditActionSupervisorDisabled;
      case 'supervisor.enabled': return t.auditActionSupervisorEnabled;
      case 'supervisor.code_regenerated': return t.auditActionSupervisorCodeRegenerated;
      case 'supervisor.password_reset': return t.auditActionSupervisorPasswordReset;
    }
  };

  return (
    <div className="space-y-5">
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
          <h1 className="text-xl font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{t.auditLogTitle}</h1>
          <p className="text-sm text-[#546469] dark:text-[#95a6ab]">{t.auditLogSubtitle}</p>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-2xl bg-[#e6ecea] dark:bg-[#172023]" />
          ))}
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#c7d2cf] bg-white p-8 text-center dark:border-[#2e3d42] dark:bg-[#172023]">
          <History className="mx-auto h-7 w-7 text-[#546469] dark:text-[#95a6ab]" aria-hidden="true" />
          <p className="mt-3 text-sm text-[#546469] dark:text-[#b4c2c6]">{t.auditLogEmpty}</p>
        </div>
      ) : (
        <div className="divide-y divide-[#e3eae8] overflow-hidden rounded-2xl border border-[#d6dedc] bg-white dark:divide-[#243237] dark:border-[#273438] dark:bg-[#172023]">
          {entries.map((entry) => (
            <div key={entry.id} className="p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-semibold text-[#1e2a2e] dark:text-[#edf2f0]">
                  {actionLabel(entry.action)}
                </p>
                <span className="font-mono text-xs text-[#546469] tabular-nums dark:text-[#95a6ab]">
                  {formatDateTime(entry.createdAt, locale)}
                </span>
              </div>
              <p className="mt-1 text-xs text-[#546469] dark:text-[#b4c2c6]">
                <span>{entry.summary}</span>
                <span className="mx-2 opacity-50" aria-hidden="true">·</span>
                <span>{entry.actorName}</span>
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
