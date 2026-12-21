// Synchronized verbatim with firebase-blueprint.json and firestore.rules
export const FIELD_LIMITS = {
  idMax: 128,
  orgNameMin: 2,
  orgNameMax: 120,
  employerNumberMin: 2,
  employerNumberMax: 40,
  wilayaMin: 2,
  wilayaMax: 80,
  displayNameMin: 2,
  displayNameMax: 100,
  emailMax: 160,
  siteNameMin: 2,
  siteNameMax: 100,
  siteTypeMin: 2,
  siteTypeMax: 80,
  siteIdsMax: 50,
  auditSummaryMax: 240,
  // M2 limits
  templateTitleMin: 2,
  templateTitleMax: 120,
  templateDescMax: 300,
  templateCategoryMax: 80,
  sectionTitleMin: 1,
  sectionTitleMax: 120,
  questionTextMin: 2,
  questionTextMax: 300,
  optionsMax: 10,
  optionTextMax: 100,
  subQuestionsMax: 12,
  subQuestionTextMax: 200,
  answerTextMax: 500,
  noteMax: 600,
  assigneeNameMax: 120,
  commentMax: 500,
  photoDataUrlMax: 160000,
  actionTitleMax: 300,
  // M3 limits
  injuredNameMin: 2,
  injuredNameMax: 120,
  ssnMax: 40,
  jobTitleMax: 100,
  circumstancesMin: 5,
  circumstancesMax: 1500,
  takenToMax: 200,
  thirdPartyMax: 200,
  reservationsMax: 800,
  accidentPhotosMax: 4,
  nearMissDescMin: 5,
  nearMissDescMax: 1000,
  isoDateTimeMax: 40,
  // Supervisor managed accounts
  usernameMin: 3,
  usernameMax: 40,
  phoneMax: 30,
  supervisorPasswordMin: 8,
  // PTW (Permit to Work) limits
  ptwPrefixMin: 2,
  ptwPrefixMax: 12,
  ptwTypeCodeMin: 2,
  ptwTypeCodeMax: 10,
  ptwTypeNameMin: 2,
  ptwTypeNameMax: 100,
  ptwDescMax: 1500,
  ptwShortTextMax: 120,
  ptwDepartmentMax: 100,
  ptwLocationMin: 2,
  ptwLocationMax: 200,
  ptwContractorMax: 140,
  ptwWorkOrderMax: 60,
  ptwWorkersMax: 40,
  ptwReasonMax: 600,
  ptwRiskTextMax: 400,
  ptwControlsMax: 800,
  ptwLotoTextMax: 200,
  ptwTemplateSectionsMax: 20,
  ptwTemplateFieldsMax: 80,
  ptwApprovalRolesMax: 6,
  ptwAuditValueMax: 200,
  ptwFileNameMax: 120,
  ptwNoteMax: 600,
} as const;

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const PTW_CODE_PATTERN = /^[A-Z0-9_-]+$/;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const USERNAME_PATTERN = /^[a-z0-9]+(\.[a-z0-9]+)*$/;
export const DATE_ISO_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const ISO_DATETIME_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?$/;

export function isValidId(value: string): boolean {
  return value.length > 0 && value.length <= FIELD_LIMITS.idMax && ID_PATTERN.test(value);
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  const normalized = normalizeEmail(email);
  return normalized.length >= 5 && normalized.length <= FIELD_LIMITS.emailMax && EMAIL_PATTERN.test(normalized);
}

export function clampString(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function generateDocId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '');
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 20)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  return `${cleanPrefix}_${randomPart}`.slice(0, FIELD_LIMITS.idMax);
}

export function toLocalDateISO(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISO(days: number, from: Date = new Date()): string {
  const d = new Date(from);
  d.setDate(d.getDate() + days);
  return toLocalDateISO(d);
}

const ARABIC_TO_LATIN_MAP: Record<string, string> = {
  ا: 'a', أ: 'a', إ: 'i', آ: 'a', ء: '', ؤ: 'o', ئ: 'i', ى: 'a',
  ب: 'b', ت: 't', ة: 'a', ث: 'th', ج: 'j', ح: 'h', خ: 'kh',
  د: 'd', ذ: 'dh', ر: 'r', ز: 'z', س: 's', ش: 'sh', ص: 's',
  ض: 'd', ط: 't', ظ: 'z', ع: 'a', غ: 'gh', ف: 'f', ق: 'q',
  ك: 'k', ل: 'l', م: 'm', ن: 'n', ه: 'h', و: 'w', ي: 'y',
};

export function slugifyUsernamePart(raw: string): string {
  const normalized = raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  let out = '';
  for (const ch of normalized) {
    if (ARABIC_TO_LATIN_MAP[ch] !== undefined) {
      out += ARABIC_TO_LATIN_MAP[ch];
    } else if (/[a-z0-9]/.test(ch)) {
      out += ch;
    }
  }
  return out.replace(/[^a-z0-9]/g, '').slice(0, 16);
}

export function buildBaseUsername(firstName: string, lastName: string): string {
  const f = slugifyUsernamePart(firstName);
  const l = slugifyUsernamePart(lastName);
  if (f && l) return `${f}.${l}`.slice(0, 34);
  const single = f || l || 'sup';
  return single.length >= 3 ? single.slice(0, 34) : `${single}sup`;
}

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, '');
}

export function isValidUsername(value: string): boolean {
  const norm = normalizeUsername(value);
  return (
    norm.length >= FIELD_LIMITS.usernameMin &&
    norm.length <= FIELD_LIMITS.usernameMax &&
    USERNAME_PATTERN.test(norm)
  );
}

export function buildSupervisorAuthEmail(username: string, orgId: string, aliasVersion = 1): string {
  const cleanUser = normalizeUsername(username);
  const cleanOrgDomain = orgId.toLowerCase().replace(/_/g, '-');
  const suffix = aliasVersion > 1 ? `.r${aliasVersion}` : '';
  return `${cleanUser}${suffix}@${cleanOrgDomain}.salama.local`.toLowerCase();
}

export function isSyntheticSupervisorEmail(email?: string | null): boolean {
  if (!email) return false;
  const clean = email.trim().toLowerCase();
  return clean.length >= 10 && clean.length <= FIELD_LIMITS.emailMax && /^[a-z0-9.]+@[a-z0-9_-]+\.salama\.local$/.test(clean);
}

export function generateJoinCode(length = 8): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let code = '';
  for (let i = 0; i < length; i++) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return code;
}

export function getPasswordStrength(password: string): { score: 0 | 1 | 2 | 3 | 4; level: 'weak' | 'fair' | 'strong' } {
  if (!password) return { score: 0, level: 'weak' };
  let score = 0;
  if (password.length >= FIELD_LIMITS.supervisorPasswordMin) score++;
  if (password.length >= 12) score++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++;
  if (/\d/.test(password) && /[^a-zA-Z0-9]/.test(password)) score++;
  else if (/\d/.test(password)) score += 0.5;
  const clamped = Math.min(4, Math.floor(score)) as 0 | 1 | 2 | 3 | 4;
  if (clamped <= 1 || password.length < FIELD_LIMITS.supervisorPasswordMin) {
    return { score: clamped, level: 'weak' };
  }
  if (clamped === 2) return { score: clamped, level: 'fair' };
  return { score: clamped, level: 'strong' };
}
