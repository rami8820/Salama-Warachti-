import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getSeedTemplates } from '../data/seedTemplates';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { clampString, FIELD_LIMITS, generateDocId, normalizeEmail } from '../lib/validation';
import type {
  AuditAction,
  ChecklistTemplate,
  Locale,
  Member,
  QuestionType,
  SubQuestion,
  TemplateQuestion,
  TemplateSection,
  TemplateStatus,
} from '../types';

function makeTemplateAudit(params: {
  orgId: string;
  actor: Member;
  action: AuditAction;
  entityId: string;
  summary: string;
}) {
  const id = generateDocId('log');
  return {
    ref: doc(db, 'organizations', params.orgId, 'auditLog', id),
    data: {
      id,
      organizationId: params.orgId,
      actorUid: params.actor.uid,
      actorName: clampString(params.actor.displayName, FIELD_LIMITS.displayNameMax),
      actorEmail: normalizeEmail(params.actor.email),
      action: params.action,
      entityType: 'template' as const,
      entityId: params.entityId,
      summary: clampString(params.summary, FIELD_LIMITS.auditSummaryMax),
      createdAt: serverTimestamp(),
    },
  };
}

function buildSiteScope(siteIds?: string[]): string[] {
  const clean = (siteIds ?? []).filter(Boolean).slice(0, FIELD_LIMITS.siteIdsMax);
  return clean.length > 0 ? clean : ['__all__'];
}

export async function loadTemplates(orgId: string, member?: Member): Promise<ChecklistTemplate[]> {
  const path = `organizations/${orgId}/templates`;
  try {
    if (member && member.role === 'supervisor') {
      const scopeValues = ['__all__', ...member.siteIds.filter(Boolean).slice(0, 29)];
      const q = query(
        collection(db, path),
        where('siteScope', 'array-contains-any', scopeValues),
        limit(100)
      );
      const snap = await getDocs(q);
      return snap.docs
        .map((d) => d.data() as ChecklistTemplate)
        .sort((a, b) => a.title.localeCompare(b.title));
    }
    const q = query(collection(db, path), orderBy('title', 'asc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ChecklistTemplate);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadTemplateDetail(
  orgId: string,
  templateId: string
): Promise<{ sections: TemplateSection[]; questions: TemplateQuestion[] }> {
  const sectionsPath = `organizations/${orgId}/templates/${templateId}/sections`;
  const questionsPath = `organizations/${orgId}/templates/${templateId}/questions`;
  try {
    const [secSnap, qSnap] = await Promise.all([
      getDocs(query(collection(db, sectionsPath), orderBy('order', 'asc'), limit(100))),
      getDocs(query(collection(db, questionsPath), orderBy('order', 'asc'), limit(300))),
    ]);
    return {
      sections: secSnap.docs.map((d) => d.data() as TemplateSection),
      questions: qSnap.docs.map((d) => d.data() as TemplateQuestion),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, sectionsPath);
  }
}

export async function createTemplate(params: {
  orgId: string;
  actor: Member;
  title: string;
  category: string;
  description: string;
  siteIds?: string[];
}): Promise<ChecklistTemplate> {
  const id = generateDocId('tpl');
  const cleanTitle = clampString(params.title, FIELD_LIMITS.templateTitleMax);
  const cleanSiteIds = (params.siteIds ?? []).filter(Boolean).slice(0, FIELD_LIMITS.siteIdsMax);
  const siteScope = buildSiteScope(cleanSiteIds);
  const data = {
    id,
    organizationId: params.orgId,
    title: cleanTitle,
    description: clampString(params.description, FIELD_LIMITS.templateDescMax),
    category: clampString(params.category, FIELD_LIMITS.templateCategoryMax),
    status: 'active' as TemplateStatus,
    isExample: false,
    sectionCount: 0,
    questionCount: 0,
    siteIds: cleanSiteIds,
    siteScope,
    createdBy: params.actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const audit = makeTemplateAudit({
    orgId: params.orgId,
    actor: params.actor,
    action: 'template.created',
    entityId: id,
    summary: cleanTitle,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, 'organizations', params.orgId, 'templates', id), data);
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `organizations/${params.orgId}/templates/${id}`);
  }
  return { ...data, createdAt: new Date(), updatedAt: new Date() };
}

export async function updateTemplate(params: {
  orgId: string;
  actor: Member;
  templateId: string;
  title: string;
  category: string;
  description: string;
  siteIds?: string[];
}): Promise<void> {
  const cleanTitle = clampString(params.title, FIELD_LIMITS.templateTitleMax);
  const cleanSiteIds = (params.siteIds ?? []).filter(Boolean).slice(0, FIELD_LIMITS.siteIdsMax);
  const siteScope = buildSiteScope(cleanSiteIds);
  const audit = makeTemplateAudit({
    orgId: params.orgId,
    actor: params.actor,
    action: 'template.updated',
    entityId: params.templateId,
    summary: cleanTitle,
  });

  const batch = writeBatch(db);
  batch.update(doc(db, 'organizations', params.orgId, 'templates', params.templateId), {
    title: cleanTitle,
    category: clampString(params.category, FIELD_LIMITS.templateCategoryMax),
    description: clampString(params.description, FIELD_LIMITS.templateDescMax),
    siteIds: cleanSiteIds,
    siteScope,
    isExample: false,
    updatedAt: serverTimestamp(),
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `organizations/${params.orgId}/templates/${params.templateId}`);
  }
}

export async function setTemplateStatus(params: {
  orgId: string;
  actor: Member;
  template: ChecklistTemplate;
  status: TemplateStatus;
}): Promise<void> {
  const action: AuditAction = params.status === 'archived' ? 'template.archived' : 'template.restored';
  const audit = makeTemplateAudit({
    orgId: params.orgId,
    actor: params.actor,
    action,
    entityId: params.template.id,
    summary: params.template.title,
  });

  const batch = writeBatch(db);
  batch.update(doc(db, 'organizations', params.orgId, 'templates', params.template.id), {
    status: params.status,
    updatedAt: serverTimestamp(),
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `organizations/${params.orgId}/templates/${params.template.id}`);
  }
}

export async function duplicateTemplate(params: {
  orgId: string;
  actor: Member;
  source: ChecklistTemplate;
  copySuffix: string;
}): Promise<ChecklistTemplate> {
  const { sections, questions } = await loadTemplateDetail(params.orgId, params.source.id);
  const newTplId = generateDocId('tpl');
  const newTitle = clampString(`${params.source.title} (${params.copySuffix})`, FIELD_LIMITS.templateTitleMax);

  const batch = writeBatch(db);
  const sectionIdMap = new Map<string, string>();

  const cleanSiteIds = (params.source.siteIds ?? []).filter(Boolean).slice(0, FIELD_LIMITS.siteIdsMax);
  const tplData = {
    id: newTplId,
    organizationId: params.orgId,
    title: newTitle,
    description: params.source.description,
    category: params.source.category,
    status: 'active' as TemplateStatus,
    isExample: false,
    sectionCount: sections.length,
    questionCount: questions.length,
    siteIds: cleanSiteIds,
    siteScope: buildSiteScope(cleanSiteIds),
    createdBy: params.actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  batch.set(doc(db, 'organizations', params.orgId, 'templates', newTplId), tplData);

  for (const s of sections) {
    const newSecId = generateDocId('sec');
    sectionIdMap.set(s.id, newSecId);
    batch.set(doc(db, 'organizations', params.orgId, 'templates', newTplId, 'sections', newSecId), {
      id: newSecId,
      organizationId: params.orgId,
      templateId: newTplId,
      title: s.title,
      order: s.order,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const q of questions) {
    const mappedSecId = sectionIdMap.get(q.sectionId);
    if (!mappedSecId) continue;
    const newQId = generateDocId('q');
    batch.set(doc(db, 'organizations', params.orgId, 'templates', newTplId, 'questions', newQId), {
      id: newQId,
      organizationId: params.orgId,
      templateId: newTplId,
      sectionId: mappedSecId,
      text: q.text,
      type: q.type,
      order: q.order,
      options: q.options.slice(0, FIELD_LIMITS.optionsMax),
      photoRequired: q.photoRequired,
      critical: q.critical,
      subQuestions: q.subQuestions.slice(0, FIELD_LIMITS.subQuestionsMax),
      isExample: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const audit = makeTemplateAudit({
    orgId: params.orgId,
    actor: params.actor,
    action: 'template.duplicated',
    entityId: newTplId,
    summary: newTitle,
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `organizations/${params.orgId}/templates/${newTplId}`);
  }
  return { ...tplData, createdAt: new Date(), updatedAt: new Date() };
}

export async function seedExampleTemplates(params: {
  orgId: string;
  actor: Member;
  locale: Locale;
}): Promise<ChecklistTemplate[]> {
  const defs = getSeedTemplates(params.locale);
  const batch = writeBatch(db);
  const created: ChecklistTemplate[] = [];

  for (const def of defs) {
    const tplId = generateDocId('tpl');
    let qCount = 0;
    for (const sec of def.sections) qCount += sec.questions.length;

    const tplData = {
      id: tplId,
      organizationId: params.orgId,
      title: clampString(def.title, FIELD_LIMITS.templateTitleMax),
      description: clampString(def.description, FIELD_LIMITS.templateDescMax),
      category: clampString(def.category, FIELD_LIMITS.templateCategoryMax),
      status: 'active' as TemplateStatus,
      isExample: true,
      sectionCount: def.sections.length,
      questionCount: qCount,
      siteIds: [] as string[],
      siteScope: ['__all__'],
      createdBy: params.actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    batch.set(doc(db, 'organizations', params.orgId, 'templates', tplId), tplData);
    created.push({ ...tplData, createdAt: new Date(), updatedAt: new Date() });

    def.sections.forEach((sec, sIdx) => {
      const secId = generateDocId('sec');
      batch.set(doc(db, 'organizations', params.orgId, 'templates', tplId, 'sections', secId), {
        id: secId,
        organizationId: params.orgId,
        templateId: tplId,
        title: clampString(sec.title, FIELD_LIMITS.sectionTitleMax),
        order: sIdx,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      sec.questions.forEach((qDef, qIdx) => {
        const qId = generateDocId('q');
        const subs = (qDef.subQuestions ?? []).slice(0, FIELD_LIMITS.subQuestionsMax).map((sq) => ({
          id: generateDocId('sq'),
          text: clampString(sq.text, FIELD_LIMITS.subQuestionTextMax),
          trigger: sq.trigger,
        }));
        batch.set(doc(db, 'organizations', params.orgId, 'templates', tplId, 'questions', qId), {
          id: qId,
          organizationId: params.orgId,
          templateId: tplId,
          sectionId: secId,
          text: clampString(qDef.text, FIELD_LIMITS.questionTextMax),
          type: qDef.type,
          order: qIdx,
          options: (qDef.options ?? []).slice(0, FIELD_LIMITS.optionsMax).map((o) => clampString(o, FIELD_LIMITS.optionTextMax)),
          photoRequired: qDef.photoRequired,
          critical: qDef.critical,
          subQuestions: subs,
          isExample: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    });
  }

  batch.update(doc(db, 'organizations', params.orgId), {
    seedTemplatesLoaded: true,
    updatedAt: serverTimestamp(),
  });

  const audit = makeTemplateAudit({
    orgId: params.orgId,
    actor: params.actor,
    action: 'template.seeded',
    entityId: params.orgId,
    summary: defs.map((d) => d.title).join(' · '),
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `organizations/${params.orgId}/templates`);
  }
  return created;
}

export async function createSection(params: {
  orgId: string;
  template: ChecklistTemplate;
  title: string;
  order: number;
}): Promise<TemplateSection> {
  const id = generateDocId('sec');
  const data = {
    id,
    organizationId: params.orgId,
    templateId: params.template.id,
    title: clampString(params.title, FIELD_LIMITS.sectionTitleMax),
    order: params.order,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'organizations', params.orgId, 'templates', params.template.id, 'sections', id), data);
  batch.update(doc(db, 'organizations', params.orgId, 'templates', params.template.id), {
    sectionCount: params.template.sectionCount + 1,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `organizations/${params.orgId}/templates/${params.template.id}/sections/${id}`);
  }
  return { ...data, createdAt: new Date(), updatedAt: new Date() };
}

export async function updateSectionTitle(params: {
  orgId: string;
  templateId: string;
  sectionId: string;
  title: string;
}): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'organizations', params.orgId, 'templates', params.templateId, 'sections', params.sectionId), {
    title: clampString(params.title, FIELD_LIMITS.sectionTitleMax),
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `organizations/${params.orgId}/templates/${params.templateId}/sections/${params.sectionId}`);
  }
}

export async function reorderSections(params: {
  orgId: string;
  templateId: string;
  sections: TemplateSection[];
}): Promise<void> {
  const batch = writeBatch(db);
  params.sections.forEach((s, idx) => {
    batch.update(doc(db, 'organizations', params.orgId, 'templates', params.templateId, 'sections', s.id), {
      order: idx,
      updatedAt: serverTimestamp(),
    });
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `organizations/${params.orgId}/templates/${params.templateId}/sections`);
  }
}

export async function deleteSectionWithQuestions(params: {
  orgId: string;
  template: ChecklistTemplate;
  sectionId: string;
  remainingSectionsCount: number;
  remainingQuestionsCount: number;
}): Promise<void> {
  const qPath = `organizations/${params.orgId}/templates/${params.template.id}/questions`;
  const qSnap = await getDocs(query(collection(db, qPath), where('sectionId', '==', params.sectionId), limit(100)));

  const batch = writeBatch(db);
  qSnap.docs.forEach((d) => batch.delete(d.ref));
  batch.delete(doc(db, 'organizations', params.orgId, 'templates', params.template.id, 'sections', params.sectionId));
  batch.update(doc(db, 'organizations', params.orgId, 'templates', params.template.id), {
    sectionCount: Math.max(0, params.remainingSectionsCount),
    questionCount: Math.max(0, params.remainingQuestionsCount),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `organizations/${params.orgId}/templates/${params.template.id}/sections/${params.sectionId}`);
  }
}

export async function saveQuestion(params: {
  orgId: string;
  template: ChecklistTemplate;
  sectionId: string;
  existingQuestion?: TemplateQuestion | null;
  text: string;
  type: QuestionType;
  order: number;
  options: string[];
  photoRequired: boolean;
  critical: boolean;
  subQuestions: SubQuestion[];
  newTotalQuestionCount: number;
}): Promise<TemplateQuestion> {
  const isNew = !params.existingQuestion;
  const qId = params.existingQuestion ? params.existingQuestion.id : generateDocId('q');
  const cleanOptions =
    params.type === 'single_choice'
      ? params.options.map((o) => clampString(o, FIELD_LIMITS.optionTextMax)).filter(Boolean).slice(0, FIELD_LIMITS.optionsMax)
      : [];
  const cleanSubs = params.subQuestions
    .map((s) => ({
      id: s.id || generateDocId('sq'),
      text: clampString(s.text, FIELD_LIMITS.subQuestionTextMax),
      trigger: s.trigger,
    }))
    .filter((s) => s.text.length > 0)
    .slice(0, FIELD_LIMITS.subQuestionsMax);

  const batch = writeBatch(db);
  const qRef = doc(db, 'organizations', params.orgId, 'templates', params.template.id, 'questions', qId);

  if (isNew) {
    const data = {
      id: qId,
      organizationId: params.orgId,
      templateId: params.template.id,
      sectionId: params.sectionId,
      text: clampString(params.text, FIELD_LIMITS.questionTextMax),
      type: params.type,
      order: params.order,
      options: cleanOptions,
      photoRequired: params.photoRequired,
      critical: params.critical,
      subQuestions: cleanSubs,
      isExample: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    batch.set(qRef, data);
    batch.update(doc(db, 'organizations', params.orgId, 'templates', params.template.id), {
      questionCount: params.newTotalQuestionCount,
      updatedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, qRef.path);
    }
    return { ...data, createdAt: new Date(), updatedAt: new Date() };
  }

  batch.update(qRef, {
    sectionId: params.sectionId,
    text: clampString(params.text, FIELD_LIMITS.questionTextMax),
    type: params.type,
    order: params.order,
    options: cleanOptions,
    photoRequired: params.photoRequired,
    critical: params.critical,
    subQuestions: cleanSubs,
    isExample: false,
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, qRef.path);
  }
  return {
    ...params.existingQuestion!,
    sectionId: params.sectionId,
    text: clampString(params.text, FIELD_LIMITS.questionTextMax),
    type: params.type,
    order: params.order,
    options: cleanOptions,
    photoRequired: params.photoRequired,
    critical: params.critical,
    subQuestions: cleanSubs,
    isExample: false,
    updatedAt: new Date(),
  };
}

export async function reorderQuestions(params: {
  orgId: string;
  templateId: string;
  questions: TemplateQuestion[];
}): Promise<void> {
  const batch = writeBatch(db);
  params.questions.forEach((q, idx) => {
    batch.update(doc(db, 'organizations', params.orgId, 'templates', params.templateId, 'questions', q.id), {
      order: idx,
      updatedAt: serverTimestamp(),
    });
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `organizations/${params.orgId}/templates/${params.templateId}/questions`);
  }
}

export async function deleteQuestion(params: {
  orgId: string;
  template: ChecklistTemplate;
  questionId: string;
  newTotalQuestionCount: number;
}): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'organizations', params.orgId, 'templates', params.template.id, 'questions', params.questionId));
  batch.update(doc(db, 'organizations', params.orgId, 'templates', params.template.id), {
    questionCount: Math.max(0, params.newTotalQuestionCount),
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `organizations/${params.orgId}/templates/${params.template.id}/questions/${params.questionId}`);
  }
}
