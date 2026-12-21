import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { clampString, FIELD_LIMITS, generateDocId } from '../lib/validation';
import type {
  AppNotification,
  Member,
  NotificationEntityType,
  NotificationPriority,
  NotificationRecipientRole,
  NotificationType,
} from '../types';

export function makeNotificationPayload(params: {
  orgId: string;
  recipientRole: NotificationRecipientRole;
  recipientUid?: string;
  type: NotificationType;
  priority: NotificationPriority;
  title: string;
  message: string;
  actor: Member;
  siteId?: string;
  siteName?: string;
  entityType: NotificationEntityType;
  entityId: string;
}) {
  const id = generateDocId('ntf');
  const rawTitle = clampString(params.title || params.type, 160);
  const rawActorName = clampString(params.actor.displayName || params.actor.username || 'User', FIELD_LIMITS.displayNameMax);
  const data: Record<string, unknown> = {
    id,
    organizationId: params.orgId,
    recipientRole: params.recipientRole,
    type: params.type,
    priority: params.priority,
    title: rawTitle.length >= 2 ? rawTitle : clampString(params.type, 160),
    message: clampString(params.message || '—', 300),
    actorUid: params.actor.uid,
    actorName: rawActorName.length >= 2 ? rawActorName : 'User',
    entityType: params.entityType,
    entityId: params.entityId,
    read: false,
    createdAt: serverTimestamp(),
  };
  if (params.recipientUid) data.recipientUid = params.recipientUid;
  if (params.siteId) data.siteId = params.siteId;
  if (params.siteName) data.siteName = clampString(params.siteName, FIELD_LIMITS.siteNameMax);

  return {
    id,
    ref: doc(db, 'organizations', params.orgId, 'notifications', id),
    data,
  };
}

function getMillis(val: unknown): number {
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (val instanceof Date) return val.getTime();
  return 0;
}

export function subscribeNotifications(
  orgId: string,
  member: Member,
  maxItems = 80,
  onData: (
    items: AppNotification[],
    meta: { isInitial: boolean; newHighPriority: AppNotification[]; newItems: AppNotification[] }
  ) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  if (member.role === 'viewer') {
    onData([], { isInitial: true, newHighPriority: [], newItems: [] });
    return () => undefined;
  }

  const colRef = collection(db, 'organizations', orgId, 'notifications');
  const q =
    member.role === 'manager'
      ? query(colRef, where('recipientRole', '==', 'manager'), limit(maxItems))
      : query(
          colRef,
          where('recipientRole', '==', 'supervisor'),
          where('recipientUid', '==', member.uid),
          limit(maxItems)
        );

  let isInitial = true;
  const seenIds = new Set<string>();

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as AppNotification)
        .sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt))
        .slice(0, maxItems);

      const newHighPriority: AppNotification[] = [];
      const newItems: AppNotification[] = [];
      if (isInitial) {
        for (const item of items) seenIds.add(item.id);
      } else {
        for (const change of snap.docChanges()) {
          if (change.type === 'added') {
            const item = change.doc.data() as AppNotification;
            if (!seenIds.has(item.id)) {
              seenIds.add(item.id);
              if (!item.read) {
                newItems.push(item);
                if (item.priority === 'high') {
                  newHighPriority.push(item);
                }
              }
            }
          }
        }
      }

      const wasInitial = isInitial;
      isInitial = false;
      onData(items, { isInitial: wasInitial, newHighPriority, newItems });
    },
    (err) => {
      onError(err);
    }
  );
}

export async function markNotificationRead(
  orgId: string,
  actorUid: string,
  notificationId: string
): Promise<void> {
  const path = `organizations/${orgId}/notifications/${notificationId}`;
  try {
    await updateDoc(doc(db, 'organizations', orgId, 'notifications', notificationId), {
      read: true,
      readAt: serverTimestamp(),
      readByUid: actorUid,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markAllNotificationsRead(
  orgId: string,
  actorUid: string,
  unreadIds: string[]
): Promise<void> {
  const capped = unreadIds.slice(0, 50);
  if (capped.length === 0) return;
  const batch = writeBatch(db);
  for (const id of capped) {
    batch.update(doc(db, 'organizations', orgId, 'notifications', id), {
      read: true,
      readAt: serverTimestamp(),
      readByUid: actorUid,
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `organizations/${orgId}/notifications`);
  }
}
