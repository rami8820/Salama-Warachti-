export type Locale = 'ar' | 'fr';
export type ThemeMode = 'light' | 'dark';
export type MemberRole = 'manager' | 'supervisor' | 'viewer';
export type SiteStatus = 'active' | 'archived';
export type MemberStatus = 'active' | 'disabled';
export type AccountType = 'standard' | 'supervisor_managed';
export type InviteStatus = 'pending' | 'accepted' | 'revoked';
export type AppTab = 'home' | 'inspections' | 'actions' | 'ptw' | 'reports' | 'more';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  organizationId: string;
  role: MemberRole;
  locale: Locale;
  theme: ThemeMode;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Organization {
  id: string;
  name: string;
  employerNumber: string;
  wilaya: string;
  ownerUid: string;
  seedSitesLoaded: boolean;
  seedTemplatesLoaded?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Member {
  uid: string;
  organizationId: string;
  organizationName?: string;
  email: string;
  displayName: string;
  role: MemberRole;
  siteIds: string[];
  status: MemberStatus;
  accountType?: AccountType;
  username?: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  mustChangePassword?: boolean;
  aliasVersion?: number;
  codeExpiresAt?: unknown;
  lastLoginAt?: unknown;
  previousMemberUid?: string;
  replacedByUid?: string;
  acceptedInviteId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SupervisorDirectoryEntry {
  username: string;
  organizationId: string;
  authEmail: string;
  active: boolean;
  requiresPasswordChange: boolean;
  codeExpiresAt?: unknown;
  updatedAt?: unknown;
}

export interface Invite {
  id: string;
  organizationId: string;
  organizationName: string;
  email: string;
  role: MemberRole;
  siteIds: string[];
  status: InviteStatus;
  invitedByUid: string;
  invitedByName: string;
  acceptedByUid?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Site {
  id: string;
  organizationId: string;
  name: string;
  type: string;
  status: SiteStatus;
  isExample: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// ---------- M2: Templates ----------
export type TemplateStatus = 'active' | 'archived';
export type QuestionType = 'yes_no_na' | 'short_text' | 'number' | 'single_choice';
export type SubQuestionTrigger = 'yes' | 'no' | 'always';
export type YesNoNaValue = 'yes' | 'no' | 'na';

export interface SubQuestion {
  id: string;
  text: string;
  trigger: SubQuestionTrigger;
}

export interface ChecklistTemplate {
  id: string;
  organizationId: string;
  title: string;
  description: string;
  category: string;
  status: TemplateStatus;
  isExample: boolean;
  sectionCount: number;
  questionCount: number;
  siteIds?: string[];
  siteScope?: string[];
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TemplateSection {
  id: string;
  organizationId: string;
  templateId: string;
  title: string;
  order: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TemplateQuestion {
  id: string;
  organizationId: string;
  templateId: string;
  sectionId: string;
  text: string;
  type: QuestionType;
  order: number;
  options: string[];
  photoRequired: boolean;
  critical: boolean;
  subQuestions: SubQuestion[];
  isExample: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// ---------- M2: Inspections ----------
export type InspectionShift = 'morning' | 'evening' | 'night';

export interface Inspection {
  id: string;
  organizationId: string;
  siteId: string;
  siteName: string;
  templateId: string;
  templateTitle: string;
  shift: InspectionShift;
  supervisorUid: string;
  supervisorName: string;
  includedSectionIds: string[];
  totalQuestions: number;
  answeredCount: number;
  yesCount: number;
  noCount: number;
  naCount: number;
  scorePercent: number;
  criticalFailureCount: number;
  actionsCreatedCount: number;
  signaturePhotoId?: string;
  completedAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SubQuestionAnswer {
  id: string;
  text: string;
  value: YesNoNaValue;
}

export interface InspectionAnswer {
  id: string;
  organizationId: string;
  inspectionId: string;
  questionId: string;
  sectionId: string;
  sectionTitle: string;
  questionText: string;
  questionType: QuestionType;
  critical: boolean;
  isAdHoc: boolean;
  value: string; // 'yes' | 'no' | 'na' | text | number string | choice string
  note: string;
  subAnswers: SubQuestionAnswer[];
  photoId?: string;
  actionId?: string;
  createdAt?: unknown;
}

export interface StoredPhoto {
  id: string;
  organizationId: string;
  parentType: 'inspection' | 'action' | 'accident' | 'nearMiss';
  parentId: string;
  kind: 'question' | 'signature' | 'before' | 'after' | 'evidence';
  dataUrl: string;
  sizeBytes: number;
  createdBy: string;
  createdAt?: unknown;
}

// ---------- M2: Actions ----------
export type ActionStatus = 'open' | 'done';

export interface CorrectiveAction {
  id: string;
  organizationId: string;
  siteId: string;
  siteName: string;
  inspectionId: string;
  questionId: string;
  title: string;
  note: string;
  critical: boolean;
  assigneeUid?: string;
  assigneeName: string;
  dueDate: string; // YYYY-MM-DD
  status: ActionStatus;
  beforePhotoId?: string;
  afterPhotoId?: string;
  createdBy: string;
  createdByName: string;
  completedAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ActionComment {
  id: string;
  organizationId: string;
  actionId: string;
  authorUid: string;
  authorName: string;
  text: string;
  createdAt?: unknown;
}

// ---------- M3: Accidents & Near Misses ----------
export type AccidentSeverity = 'no_stoppage' | 'over_24h' | 'death';
export type AccidentCategory =
  | 'fall'
  | 'struck_by_object'
  | 'crushing'
  | 'electrical'
  | 'burn'
  | 'cargo_handling'
  | 'other';
export type AccidentStatus = 'open' | 'declared';

export interface AccidentReport {
  id: string;
  organizationId: string;
  siteId: string;
  siteName: string;
  injuredName: string;
  jobTitle: string;
  occurredAt: string; // ISO datetime string e.g. YYYY-MM-DDTHH:mm
  severity: AccidentSeverity;
  category: AccidentCategory;
  circumstances: string;
  takenTo: string;
  thirdParty: string;
  employerReservations: string;
  photoIds: string[]; // max 4
  status: AccidentStatus;
  declaredAt?: unknown;
  declaredByUid?: string;
  declaredByName?: string;
  createdBy: string;
  createdByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NearMissReport {
  id: string;
  organizationId: string;
  siteId: string;
  siteName: string;
  shift: InspectionShift;
  description: string;
  occurredAt: string; // ISO datetime string e.g. YYYY-MM-DDTHH:mm
  photoId?: string;
  createdBy: string;
  createdByName: string;
  createdAt?: unknown;
}

// ---------- M4: Inspection Schedules ----------
export type ScheduleFrequency = 'daily' | 'weekly';
export type ScheduleStatus = 'active' | 'paused';

export interface InspectionSchedule {
  id: string;
  organizationId: string;
  siteId: string;
  siteName: string;
  templateId: string;
  templateTitle: string;
  frequency: ScheduleFrequency;
  dayOfWeek: number; // 0 = Sun ... 6 = Sat (used for weekly)
  shift: InspectionShift;
  status: ScheduleStatus;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// ---------- Audit Log ----------
export type AuditAction =
  | 'org.created'
  | 'site.created'
  | 'site.updated'
  | 'site.archived'
  | 'site.restored'
  | 'site.seeded'
  | 'member.invited'
  | 'member.updated'
  | 'member.removed'
  | 'invite.revoked'
  | 'invite.accepted'
  | 'template.created'
  | 'template.updated'
  | 'template.duplicated'
  | 'template.archived'
  | 'template.restored'
  | 'template.seeded'
  | 'inspection.created'
  | 'action.updated'
  | 'action.completed'
  | 'accident.created'
  | 'accident.declared'
  | 'near_miss.created'
  | 'schedule.created'
  | 'schedule.updated'
  | 'schedule.paused'
  | 'schedule.restored'
  | 'supervisor.created'
  | 'supervisor.updated'
  | 'supervisor.disabled'
  | 'supervisor.enabled'
  | 'supervisor.code_regenerated'
  | 'supervisor.password_reset';

export type AuditEntityType =
  | 'organization'
  | 'site'
  | 'member'
  | 'invite'
  | 'template'
  | 'inspection'
  | 'action'
  | 'accident'
  | 'nearMiss'
  | 'schedule';

export interface AuditLogEntry {
  id: string;
  organizationId: string;
  actorUid: string;
  actorName: string;
  actorEmail: string;
  action: AuditAction;
  entityType: AuditEntityType;
  entityId: string;
  summary: string;
  createdAt?: unknown;
}

// ---------- In-App Real-Time Notifications ----------
export type NotificationRecipientRole = 'manager' | 'supervisor';

export type NotificationType =
  | 'accident.created'
  | 'near_miss.created'
  | 'inspection.critical_failure'
  | 'action.completed'
  | 'action.assigned'
  | 'supervisor.sites_updated'
  | 'supervisor.disabled'
  | 'ptw.submitted'
  | 'ptw.approved'
  | 'ptw.rejected'
  | 'ptw.returned'
  | 'ptw.activated'
  | 'ptw.suspended'
  | 'ptw.extension_requested'
  | 'ptw.closed';

export type NotificationPriority = 'normal' | 'high';

export type NotificationEntityType =
  | 'inspection'
  | 'action'
  | 'accident'
  | 'nearMiss'
  | 'member'
  | 'permit';

export interface AppNotification {
  id: string;
  organizationId: string;
  recipientRole: NotificationRecipientRole;
  recipientUid?: string;
  type: NotificationType;
  priority: NotificationPriority;
  title: string;
  message: string;
  actorUid: string;
  actorName: string;
  siteId?: string;
  siteName?: string;
  entityType: NotificationEntityType;
  entityId: string;
  read: boolean;
  readAt?: unknown;
  readByUid?: string;
  createdAt?: unknown;
}

// ---------- PTW (Permit to Work) ----------
export type PtwPermitStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'approved'
  | 'active'
  | 'suspended'
  | 'rejected'
  | 'cancelled'
  | 'expired'
  | 'closed';

export type PtwRole =
  | 'requester'
  | 'performing_supervisor'
  | 'area_authority'
  | 'hse_officer'
  | 'maintenance_supervisor'
  | 'permit_issuer';

export type PtwApprovalStatus = 'pending' | 'approved' | 'rejected' | 'returned';

export type PtwChecklistFieldType =
  | 'yes_no'
  | 'checkbox'
  | 'text'
  | 'number'
  | 'date';

export type PtwRiskLevel = 'low' | 'medium' | 'high' | 'critical';

export type PtwAttachmentCategory =
  | 'general'
  | 'risk_assessment'
  | 'checklist'
  | 'loto'
  | 'closure'
  | 'signature';

export type PtwExtensionStatus = 'pending' | 'approved' | 'rejected';

export type PtwAuditAction =
  | 'permit.created'
  | 'permit.updated'
  | 'permit.submitted'
  | 'permit.review_started'
  | 'permit.approval_approved'
  | 'permit.approval_rejected'
  | 'permit.approval_returned'
  | 'permit.approved'
  | 'permit.rejected'
  | 'permit.returned'
  | 'permit.activated'
  | 'permit.suspended'
  | 'permit.resumed'
  | 'permit.extension_requested'
  | 'permit.extension_approved'
  | 'permit.extension_rejected'
  | 'permit.expired'
  | 'permit.closed'
  | 'permit.cancelled'
  | 'permit.risk_saved'
  | 'permit.checklist_saved'
  | 'permit.loto_added'
  | 'permit.loto_verified'
  | 'permit.loto_deisolated'
  | 'permit.attachment_added';

export interface PtwRiskMatrix {
  size: 3 | 4 | 5;
  lowMax: number;
  mediumMax: number;
  highMax: number;
  likelihoodLabelsAr: string[];
  likelihoodLabelsFr: string[];
  severityLabelsAr: string[];
  severityLabelsFr: string[];
}

export interface PtwSettings {
  id: 'default';
  organizationId: string;
  numberPrefix: string; // e.g. 'PTW'
  includeTypeCode: boolean;
  managerHasAllRoles: boolean;
  requireResumeApproval: boolean;
  requireExtensionReassessment: boolean;
  expiringSoonHours: number; // e.g. 2 or 4
  orgLogoDataUrl?: string;
  riskMatrix: PtwRiskMatrix;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface PtwCounter {
  year: number;
  organizationId: string;
  nextSeq: number;
  updatedAt?: unknown;
}

export interface PtwDirectoryEntry {
  uid: string;
  organizationId: string;
  displayName: string;
  jobTitle: string;
  ptwRoles: PtwRole[];
  siteIds: string[];
  active: boolean;
  updatedAt?: unknown;
}

export interface PtwPermitType {
  id: string;
  organizationId: string;
  code: string; // e.g. 'HW', 'CW', 'CS', 'WAH'
  nameAr: string;
  nameFr: string;
  descriptionAr: string;
  descriptionFr: string;
  requiresLotoByDefault: boolean;
  defaultApprovalRoles: PtwRole[];
  defaultValidityHours: number;
  status: 'active' | 'disabled';
  isSystemDefault: boolean;
  order: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PtwTemplateSection {
  id: string;
  titleAr: string;
  titleFr: string;
  order: number;
}

export interface PtwTemplateField {
  id: string;
  sectionId: string;
  labelAr: string;
  labelFr: string;
  type: PtwChecklistFieldType;
  required: boolean;
  critical: boolean;
  helpTextAr: string;
  helpTextFr: string;
  order: number;
}

export interface PtwTemplate {
  id: string;
  organizationId: string;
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
  siteScope: string[]; // ['__all__'] or assigned siteIds
  version: number;
  status: 'active' | 'disabled';
  isExample: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PtwPersonRef {
  uid: string; // empty string if external / unassigned
  name: string;
  roleLabel: string;
}

export interface PtwWorkerRef {
  id: string;
  uid: string; // empty string for contractor/non-account workers
  name: string;
  trade: string;
}

export interface PtwApprovalStepSummary {
  role: PtwRole;
  status: PtwApprovalStatus;
  decidedByUid?: string;
  decidedByName?: string;
  decidedAt?: string;
}

export interface Permit {
  id: string;
  organizationId: string;
  permitNumber: string;
  typeId: string;
  typeCode: string;
  typeNameAr: string;
  typeNameFr: string;
  templateId: string;
  templateVersion: number;
  siteId: string;
  siteName: string;
  department: string;
  exactLocation: string;
  workDescription: string;
  workOrderNumber: string;
  contractor: string;
  requestDate: string; // YYYY-MM-DD
  requester: PtwPersonRef;
  performingSupervisor: PtwPersonRef;
  areaAuthority: PtwPersonRef;
  hseOfficer: PtwPersonRef;
  permitIssuer: PtwPersonRef;
  workers: PtwWorkerRef[];
  plannedStartAt: string; // ISO datetime YYYY-MM-DDTHH:mm
  plannedEndAt: string; // ISO datetime YYYY-MM-DDTHH:mm
  plannedStartTs?: unknown; // Firestore Timestamp
  plannedEndTs?: unknown; // Firestore Timestamp
  activeUntil?: unknown; // Firestore Timestamp (plannedEndTs or extended)
  actualStartAt?: unknown; // Firestore Timestamp
  actualEndAt?: unknown; // Firestore Timestamp
  status: PtwPermitStatus;
  statusReason: string;
  requiredApprovalRoles: PtwRole[];
  approvalSteps: PtwApprovalStepSummary[];
  requiredStepsCount: number;
  approvedStepsCount: number;
  allApprovalsCompleted: boolean;
  riskCount: number;
  highestResidualRisk: PtwRiskLevel;
  checklistTotal: number;
  checklistAnswered: number;
  checklistComplete: boolean;
  lotoRequired: boolean;
  lotoCount: number;
  lotoVerified: boolean;
  lotoDeisolated: boolean;
  extensionCount: number;
  suspensionCount: number;
  closureCompleted: boolean;
  attachmentCount: number;
  createdBy: string;
  createdByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PermitRiskAssessment {
  id: string;
  organizationId: string;
  permitId: string;
  hazard: string;
  consequences: string;
  existingControls: string;
  initialLikelihood: number;
  initialSeverity: number;
  initialScore: number;
  initialLevel: PtwRiskLevel;
  additionalControls: string;
  residualLikelihood: number;
  residualSeverity: number;
  residualScore: number;
  residualLevel: PtwRiskLevel;
  responsiblePerson: string;
  responsibleUid: string;
  attachmentId?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PermitChecklistAnswer {
  id: string; // same as template field id
  organizationId: string;
  permitId: string;
  sectionId: string;
  fieldId: string;
  labelAr: string;
  labelFr: string;
  type: PtwChecklistFieldType;
  required: boolean;
  critical: boolean;
  value: string; // 'yes' | 'no' | 'na' | 'true' | 'false' | text | number | date
  note: string;
  answeredBy: string;
  answeredByName: string;
  updatedAt?: unknown;
}

export interface PermitLotoItem {
  id: string;
  organizationId: string;
  permitId: string;
  energySource: string;
  isolationPoint: string;
  isolationMethod: string;
  lockNumber: string;
  tagNumber: string;
  responsiblePerson: string;
  responsibleUid: string;
  verified: boolean;
  verifiedByUid?: string;
  verifiedByName?: string;
  verifiedNote?: string;
  isolatedAt?: unknown;
  deisolated: boolean;
  deisolationAuthByUid?: string;
  deisolationAuthByName?: string;
  deisolationNote?: string;
  deisolatedAt?: unknown;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PermitApproval {
  id: string; // matches role slug or unique id
  organizationId: string;
  permitId: string;
  role: PtwRole;
  order: number;
  status: PtwApprovalStatus;
  assignedUid: string;
  assignedName: string;
  decidedByUid?: string;
  decidedByName?: string;
  comment: string;
  rejectionReason: string;
  signatureAttachmentId?: string;
  decidedAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PermitExtension {
  id: string;
  organizationId: string;
  permitId: string;
  previousEndAt: string;
  requestedEndAt: string;
  requestedEndTs?: unknown;
  extensionHours: number;
  reason: string;
  conditionsChanged: boolean;
  conditionsNotes: string;
  risksReverified: boolean;
  status: PtwExtensionStatus;
  requestedByUid: string;
  requestedByName: string;
  decidedByUid?: string;
  decidedByName?: string;
  decidedByRole?: PtwRole;
  decisionNote?: string;
  decidedAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PermitSuspension {
  id: string;
  organizationId: string;
  permitId: string;
  reason: string;
  conditions: string;
  requiredActionsBeforeResume: string;
  suspendedByUid: string;
  suspendedByName: string;
  suspendedAt?: unknown;
  resumed: boolean;
  resumeVerificationNote?: string;
  resumedByUid?: string;
  resumedByName?: string;
  resumedAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PermitClosure {
  id: 'final';
  organizationId: string;
  permitId: string;
  workCompleted: boolean;
  areaCleared: boolean;
  toolsRemoved: boolean;
  areaSafe: boolean;
  isolationDeisolatedVerified: boolean;
  authorityNotified: boolean;
  notes: string;
  verifiedByUid: string;
  verifiedByName: string;
  signatureAttachmentId?: string;
  closedAt?: unknown;
  updatedAt?: unknown;
}

export interface PermitAttachment {
  id: string;
  organizationId: string;
  permitId: string;
  category: PtwAttachmentCategory;
  fileName: string;
  mimeType: string;
  dataUrl: string;
  sizeBytes: number;
  note: string;
  createdBy: string;
  createdByName: string;
  createdAt?: unknown;
}

export interface PermitAuditLogEntry {
  id: string;
  organizationId: string;
  permitId: string;
  permitNumber: string;
  action: PtwAuditAction;
  actorUid: string;
  actorName: string;
  previousValue: string;
  newValue: string;
  notes: string;
  createdAt?: unknown;
}
