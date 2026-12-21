import { LogOut, ShieldAlert } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { isSyntheticSupervisorEmail } from './lib/validation';
import { AppShell } from './components/AppShell';
import { AuthScreen } from './components/AuthScreen';
import { BrandMark } from './components/BrandMark';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OnboardingScreen } from './components/OnboardingScreen';
import { SupervisorPasswordSetupScreen } from './components/SupervisorPasswordSetupScreen';
import { ToastBanner } from './components/Toast';
import { VerifyEmailScreen } from './components/VerifyEmailScreen';

function AppRouter() {
  const { authReady, sessionLoading, user, organization, member, toast, dismissToast, t, handleSignOut } = useApp();
  const isSupEmail = isSyntheticSupervisorEmail(user?.email);
  const isSessionReadyForAuth = Boolean(user && (user.emailVerified || isSupEmail));

  const screen = (() => {
    if (!authReady || (isSessionReadyForAuth && sessionLoading && !organization && !member)) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#f4f6f5] dark:bg-[#0f1517]">
          <BrandMark size={48} />
          <p className="text-sm font-medium text-[#546469] dark:text-[#95a6ab]">{t.loading}</p>
        </div>
      );
    }

    if (!user) {
      return <AuthScreen />;
    }

    if (!isSupEmail && !user.emailVerified) {
      return <VerifyEmailScreen />;
    }

    if (isSupEmail && (!organization || !member || member.status !== 'active')) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-[#f4f6f5] px-4 dark:bg-[#0f1517]">
          <div className="w-full max-w-md rounded-xl border border-rose-200 bg-white p-6 text-center shadow-sm dark:border-rose-900/60 dark:bg-[#172023]">
            <ShieldAlert className="mx-auto h-10 w-10 text-rose-600 dark:text-rose-400" />
            <h1 className="mt-3 text-lg font-bold text-[#142024] dark:text-[#eaf0f1]">{t.supAccountBlockedTitle}</h1>
            <p className="mt-2 text-sm text-[#546469] dark:text-[#95a6ab]">{t.supAccountBlockedDesc}</p>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="mt-5 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-[#0f4c5c] px-4 text-sm font-semibold text-white hover:bg-[#0b3b47] dark:bg-[#3f93a6] dark:text-[#0b1416]"
            >
              <LogOut className="h-4 w-4" />
              <span>{t.signOut}</span>
            </button>
          </div>
        </div>
      );
    }

    if (!organization) {
      return <OnboardingScreen />;
    }

    if (member?.accountType === 'supervisor_managed' && member.mustChangePassword) {
      return <SupervisorPasswordSetupScreen />;
    }

    return <AppShell />;
  })();

  return (
    <>
      <ToastBanner toast={toast} onDismiss={dismissToast} closeLabel={t.close} />
      {screen}
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AppRouter />
      </AppProvider>
    </ErrorBoundary>
  );
}
