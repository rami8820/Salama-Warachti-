import { deleteApp, initializeApp } from 'firebase/app';
import { createUserWithEmailAndPassword, deleteUser, getAuth, signOut, updatePassword } from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  buildBaseUsername,
  buildSupervisorAuthEmail,
  clampString,
  FIELD_LIMITS,
  generateDocId,
  generateJoinCode,
  normalizeEmail,
  normalizeUsername,
} from '../lib/validation';
import { makeNotificationPayload } from './notificationService';
import type {
  AuditAction,
  Member,
  Organization,
  SupervisorDirectoryEntry,
} from '../types';

export const SUPERVISOR_CODE_EXPIRY_DAYS = 7;
export const SUPERVISOR_CODE_EXPIRY_MS = SUPERVISOR_CODE_EXPIRY_DAYS * 24 * 60 * 60 * 1000;
export const SUPERVISOR_MAX_FAILED_ATTEMPTS = 5;
export const SUPERVISOR_LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes
export const SUPERVISOR_INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes

const LOCK_STORAGE_PREFIX = 'sw_sup_lock_';

export interface SupervisorLockState {
  failedAttempts: number;
  lockedUntilMs: number | null;
}

export function getSupervisorLockState(username: string, nowMs = Date.now()): SupervisorLockState {
  const key = LOCK_STORAGE_PREFIX + normalizeUsername(username);
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return { failedAttempts: 0, lockedUntilMs: null };
    const parsed = JSON.parse(raw) as Partial<SupervisorLockState>;
    const lockedUntilMs = typeof parsed.lockedUntilMs === 'number' ? parsed.lockedUntilMs : null;
    if (lockedUntilMs && lockedUntilMs <= nowMs) {
      window.localStorage.removeItem(key);
      return { failedAttempts: 0, lockedUntilMs: null };
    }
    return {
      failedAttempts: typeof parsed.failedAttempts === 'number' ? parsed.failedAttempts : 0,
      lockedUntilMs,
    };
  } catch {
    return { failedAttempts: 0, lockedUntilMs: null };
  }
}

export function recordSupervisorFailure(username: string, nowMs = Date.now()): SupervisorLockState {
  const current = getSupervisorLockState(username, nowMs);
  const failedAttempts = current.failedAttempts + 1;
  const lockedUntilMs =
    failedAttempts >= SUPERVISOR_MAX_FAILED_ATTEMPTS ? nowMs + SUPERVISOR_LOCKOUT_MS : null;
  const next: SupervisorLockState = { failedAttempts, lockedUntilMs };
  try {
    window.localStorage.setItem(LOCK_STORAGE_PREFIX + normalizeUsername(username), JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function clearSupervisorFailures(username: string): void {
  try {
    window.localStorage.removeItem(LOCK_STORAGE_PREFIX + normalizeUsername(username));
  } catch {
    // Ignore storage quota errors
  }
}

export function getRemainingLockMinutes(lockedUntilMs: number | null, nowMs = Date.now()): number {
  if (!lockedUntilMs || lockedUntilMs <= nowMs) return 0;
  return Math.max(1, Math.ceil((lockedUntilMs - nowMs) / 60000));
}

function toMs(val: unknown): number | null {
  if (!val) return null;
  if (typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().getTime();
  }
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    const p = Date.parse(val);
    return Number.isNaN(p) ? null : p;
  }
  return null;
}

export function isSupervisorCodeExpired(entry: Pick<SupervisorDirectoryEntry, 'requiresPasswordChange' | 'codeExpiresAt'>, nowMs = Date.now()): boolean {
  if (!entry.requiresPasswordChange) return false;
  const expMs = toMs(entry.codeExpiresAt);
  if (expMs === null) return false;
  return nowMs >= expMs;
}

function makeSupervisorAudit(params: {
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
      entityType: 'member' as const,
      entityId: params.entityId,
      summary: clampString(params.summary, FIELD_LIMITS.auditSummaryMax),
      createdAt: serverTimestamp(),
    },
  };
}

export async function lookupSupervisorDirectory(username: string): Promise<SupervisorDirectoryEntry | null> {
  const clean = normalizeUsername(username);
  if (!clean) return null;
  const path = `supervisorDirectory/${clean}`;
  try {
    const snap = await getDoc(doc(db, 'supervisorDirectory', clean));
    return snap.exists() ? (snap.data() as SupervisorDirectoryEntry) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export type EmailPasswordProviderStatus = 'enabled' | 'disabled' | 'unknown';

export async function checkEmailPasswordProviderEnabled(): Promise<EmailPasswordProviderStatus> {
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: '__salama_provider_check__@check.invalid',
          password: 'ProbePassword99!',
          returnSecureToken: true,
        }),
      }
    );
    const data = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    const msg = String(data?.error?.message ?? '').toUpperCase();
    if (msg.includes('PASSWORD_LOGIN_DISABLED') || msg.includes('OPERATION_NOT_ALLOWED')) {
      return 'disabled';
    }
    if (
      msg.includes('INVALID_LOGIN_CREDENTIALS') ||
      msg.includes('EMAIL_NOT_FOUND') ||
      msg.includes('INVALID_PASSWORD') ||
      msg.includes('USER_DISABLED') ||
      msg.includes('TOO_MANY_ATTEMPTS_TRY_LATER')
    ) {
      return 'enabled';
    }
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

export async function findUniqueUsername(firstName: string, lastName: string): Promise<string> {
  const base = buildBaseUsername(firstName, lastName);
  for (let i = 0; i < 40; i++) {
    const suffix = i === 0 ? '' : String(i + 1);
    const candidate = `${base.slice(0, FIELD_LIMITS.usernameMax - suffix.length)}${suffix}`;
    const path = `supervisorDirectory/${candidate}`;
    try {
      const snap = await getDoc(doc(db, 'supervisorDirectory', candidate));
      if (!snap.exists()) {
        return candidate;
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  }
  const fallbackSuffix = String(Math.floor(1000 + Math.random() * 8999));
  return `${base.slice(0, FIELD_LIMITS.usernameMax - 4)}${fallbackSuffix}`;
}

async function withSecondaryAuthAccount<T>(
  authEmail: string,
  password: string,
  runWithUid: (uid: string) => Promise<T>
): Promise<T> {
  const secondaryApp = initializeApp(
    firebaseConfig,
    `sup_prov_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  );
  const secondaryAuth = getAuth(secondaryApp);
  let createdUser: import('firebase/auth').User | null = null;
  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, authEmail, password);
    createdUser = cred.user;
    return await runWithUid(createdUser.uid);
  } catch (err) {
    if (createdUser) {
      await deleteUser(createdUser).catch(() => undefined);
    }
    throw err;
  } finally {
    await signOut(secondaryAuth).catch(() => undefined);
    await deleteApp(secondaryApp).catch(() => undefined);
  }
}

export async function createManagedSupervisor(params: {
  org: Organization;
  actor: Member;
  firstName: string;
  lastName: string;
  phone: string;
  siteIds: string[];
}): Promise<{ member: Member; username: string; joinCode: string }> {
  const cleanFirst = clampString(params.firstName, 50);
  const cleanLast = clampString(params.lastName, 50);
  const cleanPhone = clampString(params.phone, FIELD_LIMITS.phoneMax);
  const displayName = clampString(`${cleanFirst} ${cleanLast}`.trim(), FIELD_LIMITS.displayNameMax);
  const cleanSiteIds = params.siteIds.slice(0, FIELD_LIMITS.siteIdsMax);
  const username = await findUniqueUsername(cleanFirst, cleanLast);
  const authEmail = buildSupervisorAuthEmail(username, params.org.id, 1);
  const joinCode = generateJoinCode(8);
  const codeExpiresAt = Timestamp.fromDate(new Date(Date.now() + SUPERVISOR_CODE_EXPIRY_MS));

  const newUid = await withSecondaryAuthAccount(authEmail, joinCode, async (uid) => {
    const memberData: Record<string, unknown> = {
      uid,
      organizationId: params.org.id,
      organizationName: clampString(params.org.name, FIELD_LIMITS.orgNameMax),
      email: authEmail,
      displayName,
      role: 'supervisor',
      siteIds: cleanSiteIds,
      status: 'active',
      accountType: 'supervisor_managed',
      username,
      firstName: cleanFirst,
      lastName: cleanLast,
      mustChangePassword: true,
      aliasVersion: 1,
      codeExpiresAt,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (cleanPhone) memberData.phone = cleanPhone;

    const userData = {
      uid,
      email: authEmail,
      displayName,
      organizationId: params.org.id,
      role: 'supervisor' as const,
      locale: 'ar' as const,
      theme: 'light' as const,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const dirData = {
      username,
      organizationId: params.org.id,
      authEmail,
      active: true,
      requiresPasswordChange: true,
      codeExpiresAt,
      updatedAt: serverTimestamp(),
    };

    const audit = makeSupervisorAudit({
      orgId: params.org.id,
      actor: params.actor,
      action: 'supervisor.created',
      entityId: uid,
      summary: `${displayName} (@${username})`,
    });

    const batch = writeBatch(db);
    batch.set(doc(db, 'organizations', params.org.id, 'members', uid), memberData);
    batch.set(doc(db, 'users', uid), userData);
    batch.set(doc(db, 'supervisorDirectory', username), dirData);
    batch.set(audit.ref, audit.data);

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `organizations/${params.org.id}/members/${uid}`);
    }
    return uid;
  });

  return {
    member: {
      uid: newUid,
      organizationId: params.org.id,
      organizationName: params.org.name,
      email: authEmail,
      displayName,
      role: 'supervisor',
      siteIds: cleanSiteIds,
      status: 'active',
      accountType: 'supervisor_managed',
      username,
      firstName: cleanFirst,
      lastName: cleanLast,
      phone: cleanPhone || undefined,
      mustChangePassword: true,
      aliasVersion: 1,
      codeExpiresAt,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    username,
    joinCode,
  };
}

export async function rotateSupervisorAliasAndCode(params: {
  org: Organization;
  actor: Member;
  target: Member;
  reason: 'reset' | 'regenerate';
}): Promise<{ member: Member; joinCode: string }> {
  if (!params.target.username) {
    throw new Error('Supervisor account is missing username.');
  }
  const username = normalizeUsername(params.target.username);
  const nextVersion = (params.target.aliasVersion ?? 1) + 1;
  const newAuthEmail = buildSupervisorAuthEmail(username, params.org.id, nextVersion);
  const joinCode = generateJoinCode(8);
  const codeExpiresAt = Timestamp.fromDate(new Date(Date.now() + SUPERVISOR_CODE_EXPIRY_MS));

  const newUid = await withSecondaryAuthAccount(newAuthEmail, joinCode, async (uid) => {
    const memberData: Record<string, unknown> = {
      uid,
      organizationId: params.org.id,
      organizationName: clampString(params.org.name, FIELD_LIMITS.orgNameMax),
      email: newAuthEmail,
      displayName: clampString(params.target.displayName, FIELD_LIMITS.displayNameMax),
      role: 'supervisor',
      siteIds: params.target.siteIds.slice(0, FIELD_LIMITS.siteIdsMax),
      status: 'active',
      accountType: 'supervisor_managed',
      username,
      mustChangePassword: true,
      aliasVersion: nextVersion,
      codeExpiresAt,
      previousMemberUid: params.target.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.target.firstName) memberData.firstName = clampString(params.target.firstName, 50);
    if (params.target.lastName) memberData.lastName = clampString(params.target.lastName, 50);
    if (params.target.phone) memberData.phone = clampString(params.target.phone, FIELD_LIMITS.phoneMax);

    const userData = {
      uid,
      email: newAuthEmail,
      displayName: clampString(params.target.displayName, FIELD_LIMITS.displayNameMax),
      organizationId: params.org.id,
      role: 'supervisor' as const,
      locale: 'ar' as const,
      theme: 'light' as const,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const action: AuditAction =
      params.reason === 'reset' ? 'supervisor.password_reset' : 'supervisor.code_regenerated';

    const audit = makeSupervisorAudit({
      orgId: params.org.id,
      actor: params.actor,
      action,
      entityId: uid,
      summary: `${params.target.displayName} (@${username})`,
    });

    const batch = writeBatch(db);
    batch.update(doc(db, 'organizations', params.org.id, 'members', params.target.uid), {
      status: 'disabled',
      replacedByUid: uid,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'organizations', params.org.id, 'members', uid), memberData);
    batch.set(doc(db, 'users', uid), userData);
    batch.update(doc(db, 'supervisorDirectory', username), {
      authEmail: newAuthEmail,
      active: true,
      requiresPasswordChange: true,
      codeExpiresAt,
      updatedAt: serverTimestamp(),
    });
    batch.set(audit.ref, audit.data);

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `organizations/${params.org.id}/members/${uid}`);
    }
    return uid;
  });

  return {
    member: {
      ...params.target,
      uid: newUid,
      email: newAuthEmail,
      status: 'active',
      mustChangePassword: true,
      aliasVersion: nextVersion,
      codeExpiresAt,
      previousMemberUid: params.target.uid,
      replacedByUid: undefined,
      lastLoginAt: undefined,
      updatedAt: new Date(),
    },
    joinCode,
  };
}

export async function setSupervisorStatus(params: {
  orgId: string;
  actor: Member;
  target: Member;
  status: 'active' | 'disabled';
}): Promise<void> {
  const action: AuditAction = params.status === 'disabled' ? 'supervisor.disabled' : 'supervisor.enabled';
  const audit = makeSupervisorAudit({
    orgId: params.orgId,
    actor: params.actor,
    action,
    entityId: params.target.uid,
    summary: `${params.target.displayName}${params.target.username ? ` (@${params.target.username})` : ''}`,
  });

  const batch = writeBatch(db);
  batch.update(doc(db, 'organizations', params.orgId, 'members', params.target.uid), {
    status: params.status,
    updatedAt: serverTimestamp(),
  });
  if (params.target.username) {
    batch.update(doc(db, 'supervisorDirectory', normalizeUsername(params.target.username)), {
      active: params.status === 'active',
      updatedAt: serverTimestamp(),
    });
  }
  batch.set(audit.ref, audit.data);

  if (params.status === 'disabled') {
    const notif = makeNotificationPayload({
      orgId: params.orgId,
      recipientRole: 'supervisor',
      recipientUid: params.target.uid,
      type: 'supervisor.disabled',
      priority: 'high',
      title: params.target.displayName,
      message: params.target.username ? `@${params.target.username}` : 'Account disabled',
      actor: params.actor,
      entityType: 'member',
      entityId: params.target.uid,
    });
    batch.set(notif.ref, notif.data);
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `organizations/${params.orgId}/members/${params.target.uid}`);
  }
}

export async function updateSupervisorDetails(params: {
  orgId: string;
  actor: Member;
  target: Member;
  firstName: string;
  lastName: string;
  phone: string;
  siteIds: string[];
}): Promise<void> {
  const cleanFirst = clampString(params.firstName, 50);
  const cleanLast = clampString(params.lastName, 50);
  const cleanPhone = clampString(params.phone, FIELD_LIMITS.phoneMax);
  const displayName = clampString(`${cleanFirst} ${cleanLast}`.trim(), FIELD_LIMITS.displayNameMax);
  const cleanSiteIds = params.siteIds.slice(0, FIELD_LIMITS.siteIdsMax);

  const updates: Record<string, unknown> = {
    firstName: cleanFirst,
    lastName: cleanLast,
    displayName,
    phone: cleanPhone,
    siteIds: cleanSiteIds,
    updatedAt: serverTimestamp(),
  };

  const audit = makeSupervisorAudit({
    orgId: params.orgId,
    actor: params.actor,
    action: 'supervisor.updated',
    entityId: params.target.uid,
    summary: `${displayName}${params.target.username ? ` (@${params.target.username})` : ''}`,
  });

  const batch = writeBatch(db);
  batch.update(doc(db, 'organizations', params.orgId, 'members', params.target.uid), updates);
  batch.set(audit.ref, audit.data);

  const prevSites = [...(params.target.siteIds || [])].sort().join(',');
  const nextSites = [...cleanSiteIds].sort().join(',');
  if (prevSites !== nextSites) {
    const notif = makeNotificationPayload({
      orgId: params.orgId,
      recipientRole: 'supervisor',
      recipientUid: params.target.uid,
      type: 'supervisor.sites_updated',
      priority: 'normal',
      title: displayName,
      message: `${cleanSiteIds.length}`,
      actor: params.actor,
      entityType: 'member',
      entityId: params.target.uid,
    });
    batch.set(notif.ref, notif.data);
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `organizations/${params.orgId}/members/${params.target.uid}`);
  }
}

export async function completeSupervisorFirstPasswordChange(params: {
  member: Member;
  newPassword: string;
}): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw Object.assign(new Error('Not authenticated'), { code: 'auth/requires-recent-login' });
  }
  await updatePassword(currentUser, params.newPassword);

  const batch = writeBatch(db);
  batch.update(doc(db, 'organizations', params.member.organizationId, 'members', params.member.uid), {
    mustChangePassword: false,
    lastLoginAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  if (params.member.username) {
    batch.update(doc(db, 'supervisorDirectory', normalizeUsername(params.member.username)), {
      requiresPasswordChange: false,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `organizations/${params.member.organizationId}/members/${params.member.uid}`
    );
  }
}

export async function recordSupervisorLogin(orgId: string, uid: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'organizations', orgId, 'members', uid), {
      lastLoginAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking telemetry timestamp update
  }
}
