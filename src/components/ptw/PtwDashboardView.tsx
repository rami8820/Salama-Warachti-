import { useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FilePlus2,
  PauseCircle,
  PlayCircle,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatDateTime, formatNumber } from '../../i18n/translations';
import { getEffectivePermitStatus, isPermitExpiringSoon } from '../../services/ptwRules';
import type { Permit, PtwPermitType, PtwSettings } from '../../types';
import { PtwRiskBadge, PtwStatusBadge } from './PtwBadges';

export function PtwDashboardView({
  permits,
  types,
  settings,
  canCreate,
  onCreateNew,
  onOpenPermit,
  onFilterStatus,
}: {
  permits: Permit[];
  types: PtwPermitType[];
  settings: PtwSettings | null;
  canCreate: boolean;
  onCreateNew: () => void;
  onOpenPermit: (permitId: string) => void;
  onFilterStatus: (status: string) => void;
}) {
  const { locale, t } = useApp();
  const ar = locale === 'ar';
  const expiringHours = settings?.expiringSoonHours ?? 2;

  const stats = useMemo(() => {
    const now = Date.now();
    const counts = {
      active: 0,
      pending: 0,
      approved: 0,
      suspended: 0,
      closed: 0,
      rejected: 0,
      expired: 0,
      expiringSoon: 0,
      highRiskActive: 0,
    };
    const byType = new Map<string, { code: string; nameAr: string; nameFr: string; count: number }>();
    const bySite = new Map<string, { name: string; active: number; total: number }>();

    for (const p of permits) {
      const eff = getEffectivePermitStatus(p, now);
      if (eff === 'active') {
        counts.active++;
        if (p.highestResidualRisk === 'high' || p.highestResidualRisk === 'critical') {
          counts.highRiskActive++;
        }
      } else if (eff === 'submitted' || eff === 'under_review') counts.pending++;
      else if (eff === 'approved') counts.approved++;
      else if (eff === 'suspended') counts.suspended++;
      else if (eff === 'closed') counts.closed++;
      else if (eff === 'rejected') counts.rejected++;
      else if (eff === 'expired') counts.expired++;

      if (isPermitExpiringSoon(p, expiringHours, now)) counts.expiringSoon++;

      const typeEntry = byType.get(p.typeId) ?? {
        code: p.typeCode,
        nameAr: p.typeNameAr,
        nameFr: p.typeNameFr,
        count: 0,
      };
      typeEntry.count++;
      byType.set(p.typeId, typeEntry);

      const siteEntry = bySite.get(p.siteId) ?? { name: p.siteName, active: 0, total: 0 };
      siteEntry.total++;
      if (eff === 'active') siteEntry.active++;
      bySite.set(p.siteId, siteEntry);
    }

    return {
      counts,
      byType: Array.from(byType.values()).sort((a, b) => b.count - a.count).slice(0, 8),
      bySite: Array.from(bySite.values()).sort((a, b) => b.total - a.total).slice(0, 6),
    };
  }, [expiringHours, permits]);

  const urgentPermits = useMemo(() => {
    const now = Date.now();
    return permits
      .filter((p) => {
        const eff = getEffectivePermitStatus(p, now);
        return (
          eff === 'expired' ||
          eff === 'suspended' ||
          isPermitExpiringSoon(p, expiringHours, now) ||
          eff === 'submitted' ||
          eff === 'under_review'
        );
      })
      .slice(0, 6);
  }, [expiringHours, permits]);

  const cards = [
    { key: 'active', label: ar ? 'التصاريح النشطة' : 'Permis actifs', value: stats.counts.active, icon: PlayCircle, cls: 'text-emerald-700 dark:text-emerald-300' },
    { key: 'pending', label: ar ? 'بانتظار الموافقة' : 'En attente', value: stats.counts.pending, icon: Clock, cls: 'text-amber-700 dark:text-amber-300' },
    { key: 'expiringSoon', label: ar ? 'تنتهي قريباً' : 'Expirent bientôt', value: stats.counts.expiringSoon, icon: AlertTriangle, cls: 'text-orange-700 dark:text-orange-300' },
    { key: 'expired', label: ar ? 'منتهية الصلاحية' : 'Expirés', value: stats.counts.expired, icon: XCircle, cls: 'text-rose-700 dark:text-rose-300' },
    { key: 'suspended', label: ar ? 'موقوفة مؤقتاً' : 'Suspendus', value: stats.counts.suspended, icon: PauseCircle, cls: 'text-orange-700 dark:text-orange-300' },
    { key: 'closed', label: ar ? 'مغلقة' : 'Clôturés', value: stats.counts.closed, icon: CheckCircle2, cls: 'text-[#0f4c5c] dark:text-[#66bccf]' },
  ];

  const maxTypeCount = Math.max(1, ...stats.byType.map((x) => x.count));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#1e2a2e] dark:text-[#edf2f0]">
            {ar ? 'لوحة متابعة تصاريح العمل' : 'Tableau de bord PTW'}
          </h2>
          <p className="text-xs text-[#546469] dark:text-[#95a6ab]">
            {ar
              ? `إجمالي السجلات المحمّلة: ${formatNumber(permits.length, locale)} · أنواع مفعّلة: ${formatNumber(types.filter((x) => x.status === 'active').length, locale)}`
              : `Total chargé : ${formatNumber(permits.length, locale)} · Types actifs : ${formatNumber(types.filter((x) => x.status === 'active').length, locale)}`}
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={onCreateNew}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#0f4c5c] px-4 text-sm font-bold text-white hover:bg-[#0b3a47] dark:bg-[#3f93a6] dark:text-[#0f1517]"
          >
            <FilePlus2 className="h-4 w-4" aria-hidden="true" />
            <span>{ar ? 'طلب تصريح عمل جديد' : 'Nouveau permis'}</span>
          </button>
        )}
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {cards.map((c) => {
          const Icon = c.icon;
          const filterKey = c.key === 'pending' ? 'under_review' : c.key === 'expiringSoon' ? 'active' : c.key;
          return (
            <button
              key={c.key}
              type="button"
              onClick={() => onFilterStatus(filterKey)}
              className="rounded-2xl border border-[#d6dedc] bg-white p-4 text-start transition-colors hover:bg-[#f9fbfa] dark:border-[#273438] dark:bg-[#172023] dark:hover:bg-[#1c282c]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#546469] dark:text-[#95a6ab]">{c.label}</span>
                <Icon className={`h-4 w-4 shrink-0 ${c.cls}`} aria-hidden="true" />
              </div>
              <p className={`mt-2 font-mono text-2xl font-bold tabular-nums ${c.cls}`}>
                {formatNumber(c.value, locale)}
              </p>
            </button>
          );
        })}
      </div>

      {stats.counts.highRiskActive > 0 && (
        <div
          role="alert"
          className="flex items-center gap-3 rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-semibold text-red-900 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200"
        >
          <ShieldCheck className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>
            {ar
              ? `تنبيه: يوجد ${formatNumber(stats.counts.highRiskActive, locale)} تصريح نشط بمخاطر متبقية مرتفعة أو حرجة.`
              : `Alerte : ${formatNumber(stats.counts.highRiskActive, locale)} permis actif(s) avec risque résiduel élevé ou critique.`}
          </span>
        </div>
      )}

      {/* Urgent / Action-needed permits */}
      <section className="space-y-3 rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023]">
        <h3 className="text-sm font-bold text-[#1e2a2e] dark:text-[#edf2f0]">
          {ar ? 'تصاريح تتطلب متابعة أو اعتماداً' : 'Permis nécessitant une action'}
        </h3>
        {urgentPermits.length === 0 ? (
          <p className="py-4 text-center text-sm text-[#546469] dark:text-[#95a6ab]">
            {permits.length === 0
              ? ar
                ? 'لا توجد تصاريح عمل بعد. ابدأ بإنشاء أول طلب تصريح عمل.'
                : 'Aucun permis pour le moment. Créez votre première demande.'
              : ar
              ? 'جميع التصاريح الحالية مستقرة ولا توجد إجراءات عاجلة.'
              : 'Aucune action urgente en attente.'}
          </p>
        ) : (
          <div className="divide-y divide-[#e3eae8] dark:divide-[#243237]">
            {urgentPermits.map((p) => {
              const eff = getEffectivePermitStatus(p);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onOpenPermit(p.id)}
                  className="flex min-h-[60px] w-full flex-wrap items-center justify-between gap-2 py-3 text-start hover:bg-[#f9fbfa] dark:hover:bg-[#1c282c]"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span dir="ltr" className="font-mono text-xs font-bold text-[#0f4c5c] dark:text-[#66bccf]">
                        {p.permitNumber}
                      </span>
                      <PtwStatusBadge status={eff} locale={locale} />
                      <PtwRiskBadge level={p.highestResidualRisk} locale={locale} />
                    </div>
                    <p className="truncate text-sm font-semibold text-[#1e2a2e] dark:text-[#edf2f0]">
                      {ar ? p.typeNameAr : p.typeNameFr} — {p.exactLocation}
                    </p>
                    <p className="text-xs text-[#546469] dark:text-[#95a6ab]">
                      {p.siteName} · {p.createdByName}
                    </p>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-[#546469] dark:text-[#95a6ab]">
                    {formatDateTime(p.plannedEndAt, locale)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Distribution by type & site */}
      {permits.length > 0 && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section className="space-y-3 rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023]">
            <h3 className="text-sm font-bold text-[#1e2a2e] dark:text-[#edf2f0]">
              {ar ? 'التصاريح حسب النوع' : 'Répartition par type'}
            </h3>
            <div className="space-y-2.5">
              {stats.byType.map((item) => (
                <div key={item.code} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#1e2a2e] dark:text-[#edf2f0]">
                      <span dir="ltr" className="me-1.5 font-mono font-bold text-[#0f4c5c] dark:text-[#66bccf]">
                        {item.code}
                      </span>
                      {ar ? item.nameAr : item.nameFr}
                    </span>
                    <span className="font-mono font-bold tabular-nums">{formatNumber(item.count, locale)}</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#e6ecea] dark:bg-[#233135]">
                    <div
                      className="h-full rounded-full bg-[#0f4c5c] dark:bg-[#3f93a6]"
                      style={{ width: `${Math.max(6, Math.round((item.count / maxTypeCount) * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="space-y-3 rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023]">
            <h3 className="text-sm font-bold text-[#1e2a2e] dark:text-[#edf2f0]">
              {ar ? 'التصاريح حسب الموقع' : 'Répartition par site'}
            </h3>
            <div className="divide-y divide-[#e3eae8] dark:divide-[#243237]">
              {stats.bySite.map((st) => (
                <div key={st.name} className="flex items-center justify-between py-2.5 text-sm">
                  <span className="truncate font-medium text-[#1e2a2e] dark:text-[#edf2f0]">{st.name}</span>
                  <div className="flex shrink-0 items-center gap-3 font-mono text-xs tabular-nums">
                    <span className="font-bold text-emerald-700 dark:text-emerald-300">
                      {ar ? 'نشط' : 'Actifs'}: {formatNumber(st.active, locale)}
                    </span>
                    <span className="text-[#546469] dark:text-[#95a6ab]">
                      {ar ? 'الإجمالي' : 'Total'}: {formatNumber(st.total, locale)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {!t.appName && null}
    </div>
  );
}
