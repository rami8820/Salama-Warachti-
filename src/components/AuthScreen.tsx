import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { AlertTriangle, CheckCircle2, Globe, HardHat, Mail, Moon, Sun } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { auth, getFriendlyErrorMessage, googleProvider } from '../lib/firebase';
import { FIELD_LIMITS, isValidEmail, isValidUsername, normalizeUsername } from '../lib/validation';
import {
  clearSupervisorFailures,
  getRemainingLockMinutes,
  getSupervisorLockState,
  isSupervisorCodeExpired,
  lookupSupervisorDirectory,
  recordSupervisorFailure,
  SUPERVISOR_MAX_FAILED_ATTEMPTS,
} from '../services/supervisorService';
import { BrandMark } from './BrandMark';
import { PWAInstallButton } from './PWAControls';

export function AuthScreen() {
  const { locale, setLocale, theme, setTheme, t, notify } = useApp();
  const [authChannel, setAuthChannel] = useState<'email' | 'supervisor'>('email');
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [supUsername, setSupUsername] = useState('');
  const [supPassword, setSupPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleGoogleSignIn = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!email.trim()) {
      setError(t.errAuthMissingEmail);
      return;
    }
    if (!isValidEmail(email)) {
      setError(t.errInvalidEmail);
      return;
    }
    if (!password) {
      setError(t.errAuthMissingPassword);
      return;
    }
    if (password.length < 8) {
      setError(t.errPasswordTooShort);
      return;
    }
    if (mode === 'signup' && fullName.trim().length < FIELD_LIMITS.displayNameMin) {
      setError(t.errRequiredField);
      return;
    }

    setBusy(true);
    try {
      if (mode === 'signin') {
        await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
      } else {
        const cred = await createUserWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
        try {
          await updateProfile(cred.user, {
            displayName: fullName.trim().slice(0, FIELD_LIMITS.displayNameMax),
          });
        } catch {
          // Non-fatal: displayName can be updated later during onboarding.
        }
        try {
          await sendEmailVerification(cred.user);
          try {
            window.sessionStorage.setItem(`sw_verify_sent_${cred.user.uid}`, String(Date.now()));
          } catch {
            // sessionStorage unavailable; cooldown still applies within screen state.
          }
          notify('success', t.verifyEmailSentToast);
        } catch (verifyErr) {
          notify('error', `${t.errAuthVerifySendFailed} (${getFriendlyErrorMessage(verifyErr, locale)})`);
        }
      }
    } catch (err) {
      setError(getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const handleSupervisorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const cleanUsername = normalizeUsername(supUsername);
    if (!cleanUsername || !isValidUsername(cleanUsername)) {
      setError(t.supErrNotFound);
      return;
    }
    if (!supPassword) {
      setError(t.errAuthMissingPassword);
      return;
    }

    const lock = getSupervisorLockState(cleanUsername);
    if (lock.lockedUntilMs) {
      const mins = getRemainingLockMinutes(lock.lockedUntilMs);
      setError(t.supErrLocked.replace('{minutes}', String(mins)));
      return;
    }

    setBusy(true);
    let requiresPasswordChange = false;
    try {
      const dir = await lookupSupervisorDirectory(cleanUsername);
      if (!dir) {
        const next = recordSupervisorFailure(cleanUsername);
        if (next.lockedUntilMs) {
          setError(t.supErrLocked.replace('{minutes}', String(getRemainingLockMinutes(next.lockedUntilMs))));
        } else {
          setError(t.supErrNotFound);
        }
        return;
      }

      if (!dir.active) {
        setError(t.supErrDisabled);
        return;
      }

      if (isSupervisorCodeExpired(dir)) {
        setError(t.supErrCodeExpired);
        return;
      }

      requiresPasswordChange = Boolean(dir.requiresPasswordChange);
      await signInWithEmailAndPassword(auth, dir.authEmail, supPassword);
      clearSupervisorFailures(cleanUsername);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : '';
      if (code.includes('auth/operation-not-allowed')) {
        setError(`${t.supProviderDisabledTitle} — ${t.supProviderDisabledSteps}`);
      } else if (code.includes('auth/too-many-requests')) {
        setError(t.errAuthTooManyRequests);
      } else if (
        code.includes('auth/invalid-credential') ||
        code.includes('auth/wrong-password') ||
        code.includes('auth/user-not-found') ||
        code.includes('auth/invalid-login-credentials')
      ) {
        const next = recordSupervisorFailure(cleanUsername);
        if (next.lockedUntilMs) {
          setError(t.supErrLocked.replace('{minutes}', String(getRemainingLockMinutes(next.lockedUntilMs))));
        } else {
          const left = Math.max(0, SUPERVISOR_MAX_FAILED_ATTEMPTS - next.failedAttempts);
          const msgTemplate = requiresPasswordChange ? t.supErrWrongCode : t.supErrInvalidCreds;
          setError(msgTemplate.replace('{left}', String(left)));
        }
      } else {
        setError(getFriendlyErrorMessage(err, locale));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async () => {
    setError(null);
    setNotice(null);
    if (!email.trim()) {
      setError(t.errAuthMissingEmail);
      return;
    }
    if (!isValidEmail(email)) {
      setError(t.errInvalidEmail);
      return;
    }
    setBusy(true);
    try {
      await sendPasswordResetEmail(auth, email.trim().toLowerCase());
      setNotice(t.resetEmailSent);
      notify('success', t.resetEmailSent);
    } catch (err) {
      setError(getFriendlyErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f6f5] text-[#1e2a2e] dark:bg-[#0f1517] dark:text-[#edf2f0]">
      <div className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-4 py-8 lg:grid lg:grid-cols-12 lg:items-center lg:gap-12 lg:px-8">
        {/* Brand intro column */}
        <div className="mb-8 lg:col-span-6 lg:mb-0">
          <div className="flex items-center gap-3.5">
            <BrandMark size={44} />
            <h1 className="text-2xl font-bold tracking-tight text-[#0f4c5c] dark:text-[#edf2f0] sm:text-3xl">
              {t.authWelcomeTitle}
            </h1>
          </div>
          <p className="mt-4 max-w-md text-base leading-relaxed text-[#546469] dark:text-[#b4c2c6]">
            {t.authWelcomeDesc}
          </p>

          <p className="mt-5 text-xs text-[#546469] dark:text-[#95a6ab]">
            {t.unofficialNote}
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setLocale(locale === 'ar' ? 'fr' : 'ar')}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#d6dedc] bg-white px-4 py-2 text-sm font-medium text-[#1e2a2e] transition-colors hover:bg-[#ecf0ee] dark:border-[#273438] dark:bg-[#172023] dark:text-[#edf2f0] dark:hover:bg-[#1f2b30]"
            >
              <Globe className="h-4 w-4 text-[#0f4c5c] dark:text-[#66bccf]" aria-hidden="true" />
              <span>{locale === 'ar' ? t.french : t.arabic}</span>
            </button>

            <button
              type="button"
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              aria-label={t.theme}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#d6dedc] bg-white px-4 py-2 text-sm font-medium text-[#1e2a2e] transition-colors hover:bg-[#ecf0ee] dark:border-[#273438] dark:bg-[#172023] dark:text-[#edf2f0] dark:hover:bg-[#1f2b30]"
            >
              {theme === 'light' ? (
                <Moon className="h-4 w-4 text-[#0f4c5c]" aria-hidden="true" />
              ) : (
                <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
              )}
              <span>{theme === 'light' ? t.darkMode : t.lightMode}</span>
            </button>
          </div>

          <div className="mt-4 max-w-xs">
            <PWAInstallButton locale={locale} compact />
          </div>
        </div>

        {/* Auth form card */}
        <div className="lg:col-span-6">
          <div className="w-full rounded-2xl border border-[#d6dedc] bg-white p-6 shadow-sm dark:border-[#273438] dark:bg-[#172023] sm:p-8">
            {/* Primary channel switch: Email vs Supervisor (username + code) */}
            <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-[#ecf0ee] p-1 dark:bg-[#0f1517]">
              <button
                type="button"
                onClick={() => {
                  setAuthChannel('email');
                  setError(null);
                  setNotice(null);
                }}
                className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition-colors sm:text-sm ${
                  authChannel === 'email'
                    ? 'bg-white text-[#0f4c5c] shadow-sm dark:bg-[#1e2a2e] dark:text-[#edf2f0]'
                    : 'text-[#546469] hover:text-[#1e2a2e] dark:text-[#95a6ab] dark:hover:text-[#edf2f0]'
                }`}
              >
                <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t.authTabEmail}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthChannel('supervisor');
                  setError(null);
                  setNotice(null);
                }}
                className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition-colors sm:text-sm ${
                  authChannel === 'supervisor'
                    ? 'bg-white text-[#0f4c5c] shadow-sm dark:bg-[#1e2a2e] dark:text-[#edf2f0]'
                    : 'text-[#546469] hover:text-[#1e2a2e] dark:text-[#95a6ab] dark:hover:text-[#edf2f0]'
                }`}
              >
                <HardHat className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t.authTabSupervisor}</span>
              </button>
            </div>

            {authChannel === 'supervisor' ? (
              <div>
                <p className="text-sm leading-relaxed text-[#546469] dark:text-[#b4c2c6]">
                  {t.supLoginSubtitle}
                </p>

                {error && (
                  <div
                    role="alert"
                    className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{error}</span>
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    void handleSupervisorSubmit(e);
                  }}
                  className="mt-4 space-y-4"
                  noValidate
                >
                  <div>
                    <label htmlFor="sup-username" className="mb-1.5 block text-sm font-medium text-[#1e2a2e] dark:text-[#edf2f0]">
                      {t.supUsernameLabel}
                    </label>
                    <input
                      id="sup-username"
                      type="text"
                      dir="ltr"
                      autoCapitalize="none"
                      autoCorrect="off"
                      autoComplete="username"
                      required
                      maxLength={FIELD_LIMITS.usernameMax}
                      value={supUsername}
                      onChange={(e) => setSupUsername(e.target.value)}
                      placeholder={t.supUsernamePlaceholder}
                      className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-start font-mono text-sm text-[#1e2a2e] placeholder:text-[#7e8e93] dark:border-[#324247] dark:bg-[#0f1517] dark:text-[#edf2f0] dark:placeholder:text-[#68797e]"
                    />
                  </div>

                  <div>
                    <label htmlFor="sup-password" className="mb-1.5 block text-sm font-medium text-[#1e2a2e] dark:text-[#edf2f0]">
                      {t.supPasswordOrCodeLabel}
                    </label>
                    <input
                      id="sup-password"
                      type="password"
                      dir="ltr"
                      autoComplete="current-password"
                      required
                      value={supPassword}
                      onChange={(e) => setSupPassword(e.target.value)}
                      placeholder={t.supPasswordOrCodePlaceholder}
                      className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-start font-mono text-sm text-[#1e2a2e] placeholder:text-[#7e8e93] dark:border-[#324247] dark:bg-[#0f1517] dark:text-[#edf2f0] dark:placeholder:text-[#68797e]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[48px] w-full rounded-xl bg-[#0f4c5c] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0b3a47] disabled:opacity-60 dark:bg-[#3f93a6] dark:text-[#0f1517] dark:hover:bg-[#5eb3c6]"
                  >
                    {busy ? t.loading : t.supSignInBtn}
                  </button>
                </form>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    void handleGoogleSignIn();
                  }}
                  disabled={busy}
                  className="flex min-h-[48px] w-full items-center justify-center gap-3 rounded-xl border border-[#d6dedc] bg-white px-4 py-3 text-sm font-semibold text-[#1e2a2e] transition-colors hover:bg-[#f4f6f5] disabled:opacity-60 dark:border-[#324247] dark:bg-[#1e2a2e] dark:text-[#edf2f0] dark:hover:bg-[#27363b]"
                >
                  <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                  </svg>
                  <span>{t.signInWithGoogle}</span>
                </button>

                <div className="my-5 flex items-center gap-3">
                  <div className="h-px flex-1 bg-[#d6dedc] dark:bg-[#273438]" />
                  <span className="text-xs font-medium text-[#546469] dark:text-[#95a6ab]">{t.orDivider}</span>
                  <div className="h-px flex-1 bg-[#d6dedc] dark:bg-[#273438]" />
                </div>

                {/* Segmented mode switch */}
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#ecf0ee] p-1 dark:bg-[#0f1517]">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signin');
                      setError(null);
                      setNotice(null);
                    }}
                    className={`min-h-[44px] rounded-lg px-3 text-sm font-semibold transition-colors ${
                      mode === 'signin'
                        ? 'bg-white text-[#0f4c5c] shadow-sm dark:bg-[#1e2a2e] dark:text-[#edf2f0]'
                        : 'text-[#546469] hover:text-[#1e2a2e] dark:text-[#95a6ab] dark:hover:text-[#edf2f0]'
                    }`}
                  >
                    {t.tabSignIn}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signup');
                      setError(null);
                      setNotice(null);
                    }}
                    className={`min-h-[44px] rounded-lg px-3 text-sm font-semibold transition-colors ${
                      mode === 'signup'
                        ? 'bg-white text-[#0f4c5c] shadow-sm dark:bg-[#1e2a2e] dark:text-[#edf2f0]'
                        : 'text-[#546469] hover:text-[#1e2a2e] dark:text-[#95a6ab] dark:hover:text-[#edf2f0]'
                    }`}
                  >
                    {t.tabSignUp}
                  </button>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{error}</span>
                  </div>
                )}

                {notice && (
                  <div
                    role="status"
                    className="mt-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{notice}</span>
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    void handleEmailSubmit(e);
                  }}
                  className="mt-4 space-y-4"
                  noValidate
                >
                  {mode === 'signup' && (
                    <div>
                      <label htmlFor="auth-fullname" className="mb-1.5 block text-sm font-medium text-[#1e2a2e] dark:text-[#edf2f0]">
                        {t.fullNameLabel}
                      </label>
                      <input
                        id="auth-fullname"
                        type="text"
                        required
                        maxLength={FIELD_LIMITS.displayNameMax}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder={t.fullNamePlaceholder}
                        className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-sm text-[#1e2a2e] placeholder:text-[#7e8e93] dark:border-[#324247] dark:bg-[#0f1517] dark:text-[#edf2f0] dark:placeholder:text-[#68797e]"
                      />
                    </div>
                  )}

                  <div>
                    <label htmlFor="auth-email" className="mb-1.5 block text-sm font-medium text-[#1e2a2e] dark:text-[#edf2f0]">
                      {t.emailLabel}
                    </label>
                    <input
                      id="auth-email"
                      type="email"
                      dir="ltr"
                      autoComplete="email"
                      required
                      maxLength={FIELD_LIMITS.emailMax}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={t.emailPlaceholder}
                      className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-start font-mono text-sm text-[#1e2a2e] placeholder:text-[#7e8e93] dark:border-[#324247] dark:bg-[#0f1517] dark:text-[#edf2f0] dark:placeholder:text-[#68797e]"
                    />
                  </div>

                  <div>
                    <label htmlFor="auth-password" className="mb-1.5 block text-sm font-medium text-[#1e2a2e] dark:text-[#edf2f0]">
                      {t.passwordLabel}
                    </label>
                    <input
                      id="auth-password"
                      type="password"
                      dir="ltr"
                      autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={t.passwordPlaceholder}
                      className="min-h-[48px] w-full rounded-xl border border-[#d6dedc] bg-[#f9fbfa] px-3.5 text-start font-mono text-sm text-[#1e2a2e] placeholder:text-[#7e8e93] dark:border-[#324247] dark:bg-[#0f1517] dark:text-[#edf2f0] dark:placeholder:text-[#68797e]"
                    />
                  </div>

                  {mode === 'signin' && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          void handleResetPassword();
                        }}
                        disabled={busy}
                        className="min-h-[40px] text-xs font-medium text-[#0f4c5c] underline-offset-4 hover:underline dark:text-[#66bccf]"
                      >
                        {t.forgotPassword}
                      </button>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[48px] w-full rounded-xl bg-[#0f4c5c] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0b3a47] disabled:opacity-60 dark:bg-[#3f93a6] dark:text-[#0f1517] dark:hover:bg-[#5eb3c6]"
                  >
                    {busy ? t.loading : mode === 'signin' ? t.signInButton : t.signUpButton}
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
