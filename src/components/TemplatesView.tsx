import React, { useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  Copy,
  Edit3,
  FileText,
  Layers,
  ListChecks,
  Plus,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getFriendlyErrorMessage } from '../lib/firebase';
import { FIELD_LIMITS } from '../lib/validation';
import {
  createTemplate,
  duplicateTemplate,
  seedExampleTemplates,
  setTemplateStatus,
  updateTemplate,
} from '../services/templateService';
import type { ChecklistTemplate, Site } from '../types';
import { TemplateBuilderView } from './TemplateBuilderView';

export function TemplatesView({
  templates,
  sites = [],
  loading,
  onChanged,
}: {
  templates: ChecklistTemplate[];
  sites?: Site[];
  loading: boolean;
  onChanged: () => Promise<void>;
}) {
  const { organization, member, locale, t, notify } = useApp();
  const isManager = member?.role === 'manager';
  const activeSites = sites.filter((s) => s.status === 'active');

  const [filter, setFilter] = useState<'active' | 'archived'>('active');
  const [selected, setSelected] = useState<ChecklistTemplate | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ChecklistTemplate | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [tplSiteIds, setTplSiteIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  if (selected) {
    return (
      <TemplateBuilderView
        template={selected}
        onBack={() => setSelected(null)}
        onTemplateUpdated={onChanged}
      />
    );
  }

  const visible = templates.filter((tpl) => tpl.status === filter);
  const activeCount = templates.filter((tpl) => tpl.status === 'active').length;
  const archivedCount = templates.filter((tpl) => tpl.status === 'archived').length;

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setCategory('');
    setDescription('');
    setTplSiteIds([]);
    setModalOpen(true);
  };

  const openEdit = (tpl: ChecklistTemplate) => {
    setEditing(tpl);
    setTitle(tpl.title);
    setCategory(tpl.category);
    setDescription(tpl.description);
    setTplSiteIds(tpl.siteIds ?? []);
    setModalOpen(true);
  };

  const toggleTplSite = (siteId: string) => {
    setTplSiteIds((prev) =>
      prev.includes(siteId) ? prev.filter((id) => id !== siteId) : [...prev, siteId]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organization || !member || title.trim().length < FIELD_LIMITS.templateTitleMin) {
      notify('error', t.errRequiredField);
      return;
    }
    setBusy(true);
    try {
      if (editing) {
        await updateTemplate({
          orgId: organization.id,
          actor: member,
          templateId: editing.id,
          title,
          category,
          description,
          siteIds: tplSiteIds,
        });
      } else {
        await createTemplate({
          orgId: organization.id,
          actor: member,
          title,
          category,
          description,
          siteIds: tplSiteIds,
        });
      }
      setModalOpen(false);
      notify('success', t.templateSaved);
      await onChanged();
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const handleDuplicate = async (tpl: ChecklistTemplate) => {
    if (!organization || !member) return;
    setBusy(true);
    try {
      await duplicateTemplate({
        orgId: organization.id,
        actor: member,
        source: tpl,
        copySuffix: locale === 'ar' ? 'نسخة' : 'copie',
      });
      notify('success', t.templateDuplicated);
      await onChanged();
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleStatus = async (tpl: ChecklistTemplate) => {
    if (!organization || !member) return;
    const next = tpl.status === 'active' ? 'archived' : 'active';
    setBusy(true);
    try {
      await setTemplateStatus({ orgId: organization.id, actor: member, template: tpl, status: next });
      notify('success', next === 'archived' ? t.templateArchived : t.templateRestored);
      await onChanged();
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
      await seedExampleTemplates({ orgId: organization.id, actor: member, locale });
      notify('success', t.seedTemplatesSuccess);
      await onChanged();
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{t.templatesTitle}</h2>
          <p className="text-xs text-[#546469] dark:text-[#95a6ab]">{t.templatesSubtitle}</p>
        </div>

        {isManager && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#0f4c5c] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0b3a47] dark:bg-[#3f93a6] dark:text-[#0f1517]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t.addTemplate}</span>
          </button>
        )}
      </div>

      {/* Filter */}
      <div className="inline-flex rounded-xl bg-[#e6ecea] p-1 dark:bg-[#172023]">
        <button
          type="button"
          onClick={() => setFilter('active')}
          className={`min-h-[44px] rounded-lg px-4 text-sm font-semibold ${
            filter === 'active'
              ? 'bg-white text-[#0f4c5c] shadow-sm dark:bg-[#243237] dark:text-[#edf2f0]'
              : 'text-[#546469] dark:text-[#95a6ab]'
          }`}
        >
          {t.sitesFilterActive} ({activeCount})
        </button>
        <button
          type="button"
          onClick={() => setFilter('archived')}
          className={`min-h-[44px] rounded-lg px-4 text-sm font-semibold ${
            filter === 'archived'
              ? 'bg-white text-[#0f4c5c] shadow-sm dark:bg-[#243237] dark:text-[#edf2f0]'
              : 'text-[#546469] dark:text-[#95a6ab]'
          }`}
        >
          {t.sitesFilterArchived} ({archivedCount})
        </button>
      </div>

      {/* Explicit one-time seed banner */}
      {isManager && organization && !organization.seedTemplatesLoaded && templates.length === 0 && !loading && (
        <div className="rounded-2xl border border-[#bfd5da] bg-[#eef5f7] p-5 dark:border-[#284750] dark:bg-[#14252b]">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-[#0f4c5c] dark:text-[#edf2f0]">{t.seedTemplatesButton}</p>
              <p className="mt-1 text-xs text-[#546469] dark:text-[#b4c2c6]">{t.seedTemplatesHint}</p>
              <p className="mt-1 text-xs font-medium text-amber-800 dark:text-amber-300">{t.seedExampleDisclaimer}</p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => { void handleSeed(); }}
              className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-xl border border-[#0f4c5c] bg-white px-4 text-sm font-semibold text-[#0f4c5c] hover:bg-[#f4f8f9] disabled:opacity-50 dark:border-[#5eb3c6] dark:bg-[#172023] dark:text-[#8fd3e2]"
            >
              <Layers className="h-4 w-4" aria-hidden="true" />
              <span className="whitespace-nowrap">{t.seedTemplatesButton}</span>
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-[#e6ecea] dark:bg-[#172023]" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#c7d2cf] bg-white p-8 text-center dark:border-[#2e3d42] dark:bg-[#172023]">
          <FileText className="mx-auto h-7 w-7 text-[#546469] dark:text-[#95a6ab]" aria-hidden="true" />
          <p className="mt-3 text-sm text-[#546469] dark:text-[#b4c2c6]">
            {filter === 'active' ? t.templatesEmptyActive : t.templatesEmptyArchived}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#e3eae8] overflow-hidden rounded-2xl border border-[#d6dedc] bg-white dark:divide-[#243237] dark:border-[#273438] dark:bg-[#172023]">
          {visible.map((tpl) => (
            <div key={tpl.id} className="flex flex-col gap-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h3 className="text-base font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{tpl.title}</h3>
                  {tpl.description && (
                    <p className="mt-0.5 text-xs text-[#546469] dark:text-[#b4c2c6]">{tpl.description}</p>
                  )}
                  <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-[#546469] dark:text-[#95a6ab]">
                    {tpl.category && <span>{tpl.category}</span>}
                    {tpl.category && <span aria-hidden="true">·</span>}
                    <span>{tpl.sectionCount} {t.sectionsCountLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{tpl.questionCount} {t.questionsCountLabel}</span>
                    {tpl.isExample && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-amber-800 dark:text-amber-300">
                          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                          {t.exampleLabel}
                        </span>
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelected(tpl)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#e2eef1] px-3.5 text-sm font-semibold text-[#0f4c5c] hover:bg-[#d2e5ea] dark:bg-[#1e353b] dark:text-[#8fd3e2]"
                >
                  <ListChecks className="h-4 w-4" aria-hidden="true" />
                  <span>{t.manageQuestions}</span>
                </button>

                {isManager && (
                  <>
                    <button
                      type="button"
                      onClick={() => openEdit(tpl)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#d6dedc] px-3 text-sm font-medium hover:bg-[#f4f6f5] dark:border-[#324247]"
                    >
                      <Edit3 className="h-4 w-4" aria-hidden="true" />
                      <span>{t.edit}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => { void handleDuplicate(tpl); }}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#d6dedc] px-3 text-sm font-medium hover:bg-[#f4f6f5] disabled:opacity-50 dark:border-[#324247]"
                    >
                      <Copy className="h-4 w-4" aria-hidden="true" />
                      <span>{t.duplicateTemplate}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => { void handleToggleStatus(tpl); }}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-amber-200 px-3 text-sm font-medium text-amber-800 hover:bg-amber-50 disabled:opacity-50 dark:border-amber-900 dark:text-amber-300"
                    >
                      {tpl.status === 'active' ? (
                        <>
                          <Archive className="h-4 w-4" aria-hidden="true" />
                          <span>{t.archive}</span>
                        </>
                      ) : (
                        <>
                          <ArchiveRestore className="h-4 w-4" aria-hidden="true" />
                          <span>{t.restore}</span>
                        </>
                      )}
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Template Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-t-3xl border border-[#d6dedc] bg-white p-6 shadow-xl dark:border-[#273438] dark:bg-[#172023] sm:rounded-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">{editing ? t.editTemplate : t.addTemplate}</h2>
              <button type="button" onClick={() => setModalOpen(false)} aria-label={t.close} className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#546469]">
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={(e) => { void handleSave(e); }} className="mt-4 space-y-4">
              <div>
                <label htmlFor="tpl-title" className="mb-1.5 block text-sm font-medium">{t.templateTitleLabel}</label>
                <input
                  id="tpl-title"
                  type="text"
                  required
                  minLength={FIELD_LIMITS.templateTitleMin}
                  maxLength={FIELD_LIMITS.templateTitleMax}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t.templateTitlePlaceholder}
                  className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                />
              </div>
              <div>
                <label htmlFor="tpl-cat" className="mb-1.5 block text-sm font-medium">{t.templateCategoryLabel}</label>
                <input
                  id="tpl-cat"
                  type="text"
                  maxLength={FIELD_LIMITS.templateCategoryMax}
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder={t.templateCategoryPlaceholder}
                  className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                />
              </div>
              <div>
                <label htmlFor="tpl-desc" className="mb-1.5 block text-sm font-medium">{t.templateDescLabel}</label>
                <textarea
                  id="tpl-desc"
                  rows={2}
                  maxLength={FIELD_LIMITS.templateDescMax}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={t.templateDescPlaceholder}
                  className="w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] p-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                />
              </div>
              {activeSites.length > 0 && (
                <div>
                  <span className="mb-1.5 block text-sm font-medium">{t.templateSitesLabel}</span>
                  <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-xl border border-[#d6dedc] p-2 dark:border-[#324247]">
                    {activeSites.map((s) => (
                      <label
                        key={s.id}
                        className="flex min-h-[40px] cursor-pointer items-center gap-2.5 rounded-lg px-2 hover:bg-[#f4f6f5] dark:hover:bg-[#1f2d32]"
                      >
                        <input
                          type="checkbox"
                          checked={tplSiteIds.includes(s.id)}
                          onChange={() => toggleTplSite(s.id)}
                          className="h-4 w-4 accent-[#0f4c5c]"
                        />
                        <span className="text-sm">{s.name}</span>
                      </label>
                    ))}
                  </div>
                  <p className="mt-1 text-xs text-[#546469] dark:text-[#95a6ab]">
                    {t.templateAssignedSitesHint}
                  </p>
                </div>
              )}
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="min-h-[48px] flex-1 rounded-xl border border-[#d6dedc] text-sm font-semibold dark:border-[#324247]">
                  {t.cancel}
                </button>
                <button type="submit" disabled={busy} className="min-h-[48px] flex-1 rounded-xl bg-[#0f4c5c] text-sm font-semibold text-white dark:bg-[#3f93a6] dark:text-[#0f1517]">
                  {busy ? t.saving : t.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
