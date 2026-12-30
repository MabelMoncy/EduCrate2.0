import React, { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { signInWithPopup, signOut } from 'firebase/auth';
import { ShieldCheck, ShieldAlert, Loader2, AlertCircle } from 'lucide-react';
import { loginAdminWithGoogle } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { firebaseAuth, googleProvider, isFirebaseConfigured } from '../lib/firebase';
import usePageMeta from '../hooks/usePageMeta';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAdmin, login } = useAuth();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [accessDeniedPopup, setAccessDeniedPopup] = useState(false);

  const rawFrom = location.state?.from?.pathname;
  const redirectTo =
    typeof rawFrom === 'string' && rawFrom.startsWith('/') && !rawFrom.startsWith('//')
      ? rawFrom
      : '/admin';

  usePageMeta({
    title: 'Admin Login | EduCrate',
    description: 'Administrator sign-in for EduCrate.',
    path: '/login',
    robots: 'noindex, nofollow',
  });

  useEffect(() => {
    if (!accessDeniedPopup) return undefined;
    const timer = window.setTimeout(() => {
      navigate('/', { replace: true });
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [accessDeniedPopup, navigate]);

  if (isAdmin) {
    return <Navigate to={redirectTo} replace />;
  }

  const handleGoogleLogin = async () => {
    if (!isFirebaseConfigured || !firebaseAuth || !googleProvider) {
      setError('Google authentication is not configured.');
      return;
    }

    setLoading(true);
    setError('');

    const hadExistingSession = Boolean(firebaseAuth.currentUser);
    let popupCompleted = false;

    try {
      const result = await signInWithPopup(firebaseAuth, googleProvider);
      popupCompleted = true;
      const idToken = await result.user.getIdToken(true);
      const auth = await loginAdminWithGoogle(idToken);
      login(auth);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      if (popupCompleted && !hadExistingSession && firebaseAuth.currentUser) {
        await signOut(firebaseAuth).catch(() => {});
      }
      if (err?.code === 'auth/popup-closed-by-user') {
        setError('Sign-in popup was closed before completing.');
      } else if (err?.status === 403) {
        setAccessDeniedPopup(true);
      } else {
        setError(err.message || 'Access denied. Only authorized admin accounts can sign in.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-background text-foreground flex items-center justify-center px-4 py-10">
      <Card className="w-full max-w-md shadow-card">
        <CardHeader className="space-y-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-secondary text-primaryText">
              <ShieldCheck size={20} />
            </div>
            <div>
              <CardTitle className="text-xl font-bold">Admin Login</CardTitle>
              <CardDescription>Restricted EduCrate control panel</CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {error && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <p className="text-sm text-textSecondary leading-relaxed">
            Sign in with your authorized administrator Google account to access the EduCrate dashboard.
          </p>

          <Button
            type="button"
            variant="outline"
            onClick={handleGoogleLogin}
            disabled={loading || accessDeniedPopup}
            className="w-full h-11 gap-3 font-semibold"
          >
            {loading ? (
              <>
                <Loader2 className="animate-spin" size={18} />
                Verifying admin access...
              </>
            ) : (
              <>
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                Continue with Google
              </>
            )}
          </Button>
        </CardContent>
      </Card>

      <Dialog open={accessDeniedPopup} onOpenChange={setAccessDeniedPopup}>
        <DialogContent className="sm:max-w-sm text-center">
          <DialogHeader className="items-center text-center sm:text-center">
            <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-destructive/12 text-destructive">
              <ShieldAlert size={22} />
            </div>
            <DialogTitle>Admin Access Denied</DialogTitle>
            <DialogDescription>
              Admin access denied. Redirecting to homepage...
            </DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    </main>
  );
}
