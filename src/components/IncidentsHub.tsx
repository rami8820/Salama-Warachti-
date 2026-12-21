import { useState } from 'react';
import {
  AlertOctagon,
  BarChart3,
  Calendar,
  ClipboardCheck,
  ShieldAlert,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type {
  AccidentReport,
  CorrectiveAction,
  Inspection,
  NearMissReport,
  Site,
} from '../types';
import { AccidentsView } from './AccidentsView';
import { NearMissView } from './NearMissView';
import {
  InspectionReportsListView,
  MonthlyReportView,
  StatsView,
} from './StatsAndReportsView';

export type IncidentsSubTab = 'stats' | 'monthly' | 'inspections' | 'accidents' | 'nearMisses';

export function IncidentsHub({
  accidents,
  nearMisses,
  inspections,
  actions,
  sites,
  loading,
  initialSubTab = 'stats',
  initialCreate = false,
  initialAccidentId = null,
  onConsumeInitial,
  onChanged,
}: {
  accidents: AccidentReport[];
  nearMisses: NearMissReport[];
  inspections: Inspection[];
  actions: CorrectiveAction[];
  sites: Site[];
  loading: boolean;
  initialSubTab?: IncidentsSubTab;
  initialCreate?: boolean;
  initialAccidentId?: string | null;
  onConsumeInitial?: () => void;
  onChanged: () => Promise<void>;
}) {
  const { t } = useApp();
  const [subTab, setSubTab] = useState<IncidentsSubTab>(initialSubTab);
  const openAccidentsCount = accidents.filter((a) => a.status === 'open').length;

  const tabs: Array<{ id: IncidentsSubTab; label: string; Icon: typeof BarChart3; badge?: number; urgent?: boolean }> = [
    { id: 'stats', label: t.reportsTabStats, Icon: BarChart3 },
    { id: 'monthly', label: t.reportsTabMonthly, Icon: Calendar },
    { id: 'inspections', label: t.reportsTabInspections, Icon: ClipboardCheck },
    { id: 'accidents', label: t.incidentsTabAccidents, Icon: AlertOctagon, badge: openAccidentsCount, urgent: openAccidentsCount > 0 },
    { id: 'nearMisses', label: t.incidentsTabNearMisses, Icon: ShieldAlert },
  ];

  return (
    <div className="space-y-5">
      <div className="no-print">
        <h1 className="text-xl font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{t.reportsTitle}</h1>
        <p className="text-sm text-[#546469] dark:text-[#95a6ab]">{t.incidentsSubtitle}</p>
      </div>

      {/* Sub-tab bar */}
      <div className="no-print flex flex-wrap gap-1 rounded-xl bg-[#e6ecea] p-1 dark:bg-[#172023]">
        {tabs.map((tab) => {
          const Icon = tab.Icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors sm:text-sm ${
                active
                  ? 'bg-white text-[#0f4c5c] shadow-sm dark:bg-[#243237] dark:text-[#edf2f0]'
                  : 'text-[#546469] dark:text-[#95a6ab]'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{tab.label}</span>
              {Boolean(tab.badge) && (
                <span className={`font-mono text-xs font-bold tabular-nums ${tab.urgent ? 'text-red-700 dark:text-red-300' : 'opacity-75'}`}>
                  ({tab.badge})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {subTab === 'stats' && (
        <StatsView
          sites={sites}
          inspections={inspections}
          actions={actions}
          accidents={accidents}
          nearMisses={nearMisses}
        />
      )}

      {subTab === 'monthly' && (
        <MonthlyReportView
          sites={sites}
          inspections={inspections}
          actions={actions}
          accidents={accidents}
          nearMisses={nearMisses}
        />
      )}

      {subTab === 'inspections' && (
        <InspectionReportsListView inspections={inspections} loading={loading} />
      )}

      {subTab === 'accidents' && (
        <AccidentsView
          accidents={accidents}
          sites={sites}
          loading={loading}
          startInCreate={initialSubTab === 'accidents' && initialCreate}
          onClearStartInCreate={onConsumeInitial}
          initialAccidentId={initialSubTab === 'accidents' ? initialAccidentId : null}
          onConsumeInitialAccident={onConsumeInitial}
          onChanged={onChanged}
        />
      )}

      {subTab === 'nearMisses' && (
        <NearMissView
          nearMisses={nearMisses}
          sites={sites}
          loading={loading}
          startInCreate={initialSubTab === 'nearMisses' && initialCreate}
          onClearStartInCreate={onConsumeInitial}
          onChanged={onChanged}
        />
      )}
    </div>
  );
}
