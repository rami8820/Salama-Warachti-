import { getPtwRiskLabel, getPtwStatusLabel } from '../../data/seedPtw';
import type { Locale, PtwPermitStatus, PtwRiskLevel } from '../../types';

const STATUS_STYLES: Record<PtwPermitStatus, string> = {
  draft: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800/70 dark:text-slate-200 dark:border-slate-700',
  submitted: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-800',
  under_review: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800',
  approved: 'bg-teal-50 text-teal-800 border-teal-200 dark:bg-teal-950/60 dark:text-teal-200 dark:border-teal-800',
  active: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800',
  suspended: 'bg-orange-50 text-orange-800 border-orange-200 dark:bg-orange-950/60 dark:text-orange-200 dark:border-orange-800',
  rejected: 'bg-red-50 text-red-800 border-red-200 dark:bg-red-950/60 dark:text-red-200 dark:border-red-800',
  cancelled: 'bg-zinc-100 text-zinc-600 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700',
  expired: 'bg-rose-50 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800',
  closed: 'bg-[#e2eef1] text-[#0f4c5c] border-[#bfd5da] dark:bg-[#1e353b] dark:text-[#8fd3e2] dark:border-[#2c4f59]',
};

const RISK_STYLES: Record<PtwRiskLevel, string> = {
  low: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800',
  medium: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800',
  high: 'bg-orange-50 text-orange-800 border-orange-200 dark:bg-orange-950/60 dark:text-orange-200 dark:border-orange-800',
  critical: 'bg-red-50 text-red-800 border-red-200 dark:bg-red-950/60 dark:text-red-200 dark:border-red-800',
};

export function PtwStatusBadge({ status, locale }: { status: PtwPermitStatus; locale: Locale }) {
  return (
    <span className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-xs font-bold whitespace-nowrap ${STATUS_STYLES[status]}`}>
      {getPtwStatusLabel(status, locale)}
    </span>
  );
}

export function PtwRiskBadge({ level, locale }: { level: PtwRiskLevel; locale: Locale }) {
  return (
    <span className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-xs font-bold whitespace-nowrap ${RISK_STYLES[level]}`}>
      {getPtwRiskLabel(level, locale)}
    </span>
  );
}
