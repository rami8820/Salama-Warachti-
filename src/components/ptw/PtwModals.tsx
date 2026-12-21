import React, { useState } from 'react';
import { X } from 'lucide-react';
import { getPtwRoleLabel } from '../../data/seedPtw';
import { useApp } from '../../context/AppContext';
import { addHoursDateTimeInput, areClosureChecksSatisfied } from '../../services/ptwRules';
import type { Permit, PermitApproval, PermitExtension } from '../../types';
import { SignaturePad } from '../SignaturePad';

function ModalFrame({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-[#d6dedc] bg-white p-5 shadow-xl dark:border-[#273438] dark:bg-[#172023] sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[#546469] hover:bg-[#ecf0ee] dark:hover:bg-[#1f2d32]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ApprovalDecisionModal({
  step,
  onClose,
  onSubmit,
}: {
  step: PermitApproval;
  onClose: () => void;
  onSubmit: (payload: {
    decision: 'approved' | 'rejected' | 'returned';
    comment: string;
    reason: string;
    signatureDataUrl: string | null;
  }) => Promise<void>;
}) {
  const { locale } = useApp();
  const ar = locale === 'ar';
  const [decision, setDecision] = useState<'approved' | 'rejected' | 'returned'>('approved');
  const [comment, setComment] = useState('');
  const [reason, setReason] = useState('');
  const [signature, setSignature] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const handleGo = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if ((decision === 'rejected' || decision === 'returned') && reason.trim().length < 3) {
      setErr(ar ? 'يجب ذكر سبب الرفض أو الإرجاع (3 أحرف على الأقل).' : 'Veuillez saisir le motif (min. 3 caractères).');
      return;
    }
    setBusy(true);
    try {
      await onSubmit({ decision, comment, reason, signatureDataUrl: signature });
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalFrame title={`${ar ? 'قرار الاعتماد' : 'Décision'} · ${getPtwRoleLabel(step.role, locale)}`} onClose={onClose}>
      <form onSubmit={(e) => { void handleGo(e); }} className="space-y-4">
        <div className="grid grid-cols-3 gap-2">
          {[
            { id: 'approved' as const, label: ar ? 'موافقة' : 'Approuver', cls: 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200' },
            { id: 'returned' as const, label: ar ? 'إرجاع للتعديل' : 'Retourner', cls: 'border-amber-500 bg-amber-50 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200' },
            { id: 'rejected' as const, label: ar ? 'رفض' : 'Rejeter', cls: 'border-red-500 bg-red-50 text-red-900 dark:bg-red-950/60 dark:text-red-200' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setDecision(opt.id)}
              className={`min-h-[44px] rounded-xl border-2 px-2 text-xs font-bold transition-colors ${
                decision === opt.id ? opt.cls : 'border-[#d6dedc] text-[#546469] dark:border-[#324247] dark:text-[#95a6ab]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {(decision === 'rejected' || decision === 'returned') && (
          <div>
            <label className="mb-1 block text-xs font-semibold">{ar ? 'السبب الإلزامي *' : 'Motif obligatoire *'}</label>
            <textarea
              required
              minLength={3}
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] p-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
            />
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-semibold">{ar ? 'ملاحظات (اختياري)' : 'Commentaire (optionnel)'}</label>
          <textarea
            rows={2}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            className="w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] p-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
          />
        </div>

        <SignaturePad
          label={ar ? 'التوقيع الإلكتروني (اختياري)' : 'Signature (optionnelle)'}
          clearLabel={ar ? 'مسح' : 'Effacer'}
          hint={ar ? 'ارسم توقيعك بالإصبع أو الفأرة.' : 'Signez dans le cadre.'}
          onChange={setSignature}
        />

        {err && <p className="text-xs font-semibold text-red-700 dark:text-red-300">{err}</p>}

        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="min-h-[48px] flex-1 rounded-xl border border-[#d6dedc] text-sm font-semibold dark:border-[#324247]">
            {ar ? 'إلغاء' : 'Annuler'}
          </button>
          <button type="submit" disabled={busy} className="min-h-[48px] flex-1 rounded-xl bg-[#0f4c5c] text-sm font-bold text-white disabled:opacity-60 dark:bg-[#3f93a6] dark:text-[#0f1517]">
            {busy ? (ar ? 'جارٍ الحفظ...' : 'Envoi...') : (ar ? 'تأكيد القرار' : 'Confirmer')}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function ReasonModal({
  title,
  showExtraSuspendFields = false,
  confirmLabel,
  danger = false,
  onClose,
  onSubmit,
}: {
  title: string;
  showExtraSuspendFields?: boolean;
  confirmLabel: string;
  danger?: boolean;
  onClose: () => void;
  onSubmit: (payload: { reason: string; conditions: string; requiredActions: string }) => Promise<void>;
}) {
  const { locale } = useApp();
  const ar = locale === 'ar';
  const [reason, setReason] = useState('');
  const [conditions, setConditions] = useState('');
  const [requiredActions, setRequiredActions] = useState('');
  const [busy, setBusy] = useState(false);

  const handleGo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 3) return;
    setBusy(true);
    try {
      await onSubmit({ reason, conditions, requiredActions });
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalFrame title={title} onClose={onClose}>
      <form onSubmit={(e) => { void handleGo(e); }} className="space-y-3.5">
        <div>
          <label className="mb-1 block text-xs font-semibold">{ar ? 'السبب *' : 'Motif *'}</label>
          <textarea
            required
            minLength={3}
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] p-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
          />
        </div>
        {showExtraSuspendFields && (
          <>
            <div>
              <label className="mb-1 block text-xs font-semibold">{ar ? 'الظروف الطارئة أو الملاحظة الميدانية' : 'Conditions observées'}</label>
              <textarea
                rows={2}
                value={conditions}
                onChange={(e) => setConditions(e.target.value)}
                className="w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] p-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">{ar ? 'الإجراءات المطلوبة قبل الاستئناف' : 'Actions requises avant reprise'}</label>
              <textarea
                rows={2}
                value={requiredActions}
                onChange={(e) => setRequiredActions(e.target.value)}
                className="w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] p-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
              />
            </div>
          </>
        )}
        <div className="flex gap-2 pt-1">
          <button type="button" onClick={onClose} className="min-h-[48px] flex-1 rounded-xl border border-[#d6dedc] text-sm font-semibold dark:border-[#324247]">
            {ar ? 'إلغاء' : 'Annuler'}
          </button>
          <button
            type="submit"
            disabled={busy}
            className={`min-h-[48px] flex-1 rounded-xl text-sm font-bold text-white disabled:opacity-60 ${
              danger ? 'bg-red-700 hover:bg-red-800' : 'bg-[#0f4c5c] hover:bg-[#0b3a47] dark:bg-[#3f93a6] dark:text-[#0f1517]'
            }`}
          >
            {busy ? (ar ? 'جارٍ التنفيذ...' : 'En cours...') : confirmLabel}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function ExtensionRequestModal({
  permit,
  onClose,
  onSubmit,
}: {
  permit: Permit;
  onClose: () => void;
  onSubmit: (payload: {
    requestedEndAt: string;
    reason: string;
    conditionsChanged: boolean;
    conditionsNotes: string;
    risksReverified: boolean;
  }) => Promise<void>;
}) {
  const { locale } = useApp();
  const ar = locale === 'ar';
  const [requestedEndAt, setRequestedEndAt] = useState(addHoursDateTimeInput(permit.plannedEndAt, 4));
  const [reason, setReason] = useState('');
  const [conditionsChanged, setConditionsChanged] = useState(false);
  const [conditionsNotes, setConditionsNotes] = useState('');
  const [risksReverified, setRisksReverified] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleGo = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onSubmit({ requestedEndAt, reason, conditionsChanged, conditionsNotes, risksReverified });
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalFrame title={ar ? 'طلب تمديد صلاحية التصريح' : 'Demande d’extension'} onClose={onClose}>
      <form onSubmit={(e) => { void handleGo(e); }} className="space-y-3.5">
        <div>
          <label className="mb-1 block text-xs font-semibold">{ar ? 'تاريخ ووقت الانتهاء الجديد *' : 'Nouvelle date de fin *'}</label>
          <input
            type="datetime-local"
            dir="ltr"
            required
            value={requestedEndAt}
            onChange={(e) => setRequestedEndAt(e.target.value)}
            className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 font-mono text-sm dark:border-[#324247] dark:bg-[#0f1517]"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold">{ar ? 'سبب التمديد *' : 'Motif *'}</label>
          <textarea
            required
            minLength={3}
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] p-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
          />
        </div>
        <label className="flex cursor-pointer items-center gap-2.5 text-sm">
          <input type="checkbox" checked={conditionsChanged} onChange={(e) => setConditionsChanged(e.target.checked)} className="h-4 w-4 accent-[#0f4c5c]" />
          <span>{ar ? 'هل تغيّرت ظروف العمل أو الموقع؟' : 'Les conditions de travail ont-elles changé ?'}</span>
        </label>
        {conditionsChanged && (
          <textarea
            rows={2}
            value={conditionsNotes}
            onChange={(e) => setConditionsNotes(e.target.value)}
            placeholder={ar ? 'اشرح التغييرات...' : 'Décrivez les changements...'}
            className="w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] p-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
          />
        )}
        <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium">
          <input type="checkbox" checked={risksReverified} onChange={(e) => setRisksReverified(e.target.checked)} className="h-4 w-4 accent-[#0f4c5c]" />
          <span>{ar ? 'تمت إعادة التحقق من المخاطر وتدابير التحكم' : 'Risques et contrôles revérifiés'}</span>
        </label>
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="min-h-[48px] flex-1 rounded-xl border border-[#d6dedc] text-sm font-semibold dark:border-[#324247]">
            {ar ? 'إلغاء' : 'Annuler'}
          </button>
          <button type="submit" disabled={busy} className="min-h-[48px] flex-1 rounded-xl bg-[#0f4c5c] text-sm font-bold text-white disabled:opacity-60 dark:bg-[#3f93a6] dark:text-[#0f1517]">
            {busy ? (ar ? 'جارٍ الإرسال...' : 'Envoi...') : (ar ? 'إرسال الطلب' : 'Soumettre')}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function ExtensionDecisionModal({
  extension,
  onClose,
  onSubmit,
}: {
  extension: PermitExtension;
  onClose: () => void;
  onSubmit: (payload: { decision: 'approved' | 'rejected'; note: string }) => Promise<void>;
}) {
  const { locale } = useApp();
  const ar = locale === 'ar';
  const [decision, setDecision] = useState<'approved' | 'rejected'>('approved');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <ModalFrame title={ar ? 'قرار طلب التمديد' : 'Décision d’extension'} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          void onSubmit({ decision, note }).finally(() => setBusy(false));
        }}
        className="space-y-3.5"
      >
        <p className="text-xs text-[#546469] dark:text-[#95a6ab]" dir="ltr">
          {extension.previousEndAt} → {extension.requestedEndAt} ({extension.extensionHours}h)
        </p>
        <p className="text-sm">{extension.reason}</p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setDecision('approved')}
            className={`min-h-[44px] rounded-xl border-2 text-xs font-bold ${
              decision === 'approved' ? 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200' : 'border-[#d6dedc] dark:border-[#324247]'
            }`}
          >
            {ar ? 'موافقة على التمديد' : 'Approuver'}
          </button>
          <button
            type="button"
            onClick={() => setDecision('rejected')}
            className={`min-h-[44px] rounded-xl border-2 text-xs font-bold ${
              decision === 'rejected' ? 'border-red-500 bg-red-50 text-red-900 dark:bg-red-950/60 dark:text-red-200' : 'border-[#d6dedc] dark:border-[#324247]'
            }`}
          >
            {ar ? 'رفض التمديد' : 'Rejeter'}
          </button>
        </div>
        <textarea
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={ar ? 'ملاحظة القرار...' : 'Note...'}
          className="w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] p-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
        />
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="min-h-[48px] flex-1 rounded-xl border border-[#d6dedc] text-sm font-semibold dark:border-[#324247]">
            {ar ? 'إلغاء' : 'Annuler'}
          </button>
          <button type="submit" disabled={busy} className="min-h-[48px] flex-1 rounded-xl bg-[#0f4c5c] text-sm font-bold text-white disabled:opacity-60 dark:bg-[#3f93a6] dark:text-[#0f1517]">
            {busy ? '...' : (ar ? 'تأكيد' : 'Confirmer')}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function ClosureModal({
  permit,
  onClose,
  onSubmit,
}: {
  permit: Permit;
  onClose: () => void;
  onSubmit: (payload: {
    workCompleted: boolean;
    areaCleared: boolean;
    toolsRemoved: boolean;
    areaSafe: boolean;
    isolationDeisolatedVerified: boolean;
    authorityNotified: boolean;
    notes: string;
    signatureDataUrl: string | null;
  }) => Promise<void>;
}) {
  const { locale } = useApp();
  const ar = locale === 'ar';
  const [checks, setChecks] = useState({
    workCompleted: false,
    areaCleared: false,
    toolsRemoved: false,
    areaSafe: false,
    isolationDeisolatedVerified: !permit.lotoRequired || permit.lotoDeisolated,
    authorityNotified: false,
  });
  const [notes, setNotes] = useState('');
  const [signature, setSignature] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const ready = areClosureChecksSatisfied(checks, permit.lotoRequired);

  const items: Array<{ key: keyof typeof checks; label: string; hide?: boolean }> = [
    { key: 'workCompleted', label: ar ? 'اكتمل العمل المطلوب وفق النطاق المعتمد' : 'Travaux terminés conformément au périmètre' },
    { key: 'areaCleared', label: ar ? 'تم إخلاء المنطقة وتنظيفها من المخلفات' : 'Zone dégagée et nettoyée' },
    { key: 'toolsRemoved', label: ar ? 'تم سحب جميع المعدات والعدد المؤقتة' : 'Outils et équipements retirés' },
    { key: 'areaSafe', label: ar ? 'الموقع آمن بالكامل لاستئناف التشغيل العادي' : 'Zone sécurisée pour la reprise' },
    { key: 'isolationDeisolatedVerified', label: ar ? 'تم التحقق من إزالة جميع نقاط العزل LOTO' : 'Désisolation LOTO vérifiée', hide: !permit.lotoRequired },
    { key: 'authorityNotified', label: ar ? 'تم إشعار مسؤول المنطقة والجهات المعنية بالإغلاق' : 'Autorité de zone notifiée de la clôture' },
  ];

  return (
    <ModalFrame title={ar ? 'الإغلاق والتحقق النهائي للتصريح' : 'Clôture et vérification finale'} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!ready) return;
          setBusy(true);
          void onSubmit({ ...checks, notes, signatureDataUrl: signature }).finally(() => setBusy(false));
        }}
        className="space-y-3.5"
      >
        {permit.lotoRequired && !permit.lotoDeisolated && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
            {ar ? 'لا يمكن إغلاق التصريح قبل تسجيل إزالة العزل لجميع نقاط LOTO من تبويب LOTO.' : 'Impossible de clôturer avant désisolation de tous les points LOTO.'}
          </div>
        )}
        <div className="space-y-2">
          {items.filter((i) => !i.hide).map((item) => (
            <label key={item.key} className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]">
              <input
                type="checkbox"
                checked={checks[item.key]}
                onChange={(e) => setChecks((prev) => ({ ...prev, [item.key]: e.target.checked }))}
                className="h-5 w-5 accent-[#0f4c5c]"
              />
              <span>{item.label}</span>
            </label>
          ))}
        </div>
        <textarea
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder={ar ? 'ملاحظات الإغلاق...' : 'Notes de clôture...'}
          className="w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] p-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
        />
        <SignaturePad
          label={ar ? 'توقيع الإغلاق' : 'Signature de clôture'}
          clearLabel={ar ? 'مسح' : 'Effacer'}
          hint={ar ? 'ارسم توقيعك لتوثيق الإغلاق النهائي.' : 'Signez pour confirmer la clôture.'}
          onChange={setSignature}
        />
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="min-h-[48px] flex-1 rounded-xl border border-[#d6dedc] text-sm font-semibold dark:border-[#324247]">
            {ar ? 'إلغاء' : 'Annuler'}
          </button>
          <button
            type="submit"
            disabled={busy || !ready || (permit.lotoRequired && !permit.lotoDeisolated)}
            className="min-h-[48px] flex-1 rounded-xl bg-[#0f4c5c] text-sm font-bold text-white disabled:opacity-50 dark:bg-[#3f93a6] dark:text-[#0f1517]"
          >
            {busy ? '...' : (ar ? 'إغلاق التصريح نهائياً' : 'Clôturer définitivement')}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}
