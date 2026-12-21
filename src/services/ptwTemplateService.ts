import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  buildDefaultPtwSettings,
  buildDefaultPtwTemplates,
  buildDefaultPtwTypeDocs,
} from '../data/seedPtw';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { clampString, FIELD_LIMITS, generateDocId } from '../lib/validation';
import type {
  Member,
  PtwDirectoryEntry,
  PtwPermitType,
  PtwRiskMatrix,
  PtwRole,
  PtwSettings,
  PtwTemplate,
  PtwTemplateField,
  PtwTemplateSection,
} from '../types';

function cleanCode(raw: string, maxLen: number): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, maxLen);
  return cleaned.length >= 2 ? cleaned : 'PTW';
}

function tagStageError(error: unknown, stage: string, op: OperationType, path: string): never {
  try {
    handleFirestoreError(error, op, path);
  } catch (wrapped) {
    if (wrapped && typeof wrapped === 'object') {
      (wrapped as { ptwStage?: string }).ptwStage = stage;
    }
    throw wrapped;
  }
}

function safeDisplayName(raw: string | undefined, fallback: string): string {
  const cleaned = clampString(raw || fallback, FIELD_LIMITS.displayNameMax);
  return cleaned.length >= 2 ? cleaned : fallback;
}

export async function loadPtwSettings(orgId: string): Promise<PtwSettings | null> {
  const path = `organizations/${orgId}/ptwSettings/default`;
  try {
    const snap = await getDoc(doc(db, 'organizations', orgId, 'ptwSettings', 'default'));
    return snap.exists() ? (snap.data() as PtwSettings) : null;
  } catch (error) {
    tagStageError(error, 'ptwSettings', OperationType.GET, path);
  }
}

export async function savePtwSettings(params: {
  orgId: string;
  actor: Member;
  numberPrefix: string;
  includeTypeCode: boolean;
  managerHasAllRoles: boolean;
  requireResumeApproval: boolean;
  requireExtensionReassessment: boolean;
  expiringSoonHours: number;
  orgLogoDataUrl?: string;
  riskMatrix: PtwRiskMatrix;
}): Promise<PtwSettings> {
  const path = `organizations/${params.orgId}/ptwSettings/default`;
  const payload: Record<string, unknown> = {
    id: 'default',
    organizationId: params.orgId,
    numberPrefix: cleanCode(params.numberPrefix, FIELD_LIMITS.ptwPrefixMax),
    includeTypeCode: Boolean(params.includeTypeCode),
    managerHasAllRoles: Boolean(params.managerHasAllRoles),
    requireResumeApproval: Boolean(params.requireResumeApproval),
    requireExtensionReassessment: Boolean(params.requireExtensionReassessment),
    expiringSoonHours: Math.max(1, Math.min(72, Math.round(params.expiringSoonHours || 2))),
    riskMatrix: {
      size: params.riskMatrix.size,
      lowMax: Math.max(1, Math.min(25, Math.round(params.riskMatrix.lowMax))),
      mediumMax: Math.max(
        Math.round(params.riskMatrix.lowMax),
        Math.min(25, Math.round(params.riskMatrix.mediumMax))
      ),
      highMax: Math.max(
        Math.round(params.riskMatrix.mediumMax),
        Math.min(25, Math.round(params.riskMatrix.highMax))
      ),
      likelihoodLabelsAr: params.riskMatrix.likelihoodLabelsAr,
      likelihoodLabelsFr: params.riskMatrix.likelihoodLabelsFr,
      severityLabelsAr: params.riskMatrix.severityLabelsAr,
      severityLabelsFr: params.riskMatrix.severityLabelsFr,
    },
    updatedBy: params.actor.uid,
    updatedAt: serverTimestamp(),
  };
  if (params.orgLogoDataUrl && params.orgLogoDataUrl.startsWith('data:image/')) {
    payload.orgLogoDataUrl = params.orgLogoDataUrl;
  }

  try {
    await setDoc(doc(db, 'organizations', params.orgId, 'ptwSettings', 'default'), payload);
    return payload as unknown as PtwSettings;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadPtwDirectory(orgId: string): Promise<PtwDirectoryEntry[]> {
  const path = `organizations/${orgId}/ptwDirectory`;
  try {
    const snap = await getDocs(collection(db, 'organizations', orgId, 'ptwDirectory'));
    return snap.docs
      .map((d) => d.data() as PtwDirectoryEntry)
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  } catch (error) {
    tagStageError(error, 'ptwDirectory', OperationType.LIST, path);
  }
}

export async function savePtwDirectoryEntry(params: {
  orgId: string;
  uid: string;
  displayName: string;
  jobTitle: string;
  ptwRoles: PtwRole[];
  siteIds: string[];
  active: boolean;
}): Promise<void> {
  const path = `organizations/${params.orgId}/ptwDirectory/${params.uid}`;
  const cleanName = clampString(params.displayName || 'User', FIELD_LIMITS.displayNameMax);
  const payload = {
    uid: params.uid,
    organizationId: params.orgId,
    displayName: cleanName.length >= 2 ? cleanName : 'User',
    jobTitle: clampString(params.jobTitle || '', FIELD_LIMITS.jobTitleMax),
    ptwRoles: Array.from(new Set(params.ptwRoles)).slice(0, FIELD_LIMITS.ptwApprovalRolesMax),
    siteIds: params.siteIds.slice(0, FIELD_LIMITS.siteIdsMax),
    active: Boolean(params.active),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'organizations', params.orgId, 'ptwDirectory', params.uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadPtwTypes(orgId: string): Promise<PtwPermitType[]> {
  const path = `organizations/${orgId}/ptwTypes`;
  try {
    const snap = await getDocs(collection(db, 'organizations', orgId, 'ptwTypes'));
    return snap.docs
      .map((d) => d.data() as PtwPermitType)
      .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  } catch (error) {
    tagStageError(error, 'ptwTypes', OperationType.LIST, path);
  }
}

export async function createPtwType(params: {
  orgId: string;
  actor: Member;
  code: string;
  nameAr: string;
  nameFr: string;
  descriptionAr: string;
  descriptionFr: string;
  requiresLotoByDefault: boolean;
  defaultApprovalRoles: PtwRole[];
  defaultValidityHours: number;
  order: number;
}): Promise<PtwPermitType> {
  const id = generateDocId('ptwtype');
  const path = `organizations/${params.orgId}/ptwTypes/${id}`;
  const payload = {
    id,
    organizationId: params.orgId,
    code: cleanCode(params.code, FIELD_LIMITS.ptwTypeCodeMax),
    nameAr: clampString(params.nameAr, FIELD_LIMITS.ptwTypeNameMax),
    nameFr: clampString(params.nameFr, FIELD_LIMITS.ptwTypeNameMax),
    descriptionAr: clampString(params.descriptionAr, 400),
    descriptionFr: clampString(params.descriptionFr, 400),
    requiresLotoByDefault: Boolean(params.requiresLotoByDefault),
    defaultApprovalRoles: params.defaultApprovalRoles.slice(0, FIELD_LIMITS.ptwApprovalRolesMax),
    defaultValidityHours: Math.max(1, Math.min(720, Math.round(params.defaultValidityHours || 8))),
    status: 'active' as const,
    isSystemDefault: false,
    order: Math.max(0, Math.min(500, Math.round(params.order))),
    createdBy: params.actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'organizations', params.orgId, 'ptwTypes', id), payload);
    return payload as unknown as PtwPermitType;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePtwType(params: {
  orgId: string;
  existing: PtwPermitType;
  code: string;
  nameAr: string;
  nameFr: string;
  descriptionAr: string;
  descriptionFr: string;
  requiresLotoByDefault: boolean;
  defaultApprovalRoles: PtwRole[];
  defaultValidityHours: number;
  status: 'active' | 'disabled';
}): Promise<void> {
  const path = `organizations/${params.orgId}/ptwTypes/${params.existing.id}`;
  const payload = {
    ...params.existing,
    code: cleanCode(params.code, FIELD_LIMITS.ptwTypeCodeMax),
    nameAr: clampString(params.nameAr, FIELD_LIMITS.ptwTypeNameMax),
    nameFr: clampString(params.nameFr, FIELD_LIMITS.ptwTypeNameMax),
    descriptionAr: clampString(params.descriptionAr, 400),
    descriptionFr: clampString(params.descriptionFr, 400),
    requiresLotoByDefault: Boolean(params.requiresLotoByDefault),
    defaultApprovalRoles: params.defaultApprovalRoles.slice(0, FIELD_LIMITS.ptwApprovalRolesMax),
    defaultValidityHours: Math.max(1, Math.min(720, Math.round(params.defaultValidityHours || 8))),
    status: params.status,
    updatedAt: serverTimestamp(),
  };
  try {
    await updateDoc(doc(db, 'organizations', params.orgId, 'ptwTypes', params.existing.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadPtwTemplates(orgId: string, member: Member): Promise<PtwTemplate[]> {
  const path = `organizations/${orgId}/ptwTemplates`;
  const colRef = collection(db, 'organizations', orgId, 'ptwTemplates');
  try {
    let q;
    if (member.role === 'supervisor') {
      const scopes = ['__all__', ...member.siteIds.slice(0, 29)];
      q = query(colRef, where('siteScope', 'array-contains-any', scopes));
    } else {
      q = query(colRef);
    }
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as PtwTemplate)
      .sort((a, b) => a.titleAr.localeCompare(b.titleAr));
  } catch (error) {
    tagStageError(error, 'ptwTemplates', OperationType.LIST, path);
  }
}

function normalizeSiteScope(siteIds: string[]): { siteIds: string[]; siteScope: string[] } {
  const clean = Array.from(new Set(siteIds.filter(Boolean))).slice(0, FIELD_LIMITS.siteIdsMax);
  return {
    siteIds: clean,
    siteScope: clean.length > 0 ? clean : ['__all__'],
  };
}

export async function createPtwTemplate(params: {
  orgId: string;
  actor: Member;
  typeId: string;
  titleAr: string;
  titleFr: string;
  instructionsAr: string;
  instructionsFr: string;
  sections: PtwTemplateSection[];
  fields: PtwTemplateField[];
  requiredApprovalRoles: PtwRole[];
  requiresLoto: boolean;
  siteIds: string[];
}): Promise<PtwTemplate> {
  const id = generateDocId('ptwtpl');
  const path = `organizations/${params.orgId}/ptwTemplates/${id}`;
  const scope = normalizeSiteScope(params.siteIds);
  const payload = {
    id,
    organizationId: params.orgId,
    typeId: params.typeId,
    titleAr: clampString(params.titleAr, FIELD_LIMITS.ptwShortTextMax),
    titleFr: clampString(params.titleFr || params.titleAr, FIELD_LIMITS.ptwShortTextMax),
    instructionsAr: clampString(params.instructionsAr, FIELD_LIMITS.ptwDescMax),
    instructionsFr: clampString(params.instructionsFr, FIELD_LIMITS.ptwDescMax),
    sections: params.sections.slice(0, FIELD_LIMITS.ptwTemplateSectionsMax),
    fields: params.fields.slice(0, FIELD_LIMITS.ptwTemplateFieldsMax),
    requiredApprovalRoles: params.requiredApprovalRoles.slice(0, FIELD_LIMITS.ptwApprovalRolesMax),
    requiresLoto: Boolean(params.requiresLoto),
    siteIds: scope.siteIds,
    siteScope: scope.siteScope,
    version: 1,
    status: 'active' as const,
    isExample: false,
    createdBy: params.actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'organizations', params.orgId, 'ptwTemplates', id), payload);
    return payload as unknown as PtwTemplate;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePtwTemplate(params: {
  orgId: string;
  existing: PtwTemplate;
  titleAr: string;
  titleFr: string;
  instructionsAr: string;
  instructionsFr: string;
  sections: PtwTemplateSection[];
  fields: PtwTemplateField[];
  requiredApprovalRoles: PtwRole[];
  requiresLoto: boolean;
  siteIds: string[];
  status: 'active' | 'disabled';
}): Promise<void> {
  const path = `organizations/${params.orgId}/ptwTemplates/${params.existing.id}`;
  const scope = normalizeSiteScope(params.siteIds);
  const payload = {
    ...params.existing,
    titleAr: clampString(params.titleAr, FIELD_LIMITS.ptwShortTextMax),
    titleFr: clampString(params.titleFr || params.titleAr, FIELD_LIMITS.ptwShortTextMax),
    instructionsAr: clampString(params.instructionsAr, FIELD_LIMITS.ptwDescMax),
    instructionsFr: clampString(params.instructionsFr, FIELD_LIMITS.ptwDescMax),
    sections: params.sections.slice(0, FIELD_LIMITS.ptwTemplateSectionsMax),
    fields: params.fields.slice(0, FIELD_LIMITS.ptwTemplateFieldsMax),
    requiredApprovalRoles: params.requiredApprovalRoles.slice(0, FIELD_LIMITS.ptwApprovalRolesMax),
    requiresLoto: Boolean(params.requiresLoto),
    siteIds: scope.siteIds,
    siteScope: scope.siteScope,
    version: (params.existing.version || 1) + 1,
    status: params.status,
    isExample: false,
    updatedAt: serverTimestamp(),
  };
  try {
    await updateDoc(doc(db, 'organizations', params.orgId, 'ptwTemplates', params.existing.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function duplicatePtwTemplate(params: {
  orgId: string;
  actor: Member;
  source: PtwTemplate;
}): Promise<PtwTemplate> {
  return createPtwTemplate({
    orgId: params.orgId,
    actor: params.actor,
    typeId: params.source.typeId,
    titleAr: `${params.source.titleAr} (نسخة)`,
    titleFr: `${params.source.titleFr} (Copie)`,
    instructionsAr: params.source.instructionsAr,
    instructionsFr: params.source.instructionsFr,
    sections: params.source.sections,
    fields: params.source.fields,
    requiredApprovalRoles: params.source.requiredApprovalRoles,
    requiresLoto: params.source.requiresLoto,
    siteIds: params.source.siteIds,
  });
}

/**
 * Ensures default PTW settings, 13 permit types, starter templates, and manager directory entry exist.
 * Called once by managers; supervisors only read existing bootstrapped records.
 */
export async function ensurePtwBootstrapped(orgId: string, actor: Member): Promise<{
  settings: PtwSettings | null;
  types: PtwPermitType[];
  templates: PtwTemplate[];
  directory: PtwDirectoryEntry[];
}> {
  let settings = await loadPtwSettings(orgId);
  let types = await loadPtwTypes(orgId);
  let templates = await loadPtwTemplates(orgId, actor);
  let directory = await loadPtwDirectory(orgId);

  if (actor.role === 'manager') {
    const batch = writeBatch(db);
    let wrote = false;

    const bootstrapTargets: string[] = [];

    if (!settings) {
      const defSettings = buildDefaultPtwSettings(orgId, actor.uid);
      batch.set(doc(db, 'organizations', orgId, 'ptwSettings', 'default'), {
        ...defSettings,
        updatedAt: serverTimestamp(),
      });
      bootstrapTargets.push('ptwSettings');
      wrote = true;
    }

    if (types.length === 0) {
      for (const item of buildDefaultPtwTypeDocs(orgId, actor.uid)) {
        batch.set(doc(db, 'organizations', orgId, 'ptwTypes', item.id), {
          ...item,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      bootstrapTargets.push('ptwTypes');
      wrote = true;
    }

    if (templates.length === 0) {
      for (const tpl of buildDefaultPtwTemplates(orgId, actor.uid)) {
        batch.set(doc(db, 'organizations', orgId, 'ptwTemplates', tpl.id), {
          ...tpl,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      bootstrapTargets.push('ptwTemplates');
      wrote = true;
    }

    if (!directory.some((d) => d.uid === actor.uid)) {
      batch.set(doc(db, 'organizations', orgId, 'ptwDirectory', actor.uid), {
        uid: actor.uid,
        organizationId: orgId,
        displayName: safeDisplayName(actor.displayName || actor.username, 'Manager'),
        jobTitle: 'HSE Manager',
        ptwRoles: ['area_authority', 'hse_officer', 'maintenance_supervisor', 'permit_issuer'],
        siteIds: [],
        active: true,
        updatedAt: serverTimestamp(),
      });
      bootstrapTargets.push('ptwDirectory');
      wrote = true;
    }

    if (wrote) {
      try {
        await batch.commit();
        [settings, types, templates, directory] = await Promise.all([
          loadPtwSettings(orgId),
          loadPtwTypes(orgId),
          loadPtwTemplates(orgId, actor),
          loadPtwDirectory(orgId),
        ]);
      } catch (error) {
        tagStageError(
          error,
          `bootstrap:${bootstrapTargets.join('+')}`,
          OperationType.WRITE,
          `organizations/${orgId}/(${bootstrapTargets.join(',')})`
        );
      }
    }
  }

  return { settings, types, templates, directory };
}
