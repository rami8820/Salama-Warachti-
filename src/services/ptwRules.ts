import type {
  Member,
  Permit,
  PermitChecklistAnswer,
  PermitClosure,
  PtwDirectoryEntry,
  PtwPermitStatus,
  PtwRiskLevel,
  PtwRiskMatrix,
  PtwRole,
  PtwSettings,
} from '../types';

export function timestampToMillis(val: unknown): number | null {
  if (!val) return null;
  if (
    typeof val === 'object' &&
    'toMillis' in val &&
    typeof (val as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (
    typeof val === 'object' &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().getTime();
  }
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
}

export function calculateRiskScore(likelihood: number, severity: number): number {
  const l = Math.max(1, Math.min(5, Math.round(likelihood)));
  const s = Math.max(1, Math.min(5, Math.round(severity)));
  return l * s;
}

export function calculateRiskLevel(score: number, matrix: PtwRiskMatrix): PtwRiskLevel {
  if (score <= matrix.lowMax) return 'low';
  if (score <= matrix.mediumMax) return 'medium';
  if (score <= matrix.highMax) return 'high';
  return 'critical';
}

const RISK_RANK: Record<PtwRiskLevel, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

export function getHighestRiskLevel(levels: PtwRiskLevel[]): PtwRiskLevel {
  let highest: PtwRiskLevel = 'low';
  for (const lvl of levels) {
    if (RISK_RANK[lvl] > RISK_RANK[highest]) highest = lvl;
  }
  return highest;
}

export function getPermitActiveUntilMs(permit: Pick<Permit, 'activeUntil' | 'plannedEndTs' | 'plannedEndAt'>): number | null {
  return (
    timestampToMillis(permit.activeUntil) ??
    timestampToMillis(permit.plannedEndTs) ??
    timestampToMillis(permit.plannedEndAt)
  );
}

/**
 * Returns the effective status considering wall-clock expiry for approved/active/suspended permits.
 */
export function getEffectivePermitStatus(
  permit: Pick<Permit, 'status' | 'activeUntil' | 'plannedEndTs' | 'plannedEndAt'>,
  nowMs = Date.now()
): PtwPermitStatus {
  if (permit.status === 'approved' || permit.status === 'active' || permit.status === 'suspended') {
    const endMs = getPermitActiveUntilMs(permit);
    if (endMs !== null && nowMs >= endMs) {
      return 'expired';
    }
  }
  return permit.status;
}

export function isPermitExpiringSoon(
  permit: Pick<Permit, 'status' | 'activeUntil' | 'plannedEndTs' | 'plannedEndAt'>,
  expiringSoonHours = 2,
  nowMs = Date.now()
): boolean {
  const effective = getEffectivePermitStatus(permit, nowMs);
  if (effective !== 'active' && effective !== 'approved' && effective !== 'suspended') return false;
  const endMs = getPermitActiveUntilMs(permit);
  if (endMs === null) return false;
  const diff = endMs - nowMs;
  return diff > 0 && diff <= expiringSoonHours * 3_600_000;
}

export function getPermitRemainingFormatted(
  permit: Pick<Permit, 'activeUntil' | 'plannedEndTs' | 'plannedEndAt'>,
  nowMs = Date.now()
): { expired: boolean; hours: number; minutes: number } | null {
  const endMs = getPermitActiveUntilMs(permit);
  if (endMs === null) return null;
  const diff = endMs - nowMs;
  const abs = Math.abs(diff);
  const hours = Math.floor(abs / 3_600_000);
  const minutes = Math.floor((abs % 3_600_000) / 60_000);
  return { expired: diff <= 0, hours, minutes };
}

export function formatPermitNumber(params: {
  prefix: string;
  year: number;
  seq: number;
  typeCode: string;
  includeTypeCode: boolean;
}): string {
  const seqStr = String(params.seq).padStart(4, '0');
  const cleanPrefix = (params.prefix || 'PTW').toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const cleanCode = (params.typeCode || 'GEN').toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (params.includeTypeCode) {
    return `${cleanPrefix}-${params.year}-${cleanCode}-${seqStr}`;
  }
  return `${cleanPrefix}-${params.year}-${seqStr}`;
}

export function isChecklistAnswerFilled(answer: PermitChecklistAnswer): boolean {
  const val = answer.value.trim();
  if (!val) return false;
  if (answer.type === 'checkbox') return val === 'true' || val === 'false';
  return true;
}

export function isChecklistComplete(
  requiredFieldIds: string[],
  answersMap: Map<string, PermitChecklistAnswer>
): boolean {
  for (const fieldId of requiredFieldIds) {
    const ans = answersMap.get(fieldId);
    if (!ans || !isChecklistAnswerFilled(ans)) return false;
  }
  return true;
}

export function userHasPtwRole(
  member: Member | null,
  dirEntry: PtwDirectoryEntry | null | undefined,
  settings: PtwSettings | null | undefined,
  role: PtwRole
): boolean {
  if (!member || member.status !== 'active') return false;
  if (member.role === 'manager' && (settings?.managerHasAllRoles ?? true)) return true;
  if (!dirEntry || !dirEntry.active) return false;
  return dirEntry.ptwRoles.includes(role);
}

export function canUserApproveStep(
  member: Member | null,
  dirEntry: PtwDirectoryEntry | null | undefined,
  settings: PtwSettings | null | undefined,
  stepRole: PtwRole
): boolean {
  if (!member || member.status !== 'active' || member.role === 'viewer') return false;
  if (member.role === 'manager') return true;
  return userHasPtwRole(member, dirEntry, settings, stepRole);
}

export function canUserActivatePermit(
  member: Member | null,
  dirEntry: PtwDirectoryEntry | null | undefined,
  settings: PtwSettings | null | undefined
): boolean {
  if (!member || member.status !== 'active' || member.role === 'viewer') return false;
  if (member.role === 'manager') return true;
  return userHasPtwRole(member, dirEntry, settings, 'permit_issuer');
}

export function canUserClosePermit(
  member: Member | null,
  dirEntry: PtwDirectoryEntry | null | undefined,
  settings: PtwSettings | null | undefined
): boolean {
  if (!member || member.status !== 'active' || member.role === 'viewer') return false;
  if (member.role === 'manager') return true;
  return (
    userHasPtwRole(member, dirEntry, settings, 'permit_issuer') ||
    userHasPtwRole(member, dirEntry, settings, 'area_authority') ||
    userHasPtwRole(member, dirEntry, settings, 'hse_officer')
  );
}

export function canUserManageLotoVerification(
  member: Member | null,
  dirEntry: PtwDirectoryEntry | null | undefined,
  settings: PtwSettings | null | undefined
): boolean {
  if (!member || member.status !== 'active' || member.role === 'viewer') return false;
  if (member.role === 'manager') return true;
  return (
    userHasPtwRole(member, dirEntry, settings, 'area_authority') ||
    userHasPtwRole(member, dirEntry, settings, 'maintenance_supervisor') ||
    userHasPtwRole(member, dirEntry, settings, 'permit_issuer')
  );
}

export function canUserDecideExtension(
  member: Member | null,
  dirEntry: PtwDirectoryEntry | null | undefined,
  settings: PtwSettings | null | undefined
): boolean {
  return canUserClosePermit(member, dirEntry, settings);
}

export function areClosureChecksSatisfied(
  checks: Pick<
    PermitClosure,
    | 'workCompleted'
    | 'areaCleared'
    | 'toolsRemoved'
    | 'areaSafe'
    | 'isolationDeisolatedVerified'
    | 'authorityNotified'
  >,
  lotoRequired: boolean
): boolean {
  return (
    checks.workCompleted &&
    checks.areaCleared &&
    checks.toolsRemoved &&
    checks.areaSafe &&
    checks.authorityNotified &&
    (!lotoRequired || checks.isolationDeisolatedVerified)
  );
}

export function toLocalDateTimeInputValue(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function addHoursDateTimeInput(baseIso: string, hours: number): string {
  const d = new Date(baseIso);
  if (Number.isNaN(d.getTime())) return toLocalDateTimeInputValue(new Date(Date.now() + hours * 3_600_000));
  d.setTime(d.getTime() + hours * 3_600_000);
  return toLocalDateTimeInputValue(d);
}
