import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckSquare,
  ClipboardCheck,
  FileCheck2,
  Home,
  MoreHorizontal,
  RefreshCw,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getFriendlyErrorMessage, getTechnicalErrorCode } from '../lib/firebase';
import { subscribeAccidents, subscribeNearMisses } from '../services/incidentService';
import { loadActions, loadInspections } from '../services/inspectionService';
import { subscribeNotifications } from '../services/notificationService';
import { loadAuditLog, loadMembers, loadOrgInvites, loadSites } from '../services/orgService';
import { getEffectivePermitStatus } from '../services/ptwRules';
import { subscribePermits } from '../services/ptwService';
import { loadSchedules } from '../services/scheduleService';
import { loadTemplates } from '../services/templateService';
import type {
  AccidentReport,
  AppNotification,
  AppTab,
  AuditLogEntry,
  ChecklistTemplate,
  CorrectiveAction,
  Inspection,
  InspectionSchedule,
  InspectionShift,
  Invite,
  Member,
  NearMissReport,
  Permit,
  Site,
} from '../types';
import { AccidentsView } from './AccidentsView';
import { ActionsView } from './ActionsView';
import { AuditLogView } from './AuditLogView';
import { BrandMark } from './BrandMark';
import { HomeView } from './HomeView';
import { IncidentsHub, type IncidentsSubTab } from './IncidentsHub';
import { InspectionsTab } from './InspectionsTab';
import { MembersView } from './MembersView';
import { MoreView } from './MoreView';
import { NearMissView } from './NearMissView';
import { NotificationsBell } from './NotificationsBell';
import { OfflineIndicator } from './PWAControls';
import { PtwHub } from './ptw/PtwHub';
import { SitesView } from './SitesView';

type SubView = 'none' | 'sites' | 'members' | 'audit' | 'accidents' | 'nearMisses';

export function AppShell() {
  const { organization, member, locale, t, notify } = useApp();
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [subView, setSubView] = useState<SubView>('none');
  const [supCreateIncident, setSupCreateIncident] = useState(false);
  const [supSelectedAccidentId, setSupSelectedAccidentId] = useState<string | null>(null);

  const [sites, setSites] = useState<Site[]>([]);
  const [templates, setTemplates] = useState<ChecklistTemplate[]>([]);
  const [inspections, setInspections] = useState<Inspection[]>([]);
  const [actions, setActions] = useState<CorrectiveAction[]>([]);
  const [schedules, setSchedules] = useState<InspectionSchedule[]>([]);
  const [accidents, setAccidents] = useState<AccidentReport[]>([]);
  const [nearMisses, setNearMisses] = useState<NearMissReport[]>([]);
  const [permits, setPermits] = useState<Permit[]>([]);
  const [selectedPermitId, setSelectedPermitId] = useState<string | null>(null);
  const [incidentsNav, setIncidentsNav] = useState<{
    key: number;
    tab: IncidentsSubTab;
    create: boolean;
    accidentId: string | null;
  }>({
    key: 0,
    tab: 'stats',
    create: false,
    accidentId: null,
  });
  const [runnerPrefill, setRunnerPrefill] = useState<{
    key: number;
    siteId: string;
    templateId: string;
    shift: InspectionShift;
  } | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [auditEntries, setAuditEntries] = useState<AuditLogEntry[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [listenerErrors, setListenerErrors] = useState<Record<string, { message: string; code: string }>>({});
  const [listenerRetryKey, setListenerRetryKey] = useState(0);
  const [loadingData, setLoadingData] = useState(true);

  const isManager = member?.role === 'manager';
  const isSupervisor = member?.role === 'supervisor';
  const siteIdsKey = (member?.siteIds ?? []).slice().sort().join(',');

  const reloadSites = useCallback(async () => {
    if (!organization || !member) return;
    try {
      setSites(await loadSites(organization.id, member));
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    }
  }, [locale, member, notify, organization]);

  const reloadWorkflowData = useCallback(async () => {
    if (!organization || !member) return;
    try {
      const [tpls, schs, insps, acts] = await Promise.all([
        loadTemplates(organization.id, member),
        loadSchedules(organization.id, member, 80),
        loadInspections(organization.id, member, 80),
        loadActions(organization.id, member, 80),
      ]);
      setTemplates(tpls);
      setSchedules(schs);
      setInspections(insps);
      setActions(acts);
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    }
  }, [locale, member, notify, organization]);

  const reloadManagerData = useCallback(async () => {
    if (!organization || !isManager) {
      setMembers([]);
      setInvites([]);
      setAuditEntries([]);
      return;
    }
    try {
      const [m, inv, logs] = await Promise.all([
        loadMembers(organization.id),
        loadOrgInvites(organization.id),
        loadAuditLog(organization.id, 40),
      ]);
      setMembers(m);
      setInvites(inv);
      setAuditEntries(logs);
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    }
  }, [isManager, locale, notify, organization]);

  const reloadAll = useCallback(async () => {
    if (!organization || !member) return;
    setLoadingData(true);
    try {
      await Promise.all([
        reloadSites(),
        reloadWorkflowData(),
        isManager ? reloadManagerData() : Promise.resolve(),
      ]);
    } finally {
      setLoadingData(false);
    }
  }, [isManager, member, organization, reloadManagerData, reloadSites, reloadWorkflowData]);

  useEffect(() => {
    void reloadAll();
  }, [reloadAll]);

  // Real-time Firestore listeners (onSnapshot) for accidents, near misses, and notifications
  useEffect(() => {
    if (!organization || !member) {
      setInspections([]);
      setActions([]);
      setAccidents([]);
      setNearMisses([]);
      setPermits([]);
      setNotifications([]);
      setListenerErrors({});
      return;
    }

    setListenerErrors({});
    const clearErr = (key: string) => {
      setListenerErrors((prev) => {
        if (!(key in prev)) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
    };
    const recordErr = (key: string, err: unknown) => {
      const code = getTechnicalErrorCode(err) ?? 'unknown';
      const message = getFriendlyErrorMessage(err, locale);
      setListenerErrors((prev) => ({ ...prev, [key]: { message, code } }));
    };

    const unsubAccidents = subscribeAccidents(
      organization.id,
      member,
      80,
      (items) => {
        clearErr('accidents');
        setAccidents(items);
      },
      (err) => recordErr('accidents', err)
    );

    const unsubNearMisses = subscribeNearMisses(
      organization.id,
      member,
      80,
      (items) => {
        clearErr('nearMisses');
        setNearMisses(items);
      },
      (err) => recordErr('nearMisses', err)
    );

    const unsubPermits = subscribePermits(
      organization.id,
      member,
      80,
      (items) => {
        clearErr('permits');
        setPermits(items);
      },
      (err) => recordErr('permits', err)
    );

    const unsubNotifications = subscribeNotifications(
      organization.id,
      member,
      80,
      (items, meta) => {
        clearErr('notifications');
        setNotifications(items);
        if (!meta.isInitial && meta.newItems.length > 0) {
          const latest = meta.newItems[0];
          const template =
            latest.type === 'accident.created'
              ? t.notifToastAccident
              : latest.type === 'near_miss.created'
              ? t.notifToastNearMiss
              : latest.type === 'inspection.critical_failure'
              ? t.notifToastCritical
              : latest.type.startsWith('ptw.')
              ? t.notifToastPtw
              : '';
          if (template) {
            notify(
              latest.priority === 'high' ? 'error' : 'info',
              template
                .replace('{actor}', latest.actorName)
                .replace('{site}', latest.siteName || '—')
            );
          }
        }
      },
      (err) => recordErr('notifications', err)
    );

    return () => {
      unsubAccidents();
      unsubNearMisses();
      unsubPermits();
      unsubNotifications();
    };
    // Re-subscribe when org, user, role, or assigned sites change (or manual retry).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [organization?.id, member?.uid, member?.role, siteIdsKey, listenerRetryKey]);

  useEffect(() => {
    const handleOnline = () => {
      notify('success', t.backOnlineToast);
      void reloadAll();
      setListenerRetryKey((k) => k + 1);
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [notify, reloadAll, t.backOnlineToast]);

  const navigateTab = (tab: AppTab) => {
    if (isSupervisor && tab === 'reports') return;
    setActiveTab(tab);
    setSubView('none');
  };

  const handleOpenNotification = (notif: AppNotification) => {
    switch (notif.entityType) {
      case 'accident':
        if (isSupervisor) {
          setSupCreateIncident(false);
          setSupSelectedAccidentId(notif.entityId);
          setSubView('accidents');
        } else {
          setIncidentsNav((prev) => ({
            key: prev.key + 1,
            tab: 'accidents',
            create: false,
            accidentId: notif.entityId,
          }));
          navigateTab('reports');
        }
        break;
      case 'nearMiss':
        if (isSupervisor) {
          setSupCreateIncident(false);
          setSubView('nearMisses');
        } else {
          setIncidentsNav((prev) => ({ key: prev.key + 1, tab: 'nearMisses', create: false, accidentId: null }));
          navigateTab('reports');
        }
        break;
      case 'inspection':
        navigateTab('inspections');
        break;
      case 'action':
        navigateTab('actions');
        break;
      case 'member':
        if (isManager) {
          setSubView('members');
        } else {
          navigateTab('home');
        }
        break;
      case 'permit':
        setSelectedPermitId(notif.entityId);
        navigateTab('ptw');
        break;
    }
  };

  const listenerErrorKeys = Object.keys(listenerErrors);
  const collectionLabel = (key: string): string => {
    switch (key) {
      case 'accidents': return t.colAccidents;
      case 'nearMisses': return t.colNearMisses;
      case 'permits': return t.colPermits;
      case 'notifications': return t.colNotifications;
      default: return key;
    }
  };

  const activePermitsCount = permits.filter((p) => getEffectivePermitStatus(p) === 'active').length;

  const allTabs: Array<{ id: AppTab; label: string; icon: typeof Home }> = [
    { id: 'home', label: t.tabHome, icon: Home },
    { id: 'inspections', label: t.tabInspections, icon: ClipboardCheck },
    { id: 'actions', label: t.tabActions, icon: CheckSquare },
    { id: 'ptw', label: t.tabPtw, icon: FileCheck2 },
    { id: 'reports', label: t.tabReports, icon: BarChart3 },
    { id: 'more', label: t.tabMore, icon: MoreHorizontal },
  ];
  const tabs = isSupervisor ? allTabs.filter((tab) => tab.id !== 'reports') : allTabs;
  const mobileTabs = isSupervisor ? tabs : allTabs.filter((tab) => tab.id !== 'ptw');

  const renderContent = () => {
    if (subView === 'accidents') {
      return (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => {
              setSubView('none');
              setSupCreateIncident(false);
            }}
            className="min-h-[44px] rounded-xl border border-[#d6dedc] bg-white px-4 text-sm font-semibold text-[#0f4c5c] hover:bg-[#eef5f7] dark:border-[#273438] dark:bg-[#172023] dark:text-[#66bccf]"
          >
            {t.back}
          </button>
          <AccidentsView
            accidents={accidents}
            sites={sites}
            loading={loadingData}
            startInCreate={supCreateIncident}
            onClearStartInCreate={() => setSupCreateIncident(false)}
            initialAccidentId={supSelectedAccidentId}
            onConsumeInitialAccident={() => setSupSelectedAccidentId(null)}
            onChanged={reloadWorkflowData}
          />
        </div>
      );
    }
    if (subView === 'nearMisses') {
      return (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => {
              setSubView('none');
              setSupCreateIncident(false);
            }}
            className="min-h-[44px] rounded-xl border border-[#d6dedc] bg-white px-4 text-sm font-semibold text-[#0f4c5c] hover:bg-[#eef5f7] dark:border-[#273438] dark:bg-[#172023] dark:text-[#66bccf]"
          >
            {t.back}
          </button>
          <NearMissView
            nearMisses={nearMisses}
            sites={sites}
            loading={loadingData}
            startInCreate={supCreateIncident}
            onClearStartInCreate={() => setSupCreateIncident(false)}
            onChanged={reloadWorkflowData}
          />
        </div>
      );
    }
    if (subView === 'sites' && !isSupervisor) {
      return (
        <SitesView
          sites={sites}
          loading={loadingData}
          onBack={() => setSubView('none')}
          onSitesChanged={async () => {
            await reloadSites();
            if (isManager) await reloadManagerData();
          }}
        />
      );
    }
    if (subView === 'members' && isManager) {
      return (
        <MembersView
          members={members}
          invites={invites}
          sites={sites}
          loading={loadingData}
          onBack={() => setSubView('none')}
          onChanged={reloadManagerData}
        />
      );
    }
    if (subView === 'audit' && isManager) {
      return (
        <AuditLogView
          entries={auditEntries}
          loading={loadingData}
          onBack={() => setSubView('none')}
        />
      );
    }

    switch (activeTab) {
      case 'home':
        return (
          <HomeView
            sites={sites}
            members={members}
            invites={invites}
            inspections={inspections}
            actions={actions}
            schedules={schedules}
            accidents={accidents}
            nearMisses={nearMisses}
            auditEntries={auditEntries}
            onOpenSites={() => setSubView('sites')}
            onOpenMembers={() => setSubView('members')}
            onOpenAudit={() => setSubView('audit')}
            onOpenAccidents={(create = false, accidentId) => {
              if (isSupervisor) {
                setSupCreateIncident(create);
                setSupSelectedAccidentId(accidentId ?? null);
                setSubView('accidents');
              } else {
                setIncidentsNav((prev) => ({
                  key: prev.key + 1,
                  tab: 'accidents',
                  create,
                  accidentId: accidentId ?? null,
                }));
                navigateTab('reports');
              }
            }}
            onOpenNearMisses={(create = false) => {
              if (isSupervisor) {
                setSupCreateIncident(create);
                setSubView('nearMisses');
              } else {
                setIncidentsNav((prev) => ({ key: prev.key + 1, tab: 'nearMisses', create, accidentId: null }));
                navigateTab('reports');
              }
            }}
            onRunScheduled={(siteId, templateId, shift) => {
              setRunnerPrefill({ key: Date.now(), siteId, templateId, shift });
              navigateTab('inspections');
            }}
            onOpenInspections={() => navigateTab('inspections')}
            onOpenActions={() => navigateTab('actions')}
            onOpenPtw={() => navigateTab('ptw')}
            activePermitsCount={activePermitsCount}
          />
        );
      case 'inspections':
        return (
          <InspectionsTab
            sites={sites}
            templates={templates}
            inspections={inspections}
            schedules={schedules}
            members={members}
            loading={loadingData}
            prefill={runnerPrefill}
            onClearPrefill={() => setRunnerPrefill(null)}
            onReload={async () => {
              await reloadWorkflowData();
              if (isManager) await reloadManagerData();
            }}
          />
        );
      case 'actions':
        return (
          <ActionsView
            actions={actions}
            sites={sites}
            members={members}
            loading={loadingData}
            onChanged={async () => {
              await reloadWorkflowData();
              if (isManager) await reloadManagerData();
            }}
          />
        );
      case 'reports':
        if (isSupervisor) {
          return (
            <HomeView
              sites={sites}
              members={members}
              invites={invites}
              inspections={inspections}
              actions={actions}
              schedules={schedules}
              accidents={accidents}
              nearMisses={nearMisses}
              auditEntries={auditEntries}
              onOpenSites={() => setSubView('sites')}
              onOpenMembers={() => setSubView('members')}
              onOpenAudit={() => setSubView('audit')}
              onOpenAccidents={(create = false, accidentId) => {
                setSupCreateIncident(create);
                setSupSelectedAccidentId(accidentId ?? null);
                setSubView('accidents');
              }}
              onOpenNearMisses={(create = false) => {
                setSupCreateIncident(create);
                setSubView('nearMisses');
              }}
              onRunScheduled={(siteId, templateId, shift) => {
                setRunnerPrefill({ key: Date.now(), siteId, templateId, shift });
                navigateTab('inspections');
              }}
              onOpenInspections={() => navigateTab('inspections')}
            />
          );
        }
        return (
          <IncidentsHub
            key={incidentsNav.key}
            accidents={accidents}
            nearMisses={nearMisses}
            inspections={inspections}
            actions={actions}
            sites={sites}
            loading={loadingData}
            initialSubTab={incidentsNav.tab}
            initialCreate={incidentsNav.create}
            initialAccidentId={incidentsNav.accidentId}
            onConsumeInitial={() => setIncidentsNav((prev) => ({ ...prev, create: false, accidentId: null }))}
            onChanged={async () => {
              await reloadWorkflowData();
              if (isManager) await reloadManagerData();
            }}
          />
        );
      case 'ptw':
        return (
          <PtwHub
            permits={permits}
            sites={sites}
            members={members}
            initialPermitId={selectedPermitId}
            onConsumeInitialPermit={() => setSelectedPermitId(null)}
            onChanged={() => {
              if (isManager) void reloadManagerData();
            }}
          />
        );
      case 'more':
        return (
          <MoreView
            sites={sites}
            onOpenSites={() => setSubView('sites')}
            onOpenMembers={() => setSubView('members')}
            onOpenAudit={() => setSubView('audit')}
            onOpenPtw={() => navigateTab('ptw')}
          />
        );
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#f4f6f5] text-[#1e2a2e] dark:bg-[#0f1517] dark:text-[#edf2f0] lg:flex-row">
      {/* Desktop Side Rail */}
      <aside className="no-print hidden w-64 shrink-0 flex-col border-e border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#131b1e] lg:sticky lg:top-0 lg:flex lg:h-screen">
        <div className="flex items-center gap-3 px-2 py-2">
          <BrandMark size={34} />
          <span className="truncate text-lg font-bold text-[#0f4c5c] dark:text-[#edf2f0]">
            {t.appName}
          </span>
        </div>

        <nav className="mt-4 flex flex-1 flex-col gap-1" aria-label={t.appName}>
          <div className="mb-2">
            <NotificationsBell
              notifications={notifications}
              errorText={listenerErrors.notifications ? t.notifLoadError : null}
              errorCode={listenerErrors.notifications?.code ?? null}
              onSelectNotification={handleOpenNotification}
            />
          </div>
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id && subView === 'none';
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => navigateTab(tab.id)}
                className={`flex min-h-[48px] items-center gap-3 rounded-xl px-3.5 text-sm font-semibold transition-colors ${
                  active
                    ? 'bg-[#e2eef1] text-[#0f4c5c] dark:bg-[#1e353b] dark:text-[#8fd3e2]'
                    : 'text-[#546469] hover:bg-[#f4f6f5] hover:text-[#1e2a2e] dark:text-[#95a6ab] dark:hover:bg-[#1b262a] dark:hover:text-[#edf2f0]'
                }`}
              >
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#e3eae8] pt-3 dark:border-[#243237]">
          <p className="truncate px-2 text-xs font-medium text-[#1e2a2e] dark:text-[#edf2f0]">
            {organization?.name}
          </p>
          <p className="truncate px-2 text-xs text-[#546469] dark:text-[#95a6ab]">
            {member?.displayName}
          </p>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print pt-safe sticky top-0 z-30 flex h-[56px] items-center justify-between gap-2 border-b border-[#d6dedc] bg-white/95 px-4 backdrop-blur-md dark:border-[#273438] dark:bg-[#131b1e]/95 lg:hidden">
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandMark size={28} />
            <span className="truncate text-base font-bold text-[#0f4c5c] dark:text-[#edf2f0]">
              {t.appName}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden max-w-[120px] truncate text-xs font-medium text-[#546469] dark:text-[#95a6ab] sm:inline">
              {organization?.name}
            </span>
            <NotificationsBell
              notifications={notifications}
              errorText={listenerErrors.notifications ? t.notifLoadError : null}
              errorCode={listenerErrors.notifications?.code ?? null}
              onSelectNotification={handleOpenNotification}
              compact
            />
          </div>
        </header>

        <OfflineIndicator locale={locale} />

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-24 pt-5 lg:px-8 lg:pb-10 lg:pt-8">
          {listenerErrorKeys.length > 0 && (
            <div
              role="alert"
              className="no-print mb-4 flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200"
            >
              <div className="flex min-w-0 flex-1 items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                <div className="min-w-0 space-y-1">
                  <p className="font-bold">{t.liveSyncErrorTitle}</p>
                  <p className="text-xs">
                    {t.liveSyncCollections.replace(
                      '{list}',
                      listenerErrorKeys.map(collectionLabel).join(locale === 'ar' ? '، ' : ', ')
                    )}
                  </p>
                  <p className="text-xs opacity-90">{listenerErrors[listenerErrorKeys[0]].message}</p>
                  <p dir="ltr" className="font-mono text-[11px] opacity-90">
                    <span className="font-bold">{t.diagCodeLabel}:</span>{' '}
                    {listenerErrorKeys.map((k) => `${k}=${listenerErrors[k].code}`).join(' · ')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setListenerRetryKey((k) => k + 1)}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-red-300 bg-white px-3 text-xs font-semibold text-red-800 hover:bg-red-100 dark:border-red-800 dark:bg-red-950 dark:text-red-200"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.liveSyncRetryBtn}</span>
              </button>
            </div>
          )}
          {renderContent()}
        </main>
      </div>

      {/* Mobile Fixed Bottom Tab Bar */}
      <nav
        aria-label={t.appName}
        className={`no-print pb-safe fixed bottom-0 left-0 right-0 z-40 grid h-16 items-center border-t border-[#d6dedc] bg-white/95 backdrop-blur-md dark:border-[#273438] dark:bg-[#131b1e]/95 lg:hidden ${
          mobileTabs.length === 4 ? 'grid-cols-4' : 'grid-cols-5'
        }`}
      >
        {mobileTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id && subView === 'none';
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => navigateTab(tab.id)}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors ${
                active
                  ? 'text-[#0f4c5c] dark:text-[#66bccf]'
                  : 'text-[#546469] dark:text-[#95a6ab]'
              }`}
            >
              <Icon className="h-5 w-5" strokeWidth={active ? 2.4 : 1.9} aria-hidden="true" />
              <span className="whitespace-nowrap text-[11px] font-semibold leading-none">
                {tab.label}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
