import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatDateTime } from '../i18n/translations';
import { getDeclarationCountdown, toLocalDateTimeInput } from '../lib/dateUtils';
import {
  extractFirestoreDiagnostics,
  getFriendlyErrorMessage,
  OperationType,
  type FirestoreDiagnostic,
} from '../lib/firebase';
import { compressImageFile } from '../lib/imageUtils';
import { FIELD_LIMITS } from '../lib/validation';
import {
  createAccidentReport,
  loadAccidentPhotos,
  markAccidentDeclared,
  uploadSingleAccidentPhoto,
  type WriteFailureDetail,
} from '../services/incidentService';
import type {
  AccidentCategory,
  AccidentReport,
  AccidentSeverity,
  Site,
  StoredPhoto,
} from '../types';
import { ConfirmDialog } from './ConfirmDialog';

type AccidentFilter = 'all' | 'open' | 'declared';

export function AccidentsView({
  accidents,
  sites,
  loading,
  startInCreate = false,
  onClearStartInCreate,
  initialAccidentId = null,
  onConsumeInitialAccident,
  onChanged,
}: {
  accidents: AccidentReport[];
  sites: Site[];
  loading: boolean;
  startInCreate?: boolean;
  onClearStartInCreate?: () => void;
  initialAccidentId?: string | null;
  onConsumeInitialAccident?: () => void;
  onChanged: () => Promise<void>;
}) {
  const { organization, member, locale, t, notify } = useApp();
  const isViewer = member?.role === 'viewer';
  const isManager = member?.role === 'manager';
  const BackIcon = locale === 'ar' ? ChevronRight : ChevronLeft;
  const activeSites = useMemo(() => sites.filter((s) => s.status === 'active'), [sites]);

  const [mode, setMode] = useState<'list' | 'create' | 'detail'>(startInCreate && !isViewer ? 'create' : 'list');
  const [selected, setSelected] = useState<AccidentReport | null>(null);
  const [filter, setFilter] = useState<AccidentFilter>('all');
  const [siteFilter, setSiteFilter] = useState<string>('all');
  const [tick, setTick] = useState<number>(Date.now());

  // Detail state
  const [detailPhotos, setDetailPhotos] = useState<StoredPhoto[]>([]);
  const [photosLoading, setPhotosLoading] = useState(false);
  const [confirmDeclare, setConfirmDeclare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<FirestoreDiagnostic | null>(null);
  const [partialFailures, setPartialFailures] = useState<WriteFailureDetail[]>([]);
  const [retryingKey, setRetryingKey] = useState<string | null>(null);

  // Create form state
  const [siteId, setSiteId] = useState<string>(activeSites[0]?.id ?? '');
  const [injuredName, setInjuredName] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [occurredAt, setOccurredAt] = useState(toLocalDateTimeInput());
  const [severity, setSeverity] = useState<AccidentSeverity>('no_stoppage');
  const [category, setCategory] = useState<AccidentCategory>('fall');
  const [circumstances, setCircumstances] = useState('');
  const [takenTo, setTakenTo] = useState('');
  const [thirdParty, setThirdParty] = useState('');
  const [employerReservations, setEmployerReservations] = useState('');
  const [pendingPhotos, setPendingPhotos] = useState<string[]>([]);

  useEffect(() => {
    if (startInCreate && !isViewer) {
      setSaveError(null);
      setMode('create');
      onClearStartInCreate?.();
    }
  }, [isViewer, onClearStartInCreate, startInCreate]);

  useEffect(() => {
    if (!initialAccidentId) return;
    const match = accidents.find((a) => a.id === initialAccidentId);
    if (match) {
      setSelected(match);
      setMode('detail');
      onConsumeInitialAccident?.();
    }
  }, [accidents, initialAccidentId, onConsumeInitialAccident]);

  useEffect(() => {
    if (!selected) return;
    const live = accidents.find((a) => a.id === selected.id);
    if (live && (live.status !== selected.status || live.photoIds.length !== selected.photoIds.length)) {
      setSelected(live);
    }
  }, [accidents, selected]);

  useEffect(() => {
    if (!siteId && activeSites.length > 0) {
      setSiteId(activeSites[0].id);
    }
  }, [activeSites, siteId]);

  // Refresh countdown every 60s
  useEffect(() => {
    const id = window.setInterval(() => setTick(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (mode !== 'detail' || !selected || !organization) return;
    if (selected.photoIds.length === 0) {
      setDetailPhotos([]);
      return;
    }
    let cancelled = false;
    setPhotosLoading(true);
    void loadAccidentPhotos(organization.id, selected.id)
      .then((list) => {
        if (!cancelled) setDetailPhotos(list);
      })
      .catch((err) => {
        if (!cancelled) notify('error', getFriendlyErrorMessage(err, locale));
      })
      .finally(() => {
        if (!cancelled) setPhotosLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [locale, mode, notify, organization, selected]);

  const severityLabel = (val: AccidentSeverity) => {
    if (val === 'no_stoppage') return t.severityNoStoppage;
    if (val === 'over_24h') return t.severityOver24h;
    return t.severityDeath;
  };

  const categoryLabel = (val: AccidentCategory) => {
    switch (val) {
      case 'fall': return t.catFall;
      case 'struck_by_object': return t.catStruckByObject;
      case 'crushing': return t.catCrushing;
      case 'electrical': return t.catElectrical;
      case 'burn': return t.catBurn;
      case 'cargo_handling': return t.catCargoHandling;
      case 'other': return t.catOther;
    }
  };

  const filtered = useMemo(() => {
    return accidents.filter((a) => {
      if (siteFilter !== 'all' && a.siteId !== siteFilter) return false;
      if (filter !== 'all' && a.status !== filter) return false;
      return true;
    });
  }, [accidents, filter, siteFilter]);

  const resetForm = () => {
    setSiteId(activeSites[0]?.id ?? '');
    setInjuredName('');
    setJobTitle('');
    setOccurredAt(toLocalDateTimeInput());
    setSeverity('no_stoppage');
    setCategory('fall');
    setCircumstances('');
    setTakenTo('');
    setThirdParty('');
    setEmployerReservations('');
    setPendingPhotos([]);
  };

  const handlePickPhoto = async (file: File | null) => {
    if (!file) return;
    if (pendingPhotos.length >= FIELD_LIMITS.accidentPhotosMax) {
      notify('error', t.accidentMaxPhotosError);
      return;
    }
    setBusy(true);
    try {
      const compressed = await compressImageFile(file);
      setPendingPhotos((prev) => [...prev, compressed.dataUrl].slice(0, FIELD_LIMITS.accidentPhotosMax));
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'INVALID_IMAGE_TYPE') notify('error', t.photoInvalidType);
      else if (code === 'IMAGE_TOO_LARGE') notify('error', t.photoTooLargeError);
      else notify('error', t.errGeneric);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organization || !member) return;
    const site = activeSites.find((s) => s.id === siteId);
    if (!site || injuredName.trim().length < FIELD_LIMITS.injuredNameMin || circumstances.trim().length < FIELD_LIMITS.circumstancesMin) {
      notify('error', t.errRequiredField);
      return;
    }

    setBusy(true);
    setSaveError(null);
    setPartialFailures([]);
    try {
      const result = await createAccidentReport({
        orgId: organization.id,
        actor: member,
        siteId: site.id,
        siteName: site.name,
        injuredName: injuredName.trim(),
        jobTitle: jobTitle.trim(),
        occurredAt,
        severity,
        category,
        circumstances: circumstances.trim(),
        takenTo: takenTo.trim(),
        thirdParty: thirdParty.trim(),
        employerReservations: employerReservations.trim(),
        photoDataUrls: pendingPhotos,
      });

      if (result.failures.length > 0) {
        setPartialFailures(result.failures);
      } else {
        notify('success', t.accidentSavedSuccess);
      }

      resetForm();
      setMode('list');
      await onChanged();
    } catch (err) {
      const diag = extractFirestoreDiagnostics(
        err,
        OperationType.CREATE,
        `organizations/${organization.id}/accidents`
      );
      setSaveError(diag);
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const handleRetryPhoto = async (failure: WriteFailureDetail, key: string) => {
    if (!organization || !member || !failure.accidentId || !failure.dataUrl) return;
    setRetryingKey(key);
    try {
      const res = await uploadSingleAccidentPhoto({
        orgId: organization.id,
        actor: member,
        accidentId: failure.accidentId,
        dataUrl: failure.dataUrl,
        photoIndex: failure.photoIndex ?? 1,
        existingPhotoId: failure.existingPhotoId,
      });
      if (res.ok) {
        setPartialFailures((prev) =>
          prev.filter(
            (item) =>
              !(
                item.step === 'photo' &&
                item.accidentId === failure.accidentId &&
                item.photoIndex === failure.photoIndex
              )
          )
        );
        notify('success', t.accidentPhotoRetrySuccess);
        await onChanged();
      } else {
        setPartialFailures((prev) =>
          prev.map((item) =>
            item.step === 'photo' &&
            item.accidentId === failure.accidentId &&
            item.photoIndex === failure.photoIndex
              ? res.failure
              : item
          )
        );
        notify('error', res.failure.message);
      }
    } finally {
      setRetryingKey(null);
    }
  };

  const handleMarkDeclared = async () => {
    if (!organization || !member || !selected || !isManager) return;
    setBusy(true);
    try {
      await markAccidentDeclared({
        orgId: organization.id,
        actor: member,
        accident: selected,
      });
      setConfirmDeclare(false);
      setSelected({
        ...selected,
        status: 'declared',
        declaredByUid: member.uid,
        declaredByName: member.displayName,
        declaredAt: new Date(),
      });
      notify('success', t.accidentDeclaredSuccess);
      await onChanged();
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const renderCountdownBadge = (accident: AccidentReport) => {
    if (accident.status === 'declared') {
      return (
        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          <span>{t.accidentStatusDeclared}</span>
        </span>
      );
    }
    const cd = getDeclarationCountdown(accident.occurredAt, new Date(tick));
    const cls = cd.overdue
      ? 'text-red-800 dark:text-red-300'
      : cd.isUrgent
      ? 'text-amber-800 dark:text-amber-300'
      : 'text-[#0f4c5c] dark:text-[#66bccf]';
    const Icon = cd.overdue ? AlertOctagon : Clock;
    const prefix = cd.overdue ? t.declarationOverduePrefix : t.declarationRemainingPrefix;
    return (
      <span className={`inline-flex shrink-0 items-center gap-1 font-mono text-xs font-semibold tabular-nums ${cls}`}>
        <Icon className="h-4 w-4" aria-hidden="true" />
        <span>
          {prefix} {cd.hours}{t.hoursShort} {cd.minutes}{t.minutesShort}
        </span>
      </span>
    );
  };

  // ---------- CREATE FORM ----------
  if (mode === 'create') {
    return (
      <div className="space-y-5">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMode('list')}
            aria-label={t.back}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#d6dedc] bg-white hover:bg-[#ecf0ee] dark:border-[#273438] dark:bg-[#172023]"
          >
            <BackIcon className="h-5 w-5" aria-hidden="true" />
          </button>
          <div>
            <h2 className="text-lg font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{t.newAccidentButton}</h2>
            <p className="text-xs text-[#546469] dark:text-[#95a6ab]">{t.declarationRuleNote}</p>
          </div>
        </div>

        {saveError && (
          <div
            role="alert"
            className="space-y-2 rounded-2xl border-2 border-red-400 bg-red-50 p-4 text-sm text-red-950 dark:border-red-800 dark:bg-red-950/60 dark:text-red-100"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0 text-red-700 dark:text-red-300" aria-hidden="true" />
                <div>
                  <p className="font-bold">{t.accidentSaveFailedTitle}</p>
                  <p className="mt-0.5 text-xs">{getFriendlyErrorMessage(saveError.message || saveError.code, locale)}</p>
                </div>
              </div>
              <button
                type="button"
                aria-label={t.close}
                onClick={() => setSaveError(null)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg hover:bg-red-100 dark:hover:bg-red-900/50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div
              dir="ltr"
              className="rounded-xl border border-red-200 bg-white/80 p-2.5 font-mono text-[11px] leading-relaxed text-red-900 break-all dark:border-red-900 dark:bg-[#0f1517] dark:text-red-200"
            >
              <div><span className="font-bold">{t.diagCodeLabel}:</span> {saveError.code}</div>
              <div><span className="font-bold">{t.diagOpLabel}:</span> {saveError.operation}</div>
              <div><span className="font-bold">{t.diagPathLabel}:</span> {saveError.path}</div>
              <div className="mt-1 opacity-80">
                site={siteId} · occurredAt={occurredAt} · injLen={injuredName.trim().length} · circLen={circumstances.trim().length} · photos={pendingPhotos.length} · role={member?.role ?? '-'}
              </div>
            </div>
          </div>
        )}

        <form onSubmit={(e) => { void handleSubmit(e); }} className="space-y-4 rounded-2xl border border-[#d6dedc] bg-white p-5 dark:border-[#273438] dark:bg-[#172023]">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="acc-site" className="mb-1 block text-xs font-semibold">{t.selectSiteLabel} *</label>
              <select
                id="acc-site"
                required
                value={siteId}
                onChange={(e) => setSiteId(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
              >
                {activeSites.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="acc-date" className="mb-1 block text-xs font-semibold">{t.occurredAtLabel} *</label>
              <input
                id="acc-date"
                type="datetime-local"
                dir="ltr"
                required
                value={occurredAt}
                onChange={(e) => setOccurredAt(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 font-mono text-sm dark:border-[#324247] dark:bg-[#0f1517]"
              />
            </div>

            <div>
              <label htmlFor="acc-injured" className="mb-1 block text-xs font-semibold">{t.injuredNameLabel} *</label>
              <input
                id="acc-injured"
                type="text"
                required
                minLength={FIELD_LIMITS.injuredNameMin}
                maxLength={FIELD_LIMITS.injuredNameMax}
                value={injuredName}
                onChange={(e) => setInjuredName(e.target.value)}
                placeholder={t.injuredNamePlaceholder}
                className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
              />
            </div>

            <div>
              <label htmlFor="acc-job" className="mb-1 block text-xs font-semibold">{t.jobTitleLabel}</label>
              <input
                id="acc-job"
                type="text"
                maxLength={FIELD_LIMITS.jobTitleMax}
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder={t.jobTitlePlaceholder}
                className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
              />
            </div>

            <div>
              <label htmlFor="acc-taken" className="mb-1 block text-xs font-semibold">{t.takenToLabel}</label>
              <input
                id="acc-taken"
                type="text"
                maxLength={FIELD_LIMITS.takenToMax}
                value={takenTo}
                onChange={(e) => setTakenTo(e.target.value)}
                placeholder={t.takenToPlaceholder}
                className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
              />
            </div>

            <div>
              <label htmlFor="acc-severity" className="mb-1 block text-xs font-semibold">{t.severityLabel} *</label>
              <select
                id="acc-severity"
                value={severity}
                onChange={(e) => setSeverity(e.target.value as AccidentSeverity)}
                className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
              >
                <option value="no_stoppage">{t.severityNoStoppage}</option>
                <option value="over_24h">{t.severityOver24h}</option>
                <option value="death">{t.severityDeath}</option>
              </select>
            </div>

            <div>
              <label htmlFor="acc-category" className="mb-1 block text-xs font-semibold">{t.categoryLabel} *</label>
              <select
                id="acc-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as AccidentCategory)}
                className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
              >
                <option value="fall">{t.catFall}</option>
                <option value="struck_by_object">{t.catStruckByObject}</option>
                <option value="crushing">{t.catCrushing}</option>
                <option value="electrical">{t.catElectrical}</option>
                <option value="burn">{t.catBurn}</option>
                <option value="cargo_handling">{t.catCargoHandling}</option>
                <option value="other">{t.catOther}</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="acc-circ" className="mb-1 block text-xs font-semibold">{t.circumstancesLabel} *</label>
            <textarea
              id="acc-circ"
              required
              rows={4}
              minLength={FIELD_LIMITS.circumstancesMin}
              maxLength={FIELD_LIMITS.circumstancesMax}
              value={circumstances}
              onChange={(e) => setCircumstances(e.target.value)}
              placeholder={t.circumstancesPlaceholder}
              className="w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] p-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="acc-third" className="mb-1 block text-xs font-semibold">{t.thirdPartyLabel}</label>
              <input
                id="acc-third"
                type="text"
                maxLength={FIELD_LIMITS.thirdPartyMax}
                value={thirdParty}
                onChange={(e) => setThirdParty(e.target.value)}
                placeholder={t.thirdPartyPlaceholder}
                className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
              />
            </div>

            <div>
              <label htmlFor="acc-res" className="mb-1 block text-xs font-semibold">{t.employerReservationsLabel}</label>
              <input
                id="acc-res"
                type="text"
                maxLength={FIELD_LIMITS.reservationsMax}
                value={employerReservations}
                onChange={(e) => setEmployerReservations(e.target.value)}
                placeholder={t.employerReservationsPlaceholder}
                className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
              />
            </div>
          </div>

          {/* Up to 4 compressed photos */}
          <div className="space-y-3 rounded-xl border border-[#d6dedc] bg-[#f9fbfa] p-4 dark:border-[#2e3d42] dark:bg-[#0f1517]">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold">{t.accidentPhotosLabel} ({pendingPhotos.length}/{FIELD_LIMITS.accidentPhotosMax})</p>
                <p className="text-xs text-[#546469] dark:text-[#95a6ab]">{t.accidentPhotosHint}</p>
              </div>
              {pendingPhotos.length < FIELD_LIMITS.accidentPhotosMax && (
                <label className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-[#0f4c5c] px-3.5 text-xs font-semibold text-white hover:bg-[#0b3a47] dark:bg-[#3f93a6] dark:text-[#0f1517]">
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>{t.addPhotoButton}</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      void handlePickPhoto(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              )}
            </div>

            {pendingPhotos.length > 0 && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {pendingPhotos.map((src, idx) => (
                  <div key={idx} className="relative overflow-hidden rounded-xl border border-[#d6dedc] dark:border-[#324247]">
                    <img src={src} alt={`${t.accidentPhotosLabel} ${idx + 1}`} className="h-28 w-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setPendingPhotos((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={t.removePhoto}
                      className="absolute end-1.5 top-1.5 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-red-700/90 text-white"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setMode('list')}
              className="min-h-[48px] rounded-xl border border-[#d6dedc] px-5 text-sm font-semibold dark:border-[#324247]"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={busy || activeSites.length === 0}
              className="min-h-[48px] rounded-xl bg-[#0f4c5c] px-6 text-sm font-bold text-white hover:bg-[#0b3a47] disabled:opacity-50 dark:bg-[#3f93a6] dark:text-[#0f1517]"
            >
              {busy ? t.saving : t.save}
            </button>
          </div>
        </form>
      </div>
    );
  }

  // ---------- DETAIL & PRINTABLE VIEW ----------
  if (mode === 'detail' && selected) {
    const cd = getDeclarationCountdown(selected.occurredAt, new Date(tick));

    return (
      <div className="space-y-5">
        {/* Action bar (hidden when printing) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setMode('list');
                setSelected(null);
              }}
              aria-label={t.back}
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#d6dedc] bg-white hover:bg-[#ecf0ee] dark:border-[#273438] dark:bg-[#172023]"
            >
              <BackIcon className="h-5 w-5" aria-hidden="true" />
            </button>
            <div>
              <h2 className="text-lg font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{t.accidentDetailTitle}</h2>
              <p className="text-xs text-[#546469] dark:text-[#95a6ab]">{selected.siteName}</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-[#0f4c5c] bg-white px-4 text-sm font-semibold text-[#0f4c5c] hover:bg-[#eef5f7] dark:border-[#5eb3c6] dark:bg-[#172023] dark:text-[#8fd3e2]"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              <span>{t.printSummaryButton}</span>
            </button>
            {isManager && selected.status === 'open' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDeclare(true)}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>{t.markAsDeclared}</span>
              </button>
            )}
          </div>
        </div>

        {/* Countdown status strip (screen only) */}
        <div
          className={`no-print flex flex-col gap-1.5 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
            selected.status === 'declared'
              ? 'border-emerald-300 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/30'
              : cd.overdue
              ? 'border-red-300 bg-red-50/80 dark:border-red-800 dark:bg-red-950/30'
              : cd.isUrgent
              ? 'border-amber-300 bg-amber-50/80 dark:border-amber-800 dark:bg-amber-950/30'
              : 'border-[#bfd5da] bg-[#eef5f7] dark:border-[#284750] dark:bg-[#14252b]'
          }`}
        >
          <div>
            <p className="text-sm font-bold text-[#1e2a2e] dark:text-[#edf2f0]">
              {selected.status === 'declared' ? t.accidentStatusDeclared : t.declarationCountdownTitle}
            </p>
            <p className="text-xs text-[#546469] dark:text-[#b4c2c6]">
              {selected.status === 'declared'
                ? `${t.declaredByLabel}: ${selected.declaredByName ?? '—'} · ${formatDateTime(selected.declaredAt, locale)}`
                : `${t.deadlineLabel}: ${formatDateTime(cd.deadline, locale)} — ${t.declarationRuleNote}`}
            </p>
          </div>
          {renderCountdownBadge(selected)}
        </div>

        {/* Printable Summary Sheet (renders nicely both on screen and in print RTL/LTR) */}
        <article className="print-sheet space-y-5 rounded-2xl border border-[#d6dedc] bg-white p-6 text-[#1e2a2e] dark:border-[#273438] dark:bg-[#172023] dark:text-[#edf2f0]">
          {/* Mandatory Unofficial Form Warning */}
          <div className="print-avoid-break flex items-start gap-3 rounded-xl border-2 border-amber-500 bg-amber-50 p-4 text-amber-950 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold">{t.unofficialFormWarningTitle}</p>
              <p className="mt-1 text-xs leading-relaxed">{t.unofficialFormWarningDesc}</p>
            </div>
          </div>

          {/* Organization header */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#d6dedc] pb-4 dark:border-[#2e3d42]">
            <div>
              <p className="text-xs font-semibold text-[#546469] dark:text-[#95a6ab]">{t.printOrgHeader}</p>
              <h3 className="text-lg font-bold">{organization?.name}</h3>
              <p className="text-xs text-[#546469] dark:text-[#b4c2c6]">
                {t.employerNumberLabel}: <span className="font-mono tabular-nums">{organization?.employerNumber}</span>
                <span className="mx-2 opacity-50">·</span>
                {organization?.wilaya}
              </p>
            </div>
            <div className="text-xs text-[#546469] dark:text-[#b4c2c6]">
              <p>{t.printReportGeneratedAt}</p>
              <p className="font-mono font-semibold tabular-nums text-[#1e2a2e] dark:text-[#edf2f0]">
                {formatDateTime(new Date(), locale)}
              </p>
            </div>
          </div>

          {/* Accident structured data */}
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-semibold text-[#546469] dark:text-[#95a6ab]">{t.injuredNameLabel}</dt>
              <dd className="mt-0.5 text-sm font-bold">{selected.injuredName}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-[#546469] dark:text-[#95a6ab]">{t.jobTitleLabel}</dt>
              <dd className="mt-0.5 text-sm">{selected.jobTitle || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-[#546469] dark:text-[#95a6ab]">{t.selectSiteLabel}</dt>
              <dd className="mt-0.5 text-sm">{selected.siteName}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-[#546469] dark:text-[#95a6ab]">{t.accidentReportedByLabel}</dt>
              <dd className="mt-0.5 text-sm font-semibold">{selected.createdByName}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-[#546469] dark:text-[#95a6ab]">{t.occurredAtLabel}</dt>
              <dd className="mt-0.5 font-mono text-sm tabular-nums">{formatDateTime(selected.occurredAt, locale)}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-[#546469] dark:text-[#95a6ab]">{t.severityLabel}</dt>
              <dd className="mt-0.5 text-sm font-semibold">{severityLabel(selected.severity)}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-[#546469] dark:text-[#95a6ab]">{t.categoryLabel}</dt>
              <dd className="mt-0.5 text-sm">{categoryLabel(selected.category)}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-[#546469] dark:text-[#95a6ab]">{t.takenToLabel}</dt>
              <dd className="mt-0.5 text-sm">{selected.takenTo || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-[#546469] dark:text-[#95a6ab]">{t.thirdPartyLabel}</dt>
              <dd className="mt-0.5 text-sm">{selected.thirdParty || '—'}</dd>
            </div>
          </dl>

          <div className="print-avoid-break border-t border-[#e3eae8] pt-4 dark:border-[#2e3d42]">
            <h4 className="text-xs font-semibold text-[#546469] dark:text-[#95a6ab]">{t.circumstancesLabel}</h4>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">{selected.circumstances}</p>
          </div>

          {selected.employerReservations && (
            <div className="print-avoid-break border-t border-[#e3eae8] pt-4 dark:border-[#2e3d42]">
              <h4 className="text-xs font-semibold text-[#546469] dark:text-[#95a6ab]">{t.employerReservationsLabel}</h4>
              <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">{selected.employerReservations}</p>
            </div>
          )}

          {/* Photos grid (shown on screen and print) */}
          {selected.photoIds.length > 0 && (
            <div className="print-avoid-break border-t border-[#e3eae8] pt-4 dark:border-[#2e3d42]">
              <h4 className="mb-3 text-xs font-semibold text-[#546469] dark:text-[#95a6ab]">{t.printPhotosTitle}</h4>
              {photosLoading ? (
                <div className="grid grid-cols-2 gap-3">
                  {selected.photoIds.map((id) => (
                    <div key={id} className="h-40 animate-pulse rounded-xl bg-[#e6ecea] dark:bg-[#0f1517]" />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {detailPhotos.map((ph, idx) => (
                    <img
                      key={ph.id}
                      src={ph.dataUrl}
                      alt={`${t.printPhotosTitle} ${idx + 1}`}
                      className="max-h-64 w-full rounded-xl border border-[#d6dedc] object-cover"
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          <p className="border-t border-[#e3eae8] pt-3 text-xs text-[#546469] dark:border-[#2e3d42] dark:text-[#95a6ab]">
            {t.declarationRuleNote}
          </p>
        </article>

        <ConfirmDialog
          open={confirmDeclare}
          title={t.markAsDeclaredConfirmTitle}
          description={t.markAsDeclaredConfirmDesc}
          confirmLabel={t.markAsDeclared}
          cancelLabel={t.cancel}
          busy={busy}
          onCancel={() => setConfirmDeclare(false)}
          onConfirm={() => { void handleMarkDeclared(); }}
        />
      </div>
    );
  }

  // ---------- LIST VIEW ----------
  const openCount = accidents.filter((a) => a.status === 'open').length;
  const declaredCount = accidents.filter((a) => a.status === 'declared').length;

  return (
    <div className="space-y-4">
      {partialFailures.length > 0 && (
        <div
          role="alert"
          className="space-y-2.5 rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-100"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
              <p className="font-bold">{t.accidentPartialSaveTitle}</p>
            </div>
            <button
              type="button"
              aria-label={t.close}
              onClick={() => setPartialFailures([])}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/50"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <div className="space-y-2">
            {partialFailures.map((f, idx) => {
              const key = `${f.step}_${f.accidentId ?? ''}_${f.photoIndex ?? idx}`;
              const isRetrying = retryingKey === key;
              const line =
                f.step === 'photo'
                  ? t.accidentPartialSavePhotoLine.replace('{index}', String(f.photoIndex ?? idx + 1))
                  : f.step === 'auditLog'
                  ? t.accidentPartialSaveAuditLine
                  : t.accidentSaveFailedTitle;
              return (
                <div
                  key={key}
                  className="rounded-xl border border-amber-200 bg-white/85 p-2.5 text-xs dark:border-amber-800 dark:bg-[#0f1517]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold text-amber-950 dark:text-amber-200">{line}</p>
                    {f.step === 'photo' && f.accidentId && f.dataUrl && (
                      <button
                        type="button"
                        disabled={isRetrying || retryingKey !== null}
                        onClick={() => { void handleRetryPhoto(f, key); }}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0f4c5c] px-3 text-xs font-bold text-white hover:bg-[#0b3a47] disabled:opacity-50 dark:bg-[#3f93a6] dark:text-[#0f1517]"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${isRetrying ? 'animate-spin' : ''}`} aria-hidden="true" />
                        <span>{isRetrying ? t.accidentPhotoRetrying : t.accidentRetryPhotoBtn}</span>
                      </button>
                    )}
                  </div>
                  <div dir="ltr" className="mt-1 font-mono text-[11px] leading-relaxed text-[#1e2a2e] break-all dark:text-[#d6e1e4]">
                    <span><span className="font-bold">{t.diagCodeLabel}:</span> {f.code}</span>
                    <span className="mx-2 opacity-40">·</span>
                    <span><span className="font-bold">{t.diagOpLabel}:</span> {f.operation}</span>
                    <div><span className="font-bold">{t.diagPathLabel}:</span> {f.path}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2 text-xs text-[#546469] dark:text-[#95a6ab]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0f4c5c] dark:text-[#66bccf]" aria-hidden="true" />
          <p>{t.declarationRuleNote}</p>
        </div>

        {!isViewer && activeSites.length > 0 && (
          <button
            type="button"
            onClick={() => {
              resetForm();
              setSaveError(null);
              setMode('create');
            }}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#0f4c5c] px-4 text-sm font-bold text-white hover:bg-[#0b3a47] dark:bg-[#3f93a6] dark:text-[#0f1517]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t.newAccidentButton}</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1 rounded-xl bg-[#e6ecea] p-1 dark:bg-[#172023]">
          {(
            [
              { id: 'all', label: `${t.accidentFilterAll} (${accidents.length})` },
              { id: 'open', label: `${t.accidentFilterOpen} (${openCount})` },
              { id: 'declared', label: `${t.accidentFilterDeclared} (${declaredCount})` },
            ] as Array<{ id: AccidentFilter; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[42px] rounded-lg px-3 text-xs font-semibold ${
                filter === tab.id
                  ? 'bg-white text-[#0f4c5c] shadow-sm dark:bg-[#243237] dark:text-[#edf2f0]'
                  : 'text-[#546469] dark:text-[#95a6ab]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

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

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-[#e6ecea] dark:bg-[#172023]" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#c7d2cf] bg-white p-8 text-center text-sm text-[#546469] dark:border-[#2e3d42] dark:bg-[#172023]">
          {t.accidentsEmpty}
        </div>
      ) : (
        <div className="divide-y divide-[#e3eae8] overflow-hidden rounded-2xl border border-[#d6dedc] bg-white dark:divide-[#243237] dark:border-[#273438] dark:bg-[#172023]">
          {filtered.map((acc) => (
            <button
              key={acc.id}
              type="button"
              onClick={() => {
                setSelected(acc);
                setMode('detail');
              }}
              className="flex w-full flex-col gap-2 p-4 text-start transition-colors hover:bg-[#f9fbfa] dark:hover:bg-[#1c282c]"
            >
              <div className="flex w-full flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{acc.injuredName}</p>
                  <p className="text-xs text-[#546469] dark:text-[#95a6ab]">
                    {acc.siteName}
                    <span className="mx-2 opacity-50" aria-hidden="true">·</span>
                    {severityLabel(acc.severity)}
                    <span className="mx-2 opacity-50" aria-hidden="true">·</span>
                    {categoryLabel(acc.category)}
                  </p>
                </div>
                {renderCountdownBadge(acc)}
              </div>
              <p className="font-mono text-xs text-[#546469] tabular-nums dark:text-[#95a6ab]">
                {t.accidentReportedByLabel}: {acc.createdByName}
                <span className="mx-2 opacity-50" aria-hidden="true">·</span>
                {formatDateTime(acc.occurredAt, locale)}
                {acc.photoIds.length > 0 && (
                  <>
                    <span className="mx-2 opacity-50" aria-hidden="true">·</span>
                    <span>{t.printPhotosTitle}: {acc.photoIds.length}</span>
                  </>
                )}
              </p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
