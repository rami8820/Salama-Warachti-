import type { Locale, QuestionType, SubQuestionTrigger } from '../types';

export interface SeedQuestionDef {
  text: string;
  type: QuestionType;
  critical: boolean;
  photoRequired: boolean;
  options?: string[];
  subQuestions?: Array<{ text: string; trigger: SubQuestionTrigger }>;
}

export interface SeedSectionDef {
  title: string;
  questions: SeedQuestionDef[];
}

export interface SeedTemplateDef {
  title: string;
  category: string;
  description: string;
  sections: SeedSectionDef[];
}

const AR_TEMPLATES: SeedTemplateDef[] = [
  {
    title: 'تفتيش الموقع العام',
    category: 'عام',
    description: 'قائمة فحص يومية للنظافة والترتيب ومعدات الوقاية الفردية والوصول الآمن.',
    sections: [
      {
        title: 'الترتيب والوصول',
        questions: [
          {
            text: 'هل الممرات ومخارج الطوارئ خالية من العوائق؟',
            type: 'yes_no_na',
            critical: true,
            photoRequired: true,
            subQuestions: [
              { text: 'مواد أو معدات تسد الممر؟', trigger: 'no' },
              { text: 'إشارات المخارج غير واضحة؟', trigger: 'no' },
            ],
          },
          {
            text: 'هل الإنارة كافية في مناطق العمل والممرات؟',
            type: 'yes_no_na',
            critical: false,
            photoRequired: false,
          },
        ],
      },
      {
        title: 'معدات الوقاية الفردية',
        questions: [
          {
            text: 'هل يرتدي جميع العمال الخوذة والأحذية والسترات العاكسة؟',
            type: 'yes_no_na',
            critical: true,
            photoRequired: true,
            subQuestions: [
              { text: 'نقص في الخوذ أو الأحذية؟', trigger: 'no' },
              { text: 'معدات تالفة أو غير صالحة؟', trigger: 'no' },
            ],
          },
          {
            text: 'حالة صندوق الإسعافات الأولية بالموقع',
            type: 'single_choice',
            critical: false,
            photoRequired: false,
            options: ['مكتمل ومتاح', 'ينقصه بعض المستلزمات', 'غير متاح'],
          },
        ],
      },
    ],
  },
  {
    title: 'السقالات والعمل على ارتفاع',
    category: 'ارتفاع',
    description: 'فحص سلامة تركيب السقالات، الدرابزين، القواعد، وبطاقات التفتيش.',
    sections: [
      {
        title: 'الهيكل والتثبيت',
        questions: [
          {
            text: 'هل السقالة آمنة وصالحة للاستخدام؟',
            type: 'yes_no_na',
            critical: true,
            photoRequired: true,
            subQuestions: [
              { text: 'درابزين حماية مفقود؟', trigger: 'no' },
              { text: 'قاعدة غير مستقرة أو غير مستوية؟', trigger: 'no' },
              { text: 'عدم وجود بطاقة تفتيش صالحة؟', trigger: 'no' },
            ],
          },
          {
            text: 'هل ألواح المنصة مثبتة وخالية من الشقوق؟',
            type: 'yes_no_na',
            critical: true,
            photoRequired: false,
          },
        ],
      },
      {
        title: 'الحماية من السقوط',
        questions: [
          {
            text: 'هل يستخدم العمال حزام الأمان مربوطاً بنقطة تثبيت معتمدة؟',
            type: 'yes_no_na',
            critical: true,
            photoRequired: true,
          },
        ],
      },
    ],
  },
  {
    title: 'الحفريات والخنادق',
    category: 'حفريات',
    description: 'التحقق من تدعيم الجدران، الحواجز الواقية، والوصول الآمن داخل الحفر.',
    sections: [
      {
        title: 'التدعيم والحواجز',
        questions: [
          {
            text: 'هل جوانب الحفر مدعّمة أو مائلة بزاوية آمنة؟',
            type: 'yes_no_na',
            critical: true,
            photoRequired: true,
            subQuestions: [
              { text: 'تصدعات أو تساقط أتربة؟', trigger: 'no' },
              { text: 'تكديس أتربة قريب جداً من الحافة؟', trigger: 'no' },
            ],
          },
          {
            text: 'هل توجد حواجز وإشارات تحذيرية حول الحفرة؟',
            type: 'yes_no_na',
            critical: true,
            photoRequired: false,
          },
          {
            text: 'العمق التقريبي للحفرة (بالمتر)',
            type: 'number',
            critical: false,
            photoRequired: false,
          },
        ],
      },
    ],
  },
  {
    title: 'الأعمال الكهربائية',
    category: 'كهرباء',
    description: 'فحص اللوحات الكهربائية، الكابلات، التأريض، وقفل المصادر.',
    sections: [
      {
        title: 'اللوحات والكابلات',
        questions: [
          {
            text: 'هل اللوحات الكهربائية مغلقة ومحمية بقاطع تفاضلي؟',
            type: 'yes_no_na',
            critical: true,
            photoRequired: true,
            subQuestions: [
              { text: 'أسلاك مكشوفة أو توصيلات عشوائية؟', trigger: 'no' },
              { text: 'غياب إشارة خطر كهربائي؟', trigger: 'no' },
            ],
          },
          {
            text: 'هل الكابلات مرفوعة أو محمية من الدهس والمياه؟',
            type: 'yes_no_na',
            critical: true,
            photoRequired: false,
          },
        ],
      },
    ],
  },
  {
    title: 'اللحام والأعمال الساخنة',
    category: 'أعمال ساخنة',
    description: 'التحقق من تصريح العمل الساخن، طفايات الحريق، وتخزين الأسطوانات.',
    sections: [
      {
        title: 'الوقاية من الحريق',
        questions: [
          {
            text: 'هل تتوفر طفاية حريق صالحة بالقرب من منطقة اللحام؟',
            type: 'yes_no_na',
            critical: true,
            photoRequired: true,
            subQuestions: [
              { text: 'الطفاية منتهية الصلاحية أو فارغة؟', trigger: 'no' },
              { text: 'مواد قابلة للاشتعال قريبة؟', trigger: 'no' },
            ],
          },
          {
            text: 'هل أسطوانات الغاز مثبتة عمودياً وبعيدة عن مصادر الحرارة؟',
            type: 'yes_no_na',
            critical: true,
            photoRequired: false,
          },
          {
            text: 'رقم تصريح العمل الساخن (إن وجد)',
            type: 'short_text',
            critical: false,
            photoRequired: false,
          },
        ],
      },
    ],
  },
  {
    title: 'الرافعات ومناولة البضائع',
    category: 'رفع ومناولة',
    description: 'فحص ملحقات الرفع، منطقة الإبعاد، وتأهيل السائق والموجّه.',
    sections: [
      {
        title: 'معدات الرفع ومنطقة العمل',
        questions: [
          {
            text: 'هل أحبال وسلاسل الرفع سليمة وعليها بطاقة الحمولة القصوى؟',
            type: 'yes_no_na',
            critical: true,
            photoRequired: true,
            subQuestions: [
              { text: 'تآكل أو قطع في السلك أو الحزام؟', trigger: 'no' },
              { text: 'قفل الأمان في الخطاف تالف؟', trigger: 'no' },
            ],
          },
          {
            text: 'هل منطقة الرفع محجوزة وخالية من الأشخاص أسفل الحمولة؟',
            type: 'yes_no_na',
            critical: true,
            photoRequired: true,
          },
          {
            text: 'هل يتواصل موجّه الحمولة بوضوح مع سائق الرافعة؟',
            type: 'yes_no_na',
            critical: false,
            photoRequired: false,
          },
        ],
      },
    ],
  },
];

const FR_TEMPLATES: SeedTemplateDef[] = [
  {
    title: 'Inspection générale du site',
    category: 'Général',
    description: 'Vérification quotidienne de la propreté, des circulations et des EPI.',
    sections: [
      {
        title: 'Ordre et accès',
        questions: [
          {
            text: 'Les voies de circulation et sorties de secours sont-elles dégagées ?',
            type: 'yes_no_na',
            critical: true,
            photoRequired: true,
            subQuestions: [
              { text: 'Matériaux ou équipements bloquant le passage ?', trigger: 'no' },
              { text: 'Signalisation de sortie peu visible ?', trigger: 'no' },
            ],
          },
          {
            text: "L'éclairage est-il suffisant dans les zones de travail ?",
            type: 'yes_no_na',
            critical: false,
            photoRequired: false,
          },
        ],
      },
      {
        title: 'Équipements de protection individuelle',
        questions: [
          {
            text: 'Tous les travailleurs portent-ils casque, chaussures et gilet haute visibilité ?',
            type: 'yes_no_na',
            critical: true,
            photoRequired: true,
            subQuestions: [
              { text: 'Casques ou chaussures manquants ?', trigger: 'no' },
              { text: 'Équipements endommagés ?', trigger: 'no' },
            ],
          },
          {
            text: 'État de la trousse de premiers secours',
            type: 'single_choice',
            critical: false,
            photoRequired: false,
            options: ['Complète et accessible', 'Éléments manquants', 'Absente'],
          },
        ],
      },
    ],
  },
  {
    title: 'Échafaudages et travail en hauteur',
    category: 'Hauteur',
    description: 'Contrôle des garde-corps, appuis, planchers et étiquettes de conformité.',
    sections: [
      {
        title: 'Structure et stabilité',
        questions: [
          {
            text: "L'échafaudage est-il sûr et conforme ?",
            type: 'yes_no_na',
            critical: true,
            photoRequired: true,
            subQuestions: [
              { text: 'Garde-corps manquant ?', trigger: 'no' },
              { text: 'Base instable ou non calée ?', trigger: 'no' },
              { text: "Étiquette d'inspection absente ?", trigger: 'no' },
            ],
          },
          {
            text: 'Les planchers sont-ils fixés et sans fissures ?',
            type: 'yes_no_na',
            critical: true,
            photoRequired: false,
          },
        ],
      },
      {
        title: 'Protection antichute',
        questions: [
          {
            text: "Les travailleurs portent-ils un harnais attaché à un point d'ancrage ?",
            type: 'yes_no_na',
            critical: true,
            photoRequired: true,
          },
        ],
      },
    ],
  },
  {
    title: 'Excavations et tranchées',
    category: 'Excavation',
    description: 'Vérification du blindage, balisage et distance des déblais.',
    sections: [
      {
        title: 'Blindage et balisage',
        questions: [
          {
            text: 'Les parois sont-elles blindées ou talutées en sécurité ?',
            type: 'yes_no_na',
            critical: true,
            photoRequired: true,
            subQuestions: [
              { text: 'Fissures ou chutes de terre ?', trigger: 'no' },
              { text: 'Déblais trop proches du bord ?', trigger: 'no' },
            ],
          },
          {
            text: 'Des barrières et panneaux entourent-ils la fouille ?',
            type: 'yes_no_na',
            critical: true,
            photoRequired: false,
          },
          {
            text: 'Profondeur approximative (en mètres)',
            type: 'number',
            critical: false,
            photoRequired: false,
          },
        ],
      },
    ],
  },
  {
    title: 'Travaux électriques',
    category: 'Électricité',
    description: 'Contrôle des coffrets, câbles, différentiels et signalisation.',
    sections: [
      {
        title: 'Coffrets et câbles',
        questions: [
          {
            text: 'Les coffrets sont-ils fermés et protégés par différentiel ?',
            type: 'yes_no_na',
            critical: true,
            photoRequired: true,
            subQuestions: [
              { text: 'Câbles dénudés ou branchements improvisés ?', trigger: 'no' },
              { text: 'Signalisation danger électrique absente ?', trigger: 'no' },
            ],
          },
          {
            text: "Les câbles sont-ils protégés du passage et de l'eau ?",
            type: 'yes_no_na',
            critical: true,
            photoRequired: false,
          },
        ],
      },
    ],
  },
  {
    title: 'Soudage et travaux par points chauds',
    category: 'Points chauds',
    description: 'Vérification du permis feu, extincteurs et stockage des bouteilles.',
    sections: [
      {
        title: 'Prévention incendie',
        questions: [
          {
            text: "Un extincteur valide est-il présent près de la zone de soudage ?",
            type: 'yes_no_na',
            critical: true,
            photoRequired: true,
            subQuestions: [
              { text: 'Extincteur expiré ou vide ?', trigger: 'no' },
              { text: 'Matières inflammables à proximité ?', trigger: 'no' },
            ],
          },
          {
            text: 'Les bouteilles de gaz sont-elles arrimées verticalement ?',
            type: 'yes_no_na',
            critical: true,
            photoRequired: false,
          },
          {
            text: 'Numéro de permis de feu (si applicable)',
            type: 'short_text',
            critical: false,
            photoRequired: false,
          },
        ],
      },
    ],
  },
  {
    title: 'Grues et manutention de charges',
    category: 'Levage',
    description: 'Contrôle des élingues, zone interdite et guidage des manœuvres.',
    sections: [
      {
        title: 'Accessoires de levage et zone',
        questions: [
          {
            text: 'Les élingues et chaînes sont-elles conformes avec étiquette CMU ?',
            type: 'yes_no_na',
            critical: true,
            photoRequired: true,
            subQuestions: [
              { text: 'Usure ou coupure détectée ?', trigger: 'no' },
              { text: 'Linguet de sécurité du crochet défectueux ?', trigger: 'no' },
            ],
          },
          {
            text: 'La zone de levage est-elle balisée sans personnel sous la charge ?',
            type: 'yes_no_na',
            critical: true,
            photoRequired: true,
          },
          {
            text: 'Le chef de manœuvre communique-t-il clairement avec le grutier ?',
            type: 'yes_no_na',
            critical: false,
            photoRequired: false,
          },
        ],
      },
    ],
  },
];

export function getSeedTemplates(locale: Locale): SeedTemplateDef[] {
  return locale === 'fr' ? FR_TEMPLATES : AR_TEMPLATES;
}
