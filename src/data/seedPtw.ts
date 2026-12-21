import type {
  Locale,
  PtwApprovalStatus,
  PtwAuditAction,
  PtwPermitStatus,
  PtwPermitType,
  PtwRiskLevel,
  PtwRiskMatrix,
  PtwRole,
  PtwSettings,
  PtwTemplate,
  PtwTemplateField,
  PtwTemplateSection,
} from '../types';

export const DEFAULT_PTW_RISK_MATRIX: PtwRiskMatrix = {
  size: 5,
  lowMax: 4,
  mediumMax: 9,
  highMax: 16,
  likelihoodLabelsAr: ['نادر جداً', 'غير محتمل', 'ممكن', 'محتمل', 'شبه مؤكد'],
  likelihoodLabelsFr: ['Très rare', 'Peu probable', 'Possible', 'Probable', 'Quasi certain'],
  severityLabelsAr: ['طفيف', 'محدود', 'متوسط', 'كبير', 'كارثي'],
  severityLabelsFr: ['Négligeable', 'Mineur', 'Modéré', 'Majeur', 'Catastrophique'],
};

export function buildDefaultPtwSettings(orgId: string, updatedBy: string): Omit<PtwSettings, 'updatedAt'> {
  return {
    id: 'default',
    organizationId: orgId,
    numberPrefix: 'PTW',
    includeTypeCode: true,
    managerHasAllRoles: true,
    requireResumeApproval: true,
    requireExtensionReassessment: true,
    expiringSoonHours: 2,
    riskMatrix: { ...DEFAULT_PTW_RISK_MATRIX },
    updatedBy,
  };
}

export const ALL_PTW_ROLES: PtwRole[] = [
  'requester',
  'performing_supervisor',
  'area_authority',
  'hse_officer',
  'maintenance_supervisor',
  'permit_issuer',
];

export const PTW_ROLE_LABELS: Record<PtwRole, { ar: string; fr: string }> = {
  requester: { ar: 'مقدم الطلب', fr: 'Demandeur' },
  performing_supervisor: { ar: 'مشرف التنفيذ', fr: 'Superviseur exécutant' },
  area_authority: { ar: 'مسؤول المنطقة', fr: 'Autorité de zone' },
  hse_officer: { ar: 'مسؤول HSE', fr: 'Responsable HSE' },
  maintenance_supervisor: { ar: 'مشرف الصيانة', fr: 'Superviseur maintenance' },
  permit_issuer: { ar: 'مُصدر التصريح', fr: 'Émetteur du permis' },
};

export const PTW_STATUS_LABELS: Record<PtwPermitStatus, { ar: string; fr: string }> = {
  draft: { ar: 'مسودة', fr: 'Brouillon' },
  submitted: { ar: 'مُرسل', fr: 'Soumis' },
  under_review: { ar: 'قيد المراجعة', fr: 'En révision' },
  approved: { ar: 'معتمد', fr: 'Approuvé' },
  active: { ar: 'نشط', fr: 'Actif' },
  suspended: { ar: 'موقوف مؤقتاً', fr: 'Suspendu' },
  rejected: { ar: 'مرفوض', fr: 'Rejeté' },
  cancelled: { ar: 'ملغى', fr: 'Annulé' },
  expired: { ar: 'منتهي الصلاحية', fr: 'Expiré' },
  closed: { ar: 'مغلق', fr: 'Clôturé' },
};

export const PTW_APPROVAL_STATUS_LABELS: Record<PtwApprovalStatus, { ar: string; fr: string }> = {
  pending: { ar: 'بانتظار القرار', fr: 'En attente' },
  approved: { ar: 'موافق', fr: 'Approuvé' },
  rejected: { ar: 'مرفوض', fr: 'Rejeté' },
  returned: { ar: 'مُعاد للتعديل', fr: 'Retourné' },
};

export const PTW_RISK_LEVEL_LABELS: Record<PtwRiskLevel, { ar: string; fr: string }> = {
  low: { ar: 'منخفض', fr: 'Faible' },
  medium: { ar: 'متوسط', fr: 'Moyen' },
  high: { ar: 'مرتفع', fr: 'Élevé' },
  critical: { ar: 'حرج', fr: 'Critique' },
};

export const PTW_AUDIT_ACTION_LABELS: Record<PtwAuditAction, { ar: string; fr: string }> = {
  'permit.created': { ar: 'إنشاء مسودة تصريح', fr: 'Brouillon créé' },
  'permit.updated': { ar: 'تحديث بيانات التصريح', fr: 'Permis mis à jour' },
  'permit.submitted': { ar: 'إرسال التصريح للموافقة', fr: 'Permis soumis' },
  'permit.review_started': { ar: 'بدء مراجعة التصريح', fr: 'Révision démarrée' },
  'permit.approval_approved': { ar: 'الموافقة على خطوة اعتماد', fr: 'Étape approuvée' },
  'permit.approval_rejected': { ar: 'رفض خطوة اعتماد', fr: 'Étape rejetée' },
  'permit.approval_returned': { ar: 'إعادة التصريح للتعديل', fr: 'Permis retourné' },
  'permit.approved': { ar: 'الاعتماد النهائي للتصريح', fr: 'Permis approuvé' },
  'permit.rejected': { ar: 'رفض التصريح', fr: 'Permis rejeté' },
  'permit.returned': { ar: 'إرجاع التصريح للمسودة', fr: 'Permis retourné en brouillon' },
  'permit.activated': { ar: 'تفعيل التصريح وبدء العمل', fr: 'Permis activé' },
  'permit.suspended': { ar: 'تعليق التصريح مؤقتاً', fr: 'Permis suspendu' },
  'permit.resumed': { ar: 'استئناف التصريح', fr: 'Permis repris' },
  'permit.extension_requested': { ar: 'طلب تمديد الصلاحية', fr: 'Extension demandée' },
  'permit.extension_approved': { ar: 'الموافقة على تمديد الصلاحية', fr: 'Extension approuvée' },
  'permit.extension_rejected': { ar: 'رفض طلب التمديد', fr: 'Extension rejetée' },
  'permit.expired': { ar: 'انتهاء صلاحية التصريح', fr: 'Permis expiré' },
  'permit.closed': { ar: 'إغلاق التصريح والتحقق النهائي', fr: 'Permis clôturé' },
  'permit.cancelled': { ar: 'إلغاء التصريح', fr: 'Permis annulé' },
  'permit.risk_saved': { ar: 'حفظ بند تقييم مخاطر', fr: 'Évaluation des risques enregistrée' },
  'permit.checklist_saved': { ar: 'تحديث قائمة التحقق', fr: 'Liste de contrôle enregistrée' },
  'permit.loto_added': { ar: 'إضافة نقطة عزل LOTO', fr: 'Point LOTO ajouté' },
  'permit.loto_verified': { ar: 'التحقق من العزل LOTO', fr: 'Isolation LOTO vérifiée' },
  'permit.loto_deisolated': { ar: 'إزالة العزل LOTO', fr: 'Désisolation LOTO confirmée' },
  'permit.attachment_added': { ar: 'إرفاق صورة أو توقيع', fr: 'Pièce jointe ajoutée' },
};

export function getPtwRoleLabel(role: PtwRole, locale: Locale): string {
  return PTW_ROLE_LABELS[role]?.[locale] ?? role;
}

export function getPtwStatusLabel(status: PtwPermitStatus, locale: Locale): string {
  return PTW_STATUS_LABELS[status]?.[locale] ?? status;
}

export function getPtwRiskLabel(level: PtwRiskLevel, locale: Locale): string {
  return PTW_RISK_LEVEL_LABELS[level]?.[locale] ?? level;
}

export function getPtwAuditLabel(action: PtwAuditAction, locale: Locale): string {
  return PTW_AUDIT_ACTION_LABELS[action]?.[locale] ?? action;
}

export interface DefaultPtwTypeSeed {
  id: string;
  code: string;
  nameAr: string;
  nameFr: string;
  descriptionAr: string;
  descriptionFr: string;
  requiresLotoByDefault: boolean;
  defaultApprovalRoles: PtwRole[];
  defaultValidityHours: number;
  order: number;
}

export const DEFAULT_PTW_TYPES: DefaultPtwTypeSeed[] = [
  {
    id: 'ptwtype_hw',
    code: 'HW',
    nameAr: 'الأعمال الساخنة',
    nameFr: 'Travaux par points chauds',
    descriptionAr: 'اللحام، القطع باللهب أو الصاروخ، أو أي عمل يُنتج شرراً أو حرارة.',
    descriptionFr: 'Soudage, découpage, meulage ou tout travail générant des étincelles ou de la chaleur.',
    requiresLotoByDefault: false,
    defaultApprovalRoles: ['area_authority', 'hse_officer', 'permit_issuer'],
    defaultValidityHours: 8,
    order: 1,
  },
  {
    id: 'ptwtype_cw',
    code: 'CW',
    nameAr: 'الأعمال الباردة',
    nameFr: 'Travaux à froid',
    descriptionAr: 'الأعمال غير المولّدة للحرارة أو الشرر مع وجود مخاطر تشغيلية.',
    descriptionFr: 'Travaux sans source d’ignition mais présentant des risques opérationnels.',
    requiresLotoByDefault: false,
    defaultApprovalRoles: ['area_authority', 'permit_issuer'],
    defaultValidityHours: 12,
    order: 2,
  },
  {
    id: 'ptwtype_cs',
    code: 'CS',
    nameAr: 'الأماكن المحصورة',
    nameFr: 'Espaces confinés',
    descriptionAr: 'دخول الخزانات، الآبار، الصهاريج، والمجاري ذات التهوية المحدودة.',
    descriptionFr: 'Entrée dans réservoirs, puits, fosses ou enceintes à ventilation limitée.',
    requiresLotoByDefault: true,
    defaultApprovalRoles: ['area_authority', 'hse_officer', 'permit_issuer'],
    defaultValidityHours: 8,
    order: 3,
  },
  {
    id: 'ptwtype_wah',
    code: 'WAH',
    nameAr: 'العمل على ارتفاع',
    nameFr: 'Travaux en hauteur',
    descriptionAr: 'السقالات، السلالم، الأسطح، ومنصات العمل على ارتفاع يتجاوز 1.8 م.',
    descriptionFr: 'Échafaudages, échelles, toitures et plateformes au-delà de 1,8 m.',
    requiresLotoByDefault: false,
    defaultApprovalRoles: ['area_authority', 'hse_officer', 'permit_issuer'],
    defaultValidityHours: 8,
    order: 4,
  },
  {
    id: 'ptwtype_el',
    code: 'EL',
    nameAr: 'الأعمال الكهربائية',
    nameFr: 'Travaux électriques',
    descriptionAr: 'التدخل على اللوحات الكهربائية، الكوابل، أو المحولات.',
    descriptionFr: 'Interventions sur tableaux électriques, câbles ou transformateurs.',
    requiresLotoByDefault: true,
    defaultApprovalRoles: ['maintenance_supervisor', 'hse_officer', 'permit_issuer'],
    defaultValidityHours: 8,
    order: 5,
  },
  {
    id: 'ptwtype_ex',
    code: 'EX',
    nameAr: 'أعمال الحفر',
    nameFr: 'Travaux d’excavation',
    descriptionAr: 'الحفر الآلي أو اليدوي والخنادق مع مخاطر الانهيار أو المرافق المدفونة.',
    descriptionFr: 'Fouilles, tranchées avec risques d’effondrement ou de réseaux enterrés.',
    requiresLotoByDefault: false,
    defaultApprovalRoles: ['area_authority', 'hse_officer', 'permit_issuer'],
    defaultValidityHours: 12,
    order: 6,
  },
  {
    id: 'ptwtype_lf',
    code: 'LF',
    nameAr: 'عمليات الرفع الثقيل',
    nameFr: 'Opérations de levage',
    descriptionAr: 'استخدام الرافعات والأوناش لرفع الحمولات الثقيلة أو الحساسة.',
    descriptionFr: 'Utilisation de grues et engins de levage pour charges lourdes ou critiques.',
    requiresLotoByDefault: false,
    defaultApprovalRoles: ['area_authority', 'hse_officer', 'permit_issuer'],
    defaultValidityHours: 8,
    order: 7,
  },
  {
    id: 'ptwtype_me',
    code: 'ME',
    nameAr: 'الصيانة الميكانيكية',
    nameFr: 'Maintenance mécanique',
    descriptionAr: 'صيانة المعدات الدوّارة، المضخات، الضواغط وخطوط النقل.',
    descriptionFr: 'Maintenance des équipements rotatifs, pompes, compresseurs et convoyeurs.',
    requiresLotoByDefault: true,
    defaultApprovalRoles: ['maintenance_supervisor', 'area_authority', 'permit_issuer'],
    defaultValidityHours: 8,
    order: 8,
  },
  {
    id: 'ptwtype_ch',
    code: 'CH',
    nameAr: 'التعامل مع المواد الكيميائية',
    nameFr: 'Manipulation chimique',
    descriptionAr: 'تفريغ أو نقل أو صيانة أنظمة تحتوي على مواد خطرة أو مسببة للتآكل.',
    descriptionFr: 'Manipulation ou maintenance de systèmes contenant des produits dangereux.',
    requiresLotoByDefault: true,
    defaultApprovalRoles: ['area_authority', 'hse_officer', 'permit_issuer'],
    defaultValidityHours: 8,
    order: 9,
  },
  {
    id: 'ptwtype_lb',
    code: 'LB',
    nameAr: 'فتح خطوط الأنابيب',
    nameFr: 'Ouverture de lignes',
    descriptionAr: 'فك الفلنجات أو فتح خطوط الضغط والمواد الكيميائية أو البخار.',
    descriptionFr: 'Ouverture de brides ou conduites sous pression, vapeur ou produits chimiques.',
    requiresLotoByDefault: true,
    defaultApprovalRoles: ['area_authority', 'hse_officer', 'permit_issuer'],
    defaultValidityHours: 8,
    order: 10,
  },
  {
    id: 'ptwtype_pt',
    code: 'PT',
    nameAr: 'اختبارات الضغط',
    nameFr: 'Essais de pression',
    descriptionAr: 'الاختبار الهيدروستاتيكي أو الهوائي للأنابيب والأوعية المضغوطة.',
    descriptionFr: 'Essais hydrostatiques ou pneumatiques des tuyauteries et réservoirs.',
    requiresLotoByDefault: true,
    defaultApprovalRoles: ['area_authority', 'hse_officer', 'permit_issuer'],
    defaultValidityHours: 8,
    order: 11,
  },
  {
    id: 'ptwtype_rd',
    code: 'RD',
    nameAr: 'الأعمال الإشعاعية',
    nameFr: 'Travaux radiologiques',
    descriptionAr: 'التصوير الصناعي بالأشعة أو التعامل مع مصادر مشعة.',
    descriptionFr: 'Radiographie industrielle ou manipulation de sources radioactives.',
    requiresLotoByDefault: false,
    defaultApprovalRoles: ['area_authority', 'hse_officer', 'permit_issuer'],
    defaultValidityHours: 6,
    order: 12,
  },
  {
    id: 'ptwtype_dm',
    code: 'DM',
    nameAr: 'أعمال الهدم والإزالة',
    nameFr: 'Travaux de démolition',
    descriptionAr: 'هدم الهياكل أو الجدران أو المنشآت المعدنية مع تأمين المحيط.',
    descriptionFr: 'Démolition de structures ou bâtiments avec sécurisation du périmètre.',
    requiresLotoByDefault: true,
    defaultApprovalRoles: ['area_authority', 'hse_officer', 'permit_issuer'],
    defaultValidityHours: 12,
    order: 13,
  },
];

export function buildDefaultPtwTypeDocs(orgId: string, createdBy: string): Omit<PtwPermitType, 'createdAt' | 'updatedAt'>[] {
  return DEFAULT_PTW_TYPES.map((item) => ({
    ...item,
    organizationId: orgId,
    status: 'active',
    isSystemDefault: true,
    createdBy,
  }));
}

interface FieldSpec {
  id: string;
  ar: string;
  fr: string;
  type?: PtwTemplateField['type'];
  critical?: boolean;
  helpAr?: string;
  helpFr?: string;
}

function makeTemplate(params: {
  id: string;
  orgId: string;
  typeId: string;
  titleAr: string;
  titleFr: string;
  instructionsAr: string;
  instructionsFr: string;
  requiresLoto: boolean;
  roles: PtwRole[];
  createdBy: string;
  sections: Array<{ id: string; titleAr: string; titleFr: string; fields: FieldSpec[] }>;
}): Omit<PtwTemplate, 'createdAt' | 'updatedAt'> {
  const sections: PtwTemplateSection[] = [];
  const fields: PtwTemplateField[] = [];
  params.sections.forEach((sec, sIdx) => {
    sections.push({
      id: sec.id,
      titleAr: sec.titleAr,
      titleFr: sec.titleFr,
      order: sIdx + 1,
    });
    sec.fields.forEach((f, fIdx) => {
      fields.push({
        id: f.id,
        sectionId: sec.id,
        labelAr: f.ar,
        labelFr: f.fr,
        type: f.type ?? 'yes_no',
        required: true,
        critical: Boolean(f.critical),
        helpTextAr: f.helpAr ?? '',
        helpTextFr: f.helpFr ?? '',
        order: fIdx + 1,
      });
    });
  });

  return {
    id: params.id,
    organizationId: params.orgId,
    typeId: params.typeId,
    titleAr: params.titleAr,
    titleFr: params.titleFr,
    instructionsAr: params.instructionsAr,
    instructionsFr: params.instructionsFr,
    sections,
    fields,
    requiredApprovalRoles: params.roles,
    requiresLoto: params.requiresLoto,
    siteIds: [],
    siteScope: ['__all__'],
    version: 1,
    status: 'active',
    isExample: true,
    createdBy: params.createdBy,
  };
}

export function buildDefaultPtwTemplates(
  orgId: string,
  createdBy: string
): Omit<PtwTemplate, 'createdAt' | 'updatedAt'>[] {
  return [
    makeTemplate({
      id: 'ptwtpl_hw_default',
      orgId,
      typeId: 'ptwtype_hw',
      titleAr: 'قائمة تحقق الأعمال الساخنة القياسية',
      titleFr: 'Liste de contrôle travaux à chaud',
      instructionsAr: 'تحقق من إزالة المواد القابلة للاشتعال وتوفر مراقب الحريق وطفايات الإطفاء قبل بدء العمل.',
      instructionsFr: 'Vérifier l’éloignement des matières inflammables, le surveillant feu et les extincteurs avant de commencer.',
      requiresLoto: false,
      roles: ['area_authority', 'hse_officer', 'permit_issuer'],
      createdBy,
      sections: [
        {
          id: 'sec_hw_prep',
          titleAr: 'تأمين موقع العمل',
          titleFr: 'Préparation de la zone',
          fields: [
            { id: 'hw_f1', ar: 'إزالة جميع المواد القابلة للاشتعال ضمن نطاق 10 أمتار أو تغطيتها ببطانية حريق', fr: 'Matières inflammables retirées dans un rayon de 10 m ou protégées', critical: true },
            { id: 'hw_f2', ar: 'إجراء قياس غازات (LEL = 0%) قبل البدء في المناطق الحساسة', fr: 'Test d’atmosphère réalisé (LIE = 0 %) en zone sensible', critical: true },
            { id: 'hw_f3', ar: 'إغلاق المصارف والفتحات الأرضية القريبة من منطقة الشرر', fr: 'Égouts et ouvertures au sol obturés' },
          ],
        },
        {
          id: 'sec_hw_fire',
          titleAr: 'معدات الإطفاء ومراقبة الحريق',
          titleFr: 'Moyens incendie et surveillance',
          fields: [
            { id: 'hw_f4', ar: 'طفايات الحريق المناسبة متوفرة ومفحوصة بالقرب من نقطة العمل', fr: 'Extincteurs adaptés présents et vérifiés', critical: true },
            { id: 'hw_f5', ar: 'تعيين مراقب حريق أثناء العمل ولمدة 30 دقيقة بعد الانتهاء', fr: 'Surveillant feu désigné pendant et 30 min après les travaux', critical: true },
            { id: 'hw_f6', ar: 'معدات اللحام والأسطوانات مفحوصة ومؤمّنة بوضع رأسي', fr: 'Équipements de soudage et bouteilles vérifiés et arrimés' },
            { id: 'hw_f7', ar: 'اسم مراقب الحريق المعتمد', fr: 'Nom du surveillant feu', type: 'text' },
          ],
        },
      ],
    }),
    makeTemplate({
      id: 'ptwtpl_cs_default',
      orgId,
      typeId: 'ptwtype_cs',
      titleAr: 'قائمة تحقق دخول الأماكن المحصورة',
      titleFr: 'Liste de contrôle espace confiné',
      instructionsAr: 'لا يُسمح بالدخول دون عزل كامل LOTO، وتهوية مستمرة، وقياس غازات موثّق، وخطة إنقاذ جاهزة.',
      instructionsFr: 'Aucune entrée sans isolation LOTO, ventilation continue, test gaz documenté et plan de sauvetage.',
      requiresLoto: true,
      roles: ['area_authority', 'hse_officer', 'permit_issuer'],
      createdBy,
      sections: [
        {
          id: 'sec_cs_atm',
          titleAr: 'العزل وجودة الهواء',
          titleFr: 'Isolation et atmosphère',
          fields: [
            { id: 'cs_f1', ar: 'تم تنفيذ جميع نقاط العزل LOTO والتحقق من خلوها من الطاقة', fr: 'Toutes les isolations LOTO réalisées et vérifiées', critical: true },
            { id: 'cs_f2', ar: 'نسبة الأكسجين بين 19.5% و 23.5%', fr: 'Taux d’oxygène compris entre 19,5 % et 23,5 %', critical: true },
            { id: 'cs_f3', ar: 'قراءة نسبة الأكسجين O2 (%)', fr: 'Lecture O2 (%)', type: 'number', critical: true },
            { id: 'cs_f4', ar: 'التهوية الميكانيكية المستمرة تعمل بشكل سليم', fr: 'Ventilation mécanique continue opérationnelle', critical: true },
          ],
        },
        {
          id: 'sec_cs_rescue',
          titleAr: 'المراقبة وخطة الإنقاذ',
          titleFr: 'Surveillance et sauvetage',
          fields: [
            { id: 'cs_f5', ar: 'وجود مراقب خارجي دائم عند الفتحة وسجل دخول/خروج للعمال', fr: 'Surveillant permanent à l’entrée et registre d’accès', critical: true },
            { id: 'cs_f6', ar: 'معدات الإنقاذ والحامل الثلاثي والاتصال اللاسلكي جاهزة', fr: 'Équipements de sauvetage, trépied et radio prêts', critical: true },
          ],
        },
      ],
    }),
    makeTemplate({
      id: 'ptwtpl_wah_default',
      orgId,
      typeId: 'ptwtype_wah',
      titleAr: 'قائمة تحقق العمل على ارتفاع',
      titleFr: 'Liste de contrôle travaux en hauteur',
      instructionsAr: 'تحقق من السقالات وأحزمة الأمان ونقاط التثبيت قبل الصعود.',
      instructionsFr: 'Vérifier les échafaudages, harnais et points d’ancrage avant l’accès.',
      requiresLoto: false,
      roles: ['area_authority', 'hse_officer', 'permit_issuer'],
      createdBy,
      sections: [
        {
          id: 'sec_wah_main',
          titleAr: 'الحماية من السقوط',
          titleFr: 'Protection contre les chutes',
          fields: [
            { id: 'wah_f1', ar: 'السقالة أو المنصة مفحوصة وموسومة بالبطاقة الخضراء الآمنة', fr: 'Échafaudage ou plateforme inspecté et validé', critical: true },
            { id: 'wah_f2', ar: 'العمال يرتدون حزام أمان كامل مفحوص ومربوط بنقطة تثبيت معتمدة', fr: 'Harnais complet porté et attaché à un point d’ancrage certifié', critical: true },
            { id: 'wah_f3', ar: 'المنطقة أسفل العمل مطوّقة ومحمية من سقوط الأدوات', fr: 'Zone inférieure balisée contre les chutes d’objets', critical: true },
            { id: 'wah_f4', ar: 'الارتفاع التقريبي للعمل (بالمتر)', fr: 'Hauteur approximative (m)', type: 'number' },
          ],
        },
      ],
    }),
    makeTemplate({
      id: 'ptwtpl_el_default',
      orgId,
      typeId: 'ptwtype_el',
      titleAr: 'قائمة تحقق الأعمال الكهربائية',
      titleFr: 'Liste de contrôle travaux électriques',
      instructionsAr: 'تطبيق إجراءات الفصل، الإغلاق، التأكد من انعدام الجهد (VAT)، والتأريض.',
      instructionsFr: 'Appliquer la consignation, vérification d’absence de tension (VAT) et mise à la terre.',
      requiresLoto: true,
      roles: ['maintenance_supervisor', 'hse_officer', 'permit_issuer'],
      createdBy,
      sections: [
        {
          id: 'sec_el_main',
          titleAr: 'الفصل الكهربائي والتأمين',
          titleFr: 'Consignation électrique',
          fields: [
            { id: 'el_f1', ar: 'فصل المصدر الكهربائي وتركيب الأقفال والبطاقات LOTO', fr: 'Source coupée et cadenas/étiquettes LOTO posés', critical: true },
            { id: 'el_f2', ar: 'إجراء اختبار انعدام الجهد (VAT) بجهاز مفحوص', fr: 'Vérification d’absence de tension (VAT) effectuée', critical: true },
            { id: 'el_f3', ar: 'تأريض وقصر الدائرة عند اللزوم وارتداء مهمات الوقاية العازلة', fr: 'Mise à la terre effectuée et EPI isolants portés', critical: true },
            { id: 'el_f4', ar: 'العاملون مؤهلون كهربائياً للتدخل المطلوب', fr: 'Intervenants habilités électriquement' },
          ],
        },
      ],
    }),
    makeTemplate({
      id: 'ptwtpl_ex_default',
      orgId,
      typeId: 'ptwtype_ex',
      titleAr: 'قائمة تحقق أعمال الحفر',
      titleFr: 'Liste de contrôle excavation',
      instructionsAr: 'تأكد من تحديد جميع المرافق المدفونة (كهرباء، غاز، مياه) ودعم جوانب الحفر.',
      instructionsFr: 'Identifier tous les réseaux enterrés et blinder les parois de la fouille.',
      requiresLoto: false,
      roles: ['area_authority', 'hse_officer', 'permit_issuer'],
      createdBy,
      sections: [
        {
          id: 'sec_ex_main',
          titleAr: 'فحص الموقع والمرافق',
          titleFr: 'Zone et réseaux enterrés',
          fields: [
            { id: 'ex_f1', ar: 'مراجعة مخططات المرافق المدفونة والمسح الميداني قبل الحفر', fr: 'Plans des réseaux enterrés consultés et repérés', critical: true },
            { id: 'ex_f2', ar: 'تأمين جوانب الحفر بالتدعيم أو الميل الآمن', fr: 'Parois blindées ou talutées selon la profondeur', critical: true },
            { id: 'ex_f3', ar: 'وضع حواجز وإشارات تحذيرية ومخارج وصول آمنة', fr: 'Barrières, signalisation et accès sécurisés en place' },
            { id: 'ex_f4', ar: 'عمق الحفر المخطط (بالمتر)', fr: 'Profondeur prévue (m)', type: 'number' },
          ],
        },
      ],
    }),
    makeTemplate({
      id: 'ptwtpl_lf_default',
      orgId,
      typeId: 'ptwtype_lf',
      titleAr: 'قائمة تحقق عمليات الرفع الثقيل',
      titleFr: 'Liste de contrôle levage',
      instructionsAr: 'لا تبدأ الرفع قبل اعتماد خطة الرفع وتفريغ مسار الحمولة بالكامل.',
      instructionsFr: 'Valider le plan de levage et dégager toute la zone sous la charge.',
      requiresLoto: false,
      roles: ['area_authority', 'hse_officer', 'permit_issuer'],
      createdBy,
      sections: [
        {
          id: 'sec_lf_main',
          titleAr: 'جاهزية الرافعة والحمولة',
          titleFr: 'Grue et charge',
          fields: [
            { id: 'lf_f1', ar: 'شهادات فحص الرافعة وملحقات الرفع (السلاسل والأحزمة) سارية', fr: 'Certificats de la grue et élingues valides', critical: true },
            { id: 'lf_f2', ar: 'تأكيد وزن الحمولة وقدرة الرافعة عند نصف القطر المطلوب', fr: 'Poids de la charge vérifié par rapport à l’abaque', critical: true },
            { id: 'lf_f3', ar: 'إخلاء وتطويق المنطقة أسفل الحمولة وتعيين مؤشر معتمد', fr: 'Zone sous charge balisée et élingueur désigné', critical: true },
            { id: 'lf_f4', ar: 'وزن الحمولة التقريبي (طن)', fr: 'Poids approximatif (tonnes)', type: 'number' },
          ],
        },
      ],
    }),
    ...([
      ['ptwtype_cw', 'CW', 'قائمة تحقق الأعمال الباردة', 'Liste de contrôle travaux à froid', false, ['area_authority', 'permit_issuer'] as PtwRole[]],
      ['ptwtype_me', 'ME', 'قائمة تحقق الصيانة الميكانيكية', 'Liste de contrôle maintenance mécanique', true, ['maintenance_supervisor', 'area_authority', 'permit_issuer'] as PtwRole[]],
      ['ptwtype_ch', 'CH', 'قائمة تحقق المواد الكيميائية', 'Liste de contrôle manipulation chimique', true, ['area_authority', 'hse_officer', 'permit_issuer'] as PtwRole[]],
      ['ptwtype_lb', 'LB', 'قائمة تحقق فتح خطوط الأنابيب', 'Liste de contrôle ouverture de lignes', true, ['area_authority', 'hse_officer', 'permit_issuer'] as PtwRole[]],
      ['ptwtype_pt', 'PT', 'قائمة تحقق اختبارات الضغط', 'Liste de contrôle essais de pression', true, ['area_authority', 'hse_officer', 'permit_issuer'] as PtwRole[]],
      ['ptwtype_rd', 'RD', 'قائمة تحقق الأعمال الإشعاعية', 'Liste de contrôle travaux radiologiques', false, ['area_authority', 'hse_officer', 'permit_issuer'] as PtwRole[]],
      ['ptwtype_dm', 'DM', 'قائمة تحقق أعمال الهدم', 'Liste de contrôle démolition', true, ['area_authority', 'hse_officer', 'permit_issuer'] as PtwRole[]],
    ] as const).map(([typeId, code, titleAr, titleFr, requiresLoto, roles]) =>
      makeTemplate({
        id: `ptwtpl_${code.toLowerCase()}_default`,
        orgId,
        typeId,
        titleAr,
        titleFr,
        instructionsAr: 'تحقق من جاهزية الموقع وتدابير التحكم ومهمات الوقاية الشخصية قبل مباشرة العمل.',
        instructionsFr: 'Vérifier la préparation du site, les mesures de contrôle et les EPI avant démarrage.',
        requiresLoto,
        roles,
        createdBy,
        sections: [
          {
            id: `sec_${code.toLowerCase()}_gen`,
            titleAr: 'التحقق الأساسي للسلامة',
            titleFr: 'Vérifications de base',
            fields: [
              { id: `${code.toLowerCase()}_f1`, ar: 'المنطقة معزولة ومطوّقة بعلامات التحذير المناسبة', fr: 'Zone isolée et balisée correctement', critical: true },
              { id: `${code.toLowerCase()}_f2`, ar: 'مهمات الوقاية الشخصية المطلوبة متوفرة ومرتداة من الجميع', fr: 'EPI requis disponibles et portés par l’équipe', critical: true },
              { id: `${code.toLowerCase()}_f3`, ar: 'جميع العدد والمعدات مفحوصة وصالحة للاستخدام الآمن', fr: 'Outils et équipements vérifiés et sûrs' },
              ...(requiresLoto
                ? [{ id: `${code.toLowerCase()}_f4`, ar: 'تم التحقق من عزل مصادر الطاقة الخطرة (LOTO)', fr: 'Isolement des énergies dangereuses (LOTO) vérifié', critical: true }]
                : []),
            ],
          },
        ],
      })
    ),
  ];
}
