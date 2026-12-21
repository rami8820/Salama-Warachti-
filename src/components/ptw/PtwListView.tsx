import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  FilePlus2,
  Lock,
  Search,
} from 'lucide-react';
import { ALL_PTW_STATUSES_FILTER, PTW_STATUS_LABELS } from './ptwUiHelpers';
import { useApp } from '../../context/AppContext';
import { formatDateTime, formatNumber } from '../../i18n/translations';
import {
  getEffectivePermitStatus,
  getPermitRemainingFormatted,
  isPermitExpiringSoon,
} from '../../services/ptwRules';
import type { Permit, PtwPermitType, PtwSettings, Site } from '../../types';
import { PtwRiskBadge, PtwStatusBadge } from './PtwBadges';

export function PtwListView({
  permits,
  sites,
  types,
  settings,
  canCreate,
  initialStatusFilter = 'all',
  onCreateNew,
  onOpenPermit,
}: {
  permits: Permit[];
  sites: Site[];
  types: PtwPermitType[];
  settings: PtwSettings | null;
  canCreate: boolean;
  initialStatusFilter?: string;
  onCreateNew: () => void;
  onOpenPermit: (permitId: string) => void;
}) {
  const { locale } = useApp();
  const ar = locale === 'ar';
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(initialStatusFilter);
  const [siteFilter, setSiteFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [contractorFilter, setContractorFilter] = useState('');

  const expiringHours = settings?.expiringSoonHours ?? 2;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const cFilter = contractorFilter.trim().toLowerCase();
    const now = Date.now();
    return permits.filter((p) => {
      const eff = getEffectivePermitStatus(p, now);
      if (statusFilter !== 'all') {
        if (statusFilter === 'pending_group') {
          if (eff !== 'submitted' && eff !== 'under_review') return false;
        } else if (eff !== statusFilter) {
          return false;
        }
      }
      if (siteFilter !== 'all' && p.siteId !== siteFilter) return false;
      if (typeFilter !== 'all' && p.typeId !== typeFilter) return false;
      if (cFilter && !(p.contractor || '').toLowerCase().includes(cFilter)) return false;
      if (q) {
        const hay = [
          p.permitNumber,
          p.exactLocation,
          p.workDescription,
          p.siteName,
          p.typeNameAr,
          p.typeNameFr,
          p.contractor,
          p.performingSupervisor?.name ?? '',
          p.createdByName,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [contractorFilter, permits, search, siteFilter, statusFilter, typeFilter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold text-[#546469] dark:text-[#95a6ab]">
          {ar
            ? `عدد النتائج: ${formatNumber(filtered.length, locale)}`
            : `${formatNumber(filtered.length, locale)} permis affiché(s)`}
        </p>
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

      {/* Filters */}
      <div className="grid grid-cols-1 gap-2.5 rounded-2xl border border-[#d6dedc] bg-white p-3.5 dark:border-[#273438] dark:bg-[#172023] sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#546469]" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={ar ? 'بحث برقم التصريح، الموقع، الوصف...' : 'Rechercher par numéro, lieu, description...'}
            className="min-h-[44px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] pe-3 ps-9 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-h-[44px] rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
        >
          {ALL_PTW_STATUSES_FILTER.map((st) => (
            <option key={st} value={st}>
              {st === 'all' ? (ar ? 'جميع الحالات' : 'Tous les statuts') : PTW_STATUS_LABELS[st][locale]}
            </option>
          ))}
        </select>
        <select
          value={siteFilter}
          onChange={(e) => setSiteFilter(e.target.value)}
          className="min-h-[44px] rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
        >
          <option value="all">{ar ? 'جميع المواقع' : 'Tous les sites'}</option>
          {sites.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="min-h-[44px] rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
        >
          <option value="all">{ar ? 'جميع الأنواع' : 'Tous les types'}</option>
          {types.map((tp) => (
            <option key={tp.id} value={tp.id}>
              {tp.code} · {ar ? tp.nameAr : tp.nameFr}
            </option>
          ))}
        </select>
        <input
          type="text"
          value={contractorFilter}
          onChange={(e) => setContractorFilter(e.target.value)}
          placeholder={ar ? 'تصفية بالمقاول...' : 'Filtrer par sous-traitant...'}
          className="min-h-[44px] rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517] sm:col-span-2 lg:col-span-5"
        />
      </div>

      {/* Permits List */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#c7d2cf] bg-white p-8 text-center text-sm text-[#546469] dark:border-[#2e3d42] dark:bg-[#172023] dark:text-[#95a6ab]">
          {ar ? 'لا توجد تصاريح عمل مطابقة للفلاتر الحالية.' : 'Aucun permis ne correspond aux filtres.'}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((p) => {
            const eff = getEffectivePermitStatus(p);
            const expiringSoon = isPermitExpiringSoon(p, expiringHours);
            const rem = getPermitRemainingFormatted(p);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onOpenPermit(p.id)}
                className="flex w-full flex-col gap-2 rounded-2xl border border-[#d6dedc] bg-white p-4 text-start transition-colors hover:bg-[#f9fbfa] dark:border-[#273438] dark:bg-[#172023] dark:hover:bg-[#1c282c]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span dir="ltr" className="font-mono text-sm font-bold text-[#0f4c5c] dark:text-[#66bccf]">
                      {p.permitNumber}
                    </span>
                    <PtwStatusBadge status={eff} locale={locale} />
                    <PtwRiskBadge level={p.highestResidualRisk} locale={locale} />
                    {p.lotoRequired && (
                      <span className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-bold ${
                        p.lotoVerified
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                          : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200'
                      }`}>
                        <Lock className="h-3 w-3" aria-hidden="true" />
                        LOTO
                      </span>
                    )}
                    {expiringSoon && (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-orange-300 bg-orange-50 px-2 py-0.5 text-[11px] font-bold text-orange-800 dark:border-orange-800 dark:bg-orange-950/60 dark:text-orange-200">
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        {ar ? 'ينتهي قريباً' : 'Expire bientôt'}
                      </span>
                    )}
                  </div>
                  {rem && (eff === 'active' || eff === 'approved' || eff === 'suspended') && (
                    <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums text-[#546469] dark:text-[#95a6ab]">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      {rem.expired
                        ? ar ? 'منتهي' : 'Expiré'
                        : `${rem.hours}h ${rem.minutes}m`}
                    </span>
                  )}
                </div>

                <p className="text-sm font-bold text-[#1e2a2e] dark:text-[#edf2f0]">
                  {ar ? p.typeNameAr : p.typeNameFr} — {p.exactLocation}
                </p>
                <p className="line-clamp-1 text-xs text-[#546469] dark:text-[#95a6ab]">
                  {p.workDescription}
                </p>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#546469] dark:text-[#95a6ab]">
                  <span>{p.siteName}</span>
                  {p.contractor && <span>· {p.contractor}</span>}
                  <span>
                    · {ar ? 'الموافقات' : 'Approbations'}:{' '}
                    <strong className="font-mono tabular-nums">
                      {p.approvedStepsCount}/{p.requiredStepsCount}
                    </strong>
                  </span>
                  <span className="font-mono tabular-nums">
                    · {formatDateTime(p.plannedStartAt, locale)} → {formatDateTime(p.plannedEndAt, locale)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
