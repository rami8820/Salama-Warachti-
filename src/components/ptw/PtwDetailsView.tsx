import { useCallback, useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  History,
  Lock,
  PauseCircle,
  PlayCircle,
  Plus,
  Printer,
  Send,
  ShieldAlert,
  Trash2,
  Unlock,
  XCircle,
} from 'lucide-react';
import {
  DEFAULT_PTW_RISK_MATRIX,
  PTW_APPROVAL_STATUS_LABELS,
  getPtwAuditLabel,
  getPtwRoleLabel,
} from '../../data/seedPtw';
import { useApp } from '../../context/AppContext';
import { formatDateTime } from '../../i18n/translations';
import { getFriendlyErrorMessage } from '../../lib/firebase';
import { compressImageFile } from '../../lib/imageUtils';
import {
  calculateRiskLevel,
  calculateRiskScore,
  canUserActivatePermit,
  canUserApproveStep,
  canUserClosePermit,
  canUserDecideExtension,
  canUserManageLotoVerification,
  getEffectivePermitStatus,
} from '../../services/ptwRules';
import {
  activatePermit,
  addPermitAttachment,
  addPermitLoto,
  cancelPermit,
  closePermit,
  decidePermitApproval,
  decidePermitExtension,
  deisolatePermitLotoItem,
  deletePermitRisk,
  loadPermitDetails,
  markPermitExpired,
  requestPermitExtension,
  resumePermit,
  savePermitChecklistAnswers,
  savePermitRisk,
  submitPermit,
  suspendPermit,
  verifyPermitLotoItem,
  type PermitFullDetails,
} from '../../services/ptwService';
import type {
  PermitApproval,
  PermitExtension,
  PtwAttachmentCategory,
  PtwDirectoryEntry,
  PtwSettings,
  PtwTemplate,
} from '../../types';
import { PtwRiskBadge, PtwStatusBadge } from './PtwBadges';
import {
  ApprovalDecisionModal,
  ClosureModal,
  ExtensionDecisionModal,
  ExtensionRequestModal,
  ReasonModal,
} from './PtwModals';

type DetailTab = 'overview' | 'risks' | 'checklist' | 'loto' | 'approvals' | 'lifecycle' | 'attachments' | 'audit';

export function PtwDetailsView({
  permitId,
  templates,
  directory,
  settings,
  onBack,
  onEditDraft,
  onChanged,
}: {
  permitId: string;
  templates: PtwTemplate[];
  directory: PtwDirectoryEntry[];
  settings: PtwSettings | null;
  onBack: () => void;
  onEditDraft: (permit: PermitFullDetails['permit']) => void;
  onChanged: () => void;
}) {
  const { organization, member, locale, notify } = useApp();
  const ar = locale === 'ar';
  const BackIcon = ar ? ChevronRight : ChevronLeft;
  const matrix = settings?.riskMatrix ?? DEFAULT_PTW_RISK_MATRIX;

  const [details, setDetails] = useState<PermitFullDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<DetailTab>('overview');
  const [busy, setBusy] = useState(false);

  // Modals
  const [approvingStep, setApprovingStep] = useState<PermitApproval | null>(null);
  const [suspendOpen, setSuspendOpen] = useState(false);
  const [resumeOpen, setResumeOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [extReqOpen, setExtReqOpen] = useState(false);
  const [extDecide, setExtDecide] = useState<PermitExtension | null>(null);
  const [closureOpen, setClosureOpen] = useState(false);

  // Risk form
  const [riskHazard, setRiskHazard] = useState('');
  const [riskConseq, setRiskConseq] = useState('');
  const [riskExistCtrl, setRiskExistCtrl] = useState('');
  const [riskAddCtrl, setRiskAddCtrl] = useState('');
  const [initL, setInitL] = useState(3);
  const [initS, setInitS] = useState(3);
  const [resL, setResL] = useState(2);
  const [resS, setResS] = useState(2);
  const [riskResp, setRiskResp] = useState(member?.displayName ?? '');

  // Checklist draft values
  const [clValues, setClValues] = useState<Record<string, { value: string; note: string }>>({});

  // LOTO form
  const [lotoEnergy, setLotoEnergy] = useState('');
  const [lotoPoint, setLotoPoint] = useState('');
  const [lotoMethod, setLotoMethod] = useState('');
  const [lotoLock, setLotoLock] = useState('');
  const [lotoTag, setLotoTag] = useState('');
  const [lotoResp, setLotoResp] = useState(member?.displayName ?? '');

  // Attachment category
  const [attCategory, setAttCategory] = useState<PtwAttachmentCategory>('general');
  const [attNote, setAttNote] = useState('');

  const reload = useCallback(async () => {
    if (!organization) return;
    setLoading(true);
    try {
      const data = await loadPermitDetails(organization.id, permitId);
      setDetails(data);
      if (data) {
        const map: Record<string, { value: string; note: string }> = {};
        for (const a of data.checklistAnswers) {
          map[a.fieldId] = { value: a.value, note: a.note };
        }
        setClValues(map);
      }
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setLoading(false);
    }
  }, [locale, notify, organization, permitId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  if (loading && !details) {
    return (
      <div className="space-y-3">
        <div className="h-16 animate-pulse rounded-2xl bg-[#e6ecea] dark:bg-[#172023]" />
        <div className="h-48 animate-pulse rounded-2xl bg-[#e6ecea] dark:bg-[#172023]" />
      </div>
    );
  }

  if (!details || !organization || !member) {
    return (
      <div className="space-y-4">
        <button type="button" onClick={onBack} className="min-h-[44px] rounded-xl border border-[#d6dedc] bg-white px-4 text-sm font-semibold">
          {ar ? 'رجوع' : 'Retour'}
        </button>
        <p className="text-sm text-[#546469]">{ar ? 'تعذر تحميل تفاصيل التصريح.' : 'Permis introuvable.'}</p>
      </div>
    );
  }

  const { permit, risks, loto, approvals, extensions, suspensions, closure, attachments, auditLogs } = details;
  const effStatus = getEffectivePermitStatus(permit);
  const myDir = directory.find((d) => d.uid === member.uid);
  const isViewer = member.role === 'viewer';
  const isManager = member.role === 'manager';
  const isCreator = permit.createdBy === member.uid;

  const tpl = templates.find((x) => x.id === permit.templateId);
  const canEditDraft = !isViewer && permit.status === 'draft' && (isManager || isCreator);
  const canEditRisks = !isViewer && ['draft', 'under_review', 'active', 'suspended'].includes(permit.status);
  const canEditChecklist = !isViewer && ['draft', 'under_review'].includes(permit.status);
  const canAddLoto = !isViewer && ['draft', 'submitted', 'under_review', 'approved'].includes(permit.status);
  const canVerifyLoto = canUserManageLotoVerification(member, myDir, settings);
  const canActivate = permit.status === 'approved' && effStatus !== 'expired' && canUserActivatePermit(member, myDir, settings);
  const canSuspend = permit.status === 'active' && effStatus !== 'expired' && !isViewer;
  const canResume = permit.status === 'suspended' && effStatus !== 'expired' && canUserActivatePermit(member, myDir, settings);
  const canReqExt = ['active', 'expired'].includes(effStatus) && !isViewer;
  const canDecideExt = canUserDecideExtension(member, myDir, settings);
  const canClose = ['active', 'suspended', 'expired'].includes(effStatus) && canUserClosePermit(member, myDir, settings);
  const canCancel = ['draft', 'submitted', 'under_review', 'approved'].includes(permit.status) && ((permit.status === 'draft' && isCreator) || canUserActivatePermit(member, myDir, settings));
  const canMarkExpired = effStatus === 'expired' && permit.status !== 'expired' && !isViewer;

  const runAction = async (fn: () => Promise<void>, successMsg: string) => {
    setBusy(true);
    try {
      await fn();
      notify('success', successMsg);
      await reload();
      onChanged();
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRisk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (riskHazard.trim().length < 2) return;
    await runAction(async () => {
      await savePermitRisk({
        orgId: organization.id,
        actor: member,
        permit,
        matrix,
        allRisks: risks,
        hazard: riskHazard,
        consequences: riskConseq,
        existingControls: riskExistCtrl,
        initialLikelihood: initL,
        initialSeverity: initS,
        additionalControls: riskAddCtrl,
        residualLikelihood: resL,
        residualSeverity: resS,
        responsiblePerson: riskResp,
        responsibleUid: member.uid,
      });
      setRiskHazard('');
      setRiskConseq('');
      setRiskExistCtrl('');
      setRiskAddCtrl('');
    }, ar ? 'تم حفظ تقييم المخاطر.' : 'Risque enregistré.');
  };

  const handleSaveChecklist = async () => {
    if (!tpl) return;
    const answers = tpl.fields.map((f) => ({
      fieldId: f.id,
      value: clValues[f.id]?.value ?? '',
      note: clValues[f.id]?.note ?? '',
    }));
    await runAction(
      () => savePermitChecklistAnswers({ orgId: organization.id, actor: member, permit, template: tpl, answers }),
      ar ? 'تم حفظ قائمة التحقق.' : 'Liste de contrôle enregistrée.'
    );
  };

  const handleAddLoto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lotoEnergy.trim().length < 2 || lotoPoint.trim().length < 2) return;
    await runAction(async () => {
      await addPermitLoto({
        orgId: organization.id,
        actor: member,
        permit,
        existingItems: loto,
        energySource: lotoEnergy,
        isolationPoint: lotoPoint,
        isolationMethod: lotoMethod || (ar ? 'إغلاق وقفل' : 'Verrouillage'),
        lockNumber: lotoLock,
        tagNumber: lotoTag,
        responsiblePerson: lotoResp || member.displayName,
        responsibleUid: member.uid,
      });
      setLotoEnergy('');
      setLotoPoint('');
      setLotoMethod('');
      setLotoLock('');
      setLotoTag('');
    }, ar ? 'تمت إضافة نقطة العزل LOTO.' : 'Point LOTO ajouté.');
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const comp = await compressImageFile(file);
      await addPermitAttachment({
        orgId: organization.id,
        actor: member,
        permit,
        category: attCategory,
        fileName: file.name,
        mimeType: 'image/jpeg',
        dataUrl: comp.dataUrl,
        note: attNote,
      });
      setAttNote('');
      notify('success', ar ? 'تم رفع المرفق بنجاح.' : 'Pièce jointe ajoutée.');
      await reload();
      onChanged();
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{ id: DetailTab; label: string }> = [
    { id: 'overview', label: ar ? 'الملخص' : 'Aperçu' },
    { id: 'risks', label: `${ar ? 'المخاطر' : 'Risques'} (${risks.length})` },
    { id: 'checklist', label: `${ar ? 'قائمة التحقق' : 'Contrôle'} (${permit.checklistAnswered}/${permit.checklistTotal})` },
    { id: 'loto', label: `LOTO (${loto.length})` },
    { id: 'approvals', label: `${ar ? 'الموافقات' : 'Approb.'} (${permit.approvedStepsCount}/${permit.requiredStepsCount})` },
    { id: 'lifecycle', label: ar ? 'التمديد والإغلاق' : 'Vie/Clôture' },
    { id: 'attachments', label: `${ar ? 'المرفقات' : 'Fichiers'} (${attachments.length})` },
    { id: 'audit', label: `${ar ? 'التدقيق' : 'Audit'} (${auditLogs.length})` },
  ];

  const sigById = new Map(attachments.map((a) => [a.id, a.dataUrl]));
  const initScorePreview = calculateRiskScore(initL, initS);
  const resScorePreview = calculateRiskScore(resL, resS);

  return (
    <div className="space-y-4">
      {/* Header bar (hidden on print) */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            aria-label={ar ? 'رجوع' : 'Retour'}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#d6dedc] bg-white hover:bg-[#ecf0ee] dark:border-[#273438] dark:bg-[#172023]"
          >
            <BackIcon className="h-5 w-5" aria-hidden="true" />
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 dir="ltr" className="font-mono text-lg font-bold text-[#0f4c5c] dark:text-[#66bccf]">
                {permit.permitNumber}
              </h2>
              <PtwStatusBadge status={effStatus} locale={locale} />
              <PtwRiskBadge level={permit.highestResidualRisk} locale={locale} />
            </div>
            <p className="text-xs text-[#546469] dark:text-[#95a6ab]">
              {ar ? permit.typeNameAr : permit.typeNameFr} · {permit.siteName}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#d6dedc] bg-white px-3.5 text-sm font-semibold hover:bg-[#f4f6f5] dark:border-[#324247] dark:bg-[#172023]"
        >
          <Printer className="h-4 w-4" aria-hidden="true" />
          <span>{ar ? 'طباعة / PDF' : 'Imprimer / PDF'}</span>
        </button>
      </div>

      {/* Primary lifecycle action bar */}
      <div className="no-print flex flex-wrap gap-2">
        {canEditDraft && (
          <>
            <button
              type="button"
              onClick={() => onEditDraft(permit)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#d6dedc] bg-white px-3.5 text-xs font-bold dark:border-[#324247] dark:bg-[#172023]"
            >
              <Edit3 className="h-4 w-4" aria-hidden="true" />
              <span>{ar ? 'تعديل المسودة' : 'Modifier'}</span>
            </button>
            <button
              type="button"
              disabled={busy || permit.riskCount < 1 || !permit.checklistComplete}
              onClick={() => {
                void runAction(
                  () => submitPermit({ orgId: organization.id, actor: member, permit, approvals }),
                  ar ? 'تم إرسال التصريح للمراجعة والاعتماد.' : 'Permis soumis pour approbation.'
                );
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#0f4c5c] px-4 text-xs font-bold text-white disabled:opacity-50 dark:bg-[#3f93a6] dark:text-[#0f1517]"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>{ar ? 'إرسال للموافقة' : 'Soumettre'}</span>
            </button>
          </>
        )}
        {canActivate && (
          <button
            type="button"
            disabled={busy || (permit.lotoRequired && !permit.lotoVerified)}
            onClick={() => {
              void runAction(
                () => activatePermit({ orgId: organization.id, actor: member, permit }),
                ar ? 'تم تفعيل التصريح وبدء العمل.' : 'Permis activé.'
              );
            }}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white disabled:opacity-50"
          >
            <PlayCircle className="h-4 w-4" aria-hidden="true" />
            <span>{ar ? 'تفعيل التصريح' : 'Activer'}</span>
          </button>
        )}
        {canSuspend && (
          <button
            type="button"
            onClick={() => setSuspendOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-orange-600 px-4 text-xs font-bold text-white"
          >
            <PauseCircle className="h-4 w-4" aria-hidden="true" />
            <span>{ar ? 'تعليق مؤقت' : 'Suspendre'}</span>
          </button>
        )}
        {canResume && (
          <button
            type="button"
            onClick={() => setResumeOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white"
          >
            <PlayCircle className="h-4 w-4" aria-hidden="true" />
            <span>{ar ? 'استئناف العمل' : 'Reprendre'}</span>
          </button>
        )}
        {canReqExt && (
          <button
            type="button"
            onClick={() => setExtReqOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#0f4c5c] bg-white px-3.5 text-xs font-bold text-[#0f4c5c] dark:border-[#66bccf] dark:bg-[#172023] dark:text-[#66bccf]"
          >
            <Clock className="h-4 w-4" aria-hidden="true" />
            <span>{ar ? 'طلب تمديد' : 'Prolonger'}</span>
          </button>
        )}
        {canClose && (
          <button
            type="button"
            onClick={() => setClosureOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#0f4c5c] px-4 text-xs font-bold text-white dark:bg-[#3f93a6] dark:text-[#0f1517]"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>{ar ? 'إغلاق التصريح' : 'Clôturer'}</span>
          </button>
        )}
        {canMarkExpired && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              void runAction(
                () => markPermitExpired({ orgId: organization.id, actor: member, permit }),
                ar ? 'تم تحديث الحالة إلى منتهي الصلاحية.' : 'Statut mis à jour : expiré.'
              );
            }}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-400 bg-rose-50 px-3.5 text-xs font-bold text-rose-800"
          >
            <Clock className="h-4 w-4" aria-hidden="true" />
            <span>{ar ? 'تثبيت انتهاء الصلاحية' : 'Marquer expiré'}</span>
          </button>
        )}
        {canCancel && (
          <button
            type="button"
            onClick={() => setCancelOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-red-300 bg-white px-3.5 text-xs font-bold text-red-700 dark:border-red-900 dark:bg-[#172023] dark:text-red-300"
          >
            <XCircle className="h-4 w-4" aria-hidden="true" />
            <span>{ar ? 'إلغاء' : 'Annuler'}</span>
          </button>
        )}
      </div>

      {/* Submission checklist reminder */}
      {permit.status === 'draft' && (permit.riskCount < 1 || !permit.checklistComplete) && (
        <div className="no-print rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
          {ar
            ? `لإرسال التصريح للموافقة: يجب إضافة بند واحد على الأقل في تقييم المخاطر (${permit.riskCount}) وإكمال جميع بنود قائمة التحقق الإلزامية (${permit.checklistAnswered}/${permit.checklistTotal}).`
            : `Avant soumission : ajoutez au moins 1 risque (${permit.riskCount}) et complétez la liste obligatoire (${permit.checklistAnswered}/${permit.checklistTotal}).`}
        </div>
      )}

      {/* Status reason banner */}
      {permit.statusReason && (
        <div className="no-print rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-900 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200">
          {ar ? 'السبب المسجّل: ' : 'Motif : '} {permit.statusReason}
        </div>
      )}

      {/* Sub-navigation tabs (screen only) */}
      <div className="no-print flex gap-1.5 overflow-x-auto pb-1">
        {tabs.map((tb) => (
          <button
            key={tb.id}
            type="button"
            onClick={() => setTab(tb.id)}
            className={`min-h-[42px] shrink-0 whitespace-nowrap rounded-xl px-3.5 text-xs font-bold transition-colors ${
              tab === tb.id
                ? 'bg-[#0f4c5c] text-white dark:bg-[#3f93a6] dark:text-[#0f1517]'
                : 'border border-[#d6dedc] bg-white text-[#546469] dark:border-[#273438] dark:bg-[#172023] dark:text-[#95a6ab]'
            }`}
          >
            {tb.label}
          </button>
        ))}
      </div>

      {/* Screen Tabs */}
      <div className="no-print">
        {tab === 'overview' && (
          <section className="grid grid-cols-1 gap-4 rounded-2xl border border-[#d6dedc] bg-white p-5 dark:border-[#273438] dark:bg-[#172023] sm:grid-cols-2">
            <div>
              <p className="text-xs text-[#546469] dark:text-[#95a6ab]">{ar ? 'المكان الدقيق' : 'Emplacement'}</p>
              <p className="text-sm font-bold">{permit.exactLocation}</p>
            </div>
            <div>
              <p className="text-xs text-[#546469] dark:text-[#95a6ab]">{ar ? 'القسم / أمر العمل' : 'Département / OT'}</p>
              <p className="text-sm font-semibold">{permit.department || '—'} · <span dir="ltr" className="font-mono">{permit.workOrderNumber || '—'}</span></p>
            </div>
            <div className="sm:col-span-2">
              <p className="text-xs text-[#546469] dark:text-[#95a6ab]">{ar ? 'وصف العمل' : 'Description'}</p>
              <p className="mt-0.5 text-sm leading-relaxed">{permit.workDescription}</p>
            </div>
            <div>
              <p className="text-xs text-[#546469] dark:text-[#95a6ab]">{ar ? 'المدة المخططة' : 'Période prévue'}</p>
              <p dir="ltr" className="font-mono text-xs font-semibold tabular-nums">
                {formatDateTime(permit.plannedStartAt, locale)} → {formatDateTime(permit.plannedEndAt, locale)}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#546469] dark:text-[#95a6ab]">{ar ? 'المقاول' : 'Sous-traitant'}</p>
              <p className="text-sm font-semibold">{permit.contractor || '—'}</p>
            </div>
            <div>
              <p className="text-xs text-[#546469] dark:text-[#95a6ab]">{ar ? 'الأشخاص المعنيون' : 'Responsables'}</p>
              <ul className="mt-1 space-y-1 text-xs">
                <li><strong>{ar ? 'مقدم الطلب:' : 'Demandeur :'}</strong> {permit.requester.name || '—'}</li>
                <li><strong>{ar ? 'مشرف التنفيذ:' : 'Superviseur :'}</strong> {permit.performingSupervisor.name || '—'}</li>
                <li><strong>{ar ? 'مسؤول المنطقة:' : 'Autorité zone :'}</strong> {permit.areaAuthority.name || '—'}</li>
                <li><strong>{ar ? 'مسؤول HSE:' : 'HSE :'}</strong> {permit.hseOfficer.name || '—'}</li>
                <li><strong>{ar ? 'مُصدر التصريح:' : 'Émetteur :'}</strong> {permit.permitIssuer.name || '—'}</li>
              </ul>
            </div>
            <div>
              <p className="text-xs text-[#546469] dark:text-[#95a6ab]">{ar ? 'العمال المشاركون' : 'Travailleurs'} ({permit.workers.length})</p>
              {permit.workers.length === 0 ? (
                <p className="mt-1 text-xs text-[#546469]">—</p>
              ) : (
                <ul className="mt-1 space-y-1 text-xs">
                  {permit.workers.map((w) => (
                    <li key={w.id}>{w.name}{w.trade ? ` (${w.trade})` : ''}</li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        )}

        {tab === 'risks' && (
          <div className="space-y-4">
            {canEditRisks && (
              <form onSubmit={(e) => { void handleSaveRisk(e); }} className="space-y-3 rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023]">
                <h3 className="flex items-center gap-2 text-sm font-bold">
                  <ShieldAlert className="h-4 w-4 text-[#0f4c5c] dark:text-[#66bccf]" aria-hidden="true" />
                  {ar ? 'إضافة بند تقييم مخاطر' : 'Ajouter un risque'}
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input required value={riskHazard} onChange={(e) => setRiskHazard(e.target.value)} placeholder={ar ? 'الخطر المحتمل *' : 'Danger identifié *'} className="min-h-[44px] rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]" />
                  <input value={riskConseq} onChange={(e) => setRiskConseq(e.target.value)} placeholder={ar ? 'العواقب المحتملة' : 'Conséquences'} className="min-h-[44px] rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]" />
                  <textarea rows={2} value={riskExistCtrl} onChange={(e) => setRiskExistCtrl(e.target.value)} placeholder={ar ? 'تدابير التحكم الحالية' : 'Contrôles existants'} className="rounded-xl border border-[#d6dedc] bg-[#f9fbfa] p-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]" />
                  <textarea rows={2} value={riskAddCtrl} onChange={(e) => setRiskAddCtrl(e.target.value)} placeholder={ar ? 'تدابير التحكم الإضافية المطلوبة' : 'Contrôles additionnels'} className="rounded-xl border border-[#d6dedc] bg-[#f9fbfa] p-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]" />
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <label className="text-xs font-semibold">
                    {ar ? 'الاحتمال الأولي' : 'Prob. initiale'}
                    <select value={initL} onChange={(e) => setInitL(Number(e.target.value))} className="mt-1 min-h-[42px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-2 text-sm dark:border-[#324247] dark:bg-[#0f1517]">
                      {Array.from({ length: matrix.size }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </label>
                  <label className="text-xs font-semibold">
                    {ar ? 'الشدة الأولية' : 'Gravité initiale'}
                    <select value={initS} onChange={(e) => setInitS(Number(e.target.value))} className="mt-1 min-h-[42px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-2 text-sm dark:border-[#324247] dark:bg-[#0f1517]">
                      {Array.from({ length: matrix.size }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </label>
                  <label className="text-xs font-semibold">
                    {ar ? 'الاحتمال المتبقي' : 'Prob. résiduelle'}
                    <select value={resL} onChange={(e) => setResL(Number(e.target.value))} className="mt-1 min-h-[42px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-2 text-sm dark:border-[#324247] dark:bg-[#0f1517]">
                      {Array.from({ length: matrix.size }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </label>
                  <label className="text-xs font-semibold">
                    {ar ? 'الشدة المتبقية' : 'Gravité résiduelle'}
                    <select value={resS} onChange={(e) => setResS(Number(e.target.value))} className="mt-1 min-h-[42px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-2 text-sm dark:border-[#324247] dark:bg-[#0f1517]">
                      {Array.from({ length: matrix.size }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </label>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span>{ar ? 'الأولي:' : 'Initial :'} <strong className="font-mono">{initScorePreview}</strong></span>
                    <PtwRiskBadge level={calculateRiskLevel(initScorePreview, matrix)} locale={locale} />
                    <span className="ms-2">{ar ? 'المتبقي:' : 'Résiduel :'} <strong className="font-mono">{resScorePreview}</strong></span>
                    <PtwRiskBadge level={calculateRiskLevel(resScorePreview, matrix)} locale={locale} />
                  </div>
                  <input value={riskResp} onChange={(e) => setRiskResp(e.target.value)} placeholder={ar ? 'المسؤول عن التنفيذ' : 'Responsable'} className="min-h-[40px] rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-xs dark:border-[#324247] dark:bg-[#0f1517]" />
                  <button type="submit" disabled={busy} className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#0f4c5c] px-4 font-bold text-white disabled:opacity-50 dark:bg-[#3f93a6] dark:text-[#0f1517]">
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>{ar ? 'حفظ البند' : 'Ajouter'}</span>
                  </button>
                </div>
              </form>
            )}
            <div className="space-y-2.5">
              {risks.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-[#c7d2cf] bg-white p-6 text-center text-sm text-[#546469] dark:border-[#2e3d42] dark:bg-[#172023]">
                  {ar ? 'لا توجد بنود تقييم مخاطر بعد.' : 'Aucun risque enregistré.'}
                </p>
              ) : risks.map((r) => (
                <div key={r.id} className="space-y-2 rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023]">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold">{r.hazard}</p>
                      {r.consequences && <p className="text-xs text-[#546469] dark:text-[#95a6ab]">{r.consequences}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      <PtwRiskBadge level={r.initialLevel} locale={locale} />
                      <span className="text-xs text-[#546469]">→</span>
                      <PtwRiskBadge level={r.residualLevel} locale={locale} />
                      {permit.status === 'draft' && !isViewer && (
                        <button
                          type="button"
                          onClick={() => {
                            void runAction(
                              () => deletePermitRisk({ orgId: organization.id, permit, riskId: r.id, remainingRisks: risks.filter((x) => x.id !== r.id) }),
                              ar ? 'تم حذف بند المخاطر.' : 'Risque supprimé.'
                            );
                          }}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                  {(r.existingControls || r.additionalControls) && (
                    <p className="text-xs text-[#546469] dark:text-[#b4c2c6]">
                      {r.existingControls && <span><strong>{ar ? 'حالي: ' : 'Existant : '}</strong>{r.existingControls} · </span>}
                      {r.additionalControls && <span><strong>{ar ? 'إضافي: ' : 'Additionnel : '}</strong>{r.additionalControls}</span>}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'checklist' && (
          <div className="space-y-4 rounded-2xl border border-[#d6dedc] bg-white p-5 dark:border-[#273438] dark:bg-[#172023]">
            {!tpl ? (
              <p className="text-sm text-[#546469]">{ar ? 'لم يُعثر على القالب المرتبط بهذا التصريح.' : 'Modèle associé introuvable.'}</p>
            ) : (
              <>
                {(ar ? tpl.instructionsAr : tpl.instructionsFr) && (
                  <div className="rounded-xl bg-[#eef5f7] p-3 text-xs font-medium text-[#0f4c5c] dark:bg-[#14252b] dark:text-[#b6dce4]">
                    {ar ? tpl.instructionsAr : tpl.instructionsFr}
                  </div>
                )}
                {tpl.sections.map((sec) => (
                  <div key={sec.id} className="space-y-3">
                    <h3 className="border-b border-[#e3eae8] pb-1.5 text-sm font-bold dark:border-[#243237]">
                      {ar ? sec.titleAr : sec.titleFr}
                    </h3>
                    {tpl.fields.filter((f) => f.sectionId === sec.id).map((field) => {
                      const val = clValues[field.id]?.value ?? '';
                      const note = clValues[field.id]?.note ?? '';
                      return (
                        <div key={field.id} className="space-y-2 rounded-xl border border-[#e3eae8] p-3 dark:border-[#243237]">
                          <p className="text-sm font-medium">
                            {ar ? field.labelAr : field.labelFr}
                            {field.required && <span className="ms-1 text-red-600">*</span>}
                            {field.critical && (
                              <span className="ms-2 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-800 dark:bg-red-950/60 dark:text-red-300">
                                {ar ? 'حرج' : 'Critique'}
                              </span>
                            )}
                          </p>
                          {field.type === 'yes_no' ? (
                            <div className="flex flex-wrap gap-2">
                              {[
                                { v: 'yes', l: ar ? 'نعم' : 'Oui' },
                                { v: 'no', l: ar ? 'لا' : 'Non' },
                                { v: 'na', l: ar ? 'غير منطبق' : 'N/A' },
                              ].map((opt) => (
                                <button
                                  key={opt.v}
                                  type="button"
                                  disabled={!canEditChecklist}
                                  onClick={() => setClValues((prev) => ({ ...prev, [field.id]: { value: opt.v, note } }))}
                                  className={`min-h-[40px] rounded-xl border px-4 text-xs font-bold ${
                                    val === opt.v
                                      ? opt.v === 'no' ? 'border-red-600 bg-red-50 text-red-800' : 'border-[#0f4c5c] bg-[#0f4c5c] text-white dark:bg-[#3f93a6] dark:text-[#0f1517]'
                                      : 'border-[#d6dedc] text-[#546469] dark:border-[#324247]'
                                  }`}
                                >
                                  {opt.l}
                                </button>
                              ))}
                            </div>
                          ) : field.type === 'checkbox' ? (
                            <label className="flex items-center gap-2 text-xs font-semibold">
                              <input
                                type="checkbox"
                                disabled={!canEditChecklist}
                                checked={val === 'true'}
                                onChange={(e) => setClValues((prev) => ({ ...prev, [field.id]: { value: e.target.checked ? 'true' : 'false', note } }))}
                                className="h-5 w-5 accent-[#0f4c5c]"
                              />
                              <span>{ar ? 'تم التحقق' : 'Vérifié'}</span>
                            </label>
                          ) : (
                            <input
                              type={field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : 'text'}
                              disabled={!canEditChecklist}
                              value={val}
                              onChange={(e) => setClValues((prev) => ({ ...prev, [field.id]: { value: e.target.value, note } }))}
                              className="min-h-[42px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                            />
                          )}
                          <input
                            type="text"
                            disabled={!canEditChecklist}
                            value={note}
                            onChange={(e) => setClValues((prev) => ({ ...prev, [field.id]: { value: val, note: e.target.value } }))}
                            placeholder={ar ? 'ملاحظة (اختياري)...' : 'Note (optionnelle)...'}
                            className="min-h-[36px] w-full rounded-lg border border-[#e3eae8] bg-transparent px-2.5 text-xs dark:border-[#243237]"
                          />
                        </div>
                      );
                    })}
                  </div>
                ))}
                {canEditChecklist && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => { void handleSaveChecklist(); }}
                    className="min-h-[48px] w-full rounded-xl bg-[#0f4c5c] text-sm font-bold text-white disabled:opacity-50 dark:bg-[#3f93a6] dark:text-[#0f1517]"
                  >
                    {busy ? '...' : (ar ? 'حفظ إجابات قائمة التحقق' : 'Enregistrer la liste de contrôle')}
                  </button>
                )}
              </>
            )}
          </div>
        )}

        {tab === 'loto' && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#d6dedc] bg-white p-4 text-xs font-semibold dark:border-[#273438] dark:bg-[#172023]">
              {permit.lotoRequired
                ? ar ? 'العزل LOTO إلزامي لهذا التصريح: يجب التحقق من جميع النقاط قبل التفعيل وإزالتها قبل الإغلاق.' : 'LOTO requis : vérifiez tous les points avant activation et désisolez avant clôture.'
                : ar ? 'العزل LOTO غير إلزامي لهذا التصريح، لكن يمكنك إضافة نقاط عزل عند الحاجة.' : 'LOTO optionnel pour ce permis.'}
            </div>
            {canAddLoto && (
              <form onSubmit={(e) => { void handleAddLoto(e); }} className="grid grid-cols-1 gap-3 rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023] sm:grid-cols-2">
                <input required value={lotoEnergy} onChange={(e) => setLotoEnergy(e.target.value)} placeholder={ar ? 'مصدر الطاقة (كهرباء، بخار، ضغط) *' : 'Source d’énergie *'} className="min-h-[44px] rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]" />
                <input required value={lotoPoint} onChange={(e) => setLotoPoint(e.target.value)} placeholder={ar ? 'نقطة العزل *' : 'Point d’isolation *'} className="min-h-[44px] rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]" />
                <input value={lotoMethod} onChange={(e) => setLotoMethod(e.target.value)} placeholder={ar ? 'طريقة العزل' : 'Méthode d’isolation'} className="min-h-[44px] rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]" />
                <div className="grid grid-cols-2 gap-2">
                  <input value={lotoLock} onChange={(e) => setLotoLock(e.target.value)} placeholder={ar ? 'رقم القفل' : 'N° cadenas'} className="min-h-[44px] rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]" />
                  <input value={lotoTag} onChange={(e) => setLotoTag(e.target.value)} placeholder={ar ? 'رقم البطاقة' : 'N° étiquette'} className="min-h-[44px] rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]" />
                </div>
                <input value={lotoResp} onChange={(e) => setLotoResp(e.target.value)} placeholder={ar ? 'المسؤول عن العزل *' : 'Responsable *'} className="min-h-[44px] rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]" />
                <button type="submit" disabled={busy} className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#0f4c5c] text-sm font-bold text-white disabled:opacity-50 dark:bg-[#3f93a6] dark:text-[#0f1517]">
                  <Lock className="h-4 w-4" aria-hidden="true" />
                  <span>{ar ? 'إضافة نقطة عزل' : 'Ajouter point LOTO'}</span>
                </button>
              </form>
            )}
            <div className="space-y-2.5">
              {loto.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-[#c7d2cf] bg-white p-6 text-center text-sm text-[#546469] dark:border-[#2e3d42] dark:bg-[#172023]">
                  {ar ? 'لا توجد نقاط عزل مسجّلة.' : 'Aucun point LOTO enregistré.'}
                </p>
              ) : loto.map((item) => (
                <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023]">
                  <div className="space-y-0.5 text-sm">
                    <p className="font-bold">{item.energySource} — {item.isolationPoint}</p>
                    <p className="text-xs text-[#546469] dark:text-[#95a6ab]">
                      {item.isolationMethod} · {ar ? 'قفل:' : 'Cadenas:'} {item.lockNumber || '—'} · {ar ? 'بطاقة:' : 'Étiquette:'} {item.tagNumber || '—'} · {item.responsiblePerson}
                    </p>
                    <p className="text-[11px] font-semibold">
                      {item.deisolated
                        ? <span className="text-[#0f4c5c] dark:text-[#66bccf]">{ar ? `تمت إزالة العزل بواسطة ${item.deisolationAuthByName}` : `Désisolé par ${item.deisolationAuthByName}`}</span>
                        : item.verified
                        ? <span className="text-emerald-700 dark:text-emerald-300">{ar ? `تم التحقق بواسطة ${item.verifiedByName}` : `Vérifié par ${item.verifiedByName}`}</span>
                        : <span className="text-amber-700 dark:text-amber-300">{ar ? 'بانتظار التحقق' : 'En attente de vérification'}</span>}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {!item.verified && canVerifyLoto && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          void runAction(
                            () => verifyPermitLotoItem({ orgId: organization.id, actor: member, permit, item, allItems: loto, note: '' }),
                            ar ? 'تم توثيق التحقق من العزل.' : 'Isolation vérifiée.'
                          );
                        }}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-xs font-bold text-white"
                      >
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{ar ? 'تأكيد العزل' : 'Vérifier'}</span>
                      </button>
                    )}
                    {item.verified && !item.deisolated && canVerifyLoto && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          void runAction(
                            () => deisolatePermitLotoItem({ orgId: organization.id, actor: member, permit, item, allItems: loto, note: '' }),
                            ar ? 'تم توثيق إزالة العزل.' : 'Désisolation confirmée.'
                          );
                        }}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0f4c5c] px-3 text-xs font-bold text-white dark:bg-[#3f93a6] dark:text-[#0f1517]"
                      >
                        <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{ar ? 'إزالة العزل' : 'Désisoler'}</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'approvals' && (
          <div className="space-y-2.5">
            {approvals.map((step) => {
              const canDecide =
                step.status === 'pending' &&
                (permit.status === 'submitted' || permit.status === 'under_review') &&
                canUserApproveStep(member, myDir, settings, step.role);
              const sigUrl = step.signatureAttachmentId ? sigById.get(step.signatureAttachmentId) : undefined;
              return (
                <div key={step.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023]">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#546469]">#{step.order}</span>
                      <span className="text-sm font-bold">{getPtwRoleLabel(step.role, locale)}</span>
                      <span className="rounded-lg border border-[#d6dedc] px-2 py-0.5 text-[11px] font-bold dark:border-[#324247]">
                        {PTW_APPROVAL_STATUS_LABELS[step.status][locale]}
                      </span>
                    </div>
                    {step.decidedByName && (
                      <p className="text-xs text-[#546469] dark:text-[#95a6ab]">
                        {step.decidedByName} · {formatDateTime(step.decidedAt, locale)}
                      </p>
                    )}
                    {step.rejectionReason && <p className="text-xs font-semibold text-red-700">{step.rejectionReason}</p>}
                    {step.comment && <p className="text-xs text-[#546469]">{step.comment}</p>}
                    {sigUrl && <img src={sigUrl} alt="signature" className="mt-1 h-12 rounded border border-[#d6dedc] bg-white" />}
                  </div>
                  {canDecide && (
                    <button
                      type="button"
                      onClick={() => setApprovingStep(step)}
                      className="min-h-[44px] rounded-xl bg-[#0f4c5c] px-4 text-xs font-bold text-white dark:bg-[#3f93a6] dark:text-[#0f1517]"
                    >
                      {ar ? 'اتخاذ قرار' : 'Décider'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {tab === 'lifecycle' && (
          <div className="space-y-4">
            <section className="space-y-2.5 rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023]">
              <h3 className="text-sm font-bold">{ar ? 'طلبات التمديد' : 'Extensions'} ({extensions.length})</h3>
              {extensions.length === 0 ? <p className="text-xs text-[#546469]">—</p> : extensions.map((ext) => (
                <div key={ext.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e3eae8] p-3 text-xs dark:border-[#243237]">
                  <div>
                    <p dir="ltr" className="font-mono font-bold">{ext.previousEndAt} → {ext.requestedEndAt} ({ext.extensionHours}h)</p>
                    <p>{ext.reason}</p>
                    <p className="text-[#546469]">{ext.requestedByName} · {ext.status}</p>
                  </div>
                  {ext.status === 'pending' && canDecideExt && (
                    <button type="button" onClick={() => setExtDecide(ext)} className="min-h-[38px] rounded-xl bg-[#0f4c5c] px-3 font-bold text-white">
                      {ar ? 'مراجعة' : 'Examiner'}
                    </button>
                  )}
                </div>
              ))}
            </section>

            <section className="space-y-2.5 rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023]">
              <h3 className="text-sm font-bold">{ar ? 'سجل التعليق والاستئناف' : 'Suspensions'} ({suspensions.length})</h3>
              {suspensions.length === 0 ? <p className="text-xs text-[#546469]">—</p> : suspensions.map((s) => (
                <div key={s.id} className="rounded-xl border border-[#e3eae8] p-3 text-xs dark:border-[#243237]">
                  <p className="font-bold text-orange-800 dark:text-orange-300">{s.reason}</p>
                  <p className="text-[#546469]">{s.suspendedByName} · {formatDateTime(s.suspendedAt, locale)}</p>
                  {s.resumed && <p className="mt-1 text-emerald-700 dark:text-emerald-300">{ar ? `تم الاستئناف بواسطة ${s.resumedByName}` : `Repris par ${s.resumedByName}`}</p>}
                </div>
              ))}
            </section>

            {closure && (
              <section className="space-y-2 rounded-2xl border border-[#bfd5da] bg-[#eef5f7] p-4 text-xs dark:border-[#2c4f59] dark:bg-[#14252b]">
                <h3 className="text-sm font-bold text-[#0f4c5c] dark:text-[#8fd3e2]">{ar ? 'تقرير الإغلاق النهائي' : 'Clôture finale'}</h3>
                <p>{ar ? `تم الإغلاق بواسطة ${closure.verifiedByName}` : `Clôturé par ${closure.verifiedByName}`} · {formatDateTime(closure.closedAt, locale)}</p>
                {closure.notes && <p>{closure.notes}</p>}
                {closure.signatureAttachmentId && sigById.get(closure.signatureAttachmentId) && (
                  <img src={sigById.get(closure.signatureAttachmentId)} alt="closure signature" className="h-14 rounded border bg-white" />
                )}
              </section>
            )}
          </div>
        )}

        {tab === 'attachments' && (
          <div className="space-y-4">
            {!isViewer && (
              <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023]">
                <select value={attCategory} onChange={(e) => setAttCategory(e.target.value as PtwAttachmentCategory)} className="min-h-[44px] rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]">
                  <option value="general">{ar ? 'عام' : 'Général'}</option>
                  <option value="risk_assessment">{ar ? 'تقييم المخاطر' : 'Risques'}</option>
                  <option value="checklist">{ar ? 'قائمة التحقق' : 'Contrôle'}</option>
                  <option value="loto">LOTO</option>
                  <option value="closure">{ar ? 'الإغلاق' : 'Clôture'}</option>
                </select>
                <input value={attNote} onChange={(e) => setAttNote(e.target.value)} placeholder={ar ? 'وصف الصورة...' : 'Description...'} className="min-h-[44px] flex-1 rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]" />
                <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-[#0f4c5c] px-4 text-xs font-bold text-white dark:bg-[#3f93a6] dark:text-[#0f1517]">
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>{ar ? 'إرفاق صورة' : 'Ajouter photo'}</span>
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => { void handleUploadFile(e); }} />
                </label>
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {attachments.map((att) => (
                <div key={att.id} className="overflow-hidden rounded-2xl border border-[#d6dedc] bg-white dark:border-[#273438] dark:bg-[#172023]">
                  <img src={att.dataUrl} alt={att.fileName} className="h-40 w-full object-cover" />
                  <div className="p-3 text-xs">
                    <p className="truncate font-bold">{att.fileName}</p>
                    <p className="text-[#546469]">{att.category} · {att.createdByName}</p>
                    {att.note && <p className="mt-1">{att.note}</p>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'audit' && (
          <div className="divide-y divide-[#e3eae8] overflow-hidden rounded-2xl border border-[#d6dedc] bg-white dark:divide-[#243237] dark:border-[#273438] dark:bg-[#172023]">
            {auditLogs.map((log) => (
              <div key={log.id} className="p-3.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold">
                    <History className="h-3.5 w-3.5 text-[#0f4c5c] dark:text-[#66bccf]" aria-hidden="true" />
                    {getPtwAuditLabel(log.action, locale)}
                  </span>
                  <span className="font-mono tabular-nums text-[#546469]">{formatDateTime(log.createdAt, locale)}</span>
                </div>
                <p className="mt-1 text-[#546469] dark:text-[#95a6ab]">
                  {log.actorName}
                  {log.newValue ? ` · ${log.newValue}` : ''}
                  {log.notes ? ` · ${log.notes}` : ''}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Print-Only A4 Report Sheet */}
      <article className="print-sheet hidden print:block space-y-5 text-black">
        <header className="flex items-start justify-between border-b-2 border-[#0f4c5c] pb-3">
          <div>
            <h1 className="text-xl font-bold">{organization.name}</h1>
            <p className="text-xs">{ar ? 'تصريح عمل رسمي (Permit to Work)' : 'Permis de travail (PTW)'}</p>
            <p className="mt-1 font-mono text-sm font-bold">{permit.permitNumber}</p>
          </div>
          {settings?.orgLogoDataUrl && (
            <img src={settings.orgLogoDataUrl} alt="logo" className="h-14 w-auto object-contain" />
          )}
        </header>
        <section className="grid grid-cols-2 gap-2 text-xs print-avoid-break">
          <div><strong>{ar ? 'النوع:' : 'Type :'}</strong> {ar ? permit.typeNameAr : permit.typeNameFr}</div>
          <div><strong>{ar ? 'الحالة:' : 'Statut :'}</strong> {effStatus}</div>
          <div><strong>{ar ? 'الموقع:' : 'Site :'}</strong> {permit.siteName}</div>
          <div><strong>{ar ? 'المكان الدقيق:' : 'Lieu :'}</strong> {permit.exactLocation}</div>
          <div><strong>{ar ? 'البداية:' : 'Début :'}</strong> {permit.plannedStartAt}</div>
          <div><strong>{ar ? 'النهاية:' : 'Fin :'}</strong> {permit.plannedEndAt}</div>
          <div className="col-span-2"><strong>{ar ? 'الوصف:' : 'Description :'}</strong> {permit.workDescription}</div>
        </section>
        {risks.length > 0 && (
          <section className="print-avoid-break space-y-1">
            <h2 className="border-b font-bold text-sm">{ar ? 'تقييم المخاطر' : 'Évaluation des risques'}</h2>
            <table className="w-full border-collapse text-xs">
              <thead><tr className="bg-slate-100"><th className="border p-1">{ar ? 'الخطر' : 'Danger'}</th><th className="border p-1">{ar ? 'التحكم' : 'Contrôles'}</th><th className="border p-1">{ar ? 'المستوى المتبقي' : 'Résiduel'}</th></tr></thead>
              <tbody>{risks.map((r) => <tr key={r.id}><td className="border p-1">{r.hazard}</td><td className="border p-1">{r.existingControls} {r.additionalControls}</td><td className="border p-1">{r.residualLevel} ({r.residualScore})</td></tr>)}</tbody>
            </table>
          </section>
        )}
        {loto.length > 0 && (
          <section className="print-avoid-break space-y-1">
            <h2 className="border-b font-bold text-sm">{ar ? 'نقاط العزل LOTO' : 'Isolation LOTO'}</h2>
            <table className="w-full border-collapse text-xs">
              <thead><tr className="bg-slate-100"><th className="border p-1">{ar ? 'المصدر' : 'Énergie'}</th><th className="border p-1">{ar ? 'النقطة' : 'Point'}</th><th className="border p-1">{ar ? 'القفل/البطاقة' : 'Cadenas/Étiq.'}</th><th className="border p-1">{ar ? 'الحالة' : 'Statut'}</th></tr></thead>
              <tbody>{loto.map((x) => <tr key={x.id}><td className="border p-1">{x.energySource}</td><td className="border p-1">{x.isolationPoint}</td><td className="border p-1">{x.lockNumber}/{x.tagNumber}</td><td className="border p-1">{x.deisolated ? 'De-isolated' : x.verified ? 'Verified' : 'Pending'}</td></tr>)}</tbody>
            </table>
          </section>
        )}
        <section className="print-avoid-break space-y-1">
          <h2 className="border-b font-bold text-sm">{ar ? 'الموافقات والتوقيعات' : 'Approbations et signatures'}</h2>
          <div className="grid grid-cols-3 gap-2 text-xs">
            {approvals.map((a) => (
              <div key={a.id} className="border p-2">
                <p className="font-bold">{getPtwRoleLabel(a.role, locale)}</p>
                <p>{a.status} {a.decidedByName ? `· ${a.decidedByName}` : ''}</p>
                {a.signatureAttachmentId && sigById.get(a.signatureAttachmentId) && (
                  <img src={sigById.get(a.signatureAttachmentId)} alt="sig" className="mt-1 h-10 bg-white" />
                )}
              </div>
            ))}
          </div>
        </section>
      </article>

      {/* Modals */}
      {approvingStep && (
        <ApprovalDecisionModal
          step={approvingStep}
          onClose={() => setApprovingStep(null)}
          onSubmit={async (payload) => {
            await runAction(
              () => decidePermitApproval({
                orgId: organization.id,
                actor: member,
                permit,
                step: approvingStep,
                allSteps: approvals,
                ...payload,
              }),
              ar ? 'تم تسجيل قرار الاعتماد.' : 'Décision enregistrée.'
            );
            setApprovingStep(null);
          }}
        />
      )}
      {suspendOpen && (
        <ReasonModal
          title={ar ? 'تعليق التصريح مؤقتاً' : 'Suspendre le permis'}
          showExtraSuspendFields
          confirmLabel={ar ? 'تأكيد التعليق' : 'Suspendre'}
          danger
          onClose={() => setSuspendOpen(false)}
          onSubmit={async (p) => {
            await runAction(
              () => suspendPermit({ orgId: organization.id, actor: member, permit, reason: p.reason, conditions: p.conditions, requiredActionsBeforeResume: p.requiredActions }),
              ar ? 'تم تعليق التصريح.' : 'Permis suspendu.'
            );
            setSuspendOpen(false);
          }}
        />
      )}
      {resumeOpen && (
        <ReasonModal
          title={ar ? 'استئناف العمل بالتصريح' : 'Reprendre le permis'}
          confirmLabel={ar ? 'تأكيد الاستئناف' : 'Reprendre'}
          onClose={() => setResumeOpen(false)}
          onSubmit={async (p) => {
            const activeSus = suspensions.find((s) => !s.resumed) ?? null;
            await runAction(
              () => resumePermit({ orgId: organization.id, actor: member, permit, activeSuspension: activeSus, note: p.reason }),
              ar ? 'تم استئناف التصريح.' : 'Permis repris.'
            );
            setResumeOpen(false);
          }}
        />
      )}
      {cancelOpen && (
        <ReasonModal
          title={ar ? 'إلغاء التصريح' : 'Annuler le permis'}
          confirmLabel={ar ? 'تأكيد الإلغاء' : 'Annuler'}
          danger
          onClose={() => setCancelOpen(false)}
          onSubmit={async (p) => {
            await runAction(
              () => cancelPermit({ orgId: organization.id, actor: member, permit, reason: p.reason }),
              ar ? 'تم إلغاء التصريح.' : 'Permis annulé.'
            );
            setCancelOpen(false);
          }}
        />
      )}
      {extReqOpen && (
        <ExtensionRequestModal
          permit={permit}
          onClose={() => setExtReqOpen(false)}
          onSubmit={async (p) => {
            await runAction(
              () => requestPermitExtension({ orgId: organization.id, actor: member, permit, ...p }),
              ar ? 'تم إرسال طلب التمديد.' : 'Demande envoyée.'
            );
            setExtReqOpen(false);
          }}
        />
      )}
      {extDecide && (
        <ExtensionDecisionModal
          extension={extDecide}
          onClose={() => setExtDecide(null)}
          onSubmit={async (p) => {
            await runAction(
              () => decidePermitExtension({ orgId: organization.id, actor: member, permit, extension: extDecide, decision: p.decision, decisionNote: p.note }),
              ar ? 'تم تسجيل قرار التمديد.' : 'Décision enregistrée.'
            );
            setExtDecide(null);
          }}
        />
      )}
      {closureOpen && (
        <ClosureModal
          permit={permit}
          onClose={() => setClosureOpen(false)}
          onSubmit={async (p) => {
            await runAction(
              () => closePermit({ orgId: organization.id, actor: member, permit, ...p }),
              ar ? 'تم إغلاق التصريح بنجاح.' : 'Permis clôturé.'
            );
            setClosureOpen(false);
          }}
        />
      )}
    </div>
  );
}
