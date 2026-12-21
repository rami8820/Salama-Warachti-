import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  Camera,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatDateTime } from '../i18n/translations';
import { toLocalDateTimeInput } from '../lib/dateUtils';
import {
  extractFirestoreDiagnostics,
  getFriendlyErrorMessage,
  OperationType,
  type FirestoreDiagnostic,
} from '../lib/firebase';
import { compressImageFile } from '../lib/imageUtils';
import { FIELD_LIMITS } from '../lib/validation';
import {
  createNearMissReport,
  loadNearMissPhoto,
} from '../services/incidentService';
import type { InspectionShift, NearMissReport, Site } from '../types';

export function NearMissView({
  nearMisses,
  sites,
  loading,
  startInCreate = false,
  onClearStartInCreate,
  onChanged,
}: {
  nearMisses: NearMissReport[];
  sites: Site[];
  loading: boolean;
  startInCreate?: boolean;
  onClearStartInCreate?: () => void;
  onChanged: () => Promise<void>;
}) {
  const { organization, member, locale, t, notify } = useApp();
  const isViewer = member?.role === 'viewer';
  const BackIcon = locale === 'ar' ? ChevronRight : ChevronLeft;
  const activeSites = useMemo(() => sites.filter((s) => s.status === 'active'), [sites]);

  const [mode, setMode] = useState<'list' | 'create' | 'detail'>(startInCreate && !isViewer ? 'create' : 'list');
  const [selected, setSelected] = useState<NearMissReport | null>(null);
  const [detailPhoto, setDetailPhoto] = useState<string | null>(null);
  const [photoLoading, setPhotoLoading] = useState(false);

  const [siteFilter, setSiteFilter] = useState<string>('all');
  const [shiftFilter, setShiftFilter] = useState<'all' | InspectionShift>('all');

  // Quick form state
  const [siteId, setSiteId] = useState(activeSites[0]?.id ?? '');
  const [shift, setShift] = useState<InspectionShift>('morning');
  const [occurredAt, setOccurredAt] = useState(toLocalDateTimeInput());
  const [description, setDescription] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<FirestoreDiagnostic | null>(null);

  useEffect(() => {
    if (startInCreate && !isViewer) {
      setMode('create');
      onClearStartInCreate?.();
    }
  }, [isViewer, onClearStartInCreate, startInCreate]);

  useEffect(() => {
    if (!siteId && activeSites.length > 0) {
      setSiteId(activeSites[0].id);
    }
  }, [activeSites, siteId]);

  useEffect(() => {
    if (mode !== 'detail' || !selected || !organization || !selected.photoId) {
      setDetailPhoto(null);
      return;
    }
    let cancelled = false;
    setPhotoLoading(true);
    void loadNearMissPhoto(organization.id, selected.id, selected.photoId)
      .then((ph) => {
        if (!cancelled) setDetailPhoto(ph?.dataUrl ?? null);
      })
      .catch((err) => {
        if (!cancelled) notify('error', getFriendlyErrorMessage(err, locale));
      })
      .finally(() => {
        if (!cancelled) setPhotoLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [locale, mode, notify, organization, selected]);

  const shiftLabel = (s: InspectionShift) => {
    if (s === 'morning') return t.shiftMorning;
    if (s === 'evening') return t.shiftEvening;
    return t.shiftNight;
  };

  const filtered = useMemo(() => {
    return nearMisses.filter((nm) => {
      if (siteFilter !== 'all' && nm.siteId !== siteFilter) return false;
      if (shiftFilter !== 'all' && nm.shift !== shiftFilter) return false;
      return true;
    });
  }, [nearMisses, shiftFilter, siteFilter]);

  const resetForm = () => {
    setSiteId(activeSites[0]?.id ?? '');
    setShift('morning');
    setOccurredAt(toLocalDateTimeInput());
    setDescription('');
    setPhotoDataUrl(null);
  };

  const handlePickPhoto = async (file: File | null) => {
    if (!file) return;
    setBusy(true);
    try {
      const compressed = await compressImageFile(file);
      setPhotoDataUrl(compressed.dataUrl);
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
    if (!site || description.trim().length < FIELD_LIMITS.nearMissDescMin) {
      notify('error', t.errRequiredField);
      return;
    }

    setBusy(true);
    setSaveError(null);
    try {
      await createNearMissReport({
        orgId: organization.id,
        actor: member,
        siteId: site.id,
        siteName: site.name,
        shift,
        description: description.trim(),
        occurredAt,
        photoDataUrl,
      });
      notify('success', t.nearMissSavedSuccess);
      resetForm();
      setMode('list');
      await onChanged();
    } catch (err) {
      const diag = extractFirestoreDiagnostics(
        err,
        OperationType.WRITE,
        `organizations/${organization.id}/nearMisses`
      );
      setSaveError(diag);
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  // ---------- CREATE ----------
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
          <h2 className="text-lg font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{t.newNearMissButton}</h2>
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
                  <p className="font-bold">{t.nearMissSaveFailedTitle}</p>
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
            </div>
          </div>
        )}

        <form onSubmit={(e) => { void handleSubmit(e); }} className="space-y-4 rounded-2xl border border-[#d6dedc] bg-white p-5 dark:border-[#273438] dark:bg-[#172023]">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="nm-site" className="mb-1 block text-xs font-semibold">{t.selectSiteLabel} *</label>
              <select
                id="nm-site"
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
              <label htmlFor="nm-date" className="mb-1 block text-xs font-semibold">{t.occurredAtLabel} *</label>
              <input
                id="nm-date"
                type="datetime-local"
                dir="ltr"
                required
                value={occurredAt}
                onChange={(e) => setOccurredAt(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 font-mono text-sm dark:border-[#324247] dark:bg-[#0f1517]"
              />
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-semibold">{t.shiftLabel} *</span>
            <div className="grid grid-cols-3 gap-2">
              {(['morning', 'evening', 'night'] as InspectionShift[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setShift(s)}
                  className={`min-h-[48px] rounded-xl border text-xs font-semibold sm:text-sm ${
                    shift === s
                      ? 'border-[#0f4c5c] bg-[#e2eef1] text-[#0f4c5c] dark:border-[#5eb3c6] dark:bg-[#1e353b] dark:text-[#8fd3e2]'
                      : 'border-[#d6dedc] bg-[#f9fbfa] text-[#546469] dark:border-[#324247] dark:bg-[#0f1517]'
                  }`}
                >
                  {shiftLabel(s)}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="nm-desc" className="mb-1 block text-xs font-semibold">{t.nearMissDescLabel} *</label>
            <textarea
              id="nm-desc"
              required
              rows={4}
              minLength={FIELD_LIMITS.nearMissDescMin}
              maxLength={FIELD_LIMITS.nearMissDescMax}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t.nearMissDescPlaceholder}
              className="w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] p-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
            />
          </div>

          <div className="space-y-3 rounded-xl border border-[#d6dedc] bg-[#f9fbfa] p-4 dark:border-[#2e3d42] dark:bg-[#0f1517]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold">{t.nearMissPhotoOptional}</p>
              <label className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-[#0f4c5c] px-3.5 text-xs font-semibold text-white hover:bg-[#0b3a47] dark:bg-[#3f93a6] dark:text-[#0f1517]">
                <Camera className="h-4 w-4" aria-hidden="true" />
                <span>{photoDataUrl ? t.changePhoto : t.takeOrPickPhoto}</span>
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
            </div>

            {photoDataUrl && (
              <div className="relative inline-block overflow-hidden rounded-xl border border-[#d6dedc] dark:border-[#324247]">
                <img src={photoDataUrl} alt={t.nearMissPhotoOptional} className="max-h-48 w-auto object-cover" />
                <button
                  type="button"
                  onClick={() => setPhotoDataUrl(null)}
                  aria-label={t.removePhoto}
                  className="absolute end-2 top-2 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-red-700/90 text-white"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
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

  // ---------- DETAIL ----------
  if (mode === 'detail' && selected) {
    return (
      <div className="space-y-5">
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
            <h2 className="text-lg font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{t.nearMissDetailTitle}</h2>
            <p className="text-xs text-[#546469] dark:text-[#95a6ab]">
              {selected.siteName}
              <span className="mx-2 opacity-50" aria-hidden="true">·</span>
              {shiftLabel(selected.shift)}
            </p>
          </div>
        </div>

        <section className="space-y-4 rounded-2xl border border-[#d6dedc] bg-white p-5 dark:border-[#273438] dark:bg-[#172023]">
          <p className="font-mono text-xs text-[#546469] tabular-nums dark:text-[#95a6ab]">
            {formatDateTime(selected.occurredAt, locale)}
            <span className="mx-2 opacity-50" aria-hidden="true">·</span>
            <span className="font-sans">{selected.createdByName}</span>
          </p>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#1e2a2e] dark:text-[#edf2f0]">
            {selected.description}
          </p>

          {selected.photoId && (
            <div>
              {photoLoading ? (
                <div className="h-48 animate-pulse rounded-xl bg-[#e6ecea] dark:bg-[#0f1517]" />
              ) : detailPhoto ? (
                <img
                  src={detailPhoto}
                  alt={t.nearMissDetailTitle}
                  className="max-h-80 w-full rounded-xl border border-[#d6dedc] object-cover"
                />
              ) : null}
            </div>
          )}
        </section>
      </div>
    );
  }

  // ---------- LIST ----------
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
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
          <select
            aria-label={t.shiftLabel}
            value={shiftFilter}
            onChange={(e) => setShiftFilter(e.target.value as 'all' | InspectionShift)}
            className="min-h-[44px] rounded-xl border border-[#d6dedc] bg-white px-3 text-sm dark:border-[#324247] dark:bg-[#172023]"
          >
            <option value="all">{t.shiftFilterAll}</option>
            <option value="morning">{t.shiftMorning}</option>
            <option value="evening">{t.shiftEvening}</option>
            <option value="night">{t.shiftNight}</option>
          </select>
        </div>

        {!isViewer && activeSites.length > 0 && (
          <button
            type="button"
            onClick={() => {
              resetForm();
              setMode('create');
            }}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#0f4c5c] px-4 text-sm font-bold text-white hover:bg-[#0b3a47] dark:bg-[#3f93a6] dark:text-[#0f1517]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t.newNearMissButton}</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-2xl bg-[#e6ecea] dark:bg-[#172023]" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#c7d2cf] bg-white p-8 text-center text-sm text-[#546469] dark:border-[#2e3d42] dark:bg-[#172023]">
          {t.nearMissEmpty}
        </div>
      ) : (
        <div className="divide-y divide-[#e3eae8] overflow-hidden rounded-2xl border border-[#d6dedc] bg-white dark:divide-[#243237] dark:border-[#273438] dark:bg-[#172023]">
          {filtered.map((nm) => (
            <button
              key={nm.id}
              type="button"
              onClick={() => {
                setSelected(nm);
                setMode('detail');
              }}
              className="flex w-full flex-col gap-1.5 p-4 text-start transition-colors hover:bg-[#f9fbfa] dark:hover:bg-[#1c282c]"
            >
              <p className="line-clamp-2 text-sm font-semibold text-[#1e2a2e] dark:text-[#edf2f0]">
                {nm.description}
              </p>
              <p className="flex flex-wrap items-center gap-x-2 text-xs text-[#546469] dark:text-[#95a6ab]">
                <span>{nm.siteName}</span>
                <span aria-hidden="true">·</span>
                <span>{shiftLabel(nm.shift)}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{formatDateTime(nm.occurredAt, locale)}</span>
              </p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
