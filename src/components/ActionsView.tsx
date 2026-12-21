import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  MessageSquare,
  Send,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatDateTime } from '../i18n/translations';
import { getFriendlyErrorMessage } from '../lib/firebase';
import { compressImageFile } from '../lib/imageUtils';
import { FIELD_LIMITS } from '../lib/validation';
import {
  addActionComment,
  completeActionWithPhoto,
  isActionOverdue,
  loadActionComments,
  loadActionPhotos,
  loadInspectionPhoto,
  updateActionDetails,
} from '../services/inspectionService';
import type { ActionComment, CorrectiveAction, Member, Site } from '../types';

type StatusFilter = 'all' | 'open' | 'overdue' | 'done';

export function ActionsView({
  actions,
  sites,
  members,
  loading,
  onChanged,
}: {
  actions: CorrectiveAction[];
  sites: Site[];
  members: Member[];
  loading: boolean;
  onChanged: () => Promise<void>;
}) {
  const { organization, member, locale, t, notify } = useApp();
  const isViewer = member?.role === 'viewer';
  const isSupervisor = member?.role === 'supervisor';
  const BackIcon = locale === 'ar' ? ChevronRight : ChevronLeft;

  const [siteFilter, setSiteFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [selected, setSelected] = useState<CorrectiveAction | null>(null);

  // Detail state
  const [beforePhoto, setBeforePhoto] = useState<string | null>(null);
  const [afterPhoto, setAfterPhoto] = useState<string | null>(null);
  const [pendingAfterPhoto, setPendingAfterPhoto] = useState<string | null>(null);
  const [comments, setComments] = useState<ActionComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [editAssignee, setEditAssignee] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editNote, setEditNote] = useState('');
  const [closeNote, setCloseNote] = useState('');
  const [detailLoading, setDetailLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    return actions.filter((a) => {
      if (siteFilter !== 'all' && a.siteId !== siteFilter) return false;
      const overdue = isActionOverdue(a);
      if (statusFilter === 'done' && a.status !== 'done') return false;
      if (statusFilter === 'overdue' && !overdue) return false;
      if (statusFilter === 'open' && (a.status !== 'open' || overdue)) return false;
      return true;
    });
  }, [actions, siteFilter, statusFilter]);

  useEffect(() => {
    if (!selected || !organization) return;
    setEditAssignee(selected.assigneeName);
    setEditDueDate(selected.dueDate);
    setEditNote(selected.note);
    setCloseNote(selected.note);
    setPendingAfterPhoto(null);
    setBeforePhoto(null);
    setAfterPhoto(null);
    setComments([]);

    let cancelled = false;
    setDetailLoading(true);
    void Promise.all([
      selected.beforePhotoId
        ? loadInspectionPhoto(organization.id, selected.inspectionId, selected.beforePhotoId)
        : Promise.resolve(null),
      loadActionPhotos(organization.id, selected.id),
      loadActionComments(organization.id, selected.id),
    ])
      .then(([beforeDoc, actPhotos, cmts]) => {
        if (cancelled) return;
        if (beforeDoc) setBeforePhoto(beforeDoc.dataUrl);
        const afterDoc = actPhotos.find((p) => p.kind === 'after');
        if (afterDoc) setAfterPhoto(afterDoc.dataUrl);
        setComments(cmts);
      })
      .catch((err) => {
        if (!cancelled) notify('error', getFriendlyErrorMessage(err, locale));
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [locale, notify, organization, selected]);

  const statusMeta = (action: CorrectiveAction) => {
    if (action.status === 'done') {
      return {
        label: t.statusDone,
        icon: CheckCircle2,
        cls: 'text-emerald-800 dark:text-emerald-300',
      };
    }
    if (isActionOverdue(action)) {
      return {
        label: t.statusOverdue,
        icon: AlertOctagon,
        cls: 'text-red-800 dark:text-red-300',
      };
    }
    return {
      label: t.statusOpen,
      icon: Clock,
      cls: 'text-amber-800 dark:text-amber-300',
    };
  };

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organization || !member || !selected) return;
    setBusy(true);
    try {
      const matchedMember = members.find(
        (m) => m.displayName.trim().toLowerCase() === editAssignee.trim().toLowerCase()
      );
      await updateActionDetails({
        orgId: organization.id,
        actor: member,
        action: selected,
        assigneeUid: !isSupervisor ? matchedMember?.uid : undefined,
        assigneeName: editAssignee,
        dueDate: editDueDate,
        note: editNote,
      });
      setSelected({
        ...selected,
        assigneeUid: !isSupervisor ? matchedMember?.uid : selected.assigneeUid,
        assigneeName: isSupervisor ? selected.assigneeName : editAssignee,
        dueDate: isSupervisor ? selected.dueDate : editDueDate,
        note: editNote,
      });
      notify('success', t.actionUpdatedSuccess);
      await onChanged();
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const handlePickAfterPhoto = async (file: File | null) => {
    if (!file) return;
    setBusy(true);
    try {
      const compressed = await compressImageFile(file);
      setPendingAfterPhoto(compressed.dataUrl);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'INVALID_IMAGE_TYPE') notify('error', t.photoInvalidType);
      else if (code === 'IMAGE_TOO_LARGE') notify('error', t.photoTooLargeError);
      else notify('error', t.errGeneric);
    } finally {
      setBusy(false);
    }
  };

  const handleMarkDone = async () => {
    if (!organization || !member || !selected) return;
    setBusy(true);
    try {
      await completeActionWithPhoto({
        orgId: organization.id,
        actor: member,
        action: selected,
        afterPhotoDataUrl: pendingAfterPhoto,
        note: closeNote.trim() ? closeNote : undefined,
      });
      notify('success', t.markDoneSuccess);
      setSelected({
        ...selected,
        status: 'done',
        note: closeNote.trim() ? closeNote : selected.note,
      });
      if (pendingAfterPhoto) setAfterPhoto(pendingAfterPhoto);
      setPendingAfterPhoto(null);
      await onChanged();
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organization || !member || !selected || !commentText.trim()) return;
    setBusy(true);
    try {
      const created = await addActionComment({
        orgId: organization.id,
        actor: member,
        actionId: selected.id,
        text: commentText.trim(),
      });
      setComments((prev) => [...prev, created]);
      setCommentText('');
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  // ---------- DETAIL VIEW ----------
  if (selected) {
    const meta = statusMeta(selected);
    const StatusIcon = meta.icon;

    return (
      <div className="space-y-5">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setSelected(null)}
            aria-label={t.back}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#d6dedc] bg-white hover:bg-[#ecf0ee] dark:border-[#273438] dark:bg-[#172023]"
          >
            <BackIcon className="h-5 w-5" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{t.actionDetailTitle}</h1>
            <p className="text-xs text-[#546469] dark:text-[#95a6ab]">
              {selected.siteName}
              <span className="mx-2 opacity-50" aria-hidden="true">·</span>
              <span className={`inline-flex items-center gap-1 font-semibold ${meta.cls}`}>
                <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                {meta.label}
              </span>
            </p>
          </div>
        </div>

        <section className="space-y-3 rounded-2xl border border-[#d6dedc] bg-white p-5 dark:border-[#273438] dark:bg-[#172023]">
          {selected.critical && (
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-300">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              {t.criticalShort}
            </p>
          )}
          <h2 className="text-lg font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{selected.title}</h2>
          {selected.note && (
            <p className="text-sm text-[#546469] dark:text-[#b4c2c6]">{selected.note}</p>
          )}
          <p className="text-xs text-[#546469] dark:text-[#95a6ab]">
            <span>{t.assigneeLabel}: {selected.assigneeName || '—'}</span>
            <span className="mx-2 opacity-50" aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{t.dueDateLabel}: {selected.dueDate}</span>
          </p>
        </section>

        {/* Before & After Photos */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023]">
            <p className="mb-2 text-sm font-bold">{t.beforePhotoTitle}</p>
            {detailLoading ? (
              <div className="h-40 animate-pulse rounded-xl bg-[#e6ecea] dark:bg-[#0f1517]" />
            ) : beforePhoto ? (
              <img src={beforePhoto} alt={t.beforePhotoTitle} className="max-h-56 w-full rounded-xl object-cover" />
            ) : (
              <p className="py-8 text-center text-xs text-[#546469]">{t.noPhotoAttached}</p>
            )}
          </div>

          <div className="rounded-2xl border border-[#d6dedc] bg-white p-4 dark:border-[#273438] dark:bg-[#172023]">
            <p className="mb-2 text-sm font-bold">{t.afterPhotoTitle}</p>
            {detailLoading ? (
              <div className="h-40 animate-pulse rounded-xl bg-[#e6ecea] dark:bg-[#0f1517]" />
            ) : afterPhoto ? (
              <img src={afterPhoto} alt={t.afterPhotoTitle} className="max-h-56 w-full rounded-xl object-cover" />
            ) : pendingAfterPhoto ? (
              <img src={pendingAfterPhoto} alt={t.afterPhotoTitle} className="max-h-56 w-full rounded-xl object-cover" />
            ) : (
              <p className="py-8 text-center text-xs text-[#546469]">{t.noPhotoAttached}</p>
            )}
          </div>
        </section>

        {/* Editable fields & Mark Done for non-viewers while open */}
        {!isViewer && selected.status === 'open' && (
          <>
            <form
              onSubmit={(e) => { void handleSaveDetails(e); }}
              className="space-y-4 rounded-2xl border border-[#d6dedc] bg-white p-5 dark:border-[#273438] dark:bg-[#172023]"
            >
              {!isSupervisor && (
                <>
                  <div>
                    <label htmlFor="det-assignee" className="mb-1 block text-xs font-semibold">{t.assigneeLabel}</label>
                    <input
                      id="det-assignee"
                      type="text"
                      list="det-members-list"
                      maxLength={FIELD_LIMITS.assigneeNameMax}
                      value={editAssignee}
                      onChange={(e) => setEditAssignee(e.target.value)}
                      className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                    />
                    <datalist id="det-members-list">
                      {members.map((m) => (
                        <option key={m.uid} value={m.displayName} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label htmlFor="det-due" className="mb-1 block text-xs font-semibold">{t.dueDateLabel}</label>
                    <input
                      id="det-due"
                      type="date"
                      dir="ltr"
                      value={editDueDate}
                      onChange={(e) => setEditDueDate(e.target.value)}
                      className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 font-mono text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                    />
                  </div>
                </>
              )}
              <div>
                <label htmlFor="det-note" className="mb-1 block text-xs font-semibold">{t.noteLabel}</label>
                <textarea
                  id="det-note"
                  rows={2}
                  maxLength={FIELD_LIMITS.noteMax}
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  className="w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] p-3 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[48px] w-full rounded-xl border border-[#0f4c5c] text-sm font-semibold text-[#0f4c5c] hover:bg-[#eef5f7] disabled:opacity-50 dark:border-[#5eb3c6] dark:text-[#8fd3e2]"
              >
                {t.save}
              </button>
            </form>

            {/* Mark Done with Photo */}
            <section className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 dark:border-emerald-900 dark:bg-emerald-950/25">
              <p className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">{t.markDonePhotoHint}</p>
              <label className="flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-emerald-500 bg-white px-4 text-sm font-semibold text-emerald-800 dark:bg-[#172023] dark:text-emerald-300">
                <Camera className="h-5 w-5" aria-hidden="true" />
                <span>{pendingAfterPhoto ? t.changePhoto : t.takeOrPickPhoto}</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    void handlePickAfterPhoto(f);
                    e.target.value = '';
                  }}
                />
              </label>
              <div>
                <label htmlFor="close-note" className="mb-1 block text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                  {t.supCloseNoteLabel}
                </label>
                <textarea
                  id="close-note"
                  rows={2}
                  maxLength={FIELD_LIMITS.noteMax}
                  value={closeNote}
                  onChange={(e) => setCloseNote(e.target.value)}
                  placeholder={t.supCloseNotePlaceholder}
                  className="w-full rounded-xl border border-emerald-300 bg-white p-3 text-sm dark:border-emerald-900 dark:bg-[#0f1517]"
                />
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => { void handleMarkDone(); }}
                className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                <span>{t.markDoneButton}</span>
              </button>
            </section>
          </>
        )}

        {/* Comments */}
        <section className="space-y-3 rounded-2xl border border-[#d6dedc] bg-white p-5 dark:border-[#273438] dark:bg-[#172023]">
          <h3 className="flex items-center gap-2 text-sm font-bold">
            <MessageSquare className="h-4 w-4 text-[#0f4c5c] dark:text-[#66bccf]" aria-hidden="true" />
            <span>{t.commentsTitle} ({comments.length})</span>
          </h3>

          {comments.length === 0 ? (
            <p className="text-xs text-[#546469] dark:text-[#95a6ab]">{t.commentsEmpty}</p>
          ) : (
            <div className="space-y-2.5">
              {comments.map((c) => (
                <div key={c.id} className="rounded-xl bg-[#f4f6f5] p-3 dark:bg-[#0f1517]">
                  <p className="text-xs font-semibold text-[#1e2a2e] dark:text-[#edf2f0]">
                    {c.authorName}
                    <span className="mx-2 opacity-50" aria-hidden="true">·</span>
                    <span className="font-mono font-normal text-[#546469] tabular-nums">
                      {formatDateTime(c.createdAt, locale)}
                    </span>
                  </p>
                  <p className="mt-1 text-sm text-[#1e2a2e] dark:text-[#d1dde0]">{c.text}</p>
                </div>
              ))}
            </div>
          )}

          {!isViewer && (
            <form onSubmit={(e) => { void handleAddComment(e); }} className="flex gap-2 pt-2">
              <input
                type="text"
                maxLength={FIELD_LIMITS.commentMax}
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder={t.commentPlaceholder}
                className="min-h-[48px] flex-1 rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm dark:border-[#324247] dark:bg-[#0f1517]"
              />
              <button
                type="submit"
                disabled={busy || !commentText.trim()}
                aria-label={t.addComment}
                className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#0f4c5c] text-white disabled:opacity-50 dark:bg-[#3f93a6] dark:text-[#0f1517]"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
          )}
        </section>
      </div>
    );
  }

  // ---------- LIST VIEW ----------
  const openCount = actions.filter((a) => a.status === 'open' && !isActionOverdue(a)).length;
  const overdueCount = actions.filter((a) => isActionOverdue(a)).length;
  const doneCount = actions.filter((a) => a.status === 'done').length;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{t.actionsTitle}</h1>
        <p className="text-sm text-[#546469] dark:text-[#95a6ab]">{t.actionsSubtitle}</p>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1 rounded-xl bg-[#e6ecea] p-1 dark:bg-[#172023]">
          {(
            [
              { id: 'all', label: `${t.all} (${actions.length})` },
              { id: 'open', label: `${t.statusOpen} (${openCount})` },
              { id: 'overdue', label: `${t.statusOverdue} (${overdueCount})` },
              { id: 'done', label: `${t.statusDone} (${doneCount})` },
            ] as Array<{ id: StatusFilter; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`min-h-[42px] rounded-lg px-3 text-xs font-semibold ${
                statusFilter === tab.id
                  ? 'bg-white text-[#0f4c5c] shadow-sm dark:bg-[#243237] dark:text-[#edf2f0]'
                  : 'text-[#546469] dark:text-[#95a6ab]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <select
          aria-label={t.selectSiteLabel}
          value={siteFilter}
          onChange={(e) => setSiteFilter(e.target.value)}
          className="min-h-[44px] rounded-xl border border-[#d6dedc] bg-white px-3 text-sm dark:border-[#324247] dark:bg-[#172023]"
        >
          <option value="all">{t.all}</option>
          {sites.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-2xl bg-[#e6ecea] dark:bg-[#172023]" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#c7d2cf] bg-white p-8 text-center text-sm text-[#546469] dark:border-[#2e3d42] dark:bg-[#172023]">
          {t.actionsEmpty}
        </div>
      ) : (
        <div className="divide-y divide-[#e3eae8] overflow-hidden rounded-2xl border border-[#d6dedc] bg-white dark:divide-[#243237] dark:border-[#273438] dark:bg-[#172023]">
          {filtered.map((action) => {
            const meta = statusMeta(action);
            const StatusIcon = meta.icon;
            return (
              <button
                key={action.id}
                type="button"
                onClick={() => setSelected(action)}
                className="flex w-full flex-col gap-1.5 p-4 text-start transition-colors hover:bg-[#f9fbfa] dark:hover:bg-[#1c282c]"
              >
                <div className="flex w-full items-start justify-between gap-3">
                  <p className="text-sm font-bold text-[#1e2a2e] dark:text-[#edf2f0]">{action.title}</p>
                  <span className={`inline-flex shrink-0 items-center gap-1 text-xs font-semibold ${meta.cls}`}>
                    <StatusIcon className="h-4 w-4" aria-hidden="true" />
                    <span>{meta.label}</span>
                  </span>
                </div>
                <p className="flex flex-wrap items-center gap-x-2 text-xs text-[#546469] dark:text-[#95a6ab]">
                  <span>{action.siteName}</span>
                  {action.critical && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-red-700 dark:text-red-300">
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                        {t.criticalShort}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>{action.assigneeName || '—'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{action.dueDate}</span>
                </p>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
