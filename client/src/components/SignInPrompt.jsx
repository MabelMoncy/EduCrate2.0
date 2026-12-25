import React, { useEffect, useState } from 'react';
import { AlertCircle, Loader2, ShieldCheck, User, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

// Official Google "G" logo SVG
const GoogleLogo = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" xmlns="http://www.w3.org/2000/svg">
    <g>
      <path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z" fill="#4285F4" />
      <path d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z" fill="#34A853" />
      <path d="M3.964 10.706A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.706V4.962H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.038l3.007-2.332z" fill="#FBBC05" />
      <path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.962L3.964 7.294C4.672 5.163 6.656 3.58 9 3.58z" fill="#EA4335" />
    </g>
  </svg>
);

const REASON_COPY = {
  preview: 'Sign in to preview and download KTU study PDFs.',
  view: 'Sign in to preview and download KTU question papers.',
  bookmark: 'Sign in to save notes and PYQs to your personal Library.',
  upload: 'Sign in to contribute notes or PYQs and track review status.',
  library: 'Sign in to access your saved bookmarks and study workspace.',
  welcome: 'Access verified notes, PYQs, and your personal study library.',
  default: 'Sign in to unlock previews, bookmarks, and contributions.',
};

export default function SignInPrompt() {
  const {
    closeSignInPrompt,
    firebaseLoading,
    isFirebaseConfigured,
    signInPrompt,
    signInWithGoogle,
  } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const isOpen = signInPrompt?.isOpen;
  const reasonText = REASON_COPY[signInPrompt?.reason] || REASON_COPY.default;

  useEffect(() => {
    if (isOpen) { setBusy(false); setError(''); }
  }, [isOpen, signInPrompt?.reason]);

  if (!isOpen) return null;

  const handleSignIn = async () => {
    setBusy(true);
    setError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      const cancelled =
        err?.code === 'auth/popup-closed-by-user' ||
        err?.code === 'auth/cancelled-popup-request';
      if (!cancelled) {
        setError('Unable to sign in. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  const signInDisabled = busy || firebaseLoading || !isFirebaseConfigured;

  return (
    <div
      className="fixed inset-0 z-[9000] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="signin-title"
    >
      <div className="absolute inset-0 bg-slate-950/50 dark:bg-black/70 backdrop-blur-md" onClick={closeSignInPrompt} />

      <section className="relative z-10 w-full max-w-sm overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl animate-[fadeInScale_0.2s_ease]">
        {/* Accent bar */}
        <div className="h-0.5 w-full bg-gradient-to-r from-primary via-purple-400 to-pink-400" />

        <button
          type="button"
          onClick={closeSignInPrompt}
          className="absolute right-4 top-4 rounded-lg p-1.5 text-textMuted transition-colors hover:bg-surfaceElevated hover:text-foreground"
          aria-label="Close"
        >
          <X size={17} />
        </button>

        <div className="p-7">
          <div className="mb-6 flex flex-col items-center text-center gap-2.5">
            <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primaryText flex items-center justify-center">
              <User size={24} />
            </div>
            <h2 id="signin-title" className="text-xl font-bold text-foreground">
              Sign in to <span className="text-primaryText">Edu</span>Crate
            </h2>
            <p className="text-xs text-textMuted leading-relaxed">
              {reasonText}
            </p>
          </div>

          {/* Firebase misconfigured warning */}
          {!isFirebaseConfigured && (
            <div className="mb-5 flex items-start gap-3 rounded-xl border border-amber-500/25 bg-amber-500/10 p-4 text-xs leading-5 text-amber-800 dark:text-amber-200">
              <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
              Google Sign-In is temporarily unavailable. Please try again later.
            </div>
          )}

          {/* Error */}
          {error && (
            <div className="mb-5 flex items-start gap-3 rounded-xl border border-red-500/25 bg-red-500/10 p-4 text-xs leading-5 text-red-700 dark:text-red-200">
              <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
              {error}
            </div>
          )}

          <div className="grid gap-3">
            {/* Google sign-in button */}
            <button
              type="button"
              onClick={handleSignIn}
              disabled={signInDisabled}
              className="flex w-full items-center justify-center gap-3 rounded-xl border border-border bg-white px-4 py-3 text-sm font-semibold text-gray-800 shadow-sm transition-all hover:bg-gray-50 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy || firebaseLoading
                ? <Loader2 className="animate-spin text-gray-600" size={18} />
                : <GoogleLogo />
              }
              Sign in with Google
            </button>

            <button
              type="button"
              onClick={closeSignInPrompt}
              className="w-full rounded-xl bg-canvas border border-border px-4 py-2.5 text-sm font-medium text-textMuted transition-colors hover:bg-surfaceElevated hover:text-foreground"
            >
              Not now
            </button>
          </div>

          <div className="mt-5 pt-4 border-t border-border flex items-start gap-2 text-[11px] text-textMuted leading-relaxed">
            <ShieldCheck size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <span>
              We only use your Google account to save bookmarks and credit uploads. No spam, delete anytime.
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
