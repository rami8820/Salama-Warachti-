import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  MinusCircle,
  Printer,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatDateTime } from '../i18n/translations';
import { getFriendlyErrorMessage } from '../lib/firebase';
import { loadInspectionDetail } from '../services/inspectionService';
import type { Inspection, InspectionAnswer, StoredPhoto } from '../types';

export function InspectionReportView({
  inspection,
  onBack,
}: {
  inspection: Inspection;
  onBack: () => void;
}) {
  const { organization, locale, t, notify } = useApp();
  const BackIcon = locale === 'ar' ? ChevronRight : ChevronLeft;

  const [answers, setAnswers] = useState<InspectionAnswer[]>([]);
  const [photos, setPhotos] = useState<StoredPhoto[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!organization) return;
    let cancelled = false;
    setLoading(true);
    void loadInspectionDetail(organization.id, inspection.id)
      .then((res) => {
        if (cancelled) return;
        setAnswers(res.answers);
        setPhotos(res.photos);
      })
      .catch((err) => {
        if (!cancelled) notify('error', getFriendlyErrorMessage(err, locale));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [inspection.id, locale, notify, organization]);

  const photoMap = new Map(photos.map((p) => [p.id, p]));
  const signaturePhoto = inspection.signaturePhotoId ? photoMap.get(inspection.signaturePhotoId) : null;

  const shiftLabel = (s: Inspection['shift']) =>
    s === 'morning' ? t.shiftMorning : s === 'evening' ? t.shiftEvening : t.shiftNight;

  const formatAnswerValue = (a: InspectionAnswer) => {
    if (a.questionType === 'yes_no_na') {
      if (a.value === 'yes') return { label: t.yesCountLabel, Icon: CheckCircle2, cls: 'text-emerald-700 dark:text-emerald-300' };
      if (a.value === 'no') return { label: t.noCountLabel, Icon: XCircle, cls: 'text-red-700 dark:text-red-300' };
      return { label: t.naCountLabel, Icon: MinusCircle, cls: 'text-[#546469] dark:text-[#95a6ab]' };
    }
    return { label: a.value || '—', Icon: null, cls: 'text-[#1e2a2e] dark:text-[#edf2f0]' };
  };

  // Critical failures appear FIRST in reports
  const criticalFailures = answers.filter(
    (a) => a.critical && a.questionType === 'yes_no_na' && a.value === 'no'
  );
  const remainingAnswers = answers.filter(
    (a) => !(a.critical && a.questionType === 'yes_no_na' && a.value === 'no')
  );

  const renderAnswerRow = (a: InspectionAnswer) => {
    const val = formatAnswerValue(a);
    const ValIcon = val.Icon;
    const ph = a.photoId ? photoMap.get(a.photoId) : null;

    return (
      <div
        key={a.id}
        className="print-avoid-break space-y-2 border-b border-[#e3eae8] py-3 last:border-b-0 dark:border-[#243237]"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-[#546469] dark:text-[#95a6ab]">
              {a.sectionTitle}
              {a.critical && (
                <span className="ms-2 inline-flex items-center gap-1 font-semibold text-red-700 dark:text-red-300">
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  {t.criticalShort}
                </span>
              )}
            </p>
            <p className="text-sm font-semibold text-[#1e2a2e] dark:text-[#edf2f0]">{a.questionText}</p>
          </div>
          <span className={`inline-flex shrink-0 items-center gap-1 text-xs font-bold ${val.cls}`}>
            {ValIcon && <ValIcon className="h-4 w-4" aria-hidden="true" />}
            <span>{val.label}</span>
          </span>
        </div>

        {a.subAnswers.length > 0 && (
          <ul className="ms-4 space-y-1 border-s-2 border-[#d6dedc] ps-3 text-xs dark:border-[#2e3d42]">
            {a.subAnswers.map((sub) => (
              <li key={sub.id} className="flex items-center justify-between gap-2">
                <span>{sub.text}</span>
                <span className="font-semibold">
                  {sub.value === 'yes' ? t.yesCountLabel : sub.value === 'no' ? t.noCountLabel : t.naCountLabel}
                </span>
              </li>
            ))}
          </ul>
        )}

        {a.note && (
          <p className="text-xs text-[#546469] dark:text-[#b4c2c6]">{t.noteLabel}: {a.note}</p>
        )}

        {ph && (
          <img
            src={ph.dataUrl}
            alt={a.questionText}
            className="mt-2 max-h-48 rounded-xl border border-[#d6dedc] object-cover"
          />
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            aria-label={t.back}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#d6dedc] bg-white hover:bg-[#ecf0ee] dark:border-[#273438] dark:bg-[#172023]"
          >
            <BackIcon className="h-5 w-5" aria-hidden="true" />
          </button>
          <div>
            <h2 className="text-lg font-bold">{t.inspectionReportTitle}</h2>
            <p className="text-xs text-[#546469] dark:text-[#95a6ab]">{inspection.siteName}</p>
          </div>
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
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#d6dedc] pb-4 dark:border-[#2e3d42]">
          <div>
            <p className="text-xs font-semibold text-[#546469] dark:text-[#95a6ab]">{organization?.name}</p>
            <h3 className="text-xl font-bold">{inspection.templateTitle}</h3>
            <p className="mt-1 text-xs text-[#546469] dark:text-[#b4c2c6]">
              {inspection.siteName}
              <span className="mx-2 opacity-50">·</span>
              {shiftLabel(inspection.shift)}
              <span className="mx-2 opacity-50">·</span>
              {inspection.supervisorName}
              <span className="mx-2 opacity-50">·</span>
              <span className="font-mono tabular-nums">{formatDateTime(inspection.completedAt ?? inspection.createdAt, locale)}</span>
            </p>
          </div>
          <div className="text-end">
            <p className="text-xs text-[#546469] dark:text-[#95a6ab]">{t.scoreLabel}</p>
            <p className="font-mono text-3xl font-bold tabular-nums text-[#0f4c5c] dark:text-[#66bccf]">
              {inspection.scorePercent}%
            </p>
          </div>
        </div>

        {/* Summary KPIs */}
        <div className="print-avoid-break grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl bg-[#f4f6f5] p-3 dark:bg-[#0f1517]">
            <p className="text-xs text-[#546469]">{t.yesCountLabel}</p>
            <p className="font-mono text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">{inspection.yesCount}</p>
          </div>
          <div className="rounded-xl bg-[#f4f6f5] p-3 dark:bg-[#0f1517]">
            <p className="text-xs text-[#546469]">{t.noCountLabel}</p>
            <p className="font-mono text-xl font-bold tabular-nums text-red-700 dark:text-red-300">{inspection.noCount}</p>
          </div>
          <div className="rounded-xl bg-[#f4f6f5] p-3 dark:bg-[#0f1517]">
            <p className="text-xs text-[#546469]">{t.naCountLabel}</p>
            <p className="font-mono text-xl font-bold tabular-nums">{inspection.naCount}</p>
          </div>
          <div className="rounded-xl bg-[#f4f6f5] p-3 dark:bg-[#0f1517]">
            <p className="text-xs text-[#546469]">{t.statsCriticalFailures}</p>
            <p className="font-mono text-xl font-bold tabular-nums text-red-700 dark:text-red-300">{inspection.criticalFailureCount}</p>
          </div>
        </div>

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-14 animate-pulse rounded-xl bg-[#e6ecea] dark:bg-[#0f1517]" />
            ))}
          </div>
        ) : (
          <>
            {criticalFailures.length > 0 && (
              <section className="rounded-xl border border-red-300 bg-red-50/60 p-4 dark:border-red-900 dark:bg-red-950/25">
                <h4 className="mb-2 flex items-center gap-2 text-sm font-bold text-red-800 dark:text-red-300">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  <span>{t.criticalFindingsFirst} ({criticalFailures.length})</span>
                </h4>
                <div>{criticalFailures.map(renderAnswerRow)}</div>
              </section>
            )}

            <section>
              <h4 className="mb-2 text-sm font-bold">{t.allAnswersTitle}</h4>
              <div>{remainingAnswers.map(renderAnswerRow)}</div>
            </section>
          </>
        )}

        {/* Signature */}
        {signaturePhoto && (
          <div className="print-avoid-break border-t border-[#d6dedc] pt-4 dark:border-[#2e3d42]">
            <p className="mb-2 text-xs font-semibold text-[#546469] dark:text-[#95a6ab]">
              {t.supervisorSignatureTitle} — {inspection.supervisorName}
            </p>
            <img
              src={signaturePhoto.dataUrl}
              alt={t.supervisorSignatureTitle}
              className="max-h-28 rounded-xl border border-[#d6dedc] bg-white p-2"
            />
          </div>
        )}
      </article>
    </div>
  );
}
