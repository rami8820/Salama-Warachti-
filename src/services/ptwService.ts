import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { clampString, FIELD_LIMITS, generateDocId } from '../lib/validation';
import type {
  Member,
  NotificationPriority,
  NotificationType,
  Permit,
  PermitApproval,
  PermitAttachment,
  PermitAuditLogEntry,
  PermitChecklistAnswer,
  PermitClosure,
  PermitExtension,
  PermitLotoItem,
  PermitRiskAssessment,
  PermitSuspension,
  PtwApprovalStepSummary,
  PtwAttachmentCategory,
  PtwAuditAction,
  PtwPermitType,
  PtwPersonRef,
  PtwRiskLevel,
  PtwRiskMatrix,
  PtwRole,
  PtwSettings,
  PtwTemplate,
  PtwWorkerRef,
} from '../types';
import { makeNotificationPayload } from './notificationService';
import {
  calculateRiskLevel,
  calculateRiskScore,
  formatPermitNumber,
  getHighestRiskLevel,
  timestampToMillis,
} from './ptwRules';

function throwPtwStageError(
  error: unknown,
  stage: string,
  operationType: OperationType,
  path: string
): never {
  try {
    handleFirestoreError(error, operationType, path);
  } catch (wrapped) {
    if (wrapped && typeof wrapped === 'object') {
      (wrapped as { ptwStage?: string }).ptwStage = stage;
    }
    throw wrapped;
  }
}

function ensureMinText(raw: string | undefined, fallback: string, maxLen: number): string {
  const cleaned = clampString(raw || fallback, maxLen);
  return cleaned.length >= 2 ? cleaned : fallback;
}

function makePermitAuditPayload(params: {
  orgId: string;
  permitId: string;
  permitNumber: string;
  action: PtwAuditAction;
  actor: Member;
  previousValue?: string;
  newValue?: string;
  notes?: string;
}) {
  const id = generateDocId('plog');
  const actorName = clampString(params.actor.displayName || params.actor.username || 'User', FIELD_LIMITS.displayNameMax);
  return {
    ref: doc(db, 'organizations', params.orgId, 'permits', params.permitId, 'auditLogs', id),
    data: {
      id,
      organizationId: params.orgId,
      permitId: params.permitId,
      permitNumber: clampString(params.permitNumber, 40),
      action: params.action,
      actorUid: params.actor.uid,
      actorName: actorName.length >= 2 ? actorName : 'User',
      previousValue: clampString(params.previousValue ?? '', FIELD_LIMITS.ptwAuditValueMax),
      newValue: clampString(params.newValue ?? '', FIELD_LIMITS.ptwAuditValueMax),
      notes: clampString(params.notes ?? '', FIELD_LIMITS.ptwNoteMax),
      createdAt: serverTimestamp(),
    },
  };
}

function safePersonRef(p?: Partial<PtwPersonRef>): PtwPersonRef {
  return {
    uid: clampString(p?.uid ?? '', 128),
    name: clampString(p?.name ?? '', 100),
    roleLabel: clampString(p?.roleLabel ?? '', 60),
  };
}

function normalizeDateTimeInput(raw: string): string {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(trimmed)) return trimmed.slice(0, 16);
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

async function emitPtwNotification(params: {
  orgId: string;
  actor: Member;
  permit: Pick<Permit, 'id' | 'permitNumber' | 'siteId' | 'siteName' | 'createdBy'>;
  type: NotificationType;
  priority: NotificationPriority;
  title: string;
  message: string;
}): Promise<void> {
  try {
    if (params.actor.role === 'supervisor') {
      const allowed: NotificationType[] = [
        'ptw.submitted',
        'ptw.suspended',
        'ptw.extension_requested',
        'ptw.closed',
      ];
      if (!allowed.includes(params.type)) return;
      const ntf = makeNotificationPayload({
        orgId: params.orgId,
        recipientRole: 'manager',
        type: params.type,
        priority: params.priority,
        title: params.title,
        message: params.message,
        actor: params.actor,
        siteId: params.permit.siteId,
        siteName: params.permit.siteName,
        entityType: 'permit',
        entityId: params.permit.id,
      });
      await setDoc(ntf.ref, ntf.data);
    } else if (params.actor.role === 'manager' && params.permit.createdBy && params.permit.createdBy !== params.actor.uid) {
      const allowed: NotificationType[] = [
        'ptw.approved',
        'ptw.rejected',
        'ptw.returned',
        'ptw.activated',
        'ptw.suspended',
        'ptw.closed',
      ];
      if (!allowed.includes(params.type)) return;
      const ntf = makeNotificationPayload({
        orgId: params.orgId,
        recipientRole: 'supervisor',
        recipientUid: params.permit.createdBy,
        type: params.type,
        priority: params.priority,
        title: params.title,
        message: params.message,
        actor: params.actor,
        siteId: params.permit.siteId,
        siteName: params.permit.siteName,
        entityType: 'permit',
        entityId: params.permit.id,
      });
      await setDoc(ntf.ref, ntf.data);
    }
  } catch (err) {
    // Non-blocking notification delivery so main PTW transitions never fail silently on notification edge cases
    console.warn('PTW notification write skipped:', err);
  }
}

export function subscribePermits(
  orgId: string,
  member: Member,
  maxItems = 80,
  onData: (items: Permit[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const colRef = collection(db, 'organizations', orgId, 'permits');
  let q;
  if (member.role === 'supervisor') {
    const allowedSites = member.siteIds.slice(0, 30);
    if (allowedSites.length === 0) {
      onData([]);
      return () => undefined;
    }
    q = query(colRef, where('siteId', 'in', allowedSites), limit(maxItems));
  } else {
    q = query(colRef, limit(maxItems));
  }

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as Permit)
        .sort((a, b) => (timestampToMillis(b.createdAt) ?? 0) - (timestampToMillis(a.createdAt) ?? 0));
      onData(items);
    },
    (err) => onError(err)
  );
}

export interface PermitFullDetails {
  permit: Permit;
  risks: PermitRiskAssessment[];
  checklistAnswers: PermitChecklistAnswer[];
  loto: PermitLotoItem[];
  approvals: PermitApproval[];
  extensions: PermitExtension[];
  suspensions: PermitSuspension[];
  closure: PermitClosure | null;
  attachments: PermitAttachment[];
  auditLogs: PermitAuditLogEntry[];
}

export async function loadPermitDetails(orgId: string, permitId: string): Promise<PermitFullDetails | null> {
  const base = doc(db, 'organizations', orgId, 'permits', permitId);
  try {
    const [
      permitSnap,
      risksSnap,
      ansSnap,
      lotoSnap,
      appSnap,
      extSnap,
      susSnap,
      closureSnap,
      attSnap,
      logSnap,
    ] = await Promise.all([
      getDoc(base),
      getDocs(collection(base, 'risks')),
      getDocs(collection(base, 'checklistAnswers')),
      getDocs(collection(base, 'loto')),
      getDocs(collection(base, 'approvals')),
      getDocs(collection(base, 'extensions')),
      getDocs(collection(base, 'suspensions')),
      getDoc(doc(base, 'closure', 'final')),
      getDocs(collection(base, 'attachments')),
      getDocs(collection(base, 'auditLogs')),
    ]);

    if (!permitSnap.exists()) return null;

    return {
      permit: permitSnap.data() as Permit,
      risks: risksSnap.docs.map((d) => d.data() as PermitRiskAssessment),
      checklistAnswers: ansSnap.docs.map((d) => d.data() as PermitChecklistAnswer),
      loto: lotoSnap.docs.map((d) => d.data() as PermitLotoItem),
      approvals: appSnap.docs
        .map((d) => d.data() as PermitApproval)
        .sort((a, b) => a.order - b.order),
      extensions: extSnap.docs
        .map((d) => d.data() as PermitExtension)
        .sort((a, b) => (timestampToMillis(b.createdAt) ?? 0) - (timestampToMillis(a.createdAt) ?? 0)),
      suspensions: susSnap.docs
        .map((d) => d.data() as PermitSuspension)
        .sort((a, b) => (timestampToMillis(b.suspendedAt) ?? 0) - (timestampToMillis(a.suspendedAt) ?? 0)),
      closure: closureSnap.exists() ? (closureSnap.data() as PermitClosure) : null,
      attachments: attSnap.docs
        .map((d) => d.data() as PermitAttachment)
        .sort((a, b) => (timestampToMillis(b.createdAt) ?? 0) - (timestampToMillis(a.createdAt) ?? 0)),
      auditLogs: logSnap.docs
        .map((d) => d.data() as PermitAuditLogEntry)
        .sort((a, b) => (timestampToMillis(b.createdAt) ?? 0) - (timestampToMillis(a.createdAt) ?? 0)),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `organizations/${orgId}/permits/${permitId}`);
  }
}

/**
 * Atomically allocates the next sequential permit number for the given year.
 * Matches firestore.rules: create sets nextSeq=2 (returns seq 1); update increments nextSeq by 1.
 */
async function allocatePermitNumber(params: {
  orgId: string;
  year: number;
  prefix: string;
  typeCode: string;
  includeTypeCode: boolean;
}): Promise<string> {
  const yearId = String(params.year);
  const counterPath = `organizations/${params.orgId}/ptwCounters/${yearId}`;
  const counterRef = doc(db, 'organizations', params.orgId, 'ptwCounters', yearId);
  let seq: number;
  try {
    seq = await runTransaction(db, async (tx) => {
      const snap = await tx.get(counterRef);
      if (!snap.exists()) {
        tx.set(counterRef, {
          year: params.year,
          organizationId: params.orgId,
          nextSeq: 2,
          updatedAt: serverTimestamp(),
        });
        return 1;
      }
      const currentNext = Number(snap.data().nextSeq ?? 2);
      tx.update(counterRef, {
        nextSeq: currentNext + 1,
        updatedAt: serverTimestamp(),
      });
      return currentNext;
    });
  } catch (error) {
    throwPtwStageError(error, 'ptwCounters', OperationType.WRITE, counterPath);
  }

  return formatPermitNumber({
    prefix: params.prefix,
    year: params.year,
    seq,
    typeCode: params.typeCode,
    includeTypeCode: params.includeTypeCode,
  });
}

export async function createPermitDraft(params: {
  orgId: string;
  actor: Member;
  settings: PtwSettings | null;
  type: PtwPermitType;
  template: PtwTemplate;
  siteId: string;
  siteName: string;
  department: string;
  exactLocation: string;
  workDescription: string;
  workOrderNumber: string;
  contractor: string;
  requestDate: string;
  requester: PtwPersonRef;
  performingSupervisor: PtwPersonRef;
  areaAuthority: PtwPersonRef;
  hseOfficer: PtwPersonRef;
  permitIssuer: PtwPersonRef;
  workers: PtwWorkerRef[];
  plannedStartAt: string;
  plannedEndAt: string;
  lotoRequired: boolean;
}): Promise<string> {
  // Fail fast with exact stage error before touching ptwCounters
  if (params.actor.role === 'viewer' || params.actor.status !== 'active') {
    const err = Object.assign(new Error('permission-denied'), { code: 'permission-denied' });
    throwPtwStageError(err, 'role_check', OperationType.CREATE, `organizations/${params.orgId}/permits`);
  }
  if (params.actor.role === 'supervisor' && !params.actor.siteIds.includes(params.siteId)) {
    const err = Object.assign(new Error('permission-denied'), { code: 'permission-denied' });
    throwPtwStageError(err, 'site_access', OperationType.CREATE, `organizations/${params.orgId}/sites/${params.siteId}`);
  }

  const permitId = generateDocId('ptw');
  const startIso = normalizeDateTimeInput(params.plannedStartAt);
  const endIso = normalizeDateTimeInput(params.plannedEndAt);
  const startDate = new Date(startIso);
  const endDate = new Date(endIso);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
    throw new Error('INVALID_DATES');
  }

  const year = Math.max(2024, Math.min(2100, startDate.getFullYear()));
  const permitNumber = await allocatePermitNumber({
    orgId: params.orgId,
    year,
    prefix: params.settings?.numberPrefix ?? 'PTW',
    typeCode: params.type.code,
    includeTypeCode: params.settings?.includeTypeCode ?? true,
  });

  const requiredRoles: PtwRole[] =
    params.template.requiredApprovalRoles.length > 0
      ? params.template.requiredApprovalRoles
      : params.type.defaultApprovalRoles.length > 0
      ? params.type.defaultApprovalRoles
      : ['permit_issuer'];

  const approvalSteps: PtwApprovalStepSummary[] = requiredRoles.map((role) => ({
    role,
    status: 'pending',
  }));

  const permitRef = doc(db, 'organizations', params.orgId, 'permits', permitId);
  const checklistTotal = params.template.fields.length;

  const permitDoc = {
    id: permitId,
    organizationId: params.orgId,
    permitNumber,
    typeId: params.type.id,
    typeCode: params.type.code,
    typeNameAr: ensureMinText(params.type.nameAr, params.type.code || 'PTW', 100),
    typeNameFr: ensureMinText(params.type.nameFr, params.type.code || 'PTW', 100),
    templateId: params.template.id,
    templateVersion: params.template.version || 1,
    siteId: params.siteId,
    siteName: ensureMinText(params.siteName, params.siteId, 100),
    department: clampString(params.department, FIELD_LIMITS.ptwDepartmentMax),
    exactLocation: clampString(params.exactLocation, FIELD_LIMITS.ptwLocationMax),
    workDescription: clampString(params.workDescription, FIELD_LIMITS.ptwDescMax),
    workOrderNumber: clampString(params.workOrderNumber, FIELD_LIMITS.ptwWorkOrderMax),
    contractor: clampString(params.contractor, FIELD_LIMITS.ptwContractorMax),
    requestDate: params.requestDate,
    requester: safePersonRef(params.requester),
    performingSupervisor: safePersonRef(params.performingSupervisor),
    areaAuthority: safePersonRef(params.areaAuthority),
    hseOfficer: safePersonRef(params.hseOfficer),
    permitIssuer: safePersonRef(params.permitIssuer),
    workers: params.workers.slice(0, FIELD_LIMITS.ptwWorkersMax),
    plannedStartAt: startIso,
    plannedEndAt: endIso,
    plannedStartTs: Timestamp.fromDate(startDate),
    plannedEndTs: Timestamp.fromDate(endDate),
    activeUntil: Timestamp.fromDate(endDate),
    status: 'draft' as const,
    statusReason: '',
    requiredApprovalRoles: requiredRoles,
    approvalSteps,
    requiredStepsCount: requiredRoles.length,
    approvedStepsCount: 0,
    allApprovalsCompleted: false,
    riskCount: 0,
    highestResidualRisk: 'low' as const,
    checklistTotal,
    checklistAnswered: 0,
    checklistComplete: checklistTotal === 0,
    lotoRequired: Boolean(params.lotoRequired),
    lotoCount: 0,
    lotoVerified: false,
    lotoDeisolated: false,
    extensionCount: 0,
    suspensionCount: 0,
    closureCompleted: false,
    attachmentCount: 0,
    createdBy: params.actor.uid,
    createdByName: ensureMinText(params.actor.displayName || params.actor.username, 'User', 100),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(permitRef, permitDoc);

  requiredRoles.forEach((role, idx) => {
    const person =
      role === 'area_authority'
        ? params.areaAuthority
        : role === 'hse_officer'
        ? params.hseOfficer
        : role === 'permit_issuer'
        ? params.permitIssuer
        : role === 'performing_supervisor'
        ? params.performingSupervisor
        : undefined;
    batch.set(doc(permitRef, 'approvals', role), {
      id: role,
      organizationId: params.orgId,
      permitId,
      role,
      order: idx + 1,
      status: 'pending',
      assignedUid: clampString(person?.uid ?? '', 128),
      assignedName: clampString(person?.name ?? '', 100),
      comment: '',
      rejectionReason: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  const audit = makePermitAuditPayload({
    orgId: params.orgId,
    permitId,
    permitNumber,
    action: 'permit.created',
    actor: params.actor,
    newValue: 'draft',
    notes: params.exactLocation,
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
    return permitId;
  } catch (error) {
    throwPtwStageError(
      error,
      'permits+approvals+auditLogs',
      OperationType.CREATE,
      `organizations/${params.orgId}/permits/${permitId}`
    );
  }
}

export async function updatePermitDraft(params: {
  orgId: string;
  actor: Member;
  permit: Permit;
  department: string;
  exactLocation: string;
  workDescription: string;
  workOrderNumber: string;
  contractor: string;
  performingSupervisor: PtwPersonRef;
  areaAuthority: PtwPersonRef;
  hseOfficer: PtwPersonRef;
  permitIssuer: PtwPersonRef;
  workers: PtwWorkerRef[];
  plannedStartAt: string;
  plannedEndAt: string;
  lotoRequired: boolean;
}): Promise<void> {
  const startIso = normalizeDateTimeInput(params.plannedStartAt);
  const endIso = normalizeDateTimeInput(params.plannedEndAt);
  const startDate = new Date(startIso);
  const endDate = new Date(endIso);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
    throw new Error('INVALID_DATES');
  }

  const permitRef = doc(db, 'organizations', params.orgId, 'permits', params.permit.id);
  const batch = writeBatch(db);
  batch.update(permitRef, {
    department: clampString(params.department, FIELD_LIMITS.ptwDepartmentMax),
    exactLocation: clampString(params.exactLocation, FIELD_LIMITS.ptwLocationMax),
    workDescription: clampString(params.workDescription, FIELD_LIMITS.ptwDescMax),
    workOrderNumber: clampString(params.workOrderNumber, FIELD_LIMITS.ptwWorkOrderMax),
    contractor: clampString(params.contractor, FIELD_LIMITS.ptwContractorMax),
    performingSupervisor: safePersonRef(params.performingSupervisor),
    areaAuthority: safePersonRef(params.areaAuthority),
    hseOfficer: safePersonRef(params.hseOfficer),
    permitIssuer: safePersonRef(params.permitIssuer),
    workers: params.workers.slice(0, FIELD_LIMITS.ptwWorkersMax),
    plannedStartAt: startIso,
    plannedEndAt: endIso,
    plannedStartTs: Timestamp.fromDate(startDate),
    plannedEndTs: Timestamp.fromDate(endDate),
    activeUntil: Timestamp.fromDate(endDate),
    lotoRequired: Boolean(params.lotoRequired),
    updatedAt: serverTimestamp(),
  });
  const audit = makePermitAuditPayload({
    orgId: params.orgId,
    permitId: params.permit.id,
    permitNumber: params.permit.permitNumber,
    action: 'permit.updated',
    actor: params.actor,
    previousValue: params.permit.status,
    newValue: 'draft',
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `organizations/${params.orgId}/permits/${params.permit.id}`);
  }
}

export async function savePermitRisk(params: {
  orgId: string;
  actor: Member;
  permit: Permit;
  matrix: PtwRiskMatrix;
  existingId?: string;
  existingCreatedBy?: string;
  existingCreatedAt?: unknown;
  allRisks: PermitRiskAssessment[];
  hazard: string;
  consequences: string;
  existingControls: string;
  initialLikelihood: number;
  initialSeverity: number;
  additionalControls: string;
  residualLikelihood: number;
  residualSeverity: number;
  responsiblePerson: string;
  responsibleUid: string;
}): Promise<void> {
  const id = params.existingId ?? generateDocId('prisk');
  const initialScore = calculateRiskScore(params.initialLikelihood, params.initialSeverity);
  const initialLevel = calculateRiskLevel(initialScore, params.matrix);
  const residualScore = calculateRiskScore(params.residualLikelihood, params.residualSeverity);
  const residualLevel = calculateRiskLevel(residualScore, params.matrix);

  const permitRef = doc(db, 'organizations', params.orgId, 'permits', params.permit.id);
  const riskRef = doc(permitRef, 'risks', id);

  const nextLevels: PtwRiskLevel[] = params.allRisks
    .filter((r) => r.id !== id)
    .map((r) => r.residualLevel);
  nextLevels.push(residualLevel);
  const riskCount = params.allRisks.filter((r) => r.id !== id).length + 1;

  const batch = writeBatch(db);
  batch.set(riskRef, {
    id,
    organizationId: params.orgId,
    permitId: params.permit.id,
    hazard: clampString(params.hazard, FIELD_LIMITS.ptwRiskTextMax),
    consequences: clampString(params.consequences, FIELD_LIMITS.ptwRiskTextMax),
    existingControls: clampString(params.existingControls, FIELD_LIMITS.ptwControlsMax),
    initialLikelihood: Math.max(1, Math.min(5, Math.round(params.initialLikelihood))),
    initialSeverity: Math.max(1, Math.min(5, Math.round(params.initialSeverity))),
    initialScore,
    initialLevel,
    additionalControls: clampString(params.additionalControls, FIELD_LIMITS.ptwControlsMax),
    residualLikelihood: Math.max(1, Math.min(5, Math.round(params.residualLikelihood))),
    residualSeverity: Math.max(1, Math.min(5, Math.round(params.residualSeverity))),
    residualScore,
    residualLevel,
    responsiblePerson: clampString(params.responsiblePerson, 100),
    responsibleUid: clampString(params.responsibleUid, 128),
    createdBy: params.existingCreatedBy ?? params.actor.uid,
    createdAt: params.existingCreatedAt ?? serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(permitRef, {
    riskCount,
    highestResidualRisk: getHighestRiskLevel(nextLevels),
    updatedAt: serverTimestamp(),
  });

  const audit = makePermitAuditPayload({
    orgId: params.orgId,
    permitId: params.permit.id,
    permitNumber: params.permit.permitNumber,
    action: 'permit.risk_saved',
    actor: params.actor,
    newValue: residualLevel,
    notes: params.hazard,
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `organizations/${params.orgId}/permits/${params.permit.id}/risks/${id}`);
  }
}

export async function deletePermitRisk(params: {
  orgId: string;
  permit: Permit;
  riskId: string;
  remainingRisks: PermitRiskAssessment[];
}): Promise<void> {
  const permitRef = doc(db, 'organizations', params.orgId, 'permits', params.permit.id);
  try {
    await deleteDoc(doc(permitRef, 'risks', params.riskId));
    await updateDoc(permitRef, {
      riskCount: params.remainingRisks.length,
      highestResidualRisk: getHighestRiskLevel(params.remainingRisks.map((r) => r.residualLevel)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `organizations/${params.orgId}/permits/${params.permit.id}/risks/${params.riskId}`);
  }
}

export async function savePermitChecklistAnswers(params: {
  orgId: string;
  actor: Member;
  permit: Permit;
  template: PtwTemplate;
  answers: Array<{
    fieldId: string;
    value: string;
    note: string;
  }>;
}): Promise<void> {
  const permitRef = doc(db, 'organizations', params.orgId, 'permits', params.permit.id);
  const batch = writeBatch(db);
  const byId = new Map(params.answers.map((a) => [a.fieldId, a]));

  let answeredCount = 0;
  let requiredAllFilled = true;

  for (const field of params.template.fields) {
    const entry = byId.get(field.id);
    const val = clampString(entry?.value ?? '', 600);
    const note = clampString(entry?.note ?? '', 600);
    const filled = field.type === 'checkbox' ? val === 'true' || val === 'false' : val.length > 0;
    if (filled) answeredCount++;
    if (field.required && !filled) requiredAllFilled = false;

    batch.set(doc(permitRef, 'checklistAnswers', field.id), {
      id: field.id,
      organizationId: params.orgId,
      permitId: params.permit.id,
      sectionId: field.sectionId,
      fieldId: field.id,
      labelAr: field.labelAr,
      labelFr: field.labelFr,
      type: field.type,
      required: field.required,
      critical: field.critical,
      value: val,
      note,
      answeredBy: params.actor.uid,
      answeredByName: clampString(params.actor.displayName || params.actor.username || 'User', 100),
      updatedAt: serverTimestamp(),
    });
  }

  batch.update(permitRef, {
    checklistAnswered: answeredCount,
    checklistComplete: requiredAllFilled,
    updatedAt: serverTimestamp(),
  });

  const audit = makePermitAuditPayload({
    orgId: params.orgId,
    permitId: params.permit.id,
    permitNumber: params.permit.permitNumber,
    action: 'permit.checklist_saved',
    actor: params.actor,
    newValue: `${answeredCount}/${params.template.fields.length}`,
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `organizations/${params.orgId}/permits/${params.permit.id}/checklistAnswers`);
  }
}

export async function addPermitLoto(params: {
  orgId: string;
  actor: Member;
  permit: Permit;
  existingItems: PermitLotoItem[];
  energySource: string;
  isolationPoint: string;
  isolationMethod: string;
  lockNumber: string;
  tagNumber: string;
  responsiblePerson: string;
  responsibleUid: string;
}): Promise<void> {
  const id = generateDocId('loto');
  const permitRef = doc(db, 'organizations', params.orgId, 'permits', params.permit.id);
  const batch = writeBatch(db);
  batch.set(doc(permitRef, 'loto', id), {
    id,
    organizationId: params.orgId,
    permitId: params.permit.id,
    energySource: clampString(params.energySource, FIELD_LIMITS.ptwLotoTextMax),
    isolationPoint: clampString(params.isolationPoint, FIELD_LIMITS.ptwLotoTextMax),
    isolationMethod: clampString(params.isolationMethod, FIELD_LIMITS.ptwLotoTextMax),
    lockNumber: clampString(params.lockNumber, 60),
    tagNumber: clampString(params.tagNumber, 60),
    responsiblePerson: clampString(params.responsiblePerson, 100),
    responsibleUid: clampString(params.responsibleUid, 128),
    verified: false,
    deisolated: false,
    createdBy: params.actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(permitRef, {
    lotoCount: params.existingItems.length + 1,
    lotoVerified: false,
    lotoDeisolated: false,
    updatedAt: serverTimestamp(),
  });
  const audit = makePermitAuditPayload({
    orgId: params.orgId,
    permitId: params.permit.id,
    permitNumber: params.permit.permitNumber,
    action: 'permit.loto_added',
    actor: params.actor,
    notes: `${params.energySource} - ${params.isolationPoint}`,
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `organizations/${params.orgId}/permits/${params.permit.id}/loto/${id}`);
  }
}

export async function verifyPermitLotoItem(params: {
  orgId: string;
  actor: Member;
  permit: Permit;
  item: PermitLotoItem;
  allItems: PermitLotoItem[];
  note: string;
}): Promise<void> {
  const permitRef = doc(db, 'organizations', params.orgId, 'permits', params.permit.id);
  const allVerified = params.allItems.every((x) => (x.id === params.item.id ? true : x.verified));
  const batch = writeBatch(db);
  batch.update(doc(permitRef, 'loto', params.item.id), {
    ...params.item,
    verified: true,
    verifiedByUid: params.actor.uid,
    verifiedByName: clampString(params.actor.displayName || 'User', 100),
    verifiedNote: clampString(params.note, 400),
    isolatedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(permitRef, {
    lotoVerified: allVerified,
    updatedAt: serverTimestamp(),
  });
  const audit = makePermitAuditPayload({
    orgId: params.orgId,
    permitId: params.permit.id,
    permitNumber: params.permit.permitNumber,
    action: 'permit.loto_verified',
    actor: params.actor,
    notes: params.item.isolationPoint,
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `organizations/${params.orgId}/permits/${params.permit.id}/loto/${params.item.id}`);
  }
}

export async function deisolatePermitLotoItem(params: {
  orgId: string;
  actor: Member;
  permit: Permit;
  item: PermitLotoItem;
  allItems: PermitLotoItem[];
  note: string;
}): Promise<void> {
  const permitRef = doc(db, 'organizations', params.orgId, 'permits', params.permit.id);
  const allDeisolated = params.allItems.every((x) => (x.id === params.item.id ? true : x.deisolated));
  const batch = writeBatch(db);
  batch.update(doc(permitRef, 'loto', params.item.id), {
    ...params.item,
    deisolated: true,
    deisolationAuthByUid: params.actor.uid,
    deisolationAuthByName: clampString(params.actor.displayName || 'User', 100),
    deisolationNote: clampString(params.note, 400),
    deisolatedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(permitRef, {
    lotoDeisolated: allDeisolated,
    updatedAt: serverTimestamp(),
  });
  const audit = makePermitAuditPayload({
    orgId: params.orgId,
    permitId: params.permit.id,
    permitNumber: params.permit.permitNumber,
    action: 'permit.loto_deisolated',
    actor: params.actor,
    notes: params.item.isolationPoint,
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `organizations/${params.orgId}/permits/${params.permit.id}/loto/${params.item.id}`);
  }
}

export async function submitPermit(params: {
  orgId: string;
  actor: Member;
  permit: Permit;
  approvals: PermitApproval[];
}): Promise<void> {
  const permitRef = doc(db, 'organizations', params.orgId, 'permits', params.permit.id);
  // First reset any previously returned/rejected approval steps while permit status is still 'draft' (rule requirement)
  const needsReset = params.approvals.some((a) => a.status !== 'pending');
  if (needsReset) {
    const resetBatch = writeBatch(db);
    for (const step of params.approvals) {
      if (step.status !== 'pending') {
        resetBatch.update(doc(permitRef, 'approvals', step.id), {
          status: 'pending',
          comment: '',
          rejectionReason: '',
          updatedAt: serverTimestamp(),
        });
      }
    }
    try {
      await resetBatch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `organizations/${params.orgId}/permits/${params.permit.id}/approvals`);
    }
  }

  const resetSteps: PtwApprovalStepSummary[] = params.permit.requiredApprovalRoles.map((role) => ({
    role,
    status: 'pending',
  }));

  const batch = writeBatch(db);
  batch.update(permitRef, {
    status: 'submitted',
    statusReason: '',
    approvalSteps: resetSteps,
    approvedStepsCount: 0,
    allApprovalsCompleted: false,
    updatedAt: serverTimestamp(),
  });

  const audit = makePermitAuditPayload({
    orgId: params.orgId,
    permitId: params.permit.id,
    permitNumber: params.permit.permitNumber,
    action: 'permit.submitted',
    actor: params.actor,
    previousValue: params.permit.status,
    newValue: 'submitted',
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `organizations/${params.orgId}/permits/${params.permit.id}`);
  }

  await emitPtwNotification({
    orgId: params.orgId,
    actor: params.actor,
    permit: params.permit,
    type: 'ptw.submitted',
    priority: 'normal',
    title: params.permit.permitNumber,
    message: `${params.permit.typeNameAr} · ${params.permit.exactLocation}`,
  });
}

export async function decidePermitApproval(params: {
  orgId: string;
  actor: Member;
  permit: Permit;
  step: PermitApproval;
  allSteps: PermitApproval[];
  decision: 'approved' | 'rejected' | 'returned';
  comment: string;
  reason: string;
  signatureDataUrl?: string | null;
}): Promise<void> {
  const permitRef = doc(db, 'organizations', params.orgId, 'permits', params.permit.id);

  // If permit is still in 'submitted', transition submitted -> under_review first as required by rules.
  if (params.permit.status === 'submitted') {
    const startBatch = writeBatch(db);
    startBatch.update(permitRef, {
      status: 'under_review',
      updatedAt: serverTimestamp(),
    });
    const startAudit = makePermitAuditPayload({
      orgId: params.orgId,
      permitId: params.permit.id,
      permitNumber: params.permit.permitNumber,
      action: 'permit.review_started',
      actor: params.actor,
      previousValue: 'submitted',
      newValue: 'under_review',
    });
    startBatch.set(startAudit.ref, startAudit.data);
    try {
      await startBatch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `organizations/${params.orgId}/permits/${params.permit.id}`);
    }
  }

  let signatureAttachmentId: string | undefined;
  let attachmentIncrement = 0;
  if (params.signatureDataUrl && params.signatureDataUrl.startsWith('data:image/')) {
    signatureAttachmentId = await addPermitAttachment({
      orgId: params.orgId,
      actor: params.actor,
      permit: params.permit,
      category: 'signature',
      fileName: `sig_${params.step.role}.jpg`,
      mimeType: 'image/jpeg',
      dataUrl: params.signatureDataUrl,
      note: params.step.role,
      skipCounterUpdate: true,
    });
    attachmentIncrement = 1;
  }

  const nowIso = new Date().toISOString();
  const nextSteps: PtwApprovalStepSummary[] = params.allSteps.map((s) =>
    s.id === params.step.id
      ? {
          role: s.role,
          status: params.decision,
          decidedByUid: params.actor.uid,
          decidedByName: clampString(params.actor.displayName || 'User', 100),
          decidedAt: nowIso,
        }
      : {
          role: s.role,
          status: s.status,
          ...(s.decidedByUid ? { decidedByUid: s.decidedByUid } : {}),
          ...(s.decidedByName ? { decidedByName: s.decidedByName } : {}),
          ...(s.decidedAt && typeof s.decidedAt === 'string' ? { decidedAt: s.decidedAt } : {}),
        }
  );

  const approvedCount = nextSteps.filter((s) => s.status === 'approved').length;
  const allApproved = params.allSteps.length > 0 && approvedCount === params.allSteps.length;

  let nextPermitStatus = 'under_review' as Permit['status'];
  let auditAction: PtwAuditAction = 'permit.approval_approved';
  let notifType: NotificationType | null = null;
  let notifPriority: NotificationPriority = 'normal';

  if (params.decision === 'rejected') {
    nextPermitStatus = 'rejected';
    auditAction = 'permit.rejected';
    notifType = 'ptw.rejected';
    notifPriority = 'high';
  } else if (params.decision === 'returned') {
    nextPermitStatus = 'draft';
    auditAction = 'permit.returned';
    notifType = 'ptw.returned';
  } else if (allApproved) {
    nextPermitStatus = 'approved';
    auditAction = 'permit.approved';
    notifType = 'ptw.approved';
  }

  const batch = writeBatch(db);
  const stepUpdate: Record<string, unknown> = {
    status: params.decision,
    decidedByUid: params.actor.uid,
    decidedByName: clampString(params.actor.displayName || 'User', 100),
    comment: clampString(params.comment, 600),
    rejectionReason: clampString(params.reason, 600),
    decidedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (signatureAttachmentId) stepUpdate.signatureAttachmentId = signatureAttachmentId;

  batch.update(doc(permitRef, 'approvals', params.step.id), stepUpdate);
  batch.update(permitRef, {
    status: nextPermitStatus,
    statusReason: params.decision === 'approved' ? '' : clampString(params.reason, 600),
    approvalSteps: nextSteps,
    approvedStepsCount: approvedCount,
    allApprovalsCompleted: allApproved,
    attachmentCount: params.permit.attachmentCount + attachmentIncrement,
    updatedAt: serverTimestamp(),
  });

  const audit = makePermitAuditPayload({
    orgId: params.orgId,
    permitId: params.permit.id,
    permitNumber: params.permit.permitNumber,
    action: auditAction,
    actor: params.actor,
    previousValue: 'under_review',
    newValue: nextPermitStatus,
    notes: params.reason || params.comment || params.step.role,
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `organizations/${params.orgId}/permits/${params.permit.id}/approvals/${params.step.id}`);
  }

  if (notifType) {
    await emitPtwNotification({
      orgId: params.orgId,
      actor: params.actor,
      permit: params.permit,
      type: notifType,
      priority: notifPriority,
      title: params.permit.permitNumber,
      message: params.reason || params.comment || params.permit.exactLocation,
    });
  }
}

export async function activatePermit(params: {
  orgId: string;
  actor: Member;
  permit: Permit;
}): Promise<void> {
  const permitRef = doc(db, 'organizations', params.orgId, 'permits', params.permit.id);
  const batch = writeBatch(db);
  batch.update(permitRef, {
    status: 'active',
    actualStartAt: serverTimestamp(),
    statusReason: '',
    updatedAt: serverTimestamp(),
  });
  const audit = makePermitAuditPayload({
    orgId: params.orgId,
    permitId: params.permit.id,
    permitNumber: params.permit.permitNumber,
    action: 'permit.activated',
    actor: params.actor,
    previousValue: 'approved',
    newValue: 'active',
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `organizations/${params.orgId}/permits/${params.permit.id}`);
  }

  await emitPtwNotification({
    orgId: params.orgId,
    actor: params.actor,
    permit: params.permit,
    type: 'ptw.activated',
    priority: 'normal',
    title: params.permit.permitNumber,
    message: params.permit.exactLocation,
  });
}

export async function suspendPermit(params: {
  orgId: string;
  actor: Member;
  permit: Permit;
  reason: string;
  conditions: string;
  requiredActionsBeforeResume: string;
}): Promise<void> {
  const permitRef = doc(db, 'organizations', params.orgId, 'permits', params.permit.id);
  const susId = generateDocId('psus');
  const batch = writeBatch(db);
  batch.set(doc(permitRef, 'suspensions', susId), {
    id: susId,
    organizationId: params.orgId,
    permitId: params.permit.id,
    reason: clampString(params.reason, FIELD_LIMITS.ptwReasonMax),
    conditions: clampString(params.conditions, FIELD_LIMITS.ptwReasonMax),
    requiredActionsBeforeResume: clampString(params.requiredActionsBeforeResume, FIELD_LIMITS.ptwReasonMax),
    suspendedByUid: params.actor.uid,
    suspendedByName: clampString(params.actor.displayName || 'User', 100),
    suspendedAt: serverTimestamp(),
    resumed: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(permitRef, {
    status: 'suspended',
    statusReason: clampString(params.reason, FIELD_LIMITS.ptwReasonMax),
    suspensionCount: params.permit.suspensionCount + 1,
    updatedAt: serverTimestamp(),
  });
  const audit = makePermitAuditPayload({
    orgId: params.orgId,
    permitId: params.permit.id,
    permitNumber: params.permit.permitNumber,
    action: 'permit.suspended',
    actor: params.actor,
    previousValue: 'active',
    newValue: 'suspended',
    notes: params.reason,
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `organizations/${params.orgId}/permits/${params.permit.id}`);
  }

  await emitPtwNotification({
    orgId: params.orgId,
    actor: params.actor,
    permit: params.permit,
    type: 'ptw.suspended',
    priority: 'high',
    title: params.permit.permitNumber,
    message: params.reason,
  });
}

export async function resumePermit(params: {
  orgId: string;
  actor: Member;
  permit: Permit;
  activeSuspension: PermitSuspension | null;
  note: string;
}): Promise<void> {
  const permitRef = doc(db, 'organizations', params.orgId, 'permits', params.permit.id);
  const batch = writeBatch(db);
  if (params.activeSuspension) {
    batch.update(doc(permitRef, 'suspensions', params.activeSuspension.id), {
      resumed: true,
      resumeVerificationNote: clampString(params.note, 600),
      resumedByUid: params.actor.uid,
      resumedByName: clampString(params.actor.displayName || 'User', 100),
      resumedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  batch.update(permitRef, {
    status: 'active',
    statusReason: '',
    updatedAt: serverTimestamp(),
  });
  const audit = makePermitAuditPayload({
    orgId: params.orgId,
    permitId: params.permit.id,
    permitNumber: params.permit.permitNumber,
    action: 'permit.resumed',
    actor: params.actor,
    previousValue: 'suspended',
    newValue: 'active',
    notes: params.note,
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `organizations/${params.orgId}/permits/${params.permit.id}`);
  }
}

export async function requestPermitExtension(params: {
  orgId: string;
  actor: Member;
  permit: Permit;
  requestedEndAt: string;
  reason: string;
  conditionsChanged: boolean;
  conditionsNotes: string;
  risksReverified: boolean;
}): Promise<void> {
  const endIso = normalizeDateTimeInput(params.requestedEndAt);
  const reqEndDate = new Date(endIso);
  const prevEndMs = timestampToMillis(params.permit.activeUntil) ?? timestampToMillis(params.permit.plannedEndAt) ?? Date.now();
  const diffHours = Math.max(0.5, Math.round(((reqEndDate.getTime() - prevEndMs) / 3_600_000) * 10) / 10);

  if (Number.isNaN(reqEndDate.getTime()) || reqEndDate.getTime() <= prevEndMs) {
    throw new Error('INVALID_EXTENSION_DATE');
  }

  const permitRef = doc(db, 'organizations', params.orgId, 'permits', params.permit.id);
  const extId = generateDocId('pext');
  const batch = writeBatch(db);
  batch.set(doc(permitRef, 'extensions', extId), {
    id: extId,
    organizationId: params.orgId,
    permitId: params.permit.id,
    previousEndAt: normalizeDateTimeInput(new Date(prevEndMs).toISOString()),
    requestedEndAt: endIso,
    requestedEndTs: Timestamp.fromDate(reqEndDate),
    extensionHours: Math.min(720, diffHours),
    reason: clampString(params.reason, FIELD_LIMITS.ptwReasonMax),
    conditionsChanged: Boolean(params.conditionsChanged),
    conditionsNotes: clampString(params.conditionsNotes, FIELD_LIMITS.ptwReasonMax),
    risksReverified: Boolean(params.risksReverified),
    status: 'pending',
    requestedByUid: params.actor.uid,
    requestedByName: clampString(params.actor.displayName || 'User', 100),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  const audit = makePermitAuditPayload({
    orgId: params.orgId,
    permitId: params.permit.id,
    permitNumber: params.permit.permitNumber,
    action: 'permit.extension_requested',
    actor: params.actor,
    previousValue: params.permit.plannedEndAt,
    newValue: endIso,
    notes: params.reason,
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `organizations/${params.orgId}/permits/${params.permit.id}/extensions/${extId}`);
  }

  await emitPtwNotification({
    orgId: params.orgId,
    actor: params.actor,
    permit: params.permit,
    type: 'ptw.extension_requested',
    priority: 'normal',
    title: params.permit.permitNumber,
    message: `${endIso} · ${params.reason}`,
  });
}

export async function decidePermitExtension(params: {
  orgId: string;
  actor: Member;
  permit: Permit;
  extension: PermitExtension;
  decision: 'approved' | 'rejected';
  decisionNote: string;
}): Promise<void> {
  const permitRef = doc(db, 'organizations', params.orgId, 'permits', params.permit.id);
  const batch = writeBatch(db);
  batch.update(doc(permitRef, 'extensions', params.extension.id), {
    status: params.decision,
    decidedByUid: params.actor.uid,
    decidedByName: clampString(params.actor.displayName || 'User', 100),
    decisionNote: clampString(params.decisionNote, 600),
    decidedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (params.decision === 'approved') {
    const newEnd = new Date(params.extension.requestedEndAt);
    batch.update(permitRef, {
      status: 'active',
      activeUntil: Timestamp.fromDate(newEnd),
      plannedEndAt: params.extension.requestedEndAt,
      plannedEndTs: Timestamp.fromDate(newEnd),
      extensionCount: params.permit.extensionCount + 1,
      updatedAt: serverTimestamp(),
    });
  }

  const audit = makePermitAuditPayload({
    orgId: params.orgId,
    permitId: params.permit.id,
    permitNumber: params.permit.permitNumber,
    action: params.decision === 'approved' ? 'permit.extension_approved' : 'permit.extension_rejected',
    actor: params.actor,
    previousValue: params.extension.previousEndAt,
    newValue: params.extension.requestedEndAt,
    notes: params.decisionNote,
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `organizations/${params.orgId}/permits/${params.permit.id}/extensions/${params.extension.id}`);
  }
}

export async function markPermitExpired(params: {
  orgId: string;
  actor: Member;
  permit: Permit;
}): Promise<void> {
  const permitRef = doc(db, 'organizations', params.orgId, 'permits', params.permit.id);
  const batch = writeBatch(db);
  batch.update(permitRef, {
    status: 'expired',
    updatedAt: serverTimestamp(),
  });
  const audit = makePermitAuditPayload({
    orgId: params.orgId,
    permitId: params.permit.id,
    permitNumber: params.permit.permitNumber,
    action: 'permit.expired',
    actor: params.actor,
    previousValue: params.permit.status,
    newValue: 'expired',
  });
  batch.set(audit.ref, audit.data);
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `organizations/${params.orgId}/permits/${params.permit.id}`);
  }
}

export async function closePermit(params: {
  orgId: string;
  actor: Member;
  permit: Permit;
  workCompleted: boolean;
  areaCleared: boolean;
  toolsRemoved: boolean;
  areaSafe: boolean;
  isolationDeisolatedVerified: boolean;
  authorityNotified: boolean;
  notes: string;
  signatureDataUrl?: string | null;
}): Promise<void> {
  const permitRef = doc(db, 'organizations', params.orgId, 'permits', params.permit.id);
  let sigId: string | undefined;
  let attInc = 0;
  if (params.signatureDataUrl && params.signatureDataUrl.startsWith('data:image/')) {
    sigId = await addPermitAttachment({
      orgId: params.orgId,
      actor: params.actor,
      permit: params.permit,
      category: 'closure',
      fileName: 'closure_signature.jpg',
      mimeType: 'image/jpeg',
      dataUrl: params.signatureDataUrl,
      note: 'closure',
      skipCounterUpdate: true,
    });
    attInc = 1;
  }

  const batch = writeBatch(db);
  const closureDoc: Record<string, unknown> = {
    id: 'final',
    organizationId: params.orgId,
    permitId: params.permit.id,
    workCompleted: Boolean(params.workCompleted),
    areaCleared: Boolean(params.areaCleared),
    toolsRemoved: Boolean(params.toolsRemoved),
    areaSafe: Boolean(params.areaSafe),
    isolationDeisolatedVerified: Boolean(params.isolationDeisolatedVerified),
    authorityNotified: Boolean(params.authorityNotified),
    notes: clampString(params.notes, FIELD_LIMITS.ptwNoteMax),
    verifiedByUid: params.actor.uid,
    verifiedByName: clampString(params.actor.displayName || 'User', 100),
    closedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (sigId) closureDoc.signatureAttachmentId = sigId;

  batch.set(doc(permitRef, 'closure', 'final'), closureDoc);
  batch.update(permitRef, {
    status: 'closed',
    closureCompleted: true,
    actualEndAt: serverTimestamp(),
    attachmentCount: params.permit.attachmentCount + attInc,
    updatedAt: serverTimestamp(),
  });
  const audit = makePermitAuditPayload({
    orgId: params.orgId,
    permitId: params.permit.id,
    permitNumber: params.permit.permitNumber,
    action: 'permit.closed',
    actor: params.actor,
    previousValue: params.permit.status,
    newValue: 'closed',
    notes: params.notes,
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `organizations/${params.orgId}/permits/${params.permit.id}`);
  }

  await emitPtwNotification({
    orgId: params.orgId,
    actor: params.actor,
    permit: params.permit,
    type: 'ptw.closed',
    priority: 'normal',
    title: params.permit.permitNumber,
    message: params.permit.exactLocation,
  });
}

export async function cancelPermit(params: {
  orgId: string;
  actor: Member;
  permit: Permit;
  reason: string;
}): Promise<void> {
  const permitRef = doc(db, 'organizations', params.orgId, 'permits', params.permit.id);
  const batch = writeBatch(db);
  batch.update(permitRef, {
    status: 'cancelled',
    statusReason: clampString(params.reason, FIELD_LIMITS.ptwReasonMax),
    updatedAt: serverTimestamp(),
  });
  const audit = makePermitAuditPayload({
    orgId: params.orgId,
    permitId: params.permit.id,
    permitNumber: params.permit.permitNumber,
    action: 'permit.cancelled',
    actor: params.actor,
    previousValue: params.permit.status,
    newValue: 'cancelled',
    notes: params.reason,
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `organizations/${params.orgId}/permits/${params.permit.id}`);
  }
}

export async function addPermitAttachment(params: {
  orgId: string;
  actor: Member;
  permit: Permit;
  category: PtwAttachmentCategory;
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  dataUrl: string;
  note: string;
  skipCounterUpdate?: boolean;
}): Promise<string> {
  const id = generateDocId('patt');
  const permitRef = doc(db, 'organizations', params.orgId, 'permits', params.permit.id);
  const batch = writeBatch(db);
  batch.set(doc(permitRef, 'attachments', id), {
    id,
    organizationId: params.orgId,
    permitId: params.permit.id,
    category: params.category,
    fileName: clampString(params.fileName || 'photo.jpg', FIELD_LIMITS.ptwFileNameMax),
    mimeType: params.mimeType,
    dataUrl: params.dataUrl,
    sizeBytes: params.dataUrl.length,
    note: clampString(params.note, FIELD_LIMITS.ptwNoteMax),
    createdBy: params.actor.uid,
    createdByName: clampString(params.actor.displayName || 'User', 100),
    createdAt: serverTimestamp(),
  });
  if (!params.skipCounterUpdate) {
    batch.update(permitRef, {
      attachmentCount: params.permit.attachmentCount + 1,
      updatedAt: serverTimestamp(),
    });
  }
  const audit = makePermitAuditPayload({
    orgId: params.orgId,
    permitId: params.permit.id,
    permitNumber: params.permit.permitNumber,
    action: 'permit.attachment_added',
    actor: params.actor,
    newValue: params.category,
    notes: params.fileName,
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `organizations/${params.orgId}/permits/${params.permit.id}/attachments/${id}`);
  }
}
