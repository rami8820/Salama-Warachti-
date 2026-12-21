import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Printer,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatDateTime, formatNumber } from '../i18n/translations';
import { isActionOverdue } from '../services/inspectionService';
import type {
  AccidentCategory,
  AccidentReport,
  AccidentSeverity,
  CorrectiveAction,
  Inspection,
  NearMissReport,
  Site,
} from '../types';
import { InspectionReportView } from './InspectionReportView';

type PeriodFilter = '30d' | 'month' | '90d' | 'all';

function toDate(val: unknown): Date | null {
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate();
  }
  if (val instanceof Date) return val;
  if (typeof val === 'string' || typeof val === 'number') {
    const parsed = new Date(val);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return null;
}

function toMonthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function BarRow({
  label,
  value,
  max,
  suffix = '',
  barClass = 'bg-[#0f4c5c] dark:bg-[#5eb3c6]',
}: {
  label: string;
  value: number;
  max: number;
  suffix?: string;
  barClass?: string;
}) {
  const pct = max > 0 ? Math.max(value > 0 ? 4 : 0, Math.round((value / max) * 100)) : 0;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="truncate font-medium text-[#1e2a2e] dark:text-[#edf2f0]">{label}</span>
        <span className="shrink-0 font-mono font-bold tabular-nums text-[#1e2a2e] dark:text-[#edf2f0]">
          {value}{suffix}
        </span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#e6ecea] dark:bg-[#0f1517]">
        <div
          className={`h-full rounded-full transition-all ${barClass}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function StatsView({
  sites,
  inspections,
  actions,
  accidents,
  nearMisses,
}: {
  sites: Site[];
  inspections: Inspection[];
  actions: CorrectiveAction[];
  accidents: AccidentReport[];
  nearMisses: NearMissReport[];
}) {
  const { locale, t } = useApp();
  const [period, setPeriod] = useState<PeriodFilter>('30d');
  const [siteFilter, setSiteFilter] = useState<string>('all');

  const inPeriod = (val: unknown) => {
    if (period === 'all') return true;
    const d = toDate(val);
    if (!d) return true;
    const now = new Date();
    if (period === 'month') {
      return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    }
    const days = period === '30d' ? 30 : 90;
    return now.getTime() - d.getTime() <= days * 86_400_000;
  };

  const fInspections = useMemo(
    () => inspections.filter((i) => (siteFilter === 'all' || i.siteId === siteFilter) && inPeriod(i.completedAt ?? i.createdAt)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [inspections, period, siteFilter]
  );
  const fActions = useMemo(
    () => actions.filter((a) => (siteFilter === 'all' || a.siteId === siteFilter) && inPeriod(a.createdAt)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [actions, period, siteFilter]
  );
  const fAccidents = useMemo(
    () => accidents.filter((a) => (siteFilter === 'all' || a.siteId === siteFilter) && inPeriod(a.occurredAt)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [accidents, period, siteFilter]
  );
  const fNearMisses = useMemo(
    () => nearMisses.filter((n) => (siteFilter === 'all' || n.siteId === siteFilter) && inPeriod(n.occurredAt)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nearMisses, period, siteFilter]
  );

  const avgScore =
    fInspections.length > 0
      ? Math.round(fInspections.reduce((acc, i) => acc + i.scorePercent, 0) / fInspections.length)
      : 0;
  const criticalFailures = fInspections.reduce((acc, i) => acc + i.criticalFailureCount, 0);

  const openActions = fActions.filter((a) => a.status === 'open' && !isActionOverdue(a)).length;
  const overdueActions = fActions.filter((a) => isActionOverdue(a)).length;
  const doneActions = fActions.filter((a) => a.status === 'done').length;

  const scoreBySite = useMemo(() => {
    const map = new Map<string, { name: string; sum: number; count: number }>();
    for (const insp of fInspections) {
      const cur = map.get(insp.siteId) ?? { name: insp.siteName, sum: 0, count: 0 };
      cur.sum += insp.scorePercent;
      cur.count += 1;
      map.set(insp.siteId, cur);
    }
    return Array.from(map.values()).map((s) => ({
      name: s.name,
      avg: Math.round(s.sum / s.count),
    }));
  }, [fInspections]);

  const catLabels: Record<AccidentCategory, string> = {
    fall: t.catFall,
    struck_by_object: t.catStruckByObject,
    crushing: t.catCrushing,
    electrical: t.catElectrical,
    burn: t.catBurn,
    cargo_handling: t.catCargoHandling,
    other: t.catOther,
  };
  const sevLabels: Record<AccidentSeverity, string> = {
    no_stoppage: t.severityNoStoppage,
    over_24h: t.severityOver24h,
    death: t.severityDeath,
  };

  const accidentsByCat = (Object.keys(catLabels) as AccidentCategory[])
    .map((k) => ({ label: catLabels[k], value: fAccidents.filter((a) => a.category === k).length }))
    .filter((r) => r.value > 0);
  const maxCat = Math.max(1, ...accidentsByCat.map((r) => r.value));

  const accidentsBySev = (Object.keys(sevLabels) as AccidentSeverity[]).map((k) => ({
    label: sevLabels[k],
    value: fAccidents.filter((a) => a.severity === k).length,
    cls: k === 'death' ? 'bg-red-700 dark:bg-red-500' : k === 'over_24h' ? 'bg-amber-600 dark:bg-amber-400' : 'bg-[#0f4c5c] dark:bg-[#5eb3c6]',
  }));
  const maxSev = Math.max(1, ...accidentsBySev.map((r) => r.value));

  const nmMorning = fNearMisses.filter((n) => n.shift === 'morning').length;
  const nmEvening = fNearMisses.filter((n) => n.shift === 'evening').length;
  const nmNight = fNearMisses.filter((n) => n.shift === 'night').length;
  const maxNm = Math.max(1, nmMorning, nmEvening, nmNight);

  const hasAny = fInspections.length + fActions.length + fAccidents.length + fNearMisses.length > 0;

  return (
    <div className="space-y-5">
      {/* Filters */}
      <div className="flex flex-wrap gap-2">
        <select
          aria-label={t.statsPeriodLabel}
          value={period}
          onChange={(e) => setPeriod(e.target.value as PeriodFilter)}
          className="min-h-[44px] rounded-xl border border-[#d6dedc] bg-white px-3 text-sm dark:border-[#324247] dark:bg-[#172023]"
        >
          <option value="30d">{t.statsPeriod30d}</option>
          <option value="month">{t.statsPeriodMonth}</option>
          <option value="90d">{t.statsPeriod90d}</option>
          <option value="all">{t.statsPeriodAll}</option>
        </select>

        <select
          aria-label={t.selectSiteLabel}
          value={siteFilter}
          onChange={(e) => setSiteFilter(e.target.value)}
          className="min-h-[44px] rounded-xl border border-[#d6dedc] bg-white px-3 text-sm dark:border-[#324247] dark:bg-[#172023]"
        >
          <option value="all">{t.all}</option>
          {sites.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
      </div>

      {/* KPI Row */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023]">
          <p className="text-xs font-medium text-[#546469] dark:text-[#95a6ab]">{t.statsTotalInspections}</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#0f4c5c] dark:text-[#66bccf]">
            {formatNumber(fInspections.length, locale)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023]">
          <p className="text-xs font-medium text-[#546469] dark:text-[#95a6ab]">{t.homeKpiAvgScore}</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#1e2a2e] dark:text-[#edf2f0]">
            {fInspections.length > 0 ? `${formatNumber(avgScore, locale)}%` : '—'}
          </p>
        </div>
        <div className="rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023]">
          <p className="text-xs font-medium text-[#546469] dark:text-[#95a6ab]">{t.statsCriticalFailures}</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-red-700 dark:text-red-300">
            {formatNumber(criticalFailures, locale)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023]">
          <p className="text-xs font-medium text-[#546469] dark:text-[#95a6ab]">{t.statsTotalAccidents}</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-amber-800 dark:text-amber-300">
            {formatNumber(fAccidents.length, locale)}
          </p>
        </div>
      </section>

      {!hasAny ? (
        <div className="rounded-2xl border border-dashed border-[#c7d2cf] bg-white p-8 text-center text-sm text-[#546469] dark:border-[#2e3d42] dark:bg-[#172023]">
          <BarChart3 className="mx-auto mb-2 h-7 w-7 opacity-60" aria-hidden="true" />
          <p>{t.statsNoData}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Score by Site */}
          <section className="space-y-3 rounded-2xl border border-[#d6dedc] bg-white p-5 dark:border-[#273438] dark:bg-[#172023]">
            <h3 className="text-sm font-bold">{t.statsScoreBySite}</h3>
            {scoreBySite.length === 0 ? (
              <p className="text-xs text-[#546469]">{t.statsNoData}</p>
            ) : (
              <div className="space-y-3">
                {scoreBySite.map((row) => (
                  <BarRow
                    key={row.name}
                    label={row.name}
                    value={row.avg}
                    max={100}
                    suffix="%"
                    barClass={
                      row.avg >= 80
                        ? 'bg-emerald-600 dark:bg-emerald-400'
                        : row.avg >= 60
                        ? 'bg-amber-600 dark:bg-amber-400'
                        : 'bg-red-700 dark:bg-red-500'
                    }
                  />
                ))}
              </div>
            )}
          </section>

          {/* Actions Breakdown */}
          <section className="space-y-3 rounded-2xl border border-[#d6dedc] bg-white p-5 dark:border-[#273438] dark:bg-[#172023]">
            <h3 className="text-sm font-bold">{t.statsActionsBreakdown}</h3>
            <div className="space-y-3">
              <BarRow label={t.statusOpen} value={openActions} max={Math.max(1, fActions.length)} barClass="bg-amber-600 dark:bg-amber-400" />
              <BarRow label={t.statusOverdue} value={overdueActions} max={Math.max(1, fActions.length)} barClass="bg-red-700 dark:bg-red-500" />
              <BarRow label={t.statusDone} value={doneActions} max={Math.max(1, fActions.length)} barClass="bg-emerald-600 dark:bg-emerald-400" />
            </div>
          </section>

          {/* Accidents by Category */}
          <section className="space-y-3 rounded-2xl border border-[#d6dedc] bg-white p-5 dark:border-[#273438] dark:bg-[#172023]">
            <h3 className="text-sm font-bold">{t.statsAccidentsByCategory}</h3>
            {accidentsByCat.length === 0 ? (
              <p className="text-xs text-[#546469]">{t.statsNoData}</p>
            ) : (
              <div className="space-y-3">
                {accidentsByCat.map((r) => (
                  <BarRow key={r.label} label={r.label} value={r.value} max={maxCat} barClass="bg-red-700 dark:bg-red-500" />
                ))}
              </div>
            )}
          </section>

          {/* Accidents by Severity & Near Miss by Shift */}
          <section className="space-y-4 rounded-2xl border border-[#d6dedc] bg-white p-5 dark:border-[#273438] dark:bg-[#172023]">
            <div className="space-y-2.5">
              <h3 className="text-sm font-bold">{t.statsAccidentsBySeverity}</h3>
              {accidentsBySev.map((r) => (
                <BarRow key={r.label} label={r.label} value={r.value} max={maxSev} barClass={r.cls} />
              ))}
            </div>
            <div className="space-y-2.5 border-t border-[#e3eae8] pt-4 dark:border-[#243237]">
              <h3 className="text-sm font-bold">{t.statsNearMissByShift}</h3>
              <BarRow label={t.shiftMorning} value={nmMorning} max={maxNm} />
              <BarRow label={t.shiftEvening} value={nmEvening} max={maxNm} />
              <BarRow label={t.shiftNight} value={nmNight} max={maxNm} />
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

export function MonthlyReportView({
  sites,
  inspections,
  actions,
  accidents,
  nearMisses,
}: {
  sites: Site[];
  inspections: Inspection[];
  actions: CorrectiveAction[];
  accidents: AccidentReport[];
  nearMisses: NearMissReport[];
}) {
  const { organization, locale, t } = useApp();
  const [month, setMonth] = useState(toMonthKey(new Date()));
  const [siteFilter, setSiteFilter] = useState<string>('all');

  const inMonth = (val: unknown) => {
    const d = toDate(val);
    return d ? toMonthKey(d) === month : false;
  };

  const mInspections = inspections.filter((i) => (siteFilter === 'all' || i.siteId === siteFilter) && inMonth(i.completedAt ?? i.createdAt));
  const mActions = actions.filter((a) => (siteFilter === 'all' || a.siteId === siteFilter) && inMonth(a.createdAt));
  const mAccidents = accidents.filter((a) => (siteFilter === 'all' || a.siteId === siteFilter) && inMonth(a.occurredAt));
  const mNearMisses = nearMisses.filter((n) => (siteFilter === 'all' || n.siteId === siteFilter) && inMonth(n.occurredAt));

  const avgScore =
    mInspections.length > 0
      ? Math.round(mInspections.reduce((acc, i) => acc + i.scorePercent, 0) / mInspections.length)
      : 0;
  const openCount = mActions.filter((a) => a.status === 'open' && !isActionOverdue(a)).length;
  const overdueCount = mActions.filter((a) => isActionOverdue(a)).length;
  const doneCount = mActions.filter((a) => a.status === 'done').length;
  const criticalCount = mInspections.reduce((acc, i) => acc + i.criticalFailureCount, 0);

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <label className="inline-flex items-center gap-2 rounded-xl border border-[#d6dedc] bg-white px-3 text-xs font-semibold dark:border-[#324247] dark:bg-[#172023]">
            <Calendar className="h-4 w-4 text-[#0f4c5c] dark:text-[#66bccf]" aria-hidden="true" />
            <input
              type="month"
              dir="ltr"
              aria-label={t.selectMonthLabel}
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="min-h-[42px] bg-transparent font-mono text-sm outline-none"
            />
          </label>
          <select
            aria-label={t.selectSiteLabel}
            value={siteFilter}
            onChange={(e) => setSiteFilter(e.target.value)}
            className="min-h-[44px] rounded-xl border border-[#d6dedc] bg-white px-3 text-sm dark:border-[#324247] dark:bg-[#172023]"
          >
            <option value="all">{t.all}</option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#0f4c5c] px-4 text-sm font-bold text-white hover:bg-[#0b3a47] dark:bg-[#3f93a6] dark:text-[#0f1517]"
        >
          <Printer className="h-4 w-4" aria-hidden="true" />
          <span>{t.printSummaryButton}</span>
        </button>
      </div>

      <article className="print-sheet space-y-5 rounded-2xl border border-[#d6dedc] bg-white p-6 text-[#1e2a2e] dark:border-[#273438] dark:bg-[#172023] dark:text-[#edf2f0]">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#d6dedc] pb-4 dark:border-[#2e3d42]">
          <div>
            <p className="text-xs font-semibold text-[#546469] dark:text-[#95a6ab]">{organization?.name} · {organization?.wilaya}</p>
            <h2 className="text-xl font-bold">{t.monthlyReportTitle}</h2>
            <p className="mt-1 font-mono text-xs tabular-nums text-[#546469] dark:text-[#b4c2c6]">
              {month} · {siteFilter === 'all' ? t.all : (sites.find((s) => s.id === siteFilter)?.name ?? '')}
            </p>
          </div>
          <p className="text-xs text-[#546469] dark:text-[#b4c2c6]">
            {t.printReportGeneratedAt}: <span className="font-mono tabular-nums">{formatDateTime(new Date(), locale)}</span>
          </p>
        </div>

        <div className="print-avoid-break grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl bg-[#f4f6f5] p-3 dark:bg-[#0f1517]">
            <p className="text-xs text-[#546469]">{t.statsTotalInspections}</p>
            <p className="font-mono text-2xl font-bold tabular-nums">{mInspections.length}</p>
          </div>
          <div className="rounded-xl bg-[#f4f6f5] p-3 dark:bg-[#0f1517]">
            <p className="text-xs text-[#546469]">{t.homeKpiAvgScore}</p>
            <p className="font-mono text-2xl font-bold tabular-nums">{mInspections.length > 0 ? `${avgScore}%` : '—'}</p>
          </div>
          <div className="rounded-xl bg-[#f4f6f5] p-3 dark:bg-[#0f1517]">
            <p className="text-xs text-[#546469]">{t.statsCriticalFailures}</p>
            <p className="font-mono text-2xl font-bold tabular-nums text-red-700 dark:text-red-300">{criticalCount}</p>
          </div>
          <div className="rounded-xl bg-[#f4f6f5] p-3 dark:bg-[#0f1517]">
            <p className="text-xs text-[#546469]">{t.statsTotalAccidents}</p>
            <p className="font-mono text-2xl font-bold tabular-nums text-amber-800 dark:text-amber-300">{mAccidents.length}</p>
          </div>
        </div>

        {mInspections.length === 0 && mActions.length === 0 && mAccidents.length === 0 && mNearMisses.length === 0 ? (
          <p className="py-6 text-center text-sm text-[#546469]">{t.monthlyEmpty}</p>
        ) : (
          <>
            <section className="print-avoid-break space-y-2">
              <h3 className="text-sm font-bold">{t.monthlyActionsSummary}</h3>
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-xl border border-[#d6dedc] p-3 dark:border-[#2e3d42]">
                  <p className="text-xs text-[#546469]">{t.statusOpen}</p>
                  <p className="font-mono text-lg font-bold tabular-nums text-amber-700 dark:text-amber-300">{openCount}</p>
                </div>
                <div className="rounded-xl border border-[#d6dedc] p-3 dark:border-[#2e3d42]">
                  <p className="text-xs text-[#546469]">{t.statusOverdue}</p>
                  <p className="font-mono text-lg font-bold tabular-nums text-red-700 dark:text-red-300">{overdueCount}</p>
                </div>
                <div className="rounded-xl border border-[#d6dedc] p-3 dark:border-[#2e3d42]">
                  <p className="text-xs text-[#546469]">{t.statusDone}</p>
                  <p className="font-mono text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-300">{doneCount}</p>
                </div>
              </div>
            </section>

            {mInspections.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-sm font-bold">{t.monthlyInspectionsTable}</h3>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-start text-xs">
                    <thead>
                      <tr className="border-b border-[#d6dedc] text-[#546469] dark:border-[#2e3d42]">
                        <th className="py-2 text-start font-semibold">{t.selectSiteLabel}</th>
                        <th className="py-2 text-start font-semibold">{t.tabTemplates}</th>
                        <th className="py-2 text-start font-semibold">{t.statsCriticalFailures}</th>
                        <th className="py-2 text-end font-semibold">{t.scoreLabel}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {mInspections.map((insp) => (
                        <tr key={insp.id} className="border-b border-[#e3eae8] dark:border-[#243237]">
                          <td className="py-2">{insp.siteName}</td>
                          <td className="py-2">{insp.templateTitle}</td>
                          <td className="py-2 font-mono tabular-nums">{insp.criticalFailureCount}</td>
                          <td className="py-2 text-end font-mono font-bold tabular-nums">{insp.scorePercent}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            <section className="print-avoid-break space-y-2 border-t border-[#e3eae8] pt-4 dark:border-[#2e3d42]">
              <h3 className="text-sm font-bold">{t.monthlyAccidentsSummary}</h3>
              <p className="text-xs text-[#546469] dark:text-[#b4c2c6]">
                {t.statsTotalAccidents}: <strong className="font-mono tabular-nums">{mAccidents.length}</strong>
                <span className="mx-2 opacity-50">·</span>
                {t.statsTotalNearMisses}: <strong className="font-mono tabular-nums">{mNearMisses.length}</strong>
              </p>
              {mAccidents.length > 0 && (
                <p className="text-xs text-amber-800 dark:text-amber-300">{t.unofficialFormWarningDesc}</p>
              )}
            </section>
          </>
        )}
      </article>
    </div>
  );
}

export function InspectionReportsListView({
  inspections,
  loading,
}: {
  inspections: Inspection[];
  loading: boolean;
}) {
  const { locale, t } = useApp();
  const [selected, setSelected] = useState<Inspection | null>(null);

  if (selected) {
    return <InspectionReportView inspection={selected} onBack={() => setSelected(null)} />;
  }

  if (loading) {
    return (
      <div className="space-y-3">
        {[1, 2].map((i) => (
          <div key={i} className="h-20 animate-pulse rounded-2xl bg-[#e6ecea] dark:bg-[#172023]" />
        ))}
      </div>
    );
  }

  if (inspections.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-[#c7d2cf] bg-white p-8 text-center text-sm text-[#546469] dark:border-[#2e3d42] dark:bg-[#172023]">
        <ClipboardCheck className="mx-auto mb-2 h-7 w-7 opacity-60" aria-hidden="true" />
        <p>{t.recentInspectionsEmpty}</p>
      </div>
    );
  }

  return (
    <div className="divide-y divide-[#e3eae8] overflow-hidden rounded-2xl border border-[#d6dedc] bg-white dark:divide-[#243237] dark:border-[#273438] dark:bg-[#172023]">
      {inspections.map((insp) => (
        <button
          key={insp.id}
          type="button"
          onClick={() => setSelected(insp)}
          className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-start transition-colors hover:bg-[#f9fbfa] dark:hover:bg-[#1c282c]"
        >
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{insp.templateTitle}</p>
            <p className="mt-0.5 text-xs text-[#546469] dark:text-[#95a6ab]">
              {insp.siteName}
              <span className="mx-2 opacity-50">·</span>
              {insp.supervisorName}
              <span className="mx-2 opacity-50">·</span>
              <span className="font-mono tabular-nums">{formatDateTime(insp.completedAt ?? insp.createdAt, locale)}</span>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            {insp.criticalFailureCount > 0 ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 dark:text-red-300">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                <span className="font-mono tabular-nums">{insp.criticalFailureCount}</span>
              </span>
            ) : (
              <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
            )}
            <span className="font-mono text-base font-bold tabular-nums text-[#0f4c5c] dark:text-[#66bccf]">
              {insp.scorePercent}%
            </span>
          </div>
        </button>
      ))}
    </div>
  );
}
