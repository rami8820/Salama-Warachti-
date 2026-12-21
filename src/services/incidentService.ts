import {
  arrayUnion,
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  db,
  extractFirestoreDiagnostics,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { clampString, FIELD_LIMITS, generateDocId, normalizeEmail } from '../lib/validation';
import { makeNotificationPayload } from './notificationService';
import type {
  AccidentCategory,
  AccidentReport,
  AccidentSeverity,
  AuditAction,
  AuditEntityType,
  InspectionShift,
  Member,
  NearMissReport,
  StoredPhoto,
} from '../types';

export interface WriteFailureDetail {
  step: 'accident' | 'photo' | 'auditLog';
  photoIndex?: number;
  accidentId?: string;
  dataUrl?: string;
  existingPhotoId?: string;
  code: string;
  operation: OperationType;
  path: string;
  message: string;
}

export interface SaveAccidentResult {
  accidentId: string;
  savedPhotoIds: string[];
  failures: WriteFailureDetail[];
}

function safeDisplayName(actor: Member): string {
  const base = (actor.displayName || actor.username || '').trim();
  return clampString(base.length >= 2 ? base : 'User', FIELD_LIMITS.displayNameMax);
}

function safeActorEmail(actor: Member): string {
  return normalizeEmail(auth.currentUser?.email || actor.email || '');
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
  const path = `organizations/${params.orgId}/auditLog/${id}`;
  return {
    id,
    path,
    ref: doc(db, 'organizations', params.orgId, 'auditLog', id),
    data: {
      id,
      organizationId: params.orgId,
      actorUid: params.actor.uid,
      actorName: safeDisplayName(params.actor),
      actorEmail: safeActorEmail(params.actor),
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      summary: clampString(params.summary, FIELD_LIMITS.auditSummaryMax),
      createdAt: serverTimestamp(),
    },
  };
}

function chunkIds(ids: string[], size = 30): string[][] {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += size) {
    chunks.push(ids.slice(i, i + size));
  }
  return chunks;
}

function timestampMs(value: unknown): number {
  if (value && typeof value === 'object' && 'toMillis' in value && typeof (value as { toMillis: () => number }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  if (typeof value === 'string') {
    const parsed = new Date(value).getTime();
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}

// ---------- Accidents ----------

export async function uploadSingleAccidentPhoto(params: {
  orgId: string;
  actor: Member;
  accidentId: string;
  dataUrl: string;
  photoIndex: number;
  existingPhotoId?: string;
}): Promise<{ ok: true; photoId: string } | { ok: false; failure: WriteFailureDetail }> {
  const accidentPath = `organizations/${params.orgId}/accidents/${params.accidentId}`;
  const accidentRef = doc(db, 'organizations', params.orgId, 'accidents', params.accidentId);
  const photoId = params.existingPhotoId || generateDocId('ph');
  const photoPath = `organizations/${params.orgId}/accidents/${params.accidentId}/photos/${photoId}`;

  if (!params.existingPhotoId) {
    if (!params.dataUrl || params.dataUrl.length > FIELD_LIMITS.photoDataUrlMax) {
      return {
        ok: false,
        failure: {
          step: 'photo',
          photoIndex: params.photoIndex,
          accidentId: params.accidentId,
          dataUrl: params.dataUrl,
          code: 'invalid-argument',
          operation: OperationType.CREATE,
          path: photoPath,
          message: 'Photo exceeds maximum allowed size (150KB).',
        },
      };
    }

    try {
      await setDoc(doc(db, 'organizations', params.orgId, 'accidents', params.accidentId, 'photos', photoId), {
        id: photoId,
        organizationId: params.orgId,
        parentType: 'accident',
        parentId: params.accidentId,
        kind: 'evidence',
        dataUrl: params.dataUrl,
        sizeBytes: params.dataUrl.length,
        createdBy: params.actor.uid,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      const diag = extractFirestoreDiagnostics(err, OperationType.CREATE, photoPath);
      console.error(`Accident photo #${params.photoIndex} write failed:`, diag);
      return {
        ok: false,
        failure: {
          step: 'photo',
          photoIndex: params.photoIndex,
          accidentId: params.accidentId,
          dataUrl: params.dataUrl,
          ...diag,
        },
      };
    }
  }

  try {
    await updateDoc(accidentRef, {
      photoIds: arrayUnion(photoId),
    });
    return { ok: true, photoId };
  } catch (err) {
    const diag = extractFirestoreDiagnostics(err, OperationType.UPDATE, accidentPath);
    console.error(`Accident photo #${params.photoIndex} link update failed:`, diag);
    return {
      ok: false,
      failure: {
        step: 'photo',
        photoIndex: params.photoIndex,
        accidentId: params.accidentId,
        dataUrl: params.dataUrl,
        existingPhotoId: photoId,
        ...diag,
      },
    };
  }
}

export async function createAccidentReport(params: {
  orgId: string;
  actor: Member;
  siteId: string;
  siteName: string;
  injuredName: string;
  jobTitle: string;
  occurredAt: string;
  severity: AccidentSeverity;
  category: AccidentCategory;
  circumstances: string;
  takenTo: string;
  thirdParty: string;
  employerReservations: string;
  photoDataUrls: string[];
}): Promise<SaveAccidentResult> {
  const accidentId = generateDocId('acc');
  const accidentPath = `organizations/${params.orgId}/accidents/${accidentId}`;
  const accidentRef = doc(db, 'organizations', params.orgId, 'accidents', accidentId);
  const failures: WriteFailureDetail[] = [];
  const savedPhotoIds: string[] = [];

  // 1) Save the accident report (photoIds: []) AND manager notification (for supervisor reports) in the SAME batch, mirroring near-miss creation
  const batch = writeBatch(db);
  batch.set(accidentRef, {
    id: accidentId,
    organizationId: params.orgId,
    siteId: params.siteId,
    siteName: clampString(params.siteName, FIELD_LIMITS.siteNameMax),
    injuredName: clampString(params.injuredName, FIELD_LIMITS.injuredNameMax),
    jobTitle: clampString(params.jobTitle, FIELD_LIMITS.jobTitleMax),
    occurredAt: clampString(params.occurredAt, FIELD_LIMITS.isoDateTimeMax),
    severity: params.severity,
    category: params.category,
    circumstances: clampString(params.circumstances, FIELD_LIMITS.circumstancesMax),
    takenTo: clampString(params.takenTo, FIELD_LIMITS.takenToMax),
    thirdParty: clampString(params.thirdParty, FIELD_LIMITS.thirdPartyMax),
    employerReservations: clampString(params.employerReservations, FIELD_LIMITS.reservationsMax),
    photoIds: [],
    status: 'open',
    createdBy: params.actor.uid,
    createdByName: safeDisplayName(params.actor),
    createdAt: serverTimestamp(),
  });

  let batchDiagPath = accidentPath;
  if (params.actor.role === 'supervisor') {
    const notif = makeNotificationPayload({
      orgId: params.orgId,
      recipientRole: 'manager',
      type: 'accident.created',
      priority: 'high',
      title: params.injuredName,
      message: `${params.siteName} · ${clampString(params.circumstances, 140)}`,
      actor: params.actor,
      siteId: params.siteId,
      siteName: params.siteName,
      entityType: 'accident',
      entityId: accidentId,
    });
    batch.set(notif.ref, notif.data);
    batchDiagPath = `${accidentPath} + notifications/${notif.id}`;
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, batchDiagPath);
  }

  // 2) Audit log entry (separate write, non-blocking: accident is already safely stored)
  const audit = makeAudit({
    orgId: params.orgId,
    actor: params.actor,
    action: 'accident.created',
    entityType: 'accident',
    entityId: accidentId,
    summary: `${clampString(params.siteName, 60)} — ${clampString(params.injuredName, 80)}`,
  });
  try {
    await setDoc(audit.ref, audit.data);
  } catch (err) {
    const diag = extractFirestoreDiagnostics(err, OperationType.CREATE, audit.path);
    console.error('Accident auditLog write failed:', diag);
    failures.push({ step: 'auditLog', ...diag });
  }

  // 3) Upload photos one by one so a single photo failure never loses the accident
  const rawPhotos = params.photoDataUrls.slice(0, FIELD_LIMITS.accidentPhotosMax);
  for (let i = 0; i < rawPhotos.length; i++) {
    const res = await uploadSingleAccidentPhoto({
      orgId: params.orgId,
      actor: params.actor,
      accidentId,
      dataUrl: rawPhotos[i],
      photoIndex: i + 1,
    });
    if (res.ok) {
      savedPhotoIds.push(res.photoId);
    } else {
      failures.push(res.failure);
    }
  }

  return {
    accidentId,
    savedPhotoIds,
    failures,
  };
}

export async function loadAccidents(
  orgId: string,
  member: Member,
  maxItems = 50
): Promise<AccidentReport[]> {
  const path = `organizations/${orgId}/accidents`;
  const colRef = collection(db, 'organizations', orgId, 'accidents');

  try {
    if (member.role === 'supervisor') {
      if (member.siteIds.length === 0) return [];
      const results: AccidentReport[] = [];
      for (const chunk of chunkIds(member.siteIds, 30)) {
        const snap = await getDocs(
          query(
            colRef,
            where('siteId', 'in', chunk),
            where('createdBy', '==', member.uid),
            limit(maxItems)
          )
        );
        for (const d of snap.docs) results.push(d.data() as AccidentReport);
      }
      return results
        .sort((a, b) => timestampMs(b.occurredAt) - timestampMs(a.occurredAt))
        .slice(0, maxItems);
    }

    const snap = await getDocs(query(colRef, orderBy('createdAt', 'desc'), limit(maxItems)));
    return snap.docs.map((d) => d.data() as AccidentReport);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function subscribeAccidents(
  orgId: string,
  member: Member,
  maxItems = 80,
  onData: (items: AccidentReport[], meta: { isInitial: boolean; newAccidents: AccidentReport[] }) => void,
  onError: (error: unknown) => void
): Unsubscribe {
  const colRef = collection(db, 'organizations', orgId, 'accidents');
  if (member.role === 'supervisor') {
    if (member.siteIds.length === 0) {
      onData([], { isInitial: true, newAccidents: [] });
      return () => undefined;
    }
    const chunkMaps = new Map<number, AccidentReport[]>();
    const unsubs: Unsubscribe[] = [];
    const seenIds = new Set<string>();
    let hasInitial = false;
    const emit = (added: AccidentReport[]) => {
      const merged: AccidentReport[] = [];
      for (const list of chunkMaps.values()) merged.push(...list);
      merged.sort((a, b) => timestampMs(b.occurredAt) - timestampMs(a.occurredAt));
      const isInitial = !hasInitial;
      hasInitial = true;
      onData(merged.slice(0, maxItems), { isInitial, newAccidents: isInitial ? [] : added });
    };
    chunkIds(member.siteIds, 30).forEach((chunk, idx) => {
      const q = query(
        colRef,
        where('siteId', 'in', chunk),
        where('createdBy', '==', member.uid),
        limit(maxItems)
      );
      unsubs.push(
        onSnapshot(
          q,
          (snap) => {
            const added: AccidentReport[] = [];
            const docs = snap.docs.map((d) => {
              const data = d.data() as AccidentReport;
              if (!seenIds.has(data.id)) {
                seenIds.add(data.id);
                if (hasInitial) added.push(data);
              }
              return data;
            });
            chunkMaps.set(idx, docs);
            emit(added);
          },
          (err) => onError(err)
        )
      );
    });
    return () => {
      for (const u of unsubs) u();
    };
  }

  let isInitial = true;
  const seenIds = new Set<string>();
  return onSnapshot(
    query(colRef, orderBy('createdAt', 'desc'), limit(maxItems)),
    (snap) => {
      const items = snap.docs.map((d) => d.data() as AccidentReport);
      const newAccidents: AccidentReport[] = [];
      for (const item of items) {
        if (!seenIds.has(item.id)) {
          seenIds.add(item.id);
          if (!isInitial) newAccidents.push(item);
        }
      }
      const meta = { isInitial, newAccidents };
      isInitial = false;
      onData(items, meta);
    },
    (err) => onError(err)
  );
}

export async function loadAccidentPhotos(
  orgId: string,
  accidentId: string
): Promise<StoredPhoto[]> {
  const path = `organizations/${orgId}/accidents/${accidentId}/photos`;
  try {
    const snap = await getDocs(query(collection(db, path), limit(FIELD_LIMITS.accidentPhotosMax)));
    return snap.docs.map((d) => d.data() as StoredPhoto);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function markAccidentDeclared(params: {
  orgId: string;
  actor: Member;
  accident: AccidentReport;
}): Promise<void> {
  const ref = doc(db, 'organizations', params.orgId, 'accidents', params.accident.id);
  const batch = writeBatch(db);

  batch.update(ref, {
    status: 'declared',
    declaredAt: serverTimestamp(),
    declaredByUid: params.actor.uid,
    declaredByName: clampString(params.actor.displayName, FIELD_LIMITS.displayNameMax),
    updatedAt: serverTimestamp(),
  });

  const audit = makeAudit({
    orgId: params.orgId,
    actor: params.actor,
    action: 'accident.declared',
    entityType: 'accident',
    entityId: params.accident.id,
    summary: `${clampString(params.accident.siteName, 60)} — ${clampString(params.accident.injuredName, 80)}`,
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `organizations/${params.orgId}/accidents/${params.accident.id}`);
  }
}

// ---------- Near Misses ----------

export async function createNearMissReport(params: {
  orgId: string;
  actor: Member;
  siteId: string;
  siteName: string;
  shift: InspectionShift;
  description: string;
  occurredAt: string;
  photoDataUrl: string | null;
}): Promise<string> {
  const nearMissId = generateDocId('nm');
  const batch = writeBatch(db);

  let photoId: string | undefined;
  if (params.photoDataUrl && params.photoDataUrl.length <= FIELD_LIMITS.photoDataUrlMax) {
    photoId = generateDocId('ph');
    batch.set(
      doc(db, 'organizations', params.orgId, 'nearMisses', nearMissId, 'photos', photoId),
      {
        id: photoId,
        organizationId: params.orgId,
        parentType: 'nearMiss',
        parentId: nearMissId,
        kind: 'evidence',
        dataUrl: params.photoDataUrl,
        sizeBytes: params.photoDataUrl.length,
        createdBy: params.actor.uid,
        createdAt: serverTimestamp(),
      }
    );
  }

  const nmData: Record<string, unknown> = {
    id: nearMissId,
    organizationId: params.orgId,
    siteId: params.siteId,
    siteName: clampString(params.siteName, FIELD_LIMITS.siteNameMax),
    shift: params.shift,
    description: clampString(params.description, FIELD_LIMITS.nearMissDescMax),
    occurredAt: clampString(params.occurredAt, FIELD_LIMITS.isoDateTimeMax),
    createdBy: params.actor.uid,
    createdByName: clampString(params.actor.displayName, FIELD_LIMITS.displayNameMax),
    createdAt: serverTimestamp(),
  };
  if (photoId) nmData.photoId = photoId;

  batch.set(doc(db, 'organizations', params.orgId, 'nearMisses', nearMissId), nmData);

  const audit = makeAudit({
    orgId: params.orgId,
    actor: params.actor,
    action: 'near_miss.created',
    entityType: 'nearMiss',
    entityId: nearMissId,
    summary: `${clampString(params.siteName, 60)} — ${clampString(params.description, 80)}`,
  });
  batch.set(audit.ref, audit.data);

  if (params.actor.role === 'supervisor') {
    const notif = makeNotificationPayload({
      orgId: params.orgId,
      recipientRole: 'manager',
      type: 'near_miss.created',
      priority: 'normal',
      title: params.siteName,
      message: clampString(params.description, 180),
      actor: params.actor,
      siteId: params.siteId,
      siteName: params.siteName,
      entityType: 'nearMiss',
      entityId: nearMissId,
    });
    batch.set(notif.ref, notif.data);
  }

  try {
    await batch.commit();
    return nearMissId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `organizations/${params.orgId}/nearMisses/${nearMissId}`);
  }
}

export async function loadNearMisses(
  orgId: string,
  member: Member,
  maxItems = 50
): Promise<NearMissReport[]> {
  const path = `organizations/${orgId}/nearMisses`;
  const colRef = collection(db, 'organizations', orgId, 'nearMisses');

  try {
    if (member.role === 'supervisor') {
      if (member.siteIds.length === 0) return [];
      const results: NearMissReport[] = [];
      for (const chunk of chunkIds(member.siteIds, 30)) {
        const snap = await getDocs(
          query(
            colRef,
            where('siteId', 'in', chunk),
            where('createdBy', '==', member.uid),
            limit(maxItems)
          )
        );
        for (const d of snap.docs) results.push(d.data() as NearMissReport);
      }
      return results
        .sort((a, b) => timestampMs(b.occurredAt) - timestampMs(a.occurredAt))
        .slice(0, maxItems);
    }

    const snap = await getDocs(query(colRef, orderBy('createdAt', 'desc'), limit(maxItems)));
    return snap.docs.map((d) => d.data() as NearMissReport);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function subscribeNearMisses(
  orgId: string,
  member: Member,
  maxItems = 80,
  onData: (items: NearMissReport[]) => void,
  onError: (error: unknown) => void
): Unsubscribe {
  const colRef = collection(db, 'organizations', orgId, 'nearMisses');
  if (member.role === 'supervisor') {
    if (member.siteIds.length === 0) {
      onData([]);
      return () => undefined;
    }
    const chunkMaps = new Map<number, NearMissReport[]>();
    const unsubs: Unsubscribe[] = [];
    const emit = () => {
      const merged: NearMissReport[] = [];
      for (const list of chunkMaps.values()) merged.push(...list);
      merged.sort((a, b) => timestampMs(b.occurredAt) - timestampMs(a.occurredAt));
      onData(merged.slice(0, maxItems));
    };
    chunkIds(member.siteIds, 30).forEach((chunk, idx) => {
      const q = query(
        colRef,
        where('siteId', 'in', chunk),
        where('createdBy', '==', member.uid),
        limit(maxItems)
      );
      unsubs.push(
        onSnapshot(
          q,
          (snap) => {
            chunkMaps.set(
              idx,
              snap.docs.map((d) => d.data() as NearMissReport)
            );
            emit();
          },
          (err) => onError(err)
        )
      );
    });
    return () => {
      for (const u of unsubs) u();
    };
  }

  return onSnapshot(
    query(colRef, orderBy('createdAt', 'desc'), limit(maxItems)),
    (snap) => onData(snap.docs.map((d) => d.data() as NearMissReport)),
    (err) => onError(err)
  );
}

export async function loadNearMissPhoto(
  orgId: string,
  nearMissId: string,
  photoId: string
): Promise<StoredPhoto | null> {
  const path = `organizations/${orgId}/nearMisses/${nearMissId}/photos`;
  try {
    const snap = await getDocs(query(collection(db, path), where('id', '==', photoId), limit(1)));
    return snap.empty ? null : (snap.docs[0].data() as StoredPhoto);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}
