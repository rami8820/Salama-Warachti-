import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { extractFirestoreDiagnostics, getFriendlyErrorMessage, OperationType } from '../../lib/firebase';
import { FIELD_LIMITS, generateDocId, toLocalDateISO } from '../../lib/validation';
import { addHoursDateTimeInput, toLocalDateTimeInputValue } from '../../services/ptwRules';
import { createPermitDraft, updatePermitDraft } from '../../services/ptwService';
import type {
  Permit,
  PtwDirectoryEntry,
  PtwPermitType,
  PtwSettings,
  PtwTemplate,
  PtwWorkerRef,
  Site,
} from '../../types';

export function PtwFormView({
  existingPermit,
  sites,
  types,
  templates,
  directory,
  settings,
  onBack,
  onSaved,
}: {
  existingPermit?: Permit | null;
  sites: Site[];
  types: PtwPermitType[];
  templates: PtwTemplate[];
  directory: PtwDirectoryEntry[];
  settings: PtwSettings | null;
  onBack: () => void;
  onSaved: (permitId: string) => void;
}) {
  const { organization, member, locale, notify } = useApp();
  const ar = locale === 'ar';
  const BackIcon = ar ? ChevronRight : ChevronLeft;

  const isManager = member?.role === 'manager';
  const isViewer = member?.role === 'viewer';

  const activeSites = useMemo(
    () =>
      sites.filter(
        (s) => s.status === 'active' && (isManager || (member?.siteIds ?? []).includes(s.id))
      ),
    [isManager, member?.siteIds, sites]
  );
  const activeTypes = types.filter((tp) => tp.status === 'active');

  const [siteId, setSiteId] = useState(existingPermit?.siteId ?? activeSites[0]?.id ?? '');
  const [typeId, setTypeId] = useState(existingPermit?.typeId ?? activeTypes[0]?.id ?? '');

  const availableTemplates = useMemo(() => {
    return templates.filter(
      (tpl) =>
        tpl.status === 'active' &&
        tpl.typeId === typeId &&
        (tpl.siteScope.includes('__all__') || tpl.siteScope.includes(siteId))
    );
  }, [siteId, templates, typeId]);

  const [templateId, setTemplateId] = useState(
    existingPermit?.templateId ?? availableTemplates[0]?.id ?? ''
  );

  const selectedType = activeTypes.find((x) => x.id === typeId) ?? types.find((x) => x.id === typeId);
  const selectedTemplate =
    availableTemplates.find((x) => x.id === templateId) ??
    templates.find((x) => x.id === templateId) ??
    availableTemplates[0];

  const [department, setDepartment] = useState(existingPermit?.department ?? '');
  const [exactLocation, setExactLocation] = useState(existingPermit?.exactLocation ?? '');
  const [workDescription, setWorkDescription] = useState(existingPermit?.workDescription ?? '');
  const [workOrderNumber, setWorkOrderNumber] = useState(existingPermit?.workOrderNumber ?? '');
  const [contractor, setContractor] = useState(existingPermit?.contractor ?? '');

  const defaultStart = existingPermit?.plannedStartAt ?? toLocalDateTimeInputValue();
  const [plannedStartAt, setPlannedStartAt] = useState(defaultStart);
  const [plannedEndAt, setPlannedEndAt] = useState(
    existingPermit?.plannedEndAt ?? addHoursDateTimeInput(defaultStart, selectedType?.defaultValidityHours ?? 8)
  );
  const [lotoRequired, setLotoRequired] = useState(
    existingPermit?.lotoRequired ?? selectedType?.requiresLotoByDefault ?? false
  );

  const [performingUid, setPerformingUid] = useState(existingPermit?.performingSupervisor.uid ?? member?.uid ?? '');
  const [performingName, setPerformingName] = useState(existingPermit?.performingSupervisor.name ?? member?.displayName ?? '');
  const [areaUid, setAreaUid] = useState(existingPermit?.areaAuthority.uid ?? '');
  const [areaName, setAreaName] = useState(existingPermit?.areaAuthority.name ?? '');
  const [hseUid, setHseUid] = useState(existingPermit?.hseOfficer.uid ?? '');
  const [hseName, setHseName] = useState(existingPermit?.hseOfficer.name ?? '');
  const [issuerUid, setIssuerUid] = useState(existingPermit?.permitIssuer.uid ?? '');
  const [issuerName, setIssuerName] = useState(existingPermit?.permitIssuer.name ?? '');

  const [workers, setWorkers] = useState<PtwWorkerRef[]>(existingPermit?.workers ?? []);
  const [workerName, setWorkerName] = useState('');
  const [workerTrade, setWorkerTrade] = useState('');

  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<{
    friendly: string;
    stage?: string;
    code?: string;
    operation?: string;
    path?: string;
  } | null>(null);

  const activeDir = directory.filter((d) => d.active);

  const handleTypeChange = (nextTypeId: string) => {
    setTypeId(nextTypeId);
    const nextType = activeTypes.find((x) => x.id === nextTypeId);
    const matchingTpls = templates.filter(
      (tpl) =>
        tpl.status === 'active' &&
        tpl.typeId === nextTypeId &&
        (tpl.siteScope.includes('__all__') || tpl.siteScope.includes(siteId))
    );
    setTemplateId(matchingTpls[0]?.id ?? '');
    if (nextType) {
      setLotoRequired(nextType.requiresLotoByDefault || Boolean(matchingTpls[0]?.requiresLoto));
      setPlannedEndAt(addHoursDateTimeInput(plannedStartAt, nextType.defaultValidityHours));
    }
  };

  const applyDirPerson = (
    uid: string,
    setUid: (v: string) => void,
    setName: (v: string) => void
  ) => {
    setUid(uid);
    const found = activeDir.find((d) => d.uid === uid);
    if (found) setName(found.displayName);
  };

  const handleAddWorker = () => {
    const cleanName = workerName.trim();
    if (cleanName.length < 2) return;
    if (workers.length >= FIELD_LIMITS.ptwWorkersMax) return;
    setWorkers((prev) => [
      ...prev,
      { id: generateDocId('wrk'), uid: '', name: cleanName, trade: workerTrade.trim() },
    ]);
    setWorkerName('');
    setWorkerTrade('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!organization || !member) return;
    if (isViewer) {
      setFormError({
        friendly: ar ? 'حساب المراقب (Viewer) للقراءة فقط ولا يمكنه إنشاء تصاريح العمل.' : 'Le compte Observateur est en lecture seule.',
        stage: 'role_check',
        code: 'permission-denied',
        operation: OperationType.CREATE,
        path: `organizations/${organization.id}/permits`,
      });
      return;
    }
    if (!existingPermit && !isManager && !member.siteIds.includes(siteId)) {
      setFormError({
        friendly: ar ? 'هذا الموقع غير مُسند إلى حسابك ولا يمكنك إنشاء تصريح عمل له.' : 'Ce site n’est pas assigné à votre compte.',
        stage: 'site_access',
        code: 'permission-denied',
        operation: OperationType.CREATE,
        path: `organizations/${organization.id}/sites/${siteId || 'none'}`,
      });
      return;
    }
    if (!siteId || !selectedType) {
      setFormError({ friendly: ar ? 'يرجى اختيار الموقع ونوع التصريح.' : 'Veuillez choisir le site et le type.' });
      return;
    }
    if (!selectedTemplate && !existingPermit) {
      setFormError({ friendly: ar ? 'لا يوجد قالب نشط متاح لهذا النوع والموقع.' : 'Aucun modèle actif pour ce type/site.' });
      return;
    }
    if (exactLocation.trim().length < 2) {
      setFormError({ friendly: ar ? 'يرجى تحديد مكان العمل الدقيق.' : 'Veuillez préciser l’emplacement exact.' });
      return;
    }
    if (workDescription.trim().length < 5) {
      setFormError({ friendly: ar ? 'يرجى كتابة وصف واضح للعمل (5 أحرف على الأقل).' : 'Description trop courte (min. 5 caractères).' });
      return;
    }
    if (new Date(plannedEndAt) <= new Date(plannedStartAt)) {
      setFormError({ friendly: ar ? 'وقت النهاية يجب أن يكون بعد وقت البداية.' : 'La date de fin doit être après la date de début.' });
      return;
    }

    const site = sites.find((s) => s.id === siteId);
    setBusy(true);
    try {
      if (existingPermit) {
        await updatePermitDraft({
          orgId: organization.id,
          actor: member,
          permit: existingPermit,
          department,
          exactLocation,
          workDescription,
          workOrderNumber,
          contractor,
          performingSupervisor: { uid: performingUid, name: performingName, roleLabel: 'performing_supervisor' },
          areaAuthority: { uid: areaUid, name: areaName, roleLabel: 'area_authority' },
          hseOfficer: { uid: hseUid, name: hseName, roleLabel: 'hse_officer' },
          permitIssuer: { uid: issuerUid, name: issuerName, roleLabel: 'permit_issuer' },
          workers,
          plannedStartAt,
          plannedEndAt,
          lotoRequired,
        });
        notify('success', ar ? 'تم تحديث مسودة التصريح.' : 'Brouillon mis à jour.');
        onSaved(existingPermit.id);
      } else {
        const permitId = await createPermitDraft({
          orgId: organization.id,
          actor: member,
          settings,
          type: selectedType,
          template: selectedTemplate!,
          siteId,
          siteName: site?.name ?? siteId,
          department,
          exactLocation,
          workDescription,
          workOrderNumber,
          contractor,
          requestDate: toLocalDateISO(),
          requester: { uid: member.uid, name: member.displayName || member.username || 'User', roleLabel: 'requester' },
          performingSupervisor: { uid: performingUid, name: performingName, roleLabel: 'performing_supervisor' },
          areaAuthority: { uid: areaUid, name: areaName, roleLabel: 'area_authority' },
          hseOfficer: { uid: hseUid, name: hseName, roleLabel: 'hse_officer' },
          permitIssuer: { uid: issuerUid, name: issuerName, roleLabel: 'permit_issuer' },
          workers,
          plannedStartAt,
          plannedEndAt,
          lotoRequired,
        });
        notify('success', ar ? 'تم إنشاء مسودة التصريح بنجاح. أكمل تقييم المخاطر وقائمة التحقق قبل الإرسال.' : 'Brouillon créé. Complétez les risques et la liste avant soumission.');
        onSaved(permitId);
      }
    } catch (err) {
      const diag = extractFirestoreDiagnostics(
        err,
        existingPermit ? OperationType.UPDATE : OperationType.CREATE,
        existingPermit
          ? `organizations/${organization.id}/permits/${existingPermit.id}`
          : `organizations/${organization.id}/permits`
      );
      const stage = err && typeof err === 'object' && 'ptwStage' in err
        ? String((err as { ptwStage?: unknown }).ptwStage ?? '')
        : undefined;
      setFormError({
        friendly: getFriendlyErrorMessage(err, locale),
        stage,
        code: diag.code,
        operation: diag.operation,
        path: diag.path,
      });
    } finally {
      setBusy(false);
    }
  };

  const getStageLabel = (stage: string): string => {
    if (stage === 'role_check') return ar ? 'التحقق من صلاحية الدور' : 'Vérification du rôle';
    if (stage === 'site_access') return ar ? 'التحقق من صلاحية الوصول إلى الموقع' : 'Vérification d’accès au site';
    if (stage === 'ptwCounters') return ar ? 'تخصيص رقم التصريح (ptwCounters)' : 'Numérotation du permis (ptwCounters)';
    if (stage === 'permits+approvals+auditLogs') {
      return ar
        ? 'حفظ التصريح والموافقات وسجل التدقيق (permits / approvals / auditLogs)'
        : 'Enregistrement permis / approbations / auditLogs';
    }
    return stage;
  };

  if (!existingPermit && isViewer) {
    return (
      <div className="space-y-4 rounded-2xl border border-red-300 bg-red-50 p-5 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200">
        <p className="font-bold">
          {ar ? 'حساب المراقب (Viewer) للقراءة فقط ولا يملك صلاحية إنشاء تصاريح العمل.' : 'Le compte Observateur est en lecture seule.'}
        </p>
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] rounded-xl border border-red-400 bg-white px-4 text-xs font-bold text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100"
        >
          {ar ? 'رجوع' : 'Retour'}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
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
          <h2 className="text-lg font-bold text-[#1e2a2e] dark:text-[#edf2f0]">
            {existingPermit
              ? `${ar ? 'تعديل مسودة' : 'Modifier'} ${existingPermit.permitNumber}`
              : ar
              ? 'طلب تصريح عمل جديد'
              : 'Nouvelle demande de permis'}
          </h2>
          <p className="text-xs text-[#546469] dark:text-[#95a6ab]">
            {ar
              ? 'سيُحفظ أولاً كمسودة، ثم تكمل تقييم المخاطر وقائمة التحقق وLOTO قبل الإرسال للاعتماد.'
              : 'Enregistré en brouillon, puis complétez risques, liste de contrôle et LOTO.'}
          </p>
        </div>
      </div>

      <form onSubmit={(e) => { void handleSubmit(e); }} className="space-y-5">
        {formError && (
          <div role="alert" className="space-y-1.5 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200">
            <p className="font-bold">{formError.friendly}</p>
            {formError.stage && (
              <p className="text-xs">
                <span className="font-semibold">{ar ? 'المرحلة:' : 'Étape :'}</span>{' '}
                {getStageLabel(formError.stage)}
              </p>
            )}
            {formError.code && formError.path && (
              <p dir="ltr" className="break-all font-mono text-[11px] opacity-90">
                code={formError.code} · op={formError.operation} · path={formError.path}
              </p>
            )}
          </div>
        )}

        <section className="grid grid-cols-1 gap-4 rounded-2xl border border-[#d6dedc] bg-white p-5 dark:border-[#273438] dark:bg-[#172023] sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-sm font-semibold">{ar ? 'الموقع / الورشة *' : 'Site *'}</label>
            <select
              required
              disabled={Boolean(existingPermit)}
              value={siteId}
              onChange={(e) => setSiteId(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm disabled:opacity-60 dark:border-[#324247] dark:bg-[#0f1517]"
            >
              {activeSites.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold">{ar ? 'نوع تصريح العمل *' : 'Type de permis *'}</label>
            <select
              required
              disabled={Boolean(existingPermit)}
              value={typeId}
              onChange={(e) => handleTypeChange(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm disabled:opacity-60 dark:border-[#324247] dark:bg-[#0f1517]"
            >
              {activeTypes.map((tp) => (
                <option key={tp.id} value={tp.id}>
                  {tp.code} · {ar ? tp.nameAr : tp.nameFr}
                </option>
              ))}
            </select>
          </div>

          {!existingPermit && (
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-sm font-semibold">{ar ? 'قالب قائمة التحقق *' : 'Modèle de liste *'}</label>
              <select
                required
                value={selectedTemplate?.id ?? ''}
                onChange={(e) => {
                  setTemplateId(e.target.value);
                  const tItem = availableTemplates.find((x) => x.id === e.target.value);
                  if (tItem?.requiresLoto) setLotoRequired(true);
                }}
                className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
              >
                {availableTemplates.length === 0 ? (
                  <option value="">{ar ? 'لا يوجد قالب متاح لهذا النوع' : 'Aucun modèle disponible'}</option>
                ) : (
                  availableTemplates.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {ar ? tpl.titleAr : tpl.titleFr} ({tpl.fields.length})
                    </option>
                  ))
                )}
              </select>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-sm font-semibold">{ar ? 'القسم / الوحدة' : 'Département / Unité'}</label>
            <input
              type="text"
              maxLength={FIELD_LIMITS.ptwDepartmentMax}
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold">{ar ? 'المكان الدقيق للعمل *' : 'Emplacement exact *'}</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={FIELD_LIMITS.ptwLocationMax}
              value={exactLocation}
              onChange={(e) => setExactLocation(e.target.value)}
              placeholder={ar ? 'مثال: خط الإنتاج 2 - صمام البخار الرئيسي' : 'Ex : Ligne 2 - Vanne vapeur'}
              className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-sm font-semibold">{ar ? 'وصف العمل المطلوب *' : 'Description des travaux *'}</label>
            <textarea
              required
              minLength={5}
              maxLength={FIELD_LIMITS.ptwDescMax}
              rows={3}
              value={workDescription}
              onChange={(e) => setWorkDescription(e.target.value)}
              className="w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] p-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold">{ar ? 'رقم أمر العمل' : 'N° ordre de travail'}</label>
            <input
              type="text"
              dir="ltr"
              maxLength={FIELD_LIMITS.ptwWorkOrderMax}
              value={workOrderNumber}
              onChange={(e) => setWorkOrderNumber(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 font-mono text-sm dark:border-[#324247] dark:bg-[#0f1517]"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold">{ar ? 'المقاول / الشركة المنفذة' : 'Sous-traitant / Entreprise'}</label>
            <input
              type="text"
              maxLength={FIELD_LIMITS.ptwContractorMax}
              value={contractor}
              onChange={(e) => setContractor(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold">{ar ? 'تاريخ ووقت البداية المخطط *' : 'Début prévu *'}</label>
            <input
              type="datetime-local"
              dir="ltr"
              required
              value={plannedStartAt}
              onChange={(e) => setPlannedStartAt(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 font-mono text-sm dark:border-[#324247] dark:bg-[#0f1517]"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold">{ar ? 'تاريخ ووقت النهاية المخطط *' : 'Fin prévue *'}</label>
            <input
              type="datetime-local"
              dir="ltr"
              required
              value={plannedEndAt}
              onChange={(e) => setPlannedEndAt(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 font-mono text-sm dark:border-[#324247] dark:bg-[#0f1517]"
            />
          </div>

          <label className="flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm font-semibold dark:border-[#324247] dark:bg-[#0f1517] sm:col-span-2">
            <input
              type="checkbox"
              checked={lotoRequired}
              onChange={(e) => setLotoRequired(e.target.checked)}
              className="h-5 w-5 accent-[#0f4c5c]"
            />
            <span>{ar ? 'هذا العمل يتطلب إجراءات عزل الطاقة (LOTO) والتحقق منها قبل التفعيل والإغلاق' : 'Ce travail requiert un isolement LOTO vérifié avant activation et clôture'}</span>
          </label>
        </section>

        {/* People linked to org accounts */}
        <section className="grid grid-cols-1 gap-4 rounded-2xl border border-[#d6dedc] bg-white p-5 dark:border-[#273438] dark:bg-[#172023] sm:grid-cols-2">
          <h3 className="text-sm font-bold text-[#1e2a2e] dark:text-[#edf2f0] sm:col-span-2">
            {ar ? 'الأشخاص المسؤولون' : 'Personnes responsables'}
          </h3>
          {[
            { label: ar ? 'مشرف التنفيذ' : 'Superviseur exécutant', uid: performingUid, name: performingName, setUid: setPerformingUid, setName: setPerformingName },
            { label: ar ? 'مسؤول المنطقة' : 'Autorité de zone', uid: areaUid, name: areaName, setUid: setAreaUid, setName: setAreaName },
            { label: ar ? 'مسؤول HSE' : 'Responsable HSE', uid: hseUid, name: hseName, setUid: setHseUid, setName: setHseName },
            { label: ar ? 'مُصدر التصريح' : 'Émetteur du permis', uid: issuerUid, name: issuerName, setUid: setIssuerUid, setName: setIssuerName },
          ].map((slot) => (
            <div key={slot.label} className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#546469] dark:text-[#95a6ab]">{slot.label}</label>
              <select
                value={slot.uid}
                onChange={(e) => applyDirPerson(e.target.value, slot.setUid, slot.setName)}
                className="min-h-[44px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
              >
                <option value="">{ar ? 'اختر من حسابات المؤسسة أو اكتب أدناه' : 'Choisir un compte ou saisir'}</option>
                {activeDir.map((d) => (
                  <option key={d.uid} value={d.uid}>{d.displayName}</option>
                ))}
              </select>
              <input
                type="text"
                value={slot.name}
                onChange={(e) => slot.setName(e.target.value)}
                placeholder={ar ? 'الاسم الكامل' : 'Nom complet'}
                className="min-h-[42px] w-full rounded-xl border border-[#d6dedc] bg-white px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
              />
            </div>
          ))}
        </section>

        {/* Workers */}
        <section className="space-y-3 rounded-2xl border border-[#d6dedc] bg-white p-5 dark:border-[#273438] dark:bg-[#172023]">
          <h3 className="text-sm font-bold text-[#1e2a2e] dark:text-[#edf2f0]">
            {ar ? 'العمال المشاركون' : 'Travailleurs participants'} ({workers.length})
          </h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <input
              type="text"
              value={workerName}
              onChange={(e) => setWorkerName(e.target.value)}
              placeholder={ar ? 'اسم العامل' : 'Nom du travailleur'}
              className="min-h-[44px] rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
            />
            <input
              type="text"
              value={workerTrade}
              onChange={(e) => setWorkerTrade(e.target.value)}
              placeholder={ar ? 'التخصص / المهنة' : 'Métier / Poste'}
              className="min-h-[44px] rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
            />
            <button
              type="button"
              onClick={handleAddWorker}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#0f4c5c] px-3 text-sm font-semibold text-[#0f4c5c] hover:bg-[#eef5f7] dark:border-[#66bccf] dark:text-[#66bccf]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{ar ? 'إضافة عامل' : 'Ajouter'}</span>
            </button>
          </div>
          {workers.length > 0 && (
            <div className="divide-y divide-[#e3eae8] dark:divide-[#243237]">
              {workers.map((w) => (
                <div key={w.id} className="flex items-center justify-between py-2 text-sm">
                  <span>
                    <strong>{w.name}</strong>
                    {w.trade && <span className="ms-2 text-xs text-[#546469] dark:text-[#95a6ab]">({w.trade})</span>}
                  </span>
                  <button
                    type="button"
                    onClick={() => setWorkers((prev) => prev.filter((x) => x.id !== w.id))}
                    aria-label={ar ? 'حذف' : 'Supprimer'}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-red-700 hover:bg-red-50 dark:text-red-300"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[48px] flex-1 rounded-xl border border-[#d6dedc] bg-white px-4 text-sm font-semibold dark:border-[#324247] dark:bg-[#172023]"
          >
            {ar ? 'إلغاء' : 'Annuler'}
          </button>
          <button
            type="submit"
            disabled={busy}
            className="min-h-[48px] flex-1 rounded-xl bg-[#0f4c5c] px-4 text-sm font-bold text-white hover:bg-[#0b3a47] disabled:opacity-60 dark:bg-[#3f93a6] dark:text-[#0f1517]"
          >
            {busy ? (ar ? 'جارٍ الحفظ...' : 'Enregistrement...') : existingPermit ? (ar ? 'حفظ التعديلات' : 'Enregistrer') : (ar ? 'حفظ كمسودة والمتابعة' : 'Enregistrer le brouillon')}
          </button>
        </div>
      </form>
    </div>
  );
}
