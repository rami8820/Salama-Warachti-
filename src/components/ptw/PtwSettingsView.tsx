import React, { useState } from 'react';
import { ImagePlus, Save, ShieldCheck } from 'lucide-react';
import {
  ALL_PTW_ROLES,
  DEFAULT_PTW_RISK_MATRIX,
  getPtwRoleLabel,
} from '../../data/seedPtw';
import { useApp } from '../../context/AppContext';
import { getFriendlyErrorMessage } from '../../lib/firebase';
import { compressImageFile } from '../../lib/imageUtils';
import { savePtwDirectoryEntry, savePtwSettings } from '../../services/ptwTemplateService';
import type { Member, PtwDirectoryEntry, PtwRole, PtwSettings } from '../../types';

export function PtwSettingsView({
  settings,
  directory,
  members,
  onChanged,
}: {
  settings: PtwSettings | null;
  directory: PtwDirectoryEntry[];
  members: Member[];
  onChanged: () => Promise<void>;
}) {
  const { organization, member, locale, notify } = useApp();
  const ar = locale === 'ar';

  const baseMatrix = settings?.riskMatrix ?? DEFAULT_PTW_RISK_MATRIX;
  const [prefix, setPrefix] = useState(settings?.numberPrefix ?? 'PTW');
  const [includeTypeCode, setIncludeTypeCode] = useState(settings?.includeTypeCode ?? true);
  const [managerHasAllRoles, setManagerHasAllRoles] = useState(settings?.managerHasAllRoles ?? true);
  const [requireResumeApproval, setRequireResumeApproval] = useState(settings?.requireResumeApproval ?? true);
  const [requireExtensionReassessment, setRequireExtensionReassessment] = useState(settings?.requireExtensionReassessment ?? true);
  const [expiringHours, setExpiringHours] = useState(settings?.expiringSoonHours ?? 2);
  const [orgLogo, setOrgLogo] = useState(settings?.orgLogoDataUrl ?? '');

  const [matrixSize, setMatrixSize] = useState<3 | 4 | 5>(baseMatrix.size);
  const [lowMax, setLowMax] = useState(baseMatrix.lowMax);
  const [mediumMax, setMediumMax] = useState(baseMatrix.mediumMax);
  const [highMax, setHighMax] = useState(baseMatrix.highMax);

  const [busy, setBusy] = useState(false);
  const [roleBusyUid, setRoleBusyUid] = useState<string | null>(null);

  if (!organization || !member || member.role !== 'manager') return null;

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await savePtwSettings({
        orgId: organization.id,
        actor: member,
        numberPrefix: prefix,
        includeTypeCode,
        managerHasAllRoles,
        requireResumeApproval,
        requireExtensionReassessment,
        expiringSoonHours: expiringHours,
        orgLogoDataUrl: orgLogo || undefined,
        riskMatrix: {
          ...baseMatrix,
          size: matrixSize,
          lowMax,
          mediumMax,
          highMax,
        },
      });
      await onChanged();
      notify('success', ar ? 'تم حفظ إعدادات نظام PTW.' : 'Paramètres PTW enregistrés.');
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const comp = await compressImageFile(file);
      setOrgLogo(comp.dataUrl);
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    }
  };

  const toggleMemberRole = async (m: Member, role: PtwRole) => {
    const existing = directory.find((d) => d.uid === m.uid);
    const currentRoles = existing?.ptwRoles ?? [];
    const nextRoles = currentRoles.includes(role)
      ? currentRoles.filter((r) => r !== role)
      : [...currentRoles, role];
    setRoleBusyUid(m.uid);
    try {
      await savePtwDirectoryEntry({
        orgId: organization.id,
        uid: m.uid,
        displayName: m.displayName || m.username || 'User',
        jobTitle: existing?.jobTitle ?? (m.role === 'manager' ? 'Manager' : 'Supervisor'),
        ptwRoles: nextRoles,
        siteIds: m.siteIds ?? [],
        active: m.status === 'active',
      });
      await onChanged();
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setRoleBusyUid(null);
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={(e) => { void handleSaveSettings(e); }} className="space-y-4 rounded-2xl border border-[#d6dedc] bg-white p-5 dark:border-[#273438] dark:bg-[#172023]">
        <h2 className="text-base font-bold">{ar ? 'إعدادات تصاريح العمل والترقيم' : 'Paramètres PTW et numérotation'}</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold">{ar ? 'بادئة رقم التصريح' : 'Préfixe'}</label>
            <input
              dir="ltr"
              value={prefix}
              onChange={(e) => setPrefix(e.target.value.toUpperCase())}
              className="min-h-[44px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 font-mono text-sm dark:border-[#324247] dark:bg-[#0f1517]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">{ar ? 'تنبيه قرب الانتهاء (بالساعات)' : 'Alerte expiration (h)'}</label>
            <input
              type="number"
              min={1}
              max={72}
              value={expiringHours}
              onChange={(e) => setExpiringHours(Number(e.target.value))}
              className="min-h-[44px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="flex items-center gap-2 text-xs font-semibold">
            <input type="checkbox" checked={includeTypeCode} onChange={(e) => setIncludeTypeCode(e.target.checked)} className="h-4 w-4 accent-[#0f4c5c]" />
            <span>{ar ? 'تضمين رمز النوع في الرقم (مثال: PTW-2026-HW-0001)' : 'Inclure le code type'}</span>
          </label>
          <label className="flex items-center gap-2 text-xs font-semibold">
            <input type="checkbox" checked={managerHasAllRoles} onChange={(e) => setManagerHasAllRoles(e.target.checked)} className="h-4 w-4 accent-[#0f4c5c]" />
            <span>{ar ? 'المدير يملك جميع صلاحيات الاعتماد تلقائياً' : 'Le gestionnaire a tous les rôles PTW'}</span>
          </label>
          <label className="flex items-center gap-2 text-xs font-semibold">
            <input type="checkbox" checked={requireResumeApproval} onChange={(e) => setRequireResumeApproval(e.target.checked)} className="h-4 w-4 accent-[#0f4c5c]" />
            <span>{ar ? 'موافقة مُصدر التصريح مطلوبة للاستئناف' : 'Approbation requise pour reprise'}</span>
          </label>
          <label className="flex items-center gap-2 text-xs font-semibold">
            <input type="checkbox" checked={requireExtensionReassessment} onChange={(e) => setRequireExtensionReassessment(e.target.checked)} className="h-4 w-4 accent-[#0f4c5c]" />
            <span>{ar ? 'إعادة تقييم المخاطر عند طلب التمديد' : 'Réévaluation requise pour extension'}</span>
          </label>
        </div>

        {/* Risk matrix */}
        <div className="space-y-2 border-t border-[#e3eae8] pt-3 dark:border-[#243237]">
          <h3 className="text-sm font-bold">{ar ? 'مصفوفة تقييم المخاطر' : 'Matrice des risques'}</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label className="text-xs font-semibold">
              {ar ? 'حجم المصفوفة' : 'Taille'}
              <select value={matrixSize} onChange={(e) => setMatrixSize(Number(e.target.value) as 3 | 4 | 5)} className="mt-1 min-h-[42px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-2 text-sm dark:border-[#324247] dark:bg-[#0f1517]">
                <option value={3}>3×3</option>
                <option value={4}>4×4</option>
                <option value={5}>5×5</option>
              </select>
            </label>
            <label className="text-xs font-semibold">
              {ar ? 'الحد الأعلى للمنخفض' : 'Max Faible'}
              <input type="number" min={1} max={25} value={lowMax} onChange={(e) => setLowMax(Number(e.target.value))} className="mt-1 min-h-[42px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-2 text-sm dark:border-[#324247] dark:bg-[#0f1517]" />
            </label>
            <label className="text-xs font-semibold">
              {ar ? 'الحد الأعلى للمتوسط' : 'Max Moyen'}
              <input type="number" min={lowMax} max={25} value={mediumMax} onChange={(e) => setMediumMax(Number(e.target.value))} className="mt-1 min-h-[42px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-2 text-sm dark:border-[#324247] dark:bg-[#0f1517]" />
            </label>
            <label className="text-xs font-semibold">
              {ar ? 'الحد الأعلى للمرتفع' : 'Max Élevé'}
              <input type="number" min={mediumMax} max={25} value={highMax} onChange={(e) => setHighMax(Number(e.target.value))} className="mt-1 min-h-[42px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-2 text-sm dark:border-[#324247] dark:bg-[#0f1517]" />
            </label>
          </div>
        </div>

        {/* Org logo for PDF/print */}
        <div className="flex flex-wrap items-center gap-3 border-t border-[#e3eae8] pt-3 dark:border-[#243237]">
          {orgLogo && <img src={orgLogo} alt="logo" className="h-12 w-auto rounded border bg-white p-1" />}
          <label className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl border border-[#d6dedc] px-3 text-xs font-semibold">
            <ImagePlus className="h-4 w-4" aria-hidden="true" />
            <span>{ar ? 'رفع شعار المؤسسة للتقارير' : 'Logo entreprise (rapports)'}</span>
            <input type="file" accept="image/*" className="hidden" onChange={(e) => { void handleLogoUpload(e); }} />
          </label>
        </div>

        <button type="submit" disabled={busy} className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#0f4c5c] px-5 text-sm font-bold text-white disabled:opacity-50 dark:bg-[#3f93a6] dark:text-[#0f1517]">
          <Save className="h-4 w-4" aria-hidden="true" />
          <span>{busy ? '...' : (ar ? 'حفظ الإعدادات' : 'Enregistrer')}</span>
        </button>
      </form>

      {/* PTW Role Directory */}
      <section className="space-y-3 rounded-2xl border border-[#d6dedc] bg-white p-5 dark:border-[#273438] dark:bg-[#172023]">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-[#0f4c5c] dark:text-[#66bccf]" aria-hidden="true" />
          <div>
            <h2 className="text-base font-bold">{ar ? 'صلاحيات وأدوار PTW للأعضاء' : 'Rôles PTW des membres'}</h2>
            <p className="text-xs text-[#546469] dark:text-[#95a6ab]">
              {ar ? 'عيّن لكل مدير أو مشرف أدوار الاعتماد والتحقق المسموح له بها.' : 'Attribuez les rôles d’approbation PTW à chaque membre.'}
            </p>
          </div>
        </div>
        <div className="divide-y divide-[#e3eae8] dark:divide-[#243237]">
          {members.filter((m) => m.status === 'active' && m.role !== 'viewer').map((m) => {
            const dir = directory.find((d) => d.uid === m.uid);
            const assigned = dir?.ptwRoles ?? [];
            return (
              <div key={m.uid} className="space-y-2 py-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-bold">
                    {m.displayName}
                    <span className="ms-2 text-xs font-normal text-[#546469]">({m.role})</span>
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_PTW_ROLES.map((r) => {
                    const active = assigned.includes(r);
                    return (
                      <button
                        key={r}
                        type="button"
                        disabled={roleBusyUid === m.uid}
                        onClick={() => { void toggleMemberRole(m, r); }}
                        className={`min-h-[34px] rounded-lg border px-2.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                          active
                            ? 'border-[#0f4c5c] bg-[#e2eef1] text-[#0f4c5c] dark:bg-[#1e353b] dark:text-[#8fd3e2]'
                            : 'border-[#d6dedc] text-[#546469] dark:border-[#324247] dark:text-[#95a6ab]'
                        }`}
                      >
                        {getPtwRoleLabel(r, locale)}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
