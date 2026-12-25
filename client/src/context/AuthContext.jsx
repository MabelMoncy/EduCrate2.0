import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  reauthenticateWithPopup,
  sendEmailVerification,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import {
  getAdminSession,
  logoutAdmin as logoutApi,
  setAdminUnauthorizedHandler,
  setAuthTokenProvider,
} from '../lib/api.js';
import { firebaseAuth, googleProvider, isFirebaseConfigured } from '../lib/firebase.js';

const AUTH_STORAGE_KEY = 'educrate_admin_auth';

/**
 * Read persisted auth state from sessionStorage.
 * Only { user } is stored — the actual JWT lives in an httpOnly cookie (H2).
 */
const readStoredAuth = () => {
  try {
    const stored = sessionStorage.getItem(AUTH_STORAGE_KEY);
    return stored ? JSON.parse(stored) : null;
  } catch {
    sessionStorage.removeItem(AUTH_STORAGE_KEY);
    return null;
  }
};

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [auth, setAuth] = useState(() => readStoredAuth());
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [studentData, setStudentData] = useState(null);
  const [emailVerificationRequired, setEmailVerificationRequired] = useState(false);
  const [firebaseLoading, setFirebaseLoading] = useState(isFirebaseConfigured);
  const [signInPrompt, setSignInPrompt] = useState({
    isOpen: false,
    reason: 'default',
    afterSignIn: null,
  });

  useEffect(() => {
    const clearStaleAdminAuth = () => {
      sessionStorage.removeItem(AUTH_STORAGE_KEY);
      setAuth(null);
    };
    setAdminUnauthorizedHandler(clearStaleAdminAuth);
    return () => setAdminUnauthorizedHandler(null);
  }, []);

  const adminUserId = auth?.user?.id;

  useEffect(() => {
    if (!adminUserId) return undefined;
    let active = true;
    getAdminSession()
      .then((data) => {
        if (!active || !data?.user) return;
        const nextAuth = { user: data.user };
        sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(nextAuth));
      })
      .catch(() => {
        if (!active) return;
        sessionStorage.removeItem(AUTH_STORAGE_KEY);
        setAuth(null);
      });
    return () => {
      active = false;
    };
  }, [adminUserId]);

  useEffect(() => {
    if (!firebaseAuth) {
      setAuthTokenProvider(null);
      setFirebaseLoading(false);
      return undefined;
    }

    setAuthTokenProvider(async () => {
      const currentUser = firebaseAuth.currentUser;
      return currentUser ? currentUser.getIdToken() : '';
    });

    getRedirectResult(firebaseAuth).catch(() => {});

    return onAuthStateChanged(firebaseAuth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          // Fetch student data from our server
          const response = await fetch('/api/students/me', {
            headers: { Authorization: `Bearer ${await user.getIdToken()}` }
          });
          if (response.ok) {
            const data = await response.json();
            setStudentData(data);
            setEmailVerificationRequired(false);
          } else if (response.status === 403) {
            const errData = await response.json().catch(() => ({}));
            if (errData.message?.includes('verify your email')) {
              setEmailVerificationRequired(true);
            }
          }
        } catch {
          setStudentData(null);
        }
      } else {
        setStudentData(null);
        setEmailVerificationRequired(false);
      }
      setFirebaseLoading(false);
    });
  }, []);

  /**
   * Called after a successful login.
   * Receives { user } — no token (token is stored in httpOnly cookie by the server).
   */
  const login = useCallback(({ user }) => {
    const nextAuth = { user };
    sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(nextAuth));
    setAuth(nextAuth);
  }, []);

  /**
   * Clears client-side session state and invalidates the server-side cookie.
   */
  const logout = useCallback(async () => {
    if (auth?.user) {
      try {
        // Best-effort: tell server to blacklist the admin JTI and clear cookies
        await logoutApi();
      } catch {
        // If the server call fails, still clear client state
      }
    }
    try {
      if (firebaseAuth?.currentUser) {
        await signOut(firebaseAuth);
      }
    } catch {
      // Client state is still cleared below; Firebase will refresh on next load.
    }
    sessionStorage.removeItem(AUTH_STORAGE_KEY);
    setAuth(null);
  }, [auth?.user]);

  const openSignInPrompt = useCallback(({ reason = 'default', afterSignIn = null } = {}) => {
    setSignInPrompt({
      isOpen: true,
      reason,
      afterSignIn,
    });
  }, []);

  const closeSignInPrompt = useCallback(() => {
    setSignInPrompt(prev => ({
      ...prev,
      isOpen: false,
      afterSignIn: null,
    }));
  }, []);

  const signInWithGoogle = useCallback(async () => {
    if (!firebaseAuth || !googleProvider) {
      throw new Error('Firebase authentication is not configured.');
    }
    try {
      const result = await signInWithPopup(firebaseAuth, googleProvider);
      const nextAction = signInPrompt.afterSignIn;
      closeSignInPrompt();

      if (typeof nextAction === 'function') {
        window.setTimeout(() => nextAction(result.user), 0);
      }

      return result;
    } catch (err) {
      if (
        err?.code === 'auth/popup-blocked' ||
        err?.code === 'auth/operation-not-supported-in-this-environment'
      ) {
        await signInWithRedirect(firebaseAuth, googleProvider);
        return null;
      }
      throw err;
    }
  }, [closeSignInPrompt, signInPrompt.afterSignIn]);

  const sendVerificationEmail = useCallback(async () => {
    if (firebaseAuth?.currentUser) {
      await sendEmailVerification(firebaseAuth.currentUser);
    }
  }, []);

  const reauthenticateWithGoogle = useCallback(async () => {
    if (!firebaseAuth?.currentUser || !googleProvider) {
      throw new Error('Authentication is not available.');
    }
    const result = await reauthenticateWithPopup(firebaseAuth.currentUser, googleProvider);
    await result.user.getIdToken(true);
    return result;
  }, []);

  const refreshSession = useCallback(async () => {
    if (!firebaseAuth?.currentUser) return null;
    await firebaseAuth.currentUser.reload();
    const token = await firebaseAuth.currentUser.getIdToken(true);
    const response = await fetch('/api/students/me', {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (response.ok) {
      const data = await response.json();
      setStudentData(data);
      setEmailVerificationRequired(false);
      return data;
    }
    return null;
  }, []);

  const value = useMemo(() => ({
    user: auth?.user || null,
    isAdmin: auth?.user?.role === 'admin',
    firebaseUser,
    studentData,
    setStudentData,
    emailVerificationRequired,
    firebaseLoading,
    isFirebaseConfigured,
    isSignedIn: !!auth?.user || !!firebaseUser,
    signInPrompt,
    openSignInPrompt,
    closeSignInPrompt,
    login,
    logout,
    signInWithGoogle,
    reauthenticateWithGoogle,
    sendVerificationEmail,
    refreshSession,
  }), [
    auth,
    closeSignInPrompt,
    emailVerificationRequired,
    firebaseLoading,
    firebaseUser,
    login,
    logout,
    openSignInPrompt,
    studentData,
    signInPrompt,
    signInWithGoogle,
    reauthenticateWithGoogle,
    sendVerificationEmail,
    refreshSession,
  ]);

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return context;
};
