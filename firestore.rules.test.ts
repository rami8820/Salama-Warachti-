/**
 * Firestore Security Rules Unit Test Suite for Salama Warshati
 *
 * NOTE: This test file requires the Firebase Local Emulator Suite (Java 11+)
 * and `@firebase/rules-unit-testing`. It is NOT executed in the AI Studio
 * container because Java / the Firestore emulator is not installed there.
 *
 * How to run locally:
 *   1. Install test dependencies (do not bundle into the app):
 *        npm i -D @firebase/rules-unit-testing vitest
 *   2. Ensure Java 11+ and firebase-tools are installed:
 *        npm i -g firebase-tools
 *   3. Run against the Firestore emulator:
 *        firebase emulators:exec --only firestore "npx vitest run firestore.rules.test.ts"
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const PROJECT_ID = 'salama-warshati-rules-test';
const ORG_A = 'org-alpha';
const ORG_B = 'org-beta';
const SITE_1 = 'site-1';
const SITE_2 = 'site-2';
const SITE_B1 = 'site-b1';

const MANAGER_UID = 'mgr-alpha-1';
const MANAGER_EMAIL = 'manager@alpha.dz';

const SUP_1_UID = 'sup-alpha-1';
const SUP_1_EMAIL = 'ahmed.zitouni@org-alpha.salama.local';

const SUP_2_UID = 'sup-alpha-2';
const SUP_2_EMAIL = 'karim.belaid@org-alpha.salama.local';

const SUP_DISABLED_UID = 'sup-alpha-disabled';
const SUP_DISABLED_EMAIL = 'disabled.user@org-alpha.salama.local';

const ORG_B_MANAGER_UID = 'mgr-beta-1';
const ORG_B_EMAIL = 'manager@beta.dz';

let testEnv: RulesTestEnvironment;

function managerCtx() {
  return testEnv.authenticatedContext(MANAGER_UID, {
    email: MANAGER_EMAIL,
    email_verified: true,
  });
}

function sup1Ctx() {
  return testEnv.authenticatedContext(SUP_1_UID, {
    email: SUP_1_EMAIL,
    email_verified: false,
  });
}

function sup2Ctx() {
  return testEnv.authenticatedContext(SUP_2_UID, {
    email: SUP_2_EMAIL,
    email_verified: false,
  });
}

function disabledSupCtx() {
  return testEnv.authenticatedContext(SUP_DISABLED_UID, {
    email: SUP_DISABLED_EMAIL,
    email_verified: false,
  });
}

function unauthCtx() {
  return testEnv.unauthenticatedContext();
}

async function seedDatabase() {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const now = Timestamp.now();

    // Organizations
    await setDoc(doc(db, `organizations/${ORG_A}`), {
      id: ORG_A,
      name: 'Alpha Construction',
      employerNumber: 'EMP-001',
      wilaya: '16 - Alger',
      ownerUid: MANAGER_UID,
      seedSitesLoaded: true,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(db, `organizations/${ORG_B}`), {
      id: ORG_B,
      name: 'Beta Port Services',
      employerNumber: 'EMP-002',
      wilaya: '31 - Oran',
      ownerUid: ORG_B_MANAGER_UID,
      seedSitesLoaded: true,
      createdAt: now,
      updatedAt: now,
    });

    // Members
    await setDoc(doc(db, `organizations/${ORG_A}/members/${MANAGER_UID}`), {
      uid: MANAGER_UID,
      organizationId: ORG_A,
      organizationName: 'Alpha Construction',
      email: MANAGER_EMAIL,
      displayName: 'Manager Alpha',
      role: 'manager',
      siteIds: [],
      status: 'active',
      accountType: 'standard',
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(db, `organizations/${ORG_A}/members/${SUP_1_UID}`), {
      uid: SUP_1_UID,
      organizationId: ORG_A,
      organizationName: 'Alpha Construction',
      email: SUP_1_EMAIL,
      displayName: 'Ahmed Zitouni',
      firstName: 'Ahmed',
      lastName: 'Zitouni',
      username: 'ahmed.zitouni',
      role: 'supervisor',
      siteIds: [SITE_1],
      status: 'active',
      accountType: 'supervisor_managed',
      mustChangePassword: false,
      aliasVersion: 1,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(db, `organizations/${ORG_A}/members/${SUP_2_UID}`), {
      uid: SUP_2_UID,
      organizationId: ORG_A,
      organizationName: 'Alpha Construction',
      email: SUP_2_EMAIL,
      displayName: 'Karim Belaid',
      firstName: 'Karim',
      lastName: 'Belaid',
      username: 'karim.belaid',
      role: 'supervisor',
      siteIds: [SITE_1, SITE_2],
      status: 'active',
      accountType: 'supervisor_managed',
      mustChangePassword: false,
      aliasVersion: 1,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(db, `organizations/${ORG_A}/members/${SUP_DISABLED_UID}`), {
      uid: SUP_DISABLED_UID,
      organizationId: ORG_A,
      organizationName: 'Alpha Construction',
      email: SUP_DISABLED_EMAIL,
      displayName: 'Disabled Supervisor',
      firstName: 'Disabled',
      lastName: 'User',
      username: 'disabled.user',
      role: 'supervisor',
      siteIds: [SITE_1],
      status: 'disabled',
      accountType: 'supervisor_managed',
      mustChangePassword: false,
      aliasVersion: 1,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(db, `organizations/${ORG_B}/members/${ORG_B_MANAGER_UID}`), {
      uid: ORG_B_MANAGER_UID,
      organizationId: ORG_B,
      organizationName: 'Beta Port Services',
      email: ORG_B_EMAIL,
      displayName: 'Manager Beta',
      role: 'manager',
      siteIds: [],
      status: 'active',
      createdAt: now,
      updatedAt: now,
    });

    // Supervisor directory
    await setDoc(doc(db, 'supervisorDirectory/ahmed.zitouni'), {
      username: 'ahmed.zitouni',
      organizationId: ORG_A,
      authEmail: SUP_1_EMAIL,
      active: true,
      requiresPasswordChange: false,
      updatedAt: now,
    });

    // Invites
    await setDoc(doc(db, 'invites/inv-1'), {
      id: 'inv-1',
      organizationId: ORG_A,
      organizationName: 'Alpha Construction',
      email: 'newbie@alpha.dz',
      role: 'viewer',
      siteIds: [],
      status: 'pending',
      invitedByUid: MANAGER_UID,
      invitedByName: 'Manager Alpha',
      createdAt: now,
      updatedAt: now,
    });

    // Sites
    await setDoc(doc(db, `organizations/${ORG_A}/sites/${SITE_1}`), {
      id: SITE_1,
      organizationId: ORG_A,
      name: 'Site North',
      type: 'construction',
      status: 'active',
      isExample: false,
      createdBy: MANAGER_UID,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(db, `organizations/${ORG_A}/sites/${SITE_2}`), {
      id: SITE_2,
      organizationId: ORG_A,
      name: 'Site South',
      type: 'port',
      status: 'active',
      isExample: false,
      createdBy: MANAGER_UID,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(db, `organizations/${ORG_B}/sites/${SITE_B1}`), {
      id: SITE_B1,
      organizationId: ORG_B,
      name: 'Beta Terminal',
      type: 'port',
      status: 'active',
      isExample: false,
      createdBy: ORG_B_MANAGER_UID,
      createdAt: now,
      updatedAt: now,
    });

    // Templates (site-scoped + global)
    await setDoc(doc(db, `organizations/${ORG_A}/templates/tpl-site1`), {
      id: 'tpl-site1',
      organizationId: ORG_A,
      title: 'Site 1 Safety Check',
      description: 'Checklist for Site 1',
      category: 'PPE',
      status: 'active',
      isExample: false,
      sectionCount: 1,
      questionCount: 1,
      siteIds: [SITE_1],
      siteScope: [SITE_1],
      createdBy: MANAGER_UID,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(db, `organizations/${ORG_A}/templates/tpl-site2`), {
      id: 'tpl-site2',
      organizationId: ORG_A,
      title: 'Site 2 Port Check',
      description: 'Checklist for Site 2 only',
      category: 'Port',
      status: 'active',
      isExample: false,
      sectionCount: 1,
      questionCount: 1,
      siteIds: [SITE_2],
      siteScope: [SITE_2],
      createdBy: MANAGER_UID,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(db, `organizations/${ORG_A}/templates/tpl-all`), {
      id: 'tpl-all',
      organizationId: ORG_A,
      title: 'General Safety Check',
      description: 'Visible to all sites',
      category: 'General',
      status: 'active',
      isExample: false,
      sectionCount: 1,
      questionCount: 1,
      siteIds: [],
      siteScope: ['__all__'],
      createdBy: MANAGER_UID,
      createdAt: now,
      updatedAt: now,
    });

    // Inspections
    await setDoc(doc(db, `organizations/${ORG_A}/inspections/insp-sup1`), {
      id: 'insp-sup1',
      organizationId: ORG_A,
      siteId: SITE_1,
      siteName: 'Site North',
      templateId: 'tpl-site1',
      templateTitle: 'Site 1 Safety Check',
      shift: 'morning',
      supervisorUid: SUP_1_UID,
      supervisorName: 'Ahmed Zitouni',
      includedSectionIds: ['sec-1'],
      totalQuestions: 1,
      answeredCount: 1,
      yesCount: 1,
      noCount: 0,
      naCount: 0,
      scorePercent: 100,
      criticalFailureCount: 0,
      actionsCreatedCount: 0,
      completedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(db, `organizations/${ORG_A}/inspections/insp-sup2`), {
      id: 'insp-sup2',
      organizationId: ORG_A,
      siteId: SITE_1,
      siteName: 'Site North',
      templateId: 'tpl-site1',
      templateTitle: 'Site 1 Safety Check',
      shift: 'evening',
      supervisorUid: SUP_2_UID,
      supervisorName: 'Karim Belaid',
      includedSectionIds: ['sec-1'],
      totalQuestions: 1,
      answeredCount: 1,
      yesCount: 0,
      noCount: 1,
      naCount: 0,
      scorePercent: 0,
      criticalFailureCount: 1,
      actionsCreatedCount: 1,
      completedAt: now,
      createdAt: now,
      updatedAt: now,
    });

    // Actions
    await setDoc(doc(db, `organizations/${ORG_A}/actions/act-assigned`), {
      id: 'act-assigned',
      organizationId: ORG_A,
      siteId: SITE_1,
      siteName: 'Site North',
      inspectionId: 'insp-sup2',
      questionId: 'q-1',
      title: 'Fix guardrail on floor 2',
      note: 'Urgent repair',
      critical: true,
      assigneeUid: SUP_1_UID,
      assigneeName: 'Ahmed Zitouni',
      dueDate: '2026-12-30',
      status: 'open',
      createdBy: SUP_2_UID,
      createdByName: 'Karim Belaid',
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(db, `organizations/${ORG_A}/actions/act-other`), {
      id: 'act-other',
      organizationId: ORG_A,
      siteId: SITE_1,
      siteName: 'Site North',
      inspectionId: 'insp-sup2',
      questionId: 'q-2',
      title: 'Label chemical drum',
      note: 'For Karim',
      critical: false,
      assigneeUid: SUP_2_UID,
      assigneeName: 'Karim Belaid',
      dueDate: '2026-12-30',
      status: 'open',
      createdBy: SUP_2_UID,
      createdByName: 'Karim Belaid',
      createdAt: now,
      updatedAt: now,
    });

    // Accidents & Near misses
    await setDoc(doc(db, `organizations/${ORG_A}/accidents/acc-sup2`), {
      id: 'acc-sup2',
      organizationId: ORG_A,
      siteId: SITE_1,
      siteName: 'Site North',
      injuredName: 'Worker One',
      jobTitle: 'Mason',
      occurredAt: '2026-12-20T08:00:00Z',
      severity: 'no_stoppage',
      category: 'fall',
      circumstances: 'Minor slip on wet ramp.',
      takenTo: 'Clinic',
      thirdParty: '',
      employerReservations: '',
      photoIds: [],
      status: 'open',
      createdBy: SUP_2_UID,
      createdByName: 'Karim Belaid',
      createdAt: now,
    });
    await setDoc(doc(db, `organizations/${ORG_A}/nearMisses/nm-sup2`), {
      id: 'nm-sup2',
      organizationId: ORG_A,
      siteId: SITE_1,
      siteName: 'Site North',
      shift: 'morning',
      description: 'Loose pallet almost fell from crane.',
      occurredAt: '2026-12-20T09:00:00Z',
      createdBy: SUP_2_UID,
      createdByName: 'Karim Belaid',
      createdAt: now,
    });

    // Audit log
    await setDoc(doc(db, `organizations/${ORG_A}/auditLog/log-1`), {
      id: 'log-1',
      organizationId: ORG_A,
      actorUid: MANAGER_UID,
      actorName: 'Manager Alpha',
      actorEmail: MANAGER_EMAIL,
      action: 'org.created',
      entityType: 'organization',
      entityId: ORG_A,
      summary: 'Created organization',
      createdAt: now,
    });

    // Schedule
    await setDoc(doc(db, `organizations/${ORG_A}/schedules/sch-1`), {
      id: 'sch-1',
      organizationId: ORG_A,
      siteId: SITE_1,
      siteName: 'Site North',
      templateId: 'tpl-site1',
      templateTitle: 'Site 1 Safety Check',
      frequency: 'daily',
      dayOfWeek: 0,
      shift: 'morning',
      status: 'active',
      createdBy: MANAGER_UID,
      createdAt: now,
      updatedAt: now,
    });
  });
}

describe('Salama Warshati Firestore Security Rules (Managed Supervisors)', () => {
  beforeAll(async () => {
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        rules: readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8'),
      },
    });
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await seedDatabase();
  });

  it('allows unauthenticated get on supervisorDirectory by valid username but denies list', async () => {
    const db = unauthCtx().firestore();
    await assertSucceeds(getDoc(doc(db, 'supervisorDirectory/ahmed.zitouni')));
    await assertFails(getDocs(collection(db, 'supervisorDirectory')));
  });

  it('allows supervisor to read assigned site and denies unassigned site & other org', async () => {
    const db = sup1Ctx().firestore();
    await assertSucceeds(getDoc(doc(db, `organizations/${ORG_A}/sites/${SITE_1}`)));
    await assertFails(getDoc(doc(db, `organizations/${ORG_A}/sites/${SITE_2}`)));
    await assertFails(getDoc(doc(db, `organizations/${ORG_B}/sites/${SITE_B1}`)));
    await assertFails(getDoc(doc(db, `organizations/${ORG_B}`)));
  });

  it('denies supervisor reading org settings, members list, other supervisor doc, invites, and audit log', async () => {
    const db = sup1Ctx().firestore();
    await assertFails(getDoc(doc(db, `organizations/${ORG_A}`)));
    await assertSucceeds(getDoc(doc(db, `organizations/${ORG_A}/members/${SUP_1_UID}`)));
    await assertFails(getDoc(doc(db, `organizations/${ORG_A}/members/${SUP_2_UID}`)));
    await assertFails(getDocs(collection(db, `organizations/${ORG_A}/members`)));
    await assertFails(getDoc(doc(db, 'invites/inv-1')));
    await assertFails(getDocs(collection(db, 'invites')));
    await assertFails(getDoc(doc(db, `organizations/${ORG_A}/auditLog/log-1`)));
    await assertFails(getDocs(collection(db, `organizations/${ORG_A}/auditLog`)));
  });

  it('enforces site-scoped template read access and denies supervisor template edits', async () => {
    const db = sup1Ctx().firestore();
    await assertSucceeds(getDoc(doc(db, `organizations/${ORG_A}/templates/tpl-site1`)));
    await assertSucceeds(getDoc(doc(db, `organizations/${ORG_A}/templates/tpl-all`)));
    await assertFails(getDoc(doc(db, `organizations/${ORG_A}/templates/tpl-site2`)));
    await assertFails(
      updateDoc(doc(db, `organizations/${ORG_A}/templates/tpl-site1`), {
        title: 'Tampered title',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(deleteDoc(doc(db, `organizations/${ORG_A}/templates/tpl-site1`)));
  });

  it('enforces creator-only reads for supervisor inspections, accidents, and near misses', async () => {
    const db = sup1Ctx().firestore();
    await assertSucceeds(getDoc(doc(db, `organizations/${ORG_A}/inspections/insp-sup1`)));
    await assertFails(getDoc(doc(db, `organizations/${ORG_A}/inspections/insp-sup2`)));
    await assertFails(getDoc(doc(db, `organizations/${ORG_A}/accidents/acc-sup2`)));
    await assertFails(getDoc(doc(db, `organizations/${ORG_A}/nearMisses/nm-sup2`)));
    await assertSucceeds(
      getDocs(
        query(
          collection(db, `organizations/${ORG_A}/inspections`),
          where('siteId', '==', SITE_1),
          where('supervisorUid', '==', SUP_1_UID)
        )
      )
    );
  });

  it('allows supervisor to close an assigned action with note, but denies changing assignee or dueDate', async () => {
    const db = sup1Ctx().firestore();
    await assertSucceeds(getDoc(doc(db, `organizations/${ORG_A}/actions/act-assigned`)));
    await assertFails(getDoc(doc(db, `organizations/${ORG_A}/actions/act-other`)));

    await assertFails(
      updateDoc(doc(db, `organizations/${ORG_A}/actions/act-assigned`), {
        assigneeUid: SUP_2_UID,
        dueDate: '2027-01-01',
        updatedAt: serverTimestamp(),
      })
    );

    await assertSucceeds(
      updateDoc(doc(db, `organizations/${ORG_A}/actions/act-assigned`), {
        status: 'done',
        note: 'Guardrail fixed and verified',
        completedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('denies supervisor deleting any record', async () => {
    const db = sup1Ctx().firestore();
    await assertFails(deleteDoc(doc(db, `organizations/${ORG_A}/sites/${SITE_1}`)));
    await assertFails(deleteDoc(doc(db, `organizations/${ORG_A}/inspections/insp-sup1`)));
    await assertFails(deleteDoc(doc(db, `organizations/${ORG_A}/actions/act-assigned`)));
    await assertFails(deleteDoc(doc(db, `organizations/${ORG_A}/accidents/acc-sup2`)));
    await assertFails(deleteDoc(doc(db, `organizations/${ORG_A}/nearMisses/nm-sup2`)));
    await assertFails(deleteDoc(doc(db, `organizations/${ORG_A}/schedules/sch-1`)));
    await assertFails(deleteDoc(doc(db, `organizations/${ORG_A}/auditLog/log-1`)));
  });

  it('denies supervisor self-escalation of role, siteIds, or status', async () => {
    const db = sup1Ctx().firestore();
    await assertFails(
      updateDoc(doc(db, `organizations/${ORG_A}/members/${SUP_1_UID}`), {
        role: 'manager',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(db, `organizations/${ORG_A}/members/${SUP_1_UID}`), {
        siteIds: [SITE_1, SITE_2],
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(db, `organizations/${ORG_A}/members/${SUP_1_UID}`), {
        status: 'disabled',
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      updateDoc(doc(db, `organizations/${ORG_A}/members/${SUP_1_UID}`), {
        lastLoginAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('blocks disabled supervisor from reading assigned sites or creating inspections', async () => {
    const db = disabledSupCtx().firestore();
    await assertFails(getDoc(doc(db, `organizations/${ORG_A}/sites/${SITE_1}`)));
    await assertFails(
      setDoc(doc(db, `organizations/${ORG_A}/inspections/insp-disabled`), {
        id: 'insp-disabled',
        organizationId: ORG_A,
        siteId: SITE_1,
        siteName: 'Site North',
        templateId: 'tpl-site1',
        templateTitle: 'Site 1 Safety Check',
        shift: 'morning',
        supervisorUid: SUP_DISABLED_UID,
        supervisorName: 'Disabled Supervisor',
        includedSectionIds: ['sec-1'],
        totalQuestions: 1,
        answeredCount: 1,
        yesCount: 1,
        noCount: 0,
        naCount: 0,
        scorePercent: 100,
        criticalFailureCount: 0,
        actionsCreatedCount: 0,
        completedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('allows manager full read of org settings, members, auditLog, and all sites', async () => {
    const db = managerCtx().firestore();
    await assertSucceeds(getDoc(doc(db, `organizations/${ORG_A}`)));
    await assertSucceeds(getDocs(collection(db, `organizations/${ORG_A}/members`)));
    await assertSucceeds(getDocs(collection(db, `organizations/${ORG_A}/auditLog`)));
    await assertSucceeds(getDoc(doc(db, `organizations/${ORG_A}/sites/${SITE_2}`)));
  });

  it('allows supervisor 2 to read own inspection only, while manager reads both', async () => {
    await assertSucceeds(getDoc(doc(sup2Ctx().firestore(), `organizations/${ORG_A}/inspections/insp-sup2`)));
    await assertFails(getDoc(doc(sup2Ctx().firestore(), `organizations/${ORG_A}/inspections/insp-sup1`)));
    await assertSucceeds(getDoc(doc(managerCtx().firestore(), `organizations/${ORG_A}/inspections/insp-sup1`)));
    await assertSucceeds(getDoc(doc(managerCtx().firestore(), `organizations/${ORG_A}/inspections/insp-sup2`)));
  });

  it('allows supervisor to create an open accident in assigned site and attach a photo, but blocks unassigned site, other supervisor accident, and delete', async () => {
    const sup1Db = sup1Ctx().firestore();
    const sup2Db = sup2Ctx().firestore();
    const mgrDb = managerCtx().firestore();
    const accId = 'acc-sup1-live';
    const phId = 'ph-sup1-1';
    const sampleDataUrl = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/';

    // Assigned site create with status open succeeds (same pattern as nearMisses)
    await assertSucceeds(
      setDoc(doc(sup1Db, `organizations/${ORG_A}/accidents/${accId}`), {
        id: accId,
        organizationId: ORG_A,
        siteId: SITE_1,
        siteName: 'Site North',
        injuredName: 'Worker One',
        jobTitle: 'Docker',
        occurredAt: '2026-12-20T09:00',
        severity: 'over_24h',
        category: 'fall',
        circumstances: 'Slipped on wet surface near crane.',
        takenTo: 'Clinic',
        thirdParty: '',
        employerReservations: '',
        photoIds: [],
        status: 'open',
        createdBy: SUP_1_UID,
        createdByName: 'Ahmed Zitouni',
        createdAt: serverTimestamp(),
      })
    );

    // Unassigned site create fails
    await assertFails(
      setDoc(doc(sup1Db, `organizations/${ORG_A}/accidents/acc-sup1-wrong-site`), {
        id: 'acc-sup1-wrong-site',
        organizationId: ORG_A,
        siteId: SITE_2,
        siteName: 'Site South',
        injuredName: 'Worker Two',
        jobTitle: 'Driver',
        occurredAt: '2026-12-20T09:00',
        severity: 'no_stoppage',
        category: 'other',
        circumstances: 'Minor bump near gate.',
        takenTo: '',
        thirdParty: '',
        employerReservations: '',
        photoIds: [],
        status: 'open',
        createdBy: SUP_1_UID,
        createdByName: 'Ahmed Zitouni',
        createdAt: serverTimestamp(),
      })
    );

    // Creator supervisor can attach valid photo and append photoId
    await assertSucceeds(
      setDoc(doc(sup1Db, `organizations/${ORG_A}/accidents/${accId}/photos/${phId}`), {
        id: phId,
        organizationId: ORG_A,
        parentType: 'accident',
        parentId: accId,
        kind: 'evidence',
        dataUrl: sampleDataUrl,
        sizeBytes: sampleDataUrl.length,
        createdBy: SUP_1_UID,
        createdAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      updateDoc(doc(sup1Db, `organizations/${ORG_A}/accidents/${accId}`), {
        photoIds: [phId],
      })
    );

    // Another supervisor cannot add photo to or edit sup1 accident
    await assertFails(
      setDoc(doc(sup2Db, `organizations/${ORG_A}/accidents/${accId}/photos/ph-hijack`), {
        id: 'ph-hijack',
        organizationId: ORG_A,
        parentType: 'accident',
        parentId: accId,
        kind: 'evidence',
        dataUrl: sampleDataUrl,
        sizeBytes: sampleDataUrl.length,
        createdBy: SUP_2_UID,
        createdAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(sup2Db, `organizations/${ORG_A}/accidents/${accId}`), {
        photoIds: [phId, 'ph-hijack'],
      })
    );

    // Removing existing photoId is denied even for creator
    await assertFails(
      updateDoc(doc(sup1Db, `organizations/${ORG_A}/accidents/${accId}`), {
        photoIds: [],
      })
    );

    // Supervisor cannot edit report fields or mark their own accident declared
    await assertFails(
      updateDoc(doc(sup1Db, `organizations/${ORG_A}/accidents/${accId}`), {
        circumstances: 'Edited after submission.',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(sup1Db, `organizations/${ORG_A}/accidents/${accId}`), {
        status: 'declared',
        declaredAt: serverTimestamp(),
        declaredByUid: SUP_1_UID,
        declaredByName: 'Ahmed Zitouni',
        updatedAt: serverTimestamp(),
      })
    );

    // Manager can read the supervisor's accident and photo, and mark it declared; nobody can delete
    await assertSucceeds(getDoc(doc(mgrDb, `organizations/${ORG_A}/accidents/${accId}`)));
    await assertSucceeds(getDoc(doc(mgrDb, `organizations/${ORG_A}/accidents/${accId}/photos/${phId}`)));
    await assertFails(deleteDoc(doc(sup1Db, `organizations/${ORG_A}/accidents/${accId}`)));
    await assertFails(deleteDoc(doc(mgrDb, `organizations/${ORG_A}/accidents/${accId}`)));
    await assertSucceeds(
      updateDoc(doc(mgrDb, `organizations/${ORG_A}/accidents/${accId}`), {
        status: 'declared',
        declaredAt: serverTimestamp(),
        declaredByUid: MANAGER_UID,
        declaredByName: 'Manager Alpha',
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('enforces PTW org/site isolation, role-based approvals, LOTO gate, and immutable audit trail', async () => {
    const now = Timestamp.now();
    const startTs = Timestamp.fromMillis(Date.now() - 60_000);
    const endTs = Timestamp.fromMillis(Date.now() + 8 * 3_600_000);
    const permitId = 'ptw-test-1';

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, `organizations/${ORG_A}/ptwSettings/default`), {
        id: 'default',
        organizationId: ORG_A,
        numberPrefix: 'PTW',
        includeTypeCode: true,
        managerHasAllRoles: true,
        requireResumeApproval: true,
        requireExtensionReassessment: true,
        expiringSoonHours: 2,
        riskMatrix: {
          size: 5,
          lowMax: 4,
          mediumMax: 9,
          highMax: 16,
          likelihoodLabelsAr: ['نادر', 'محتمل قليلاً', 'ممكن', 'محتمل', 'مؤكد'],
          likelihoodLabelsFr: ['Rare', 'Peu probable', 'Possible', 'Probable', 'Certain'],
          severityLabelsAr: ['طفيف', 'بسيط', 'متوسط', 'كبير', 'كارثي'],
          severityLabelsFr: ['Négligeable', 'Mineur', 'Modéré', 'Majeur', 'Catastrophique'],
        },
        updatedBy: MANAGER_UID,
        updatedAt: now,
      });

      await setDoc(doc(db, `organizations/${ORG_A}/ptwDirectory/${SUP_2_UID}`), {
        uid: SUP_2_UID,
        organizationId: ORG_A,
        displayName: 'Karim Belaid',
        jobTitle: 'HSE Officer',
        ptwRoles: ['hse_officer', 'permit_issuer'],
        siteIds: [SITE_1, SITE_2],
        active: true,
        updatedAt: now,
      });
    });

    const mgrDb = managerCtx().firestore();
    const sup1Db = sup1Ctx().firestore();
    const sup2Db = sup2Ctx().firestore();
    const otherOrgDb = testEnv
      .authenticatedContext(ORG_B_MANAGER_UID, { email: ORG_B_EMAIL, email_verified: true })
      .firestore();

    const basePermit = {
      id: permitId,
      organizationId: ORG_A,
      permitNumber: 'PTW-HW-2026-0001',
      typeId: 'type-hw',
      typeCode: 'HW',
      typeNameAr: 'الأعمال الساخنة',
      typeNameFr: 'Travaux à chaud',
      templateId: 'tpl-hw',
      templateVersion: 1,
      siteId: SITE_1,
      siteName: 'Site North',
      department: 'Maintenance',
      exactLocation: 'Pipe rack A2',
      workDescription: 'Welding support bracket on rack A2',
      workOrderNumber: 'WO-100',
      contractor: 'Internal',
      requestDate: '2026-12-21',
      requester: { uid: SUP_1_UID, name: 'Ahmed Zitouni', roleLabel: 'Requester' },
      performingSupervisor: { uid: SUP_1_UID, name: 'Ahmed Zitouni', roleLabel: 'Supervisor' },
      areaAuthority: { uid: MANAGER_UID, name: 'Manager Alpha', roleLabel: 'Area Authority' },
      hseOfficer: { uid: SUP_2_UID, name: 'Karim Belaid', roleLabel: 'HSE Officer' },
      permitIssuer: { uid: MANAGER_UID, name: 'Manager Alpha', roleLabel: 'Permit Issuer' },
      workers: [],
      plannedStartAt: '2026-12-21T08:00',
      plannedEndAt: '2026-12-21T16:00',
      plannedStartTs: startTs,
      plannedEndTs: endTs,
      activeUntil: endTs,
      status: 'draft',
      statusReason: '',
      requiredApprovalRoles: ['hse_officer', 'permit_issuer'],
      approvalSteps: [
        { role: 'hse_officer', status: 'pending' },
        { role: 'permit_issuer', status: 'pending' },
      ],
      requiredStepsCount: 2,
      approvedStepsCount: 0,
      allApprovalsCompleted: false,
      riskCount: 0,
      highestResidualRisk: 'low',
      checklistTotal: 1,
      checklistAnswered: 0,
      checklistComplete: false,
      lotoRequired: true,
      lotoCount: 0,
      lotoVerified: false,
      lotoDeisolated: false,
      extensionCount: 0,
      suspensionCount: 0,
      closureCompleted: false,
      attachmentCount: 0,
      createdBy: SUP_1_UID,
      createdByName: 'Ahmed Zitouni',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    // Supervisor 1 can create draft permit for assigned SITE_1
    await assertSucceeds(setDoc(doc(sup1Db, `organizations/${ORG_A}/permits/${permitId}`), basePermit));

    // Supervisor 1 cannot create permit for unassigned SITE_2
    await assertFails(
      setDoc(doc(sup1Db, `organizations/${ORG_A}/permits/ptw-unassigned`), {
        ...basePermit,
        id: 'ptw-unassigned',
        siteId: SITE_2,
        siteName: 'Site South',
      })
    );

    // Cross-tenant manager cannot read ORG_A permit
    await assertFails(getDoc(doc(otherOrgDb, `organizations/${ORG_A}/permits/${permitId}`)));

    // Supervisor 1 cannot activate a draft permit directly
    await assertFails(
      updateDoc(doc(sup1Db, `organizations/${ORG_A}/permits/${permitId}`), {
        status: 'active',
        actualStartAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // Audit log is append-only (nobody can update or delete)
    const logId = 'log-ptw-1';
    await assertSucceeds(
      setDoc(doc(sup1Db, `organizations/${ORG_A}/permits/${permitId}/auditLogs/${logId}`), {
        id: logId,
        organizationId: ORG_A,
        permitId,
        permitNumber: 'PTW-HW-2026-0001',
        action: 'permit.created',
        actorUid: SUP_1_UID,
        actorName: 'Ahmed Zitouni',
        previousValue: '',
        newValue: 'draft',
        notes: 'Initial draft',
        createdAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(mgrDb, `organizations/${ORG_A}/permits/${permitId}/auditLogs/${logId}`), {
        notes: 'Tampered',
      })
    );
    await assertFails(deleteDoc(doc(mgrDb, `organizations/${ORG_A}/permits/${permitId}/auditLogs/${logId}`)));

    // Cannot delete permit even as manager
    await assertFails(deleteDoc(doc(mgrDb, `organizations/${ORG_A}/permits/${permitId}`)));

    // Non-approver supervisor 1 cannot approve hse_officer step; sup2 (has hse_officer role) can
    const apprId = 'hse_officer';
    await assertSucceeds(
      setDoc(doc(sup1Db, `organizations/${ORG_A}/permits/${permitId}/approvals/${apprId}`), {
        id: apprId,
        organizationId: ORG_A,
        permitId,
        role: 'hse_officer',
        order: 1,
        status: 'pending',
        assignedUid: SUP_2_UID,
        assignedName: 'Karim Belaid',
        comment: '',
        rejectionReason: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(sup1Db, `organizations/${ORG_A}/permits/${permitId}/approvals/${apprId}`), {
        status: 'approved',
        decidedByUid: SUP_1_UID,
        decidedByName: 'Ahmed Zitouni',
        decidedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      updateDoc(doc(sup2Db, `organizations/${ORG_A}/permits/${permitId}/approvals/${apprId}`), {
        status: 'approved',
        decidedByUid: SUP_2_UID,
        decidedByName: 'Karim Belaid',
        decidedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('allows atomic writeBatch create of permit + approvals + auditLogs for manager and assigned supervisor only', async () => {
    const viewerUid = 'viewer-alpha-1';
    const viewerEmail = 'viewer@alpha.dz';
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      await setDoc(doc(adminDb, `organizations/${ORG_A}/members/${viewerUid}`), {
        uid: viewerUid,
        organizationId: ORG_A,
        organizationName: 'Alpha Construction',
        email: viewerEmail,
        displayName: 'Viewer Alpha',
        role: 'viewer',
        siteIds: [],
        status: 'active',
        accountType: 'standard',
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
      });
    });

    const mgrDb = managerCtx().firestore();
    const sup1Db = sup1Ctx().firestore();
    const viewerDb = testEnv.authenticatedContext(viewerUid, {
      email: viewerEmail,
      email_verified: true,
    }).firestore();

    const makeBatch = (
      db: typeof mgrDb,
      permitId: string,
      actorUid: string,
      actorName: string,
      siteId: string,
      siteName: string
    ) => {
      const batch = writeBatch(db);
      const permitRef = doc(db, `organizations/${ORG_A}/permits/${permitId}`);
      const startTs = Timestamp.fromDate(new Date('2026-12-22T08:00:00Z'));
      const endTs = Timestamp.fromDate(new Date('2026-12-22T16:00:00Z'));
      batch.set(permitRef, {
        id: permitId,
        organizationId: ORG_A,
        permitNumber: `PTW-2026-HW-${permitId}`,
        typeId: 'ptwtype_hw',
        typeCode: 'HW',
        typeNameAr: 'الأعمال الساخنة',
        typeNameFr: 'Travaux à chaud',
        templateId: 'ptwtpl_hw_default',
        templateVersion: 1,
        siteId,
        siteName,
        department: '',
        exactLocation: 'Pipe rack 3',
        workDescription: 'Batch welding test',
        workOrderNumber: '',
        contractor: '',
        requestDate: '2026-12-22',
        requester: { uid: actorUid, name: actorName, roleLabel: 'requester' },
        performingSupervisor: { uid: actorUid, name: actorName, roleLabel: 'performing_supervisor' },
        areaAuthority: { uid: '', name: '', roleLabel: 'area_authority' },
        hseOfficer: { uid: '', name: '', roleLabel: 'hse_officer' },
        permitIssuer: { uid: '', name: '', roleLabel: 'permit_issuer' },
        workers: [],
        plannedStartAt: '2026-12-22T08:00',
        plannedEndAt: '2026-12-22T16:00',
        plannedStartTs: startTs,
        plannedEndTs: endTs,
        activeUntil: endTs,
        status: 'draft',
        statusReason: '',
        requiredApprovalRoles: ['area_authority', 'hse_officer'],
        approvalSteps: [
          { role: 'area_authority', status: 'pending' },
          { role: 'hse_officer', status: 'pending' },
        ],
        requiredStepsCount: 2,
        approvedStepsCount: 0,
        allApprovalsCompleted: false,
        riskCount: 0,
        highestResidualRisk: 'low',
        checklistTotal: 3,
        checklistAnswered: 0,
        checklistComplete: false,
        lotoRequired: false,
        lotoCount: 0,
        lotoVerified: false,
        lotoDeisolated: false,
        extensionCount: 0,
        suspensionCount: 0,
        closureCompleted: false,
        attachmentCount: 0,
        createdBy: actorUid,
        createdByName: actorName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(permitRef, 'approvals', 'area_authority'), {
        id: 'area_authority',
        organizationId: ORG_A,
        permitId,
        role: 'area_authority',
        order: 1,
        status: 'pending',
        assignedUid: '',
        assignedName: '',
        comment: '',
        rejectionReason: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(permitRef, 'auditLogs', `log-${permitId}`), {
        id: `log-${permitId}`,
        organizationId: ORG_A,
        permitId,
        permitNumber: `PTW-2026-HW-${permitId}`,
        action: 'permit.created',
        actorUid,
        actorName,
        previousValue: '',
        newValue: 'draft',
        notes: 'Pipe rack 3',
        createdAt: serverTimestamp(),
      });
      return batch;
    };

    // Manager batch succeeds on any org site
    await assertSucceeds(makeBatch(mgrDb, 'ptw-batch-mgr', MANAGER_UID, 'Manager Alpha', SITE_2, 'Site South').commit());
    // Supervisor 1 batch succeeds on assigned SITE_1
    await assertSucceeds(makeBatch(sup1Db, 'ptw-batch-sup1', SUP_1_UID, 'Ahmed Zitouni', SITE_1, 'Site North').commit());
    // Supervisor 1 batch fails on unassigned SITE_2
    await assertFails(makeBatch(sup1Db, 'ptw-batch-sup1-deny', SUP_1_UID, 'Ahmed Zitouni', SITE_2, 'Site South').commit());
    // Viewer batch fails on all sites
    await assertFails(makeBatch(viewerDb, 'ptw-batch-viewer-deny', viewerUid, 'Viewer Alpha', SITE_1, 'Site North').commit());
  });
});

