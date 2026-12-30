import React, { useEffect, useState } from 'react';
import { AlertCircle, Loader2, ShieldCheck, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const GoogleLogo = () => (
  <svg width="16" height="16" viewBox="0 0 18 18" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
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

  const isOpen = Boolean(signInPrompt?.isOpen);
  const reasonText = REASON_COPY[signInPrompt?.reason] || REASON_COPY.default;

  useEffect(() => {
    if (isOpen) {
      setBusy(false);
      setError('');
    }
  }, [isOpen, signInPrompt?.reason]);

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
    <Dialog open={isOpen} onOpenChange={(open) => !open && closeSignInPrompt()}>
      <DialogContent className="sm:max-w-sm p-6">
        <DialogHeader className="items-center text-center sm:text-center space-y-2">
          <div className="w-11 h-11 rounded-xl bg-secondary text-primaryText flex items-center justify-center mb-1">
            <User size={20} />
          </div>
          <DialogTitle className="text-xl font-bold">
            Sign in to <span className="text-primaryText">Edu</span>Crate
          </DialogTitle>
          <DialogDescription className="text-xs leading-relaxed">
            {reasonText}
          </DialogDescription>
        </DialogHeader>

        {!isFirebaseConfigured && (
          <Alert className="border-brass-border bg-brass-muted text-brass-foreground">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription className="text-xs">
              Google Sign-In is temporarily unavailable. Please try again later.
            </AlertDescription>
          </Alert>
        )}

        {error && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription className="text-xs">{error}</AlertDescription>
          </Alert>
        )}

        <div className="grid gap-2.5 pt-1">
          <Button
            type="button"
            variant="outline"
            onClick={handleSignIn}
            disabled={signInDisabled}
            className="w-full h-10 gap-2.5 font-semibold bg-white text-neutral-900 hover:bg-neutral-50 border-input"
          >
            {busy || firebaseLoading
              ? <Loader2 className="animate-spin text-neutral-600" size={16} />
              : <GoogleLogo />
            }
            Sign in with Google
          </Button>

          <Button
            type="button"
            variant="ghost"
            onClick={closeSignInPrompt}
            className="w-full text-textMuted"
          >
            Not now
          </Button>
        </div>

        <div className="pt-3 border-t border-border flex items-start gap-2 text-[11px] text-textMuted leading-relaxed">
          <ShieldCheck size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <span>
            We only use your Google account to save bookmarks and credit uploads. No spam, delete anytime.
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
