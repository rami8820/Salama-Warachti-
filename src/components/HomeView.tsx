import { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  FileCheck2,
  Info,
  MapPin,
  Play,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatDateTime, formatNumber } from '../i18n/translations';
import { getDeclarationCountdown } from '../lib/dateUtils';
import { isActionOverdue } from '../services/inspectionService';
import { evaluateSchedules } from '../services/scheduleService';
import type {
  AccidentReport,
  AuditAction,
  AuditLogEntry,
  CorrectiveAction,
  Inspection,
  InspectionSchedule,
  InspectionShift,
  Invite,
  Member,
  NearMissReport,
  Site,
} from '../types';

export function HomeView({
  sites,
  members,
  invites,
  inspections,
  actions,
  schedules,
  accidents,
  nearMisses,
  auditEntries,
  onOpenSites,
  onOpenMembers,
  onOpenAudit,
  onOpenAccidents,
  onOpenNearMisses,
  onRunScheduled,
  onOpenInspections,
  onOpenActions,
  onOpenPtw,
  activePermitsCount = 0,
}: {
  sites: Site[];
  members: Member[];
  invites: Invite[];
  inspections: Inspection[];
  actions: CorrectiveAction[];
  schedules: InspectionSchedule[];
  accidents: AccidentReport[];
  nearMisses: NearMissReport[];
  auditEntries: AuditLogEntry[];
  onOpenSites: () => void;
  onOpenMembers: () => void;
  onOpenAudit: () => void;
  onOpenAccidents: (create?: boolean, accidentId?: string) => void;
  onOpenNearMisses: (create?: boolean) => void;
  onRunScheduled: (siteId: string, templateId: string, shift: InspectionShift) => void;
  onOpenInspections?: () => void;
  onOpenActions?: () => void;
  onOpenPtw?: () => void;
  activePermitsCount?: number;
}) {
  const { organization, member, locale, t } = useApp();
  const isManager = member?.role === 'manager';
  const isSupervisor = member?.role === 'supervisor';
  const isViewer = member?.role === 'viewer';
  const activeSitesCount = sites.filter((s) => s.status === 'active').length;
  const activeMembersCount = members.filter((m) => m.status === 'active').length;
  const openAccidents = accidents.filter((a) => a.status === 'open');
  const ForwardIcon = locale === 'ar' ? ChevronLeft : ChevronRight;
  const [tick, setTick] = useState<number>(Date.now());

  useEffect(() => {
    if (openAccidents.length === 0) return;
    const id = window.setInterval(() => setTick(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, [openAccidents.length]);

  const roleLabel =
    member?.role === 'manager'
      ? t.roleManager
      : member?.role === 'supervisor'
      ? t.roleSupervisor
      : t.roleViewer;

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

  // M4 Dashboard Metrics
  const thirtyDaysAgo = Date.now() - 30 * 86_400_000;
  const recentInspections = inspections.filter((i) => {
    const raw = i.completedAt ?? i.createdAt;
    if (raw && typeof raw === 'object' && 'toMillis' in raw && typeof (raw as { toMillis: () => number }).toMillis === 'function') {
      return (raw as { toMillis: () => number }).toMillis() >= thirtyDaysAgo;
    }
    return true;
  });
  const avgScore =
    recentInspections.length > 0
      ? Math.round(recentInspections.reduce((acc, i) => acc + i.scorePercent, 0) / recentInspections.length)
      : 0;
  const openActionsCount = actions.filter((a) => a.status === 'open' && !isActionOverdue(a)).length;
  const overdueActionsCount = actions.filter((a) => isActionOverdue(a)).length;

  const dueOrMissed = useMemo(() => {
    return evaluateSchedules(schedules, inspections)
      .filter((ev) => ev.state === 'missed' || ev.state === 'due')
      .sort((a, b) => (a.state === 'missed' ? 0 : 1) - (b.state === 'missed' ? 0 : 1));
  }, [inspections, schedules]);

  const toMillis = (val: unknown): number => {
    if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
      return (val as { toMillis: () => number }).toMillis();
    }
    if (val instanceof Date) return val.getTime();
    if (typeof val === 'string') {
      const p = Date.parse(val);
      return Number.isNaN(p) ? 0 : p;
    }
    return 0;
  };

  const liveActivity = useMemo(() => {
    type LiveItem = {
      id: string;
      kind: 'inspection' | 'accident' | 'nearMiss' | 'action';
      entityId: string;
      label: string;
      title: string;
      actor: string;
      site: string;
      at: unknown;
      ts: number;
      critical?: boolean;
    };
    const items: LiveItem[] = [];
    for (const i of inspections) {
      const ts = toMillis(i.completedAt ?? i.createdAt);
      const critical = i.criticalFailureCount > 0;
      items.push({
        id: `insp_${i.id}`,
        kind: 'inspection',
        entityId: i.id,
        label: critical
          ? t.liveEventInspectionCritical.replace('{count}', formatNumber(i.criticalFailureCount, locale))
          : t.liveEventInspection,
        title: `${i.templateTitle} (${formatNumber(i.scorePercent, locale)}%)`,
        actor: i.supervisorName,
        site: i.siteName,
        at: i.completedAt ?? i.createdAt,
        ts,
        critical,
      });
    }
    for (const acc of accidents) {
      items.push({
        id: `acc_${acc.id}`,
        kind: 'accident',
        entityId: acc.id,
        label: t.liveEventAccident,
        title: acc.injuredName,
        actor: acc.createdByName,
        site: acc.siteName,
        at: acc.createdAt ?? acc.occurredAt,
        ts: toMillis(acc.createdAt ?? acc.occurredAt),
        critical: true,
      });
    }
    for (const nm of nearMisses) {
      items.push({
        id: `nm_${nm.id}`,
        kind: 'nearMiss',
        entityId: nm.id,
        label: t.liveEventNearMiss,
        title: nm.description,
        actor: nm.createdByName,
        site: nm.siteName,
        at: nm.createdAt ?? nm.occurredAt,
        ts: toMillis(nm.createdAt ?? nm.occurredAt),
      });
    }
    for (const act of actions) {
      if (act.status === 'done') {
        items.push({
          id: `act_${act.id}`,
          kind: 'action',
          entityId: act.id,
          label: t.liveEventActionCompleted,
          title: act.title,
          actor: act.assigneeName || act.createdByName,
          site: act.siteName,
          at: act.completedAt ?? act.updatedAt,
          ts: toMillis(act.completedAt ?? act.updatedAt),
        });
      }
    }
    return items.sort((a, b) => b.ts - a.ts).slice(0, 10);
  }, [accidents, actions, inspections, locale, nearMisses, t]);

  if (isSupervisor) {
    const activeAssignedSites = sites.filter((s) => s.status === 'active');
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#1e2a2e] dark:text-[#edf2f0]">
            {t.homeGreeting}{locale === 'ar' ? '، ' : ', '}{member?.displayName}
          </h1>
          <p className="mt-1 text-sm text-[#546469] dark:text-[#95a6ab]">
            <span>{organization?.name}</span>
            <span className="mx-2 opacity-50" aria-hidden="true">·</span>
            <span>{roleLabel}</span>
          </p>
        </div>

        {/* Big primary field actions */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {onOpenInspections && (
            <button
              type="button"
              onClick={onOpenInspections}
              disabled={activeAssignedSites.length === 0}
              className="flex min-h-[64px] items-center justify-center gap-2.5 rounded-2xl bg-[#0f4c5c] px-4 py-3 text-base font-bold text-white shadow-sm transition-colors hover:bg-[#0b3a47] disabled:opacity-50 dark:bg-[#3f93a6] dark:text-[#0f1517]"
            >
              <Play className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{t.supQuickStartInspection}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenAccidents(true)}
            disabled={activeAssignedSites.length === 0}
            className="flex min-h-[64px] items-center justify-center gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-base font-bold text-red-800 transition-colors hover:bg-red-100 disabled:opacity-50 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
          >
            <AlertOctagon className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{t.supQuickReportAccident}</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenNearMisses(true)}
            disabled={activeAssignedSites.length === 0}
            className="flex min-h-[64px] items-center justify-center gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-base font-bold text-amber-900 transition-colors hover:bg-amber-100 disabled:opacity-50 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <ShieldAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{t.supQuickReportNearMiss}</span>
          </button>
          {onOpenPtw && (
            <button
              type="button"
              onClick={onOpenPtw}
              disabled={activeAssignedSites.length === 0}
              className="flex min-h-[64px] items-center justify-center gap-2.5 rounded-2xl border border-[#bfd5da] bg-[#eef5f7] px-4 py-3 text-base font-bold text-[#0f4c5c] transition-colors hover:bg-[#e2eef1] disabled:opacity-50 dark:border-[#2c4f59] dark:bg-[#14252b] dark:text-[#8fd3e2] sm:col-span-3"
            >
              <FileCheck2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{t.homeOpenPtw} ({formatNumber(activePermitsCount, locale)} {t.homePtwActiveLabel})</span>
            </button>
          )}
        </section>

        {/* Due & Missed tasks */}
        <section className="space-y-3 rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023]">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-[#0f4c5c] dark:text-[#66bccf]" aria-hidden="true" />
            <h2 className="text-sm font-bold text-[#1e2a2e] dark:text-[#edf2f0]">
              {t.dueInspectionsTitle} ({formatNumber(dueOrMissed.length, locale)})
            </h2>
          </div>
          {dueOrMissed.length === 0 ? (
            <p className="text-sm text-[#546469] dark:text-[#95a6ab]">{t.supNoTasksDue}</p>
          ) : (
            <div className="divide-y divide-[#e3eae8] dark:divide-[#243237]">
              {dueOrMissed.slice(0, 6).map(({ schedule, state }) => {
                const isMissed = state === 'missed';
                return (
                  <div key={schedule.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{schedule.templateTitle}</p>
                      <p className="flex items-center gap-2 text-xs text-[#546469] dark:text-[#95a6ab]">
                        <span>{schedule.siteName}</span>
                        <span aria-hidden="true">·</span>
                        <span className={`inline-flex items-center gap-1 font-semibold ${isMissed ? 'text-red-700 dark:text-red-300' : 'text-amber-700 dark:text-amber-300'}`}>
                          {isMissed ? <AlertOctagon className="h-3.5 w-3.5" aria-hidden="true" /> : <Clock className="h-3.5 w-3.5" aria-hidden="true" />}
                          {isMissed ? t.scheduleStateMissed : t.scheduleStateDue}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRunScheduled(schedule.siteId, schedule.templateId, schedule.shift)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#0f4c5c] px-4 text-xs font-bold text-white hover:bg-[#0b3a47] dark:bg-[#3f93a6] dark:text-[#0f1517]"
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.runNowButton}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Assigned Sites (read-only) */}
        <section className="space-y-2.5">
          <h2 className="text-sm font-bold text-[#1e2a2e] dark:text-[#edf2f0]">
            {t.supAssignedSitesTitle} ({formatNumber(activeAssignedSites.length, locale)})
          </h2>
          {activeAssignedSites.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#c7d2cf] bg-white p-5 text-center text-sm text-[#546469] dark:border-[#2e3d42] dark:bg-[#172023] dark:text-[#95a6ab]">
              {t.supAssignedSitesEmpty}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {activeAssignedSites.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center gap-3 rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023]"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e2eef1] text-[#0f4c5c] dark:bg-[#1e353b] dark:text-[#66bccf]">
                    <MapPin className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{s.name}</p>
                    <p className="truncate text-xs text-[#546469] dark:text-[#95a6ab]">{s.type}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Greeting Header */}
      <div>
        <h1 className="text-2xl font-bold text-[#1e2a2e] dark:text-[#edf2f0]">
          {t.homeGreeting}{locale === 'ar' ? '، ' : ', '}{member?.displayName}
        </h1>
        <p className="mt-1 text-sm text-[#546469] dark:text-[#95a6ab]">
          <span>{organization?.name}</span>
          <span className="mx-2 opacity-50" aria-hidden="true">·</span>
          <span>{organization?.wilaya}</span>
          <span className="mx-2 opacity-50" aria-hidden="true">·</span>
          <span>{roleLabel}</span>
        </p>
      </div>

      {/* Role Context Notice */}
      {isViewer && (
        <div className="flex items-start gap-3 rounded-2xl border border-[#bfd5da] bg-[#eef5f7] p-4 text-sm text-[#0f4c5c] dark:border-[#284750] dark:bg-[#14252b] dark:text-[#b6dce4]">
          <Info className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <p>{t.homeReadOnlyNotice}</p>
        </div>
      )}

      {/* Urgent 48-hour Accident Declaration Countdown (FIRST on Manager Home) */}
      {openAccidents.length > 0 && (() => {
        const severityText = (sev: AccidentReport['severity']) => {
          if (sev === 'death') return t.severityDeath;
          if (sev === 'over_24h') return t.severityOver24h;
          return t.severityNoStoppage;
        };
        const severityTone = (sev: AccidentReport['severity']) => {
          if (sev === 'death') return 'text-red-800 dark:text-red-300';
          if (sev === 'over_24h') return 'text-amber-800 dark:text-amber-300';
          return 'text-[#0f4c5c] dark:text-[#66bccf]';
        };
        return (
          <section
            role="alert"
            className="space-y-3 rounded-2xl border-2 border-red-400 bg-red-50/90 p-4 dark:border-red-800 dark:bg-red-950/40"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-red-900 dark:text-red-200">
                <AlertOctagon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <h2 className="text-sm font-bold">
                  {t.homeUrgentAccidentsTitle} ({formatNumber(openAccidents.length, locale)})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onOpenAccidents(false)}
                className="min-h-[36px] text-xs font-semibold text-red-900 underline dark:text-red-200"
              >
                {t.openAccidentsList}
              </button>
            </div>
            <div className="space-y-2">
              {openAccidents.slice(0, 5).map((acc) => {
                const cd = getDeclarationCountdown(acc.occurredAt, new Date(tick));
                const Icon = cd.overdue ? AlertOctagon : Clock;
                const prefix = cd.overdue ? t.declarationOverduePrefix : t.declarationRemainingPrefix;
                const cls = cd.overdue
                  ? 'text-red-800 dark:text-red-300'
                  : 'text-red-700 dark:text-red-200';
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => onOpenAccidents(false, acc.id)}
                    className="flex min-h-[56px] w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200/80 bg-white/95 px-3.5 py-2.5 text-start transition-colors hover:bg-white dark:border-red-900/60 dark:bg-[#172023]"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <p className="truncate text-sm font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{acc.injuredName}</p>
                        <span className={`text-xs font-bold ${severityTone(acc.severity)}`}>
                          {severityText(acc.severity)}
                        </span>
                      </div>
                      <p className="text-xs text-[#546469] dark:text-[#95a6ab]">
                        <span>{acc.createdByName}</span>
                        <span className="mx-1.5 opacity-50" aria-hidden="true">·</span>
                        <span>{acc.siteName}</span>
                        <span className="mx-1.5 opacity-50" aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{formatDateTime(acc.occurredAt, locale)}</span>
                      </p>
                    </div>
                    <span className={`inline-flex shrink-0 items-center gap-1 font-mono text-xs font-bold tabular-nums ${cls}`}>
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {prefix} {cd.hours}{t.hoursShort} {cd.minutes}{t.minutesShort}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-red-900/90 dark:text-red-200/80">
              {t.declarationRuleNote}
            </p>
          </section>
        );
      })()}

      {/* Due & Missed Scheduled Inspections */}
      {dueOrMissed.length > 0 && (
        <section className="space-y-3 rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023]">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-[#0f4c5c] dark:text-[#66bccf]" aria-hidden="true" />
            <h2 className="text-sm font-bold text-[#1e2a2e] dark:text-[#edf2f0]">
              {t.dueInspectionsTitle} ({formatNumber(dueOrMissed.length, locale)})
            </h2>
          </div>
          <div className="divide-y divide-[#e3eae8] dark:divide-[#243237]">
            {dueOrMissed.slice(0, 5).map(({ schedule, state }) => {
              const isMissed = state === 'missed';
              return (
                <div key={schedule.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{schedule.templateTitle}</p>
                    <p className="flex items-center gap-2 text-xs text-[#546469] dark:text-[#95a6ab]">
                      <span>{schedule.siteName}</span>
                      <span aria-hidden="true">·</span>
                      <span className={`inline-flex items-center gap-1 font-semibold ${isMissed ? 'text-red-700 dark:text-red-300' : 'text-amber-700 dark:text-amber-300'}`}>
                        {isMissed ? <AlertOctagon className="h-3.5 w-3.5" aria-hidden="true" /> : <Clock className="h-3.5 w-3.5" aria-hidden="true" />}
                        {isMissed ? t.scheduleStateMissed : t.scheduleStateDue}
                      </span>
                    </p>
                  </div>
                  {!isViewer && (
                    <button
                      type="button"
                      onClick={() => onRunScheduled(schedule.siteId, schedule.templateId, schedule.shift)}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#0f4c5c] px-3.5 text-xs font-bold text-white hover:bg-[#0b3a47] dark:bg-[#3f93a6] dark:text-[#0f1517]"
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.runNowButton}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Quick Incident Report Shortcuts (non-viewers) */}
      {!isViewer && activeSitesCount > 0 && (
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => onOpenAccidents(true)}
            className="flex min-h-[60px] items-center justify-between gap-3 rounded-2xl border border-[#d6dedc] bg-white px-4 py-3 text-start transition-colors hover:bg-[#f9fbfa] dark:border-[#273438] dark:bg-[#172023] dark:hover:bg-[#1c282c]"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300">
                <AlertOctagon className="h-5 w-5" aria-hidden="true" />
              </div>
              <span className="text-sm font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{t.homeQuickAccident}</span>
            </div>
            <ForwardIcon className="h-4 w-4 shrink-0 text-[#546469]" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onOpenNearMisses(true)}
            className="flex min-h-[60px] items-center justify-between gap-3 rounded-2xl border border-[#d6dedc] bg-white px-4 py-3 text-start transition-colors hover:bg-[#f9fbfa] dark:border-[#273438] dark:bg-[#172023] dark:hover:bg-[#1c282c]"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                <ShieldAlert className="h-5 w-5" aria-hidden="true" />
              </div>
              <span className="text-sm font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{t.homeQuickNearMiss}</span>
            </div>
            <ForwardIcon className="h-4 w-4 shrink-0 text-[#546469]" aria-hidden="true" />
          </button>
          {onOpenPtw && (
            <button
              type="button"
              onClick={onOpenPtw}
              className="flex min-h-[60px] items-center justify-between gap-3 rounded-2xl border border-[#bfd5da] bg-[#eef5f7] px-4 py-3 text-start transition-colors hover:bg-[#e2eef1] dark:border-[#2c4f59] dark:bg-[#14252b] dark:hover:bg-[#1b3139] sm:col-span-2"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#0f4c5c] dark:bg-[#0f1517] dark:text-[#66bccf]">
                  <FileCheck2 className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <span className="text-sm font-bold text-[#0f4c5c] dark:text-[#8fd3e2]">{t.homeOpenPtw}</span>
                  <p className="text-xs text-[#546469] dark:text-[#95a6ab]">
                    {t.homePtwActiveLabel}: <strong className="font-mono tabular-nums">{formatNumber(activePermitsCount, locale)}</strong>
                  </p>
                </div>
              </div>
              <ForwardIcon className="h-4 w-4 shrink-0 text-[#0f4c5c] dark:text-[#66bccf]" aria-hidden="true" />
            </button>
          )}
        </section>
      )}

      {/* Safety & Operations KPIs */}
      <section aria-label={t.homeOrgSummary} className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023]">
          <p className="text-xs font-medium text-[#546469] dark:text-[#95a6ab]">{t.homeSitesCount}</p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-[#0f4c5c] dark:text-[#66bccf]">
            {formatNumber(activeSitesCount, locale)}
          </p>
        </div>

        <div className="rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023]">
          <p className="text-xs font-medium text-[#546469] dark:text-[#95a6ab]">{t.homeKpiInspections30d}</p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-[#1e2a2e] dark:text-[#edf2f0]">
            {formatNumber(recentInspections.length, locale)}
          </p>
        </div>

        <div className="rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023]">
          <p className="text-xs font-medium text-[#546469] dark:text-[#95a6ab]">{t.homeKpiAvgScore}</p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-[#0f4c5c] dark:text-[#66bccf]">
            {recentInspections.length > 0 ? `${formatNumber(avgScore, locale)}%` : '—'}
          </p>
        </div>

        <div className="rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023]">
          <p className="text-xs font-medium text-[#546469] dark:text-[#95a6ab]">{t.homeKpiOpenActions}</p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-300">
            {formatNumber(openActionsCount, locale)}
          </p>
        </div>

        <div className="rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023]">
          <p className="text-xs font-medium text-[#546469] dark:text-[#95a6ab]">{t.homeKpiOverdueActions}</p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-red-700 dark:text-red-300">
            {formatNumber(overdueActionsCount, locale)}
          </p>
        </div>

        <div className="rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023]">
          <p className="text-xs font-medium text-[#546469] dark:text-[#95a6ab]">{t.homeKpiNearMisses}</p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-[#1e2a2e] dark:text-[#edf2f0]">
            {formatNumber(nearMisses.length, locale)}
          </p>
        </div>
      </section>

      {/* Primary Quick Management Shortcuts */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={onOpenSites}
          className="flex min-h-[72px] items-center justify-between gap-4 rounded-2xl border border-[#d6dedc] bg-white p-4 text-start transition-colors hover:bg-[#f9fbfa] dark:border-[#273438] dark:bg-[#172023] dark:hover:bg-[#1c282c]"
        >
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#e2eef1] text-[#0f4c5c] dark:bg-[#1e353b] dark:text-[#66bccf]">
              <MapPin className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-base font-semibold text-[#1e2a2e] dark:text-[#edf2f0]">{t.homeManageSites}</p>
              <p className="text-xs text-[#546469] dark:text-[#95a6ab]">{t.sitesSubtitle}</p>
            </div>
          </div>
          <ForwardIcon className="h-5 w-5 shrink-0 text-[#546469]" aria-hidden="true" />
        </button>

        {isManager && (
          <button
            type="button"
            onClick={onOpenMembers}
            className="flex min-h-[72px] items-center justify-between gap-4 rounded-2xl border border-[#d6dedc] bg-white p-4 text-start transition-colors hover:bg-[#f9fbfa] dark:border-[#273438] dark:bg-[#172023] dark:hover:bg-[#1c282c]"
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#e2eef1] text-[#0f4c5c] dark:bg-[#1e353b] dark:text-[#66bccf]">
                <Users className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-base font-semibold text-[#1e2a2e] dark:text-[#edf2f0]">{t.homeManageMembers}</p>
                <p className="text-xs text-[#546469] dark:text-[#95a6ab]">
                  {formatNumber(activeMembersCount, locale)} · {t.homeInvitesCount}: {formatNumber(invites.length, locale)}
                </p>
              </div>
            </div>
            <ForwardIcon className="h-5 w-5 shrink-0 text-[#546469]" aria-hidden="true" />
          </button>
        )}
      </section>

      {/* Live Activity Feed (managers only) */}
      {isManager && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#1e2a2e] dark:text-[#edf2f0]">
              {t.liveActivityTitle}
            </h2>
            {auditEntries.length > 0 && (
              <button
                type="button"
                onClick={onOpenAudit}
                className="min-h-[40px] text-xs font-semibold text-[#0f4c5c] hover:underline dark:text-[#66bccf]"
              >
                {t.auditLogTitle}
              </button>
            )}
          </div>

          {liveActivity.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#c7d2cf] bg-white p-6 text-center text-sm text-[#546469] dark:border-[#2e3d42] dark:bg-[#172023] dark:text-[#95a6ab]">
              {t.liveActivityEmpty}
            </div>
          ) : (
            <div className="divide-y divide-[#e3eae8] overflow-hidden rounded-2xl border border-[#d6dedc] bg-white dark:divide-[#243237] dark:border-[#273438] dark:bg-[#172023]">
              {liveActivity.map((item) => {
                const iconWrap =
                  item.kind === 'accident'
                    ? 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                    : item.kind === 'nearMiss'
                    ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    : item.kind === 'action'
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : item.critical
                    ? 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                    : 'bg-[#e2eef1] text-[#0f4c5c] dark:bg-[#1e353b] dark:text-[#66bccf]';
                const Icon =
                  item.kind === 'accident'
                    ? AlertOctagon
                    : item.kind === 'nearMiss'
                    ? ShieldAlert
                    : item.kind === 'action'
                    ? CheckCircle2
                    : ClipboardCheck;
                const onOpen = () => {
                  if (item.kind === 'accident') onOpenAccidents(false, item.entityId);
                  else if (item.kind === 'nearMiss') onOpenNearMisses(false);
                  else if (item.kind === 'action') onOpenActions?.();
                  else onOpenInspections?.();
                };
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={onOpen}
                    className="flex min-h-[60px] w-full items-center gap-3 p-3.5 text-start transition-colors hover:bg-[#f9fbfa] dark:hover:bg-[#1c282c]"
                  >
                    <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconWrap}`}>
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-[#1e2a2e] dark:text-[#edf2f0]">
                        {item.label}
                      </p>
                      <p className="truncate text-xs text-[#546469] dark:text-[#95a6ab]">
                        {item.title}
                      </p>
                      <p className="truncate text-[11px] text-[#546469] dark:text-[#95a6ab]">
                        {item.actor} · {item.site}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-[#546469] tabular-nums dark:text-[#95a6ab]">
                      {formatDateTime(item.at, locale)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Recent Audit Activity (managers only) */}
      {isManager && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{t.homeRecentActivity}</h2>
            {auditEntries.length > 0 && (
              <button
                type="button"
                onClick={onOpenAudit}
                className="min-h-[40px] text-xs font-semibold text-[#0f4c5c] hover:underline dark:text-[#66bccf]"
              >
                {t.auditLogTitle}
              </button>
            )}
          </div>

          {auditEntries.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#c7d2cf] bg-white p-6 text-center text-sm text-[#546469] dark:border-[#2e3d42] dark:bg-[#172023] dark:text-[#95a6ab]">
              {t.homeNoActivity}
            </div>
          ) : (
            <div className="divide-y divide-[#e3eae8] overflow-hidden rounded-2xl border border-[#d6dedc] bg-white dark:divide-[#243237] dark:border-[#273438] dark:bg-[#172023]">
              {auditEntries.slice(0, 5).map((entry) => (
                <div key={entry.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#1e2a2e] dark:text-[#edf2f0]">
                      {actionLabel(entry.action)}
                    </p>
                    <p className="truncate text-xs text-[#546469] dark:text-[#95a6ab]">
                      {entry.summary}
                    </p>
                  </div>
                  <span className="font-mono text-xs text-[#546469] tabular-nums dark:text-[#95a6ab]">
                    {formatDateTime(entry.createdAt, locale)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
