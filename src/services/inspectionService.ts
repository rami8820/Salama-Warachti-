import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { clampString, FIELD_LIMITS, generateDocId, normalizeEmail, toLocalDateISO } from '../lib/validation';
import { makeNotificationPayload } from './notificationService';
import type {
  ActionComment,
  AuditAction,
  AuditEntityType,
  CorrectiveAction,
  Inspection,
  InspectionShift,
  Member,
  QuestionType,
  StoredPhoto,
  SubQuestionAnswer,
} from '../types';

export interface InspectionAnswerSubmission {
  questionId: string;
  sectionId: string;
  sectionTitle: string;
  questionText: string;
  questionType: QuestionType;
  critical: boolean;
  isAdHoc: boolean;
  value: string;
  note: string;
  subAnswers: SubQuestionAnswer[];
  photoDataUrl?: string | null;
  assigneeUid?: string;
  assigneeName?: string;
  dueDate?: string;
}

function makeAudit(params: {
  orgId: string;
  actor: Member;
  action: AuditAction;
  entityType: AuditEntityType;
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
      entityType: params.entityType,
      entityId: params.entityId,
      summary: clampString(params.summary, FIELD_LIMITS.auditSummaryMax),
      createdAt: serverTimestamp(),
    },
  };
}

export async function saveInspectionWithActions(params: {
  orgId: string;
  actor: Member;
  siteId: string;
  siteName: string;
  templateId: string;
  templateTitle: string;
  shift: InspectionShift;
  supervisorName: string;
  includedSectionIds: string[];
  answers: InspectionAnswerSubmission[];
  signatureDataUrl: string | null;
}): Promise<{ inspectionId: string; actionsCreated: number }> {
  const inspectionId = generateDocId('insp');
  const batch = writeBatch(db);

  let yesCount = 0;
  let noCount = 0;
  let naCount = 0;
  let criticalFailureCount = 0;
  let actionsCreated = 0;

  for (const a of params.answers) {
    if (a.questionType === 'yes_no_na') {
      if (a.value === 'yes') yesCount++;
      else if (a.value === 'no') {
        noCount++;
        if (a.critical) criticalFailureCount++;
      } else if (a.value === 'na') naCount++;
    }
  }

  const scorable = yesCount + noCount;
  const scorePercent = scorable > 0 ? Math.round((yesCount / scorable) * 100) : 100;

  let signaturePhotoId: string | undefined;
  if (params.signatureDataUrl && params.signatureDataUrl.length <= FIELD_LIMITS.photoDataUrlMax) {
    signaturePhotoId = generateDocId('ph');
    batch.set(
      doc(db, 'organizations', params.orgId, 'inspections', inspectionId, 'photos', signaturePhotoId),
      {
        id: signaturePhotoId,
        organizationId: params.orgId,
        parentType: 'inspection',
        parentId: inspectionId,
        kind: 'signature',
        dataUrl: params.signatureDataUrl,
        sizeBytes: params.signatureDataUrl.length,
        createdBy: params.actor.uid,
        createdAt: serverTimestamp(),
      }
    );
  }

  const todayISO = toLocalDateISO();

  for (const a of params.answers) {
    let photoId: string | undefined;
    if (a.photoDataUrl && a.photoDataUrl.length <= FIELD_LIMITS.photoDataUrlMax) {
      photoId = generateDocId('ph');
      batch.set(
        doc(db, 'organizations', params.orgId, 'inspections', inspectionId, 'photos', photoId),
        {
          id: photoId,
          organizationId: params.orgId,
          parentType: 'inspection',
          parentId: inspectionId,
          kind: 'question',
          dataUrl: a.photoDataUrl,
          sizeBytes: a.photoDataUrl.length,
          createdBy: params.actor.uid,
          createdAt: serverTimestamp(),
        }
      );
    }

    let actionId: string | undefined;
    if (a.questionType === 'yes_no_na' && a.value === 'no') {
      actionId = generateDocId('act');
      actionsCreated++;
      const actionData: Record<string, unknown> = {
        id: actionId,
        organizationId: params.orgId,
        siteId: params.siteId,
        siteName: clampString(params.siteName, FIELD_LIMITS.siteNameMax),
        inspectionId,
        questionId: a.questionId,
        title: clampString(a.questionText, FIELD_LIMITS.actionTitleMax),
        note: clampString(a.note || '', FIELD_LIMITS.noteMax),
        critical: a.critical,
        assigneeName: clampString(a.assigneeName || '', FIELD_LIMITS.assigneeNameMax),
        dueDate: a.dueDate || todayISO,
        status: 'open',
        createdBy: params.actor.uid,
        createdByName: clampString(params.supervisorName || params.actor.displayName, FIELD_LIMITS.displayNameMax),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (a.assigneeUid) actionData.assigneeUid = a.assigneeUid;
      if (photoId) actionData.beforePhotoId = photoId;
      batch.set(doc(db, 'organizations', params.orgId, 'actions', actionId), actionData);

      if (params.actor.role === 'manager' && a.assigneeUid && a.assigneeUid !== params.actor.uid) {
        const notif = makeNotificationPayload({
          orgId: params.orgId,
          recipientRole: 'supervisor',
          recipientUid: a.assigneeUid,
          type: 'action.assigned',
          priority: a.critical ? 'high' : 'normal',
          title: clampString(a.questionText, 120),
          message: `${params.siteName} · ${a.dueDate || todayISO}`,
          actor: params.actor,
          siteId: params.siteId,
          siteName: params.siteName,
          entityType: 'action',
          entityId: actionId,
        });
        batch.set(notif.ref, notif.data);
      }
    }

    const answerId = generateDocId('ans');
    const answerData: Record<string, unknown> = {
      id: answerId,
      organizationId: params.orgId,
      inspectionId,
      questionId: a.questionId,
      sectionId: a.sectionId,
      sectionTitle: clampString(a.sectionTitle, FIELD_LIMITS.sectionTitleMax),
      questionText: clampString(a.questionText, FIELD_LIMITS.questionTextMax),
      questionType: a.questionType,
      critical: a.critical,
      isAdHoc: a.isAdHoc,
      value: clampString(a.value || '', FIELD_LIMITS.answerTextMax),
      note: clampString(a.note || '', FIELD_LIMITS.noteMax),
      subAnswers: a.subAnswers.slice(0, FIELD_LIMITS.subQuestionsMax),
      createdAt: serverTimestamp(),
    };
    if (photoId) answerData.photoId = photoId;
    if (actionId) answerData.actionId = actionId;

    batch.set(
      doc(db, 'organizations', params.orgId, 'inspections', inspectionId, 'answers', answerId),
      answerData
    );
  }

  const inspectionData: Record<string, unknown> = {
    id: inspectionId,
    organizationId: params.orgId,
    siteId: params.siteId,
    siteName: clampString(params.siteName, FIELD_LIMITS.siteNameMax),
    templateId: params.templateId,
    templateTitle: clampString(params.templateTitle, FIELD_LIMITS.templateTitleMax),
    shift: params.shift,
    supervisorUid: params.actor.uid,
    supervisorName: clampString(params.supervisorName || params.actor.displayName, FIELD_LIMITS.displayNameMax),
    includedSectionIds: params.includedSectionIds.slice(0, FIELD_LIMITS.siteIdsMax),
    totalQuestions: params.answers.length,
    answeredCount: params.answers.filter((a) => a.value !== '').length,
    yesCount,
    noCount,
    naCount,
    scorePercent,
    criticalFailureCount,
    actionsCreatedCount: actionsCreated,
    completedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (signaturePhotoId) inspectionData.signaturePhotoId = signaturePhotoId;

  batch.set(doc(db, 'organizations', params.orgId, 'inspections', inspectionId), inspectionData);

  const audit = makeAudit({
    orgId: params.orgId,
    actor: params.actor,
    action: 'inspection.created',
    entityType: 'inspection',
    entityId: inspectionId,
    summary: `${params.siteName} · ${params.templateTitle} · ${scorePercent}%`,
  });
  batch.set(audit.ref, audit.data);

  if (params.actor.role === 'supervisor' && criticalFailureCount > 0) {
    const notif = makeNotificationPayload({
      orgId: params.orgId,
      recipientRole: 'manager',
      type: 'inspection.critical_failure',
      priority: 'high',
      title: params.templateTitle,
      message: `${params.siteName} · ${criticalFailureCount} critical · ${scorePercent}%`,
      actor: params.actor,
      siteId: params.siteId,
      siteName: params.siteName,
      entityType: 'inspection',
      entityId: inspectionId,
    });
    batch.set(notif.ref, notif.data);
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `organizations/${params.orgId}/inspections/${inspectionId}`);
  }

  return { inspectionId, actionsCreated };
}

export async function loadInspections(orgId: string, member: Member, maxItems = 30): Promise<Inspection[]> {
  const path = `organizations/${orgId}/inspections`;
  try {
    if (member.role === 'supervisor') {
      const ids = member.siteIds.slice(0, FIELD_LIMITS.siteIdsMax);
      if (ids.length === 0) return [];
      const all: Inspection[] = [];
      for (let i = 0; i < ids.length; i += 30) {
        const chunk = ids.slice(i, i + 30);
        const q = query(
          collection(db, path),
          where('siteId', 'in', chunk),
          where('supervisorUid', '==', member.uid),
          limit(maxItems)
        );
        const snap = await getDocs(q);
        all.push(...snap.docs.map((d) => d.data() as Inspection));
      }
      return all.sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt)).slice(0, maxItems);
    }

    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Inspection);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadActions(orgId: string, member: Member, maxItems = 80): Promise<CorrectiveAction[]> {
  const path = `organizations/${orgId}/actions`;
  try {
    if (member.role === 'supervisor') {
      const ids = member.siteIds.slice(0, FIELD_LIMITS.siteIdsMax);
      if (ids.length === 0) return [];
      const byId = new Map<string, CorrectiveAction>();
      for (let i = 0; i < ids.length; i += 30) {
        const chunk = ids.slice(i, i + 30);
        const [createdSnap, assignedSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, path),
              where('siteId', 'in', chunk),
              where('createdBy', '==', member.uid),
              limit(maxItems)
            )
          ),
          getDocs(
            query(
              collection(db, path),
              where('siteId', 'in', chunk),
              where('assigneeUid', '==', member.uid),
              limit(maxItems)
            )
          ),
        ]);
        for (const d of createdSnap.docs) {
          const item = d.data() as CorrectiveAction;
          byId.set(item.id, item);
        }
        for (const d of assignedSnap.docs) {
          const item = d.data() as CorrectiveAction;
          byId.set(item.id, item);
        }
      }
      return Array.from(byId.values())
        .sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt))
        .slice(0, maxItems);
    }

    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as CorrectiveAction);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeInspections(
  orgId: string,
  member: Member,
  maxItems = 80,
  onData: (items: Inspection[]) => void,
  onError: (error: unknown) => void
): Unsubscribe {
  const path = `organizations/${orgId}/inspections`;
  if (member.role === 'supervisor') {
    const ids = member.siteIds.slice(0, FIELD_LIMITS.siteIdsMax);
    if (ids.length === 0) {
      onData([]);
      return () => undefined;
    }
    const chunkMaps = new Map<number, Inspection[]>();
    const unsubs: Unsubscribe[] = [];
    const emit = () => {
      const merged: Inspection[] = [];
      for (const list of chunkMaps.values()) merged.push(...list);
      merged.sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt));
      onData(merged.slice(0, maxItems));
    };
    for (let i = 0; i < ids.length; i += 30) {
      const chunkIdx = i;
      const chunk = ids.slice(i, i + 30);
      const q = query(
        collection(db, path),
        where('siteId', 'in', chunk),
        where('supervisorUid', '==', member.uid),
        limit(maxItems)
      );
      unsubs.push(
        onSnapshot(
          q,
          (snap) => {
            chunkMaps.set(
              chunkIdx,
              snap.docs.map((d) => d.data() as Inspection)
            );
            emit();
          },
          (err) => onError(err)
        )
      );
    }
    return () => {
      for (const u of unsubs) u();
    };
  }

  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(maxItems));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as Inspection)),
    (err) => onError(err)
  );
}

export function subscribeActions(
  orgId: string,
  member: Member,
  maxItems = 80,
  onData: (items: CorrectiveAction[]) => void,
  onError: (error: unknown) => void
): Unsubscribe {
  const path = `organizations/${orgId}/actions`;
  if (member.role === 'supervisor') {
    const ids = member.siteIds.slice(0, FIELD_LIMITS.siteIdsMax);
    if (ids.length === 0) {
      onData([]);
      return () => undefined;
    }
    const bucketMaps = new Map<string, CorrectiveAction[]>();
    const unsubs: Unsubscribe[] = [];
    const emit = () => {
      const byId = new Map<string, CorrectiveAction>();
      for (const list of bucketMaps.values()) {
        for (const item of list) byId.set(item.id, item);
      }
      const sorted = Array.from(byId.values())
        .sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt))
        .slice(0, maxItems);
      onData(sorted);
    };
    for (let i = 0; i < ids.length; i += 30) {
      const chunk = ids.slice(i, i + 30);
      const qCreated = query(
        collection(db, path),
        where('siteId', 'in', chunk),
        where('createdBy', '==', member.uid),
        limit(maxItems)
      );
      const qAssigned = query(
        collection(db, path),
        where('siteId', 'in', chunk),
        where('assigneeUid', '==', member.uid),
        limit(maxItems)
      );
      unsubs.push(
        onSnapshot(
          qCreated,
          (snap) => {
            bucketMaps.set(
              `c_${i}`,
              snap.docs.map((d) => d.data() as CorrectiveAction)
            );
            emit();
          },
          (err) => onError(err)
        )
      );
      unsubs.push(
        onSnapshot(
          qAssigned,
          (snap) => {
            bucketMaps.set(
              `a_${i}`,
              snap.docs.map((d) => d.data() as CorrectiveAction)
            );
            emit();
          },
          (err) => onError(err)
        )
      );
    }
    return () => {
      for (const u of unsubs) u();
    };
  }

  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(maxItems));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as CorrectiveAction)),
    (err) => onError(err)
  );
}

export async function loadInspectionPhoto(
  orgId: string,
  inspectionId: string,
  photoId: string
): Promise<StoredPhoto | null> {
  const path = `organizations/${orgId}/inspections/${inspectionId}/photos/${photoId}`;
  try {
    const snap = await getDoc(doc(db, 'organizations', orgId, 'inspections', inspectionId, 'photos', photoId));
    return snap.exists() ? (snap.data() as StoredPhoto) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function loadInspectionDetail(
  orgId: string,
  inspectionId: string
): Promise<{ answers: import('../types').InspectionAnswer[]; photos: StoredPhoto[] }> {
  const answersPath = `organizations/${orgId}/inspections/${inspectionId}/answers`;
  const photosPath = `organizations/${orgId}/inspections/${inspectionId}/photos`;
  try {
    const [ansSnap, phSnap] = await Promise.all([
      getDocs(query(collection(db, answersPath), limit(300))),
      getDocs(query(collection(db, photosPath), limit(100))),
    ]);
    return {
      answers: ansSnap.docs.map((d) => d.data() as import('../types').InspectionAnswer),
      photos: phSnap.docs.map((d) => d.data() as StoredPhoto),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, answersPath);
  }
}

export async function loadActionPhotos(orgId: string, actionId: string): Promise<StoredPhoto[]> {
  const path = `organizations/${orgId}/actions/${actionId}/photos`;
  try {
    const snap = await getDocs(query(collection(db, path), limit(5)));
    return snap.docs.map((d) => d.data() as StoredPhoto);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadActionComments(orgId: string, actionId: string): Promise<ActionComment[]> {
  const path = `organizations/${orgId}/actions/${actionId}/comments`;
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'asc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ActionComment);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateActionDetails(params: {
  orgId: string;
  actor: Member;
  action: CorrectiveAction;
  assigneeUid?: string;
  assigneeName: string;
  dueDate: string;
  note: string;
}): Promise<void> {
  const isSupervisor = params.actor.role === 'supervisor';
  const updates: Record<string, unknown> = isSupervisor
    ? {
        note: clampString(params.note, FIELD_LIMITS.noteMax),
        updatedAt: serverTimestamp(),
      }
    : {
        assigneeName: clampString(params.assigneeName, FIELD_LIMITS.assigneeNameMax),
        dueDate: params.dueDate,
        note: clampString(params.note, FIELD_LIMITS.noteMax),
        updatedAt: serverTimestamp(),
      };
  if (!isSupervisor && params.assigneeUid) {
    updates.assigneeUid = params.assigneeUid;
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'organizations', params.orgId, 'actions', params.action.id), updates);
  const audit = makeAudit({
    orgId: params.orgId,
    actor: params.actor,
    action: 'action.updated',
    entityType: 'action',
    entityId: params.action.id,
    summary: params.action.title,
  });
  batch.set(audit.ref, audit.data);

  if (
    params.actor.role === 'manager' &&
    params.assigneeUid &&
    params.assigneeUid !== params.action.assigneeUid &&
    params.assigneeUid !== params.actor.uid
  ) {
    const notif = makeNotificationPayload({
      orgId: params.orgId,
      recipientRole: 'supervisor',
      recipientUid: params.assigneeUid,
      type: 'action.assigned',
      priority: params.action.critical ? 'high' : 'normal',
      title: params.action.title,
      message: `${params.action.siteName} · ${params.dueDate}`,
      actor: params.actor,
      siteId: params.action.siteId,
      siteName: params.action.siteName,
      entityType: 'action',
      entityId: params.action.id,
    });
    batch.set(notif.ref, notif.data);
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `organizations/${params.orgId}/actions/${params.action.id}`);
  }
}

export async function completeActionWithPhoto(params: {
  orgId: string;
  actor: Member;
  action: CorrectiveAction;
  afterPhotoDataUrl?: string | null;
  note?: string;
}): Promise<void> {
  const batch = writeBatch(db);
  let afterPhotoId: string | undefined;

  if (params.afterPhotoDataUrl && params.afterPhotoDataUrl.length <= FIELD_LIMITS.photoDataUrlMax) {
    afterPhotoId = generateDocId('ph');
    batch.set(
      doc(db, 'organizations', params.orgId, 'actions', params.action.id, 'photos', afterPhotoId),
      {
        id: afterPhotoId,
        organizationId: params.orgId,
        parentType: 'action',
        parentId: params.action.id,
        kind: 'after',
        dataUrl: params.afterPhotoDataUrl,
        sizeBytes: params.afterPhotoDataUrl.length,
        createdBy: params.actor.uid,
        createdAt: serverTimestamp(),
      }
    );
  }

  const updates: Record<string, unknown> = {
    status: 'done',
    completedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (afterPhotoId) updates.afterPhotoId = afterPhotoId;
  if (typeof params.note === 'string') {
    updates.note = clampString(params.note, FIELD_LIMITS.noteMax);
  }

  batch.update(doc(db, 'organizations', params.orgId, 'actions', params.action.id), updates);

  const audit = makeAudit({
    orgId: params.orgId,
    actor: params.actor,
    action: 'action.completed',
    entityType: 'action',
    entityId: params.action.id,
    summary: params.action.title,
  });
  batch.set(audit.ref, audit.data);

  if (params.actor.role === 'supervisor') {
    const notif = makeNotificationPayload({
      orgId: params.orgId,
      recipientRole: 'manager',
      type: 'action.completed',
      priority: 'normal',
      title: params.action.title,
      message: params.note ? clampString(params.note, 200) : params.action.siteName,
      actor: params.actor,
      siteId: params.action.siteId,
      siteName: params.action.siteName,
      entityType: 'action',
      entityId: params.action.id,
    });
    batch.set(notif.ref, notif.data);
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `organizations/${params.orgId}/actions/${params.action.id}`);
  }
}

export async function addActionComment(params: {
  orgId: string;
  actor: Member;
  actionId: string;
  text: string;
}): Promise<ActionComment> {
  const id = generateDocId('cmt');
  const data = {
    id,
    organizationId: params.orgId,
    actionId: params.actionId,
    authorUid: params.actor.uid,
    authorName: clampString(params.actor.displayName, FIELD_LIMITS.displayNameMax),
    text: clampString(params.text, FIELD_LIMITS.commentMax),
    createdAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'organizations', params.orgId, 'actions', params.actionId, 'comments', id), data);
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `organizations/${params.orgId}/actions/${params.actionId}/comments/${id}`);
  }
  return { ...data, createdAt: new Date() };
}

function getMillis(val: unknown): number {
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (val instanceof Date) return val.getTime();
  return 0;
}

export function isActionOverdue(action: CorrectiveAction): boolean {
  if (action.status === 'done') return false;
  return action.dueDate < toLocalDateISO();
}
