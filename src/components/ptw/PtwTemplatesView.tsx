import React, { useState } from 'react';
import { Copy, Edit3, Plus, Trash2 } from 'lucide-react';
import { ALL_PTW_ROLES, getPtwRoleLabel } from '../../data/seedPtw';
import { useApp } from '../../context/AppContext';
import { getFriendlyErrorMessage } from '../../lib/firebase';
import { generateDocId } from '../../lib/validation';
import {
  createPtwTemplate,
  createPtwType,
  duplicatePtwTemplate,
  updatePtwTemplate,
  updatePtwType,
} from '../../services/ptwTemplateService';
import type {
  PtwChecklistFieldType,
  PtwPermitType,
  PtwRole,
  PtwTemplate,
  PtwTemplateField,
  PtwTemplateSection,
  Site,
} from '../../types';

export function PtwTemplatesView({
  types,
  templates,
  sites,
  onChanged,
}: {
  types: PtwPermitType[];
  templates: PtwTemplate[];
  sites: Site[];
  onChanged: () => Promise<void>;
}) {
  const { organization, member, locale, notify } = useApp();
  const ar = locale === 'ar';

  const [mode, setMode] = useState<'templates' | 'types'>('templates');
  const [busy, setBusy] = useState(false);

  // Type editor
  const [typeCode, setTypeCode] = useState('');
  const [typeNameAr, setTypeNameAr] = useState('');
  const [typeNameFr, setTypeNameFr] = useState('');
  const [typeHours, setTypeHours] = useState(8);
  const [typeLoto, setTypeLoto] = useState(false);

  // Template editor
  const [editingTpl, setEditingTpl] = useState<PtwTemplate | null>(null);
  const [tplTypeId, setTplTypeId] = useState(types[0]?.id ?? '');
  const [tplTitleAr, setTplTitleAr] = useState('');
  const [tplTitleFr, setTplTitleFr] = useState('');
  const [tplInstrAr, setTplInstrAr] = useState('');
  const [tplRoles, setTplRoles] = useState<PtwRole[]>(['area_authority', 'hse_officer', 'permit_issuer']);
  const [tplLoto, setTplLoto] = useState(false);
  const [tplSiteIds, setTplSiteIds] = useState<string[]>([]);
  const [tplSections, setTplSections] = useState<PtwTemplateSection[]>([]);
  const [tplFields, setTplFields] = useState<PtwTemplateField[]>([]);
  const [builderOpen, setBuilderOpen] = useState(false);

  if (!organization || !member || member.role !== 'manager') return null;

  const openNewTemplate = () => {
    const secId = generateDocId('psec');
    setEditingTpl(null);
    setTplTypeId(types[0]?.id ?? '');
    setTplTitleAr('');
    setTplTitleFr('');
    setTplInstrAr('');
    setTplRoles(['area_authority', 'hse_officer', 'permit_issuer']);
    setTplLoto(false);
    setTplSiteIds([]);
    setTplSections([{ id: secId, titleAr: 'قسم التحقق الرئيسي', titleFr: 'Section principale', order: 1 }]);
    setTplFields([]);
    setBuilderOpen(true);
  };

  const openEditTemplate = (tpl: PtwTemplate) => {
    setEditingTpl(tpl);
    setTplTypeId(tpl.typeId);
    setTplTitleAr(tpl.titleAr);
    setTplTitleFr(tpl.titleFr);
    setTplInstrAr(tpl.instructionsAr);
    setTplRoles(tpl.requiredApprovalRoles);
    setTplLoto(tpl.requiresLoto);
    setTplSiteIds(tpl.siteIds);
    setTplSections([...tpl.sections]);
    setTplFields([...tpl.fields]);
    setBuilderOpen(true);
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplTypeId || tplTitleAr.trim().length < 2) return;
    setBusy(true);
    try {
      if (editingTpl) {
        await updatePtwTemplate({
          orgId: organization.id,
          existing: editingTpl,
          titleAr: tplTitleAr,
          titleFr: tplTitleFr || tplTitleAr,
          instructionsAr: tplInstrAr,
          instructionsFr: editingTpl.instructionsFr,
          sections: tplSections,
          fields: tplFields,
          requiredApprovalRoles: tplRoles.length > 0 ? tplRoles : ['permit_issuer'],
          requiresLoto: tplLoto,
          siteIds: tplSiteIds,
          status: editingTpl.status,
        });
      } else {
        await createPtwTemplate({
          orgId: organization.id,
          actor: member,
          typeId: tplTypeId,
          titleAr: tplTitleAr,
          titleFr: tplTitleFr || tplTitleAr,
          instructionsAr: tplInstrAr,
          instructionsFr: '',
          sections: tplSections,
          fields: tplFields,
          requiredApprovalRoles: tplRoles.length > 0 ? tplRoles : ['permit_issuer'],
          requiresLoto: tplLoto,
          siteIds: tplSiteIds,
        });
      }
      setBuilderOpen(false);
      await onChanged();
      notify('success', ar ? 'تم حفظ قالب التصريح.' : 'Modèle enregistré.');
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const handleAddType = async (e: React.FormEvent) => {
    e.preventDefault();
    if (typeCode.trim().length < 2 || typeNameAr.trim().length < 2) return;
    setBusy(true);
    try {
      await createPtwType({
        orgId: organization.id,
        actor: member,
        code: typeCode,
        nameAr: typeNameAr,
        nameFr: typeNameFr || typeNameAr,
        descriptionAr: '',
        descriptionFr: '',
        requiresLotoByDefault: typeLoto,
        defaultApprovalRoles: ['area_authority', 'hse_officer', 'permit_issuer'],
        defaultValidityHours: typeHours,
        order: types.length + 1,
      });
      setTypeCode('');
      setTypeNameAr('');
      setTypeNameFr('');
      setTypeLoto(false);
      await onChanged();
      notify('success', ar ? 'تمت إضافة نوع التصريح.' : 'Type ajouté.');
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5 rounded-xl bg-[#e6ecea] p-1 dark:bg-[#0f1517]">
          <button
            type="button"
            onClick={() => setMode('templates')}
            className={`min-h-[40px] rounded-lg px-4 text-xs font-bold ${mode === 'templates' ? 'bg-white text-[#0f4c5c] shadow-sm dark:bg-[#243237] dark:text-[#edf2f0]' : 'text-[#546469]'}`}
          >
            {ar ? `قوالب التحقق (${templates.length})` : `Modèles (${templates.length})`}
          </button>
          <button
            type="button"
            onClick={() => setMode('types')}
            className={`min-h-[40px] rounded-lg px-4 text-xs font-bold ${mode === 'types' ? 'bg-white text-[#0f4c5c] shadow-sm dark:bg-[#243237] dark:text-[#edf2f0]' : 'text-[#546469]'}`}
          >
            {ar ? `أنواع التصاريح (${types.length})` : `Types (${types.length})`}
          </button>
        </div>
        {mode === 'templates' && !builderOpen && (
          <button type="button" onClick={openNewTemplate} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#0f4c5c] px-4 text-xs font-bold text-white dark:bg-[#3f93a6] dark:text-[#0f1517]">
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{ar ? 'قالب جديد' : 'Nouveau modèle'}</span>
          </button>
        )}
      </div>

      {mode === 'templates' && builderOpen && (
        <form onSubmit={(e) => { void handleSaveTemplate(e); }} className="space-y-4 rounded-2xl border border-[#d6dedc] bg-white p-5 dark:border-[#273438] dark:bg-[#172023]">
          <h3 className="text-base font-bold">{editingTpl ? (ar ? 'تعديل قالب' : 'Modifier modèle') : (ar ? 'إنشاء قالب تصريح جديد' : 'Créer un modèle')}</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <select disabled={Boolean(editingTpl)} value={tplTypeId} onChange={(e) => setTplTypeId(e.target.value)} className="min-h-[44px] rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm disabled:opacity-60 dark:border-[#324247] dark:bg-[#0f1517]">
              {types.map((tp) => <option key={tp.id} value={tp.id}>{tp.code} · {ar ? tp.nameAr : tp.nameFr}</option>)}
            </select>
            <input required value={tplTitleAr} onChange={(e) => setTplTitleAr(e.target.value)} placeholder={ar ? 'عنوان القالب بالعربية *' : 'Titre AR *'} className="min-h-[44px] rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]" />
            <input value={tplTitleFr} onChange={(e) => setTplTitleFr(e.target.value)} placeholder={ar ? 'عنوان القالب بالفرنسية' : 'Titre FR'} className="min-h-[44px] rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]" />
            <label className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[#d6dedc] px-3 text-xs font-semibold dark:border-[#324247]">
              <input type="checkbox" checked={tplLoto} onChange={(e) => setTplLoto(e.target.checked)} className="h-4 w-4 accent-[#0f4c5c]" />
              <span>{ar ? 'يتطلب عزل LOTO افتراضياً' : 'LOTO requis par défaut'}</span>
            </label>
            <textarea rows={2} value={tplInstrAr} onChange={(e) => setTplInstrAr(e.target.value)} placeholder={ar ? 'إرشادات السلامة للقالب...' : 'Instructions...'} className="rounded-xl border border-[#d6dedc] bg-[#f9fbfa] p-3 text-sm dark:border-[#324247] dark:bg-[#0f1517] sm:col-span-2" />
          </div>

          <div className="space-y-2">
            <p className="text-xs font-bold">{ar ? 'سلسلة الموافقات المطلوبة:' : 'Approbations requises :'}</p>
            <div className="flex flex-wrap gap-2">
              {ALL_PTW_ROLES.map((r) => {
                const active = tplRoles.includes(r);
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setTplRoles((prev) => active ? prev.filter((x) => x !== r) : [...prev, r])}
                    className={`min-h-[36px] rounded-lg border px-3 text-xs font-semibold ${active ? 'border-[#0f4c5c] bg-[#e2eef1] text-[#0f4c5c] dark:bg-[#1e353b] dark:text-[#8fd3e2]' : 'border-[#d6dedc] text-[#546469]'}`}
                  >
                    {getPtwRoleLabel(r, locale)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-bold">{ar ? 'نطاق المواقع (فارغ = جميع المواقع):' : 'Sites (vide = tous) :'}</p>
            <div className="flex flex-wrap gap-2">
              {sites.filter((s) => s.status === 'active').map((s) => {
                const sel = tplSiteIds.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setTplSiteIds((prev) => sel ? prev.filter((x) => x !== s.id) : [...prev, s.id])}
                    className={`min-h-[36px] rounded-lg border px-3 text-xs font-semibold ${sel ? 'border-[#0f4c5c] bg-[#e2eef1] text-[#0f4c5c]' : 'border-[#d6dedc] text-[#546469]'}`}
                  >
                    {s.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sections & Fields */}
          <div className="space-y-3 border-t border-[#e3eae8] pt-3 dark:border-[#243237]">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold">{ar ? 'الأقسام والأسئلة' : 'Sections et champs'}</h4>
              <button
                type="button"
                onClick={() => setTplSections((prev) => [...prev, { id: generateDocId('psec'), titleAr: '', titleFr: '', order: prev.length + 1 }])}
                className="min-h-[36px] rounded-lg border border-[#0f4c5c] px-3 text-xs font-bold text-[#0f4c5c]"
              >
                + {ar ? 'قسم جديد' : 'Section'}
              </button>
            </div>
            {tplSections.map((sec) => (
              <div key={sec.id} className="space-y-2 rounded-xl border border-[#e3eae8] p-3 dark:border-[#243237]">
                <div className="flex items-center gap-2">
                  <input value={sec.titleAr} onChange={(e) => setTplSections((prev) => prev.map((x) => x.id === sec.id ? { ...x, titleAr: e.target.value, titleFr: x.titleFr || e.target.value } : x))} placeholder={ar ? 'اسم القسم' : 'Nom de section'} className="min-h-[40px] flex-1 rounded-lg border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm font-bold dark:border-[#324247] dark:bg-[#0f1517]" />
                  <button
                    type="button"
                    onClick={() => setTplFields((prev) => [...prev, { id: generateDocId('pfld'), sectionId: sec.id, labelAr: '', labelFr: '', type: 'yes_no', required: true, critical: false, helpTextAr: '', helpTextFr: '', order: prev.length + 1 }])}
                    className="min-h-[40px] rounded-lg bg-[#e2eef1] px-3 text-xs font-bold text-[#0f4c5c]"
                  >
                    + {ar ? 'بند' : 'Champ'}
                  </button>
                </div>
                {tplFields.filter((f) => f.sectionId === sec.id).map((f) => (
                  <div key={f.id} className="grid grid-cols-1 gap-2 rounded-lg bg-[#f9fbfa] p-2.5 dark:bg-[#0f1517] sm:grid-cols-12">
                    <input value={f.labelAr} onChange={(e) => setTplFields((prev) => prev.map((x) => x.id === f.id ? { ...x, labelAr: e.target.value, labelFr: x.labelFr || e.target.value } : x))} placeholder={ar ? 'نص السؤال أو البند' : 'Question'} className="min-h-[38px] rounded-lg border border-[#d6dedc] px-2.5 text-xs sm:col-span-6 dark:border-[#324247]" />
                    <select value={f.type} onChange={(e) => setTplFields((prev) => prev.map((x) => x.id === f.id ? { ...x, type: e.target.value as PtwChecklistFieldType } : x))} className="min-h-[38px] rounded-lg border border-[#d6dedc] px-2 text-xs sm:col-span-2 dark:border-[#324247]">
                      <option value="yes_no">{ar ? 'نعم/لا' : 'Oui/Non'}</option>
                      <option value="checkbox">{ar ? 'مربع اختيار' : 'Case'}</option>
                      <option value="text">{ar ? 'نص' : 'Texte'}</option>
                      <option value="number">{ar ? 'رقم' : 'Nombre'}</option>
                      <option value="date">{ar ? 'تاريخ' : 'Date'}</option>
                    </select>
                    <label className="flex items-center gap-1 text-[11px] font-semibold sm:col-span-1">
                      <input type="checkbox" checked={f.required} onChange={(e) => setTplFields((prev) => prev.map((x) => x.id === f.id ? { ...x, required: e.target.checked } : x))} />
                      {ar ? 'إلزامي' : 'Req'}
                    </label>
                    <label className="flex items-center gap-1 text-[11px] font-semibold text-red-700 sm:col-span-2">
                      <input type="checkbox" checked={f.critical} onChange={(e) => setTplFields((prev) => prev.map((x) => x.id === f.id ? { ...x, critical: e.target.checked } : x))} />
                      {ar ? 'حرج' : 'Crit.'}
                    </label>
                    <button type="button" onClick={() => setTplFields((prev) => prev.filter((x) => x.id !== f.id))} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-red-700 sm:col-span-1">
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            ))}
          </div>

          <div className="flex gap-2">
            <button type="button" onClick={() => setBuilderOpen(false)} className="min-h-[48px] flex-1 rounded-xl border border-[#d6dedc] text-sm font-semibold">{ar ? 'إلغاء' : 'Annuler'}</button>
            <button type="submit" disabled={busy} className="min-h-[48px] flex-1 rounded-xl bg-[#0f4c5c] text-sm font-bold text-white disabled:opacity-50 dark:bg-[#3f93a6] dark:text-[#0f1517]">{busy ? '...' : (ar ? 'حفظ القالب' : 'Enregistrer')}</button>
          </div>
        </form>
      )}

      {mode === 'templates' && !builderOpen && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {templates.map((tpl) => {
            const tp = types.find((x) => x.id === tpl.typeId);
            return (
              <div key={tpl.id} className="flex flex-col justify-between gap-3 rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023]">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span dir="ltr" className="font-mono text-xs font-bold text-[#0f4c5c] dark:text-[#66bccf]">{tp?.code ?? 'PTW'} · v{tpl.version}</span>
                    <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${tpl.status === 'active' ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
                      {tpl.status === 'active' ? (ar ? 'نشط' : 'Actif') : (ar ? 'معطّل' : 'Désactivé')}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-bold">{ar ? tpl.titleAr : tpl.titleFr}</p>
                  <p className="mt-0.5 text-xs text-[#546469] dark:text-[#95a6ab]">
                    {tpl.sections.length} {ar ? 'أقسام' : 'sections'} · {tpl.fields.length} {ar ? 'بنود' : 'champs'}
                    {tpl.requiresLoto ? ' · LOTO' : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => openEditTemplate(tpl)} className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[#d6dedc] px-3 text-xs font-semibold">
                    <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{ar ? 'تعديل' : 'Modifier'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void duplicatePtwTemplate({ orgId: organization.id, actor: member, source: tpl }).then(async () => {
                        await onChanged();
                        notify('success', ar ? 'تم نسخ القالب.' : 'Modèle dupliqué.');
                      });
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[#d6dedc] px-3 text-xs font-semibold"
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{ar ? 'نسخ' : 'Dupliquer'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void updatePtwTemplate({
                        orgId: organization.id,
                        existing: tpl,
                        titleAr: tpl.titleAr,
                        titleFr: tpl.titleFr,
                        instructionsAr: tpl.instructionsAr,
                        instructionsFr: tpl.instructionsFr,
                        sections: tpl.sections,
                        fields: tpl.fields,
                        requiredApprovalRoles: tpl.requiredApprovalRoles,
                        requiresLoto: tpl.requiresLoto,
                        siteIds: tpl.siteIds,
                        status: tpl.status === 'active' ? 'disabled' : 'active',
                      }).then(onChanged);
                    }}
                    className="min-h-[38px] rounded-xl border border-[#d6dedc] px-3 text-xs font-semibold"
                  >
                    {tpl.status === 'active' ? (ar ? 'تعطيل' : 'Désactiver') : (ar ? 'تفعيل' : 'Activer')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {mode === 'types' && (
        <div className="space-y-4">
          <form onSubmit={(e) => { void handleAddType(e); }} className="grid grid-cols-1 gap-2.5 rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023] sm:grid-cols-5">
            <input required value={typeCode} onChange={(e) => setTypeCode(e.target.value.toUpperCase())} placeholder={ar ? 'الرمز (مثال: SP)' : 'Code'} className="min-h-[42px] rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 font-mono text-sm dark:border-[#324247] dark:bg-[#0f1517]" />
            <input required value={typeNameAr} onChange={(e) => setTypeNameAr(e.target.value)} placeholder={ar ? 'الاسم بالعربية *' : 'Nom AR *'} className="min-h-[42px] rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]" />
            <input value={typeNameFr} onChange={(e) => setTypeNameFr(e.target.value)} placeholder={ar ? 'الاسم بالفرنسية' : 'Nom FR'} className="min-h-[42px] rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]" />
            <input type="number" min={1} max={720} value={typeHours} onChange={(e) => setTypeHours(Number(e.target.value))} className="min-h-[42px] rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]" />
            <button type="submit" disabled={busy} className="min-h-[42px] rounded-xl bg-[#0f4c5c] text-xs font-bold text-white dark:bg-[#3f93a6] dark:text-[#0f1517]">
              + {ar ? 'إضافة نوع' : 'Ajouter'}
            </button>
            <label className="flex items-center gap-2 text-xs font-semibold sm:col-span-5">
              <input type="checkbox" checked={typeLoto} onChange={(e) => setTypeLoto(e.target.checked)} className="h-4 w-4 accent-[#0f4c5c]" />
              <span>{ar ? 'يتطلب عزل LOTO افتراضياً' : 'LOTO requis par défaut'}</span>
            </label>
          </form>

          <div className="divide-y divide-[#e3eae8] overflow-hidden rounded-2xl border border-[#d6dedc] bg-white dark:divide-[#243237] dark:border-[#273438] dark:bg-[#172023]">
            {types.map((tp) => (
              <div key={tp.id} className="flex flex-wrap items-center justify-between gap-2 p-3.5 text-sm">
                <div>
                  <span dir="ltr" className="me-2 font-mono text-xs font-bold text-[#0f4c5c] dark:text-[#66bccf]">{tp.code}</span>
                  <strong>{ar ? tp.nameAr : tp.nameFr}</strong>
                  <span className="ms-2 text-xs text-[#546469]">({tp.defaultValidityHours}h{tp.requiresLotoByDefault ? ' · LOTO' : ''})</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void updatePtwType({
                      orgId: organization.id,
                      existing: tp,
                      code: tp.code,
                      nameAr: tp.nameAr,
                      nameFr: tp.nameFr,
                      descriptionAr: tp.descriptionAr,
                      descriptionFr: tp.descriptionFr,
                      requiresLotoByDefault: tp.requiresLotoByDefault,
                      defaultApprovalRoles: tp.defaultApprovalRoles,
                      defaultValidityHours: tp.defaultValidityHours,
                      status: tp.status === 'active' ? 'disabled' : 'active',
                    }).then(onChanged);
                  }}
                  className="min-h-[36px] rounded-xl border border-[#d6dedc] px-3 text-xs font-semibold"
                >
                  {tp.status === 'active' ? (ar ? 'تعطيل' : 'Désactiver') : (ar ? 'تفعيل' : 'Activer')}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
