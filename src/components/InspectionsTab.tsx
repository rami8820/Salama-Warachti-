import { useState } from 'react';
import { AlertTriangle, ClipboardCheck, Printer } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatDateTime } from '../i18n/translations';
import type {
  ChecklistTemplate,
  Inspection,
  InspectionSchedule,
  InspectionShift,
  Member,
  Site,
} from '../types';
import { InspectionReportView } from './InspectionReportView';
import { InspectionRunner } from './InspectionRunner';
import { SchedulesView } from './SchedulesView';
import { TemplatesView } from './TemplatesView';

export function InspectionsTab({
  sites,
  templates,
  inspections,
  schedules,
  members,
  loading,
  prefill,
  onClearPrefill,
  onReload,
}: {
  sites: Site[];
  templates: ChecklistTemplate[];
  inspections: Inspection[];
  schedules: InspectionSchedule[];
  members: Member[];
  loading: boolean;
  prefill?: { key: number; siteId: string; templateId: string; shift: InspectionShift } | null;
  onClearPrefill?: () => void;
  onReload: () => Promise<void>;
}) {
  const { member, locale, t } = useApp();
  const isViewer = member?.role === 'viewer';
  const [subTab, setSubTab] = useState<'run' | 'schedules' | 'templates' | 'history'>(
    isViewer ? 'history' : 'run'
  );
  const [runnerPrefill, setRunnerPrefill] = useState<{
    key: number;
    siteId: string;
    templateId: string;
    shift: InspectionShift;
  } | null>(prefill ?? null);
  const [viewingReport, setViewingReport] = useState<Inspection | null>(null);

  const activePrefill = prefill ?? runnerPrefill;

  const shiftLabel = (shift: Inspection['shift']) =>
    shift === 'morning' ? t.shiftMorning : shift === 'evening' ? t.shiftEvening : t.shiftNight;

  if (viewingReport) {
    return (
      <InspectionReportView
        inspection={viewingReport}
        onBack={() => setViewingReport(null)}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{t.inspectionsTitle}</h1>
      </div>

      {/* Sub-navigation segmented bar */}
      <div className="flex flex-wrap gap-1 rounded-xl bg-[#e6ecea] p-1 dark:bg-[#172023]">
        {!isViewer && (
          <button
            type="button"
            onClick={() => setSubTab('run')}
            className={`min-h-[44px] rounded-lg px-3.5 text-sm font-semibold transition-colors ${
              subTab === 'run'
                ? 'bg-white text-[#0f4c5c] shadow-sm dark:bg-[#243237] dark:text-[#edf2f0]'
                : 'text-[#546469] dark:text-[#95a6ab]'
            }`}
          >
            {t.tabRunInspection}
          </button>
        )}
        <button
          type="button"
          onClick={() => setSubTab('schedules')}
          className={`min-h-[44px] rounded-lg px-3.5 text-sm font-semibold transition-colors ${
            subTab === 'schedules'
              ? 'bg-white text-[#0f4c5c] shadow-sm dark:bg-[#243237] dark:text-[#edf2f0]'
              : 'text-[#546469] dark:text-[#95a6ab]'
          }`}
        >
          {t.tabSchedules} ({schedules.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('templates')}
          className={`min-h-[44px] rounded-lg px-3.5 text-sm font-semibold transition-colors ${
            subTab === 'templates'
              ? 'bg-white text-[#0f4c5c] shadow-sm dark:bg-[#243237] dark:text-[#edf2f0]'
              : 'text-[#546469] dark:text-[#95a6ab]'
          }`}
        >
          {t.tabTemplates}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('history')}
          className={`min-h-[44px] rounded-lg px-3.5 text-sm font-semibold transition-colors ${
            subTab === 'history'
              ? 'bg-white text-[#0f4c5c] shadow-sm dark:bg-[#243237] dark:text-[#edf2f0]'
              : 'text-[#546469] dark:text-[#95a6ab]'
          }`}
        >
          {t.tabRecentInspections} ({inspections.length})
        </button>
      </div>

      {subTab === 'run' && (
        <InspectionRunner
          key={activePrefill?.key ?? 0}
          sites={sites}
          templates={templates}
          members={members}
          initialSiteId={activePrefill?.siteId}
          initialTemplateId={activePrefill?.templateId}
          initialShift={activePrefill?.shift}
          onCompleted={async () => {
            onClearPrefill?.();
            setRunnerPrefill(null);
            await onReload();
            setSubTab('history');
          }}
        />
      )}

      {subTab === 'schedules' && (
        <SchedulesView
          schedules={schedules}
          sites={sites}
          templates={templates}
          inspections={inspections}
          loading={loading}
          onRunScheduled={(siteId, templateId, shift) => {
            setRunnerPrefill({ key: Date.now(), siteId, templateId, shift });
            setSubTab('run');
          }}
          onChanged={onReload}
        />
      )}

      {subTab === 'templates' && (
        <TemplatesView templates={templates} sites={sites} loading={loading} onChanged={onReload} />
      )}

      {subTab === 'history' && (
        <>
          {loading ? (
            <div className="space-y-3">
              {[1, 2].map((i) => (
                <div key={i} className="h-20 animate-pulse rounded-2xl bg-[#e6ecea] dark:bg-[#172023]" />
              ))}
            </div>
          ) : inspections.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#c7d2cf] bg-white p-8 text-center dark:border-[#2e3d42] dark:bg-[#172023]">
              <ClipboardCheck className="mx-auto h-7 w-7 text-[#546469] dark:text-[#95a6ab]" aria-hidden="true" />
              <p className="mt-3 text-sm text-[#546469] dark:text-[#b4c2c6]">{t.recentInspectionsEmpty}</p>
            </div>
          ) : (
            <div className="divide-y divide-[#e3eae8] overflow-hidden rounded-2xl border border-[#d6dedc] bg-white dark:divide-[#243237] dark:border-[#273438] dark:bg-[#172023]">
              {inspections.map((insp) => (
                <button
                  key={insp.id}
                  type="button"
                  onClick={() => setViewingReport(insp)}
                  className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-start transition-colors hover:bg-[#f9fbfa] dark:hover:bg-[#1c282c]"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{insp.templateTitle}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[#546469] dark:text-[#95a6ab]">
                      <span>{insp.siteName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{shiftLabel(insp.shift)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{insp.supervisorName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{formatDateTime(insp.createdAt, locale)}</span>
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-3 text-end">
                    {insp.criticalFailureCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 dark:text-red-300">
                        <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                        <span className="font-mono tabular-nums">{insp.criticalFailureCount}</span>
                      </span>
                    )}
                    <span className="font-mono text-lg font-bold tabular-nums text-[#0f4c5c] dark:text-[#66bccf]">
                      {insp.scorePercent}%
                    </span>
                    <Printer className="h-4 w-4 text-[#546469]" aria-hidden="true" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
