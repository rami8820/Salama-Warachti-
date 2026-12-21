import { useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Bell,
  CheckCheck,
  CheckCircle2,
  ClipboardList,
  FileCheck2,
  MapPin,
  ShieldAlert,
  UserX,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatDateTime, formatNumber } from '../i18n/translations';
import { getFriendlyErrorMessage } from '../lib/firebase';
import { markAllNotificationsRead, markNotificationRead } from '../services/notificationService';
import type { AppNotification, NotificationType } from '../types';

export function NotificationsBell({
  notifications,
  errorText,
  errorCode,
  onSelectNotification,
  compact = false,
}: {
  notifications: AppNotification[];
  errorText: string | null;
  errorCode?: string | null;
  onSelectNotification: (notif: AppNotification) => void;
  compact?: boolean;
}) {
  const { organization, member, locale, t, notify } = useApp();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!member || member.role === 'viewer') return null;

  const unreadItems = notifications.filter((n) => !n.read);
  const unreadCount = unreadItems.length;
  const hasHighUnread = unreadItems.some((n) => n.priority === 'high');

  const getTypeLabel = (type: NotificationType): string => {
    switch (type) {
      case 'accident.created': return t.notifTypeAccident;
      case 'near_miss.created': return t.notifTypeNearMiss;
      case 'inspection.critical_failure': return t.notifTypeCriticalInspection;
      case 'action.completed': return t.notifTypeActionCompleted;
      case 'action.assigned': return t.notifTypeActionAssigned;
      case 'supervisor.sites_updated': return t.notifTypeSitesUpdated;
      case 'supervisor.disabled': return t.notifTypeSupervisorDisabled;
      case 'ptw.submitted': return t.notifTypePtwSubmitted;
      case 'ptw.approved': return t.notifTypePtwApproved;
      case 'ptw.rejected': return t.notifTypePtwRejected;
      case 'ptw.returned': return t.notifTypePtwReturned;
      case 'ptw.activated': return t.notifTypePtwActivated;
      case 'ptw.suspended': return t.notifTypePtwSuspended;
      case 'ptw.extension_requested': return t.notifTypePtwExtension;
      case 'ptw.closed': return t.notifTypePtwClosed;
    }
  };

  const getTypeIcon = (type: NotificationType) => {
    switch (type) {
      case 'accident.created':
        return { Icon: AlertOctagon, cls: 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300' };
      case 'near_miss.created':
        return { Icon: ShieldAlert, cls: 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' };
      case 'inspection.critical_failure':
        return { Icon: AlertTriangle, cls: 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300' };
      case 'action.completed':
        return { Icon: CheckCircle2, cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' };
      case 'action.assigned':
        return { Icon: ClipboardList, cls: 'bg-[#e2eef1] text-[#0f4c5c] dark:bg-[#1e353b] dark:text-[#66bccf]' };
      case 'supervisor.sites_updated':
        return { Icon: MapPin, cls: 'bg-[#e2eef1] text-[#0f4c5c] dark:bg-[#1e353b] dark:text-[#66bccf]' };
      case 'supervisor.disabled':
        return { Icon: UserX, cls: 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300' };
      case 'ptw.submitted':
      case 'ptw.extension_requested':
        return { Icon: FileCheck2, cls: 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' };
      case 'ptw.approved':
      case 'ptw.activated':
      case 'ptw.closed':
        return { Icon: FileCheck2, cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' };
      case 'ptw.rejected':
      case 'ptw.returned':
      case 'ptw.suspended':
        return { Icon: FileCheck2, cls: 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300' };
    }
  };

  const getMessageDisplay = (n: AppNotification): string => {
    if (n.type === 'supervisor.sites_updated') {
      return t.notifSitesCountSummary.replace('{count}', n.message);
    }
    return n.message;
  };

  const handleOpenItem = async (n: AppNotification) => {
    setOpen(false);
    if (!n.read && organization && member) {
      try {
        await markNotificationRead(organization.id, member.uid, n.id);
      } catch (err) {
        notify('error', getFriendlyErrorMessage(err, locale));
      }
    }
    onSelectNotification(n);
  };

  const handleMarkAllRead = async () => {
    if (!organization || !member || unreadItems.length === 0) return;
    setBusy(true);
    try {
      await markAllNotificationsRead(
        organization.id,
        member.uid,
        unreadItems.map((n) => n.id)
      );
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`${t.notifTitle}${unreadCount > 0 ? ` (${unreadCount})` : ''}`}
        className={`relative inline-flex items-center justify-center rounded-xl border border-[#d6dedc] bg-white text-[#1e2a2e] transition-colors hover:bg-[#f4f6f5] dark:border-[#273438] dark:bg-[#172023] dark:text-[#edf2f0] dark:hover:bg-[#1f2b30] ${
          compact ? 'h-10 w-10 shrink-0' : 'min-h-[44px] w-full gap-2 px-3'
        }`}
      >
        <Bell className="h-5 w-5 shrink-0" aria-hidden="true" />
        {!compact && <span className="truncate text-sm font-semibold">{t.notifTitle}</span>}
        {unreadCount > 0 && (
          <span
            className={`inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 font-mono text-[11px] font-bold leading-5 text-white tabular-nums ${
              compact ? 'absolute -top-1.5 -end-1.5' : 'ms-auto'
            } ${hasHighUnread ? 'bg-red-600' : 'bg-[#0f4c5c] dark:bg-[#3f93a6] dark:text-[#0f1517]'}`}
          >
            {unreadCount > 99 ? '99+' : formatNumber(unreadCount, locale)}
          </span>
        )}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="notifications-dialog-title"
          onClick={() => setOpen(false)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[#d6dedc] bg-white shadow-xl dark:border-[#273438] dark:bg-[#172023] sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 border-b border-[#e3eae8] px-5 py-4 dark:border-[#243237]">
              <div className="min-w-0">
                <h2
                  id="notifications-dialog-title"
                  className="text-lg font-bold text-[#1e2a2e] dark:text-[#edf2f0]"
                >
                  {t.notifTitle}
                </h2>
                {unreadCount > 0 && (
                  <p className="text-xs font-medium text-[#546469] dark:text-[#95a6ab]">
                    {t.notifUnreadCount.replace('{count}', formatNumber(unreadCount, locale))}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      void handleMarkAllRead();
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#d6dedc] px-3 text-xs font-semibold text-[#0f4c5c] hover:bg-[#eef5f7] disabled:opacity-50 dark:border-[#324247] dark:text-[#66bccf] dark:hover:bg-[#1f2d32]"
                  >
                    <CheckCheck className="h-4 w-4" aria-hidden="true" />
                    <span className="whitespace-nowrap">{t.notifMarkAllRead}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label={t.close}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[#546469] hover:bg-[#ecf0ee] dark:hover:bg-[#1f2d32]"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-3">
              {errorText && (
                <div
                  role="alert"
                  className="mb-3 space-y-1 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{errorText}</span>
                  </div>
                  {errorCode && (
                    <div dir="ltr" className="font-mono text-[11px] opacity-90">
                      <span className="font-bold">{t.diagCodeLabel}:</span> {errorCode}
                    </div>
                  )}
                </div>
              )}

              {notifications.length === 0 ? (
                <div className="p-8 text-center">
                  <Bell className="mx-auto h-8 w-8 text-[#95a6ab]" aria-hidden="true" />
                  <p className="mt-3 text-sm leading-relaxed text-[#546469] dark:text-[#95a6ab]">
                    {member.role === 'manager' ? t.notifEmptyManager : t.notifEmptySupervisor}
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {notifications.map((n) => {
                    const { Icon, cls } = getTypeIcon(n.type);
                    const isUnread = !n.read;
                    const isHigh = n.priority === 'high';
                    return (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          void handleOpenItem(n);
                        }}
                        className={`flex min-h-[64px] w-full items-start gap-3 rounded-2xl border p-3.5 text-start transition-colors ${
                          isUnread
                            ? isHigh
                              ? 'border-red-300 bg-red-50/50 hover:bg-red-50 dark:border-red-900/70 dark:bg-red-950/25'
                              : 'border-[#b9d4da] bg-[#f1f7f9] hover:bg-[#e7f1f4] dark:border-[#2a4a53] dark:bg-[#132328]'
                            : 'border-[#e3eae8] bg-white hover:bg-[#f9fbfa] dark:border-[#243237] dark:bg-[#172023] dark:hover:bg-[#1c282c]'
                        }`}
                      >
                        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${cls}`}>
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-[#1e2a2e] dark:text-[#edf2f0]">
                              {getTypeLabel(n.type)}
                            </span>
                            {isHigh && (
                              <span className="rounded-md bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                {t.notifHighPriorityBadge}
                              </span>
                            )}
                            {isUnread && (
                              <span
                                className="h-2 w-2 rounded-full bg-[#0f4c5c] dark:bg-[#66bccf]"
                                aria-hidden="true"
                              />
                            )}
                          </div>
                          <p className="text-xs font-medium text-[#1e2a2e] dark:text-[#d6e1e4]">
                            {n.title}
                          </p>
                          <p className="line-clamp-2 text-xs text-[#546469] dark:text-[#95a6ab]">
                            {getMessageDisplay(n)}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 pt-0.5 text-[11px] text-[#546469] dark:text-[#95a6ab]">
                            <span>{n.actorName}</span>
                            {n.siteName && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{n.siteName}</span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {formatDateTime(n.createdAt, locale)}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
