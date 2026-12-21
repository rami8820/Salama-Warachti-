import React, { useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ChevronRight,
  ChevronLeft,
  Edit3,
  MapPin,
  Plus,
  Layers,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getFriendlyErrorMessage } from '../lib/firebase';
import { FIELD_LIMITS } from '../lib/validation';
import { createSite, seedExampleSites, setSiteStatus, updateSite } from '../services/orgService';
import type { Site } from '../types';
import { ConfirmDialog } from './ConfirmDialog';

export function SitesView({
  sites,
  onSitesChanged,
  onBack,
  loading,
}: {
  sites: Site[];
  onSitesChanged: () => Promise<void>;
  onBack?: () => void;
  loading: boolean;
}) {
  const { organization, member, locale, t, notify } = useApp();
  const isManager = member?.role === 'manager';

  const [filter, setFilter] = useState<'active' | 'archived'>('active');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Site | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState('');
  const [busy, setBusy] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<Site | null>(null);

  const visibleSites = sites.filter((s) => s.status === filter);
  const BackIcon = locale === 'ar' ? ChevronRight : ChevronLeft;

  const openCreate = () => {
    setEditing(null);
    setName('');
    setType('');
    setModalOpen(true);
  };

  const openEdit = (site: Site) => {
    setEditing(site);
    setName(site.name);
    setType(site.type);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organization || !member) return;
    if (name.trim().length < FIELD_LIMITS.siteNameMin || type.trim().length < FIELD_LIMITS.siteTypeMin) {
      notify('error', t.errRequiredField);
      return;
    }

    setBusy(true);
    try {
      if (editing) {
        await updateSite({
          orgId: organization.id,
          actor: member,
          siteId: editing.id,
          name,
          type,
        });
      } else {
        await createSite({
          orgId: organization.id,
          actor: member,
          name,
          type,
        });
      }
      setModalOpen(false);
      notify('success', t.siteSaved);
      await onSitesChanged();
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveConfirm = async () => {
    if (!organization || !member || !archiveTarget) return;
    setBusy(true);
    try {
      await setSiteStatus({
        orgId: organization.id,
        actor: member,
        site: archiveTarget,
        status: 'archived',
      });
      setArchiveTarget(null);
      notify('success', t.siteArchived);
      await onSitesChanged();
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (site: Site) => {
    if (!organization || !member) return;
    setBusy(true);
    try {
      await setSiteStatus({
        orgId: organization.id,
        actor: member,
        site,
        status: 'active',
      });
      notify('success', t.siteRestored);
      await onSitesChanged();
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const handleSeed = async () => {
    if (!organization || !member) return;
    setBusy(true);
    try {
      await seedExampleSites({
        orgId: organization.id,
        actor: member,
        locale,
      });
      notify('success', t.seedSitesSuccess);
      await onSitesChanged();
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const activeCount = sites.filter((s) => s.status === 'active').length;
  const archivedCount = sites.filter((s) => s.status === 'archived').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label={t.back}
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#d6dedc] bg-white text-[#1e2a2e] hover:bg-[#ecf0ee] dark:border-[#273438] dark:bg-[#172023] dark:text-[#edf2f0]"
            >
              <BackIcon className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
          <div>
            <h1 className="text-xl font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{t.sitesTitle}</h1>
            <p className="text-sm text-[#546469] dark:text-[#95a6ab]">{t.sitesSubtitle}</p>
          </div>
        </div>

        {isManager && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#0f4c5c] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0b3a47] dark:bg-[#3f93a6] dark:text-[#0f1517] dark:hover:bg-[#5eb3c6]"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">{t.addSite}</span>
          </button>
        )}
      </div>

      {/* Filter segmented control */}
      <div className="inline-flex rounded-xl bg-[#e6ecea] p-1 dark:bg-[#172023]">
        <button
          type="button"
          onClick={() => setFilter('active')}
          className={`min-h-[44px] rounded-lg px-4 text-sm font-semibold transition-colors ${
            filter === 'active'
              ? 'bg-white text-[#0f4c5c] shadow-sm dark:bg-[#243237] dark:text-[#edf2f0]'
              : 'text-[#546469] hover:text-[#1e2a2e] dark:text-[#95a6ab]'
          }`}
        >
          {t.sitesFilterActive} ({activeCount})
        </button>
        <button
          type="button"
          onClick={() => setFilter('archived')}
          className={`min-h-[44px] rounded-lg px-4 text-sm font-semibold transition-colors ${
            filter === 'archived'
              ? 'bg-white text-[#0f4c5c] shadow-sm dark:bg-[#243237] dark:text-[#edf2f0]'
              : 'text-[#546469] hover:text-[#1e2a2e] dark:text-[#95a6ab]'
          }`}
        >
          {t.sitesFilterArchived} ({archivedCount})
        </button>
      </div>

      {/* Optional one-time seed banner for managers */}
      {isManager && organization && !organization.seedSitesLoaded && sites.length === 0 && !loading && (
        <div className="rounded-2xl border border-[#bfd5da] bg-[#eef5f7] p-5 dark:border-[#284750] dark:bg-[#14252b]">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-[#0f4c5c] dark:text-[#edf2f0]">{t.seedExampleSites}</p>
              <p className="mt-1 text-xs leading-relaxed text-[#546469] dark:text-[#b4c2c6]">{t.seedSitesHint}</p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                void handleSeed();
              }}
              className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-xl border border-[#0f4c5c] bg-white px-4 py-2.5 text-sm font-semibold text-[#0f4c5c] hover:bg-[#f4f8f9] disabled:opacity-50 dark:border-[#5eb3c6] dark:bg-[#172023] dark:text-[#8fd3e2]"
            >
              <Layers className="h-4 w-4" aria-hidden="true" />
              <span className="whitespace-nowrap">{t.seedExampleSites}</span>
            </button>
          </div>
        </div>
      )}

      {/* List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-2xl bg-[#e6ecea] dark:bg-[#172023]" />
          ))}
        </div>
      ) : visibleSites.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#c7d2cf] bg-white p-8 text-center dark:border-[#2e3d42] dark:bg-[#172023]">
          <MapPin className="mx-auto h-7 w-7 text-[#546469] dark:text-[#95a6ab]" aria-hidden="true" />
          <p className="mt-3 text-sm text-[#546469] dark:text-[#b4c2c6]">
            {filter === 'active'
              ? isManager
                ? t.sitesEmptyActive
                : t.sitesEmptyActiveReadOnly
              : t.sitesEmptyArchived}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#e3eae8] overflow-hidden rounded-2xl border border-[#d6dedc] bg-white dark:divide-[#243237] dark:border-[#273438] dark:bg-[#172023]">
          {visibleSites.map((site) => (
            <div
              key={site.id}
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-base font-semibold text-[#1e2a2e] dark:text-[#edf2f0]">
                  {site.name}
                </h2>
                <p className="mt-0.5 text-xs text-[#546469] dark:text-[#95a6ab]">
                  <span>{site.type}</span>
                  {site.isExample && (
                    <>
                      <span className="mx-2 opacity-50" aria-hidden="true">·</span>
                      <span>{t.exampleLabel}</span>
                    </>
                  )}
                </p>
              </div>

              {isManager && (
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEdit(site)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#d6dedc] px-3.5 text-sm font-medium text-[#1e2a2e] hover:bg-[#f4f6f5] dark:border-[#324247] dark:text-[#edf2f0] dark:hover:bg-[#1f2d32]"
                  >
                    <Edit3 className="h-4 w-4" aria-hidden="true" />
                    <span>{t.edit}</span>
                  </button>

                  {site.status === 'active' ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setArchiveTarget(site)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-amber-200 px-3.5 text-sm font-medium text-amber-800 hover:bg-amber-50 disabled:opacity-50 dark:border-amber-900 dark:text-amber-300 dark:hover:bg-amber-950/40"
                    >
                      <Archive className="h-4 w-4" aria-hidden="true" />
                      <span>{t.archive}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        void handleRestore(site);
                      }}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-emerald-200 px-3.5 text-sm font-medium text-emerald-800 hover:bg-emerald-50 disabled:opacity-50 dark:border-emerald-900 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
                    >
                      <ArchiveRestore className="h-4 w-4" aria-hidden="true" />
                      <span>{t.restore}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="site-modal-title"
        >
          <div className="w-full max-w-md rounded-t-3xl border border-[#d6dedc] bg-white p-6 shadow-xl dark:border-[#273438] dark:bg-[#172023] sm:rounded-2xl">
            <div className="flex items-center justify-between">
              <h2 id="site-modal-title" className="text-lg font-bold">
                {editing ? t.editSite : t.addSite}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label={t.close}
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#546469] hover:bg-[#ecf0ee] dark:text-[#95a6ab]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                void handleSave(e);
              }}
              className="mt-4 space-y-4"
            >
              <div>
                <label htmlFor="site-name" className="mb-1.5 block text-sm font-medium">
                  {t.siteNameLabel}
                </label>
                <input
                  id="site-name"
                  type="text"
                  required
                  minLength={FIELD_LIMITS.siteNameMin}
                  maxLength={FIELD_LIMITS.siteNameMax}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t.siteNamePlaceholder}
                  className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                />
              </div>

              <div>
                <label htmlFor="site-type" className="mb-1.5 block text-sm font-medium">
                  {t.siteTypeLabel}
                </label>
                <input
                  id="site-type"
                  type="text"
                  required
                  minLength={FIELD_LIMITS.siteTypeMin}
                  maxLength={FIELD_LIMITS.siteTypeMax}
                  value={type}
                  onChange={(e) => setType(e.target.value)}
                  placeholder={t.siteTypePlaceholder}
                  className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                />
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[48px] flex-1 rounded-xl border border-[#d6dedc] px-4 text-sm font-semibold hover:bg-[#f4f6f5] dark:border-[#324247] dark:hover:bg-[#1e2a2e]"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[48px] flex-1 rounded-xl bg-[#0f4c5c] px-4 text-sm font-semibold text-white hover:bg-[#0b3a47] disabled:opacity-60 dark:bg-[#3f93a6] dark:text-[#0f1517]"
                >
                  {busy ? t.saving : t.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={t.archiveSiteConfirmTitle}
        description={t.archiveSiteConfirmDesc}
        confirmLabel={t.archive}
        cancelLabel={t.cancel}
        busy={busy}
        onConfirm={() => {
          void handleArchiveConfirm();
        }}
        onCancel={() => setArchiveTarget(null)}
      />
    </div>
  );
}
