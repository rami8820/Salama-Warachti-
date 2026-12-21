import { Download, Printer } from 'lucide-react';
import { getPtwStatusLabel } from '../../data/seedPtw';
import { useApp } from '../../context/AppContext';
import { formatDateTime, formatNumber } from '../../i18n/translations';
import { getEffectivePermitStatus } from '../../services/ptwRules';
import type { Permit, PtwSettings } from '../../types';

export function PtwReportsView({
  permits,
  settings,
}: {
  permits: Permit[];
  settings: PtwSettings | null;
}) {
  const { organization, locale } = useApp();
  const ar = locale === 'ar';

  const exportCsv = () => {
    const header = [
      'PermitNumber',
      'Type',
      'Status',
      'Site',
      'Location',
      'Contractor',
      'Start',
      'End',
      'ResidualRisk',
      'Approvals',
      'LOTO',
    ];
    const escape = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = permits.map((p) =>
      [
        p.permitNumber,
        ar ? p.typeNameAr : p.typeNameFr,
        getEffectivePermitStatus(p),
        p.siteName,
        p.exactLocation,
        p.contractor,
        p.plannedStartAt,
        p.plannedEndAt,
        p.highestResidualRisk,
        `${p.approvedStepsCount}/${p.requiredStepsCount}`,
        p.lotoRequired ? (p.lotoDeisolated ? 'Deisolated' : p.lotoVerified ? 'Verified' : 'Required') : 'No',
      ]
        .map(escape)
        .join(',')
    );
    const csv = '\uFEFF' + [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ptw-report-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold">{ar ? 'سجل وتقارير تصاريح العمل' : 'Rapports PTW'}</h2>
          <p className="text-xs text-[#546469] dark:text-[#95a6ab]">
            {ar
              ? `إجمالي السجلات: ${formatNumber(permits.length, locale)} — جاهز للطباعة بصيغة A4 أو التصدير CSV`
              : `${formatNumber(permits.length, locale)} permis — prêt pour impression A4 ou export CSV`}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={exportCsv}
            disabled={permits.length === 0}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#d6dedc] bg-white px-3.5 text-xs font-bold disabled:opacity-50 dark:border-[#324247] dark:bg-[#172023]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#0f4c5c] px-4 text-xs font-bold text-white dark:bg-[#3f93a6] dark:text-[#0f1517]"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            <span>{ar ? 'طباعة / PDF' : 'Imprimer / PDF'}</span>
          </button>
        </div>
      </div>

      <article className="print-sheet overflow-x-auto rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023]">
        <div className="mb-4 flex items-center justify-between border-b border-[#e3eae8] pb-3 dark:border-[#243237]">
          <div>
            <h3 className="text-lg font-bold">{organization?.name}</h3>
            <p className="text-xs text-[#546469] dark:text-[#95a6ab]">
              {ar ? 'سجل تصاريح العمل (Permit to Work Register)' : 'Registre des permis de travail (PTW)'}
            </p>
          </div>
          {settings?.orgLogoDataUrl && (
            <img src={settings.orgLogoDataUrl} alt="logo" className="h-12 w-auto object-contain" />
          )}
        </div>
        {permits.length === 0 ? (
          <p className="py-6 text-center text-sm text-[#546469]">{ar ? 'لا توجد تصاريح مسجّلة.' : 'Aucun permis.'}</p>
        ) : (
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-[#f4f6f5] text-start dark:bg-[#0f1517]">
                <th className="border border-[#d6dedc] p-2 dark:border-[#273438]">{ar ? 'الرقم' : 'N°'}</th>
                <th className="border border-[#d6dedc] p-2 dark:border-[#273438]">{ar ? 'النوع' : 'Type'}</th>
                <th className="border border-[#d6dedc] p-2 dark:border-[#273438]">{ar ? 'الموقع' : 'Site'}</th>
                <th className="border border-[#d6dedc] p-2 dark:border-[#273438]">{ar ? 'الحالة' : 'Statut'}</th>
                <th className="border border-[#d6dedc] p-2 dark:border-[#273438]">{ar ? 'الفترة' : 'Période'}</th>
                <th className="border border-[#d6dedc] p-2 dark:border-[#273438]">{ar ? 'المخاطر' : 'Risque'}</th>
              </tr>
            </thead>
            <tbody>
              {permits.map((p) => (
                <tr key={p.id}>
                  <td dir="ltr" className="border border-[#d6dedc] p-2 font-mono font-bold dark:border-[#273438]">{p.permitNumber}</td>
                  <td className="border border-[#d6dedc] p-2 dark:border-[#273438]">{ar ? p.typeNameAr : p.typeNameFr}</td>
                  <td className="border border-[#d6dedc] p-2 dark:border-[#273438]">{p.siteName}</td>
                  <td className="border border-[#d6dedc] p-2 dark:border-[#273438]">{getPtwStatusLabel(getEffectivePermitStatus(p), locale)}</td>
                  <td dir="ltr" className="border border-[#d6dedc] p-2 font-mono tabular-nums dark:border-[#273438]">{formatDateTime(p.plannedStartAt, locale)}</td>
                  <td className="border border-[#d6dedc] p-2 dark:border-[#273438]">{p.highestResidualRisk}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </article>
    </div>
  );
}
