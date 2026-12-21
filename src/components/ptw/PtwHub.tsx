import { useCallback, useEffect, useState } from 'react';
import {
  FileCheck2,
  FileSpreadsheet,
  LayoutDashboard,
  ListChecks,
  Settings,
  SlidersHorizontal,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { extractFirestoreDiagnostics, getFriendlyErrorMessage, OperationType } from '../../lib/firebase';
import { ensurePtwBootstrapped } from '../../services/ptwTemplateService';
import type {
  Member,
  Permit,
  PtwDirectoryEntry,
  PtwPermitType,
  PtwSettings,
  PtwTemplate,
  Site,
} from '../../types';
import { PtwDashboardView } from './PtwDashboardView';
import { PtwDetailsView } from './PtwDetailsView';
import { PtwFormView } from './PtwFormView';
import { PtwListView } from './PtwListView';
import { PtwReportsView } from './PtwReportsView';
import { PtwSettingsView } from './PtwSettingsView';
import { PtwTemplatesView } from './PtwTemplatesView';

type PtwSubTab = 'dashboard' | 'list' | 'templates' | 'settings' | 'reports';

interface PtwErrorDetail {
  stage?: string;
  code: string;
  operation: string;
  path: string;
  friendly: string;
}

function getPtwStageLabel(stage: string | undefined, ar: boolean): string {
  if (!stage) return ar ? 'غير محدد' : 'Non précisée';
  if (stage === 'ptwSettings') return ar ? 'تحميل إعدادات PTW' : 'Chargement des paramètres PTW';
  if (stage === 'ptwTypes') return ar ? 'تحميل أنواع التصاريح' : 'Chargement des types PTW';
  if (stage === 'ptwTemplates') return ar ? 'تحميل قوالب PTW' : 'Chargement des modèles PTW';
  if (stage === 'ptwDirectory') return ar ? 'تحميل دليل أدوار PTW' : 'Chargement de l’annuaire PTW';
  if (stage.startsWith('bootstrap:')) return ar ? `تهيئة بيانات PTW (${stage.slice(10)})` : `Initialisation PTW (${stage.slice(10)})`;
  return stage;
}

export function PtwHub({
  permits,
  sites,
  members,
  initialPermitId,
  onConsumeInitialPermit,
  onChanged,
}: {
  permits: Permit[];
  sites: Site[];
  members: Member[];
  initialPermitId?: string | null;
  onConsumeInitialPermit?: () => void;
  onChanged: () => void;
}) {
  const { organization, member, locale, notify } = useApp();
  const ar = locale === 'ar';
  const isManager = member?.role === 'manager';
  const isViewer = member?.role === 'viewer';

  const [subTab, setSubTab] = useState<PtwSubTab>('dashboard');
  const [listFilter, setListFilter] = useState<string>('all');
  const [selectedPermitId, setSelectedPermitId] = useState<string | null>(initialPermitId ?? null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingDraft, setEditingDraft] = useState<Permit | null>(null);

  const [settings, setSettings] = useState<PtwSettings | null>(null);
  const [types, setTypes] = useState<PtwPermitType[]>([]);
  const [templates, setTemplates] = useState<PtwTemplate[]>([]);
  const [directory, setDirectory] = useState<PtwDirectoryEntry[]>([]);
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [metaError, setMetaError] = useState<PtwErrorDetail | null>(null);

  const loadMeta = useCallback(async () => {
    if (!organization || !member) return;
    setLoadingMeta(true);
    setMetaError(null);
    try {
      const res = await ensurePtwBootstrapped(organization.id, member);
      setSettings(res.settings);
      setTypes(res.types);
      setTemplates(res.templates);
      setDirectory(res.directory);
    } catch (err) {
      const diag = extractFirestoreDiagnostics(err, OperationType.GET, `organizations/${organization.id}/ptwSettings/default`);
      const stage = err && typeof err === 'object' && 'ptwStage' in err
        ? String((err as { ptwStage?: unknown }).ptwStage ?? '')
        : undefined;
      const friendly = getFriendlyErrorMessage(err, locale);
      setMetaError({
        stage,
        code: diag.code,
        operation: diag.operation,
        path: diag.path,
        friendly,
      });
      notify('error', friendly);
    } finally {
      setLoadingMeta(false);
    }
  }, [locale, member, notify, organization]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    if (initialPermitId) {
      setSelectedPermitId(initialPermitId);
      setFormOpen(false);
      onConsumeInitialPermit?.();
    }
  }, [initialPermitId, onConsumeInitialPermit]);

  const allowedActiveSites = sites.filter(
    (s) => s.status === 'active' && (isManager || (member?.siteIds ?? []).includes(s.id))
  );
  const canCreate = (isManager || member?.role === 'supervisor') && allowedActiveSites.length > 0;

  if (formOpen && (!isViewer || editingDraft)) {
    return (
      <PtwFormView
        existingPermit={editingDraft}
        sites={sites}
        types={types}
        templates={templates}
        directory={directory}
        settings={settings}
        onBack={() => {
          setFormOpen(false);
          setEditingDraft(null);
        }}
        onSaved={(permitId) => {
          setFormOpen(false);
          setEditingDraft(null);
          setSelectedPermitId(permitId);
          onChanged();
        }}
      />
    );
  }

  if (selectedPermitId) {
    return (
      <PtwDetailsView
        permitId={selectedPermitId}
        templates={templates}
        directory={directory}
        settings={settings}
        onBack={() => setSelectedPermitId(null)}
        onEditDraft={(permit) => {
          setEditingDraft(permit);
          setFormOpen(true);
        }}
        onChanged={onChanged}
      />
    );
  }

  const navItems: Array<{ id: PtwSubTab; label: string; icon: typeof LayoutDashboard; managerOnly?: boolean }> = [
    { id: 'dashboard', label: ar ? 'لوحة PTW' : 'Tableau', icon: LayoutDashboard },
    { id: 'list', label: ar ? 'التصاريح' : 'Permis', icon: FileCheck2 },
    { id: 'reports', label: ar ? 'التقارير' : 'Rapports', icon: FileSpreadsheet },
    { id: 'templates', label: ar ? 'القوالب والأنواع' : 'Modèles', icon: ListChecks, managerOnly: true },
    { id: 'settings', label: ar ? 'الإعدادات والأدوار' : 'Paramètres', icon: Settings, managerOnly: true },
  ];

  const visibleTabs = navItems.filter((n) => !n.managerOnly || isManager);

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#e2eef1] text-[#0f4c5c] dark:bg-[#1e353b] dark:text-[#66bccf]">
            <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#1e2a2e] dark:text-[#edf2f0]">
              {ar ? 'تصاريح العمل (PTW)' : 'Permis de travail (PTW)'}
            </h1>
            <p className="text-xs text-[#546469] dark:text-[#95a6ab]">
              {ar ? 'إدارة المخاطر والعزل LOTO والموافقات الميدانية' : 'Gestion des risques, LOTO et approbations'}
            </p>
          </div>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="no-print flex gap-1.5 overflow-x-auto pb-1">
        {visibleTabs.map((item) => {
          const Icon = item.icon;
          const active = subTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 text-xs font-bold transition-colors ${
                active
                  ? 'bg-[#0f4c5c] text-white dark:bg-[#3f93a6] dark:text-[#0f1517]'
                  : 'border border-[#d6dedc] bg-white text-[#546469] dark:border-[#273438] dark:bg-[#172023] dark:text-[#95a6ab]'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {metaError && (
        <div
          role="alert"
          className="no-print space-y-2 rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-bold">{metaError.friendly}</p>
            <button
              type="button"
              onClick={() => { void loadMeta(); }}
              className="min-h-[38px] rounded-lg border border-red-400 bg-white px-3 text-xs font-bold text-red-900 hover:bg-red-100 dark:border-red-800 dark:bg-red-950 dark:text-red-100"
            >
              {ar ? 'إعادة المحاولة' : 'Réessayer'}
            </button>
          </div>
          <div className="space-y-0.5 text-xs">
            <p>
              <span className="font-semibold">{ar ? 'المرحلة:' : 'Étape :'}</span>{' '}
              {getPtwStageLabel(metaError.stage, ar)}
            </p>
            <p dir="ltr" className="break-all font-mono text-[11px] opacity-90">
              code={metaError.code} · op={metaError.operation} · path={metaError.path}
            </p>
          </div>
        </div>
      )}

      {!loadingMeta && !metaError && member?.role === 'supervisor' && allowedActiveSites.length === 0 && (
        <div className="no-print rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          {ar
            ? 'لا يوجد موقع نشط مُسند إلى حسابك حالياً، لذلك لا يمكنك إنشاء تصريح عمل جديد حتى يُسند لك المدير موقعاً.'
            : 'Aucun site actif n’est assigné à votre compte : la création de permis est désactivée.'}
        </div>
      )}

      {loadingMeta && types.length === 0 ? (
        <div className="space-y-3">
          <div className="h-24 animate-pulse rounded-2xl bg-[#e6ecea] dark:bg-[#172023]" />
          <div className="h-48 animate-pulse rounded-2xl bg-[#e6ecea] dark:bg-[#172023]" />
        </div>
      ) : (
        <>
          {subTab === 'dashboard' && (
            <PtwDashboardView
              permits={permits}
              types={types}
              settings={settings}
              canCreate={canCreate}
              onCreateNew={() => {
                setEditingDraft(null);
                setFormOpen(true);
              }}
              onOpenPermit={(id) => setSelectedPermitId(id)}
              onFilterStatus={(status) => {
                setListFilter(status);
                setSubTab('list');
              }}
            />
          )}
          {subTab === 'list' && (
            <PtwListView
              key={listFilter}
              permits={permits}
              sites={sites}
              types={types}
              settings={settings}
              canCreate={canCreate}
              initialStatusFilter={listFilter}
              onCreateNew={() => {
                setEditingDraft(null);
                setFormOpen(true);
              }}
              onOpenPermit={(id) => setSelectedPermitId(id)}
            />
          )}
          {subTab === 'reports' && <PtwReportsView permits={permits} settings={settings} />}
          {subTab === 'templates' && isManager && (
            <PtwTemplatesView types={types} templates={templates} sites={sites} onChanged={loadMeta} />
          )}
          {subTab === 'settings' && isManager && (
            <PtwSettingsView settings={settings} directory={directory} members={members} onChanged={loadMeta} />
          )}
        </>
      )}
    </div>
  );
}
