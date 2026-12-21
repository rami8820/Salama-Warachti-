import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  MinusCircle,
  Plus,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getFriendlyErrorMessage } from '../lib/firebase';
import { compressImageFile } from '../lib/imageUtils';
import { addDaysISO, FIELD_LIMITS, generateDocId, toLocalDateISO } from '../lib/validation';
import { saveInspectionWithActions, type InspectionAnswerSubmission } from '../services/inspectionService';
import { loadTemplateDetail } from '../services/templateService';
import type {
  ChecklistTemplate,
  InspectionShift,
  Member,
  Site,
  SubQuestion,
  TemplateQuestion,
  TemplateSection,
  YesNoNaValue,
} from '../types';
import { SignaturePad } from './SignaturePad';

interface RunnerQuestion {
  id: string;
  sectionId: string;
  sectionTitle: string;
  text: string;
  type: TemplateQuestion['type'];
  options: string[];
  photoRequired: boolean;
  critical: boolean;
  subQuestions: SubQuestion[];
  isAdHoc: boolean;
}

interface AnswerDraft {
  value: string;
  note: string;
  subValues: Record<string, YesNoNaValue>;
  photoDataUrl?: string | null;
  assigneeName: string;
  dueMode: 'today' | 'tomorrow' | 'week' | 'custom';
  dueDate: string;
}

interface StoredDraft {
  siteId: string;
  shift: InspectionShift;
  templateId: string;
  templateTitle: string;
  includedSectionIds: string[];
  questions: RunnerQuestion[];
  answers: Record<string, AnswerDraft>;
  stepIndex: number;
  supervisorName: string;
}

export function InspectionRunner({
  sites,
  templates,
  members,
  initialSiteId,
  initialTemplateId,
  initialShift,
  onCompleted,
}: {
  sites: Site[];
  templates: ChecklistTemplate[];
  members: Member[];
  initialSiteId?: string;
  initialTemplateId?: string;
  initialShift?: InspectionShift;
  onCompleted: () => Promise<void>;
}) {
  const { organization, member, locale, t, notify } = useApp();
  const activeSites = useMemo(() => sites.filter((s) => s.status === 'active'), [sites]);
  const activeTemplates = useMemo(() => templates.filter((tpl) => tpl.status === 'active'), [templates]);

  const draftKey = organization && member ? `sw_draft_${organization.id}_${member.uid}` : '';

  const [savedDraft, setSavedDraft] = useState<StoredDraft | null>(null);
  const [phase, setPhase] = useState<'setup' | 'running' | 'summary'>('setup');

  // Setup state
  const [siteId, setSiteId] = useState(
    initialSiteId && activeSites.some((s) => s.id === initialSiteId)
      ? initialSiteId
      : (activeSites[0]?.id ?? '')
  );
  const [shift, setShift] = useState<InspectionShift>(initialShift ?? 'morning');
  const [templateId, setTemplateId] = useState(
    initialTemplateId && activeTemplates.some((tp) => tp.id === initialTemplateId)
      ? initialTemplateId
      : (activeTemplates[0]?.id ?? '')
  );
  const [tplSections, setTplSections] = useState<TemplateSection[]>([]);
  const [tplQuestions, setTplQuestions] = useState<TemplateQuestion[]>([]);
  const [includedSectionIds, setIncludedSectionIds] = useState<string[]>([]);
  const [adHocText, setAdHocText] = useState('');
  const [adHocQuestions, setAdHocQuestions] = useState<RunnerQuestion[]>([]);
  const [loadingTpl, setLoadingTpl] = useState(false);

  // Runner state
  const [runQuestions, setRunQuestions] = useState<RunnerQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, AnswerDraft>>({});
  const [stepIndex, setStepIndex] = useState(0);
  const [supervisorName, setSupervisorName] = useState(member?.displayName ?? '');
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [saving, setSaving] = useState(false);

  const PrevIcon = locale === 'ar' ? ChevronRight : ChevronLeft;
  const NextIcon = locale === 'ar' ? ChevronLeft : ChevronRight;

  // Check for existing localStorage draft
  useEffect(() => {
    if (!draftKey) return;
    try {
      const raw = window.localStorage.getItem(draftKey);
      if (raw) {
        const parsed = JSON.parse(raw) as StoredDraft;
        if (parsed && parsed.questions?.length > 0 && parsed.siteId && parsed.templateId) {
          setSavedDraft(parsed);
        }
      }
    } catch {
      // Ignore corrupt draft
    }
  }, [draftKey]);

  // Ensure default selections when lists finish loading
  useEffect(() => {
    if (!siteId && activeSites.length > 0) setSiteId(activeSites[0].id);
  }, [activeSites, siteId]);

  useEffect(() => {
    if (!templateId && activeTemplates.length > 0) setTemplateId(activeTemplates[0].id);
  }, [activeTemplates, templateId]);

  // Load selected template sections & questions
  useEffect(() => {
    if (phase !== 'setup' || !organization || !templateId) return;
    let cancelled = false;
    setLoadingTpl(true);
    void loadTemplateDetail(organization.id, templateId)
      .then((detail) => {
        if (cancelled) return;
        setTplSections(detail.sections);
        setTplQuestions(detail.questions);
        setIncludedSectionIds(detail.sections.map((s) => s.id));
      })
      .catch((err) => {
        if (!cancelled) notify('error', getFriendlyErrorMessage(err, locale));
      })
      .finally(() => {
        if (!cancelled) setLoadingTpl(false);
      });
    return () => {
      cancelled = true;
    };
  }, [locale, notify, organization, phase, templateId]);

  // Autosave draft whenever running or in summary
  useEffect(() => {
    if (!draftKey || phase === 'setup' || runQuestions.length === 0) return;
    const tplTitle = activeTemplates.find((x) => x.id === templateId)?.title ?? savedDraft?.templateTitle ?? '';
    const payload: StoredDraft = {
      siteId,
      shift,
      templateId,
      templateTitle: tplTitle,
      includedSectionIds,
      questions: runQuestions,
      answers,
      stepIndex,
      supervisorName,
    };
    try {
      window.localStorage.setItem(draftKey, JSON.stringify(payload));
    } catch {
      // If photos exceed localStorage quota, save draft without photo blobs
      const lightAnswers: Record<string, AnswerDraft> = {};
      for (const [k, v] of Object.entries(answers)) {
        lightAnswers[k] = { ...v, photoDataUrl: null };
      }
      try {
        window.localStorage.setItem(draftKey, JSON.stringify({ ...payload, answers: lightAnswers }));
      } catch {
        // Ignore storage exhaustion
      }
    }
  }, [activeTemplates, answers, draftKey, includedSectionIds, phase, runQuestions, savedDraft?.templateTitle, shift, siteId, stepIndex, supervisorName, templateId]);

  const resumeDraft = () => {
    if (!savedDraft) return;
    setSiteId(savedDraft.siteId);
    setShift(savedDraft.shift);
    setTemplateId(savedDraft.templateId);
    setIncludedSectionIds(savedDraft.includedSectionIds);
    setRunQuestions(savedDraft.questions);
    setAnswers(savedDraft.answers);
    setStepIndex(Math.min(savedDraft.stepIndex, Math.max(0, savedDraft.questions.length - 1)));
    setSupervisorName(savedDraft.supervisorName || member?.displayName || '');
    setPhase('running');
    setSavedDraft(null);
  };

  const discardDraft = () => {
    if (draftKey) window.localStorage.removeItem(draftKey);
    setSavedDraft(null);
  };

  const addAdHocQuestion = () => {
    const clean = adHocText.trim();
    if (clean.length < FIELD_LIMITS.questionTextMin) return;
    setAdHocQuestions((prev) => [
      ...prev,
      {
        id: generateDocId('adhoc'),
        sectionId: 'adhoc',
        sectionTitle: t.adHocSectionLabel,
        text: clean.slice(0, FIELD_LIMITS.questionTextMax),
        type: 'yes_no_na',
        options: [],
        photoRequired: false,
        critical: false,
        subQuestions: [],
        isAdHoc: true,
      },
    ]);
    setAdHocText('');
  };

  const handleStart = () => {
    if (!siteId) {
      notify('error', t.noSitesForInspection);
      return;
    }
    if (!templateId) {
      notify('error', t.noTemplatesForInspection);
      return;
    }
    const secMap = new Map(tplSections.map((s) => [s.id, s.title]));
    const selectedQs: RunnerQuestion[] = tplSections
      .filter((s) => includedSectionIds.includes(s.id))
      .flatMap((s) =>
        tplQuestions
          .filter((q) => q.sectionId === s.id)
          .sort((a, b) => a.order - b.order)
          .map((q) => ({
            id: q.id,
            sectionId: q.sectionId,
            sectionTitle: secMap.get(q.sectionId) ?? '',
            text: q.text,
            type: q.type,
            options: q.options,
            photoRequired: q.photoRequired,
            critical: q.critical,
            subQuestions: q.subQuestions,
            isAdHoc: false,
          }))
      );

    const combined = [...selectedQs, ...adHocQuestions];
    if (combined.length === 0) {
      notify('error', t.noQuestionsSelected);
      return;
    }
    setRunQuestions(combined);
    setAnswers({});
    setStepIndex(0);
    setSupervisorName(member?.displayName ?? '');
    setSignatureDataUrl(null);
    setPhase('running');
  };

  const getAnswer = (qId: string): AnswerDraft =>
    answers[qId] ?? {
      value: '',
      note: '',
      subValues: {},
      photoDataUrl: null,
      assigneeName: '',
      dueMode: 'tomorrow',
      dueDate: addDaysISO(1),
    };

  const patchAnswer = (qId: string, patch: Partial<AnswerDraft>) => {
    setAnswers((prev) => {
      const current = prev[qId] ?? {
        value: '',
        note: '',
        subValues: {},
        photoDataUrl: null,
        assigneeName: '',
        dueMode: 'tomorrow',
        dueDate: addDaysISO(1),
      };
      return { ...prev, [qId]: { ...current, ...patch } };
    });
  };

  const handlePhotoPick = async (qId: string, file: File | null) => {
    if (!file) return;
    setCompressing(true);
    try {
      const compressed = await compressImageFile(file);
      patchAnswer(qId, { photoDataUrl: compressed.dataUrl });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'INVALID_IMAGE_TYPE') notify('error', t.photoInvalidType);
      else if (code === 'IMAGE_TOO_LARGE') notify('error', t.photoTooLargeError);
      else notify('error', t.errGeneric);
    } finally {
      setCompressing(false);
    }
  };

  const currentQuestion = runQuestions[stepIndex];
  const currentAnswer = currentQuestion ? getAnswer(currentQuestion.id) : null;

  const canAdvance = (): boolean => {
    if (!currentQuestion || !currentAnswer) return true;
    if (
      currentQuestion.type === 'yes_no_na' &&
      currentAnswer.value === 'no' &&
      currentQuestion.photoRequired &&
      !currentAnswer.photoDataUrl
    ) {
      notify('error', t.photoRequiredError);
      return false;
    }
    return true;
  };

  const handleNext = () => {
    if (!canAdvance()) return;
    if (stepIndex < runQuestions.length - 1) {
      setStepIndex(stepIndex + 1);
    } else {
      setPhase('summary');
    }
  };

  const summaryStats = useMemo(() => {
    let yes = 0;
    let no = 0;
    let criticalFail = 0;
    for (const q of runQuestions) {
      const a = answers[q.id];
      if (!a || q.type !== 'yes_no_na') continue;
      if (a.value === 'yes') yes++;
      else if (a.value === 'no') {
        no++;
        if (q.critical) criticalFail++;
      }
    }
    const scorable = yes + no;
    return {
      yes,
      no,
      score: scorable > 0 ? Math.round((yes / scorable) * 100) : 100,
      criticalFail,
      actionsCount: no,
    };
  }, [answers, runQuestions]);

  const handleSaveInspection = async () => {
    if (!organization || !member) return;
    if (!signatureDataUrl) {
      notify('error', t.signatureRequiredHint);
      return;
    }
    if (supervisorName.trim().length < FIELD_LIMITS.displayNameMin) {
      notify('error', t.errRequiredField);
      return;
    }
    const site = activeSites.find((s) => s.id === siteId);
    const tplTitle =
      activeTemplates.find((x) => x.id === templateId)?.title ?? savedDraft?.templateTitle ?? templateId;
    if (!site) {
      notify('error', t.noSitesForInspection);
      return;
    }

    const submissions: InspectionAnswerSubmission[] = runQuestions.map((q) => {
      const a = getAnswer(q.id);
      const subAnswers = q.subQuestions
        .filter((sq) => a.subValues[sq.id])
        .map((sq) => ({
          id: sq.id,
          text: sq.text,
          value: a.subValues[sq.id],
        }));
      const normalizedAssignee = a.assigneeName.trim().toLowerCase();
      const matchedMember = normalizedAssignee
        ? members.find((m) => m.status === 'active' && m.displayName.trim().toLowerCase() === normalizedAssignee)
        : undefined;
      return {
        questionId: q.id,
        sectionId: q.sectionId,
        sectionTitle: q.sectionTitle,
        questionText: q.text,
        questionType: q.type,
        critical: q.critical,
        isAdHoc: q.isAdHoc,
        value: a.value,
        note: a.note,
        subAnswers,
        photoDataUrl: a.photoDataUrl,
        assigneeUid: matchedMember?.uid,
        assigneeName: a.assigneeName,
        dueDate: a.dueDate,
      };
    });

    setSaving(true);
    try {
      await saveInspectionWithActions({
        orgId: organization.id,
        actor: member,
        siteId: site.id,
        siteName: site.name,
        templateId,
        templateTitle: tplTitle,
        shift,
        supervisorName: supervisorName.trim(),
        includedSectionIds: includedSectionIds.length > 0 ? includedSectionIds : ['adhoc'],
        answers: submissions,
        signatureDataUrl,
      });
      if (draftKey) window.localStorage.removeItem(draftKey);
      setPhase('setup');
      setRunQuestions([]);
      setAnswers({});
      setAdHocQuestions([]);
      setSignatureDataUrl(null);
      notify('success', t.inspectionSavedSuccess);
      await onCompleted();
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setSaving(false);
    }
  };

  if (member?.role === 'viewer') {
    return (
      <div className="rounded-2xl border border-[#d6dedc] bg-white p-6 text-center text-sm text-[#546469] dark:border-[#273438] dark:bg-[#172023]">
        {t.homeReadOnlyNotice}
      </div>
    );
  }

  // ---------- SETUP PHASE ----------
  if (phase === 'setup') {
    return (
      <div className="space-y-5">
        {savedDraft && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/40">
            <p className="text-sm font-bold text-amber-900 dark:text-amber-200">{t.resumeDraftTitle}</p>
            <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">
              {savedDraft.templateTitle} · {savedDraft.questions.length} {t.questionsCountLabel}
            </p>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={resumeDraft}
                className="min-h-[44px] flex-1 rounded-xl bg-amber-700 px-3 text-sm font-semibold text-white hover:bg-amber-800"
              >
                {t.resumeDraftButton}
              </button>
              <button
                type="button"
                onClick={discardDraft}
                className="min-h-[44px] rounded-xl border border-amber-300 bg-white px-3 text-sm font-medium text-amber-900 dark:border-amber-800 dark:bg-[#172023] dark:text-amber-200"
              >
                {t.discardDraftButton}
              </button>
            </div>
          </div>
        )}

        {activeSites.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#c7d2cf] bg-white p-8 text-center text-sm text-[#546469] dark:border-[#2e3d42] dark:bg-[#172023]">
            {t.noSitesForInspection}
          </div>
        ) : activeTemplates.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#c7d2cf] bg-white p-8 text-center text-sm text-[#546469] dark:border-[#2e3d42] dark:bg-[#172023]">
            {t.noTemplatesForInspection}
          </div>
        ) : (
          <div className="space-y-5 rounded-2xl border border-[#d6dedc] bg-white p-5 dark:border-[#273438] dark:bg-[#172023] sm:p-6">
            <div>
              <label htmlFor="insp-site" className="mb-1.5 block text-sm font-semibold">{t.selectSiteLabel}</label>
              <select
                id="insp-site"
                value={siteId}
                onChange={(e) => setSiteId(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
              >
                {activeSites.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.type})</option>
                ))}
              </select>
            </div>

            <div>
              <span className="mb-1.5 block text-sm font-semibold">{t.selectShiftLabel}</span>
              <div className="grid grid-cols-3 gap-2">
                {(['morning', 'evening', 'night'] as InspectionShift[]).map((sh) => (
                  <button
                    key={sh}
                    type="button"
                    onClick={() => setShift(sh)}
                    className={`min-h-[48px] rounded-xl border text-sm font-semibold transition-colors ${
                      shift === sh
                        ? 'border-[#0f4c5c] bg-[#e2eef1] text-[#0f4c5c] dark:border-[#5eb3c6] dark:bg-[#1e353b] dark:text-[#8fd3e2]'
                        : 'border-[#d6dedc] bg-white text-[#546469] dark:border-[#324247] dark:bg-[#0f1517] dark:text-[#95a6ab]'
                    }`}
                  >
                    {sh === 'morning' ? t.shiftMorning : sh === 'evening' ? t.shiftEvening : t.shiftNight}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="insp-tpl" className="mb-1.5 block text-sm font-semibold">{t.selectTemplateLabel}</label>
              <select
                id="insp-tpl"
                value={templateId}
                onChange={(e) => setTemplateId(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
              >
                {activeTemplates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.title} ({tpl.questionCount})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="mb-2 block text-sm font-semibold">{t.includeSectionsLabel}</span>
              {loadingTpl ? (
                <div className="h-16 animate-pulse rounded-xl bg-[#e6ecea] dark:bg-[#0f1517]" />
              ) : tplSections.length === 0 ? (
                <p className="text-xs text-[#546469]">{t.emptySections}</p>
              ) : (
                <div className="space-y-2 rounded-xl border border-[#e3eae8] p-2.5 dark:border-[#243237]">
                  {tplSections.map((sec) => {
                    const count = tplQuestions.filter((q) => q.sectionId === sec.id).length;
                    const checked = includedSectionIds.includes(sec.id);
                    return (
                      <label
                        key={sec.id}
                        className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-lg px-2 hover:bg-[#f4f6f5] dark:hover:bg-[#1b262a]"
                      >
                        <span className="flex items-center gap-3 text-sm font-medium">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setIncludedSectionIds((prev) =>
                                prev.includes(sec.id) ? prev.filter((id) => id !== sec.id) : [...prev, sec.id]
                              )
                            }
                            className="h-5 w-5 accent-[#0f4c5c]"
                          />
                          <span>{sec.title}</span>
                        </span>
                        <span className="font-mono text-xs text-[#546469]">{count}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Ad-hoc question */}
            <div className="space-y-2">
              <label htmlFor="adhoc-input" className="block text-sm font-semibold">
                {t.adHocQuestionTitle}
              </label>
              <div className="flex gap-2">
                <input
                  id="adhoc-input"
                  type="text"
                  maxLength={FIELD_LIMITS.questionTextMax}
                  value={adHocText}
                  onChange={(e) => setAdHocText(e.target.value)}
                  placeholder={t.adHocQuestionPlaceholder}
                  className="min-h-[48px] flex-1 rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                />
                <button
                  type="button"
                  onClick={addAdHocQuestion}
                  className="inline-flex min-h-[48px] shrink-0 items-center gap-1.5 rounded-xl border border-[#0f4c5c] px-4 text-sm font-semibold text-[#0f4c5c] hover:bg-[#eef5f7] dark:border-[#5eb3c6] dark:text-[#8fd3e2]"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>{t.addAdHocButton}</span>
                </button>
              </div>
              {adHocQuestions.length > 0 && (
                <ul className="space-y-1.5 pt-1">
                  {adHocQuestions.map((aq) => (
                    <li key={aq.id} className="flex items-center justify-between rounded-lg bg-[#f4f6f5] px-3 py-2 text-xs dark:bg-[#0f1517]">
                      <span>{aq.text}</span>
                      <button
                        type="button"
                        aria-label={t.remove}
                        onClick={() => setAdHocQuestions((prev) => prev.filter((x) => x.id !== aq.id))}
                        className="text-red-700 dark:text-red-300"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <button
              type="button"
              onClick={handleStart}
              disabled={loadingTpl}
              className="min-h-[52px] w-full rounded-xl bg-[#0f4c5c] px-4 py-3 text-base font-bold text-white hover:bg-[#0b3a47] disabled:opacity-60 dark:bg-[#3f93a6] dark:text-[#0f1517]"
            >
              {t.startInspection}
            </button>
          </div>
        )}
      </div>
    );
  }

  // ---------- RUNNING PHASE (1 QUESTION PER SCREEN) ----------
  if (phase === 'running' && currentQuestion && currentAnswer) {
    const progress = Math.round(((stepIndex + 1) / runQuestions.length) * 100);
    const visibleSubs = currentQuestion.subQuestions.filter(
      (sq) =>
        sq.trigger === 'always' ||
        (sq.trigger === 'yes' && currentAnswer.value === 'yes') ||
        (sq.trigger === 'no' && currentAnswer.value === 'no')
    );

    const setDueMode = (mode: AnswerDraft['dueMode']) => {
      if (mode === 'today') patchAnswer(currentQuestion.id, { dueMode: mode, dueDate: toLocalDateISO() });
      else if (mode === 'tomorrow') patchAnswer(currentQuestion.id, { dueMode: mode, dueDate: addDaysISO(1) });
      else if (mode === 'week') patchAnswer(currentQuestion.id, { dueMode: mode, dueDate: addDaysISO(7) });
      else patchAnswer(currentQuestion.id, { dueMode: mode });
    };

    return (
      <div className="space-y-5">
        {/* Progress header */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-[#546469] dark:text-[#95a6ab]">
            <span>{currentQuestion.sectionTitle}</span>
            <span className="font-mono tabular-nums">
              {t.questionProgress} {stepIndex + 1} / {runQuestions.length}
            </span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-[#dce5e2] dark:bg-[#1e2a2e]">
            <div
              className="h-full bg-[#0f4c5c] transition-transform duration-200 dark:bg-[#5eb3c6]"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="text-[11px] text-[#546469] dark:text-[#95a6ab]">{t.draftAutosavedNote}</p>
        </div>

        {/* Question Card */}
        <div className="space-y-5 rounded-2xl border border-[#d6dedc] bg-white p-5 shadow-sm dark:border-[#273438] dark:bg-[#172023] sm:p-6">
          <div>
            {(currentQuestion.critical || currentQuestion.photoRequired) && (
              <p className="mb-2 flex flex-wrap items-center gap-x-2 text-xs font-semibold">
                {currentQuestion.critical && (
                  <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-300">
                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                    {t.criticalShort}
                  </span>
                )}
                {currentQuestion.critical && currentQuestion.photoRequired && (
                  <span className="text-[#95a6ab]" aria-hidden="true">·</span>
                )}
                {currentQuestion.photoRequired && (
                  <span className="inline-flex items-center gap-1 text-[#546469] dark:text-[#95a6ab]">
                    <Camera className="h-4 w-4" aria-hidden="true" />
                    {t.photoRequiredShort}
                  </span>
                )}
              </p>
            )}
            <h2 className="text-xl font-bold leading-snug text-[#1e2a2e] dark:text-[#edf2f0]">
              {currentQuestion.text}
            </h2>
          </div>

          {/* Input by type */}
          {currentQuestion.type === 'yes_no_na' && (
            <div className="grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => patchAnswer(currentQuestion.id, { value: 'yes' })}
                className={`flex min-h-[68px] flex-col items-center justify-center gap-1.5 rounded-2xl border-2 text-sm font-bold transition-colors ${
                  currentAnswer.value === 'yes'
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-900 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-200'
                    : 'border-[#d6dedc] bg-white text-[#1e2a2e] dark:border-[#324247] dark:bg-[#0f1517] dark:text-[#edf2f0]'
                }`}
              >
                <CheckCircle2 className="h-6 w-6 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                <span>{t.answerYes}</span>
              </button>

              <button
                type="button"
                onClick={() => patchAnswer(currentQuestion.id, { value: 'no' })}
                className={`flex min-h-[68px] flex-col items-center justify-center gap-1.5 rounded-2xl border-2 text-sm font-bold transition-colors ${
                  currentAnswer.value === 'no'
                    ? 'border-red-600 bg-red-50 text-red-900 dark:border-red-500 dark:bg-red-950/60 dark:text-red-200'
                    : 'border-[#d6dedc] bg-white text-[#1e2a2e] dark:border-[#324247] dark:bg-[#0f1517] dark:text-[#edf2f0]'
                }`}
              >
                <XCircle className="h-6 w-6 text-red-700 dark:text-red-400" aria-hidden="true" />
                <span>{t.answerNo}</span>
              </button>

              <button
                type="button"
                onClick={() => patchAnswer(currentQuestion.id, { value: 'na' })}
                className={`flex min-h-[68px] flex-col items-center justify-center gap-1.5 rounded-2xl border-2 text-sm font-bold transition-colors ${
                  currentAnswer.value === 'na'
                    ? 'border-slate-500 bg-slate-100 text-slate-900 dark:border-slate-400 dark:bg-slate-800 dark:text-slate-100'
                    : 'border-[#d6dedc] bg-white text-[#546469] dark:border-[#324247] dark:bg-[#0f1517] dark:text-[#95a6ab]'
                }`}
              >
                <MinusCircle className="h-6 w-6" aria-hidden="true" />
                <span>{t.answerNa}</span>
              </button>
            </div>
          )}

          {currentQuestion.type === 'short_text' && (
            <input
              type="text"
              maxLength={FIELD_LIMITS.answerTextMax}
              value={currentAnswer.value}
              onChange={(e) => patchAnswer(currentQuestion.id, { value: e.target.value })}
              className="min-h-[52px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-4 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
            />
          )}

          {currentQuestion.type === 'number' && (
            <input
              type="number"
              inputMode="decimal"
              dir="ltr"
              value={currentAnswer.value}
              onChange={(e) => patchAnswer(currentQuestion.id, { value: e.target.value })}
              className="min-h-[52px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-4 text-start font-mono text-base tabular-nums dark:border-[#324247] dark:bg-[#0f1517]"
            />
          )}

          {currentQuestion.type === 'single_choice' && (
            <div className="space-y-2">
              {currentQuestion.options.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => patchAnswer(currentQuestion.id, { value: opt })}
                  className={`flex min-h-[48px] w-full items-center gap-3 rounded-xl border-2 px-4 text-start text-sm font-semibold transition-colors ${
                    currentAnswer.value === opt
                      ? 'border-[#0f4c5c] bg-[#e2eef1] text-[#0f4c5c] dark:border-[#5eb3c6] dark:bg-[#1e353b] dark:text-[#8fd3e2]'
                      : 'border-[#d6dedc] bg-white text-[#1e2a2e] dark:border-[#324247] dark:bg-[#0f1517] dark:text-[#edf2f0]'
                  }`}
                >
                  <span>{opt}</span>
                </button>
              ))}
            </div>
          )}

          {/* Sub-questions */}
          {visibleSubs.length > 0 && (
            <div className="space-y-2.5 rounded-xl border border-[#e3eae8] bg-[#f7f9f8] p-3.5 dark:border-[#243237] dark:bg-[#121a1d]">
              <p className="text-xs font-bold text-[#546469] dark:text-[#95a6ab]">{t.subQuestionsLabel}</p>
              {visibleSubs.map((sq) => {
                const subVal = currentAnswer.subValues[sq.id];
                return (
                  <div key={sq.id} className="space-y-1.5">
                    <p className="text-sm font-medium text-[#1e2a2e] dark:text-[#edf2f0]">{sq.text}</p>
                    <div className="flex gap-2">
                      {(['yes', 'no', 'na'] as YesNoNaValue[]).map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() =>
                            patchAnswer(currentQuestion.id, {
                              subValues: { ...currentAnswer.subValues, [sq.id]: val },
                            })
                          }
                          className={`min-h-[44px] flex-1 rounded-lg border text-xs font-semibold ${
                            subVal === val
                              ? val === 'yes'
                                ? 'border-emerald-600 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200'
                                : val === 'no'
                                ? 'border-red-600 bg-red-50 text-red-900 dark:bg-red-950/60 dark:text-red-200'
                                : 'border-slate-500 bg-slate-200 text-slate-900 dark:bg-slate-700 dark:text-slate-100'
                              : 'border-[#d6dedc] bg-white text-[#546469] dark:border-[#324247] dark:bg-[#0f1517]'
                          }`}
                        >
                          {val === 'yes' ? t.answerYes : val === 'no' ? t.answerNo : t.answerNa}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Auto-Action panel when "No" */}
          {currentQuestion.type === 'yes_no_na' && currentAnswer.value === 'no' && (
            <div className="space-y-4 rounded-xl border border-red-200 bg-red-50/60 p-4 dark:border-red-900/70 dark:bg-red-950/25">
              <p className="flex items-center gap-2 text-sm font-bold text-red-900 dark:text-red-200">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t.actionCreationBoxTitle}</span>
              </p>

              {/* Photo capture */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-[#1e2a2e] dark:text-[#edf2f0]">
                  {t.photoLabel} {currentQuestion.photoRequired ? `(${t.photoRequiredShort})` : ''}
                </span>
                {currentAnswer.photoDataUrl ? (
                  <div className="space-y-2">
                    <img
                      src={currentAnswer.photoDataUrl}
                      alt={t.photoLabel}
                      className="max-h-48 w-full rounded-xl border border-[#d6dedc] object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => patchAnswer(currentQuestion.id, { photoDataUrl: null })}
                      className="min-h-[44px] rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-[#172023] dark:text-red-300"
                    >
                      {t.removePhoto}
                    </button>
                  </div>
                ) : (
                  <label className="flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#96aeb4] bg-white px-4 text-sm font-semibold text-[#0f4c5c] hover:bg-[#f4f8f9] dark:border-[#3c565e] dark:bg-[#172023] dark:text-[#8fd3e2]">
                    <Camera className="h-5 w-5" aria-hidden="true" />
                    <span>{compressing ? t.photoCompressing : t.takeOrPickPhoto}</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0] ?? null;
                        void handlePhotoPick(currentQuestion.id, file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}
              </div>

              {/* Assignee (member picker datalist or free text) */}
              <div>
                <label htmlFor="act-assignee" className="mb-1 block text-xs font-semibold">
                  {t.assigneeLabel}
                </label>
                <input
                  id="act-assignee"
                  type="text"
                  list="org-members-datalist"
                  maxLength={FIELD_LIMITS.assigneeNameMax}
                  value={currentAnswer.assigneeName}
                  onChange={(e) => patchAnswer(currentQuestion.id, { assigneeName: e.target.value })}
                  placeholder={t.assigneePlaceholder}
                  className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-white px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                />
                <datalist id="org-members-datalist">
                  {members.map((m) => (
                    <option key={m.uid} value={m.displayName} />
                  ))}
                </datalist>
              </div>

              {/* Due Date Quick Chips */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold">{t.dueDateLabel}</span>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(
                    [
                      { id: 'today', label: t.dueToday },
                      { id: 'tomorrow', label: t.dueTomorrow },
                      { id: 'week', label: t.dueThisWeek },
                      { id: 'custom', label: t.dueCustom },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDueMode(opt.id)}
                      className={`min-h-[44px] rounded-xl border text-xs font-semibold ${
                        currentAnswer.dueMode === opt.id
                          ? 'border-[#0f4c5c] bg-[#0f4c5c] text-white dark:bg-[#3f93a6] dark:text-[#0f1517]'
                          : 'border-[#d6dedc] bg-white text-[#1e2a2e] dark:border-[#324247] dark:bg-[#0f1517] dark:text-[#edf2f0]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {currentAnswer.dueMode === 'custom' && (
                  <input
                    type="date"
                    dir="ltr"
                    value={currentAnswer.dueDate}
                    onChange={(e) => patchAnswer(currentQuestion.id, { dueDate: e.target.value })}
                    className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-white px-3.5 font-mono text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                  />
                )}
              </div>

              {/* Note */}
              <div>
                <label htmlFor="act-note" className="mb-1 block text-xs font-semibold">{t.noteLabel}</label>
                <textarea
                  id="act-note"
                  rows={2}
                  maxLength={FIELD_LIMITS.noteMax}
                  value={currentAnswer.note}
                  onChange={(e) => patchAnswer(currentQuestion.id, { note: e.target.value })}
                  placeholder={t.notePlaceholder}
                  className="w-full rounded-xl border border-[#d6dedc] bg-white p-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                />
              </div>
            </div>
          )}
        </div>

        {/* Navigation buttons */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              if (stepIndex === 0) setPhase('setup');
              else setStepIndex(stepIndex - 1);
            }}
            className="inline-flex min-h-[52px] items-center justify-center gap-1.5 rounded-xl border border-[#d6dedc] bg-white px-5 text-sm font-semibold text-[#1e2a2e] dark:border-[#324247] dark:bg-[#172023] dark:text-[#edf2f0]"
          >
            <PrevIcon className="h-5 w-5" aria-hidden="true" />
            <span>{stepIndex === 0 ? t.back : t.prevQuestion}</span>
          </button>

          <button
            type="button"
            disabled={compressing}
            onClick={handleNext}
            className="inline-flex min-h-[52px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0f4c5c] px-5 text-sm font-bold text-white hover:bg-[#0b3a47] disabled:opacity-60 dark:bg-[#3f93a6] dark:text-[#0f1517]"
          >
            <span>{stepIndex === runQuestions.length - 1 ? t.finishAndReview : t.nextQuestion}</span>
            <NextIcon className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }

  // ---------- SUMMARY & SIGNATURE PHASE ----------
  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[#d6dedc] bg-white p-5 dark:border-[#273438] dark:bg-[#172023] sm:p-6">
        <h2 className="text-xl font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{t.summaryTitle}</h2>

        <div className="mt-4 grid grid-cols-3 gap-3">
          <div className="rounded-xl bg-[#f4f6f5] p-3 text-center dark:bg-[#0f1517]">
            <p className="text-xs text-[#546469] dark:text-[#95a6ab]">{t.scoreLabel}</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#0f4c5c] dark:text-[#66bccf]">
              {summaryStats.score}%
            </p>
          </div>
          <div className="rounded-xl bg-[#f4f6f5] p-3 text-center dark:bg-[#0f1517]">
            <p className="text-xs text-[#546469] dark:text-[#95a6ab]">{t.criticalFailuresLabel}</p>
            <p className={`mt-1 font-mono text-2xl font-bold tabular-nums ${summaryStats.criticalFail > 0 ? 'text-red-700 dark:text-red-300' : 'text-emerald-700 dark:text-emerald-400'}`}>
              {summaryStats.criticalFail}
            </p>
          </div>
          <div className="rounded-xl bg-[#f4f6f5] p-3 text-center dark:bg-[#0f1517]">
            <p className="text-xs text-[#546469] dark:text-[#95a6ab]">{t.actionsToCreateLabel}</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#1e2a2e] dark:text-[#edf2f0]">
              {summaryStats.actionsCount}
            </p>
          </div>
        </div>

        <div className="mt-5">
          <label htmlFor="sup-name" className="mb-1.5 block text-sm font-semibold">{t.supervisorNameLabel}</label>
          <input
            id="sup-name"
            type="text"
            required
            maxLength={FIELD_LIMITS.displayNameMax}
            value={supervisorName}
            onChange={(e) => setSupervisorName(e.target.value)}
            className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
          />
        </div>

        <div className="mt-5">
          <SignaturePad
            label={t.signatureLabel}
            clearLabel={t.clearSignature}
            hint={t.signatureRequiredHint}
            onChange={setSignatureDataUrl}
          />
        </div>

        <div className="mt-6 flex gap-3">
          <button
            type="button"
            disabled={saving}
            onClick={() => setPhase('running')}
            className="min-h-[52px] rounded-xl border border-[#d6dedc] px-5 text-sm font-semibold dark:border-[#324247]"
          >
            {t.prevQuestion}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => { void handleSaveInspection(); }}
            className="min-h-[52px] flex-1 rounded-xl bg-[#0f4c5c] px-4 text-sm font-bold text-white hover:bg-[#0b3a47] disabled:opacity-60 dark:bg-[#3f93a6] dark:text-[#0f1517]"
          >
            {saving ? t.saving : t.saveInspectionButton}
          </button>
        </div>
      </div>
    </div>
  );
}
