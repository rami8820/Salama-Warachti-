import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { SEED_SITES_DATA } from '../i18n/translations';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { clampString, FIELD_LIMITS, generateDocId, normalizeEmail } from '../lib/validation';
import type {
  AuditAction,
  AuditEntityType,
  AuditLogEntry,
  Invite,
  Locale,
  Member,
  MemberRole,
  MemberStatus,
  Organization,
  Site,
  SiteStatus,
  ThemeMode,
  UserProfile,
} from '../types';

export const INVITE_EXPIRY_DAYS = 14;
export const INVITE_EXPIRY_MS = INVITE_EXPIRY_DAYS * 24 * 60 * 60 * 1000;

function toTimestampMs(value: unknown): number | null {
  if (!value) return null;
  if (typeof value === 'object' && 'toMillis' in value && typeof (value as { toMillis: () => number }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  if (typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().getTime();
  }
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
}

export function getInviteExpiryDate(invite: Invite): Date | null {
  const createdMs = toTimestampMs(invite.createdAt);
  if (createdMs === null) return null;
  return new Date(createdMs + INVITE_EXPIRY_MS);
}

export function isInviteExpired(invite: Invite, nowMs = Date.now()): boolean {
  const createdMs = toTimestampMs(invite.createdAt);
  if (createdMs === null) return false;
  return nowMs >= createdMs + INVITE_EXPIRY_MS;
}

export function getInviteDaysRemaining(invite: Invite, nowMs = Date.now()): number | null {
  const createdMs = toTimestampMs(invite.createdAt);
  if (createdMs === null) return null;
  const remainingMs = createdMs + INVITE_EXPIRY_MS - nowMs;
  if (remainingMs <= 0) return 0;
  return Math.ceil(remainingMs / (24 * 60 * 60 * 1000));
}

function makeAuditPayload(params: {
  orgId: string;
  actorUid: string;
  actorName: string;
  actorEmail: string;
  action: AuditAction;
  entityType: AuditEntityType;
  entityId: string;
  summary: string;
}) {
  const id = generateDocId('log');
  return {
    id,
    ref: doc(db, 'organizations', params.orgId, 'auditLog', id),
    data: {
      id,
      organizationId: params.orgId,
      actorUid: params.actorUid,
      actorName: clampString(params.actorName || params.actorEmail.split('@')[0], FIELD_LIMITS.displayNameMax),
      actorEmail: normalizeEmail(params.actorEmail),
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      summary: clampString(params.summary, FIELD_LIMITS.auditSummaryMax),
      createdAt: serverTimestamp(),
    },
  };
}

export async function loadUserSession(uid: string): Promise<{
  profile: UserProfile | null;
  organization: Organization | null;
  member: Member | null;
}> {
  const userPath = `users/${uid}`;
  let profile: UserProfile | null = null;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) {
      profile = snap.data() as UserProfile;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (!profile?.organizationId) {
    return { profile: null, organization: null, member: null };
  }

  const orgId = profile.organizationId;
  const memberPath = `organizations/${orgId}/members/${uid}`;
  const orgPath = `organizations/${orgId}`;

  let member: Member | null = null;
  try {
    const mSnap = await getDoc(doc(db, 'organizations', orgId, 'members', uid));
    if (mSnap.exists()) {
      member = mSnap.data() as Member;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, memberPath);
  }

  if (!member || member.status !== 'active') {
    return { profile, organization: null, member };
  }

  // Managed supervisors are blocked from reading /organizations/{orgId} settings in firestore.rules
  if (member.accountType === 'supervisor_managed') {
    return {
      profile,
      member,
      organization: {
        id: orgId,
        name: member.organizationName || 'Salama Warshati',
        employerNumber: '',
        wilaya: '',
        ownerUid: '',
        seedSitesLoaded: true,
      },
    };
  }

  let organization: Organization | null = null;
  try {
    const oSnap = await getDoc(doc(db, 'organizations', orgId));
    if (oSnap.exists()) {
      organization = oSnap.data() as Organization;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, orgPath);
  }

  return { profile, organization, member };
}

export async function loadPendingInvitesForEmail(email: string): Promise<Invite[]> {
  const normalized = normalizeEmail(email);
  const path = 'invites';
  try {
    const q = query(
      collection(db, path),
      where('email', '==', normalized),
      where('status', '==', 'pending'),
      limit(5)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Invite);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createOrganizationWithFounder(params: {
  uid: string;
  email: string;
  displayName: string;
  orgName: string;
  employerNumber: string;
  wilaya: string;
  locale: Locale;
  theme: ThemeMode;
}): Promise<{ organization: Organization; member: Member; profile: UserProfile }> {
  const orgId = generateDocId('org');
  const cleanEmail = normalizeEmail(params.email);
  const cleanDisplayName = clampString(
    params.displayName.trim().length >= 2 ? params.displayName : cleanEmail.split('@')[0],
    FIELD_LIMITS.displayNameMax
  );
  const cleanOrgName = clampString(params.orgName, FIELD_LIMITS.orgNameMax);
  const cleanEmployer = clampString(params.employerNumber, FIELD_LIMITS.employerNumberMax);
  const cleanWilaya = clampString(params.wilaya, FIELD_LIMITS.wilayaMax);

  const batch = writeBatch(db);

  const orgData = {
    id: orgId,
    name: cleanOrgName,
    employerNumber: cleanEmployer,
    wilaya: cleanWilaya,
    ownerUid: params.uid,
    seedSitesLoaded: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const memberData = {
    uid: params.uid,
    organizationId: orgId,
    email: cleanEmail,
    displayName: cleanDisplayName,
    role: 'manager' as MemberRole,
    siteIds: [] as string[],
    status: 'active' as MemberStatus,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const profileData = {
    uid: params.uid,
    email: cleanEmail,
    displayName: cleanDisplayName,
    organizationId: orgId,
    role: 'manager' as MemberRole,
    locale: params.locale,
    theme: params.theme,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const audit = makeAuditPayload({
    orgId,
    actorUid: params.uid,
    actorName: cleanDisplayName,
    actorEmail: cleanEmail,
    action: 'org.created',
    entityType: 'organization',
    entityId: orgId,
    summary: cleanOrgName,
  });

  batch.set(doc(db, 'organizations', orgId), orgData);
  batch.set(doc(db, 'organizations', orgId, 'members', params.uid), memberData);
  batch.set(doc(db, 'users', params.uid), profileData);
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `organizations/${orgId}`);
  }

  return {
    organization: { ...orgData, createdAt: new Date(), updatedAt: new Date() },
    member: { ...memberData, createdAt: new Date(), updatedAt: new Date() },
    profile: { ...profileData, createdAt: new Date(), updatedAt: new Date() },
  };
}

export async function acceptInviteAtomically(params: {
  invite: Invite;
  uid: string;
  email: string;
  displayName: string;
  locale: Locale;
  theme: ThemeMode;
}): Promise<{ profile: UserProfile; member: Member }> {
  const cleanEmail = normalizeEmail(params.email);
  const cleanDisplayName = clampString(
    params.displayName.trim().length >= 2 ? params.displayName : cleanEmail.split('@')[0],
    FIELD_LIMITS.displayNameMax
  );
  const { invite } = params;

  const batch = writeBatch(db);

  const memberData = {
    uid: params.uid,
    organizationId: invite.organizationId,
    email: cleanEmail,
    displayName: cleanDisplayName,
    role: invite.role,
    siteIds: invite.siteIds.slice(0, FIELD_LIMITS.siteIdsMax),
    status: 'active' as MemberStatus,
    acceptedInviteId: invite.id,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const profileData = {
    uid: params.uid,
    email: cleanEmail,
    displayName: cleanDisplayName,
    organizationId: invite.organizationId,
    role: invite.role,
    locale: params.locale,
    theme: params.theme,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const audit = makeAuditPayload({
    orgId: invite.organizationId,
    actorUid: params.uid,
    actorName: cleanDisplayName,
    actorEmail: cleanEmail,
    action: 'invite.accepted',
    entityType: 'invite',
    entityId: invite.id,
    summary: `${cleanEmail} (${invite.role})`,
  });

  batch.set(doc(db, 'organizations', invite.organizationId, 'members', params.uid), memberData);
  batch.update(doc(db, 'invites', invite.id), {
    status: 'accepted',
    acceptedByUid: params.uid,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'users', params.uid), profileData);
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `invites/${invite.id}`);
  }

  return {
    profile: { ...profileData, createdAt: new Date(), updatedAt: new Date() },
    member: { ...memberData, createdAt: new Date(), updatedAt: new Date() },
  };
}

export async function updateOrganization(params: {
  orgId: string;
  name: string;
  employerNumber: string;
  wilaya: string;
}): Promise<void> {
  const path = `organizations/${params.orgId}`;
  try {
    await updateDoc(doc(db, 'organizations', params.orgId), {
      name: clampString(params.name, FIELD_LIMITS.orgNameMax),
      employerNumber: clampString(params.employerNumber, FIELD_LIMITS.employerNumberMax),
      wilaya: clampString(params.wilaya, FIELD_LIMITS.wilayaMax),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserPreferences(
  uid: string,
  updates: Partial<{ locale: Locale; theme: ThemeMode; displayName: string }>
): Promise<void> {
  const path = `users/${uid}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.locale) payload.locale = updates.locale;
  if (updates.theme) payload.theme = updates.theme;
  if (updates.displayName) payload.displayName = clampString(updates.displayName, FIELD_LIMITS.displayNameMax);
  try {
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadSites(orgId: string, member: Member): Promise<Site[]> {
  const path = `organizations/${orgId}/sites`;
  try {
    if (member.role === 'supervisor') {
      const ids = member.siteIds.slice(0, FIELD_LIMITS.siteIdsMax);
      if (ids.length === 0) return [];
      const results: Site[] = [];
      for (let i = 0; i < ids.length; i += 30) {
        const chunk = ids.slice(i, i + 30);
        const q = query(collection(db, path), where('id', 'in', chunk), limit(30));
        const snap = await getDocs(q);
        results.push(...snap.docs.map((d) => d.data() as Site));
      }
      return results.sort((a, b) => a.name.localeCompare(b.name));
    }

    const q = query(collection(db, path), orderBy('name', 'asc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Site);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createSite(params: {
  orgId: string;
  actor: Member;
  name: string;
  type: string;
}): Promise<Site> {
  const siteId = generateDocId('site');
  const cleanName = clampString(params.name, FIELD_LIMITS.siteNameMax);
  const cleanType = clampString(params.type, FIELD_LIMITS.siteTypeMax);

  const siteData = {
    id: siteId,
    organizationId: params.orgId,
    name: cleanName,
    type: cleanType,
    status: 'active' as SiteStatus,
    isExample: false,
    createdBy: params.actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const audit = makeAuditPayload({
    orgId: params.orgId,
    actorUid: params.actor.uid,
    actorName: params.actor.displayName,
    actorEmail: params.actor.email,
    action: 'site.created',
    entityType: 'site',
    entityId: siteId,
    summary: `${cleanName} · ${cleanType}`,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, 'organizations', params.orgId, 'sites', siteId), siteData);
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `organizations/${params.orgId}/sites/${siteId}`);
  }

  return { ...siteData, createdAt: new Date(), updatedAt: new Date() };
}

export async function updateSite(params: {
  orgId: string;
  actor: Member;
  siteId: string;
  name: string;
  type: string;
}): Promise<void> {
  const cleanName = clampString(params.name, FIELD_LIMITS.siteNameMax);
  const cleanType = clampString(params.type, FIELD_LIMITS.siteTypeMax);

  const audit = makeAuditPayload({
    orgId: params.orgId,
    actorUid: params.actor.uid,
    actorName: params.actor.displayName,
    actorEmail: params.actor.email,
    action: 'site.updated',
    entityType: 'site',
    entityId: params.siteId,
    summary: `${cleanName} · ${cleanType}`,
  });

  const batch = writeBatch(db);
  batch.update(doc(db, 'organizations', params.orgId, 'sites', params.siteId), {
    name: cleanName,
    type: cleanType,
    isExample: false,
    updatedAt: serverTimestamp(),
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `organizations/${params.orgId}/sites/${params.siteId}`);
  }
}

export async function setSiteStatus(params: {
  orgId: string;
  actor: Member;
  site: Site;
  status: SiteStatus;
}): Promise<void> {
  const action: AuditAction = params.status === 'archived' ? 'site.archived' : 'site.restored';
  const audit = makeAuditPayload({
    orgId: params.orgId,
    actorUid: params.actor.uid,
    actorName: params.actor.displayName,
    actorEmail: params.actor.email,
    action,
    entityType: 'site',
    entityId: params.site.id,
    summary: params.site.name,
  });

  const batch = writeBatch(db);
  batch.update(doc(db, 'organizations', params.orgId, 'sites', params.site.id), {
    status: params.status,
    updatedAt: serverTimestamp(),
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `organizations/${params.orgId}/sites/${params.site.id}`);
  }
}

export async function seedExampleSites(params: {
  orgId: string;
  actor: Member;
  locale: Locale;
}): Promise<Site[]> {
  const seeds = SEED_SITES_DATA[params.locale];
  const batch = writeBatch(db);
  const created: Site[] = [];

  for (const seed of seeds) {
    const siteId = generateDocId('site');
    const siteData = {
      id: siteId,
      organizationId: params.orgId,
      name: clampString(seed.name, FIELD_LIMITS.siteNameMax),
      type: clampString(seed.type, FIELD_LIMITS.siteTypeMax),
      status: 'active' as SiteStatus,
      isExample: true,
      createdBy: params.actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    batch.set(doc(db, 'organizations', params.orgId, 'sites', siteId), siteData);
    created.push({ ...siteData, createdAt: new Date(), updatedAt: new Date() });
  }

  batch.update(doc(db, 'organizations', params.orgId), {
    seedSitesLoaded: true,
    updatedAt: serverTimestamp(),
  });

  const audit = makeAuditPayload({
    orgId: params.orgId,
    actorUid: params.actor.uid,
    actorName: params.actor.displayName,
    actorEmail: params.actor.email,
    action: 'site.seeded',
    entityType: 'site',
    entityId: params.orgId,
    summary: seeds.map((s) => s.name).join(' · '),
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `organizations/${params.orgId}/sites`);
  }

  return created;
}

export async function loadMembers(orgId: string): Promise<Member[]> {
  const path = `organizations/${orgId}/members`;
  try {
    const q = query(collection(db, path), orderBy('displayName', 'asc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Member);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadOrgInvites(orgId: string): Promise<Invite[]> {
  const path = 'invites';
  try {
    const q = query(
      collection(db, path),
      where('organizationId', '==', orgId),
      where('status', '==', 'pending'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Invite);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createInvite(params: {
  org: Organization;
  actor: Member;
  email: string;
  role: MemberRole;
  siteIds: string[];
}): Promise<Invite> {
  const inviteId = generateDocId('inv');
  const cleanEmail = normalizeEmail(params.email);
  const cleanSiteIds = params.role === 'supervisor' ? params.siteIds.slice(0, FIELD_LIMITS.siteIdsMax) : [];

  const inviteData = {
    id: inviteId,
    organizationId: params.org.id,
    organizationName: clampString(params.org.name, FIELD_LIMITS.orgNameMax),
    email: cleanEmail,
    role: params.role,
    siteIds: cleanSiteIds,
    status: 'pending' as const,
    invitedByUid: params.actor.uid,
    invitedByName: clampString(params.actor.displayName, FIELD_LIMITS.displayNameMax),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const audit = makeAuditPayload({
    orgId: params.org.id,
    actorUid: params.actor.uid,
    actorName: params.actor.displayName,
    actorEmail: params.actor.email,
    action: 'member.invited',
    entityType: 'invite',
    entityId: inviteId,
    summary: `${cleanEmail} · ${params.role}`,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, 'invites', inviteId), inviteData);
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `invites/${inviteId}`);
  }

  return { ...inviteData, createdAt: new Date(), updatedAt: new Date() };
}

export async function revokeInvite(params: {
  orgId: string;
  actor: Member;
  invite: Invite;
}): Promise<void> {
  const audit = makeAuditPayload({
    orgId: params.orgId,
    actorUid: params.actor.uid,
    actorName: params.actor.displayName,
    actorEmail: params.actor.email,
    action: 'invite.revoked',
    entityType: 'invite',
    entityId: params.invite.id,
    summary: params.invite.email,
  });

  const batch = writeBatch(db);
  batch.update(doc(db, 'invites', params.invite.id), {
    status: 'revoked',
    updatedAt: serverTimestamp(),
  });
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `invites/${params.invite.id}`);
  }
}

export async function updateMember(params: {
  orgId: string;
  actor: Member;
  target: Member;
  role: MemberRole;
  status: MemberStatus;
  siteIds: string[];
  displayName: string;
}): Promise<void> {
  const isSelf = params.target.uid === params.actor.uid;
  const cleanSiteIds = params.role === 'supervisor' ? params.siteIds.slice(0, FIELD_LIMITS.siteIdsMax) : [];
  const cleanName = clampString(params.displayName, FIELD_LIMITS.displayNameMax);

  const updates = isSelf
    ? {
        displayName: cleanName,
        siteIds: params.target.siteIds,
        updatedAt: serverTimestamp(),
      }
    : {
        displayName: cleanName,
        role: params.role,
        status: params.status,
        siteIds: cleanSiteIds,
        updatedAt: serverTimestamp(),
      };

  const audit = makeAuditPayload({
    orgId: params.orgId,
    actorUid: params.actor.uid,
    actorName: params.actor.displayName,
    actorEmail: params.actor.email,
    action: 'member.updated',
    entityType: 'member',
    entityId: params.target.uid,
    summary: `${params.target.email} · ${params.role} · ${params.status}`,
  });

  const batch = writeBatch(db);
  batch.update(doc(db, 'organizations', params.orgId, 'members', params.target.uid), updates);
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `organizations/${params.orgId}/members/${params.target.uid}`);
  }
}

export async function removeMember(params: {
  orgId: string;
  actor: Member;
  target: Member;
}): Promise<void> {
  const audit = makeAuditPayload({
    orgId: params.orgId,
    actorUid: params.actor.uid,
    actorName: params.actor.displayName,
    actorEmail: params.actor.email,
    action: 'member.removed',
    entityType: 'member',
    entityId: params.target.uid,
    summary: params.target.email,
  });

  const batch = writeBatch(db);
  batch.delete(doc(db, 'organizations', params.orgId, 'members', params.target.uid));
  batch.set(audit.ref, audit.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `organizations/${params.orgId}/members/${params.target.uid}`);
  }
}

export async function loadAuditLog(orgId: string, maxEntries = 40): Promise<AuditLogEntry[]> {
  const path = `organizations/${orgId}/auditLog`;
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(maxEntries));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AuditLogEntry);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
