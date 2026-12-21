import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { clampString, FIELD_LIMITS, generateDocId, normalizeEmail, toLocalDateISO } from '../lib/validation';
import type {
  AuditAction,
  Inspection,
  InspectionSchedule,
  InspectionShift,
  Member,
  ScheduleFrequency,
  ScheduleStatus,
} from '../types';

function makeAudit(params: {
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
      entityType: 'schedule',
      entityId: params.entityId,
      summary: clampString(params.summary, FIELD_LIMITS.auditSummaryMax),
      createdAt: serverTimestamp(),
    },
  };
}

function getDateFromUnknown(val: unknown): Date | null {
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate();
  }
  if (val instanceof Date) return val;
  if (typeof val === 'string' || typeof val === 'number') {
    const parsed = new Date(val);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return null;
}

export async function loadSchedules(
  orgId: string,
  member: Member,
  maxItems = 80
): Promise<InspectionSchedule[]> {
  const path = `organizations/${orgId}/schedules`;
  const colRef = collection(db, 'organizations', orgId, 'schedules');
  try {
    if (member.role === 'supervisor') {
      const ids = member.siteIds.slice(0, FIELD_LIMITS.siteIdsMax);
      if (ids.length === 0) return [];
      const results: InspectionSchedule[] = [];
      for (let i = 0; i < ids.length; i += 30) {
        const chunk = ids.slice(i, i + 30);
        const snap = await getDocs(query(colRef, where('siteId', 'in', chunk), limit(maxItems)));
        results.push(...snap.docs.map((d) => d.data() as InspectionSchedule));
      }
      return results.slice(0, maxItems);
    }

    const snap = await getDocs(query(colRef, orderBy('createdAt', 'desc'), limit(maxItems)));
    return snap.docs.map((d) => d.data() as InspectionSchedule);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createSchedule(params: {
  orgId: string;
  actor: Member;
  siteId: string;
  siteName: string;
  templateId: string;
  templateTitle: string;
  frequency: ScheduleFrequency;
  dayOfWeek: number;
  shift: InspectionShift;
}): Promise<string> {
  const id = generateDocId('sch');
  const batch = writeBatch(db);

  batch.set(doc(db, 'organizations', params.orgId, 'schedules', id), {
    id,
    organizationId: params.orgId,
    siteId: params.siteId,
    siteName: clampString(params.siteName, FIELD_LIMITS.siteNameMax),
    templateId: params.templateId,
    templateTitle: clampString(params.templateTitle, FIELD_LIMITS.templateTitleMax),
    frequency: params.frequency,
    dayOfWeek: Math.max(0, Math.min(6, Math.floor(params.dayOfWeek))),
    shift: params.shift,
    status: 'active',
    createdBy: params.actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const audit = makeAudit({
    orgId: params.orgId,
    actor: params.actor,
    action: 'schedule.created',
    entityId: id,
    summary: `${params.siteName} · ${params.templateTitle}`,
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `organizations/${params.orgId}/schedules/${id}`);
  }
}

export async function updateSchedule(params: {
  orgId: string;
  actor: Member;
  schedule: InspectionSchedule;
  siteId: string;
  siteName: string;
  templateId: string;
  templateTitle: string;
  frequency: ScheduleFrequency;
  dayOfWeek: number;
  shift: InspectionShift;
}): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'organizations', params.orgId, 'schedules', params.schedule.id), {
    siteId: params.siteId,
    siteName: clampString(params.siteName, FIELD_LIMITS.siteNameMax),
    templateId: params.templateId,
    templateTitle: clampString(params.templateTitle, FIELD_LIMITS.templateTitleMax),
    frequency: params.frequency,
    dayOfWeek: Math.max(0, Math.min(6, Math.floor(params.dayOfWeek))),
    shift: params.shift,
    updatedAt: serverTimestamp(),
  });
  const audit = makeAudit({
    orgId: params.orgId,
    actor: params.actor,
    action: 'schedule.updated',
    entityId: params.schedule.id,
    summary: `${params.siteName} · ${params.templateTitle}`,
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `organizations/${params.orgId}/schedules/${params.schedule.id}`);
  }
}

export async function setScheduleStatus(params: {
  orgId: string;
  actor: Member;
  schedule: InspectionSchedule;
  nextStatus: ScheduleStatus;
}): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'organizations', params.orgId, 'schedules', params.schedule.id), {
    status: params.nextStatus,
    updatedAt: serverTimestamp(),
  });
  const audit = makeAudit({
    orgId: params.orgId,
    actor: params.actor,
    action: params.nextStatus === 'paused' ? 'schedule.paused' : 'schedule.restored',
    entityId: params.schedule.id,
    summary: `${params.schedule.siteName} · ${params.schedule.templateTitle}`,
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `organizations/${params.orgId}/schedules/${params.schedule.id}`);
  }
}

export async function deleteSchedule(orgId: string, scheduleId: string): Promise<void> {
  const path = `organizations/${orgId}/schedules/${scheduleId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export type ScheduleComplianceState = 'due' | 'missed' | 'completed';

export interface EvaluatedSchedule {
  schedule: InspectionSchedule;
  state: ScheduleComplianceState;
  lastCompletedAt: Date | null;
}

/**
 * Evaluates active schedules against completed inspections.
 * - Daily: completed if done today; missed if not done yesterday (and schedule existed before today); otherwise due.
 * - Weekly (Sun-Sat week): completed if done on/after this week's Sunday; missed if scheduled day passed this week without completion; due if today is scheduled day.
 */
export function evaluateSchedules(
  schedules: InspectionSchedule[],
  inspections: Inspection[],
  now: Date = new Date()
): EvaluatedSchedule[] {
  const todayISO = toLocalDateISO(now);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayISO = toLocalDateISO(yesterday);

  // Start of current Sunday-based week (Algeria work week)
  const weekStart = new Date(now);
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(weekStart.getDate() - weekStart.getDay());
  const todayDow = now.getDay();

  return schedules
    .filter((s) => s.status === 'active')
    .map((schedule) => {
      const matchingDates = inspections
        .filter((insp) => insp.siteId === schedule.siteId && insp.templateId === schedule.templateId)
        .map((insp) => getDateFromUnknown(insp.completedAt ?? insp.createdAt))
        .filter((d): d is Date => d !== null)
        .sort((a, b) => b.getTime() - a.getTime());

      const lastCompletedAt = matchingDates[0] ?? null;
      const createdDate = getDateFromUnknown(schedule.createdAt);

      if (schedule.frequency === 'daily') {
        const doneToday = matchingDates.some((d) => toLocalDateISO(d) === todayISO);
        if (doneToday) return { schedule, state: 'completed' as const, lastCompletedAt };

        const existedYesterday = !createdDate || toLocalDateISO(createdDate) <= yesterdayISO;
        const doneYesterday = matchingDates.some((d) => toLocalDateISO(d) === yesterdayISO);
        if (existedYesterday && !doneYesterday) {
          return { schedule, state: 'missed' as const, lastCompletedAt };
        }
        return { schedule, state: 'due' as const, lastCompletedAt };
      }

      // Weekly schedule
      const doneThisWeek = matchingDates.some((d) => d.getTime() >= weekStart.getTime());
      if (doneThisWeek) return { schedule, state: 'completed' as const, lastCompletedAt };

      if (todayDow > schedule.dayOfWeek) {
        const scheduledDateThisWeek = new Date(weekStart);
        scheduledDateThisWeek.setDate(weekStart.getDate() + schedule.dayOfWeek);
        const existedThen = !createdDate || createdDate.getTime() <= scheduledDateThisWeek.getTime() + 86_400_000;
        if (existedThen) {
          return { schedule, state: 'missed' as const, lastCompletedAt };
        }
      }
      return { schedule, state: 'due' as const, lastCompletedAt };
    });
}
