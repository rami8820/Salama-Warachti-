import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  CalendarClock,
  CheckCircle2,
  Clock,
  PauseCircle,
  Play,
  PlayCircle,
  Plus,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getFriendlyErrorMessage } from '../lib/firebase';
import {
  createSchedule,
  deleteSchedule,
  evaluateSchedules,
  setScheduleStatus,
  updateSchedule,
} from '../services/scheduleService';
import type {
  ChecklistTemplate,
  Inspection,
  InspectionSchedule,
  InspectionShift,
  ScheduleFrequency,
  Site,
} from '../types';
import { ConfirmDialog } from './ConfirmDialog';

export function SchedulesView({
  schedules,
  sites,
  templates,
  inspections,
  loading,
  onRunScheduled,
  onChanged,
}: {
  schedules: InspectionSchedule[];
  sites: Site[];
  templates: ChecklistTemplate[];
  inspections: Inspection[];
  loading: boolean;
  onRunScheduled: (siteId: string, templateId: string, shift: InspectionShift) => void;
  onChanged: () => Promise<void>;
}) {
  const { organization, member, locale, t, notify } = useApp();
  const isManager = member?.role === 'manager';
  const isViewer = member?.role === 'viewer';
  const activeSites = useMemo(() => sites.filter((s) => s.status === 'active'), [sites]);
  const activeTemplates = useMemo(() => templates.filter((tpl) => tpl.status === 'active'), [templates]);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<InspectionSchedule | null>(null);
  const [deleting, setDeleting] = useState<InspectionSchedule | null>(null);
  const [busy, setBusy] = useState(false);

  const [siteId, setSiteId] = useState(activeSites[0]?.id ?? '');
  const [templateId, setTemplateId] = useState(activeTemplates[0]?.id ?? '');
  const [frequency, setFrequency] = useState<ScheduleFrequency>('daily');
  const [dayOfWeek, setDayOfWeek] = useState(0);
  const [shift, setShift] = useState<InspectionShift>('morning');

  const evaluatedMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof evaluateSchedules>[number]>();
    for (const item of evaluateSchedules(schedules, inspections)) {
      map.set(item.schedule.id, item);
    }
    return map;
  }, [inspections, schedules]);

  const dayNames = [t.day0, t.day1, t.day2, t.day3, t.day4, t.day5, t.day6];
  const shiftLabel = (s: InspectionShift) =>
    s === 'morning' ? t.shiftMorning : s === 'evening' ? t.shiftEvening : t.shiftNight;

  const openCreate = () => {
    setEditing(null);
    setSiteId(activeSites[0]?.id ?? '');
    setTemplateId(activeTemplates[0]?.id ?? '');
    setFrequency('daily');
    setDayOfWeek(0);
    setShift('morning');
    setFormOpen(true);
  };

  const openEdit = (sch: InspectionSchedule) => {
    setEditing(sch);
    setSiteId(sch.siteId);
    setTemplateId(sch.templateId);
    setFrequency(sch.frequency);
    setDayOfWeek(sch.dayOfWeek);
    setShift(sch.shift);
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organization || !member) return;
    const site = activeSites.find((s) => s.id === siteId);
    const tpl = activeTemplates.find((tp) => tp.id === templateId);
    if (!site || !tpl) {
      notify('error', t.errRequiredField);
      return;
    }

    setBusy(true);
    try {
      if (editing) {
        await updateSchedule({
          orgId: organization.id,
          actor: member,
          schedule: editing,
          siteId: site.id,
          siteName: site.name,
          templateId: tpl.id,
          templateTitle: tpl.title,
          frequency,
          dayOfWeek,
          shift,
        });
        notify('success', t.scheduleUpdatedSuccess);
      } else {
        await createSchedule({
          orgId: organization.id,
          actor: member,
          siteId: site.id,
          siteName: site.name,
          templateId: tpl.id,
          templateTitle: tpl.title,
          frequency,
          dayOfWeek,
          shift,
        });
        notify('success', t.scheduleCreatedSuccess);
      }
      setFormOpen(false);
      await onChanged();
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleStatus = async (sch: InspectionSchedule) => {
    if (!organization || !member) return;
    setBusy(true);
    try {
      await setScheduleStatus({
        orgId: organization.id,
        actor: member,
        schedule: sch,
        nextStatus: sch.status === 'active' ? 'paused' : 'active',
      });
      await onChanged();
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!organization || !deleting) return;
    setBusy(true);
    try {
      await deleteSchedule(organization.id, deleting.id);
      setDeleting(null);
      notify('success', t.scheduleDeletedSuccess);
      await onChanged();
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{t.schedulesTitle}</h2>
          <p className="text-xs text-[#546469] dark:text-[#95a6ab]">{t.schedulesSubtitle}</p>
        </div>
        {isManager && activeSites.length > 0 && activeTemplates.length > 0 && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#0f4c5c] px-4 text-sm font-bold text-white hover:bg-[#0b3a47] dark:bg-[#3f93a6] dark:text-[#0f1517]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t.newScheduleButton}</span>
          </button>
        )}
      </div>

      {formOpen && (
        <form
          onSubmit={(e) => { void handleSubmit(e); }}
          className="space-y-4 rounded-2xl border border-[#d6dedc] bg-white p-5 dark:border-[#273438] dark:bg-[#172023]"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="sch-site" className="mb-1 block text-xs font-semibold">{t.selectSiteLabel}</label>
              <select
                id="sch-site"
                value={siteId}
                onChange={(e) => setSiteId(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
              >
                {activeSites.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="sch-tpl" className="mb-1 block text-xs font-semibold">{t.tabTemplates}</label>
              <select
                id="sch-tpl"
                value={templateId}
                onChange={(e) => setTemplateId(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
              >
                {activeTemplates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>{tpl.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="sch-freq" className="mb-1 block text-xs font-semibold">{t.scheduleFrequencyLabel}</label>
              <select
                id="sch-freq"
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as ScheduleFrequency)}
                className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
              >
                <option value="daily">{t.frequencyDaily}</option>
                <option value="weekly">{t.frequencyWeekly}</option>
              </select>
            </div>
            {frequency === 'weekly' && (
              <div>
                <label htmlFor="sch-day" className="mb-1 block text-xs font-semibold">{t.scheduleDayLabel}</label>
                <select
                  id="sch-day"
                  value={dayOfWeek}
                  onChange={(e) => setDayOfWeek(Number(e.target.value))}
                  className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                >
                  {dayNames.map((name, idx) => (
                    <option key={idx} value={idx}>{name}</option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label htmlFor="sch-shift" className="mb-1 block text-xs font-semibold">{t.shiftLabel}</label>
              <select
                id="sch-shift"
                value={shift}
                onChange={(e) => setShift(e.target.value as InspectionShift)}
                className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
              >
                <option value="morning">{t.shiftMorning}</option>
                <option value="evening">{t.shiftEvening}</option>
                <option value="night">{t.shiftNight}</option>
              </select>
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="min-h-[48px] rounded-xl border border-[#d6dedc] px-5 text-sm font-semibold dark:border-[#324247]"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[48px] rounded-xl bg-[#0f4c5c] px-6 text-sm font-bold text-white hover:bg-[#0b3a47] disabled:opacity-50 dark:bg-[#3f93a6] dark:text-[#0f1517]"
            >
              {busy ? t.saving : t.save}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-2xl bg-[#e6ecea] dark:bg-[#172023]" />
          ))}
        </div>
      ) : schedules.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#c7d2cf] bg-white p-8 text-center dark:border-[#2e3d42] dark:bg-[#172023]">
          <CalendarClock className="mx-auto h-7 w-7 text-[#546469] dark:text-[#95a6ab]" aria-hidden="true" />
          <p className="mt-3 text-sm text-[#546469] dark:text-[#b4c2c6]">{t.schedulesEmpty}</p>
        </div>
      ) : (
        <div className="divide-y divide-[#e3eae8] overflow-hidden rounded-2xl border border-[#d6dedc] bg-white dark:divide-[#243237] dark:border-[#273438] dark:bg-[#172023]">
          {schedules.map((sch) => {
            const ev = evaluatedMap.get(sch.id);
            const isPaused = sch.status === 'paused';
            const stateBadge = isPaused
              ? { label: t.scheduleStatusPaused, Icon: PauseCircle, cls: 'text-[#546469] dark:text-[#95a6ab]' }
              : ev?.state === 'missed'
              ? { label: t.scheduleStateMissed, Icon: AlertOctagon, cls: 'text-red-700 dark:text-red-300' }
              : ev?.state === 'completed'
              ? { label: t.scheduleStateCompleted, Icon: CheckCircle2, cls: 'text-emerald-700 dark:text-emerald-300' }
              : { label: t.scheduleStateDue, Icon: Clock, cls: 'text-amber-700 dark:text-amber-300' };
            const StateIcon = stateBadge.Icon;

            return (
              <div key={sch.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{sch.templateTitle}</p>
                    <span className={`inline-flex items-center gap-1 text-xs font-semibold ${stateBadge.cls}`}>
                      <StateIcon className="h-4 w-4" aria-hidden="true" />
                      <span>{stateBadge.label}</span>
                    </span>
                  </div>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[#546469] dark:text-[#95a6ab]">
                    <span>{sch.siteName}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {sch.frequency === 'daily'
                        ? t.frequencyDaily
                        : `${t.frequencyWeekly} (${dayNames[sch.dayOfWeek] ?? ''})`}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{shiftLabel(sch.shift)}</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!isViewer && !isPaused && ev?.state !== 'completed' && (
                    <button
                      type="button"
                      onClick={() => onRunScheduled(sch.siteId, sch.templateId, sch.shift)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#0f4c5c] px-3.5 text-xs font-bold text-white hover:bg-[#0b3a47] dark:bg-[#3f93a6] dark:text-[#0f1517]"
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.runNowButton}</span>
                    </button>
                  )}

                  {isManager && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEdit(sch)}
                        className="min-h-[44px] rounded-xl border border-[#d6dedc] px-3 text-xs font-semibold hover:bg-[#ecf0ee] dark:border-[#324247] dark:hover:bg-[#1f2c30]"
                      >
                        {t.edit}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => { void handleToggleStatus(sch); }}
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[#d6dedc] px-3 text-xs font-semibold hover:bg-[#ecf0ee] dark:border-[#324247] dark:hover:bg-[#1f2c30]"
                      >
                        {isPaused ? <PlayCircle className="h-4 w-4" aria-hidden="true" /> : <PauseCircle className="h-4 w-4" aria-hidden="true" />}
                        <span>{isPaused ? t.scheduleResumeButton : t.schedulePauseButton}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setDeleting(sch)}
                        aria-label={t.delete}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-red-200 text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        title={t.scheduleDeleteConfirmTitle}
        description={t.scheduleDeleteConfirmDesc}
        confirmLabel={t.delete}
        cancelLabel={t.cancel}
        destructive
        busy={busy}
        onCancel={() => setDeleting(null)}
        onConfirm={() => { void handleDelete(); }}
      />
    </div>
  );
}
