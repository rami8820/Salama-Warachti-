import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { TRANSLATIONS } from '../i18n/translations';
import type { Locale } from '../types';

const app = initializeApp(firebaseConfig);

export const db = initializeFirestore(
  app,
  {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    }),
  },
  firebaseConfig.firestoreDatabaseId
);

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function getTechnicalErrorCode(error: unknown): string | null {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = String((error as { code?: unknown }).code ?? '').trim();
    if (code) return code;
  }
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const authMatch = raw.match(/auth\/[a-z0-9-]+/i);
  if (authMatch) return authMatch[0].toLowerCase();
  if (raw.includes('PASSWORD_LOGIN_DISABLED') || raw.includes('OPERATION_NOT_ALLOWED')) {
    return 'auth/operation-not-allowed';
  }
  if (raw.includes('permission-denied') || raw.includes('PERMISSION_DENIED') || raw.includes('Missing or insufficient permissions')) {
    return 'permission-denied';
  }
  if (raw.includes('resource-exhausted') || raw.includes('Quota exceeded')) {
    return 'resource-exhausted';
  }
  if (raw.includes('unauthenticated') || raw.includes('UNAUTHENTICATED')) {
    return 'unauthenticated';
  }
  if (raw.includes('unavailable')) return 'unavailable';
  if (raw.includes('deadline-exceeded')) return 'deadline-exceeded';
  if (raw.includes('already-exists')) return 'already-exists';
  if (raw.includes('invalid-argument')) return 'invalid-argument';
  return null;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const code = getTechnicalErrorCode(error);
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  const wrapped = new Error(JSON.stringify(errInfo)) as Error & { code?: string };
  if (code) wrapped.code = code;
  throw wrapped;
}

export interface FirestoreDiagnostic {
  code: string;
  operation: OperationType;
  path: string;
  message: string;
}

export function extractFirestoreDiagnostics(
  error: unknown,
  fallbackOperation: OperationType,
  fallbackPath: string
): FirestoreDiagnostic {
  const code = getTechnicalErrorCode(error) ?? 'unknown';
  const raw = error instanceof Error ? error.message : String(error ?? '');
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed === 'object' && ('operationType' in parsed || 'path' in parsed)) {
      return {
        code,
        operation: (parsed.operationType as OperationType) || fallbackOperation,
        path: parsed.path || fallbackPath,
        message: typeof parsed.error === 'string' ? parsed.error : raw,
      };
    }
  } catch {
    // Not a JSON-wrapped error
  }
  return {
    code,
    operation: fallbackOperation,
    path: fallbackPath,
    message: raw,
  };
}

export function getFriendlyErrorMessage(error: unknown, locale: Locale): string {
  const t = TRANSLATIONS[locale];
  const raw = error instanceof Error ? error.message : String(error);
  const code = getTechnicalErrorCode(error) ?? '';

  // Auth error codes
  if (
    code.includes('auth/invalid-credential') ||
    code.includes('auth/wrong-password') ||
    code.includes('auth/user-not-found') ||
    code.includes('auth/invalid-login-credentials')
  ) {
    return t.errAuthInvalidCredential;
  }
  if (code.includes('auth/email-already-in-use')) return t.errAuthEmailInUse;
  if (code.includes('auth/weak-password')) return t.errAuthWeakPassword;
  if (code.includes('auth/popup-closed-by-user') || code.includes('auth/cancelled-popup-request')) {
    return t.errAuthPopupClosed;
  }
  if (code.includes('auth/popup-blocked')) return t.errAuthPopupBlocked;
  if (code.includes('auth/too-many-requests')) return t.errAuthTooManyRequests;
  if (code.includes('auth/network-request-failed')) return t.errAuthNetwork;
  if (code.includes('auth/operation-not-allowed')) return t.errProviderDisabled;
  if (code.includes('auth/invalid-email')) return t.errInvalidEmail;
  if (code.includes('auth/missing-email')) return t.errAuthMissingEmail;
  if (code.includes('auth/missing-password')) return t.errAuthMissingPassword;
  if (code.includes('auth/user-disabled')) return t.errAuthUserDisabled;
  if (code.includes('auth/account-exists-with-different-credential') || code.includes('auth/credential-already-in-use')) {
    return t.errAuthAccountExistsDiffCred;
  }
  if (code.includes('auth/expired-action-code')) return t.errAuthExpiredCode;
  if (code.includes('auth/invalid-action-code') || code.includes('auth/invalid-verification-code')) {
    return t.errAuthInvalidCode;
  }
  if (code.includes('auth/unauthorized-domain')) return t.errAuthUnauthorizedDomain;
  if (code.includes('auth/internal-error')) return t.errAuthInternal;
  if (code.includes('auth/quota-exceeded')) return t.errAuthQuotaExceeded;
  if (code.includes('auth/requires-recent-login') || code.includes('unauthenticated') || raw.includes('UNAUTHENTICATED')) {
    return t.errSessionExpired;
  }

  // Firestore error inspection
  if (raw.includes('Quota exceeded') || raw.includes('resource-exhausted')) {
    return t.errQuotaExceeded;
  }
  if (
    code.includes('permission-denied') ||
    raw.includes('Missing or insufficient permissions') ||
    raw.includes('PERMISSION_DENIED')
  ) {
    return t.errPermissionDenied;
  }
  if (
    code.includes('unavailable') ||
    code.includes('deadline-exceeded') ||
    raw.includes('unavailable') ||
    raw.includes('deadline-exceeded') ||
    raw.includes('the client is offline') ||
    raw.includes('Failed to fetch') ||
    raw.includes('ERR_INTERNET_DISCONNECTED')
  ) {
    return t.errOfflineWrite;
  }
  return t.errGeneric;
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration: client appears offline.');
      return false;
    }
    // Permission denied on /test/connection confirms server connectivity is working.
    return true;
  }
}

void testConnection();
