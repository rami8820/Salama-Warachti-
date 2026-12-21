import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { TRANSLATIONS, type TranslationKeys } from '../i18n/translations';
import { auth, getFriendlyErrorMessage } from '../lib/firebase';
import {
  acceptInviteAtomically,
  isInviteExpired,
  loadPendingInvitesForEmail,
  loadUserSession,
  updateUserPreferences,
} from '../services/orgService';
import { isSyntheticSupervisorEmail } from '../lib/validation';
import { recordSupervisorLogin, SUPERVISOR_INACTIVITY_TIMEOUT_MS } from '../services/supervisorService';
import type { Invite, Locale, Member, Organization, ThemeMode, UserProfile } from '../types';
import type { ToastKind, ToastMessage } from '../components/Toast';

interface AppContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  theme: ThemeMode;
  setTheme: (next: ThemeMode) => void;
  t: Record<TranslationKeys, string>;
  authReady: boolean;
  sessionLoading: boolean;
  user: User | null;
  profile: UserProfile | null;
  organization: Organization | null;
  member: Member | null;
  pendingInvites: Invite[];
  toast: ToastMessage | null;
  notify: (kind: ToastKind, text: string) => void;
  dismissToast: () => void;
  refreshSession: (overrideUser?: User | null) => Promise<void>;
  handleSignOut: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    if (typeof window === 'undefined') return 'ar';
    return window.localStorage.getItem('sw_locale') === 'fr' ? 'fr' : 'ar';
  });

  const [theme, setThemeState] = useState<ThemeMode>(() => {
    if (typeof window === 'undefined') return 'light';
    const saved = window.localStorage.getItem('sw_theme');
    if (saved === 'dark' || saved === 'light') return saved;
    return 'light';
  });

  const [authReady, setAuthReady] = useState(false);
  const [sessionLoading, setSessionLoading] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [member, setMember] = useState<Member | null>(null);
  const [pendingInvites, setPendingInvites] = useState<Invite[]>([]);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const failedAutoJoinRef = useRef<Set<string>>(new Set());
  const loginRecordedUidRef = useRef<string | null>(null);
  const lastActivityRef = useRef<number>(Date.now());

  const isSessionEligible = useCallback((u: User | null | undefined) => {
    if (!u) return false;
    return u.emailVerified || isSyntheticSupervisorEmail(u.email);
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast(null);
  }, []);

  const notify = useCallback((kind: ToastKind, text: string) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), kind, text });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, kind === 'error' ? 6500 : 4000);
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
    window.localStorage.setItem('sw_locale', locale);
  }, [locale]);

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    window.localStorage.setItem('sw_theme', theme);
  }, [theme]);

  const setLocale = useCallback(
    (next: Locale) => {
      setLocaleState(next);
      if (isSessionEligible(user) && profile) {
        void updateUserPreferences(user!.uid, { locale: next }).catch((err) => {
          notify('error', getFriendlyErrorMessage(err, next));
        });
      }
    },
    [isSessionEligible, notify, profile, user]
  );

  const setTheme = useCallback(
    (next: ThemeMode) => {
      setThemeState(next);
      if (isSessionEligible(user) && profile) {
        void updateUserPreferences(user!.uid, { theme: next }).catch((err) => {
          notify('error', getFriendlyErrorMessage(err, locale));
        });
      }
    },
    [isSessionEligible, locale, notify, profile, user]
  );

  const refreshSession = useCallback(
    async (overrideUser?: User | null) => {
      const targetUser = overrideUser !== undefined ? overrideUser : auth.currentUser;
      if (!targetUser || !isSessionEligible(targetUser)) {
        setProfile(null);
        setOrganization(null);
        setMember(null);
        setPendingInvites([]);
        return;
      }

      const isSupEmail = isSyntheticSupervisorEmail(targetUser.email);
      setSessionLoading(true);
      try {
        const result = await loadUserSession(targetUser.uid);
        setProfile(result.profile);
        setOrganization(result.organization);
        setMember(result.member);

        if (result.profile) {
          if (result.profile.locale === 'ar' || result.profile.locale === 'fr') {
            setLocaleState(result.profile.locale);
          }
          if (result.profile.theme === 'light' || result.profile.theme === 'dark') {
            setThemeState(result.profile.theme);
          }
        }

        if (
          result.member?.accountType === 'supervisor_managed' &&
          result.member.status === 'active' &&
          loginRecordedUidRef.current !== targetUser.uid
        ) {
          loginRecordedUidRef.current = targetUser.uid;
          void recordSupervisorLogin(result.member.organizationId, result.member.uid);
        }

        if (!isSupEmail && !result.organization && targetUser.email) {
          const allInvites = await loadPendingInvitesForEmail(targetUser.email);
          const validInvites = allInvites.filter((inv) => !isInviteExpired(inv));
          const canAutoJoin =
            validInvites.length === 1 &&
            (!result.profile || result.profile.organizationId === validInvites[0].organizationId) &&
            result.member?.status !== 'disabled' &&
            !failedAutoJoinRef.current.has(validInvites[0].id);

          if (canAutoJoin) {
            const invite = validInvites[0];
            try {
              await acceptInviteAtomically({
                invite,
                uid: targetUser.uid,
                email: targetUser.email,
                displayName: targetUser.displayName || targetUser.email.split('@')[0],
                locale: result.profile?.locale || locale,
                theme: result.profile?.theme || theme,
              });
              const activeLocale = result.profile?.locale || locale;
              notify(
                'success',
                TRANSLATIONS[activeLocale].inviteAutoJoinedToast.replace('{org}', invite.organizationName)
              );
              const refreshed = await loadUserSession(targetUser.uid);
              setProfile(refreshed.profile);
              setOrganization(refreshed.organization);
              setMember(refreshed.member);
              setPendingInvites([]);
              return;
            } catch (autoErr) {
              failedAutoJoinRef.current.add(invite.id);
              notify('error', getFriendlyErrorMessage(autoErr, locale));
              setPendingInvites(allInvites);
            }
          } else {
            setPendingInvites(validInvites.length > 0 ? validInvites : allInvites);
          }
        } else {
          setPendingInvites([]);
        }
      } catch (err) {
        notify('error', getFriendlyErrorMessage(err, locale));
      } finally {
        setSessionLoading(false);
      }
    },
    [isSessionEligible, locale, notify, theme]
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser && isSessionEligible(firebaseUser)) {
        lastActivityRef.current = Date.now();
        void refreshSession(firebaseUser);
      } else {
        loginRecordedUidRef.current = null;
        setProfile(null);
        setOrganization(null);
        setMember(null);
        setPendingInvites([]);
      }
    });
    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSignOut = useCallback(async () => {
    try {
      await signOut(auth);
      loginRecordedUidRef.current = null;
      setProfile(null);
      setOrganization(null);
      setMember(null);
      setPendingInvites([]);
    } catch (err) {
      notify('error', getFriendlyErrorMessage(err, locale));
    }
  }, [locale, notify]);

  // 30-minute inactivity auto-logout for managed supervisors
  useEffect(() => {
    if (member?.accountType !== 'supervisor_managed' || !user) return;
    lastActivityRef.current = Date.now();

    let lastThrottle = 0;
    const markActive = () => {
      const now = Date.now();
      if (now - lastThrottle > 10000) {
        lastThrottle = now;
        lastActivityRef.current = now;
      }
    };

    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
    for (const ev of events) {
      window.addEventListener(ev, markActive, { passive: true });
    }

    const intervalId = window.setInterval(() => {
      if (Date.now() - lastActivityRef.current >= SUPERVISOR_INACTIVITY_TIMEOUT_MS) {
        notify('info', TRANSLATIONS[locale].supSessionTimeout);
        void handleSignOut();
      }
    }, 30000);

    return () => {
      for (const ev of events) {
        window.removeEventListener(ev, markActive);
      }
      window.clearInterval(intervalId);
    };
  }, [handleSignOut, locale, member?.accountType, notify, user]);

  const value = useMemo<AppContextValue>(
    () => ({
      locale,
      setLocale,
      theme,
      setTheme,
      t: TRANSLATIONS[locale],
      authReady,
      sessionLoading,
      user,
      profile,
      organization,
      member,
      pendingInvites,
      toast,
      notify,
      dismissToast,
      refreshSession,
      handleSignOut,
    }),
    [
      authReady,
      dismissToast,
      handleSignOut,
      locale,
      member,
      notify,
      organization,
      pendingInvites,
      profile,
      refreshSession,
      sessionLoading,
      setLocale,
      setTheme,
      theme,
      toast,
      user,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
