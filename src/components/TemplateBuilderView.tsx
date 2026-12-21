import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Camera,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getFriendlyErrorMessage } from '../lib/firebase';
import { FIELD_LIMITS, generateDocId } from '../lib/validation';
import {
  createSection,
  deleteQuestion,
  deleteSectionWithQuestions,
  loadTemplateDetail,
  reorderQuestions,
  reorderSections,
  saveQuestion,
  updateSectionTitle,
} from '../services/templateService';
import type {
  ChecklistTemplate,
  QuestionType,
  SubQuestion,
  SubQuestionTrigger,
  TemplateQuestion,
  TemplateSection,
} from '../types';
import { ConfirmDialog } from './ConfirmDialog';

export function TemplateBuilderView({
  template: initialTemplate,
  onBack,
  onTemplateUpdated,
}: {
  template: ChecklistTemplate;
  onBack: () => void;
  onTemplateUpdated: () => Promise<void>;
}) {
  const { organization, member, locale, t, notify } = useApp();
  const isManager = member?.role === 'manager';
  const BackIcon = locale === 'ar' ? ChevronRight : ChevronLeft;

  const [template, setTemplate] = useState<ChecklistTemplate>(initialTemplate);
  const [sections, setSections] = useState<TemplateSection[]>([]);
  const [questions, setQuestions] = useState<TemplateQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Section modal
  const [sectionModal, setSectionModal] = useState(false);
  const [editingSection, setEditingSection] = useState<TemplateSection | null>(null);
  const [sectionTitle, setSectionTitle] = useState('');
  const [deleteSectionTarget, setDeleteSectionTarget] = useState<TemplateSection | null>(null);

  // Question modal
  const [qModal, setQModal] = useState(false);
  const [qSectionId, setQSectionId] = useState('');
  const [editingQ, setEditingQ] = useState<TemplateQuestion | null>(null);
  const [qText, setQText] = useState('');
  const [qType, setQType] = useState<QuestionType>('yes_no_na');
  const [qOptions, setQOptions] = useState<string[]>([]);
  const [qPhotoReq, setQPhotoReq] = useState(false);
  const [qCritical, setQCritical] = useState(false);
  const [qSubs, setQSubs] = useState<SubQuestion[]>([]);

  const reload = useCallback(async () => {
    if (!organization) return;
    setLoading(true);
    try {
      const detail = await loadTemplateDetail(organization.id, template.id);
      setSections(detail.sections);
      setQuestions(detail.questions);
      setTemplate((prev) => ({
        ...prev,
        sectionCount: detail.sections.length,
        questionCount: detail.questions.length,
      }));
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setLoading(false);
    }
  }, [locale, notify, organization, template.id]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const openAddSection = () => {
    setEditingSection(null);
    setSectionTitle('');
    setSectionModal(true);
  };

  const openEditSection = (sec: TemplateSection) => {
    setEditingSection(sec);
    setSectionTitle(sec.title);
    setSectionModal(true);
  };

  const handleSaveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organization || sectionTitle.trim().length < FIELD_LIMITS.sectionTitleMin) {
      notify('error', t.errRequiredField);
      return;
    }
    setBusy(true);
    try {
      if (editingSection) {
        await updateSectionTitle({
          orgId: organization.id,
          templateId: template.id,
          sectionId: editingSection.id,
          title: sectionTitle,
        });
      } else {
        await createSection({
          orgId: organization.id,
          template: { ...template, sectionCount: sections.length },
          title: sectionTitle,
          order: sections.length,
        });
      }
      setSectionModal(false);
      await reload();
      await onTemplateUpdated();
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const moveSection = async (index: number, delta: number) => {
    if (!organization) return;
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= sections.length) return;
    const copy = [...sections];
    const [item] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, item);
    setSections(copy);
    try {
      await reorderSections({ orgId: organization.id, templateId: template.id, sections: copy });
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
      await reload();
    }
  };

  const confirmDeleteSection = async () => {
    if (!organization || !deleteSectionTarget) return;
    const remainingSecs = sections.filter((s) => s.id !== deleteSectionTarget.id).length;
    const remainingQs = questions.filter((q) => q.sectionId !== deleteSectionTarget.id).length;
    setBusy(true);
    try {
      await deleteSectionWithQuestions({
        orgId: organization.id,
        template,
        sectionId: deleteSectionTarget.id,
        remainingSectionsCount: remainingSecs,
        remainingQuestionsCount: remainingQs,
      });
      setDeleteSectionTarget(null);
      await reload();
      await onTemplateUpdated();
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const openAddQuestion = (sectionId: string) => {
    setEditingQ(null);
    setQSectionId(sectionId);
    setQText('');
    setQType('yes_no_na');
    setQOptions(['', '']);
    setQPhotoReq(false);
    setQCritical(false);
    setQSubs([]);
    setQModal(true);
  };

  const openEditQuestion = (q: TemplateQuestion) => {
    setEditingQ(q);
    setQSectionId(q.sectionId);
    setQText(q.text);
    setQType(q.type);
    setQOptions(q.options.length > 0 ? [...q.options] : ['', '']);
    setQPhotoReq(q.photoRequired);
    setQCritical(q.critical);
    setQSubs(q.subQuestions.map((s) => ({ ...s })));
    setQModal(true);
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organization || qText.trim().length < FIELD_LIMITS.questionTextMin) {
      notify('error', t.errRequiredField);
      return;
    }
    const cleanOptions = qOptions.map((o) => o.trim()).filter(Boolean);
    if (qType === 'single_choice' && cleanOptions.length === 0) {
      notify('error', t.errRequiredField);
      return;
    }

    const sectionQs = questions.filter((q) => q.sectionId === qSectionId);
    setBusy(true);
    try {
      await saveQuestion({
        orgId: organization.id,
        template,
        sectionId: qSectionId,
        existingQuestion: editingQ,
        text: qText,
        type: qType,
        order: editingQ ? editingQ.order : sectionQs.length,
        options: cleanOptions,
        photoRequired: qPhotoReq,
        critical: qCritical,
        subQuestions: qSubs,
        newTotalQuestionCount: editingQ ? questions.length : questions.length + 1,
      });
      setQModal(false);
      await reload();
      await onTemplateUpdated();
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const moveQuestion = async (sectionId: string, index: number, delta: number) => {
    if (!organization) return;
    const secQs = questions
      .filter((q) => q.sectionId === sectionId)
      .sort((a, b) => a.order - b.order);
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= secQs.length) return;
    const copy = [...secQs];
    const [item] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, item);
    try {
      await reorderQuestions({ orgId: organization.id, templateId: template.id, questions: copy });
      await reload();
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    }
  };

  const handleDeleteQuestion = async (q: TemplateQuestion) => {
    if (!organization) return;
    setBusy(true);
    try {
      await deleteQuestion({
        orgId: organization.id,
        template,
        questionId: q.id,
        newTotalQuestionCount: questions.length - 1,
      });
      await reload();
      await onTemplateUpdated();
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const typeLabel = (type: QuestionType) => {
    switch (type) {
      case 'yes_no_na': return t.qTypeYesNoNa;
      case 'short_text': return t.qTypeShortText;
      case 'number': return t.qTypeNumber;
      case 'single_choice': return t.qTypeSingleChoice;
    }
  };

  const triggerLabel = (tr: SubQuestionTrigger) =>
    tr === 'yes' ? t.triggerYes : tr === 'no' ? t.triggerNo : t.triggerAlways;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            aria-label={t.back}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#d6dedc] bg-white text-[#1e2a2e] hover:bg-[#ecf0ee] dark:border-[#273438] dark:bg-[#172023] dark:text-[#edf2f0]"
          >
            <BackIcon className="h-5 w-5" aria-hidden="true" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{template.title}</h1>
            <p className="text-xs text-[#546469] dark:text-[#95a6ab]">
              {sections.length} {t.sectionsCountLabel}
              <span className="mx-2 opacity-50" aria-hidden="true">·</span>
              {questions.length} {t.questionsCountLabel}
            </p>
          </div>
        </div>

        {isManager && (
          <button
            type="button"
            onClick={openAddSection}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#0f4c5c] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0b3a47] dark:bg-[#3f93a6] dark:text-[#0f1517]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t.addSection}</span>
          </button>
        )}
      </div>

      {template.isExample && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t.seedExampleDisclaimer}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div key={i} className="h-32 animate-pulse rounded-2xl bg-[#e6ecea] dark:bg-[#172023]" />
          ))}
        </div>
      ) : sections.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#c7d2cf] bg-white p-8 text-center text-sm text-[#546469] dark:border-[#2e3d42] dark:bg-[#172023]">
          {t.emptySections}
        </div>
      ) : (
        <div className="space-y-4">
          {sections.map((sec, sIdx) => {
            const secQuestions = questions
              .filter((q) => q.sectionId === sec.id)
              .sort((a, b) => a.order - b.order);

            return (
              <section
                key={sec.id}
                className="overflow-hidden rounded-2xl border border-[#d6dedc] bg-white dark:border-[#273438] dark:bg-[#172023]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e3eae8] bg-[#f7f9f8] px-4 py-3 dark:border-[#243237] dark:bg-[#131b1e]">
                  <h2 className="text-base font-bold text-[#1e2a2e] dark:text-[#edf2f0]">
                    {sIdx + 1}. {sec.title}
                  </h2>
                  {isManager && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={sIdx === 0}
                        aria-label={t.moveUp}
                        onClick={() => { void moveSection(sIdx, -1); }}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#546469] hover:bg-[#e6ecea] disabled:opacity-30 dark:hover:bg-[#243237]"
                      >
                        <ArrowUp className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={sIdx === sections.length - 1}
                        aria-label={t.moveDown}
                        onClick={() => { void moveSection(sIdx, 1); }}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#546469] hover:bg-[#e6ecea] disabled:opacity-30 dark:hover:bg-[#243237]"
                      >
                        <ArrowDown className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={t.editSection}
                        onClick={() => openEditSection(sec)}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#546469] hover:bg-[#e6ecea] dark:hover:bg-[#243237]"
                      >
                        <Edit3 className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={t.delete}
                        onClick={() => setDeleteSectionTarget(sec)}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="divide-y divide-[#e3eae8] dark:divide-[#243237]">
                  {secQuestions.length === 0 ? (
                    <p className="p-4 text-center text-xs text-[#546469] dark:text-[#95a6ab]">
                      {t.emptyQuestionsInSection}
                    </p>
                  ) : (
                    secQuestions.map((q, qIdx) => (
                      <div key={q.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-[#1e2a2e] dark:text-[#edf2f0]">
                            {q.text}
                          </p>
                          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#546469] dark:text-[#95a6ab]">
                            <span>{typeLabel(q.type)}</span>
                            {q.critical && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 font-semibold text-red-700 dark:text-red-300">
                                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                                  {t.criticalShort}
                                </span>
                              </>
                            )}
                            {q.photoRequired && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1">
                                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                                  {t.photoRequiredShort}
                                </span>
                              </>
                            )}
                          </p>

                          {q.subQuestions.length > 0 && (
                            <ul className="mt-2 space-y-1 ps-4 text-xs text-[#546469] dark:text-[#b4c2c6]">
                              {q.subQuestions.map((sq) => (
                                <li key={sq.id}>
                                  <span className="font-medium text-[#0f4c5c] dark:text-[#66bccf]">
                                    [{triggerLabel(sq.trigger)}]
                                  </span>{' '}
                                  {sq.text}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>

                        {isManager && (
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              disabled={qIdx === 0}
                              aria-label={t.moveUp}
                              onClick={() => { void moveQuestion(sec.id, qIdx, -1); }}
                              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#546469] hover:bg-[#ecf0ee] disabled:opacity-30"
                            >
                              <ArrowUp className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={qIdx === secQuestions.length - 1}
                              aria-label={t.moveDown}
                              onClick={() => { void moveQuestion(sec.id, qIdx, 1); }}
                              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#546469] hover:bg-[#ecf0ee] disabled:opacity-30"
                            >
                              <ArrowDown className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label={t.editQuestion}
                              onClick={() => openEditQuestion(q)}
                              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#546469] hover:bg-[#ecf0ee]"
                            >
                              <Edit3 className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              aria-label={t.delete}
                              onClick={() => { void handleDeleteQuestion(q); }}
                              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-red-700 hover:bg-red-50 dark:text-red-300"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {isManager && (
                  <div className="border-t border-[#e3eae8] p-3 dark:border-[#243237]">
                    <button
                      type="button"
                      onClick={() => openAddQuestion(sec.id)}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#b6c6c2] px-4 text-sm font-semibold text-[#0f4c5c] hover:bg-[#f4f8f9] dark:border-[#324247] dark:text-[#66bccf] dark:hover:bg-[#1c282c]"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      <span>{t.addQuestion}</span>
                    </button>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Section Modal */}
      {sectionModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-t-3xl border border-[#d6dedc] bg-white p-6 shadow-xl dark:border-[#273438] dark:bg-[#172023] sm:rounded-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">{editingSection ? t.editSection : t.addSection}</h2>
              <button type="button" onClick={() => setSectionModal(false)} aria-label={t.close} className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#546469]">
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={(e) => { void handleSaveSection(e); }} className="mt-4 space-y-4">
              <div>
                <label htmlFor="sec-title" className="mb-1.5 block text-sm font-medium">{t.sectionTitleLabel}</label>
                <input
                  id="sec-title"
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.sectionTitleMax}
                  value={sectionTitle}
                  onChange={(e) => setSectionTitle(e.target.value)}
                  placeholder={t.sectionTitlePlaceholder}
                  className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                />
              </div>
              <div className="flex gap-3">
                <button type="button" onClick={() => setSectionModal(false)} className="min-h-[48px] flex-1 rounded-xl border border-[#d6dedc] text-sm font-semibold dark:border-[#324247]">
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

      {/* Question Modal */}
      {qModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" role="dialog" aria-modal="true">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-[#d6dedc] bg-white p-6 shadow-xl dark:border-[#273438] dark:bg-[#172023] sm:rounded-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">{editingQ ? t.editQuestion : t.addQuestion}</h2>
              <button type="button" onClick={() => setQModal(false)} aria-label={t.close} className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#546469]">
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={(e) => { void handleSaveQuestion(e); }} className="mt-4 space-y-4">
              <div>
                <label htmlFor="q-text" className="mb-1.5 block text-sm font-medium">{t.questionTextLabel}</label>
                <textarea
                  id="q-text"
                  required
                  rows={2}
                  maxLength={FIELD_LIMITS.questionTextMax}
                  value={qText}
                  onChange={(e) => setQText(e.target.value)}
                  placeholder={t.questionTextPlaceholder}
                  className="w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] p-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                />
              </div>

              <div>
                <label htmlFor="q-type" className="mb-1.5 block text-sm font-medium">{t.questionTypeLabel}</label>
                <select
                  id="q-type"
                  value={qType}
                  onChange={(e) => setQType(e.target.value as QuestionType)}
                  className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                >
                  <option value="yes_no_na">{t.qTypeYesNoNa}</option>
                  <option value="short_text">{t.qTypeShortText}</option>
                  <option value="number">{t.qTypeNumber}</option>
                  <option value="single_choice">{t.qTypeSingleChoice}</option>
                </select>
              </div>

              {qType === 'single_choice' && (
                <div className="space-y-2">
                  <span className="block text-sm font-medium">{t.choiceOptionsLabel}</span>
                  {qOptions.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={FIELD_LIMITS.optionTextMax}
                        value={opt}
                        onChange={(e) => {
                          const next = [...qOptions];
                          next[idx] = e.target.value;
                          setQOptions(next);
                        }}
                        placeholder={t.optionPlaceholder}
                        className="min-h-[44px] flex-1 rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                      />
                      {qOptions.length > 1 && (
                        <button
                          type="button"
                          aria-label={t.remove}
                          onClick={() => setQOptions(qOptions.filter((_, i) => i !== idx))}
                          className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-red-700 hover:bg-red-50 dark:text-red-300"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  ))}
                  {qOptions.length < FIELD_LIMITS.optionsMax && (
                    <button
                      type="button"
                      onClick={() => setQOptions([...qOptions, ''])}
                      className="min-h-[44px] text-xs font-semibold text-[#0f4c5c] hover:underline dark:text-[#66bccf]"
                    >
                      + {t.addOption}
                    </button>
                  )}
                </div>
              )}

              <div className="space-y-2 rounded-xl border border-[#e3eae8] p-3 dark:border-[#243237]">
                <label className="flex min-h-[44px] cursor-pointer items-center gap-3">
                  <input type="checkbox" checked={qCritical} onChange={(e) => setQCritical(e.target.checked)} className="h-5 w-5 accent-[#0f4c5c]" />
                  <span className="text-sm font-medium">{t.criticalLabel}</span>
                </label>
                <label className="flex min-h-[44px] cursor-pointer items-center gap-3">
                  <input type="checkbox" checked={qPhotoReq} onChange={(e) => setQPhotoReq(e.target.checked)} className="h-5 w-5 accent-[#0f4c5c]" />
                  <span className="text-sm font-medium">{t.photoRequiredLabel}</span>
                </label>
              </div>

              {/* Sub-questions (1 level) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">{t.subQuestionsLabel}</span>
                  {qSubs.length < FIELD_LIMITS.subQuestionsMax && (
                    <button
                      type="button"
                      onClick={() => setQSubs([...qSubs, { id: generateDocId('sq'), text: '', trigger: 'no' }])}
                      className="min-h-[40px] text-xs font-semibold text-[#0f4c5c] hover:underline dark:text-[#66bccf]"
                    >
                      + {t.addSubQuestion}
                    </button>
                  )}
                </div>
                {qSubs.map((sq, idx) => (
                  <div key={sq.id} className="flex flex-col gap-2 rounded-xl border border-[#e3eae8] p-2.5 dark:border-[#243237] sm:flex-row sm:items-center">
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.subQuestionTextMax}
                      value={sq.text}
                      onChange={(e) => {
                        const next = [...qSubs];
                        next[idx] = { ...sq, text: e.target.value };
                        setQSubs(next);
                      }}
                      placeholder={t.subQuestionPlaceholder}
                      className="min-h-[44px] flex-1 rounded-lg border border-[#d6dedc] bg-[#f9fbfa] px-3 text-xs dark:border-[#324247] dark:bg-[#0f1517]"
                    />
                    <div className="flex items-center gap-2">
                      <select
                        aria-label={t.subTriggerLabel}
                        value={sq.trigger}
                        onChange={(e) => {
                          const next = [...qSubs];
                          next[idx] = { ...sq, trigger: e.target.value as SubQuestionTrigger };
                          setQSubs(next);
                        }}
                        className="min-h-[44px] rounded-lg border border-[#d6dedc] bg-[#f9fbfa] px-2 text-xs dark:border-[#324247] dark:bg-[#0f1517]"
                      >
                        <option value="no">{t.triggerNo}</option>
                        <option value="yes">{t.triggerYes}</option>
                        <option value="always">{t.triggerAlways}</option>
                      </select>
                      <button
                        type="button"
                        aria-label={t.remove}
                        onClick={() => setQSubs(qSubs.filter((_, i) => i !== idx))}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-red-700 hover:bg-red-50 dark:text-red-300"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setQModal(false)} className="min-h-[48px] flex-1 rounded-xl border border-[#d6dedc] text-sm font-semibold dark:border-[#324247]">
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

      <ConfirmDialog
        open={Boolean(deleteSectionTarget)}
        title={t.deleteSectionConfirm}
        description={deleteSectionTarget?.title ?? ''}
        confirmLabel={t.delete}
        cancelLabel={t.cancel}
        destructive
        busy={busy}
        onConfirm={() => { void confirmDeleteSection(); }}
        onCancel={() => setDeleteSectionTarget(null)}
      />
    </div>
  );
}
