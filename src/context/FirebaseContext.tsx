import React, { createContext, useContext, useEffect, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import { 
  auth, 
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  updatePassword,
  updateProfile,
  linkWithCredential,
  reauthenticateWithCredential,
  deleteUser,
  EmailAuthProvider,
  signOut, 
  testFirestoreConnection,
  getFallbackAuthUser,
  setFallbackAuthSession,
} from '../firebase';

export interface AuthErrorInfo {
  code: string;
  message: string;
  isAccountExists?: boolean;
  isInvalidCredential?: boolean;
  isWeakPassword?: boolean;
  isInvalidEmail?: boolean;
  isUserNotFound?: boolean;
}

interface FirebaseContextType {
  user: User | null;
  loading: boolean;
  isAuthenticating: boolean;
  isCloudConnected: boolean;
  authError: AuthErrorInfo | null;
  clearAuthError: () => void;
  signInWithEmail: (email: string, password: string) => Promise<User | null>;
  signUpWithEmail: (email: string, password: string, displayName?: string) => Promise<User | null>;
  sendPasswordSetupEmail: (email: string) => Promise<void>;
  setUserPassword: (newPassword: string, currentPassword?: string) => Promise<void>;
  deleteUserAccount: (currentPassword?: string) => Promise<void>;
  signOutUser: () => Promise<void>;
}

function isOperationNotAllowedError(err: any): boolean {
  const code = String(err?.code || '');
  const msg = String(err?.message || '');
  return (
    code === 'auth/operation-not-allowed' ||
    code === 'auth/configuration-not-found' ||
    msg.includes('auth/operation-not-allowed') ||
    msg.includes('auth/configuration-not-found')
  );
}

export function parseAuthError(err: any): AuthErrorInfo {
  const code = err?.code || 'auth/unknown-error';
  let message = err?.message || 'Authentication failed. Please check your credentials and try again.';

  const isAccountExists = code === 'auth/email-already-in-use';
  const isInvalidCredential = code === 'auth/wrong-password' || code === 'auth/invalid-credential';
  const isUserNotFound = code === 'auth/user-not-found';
  const isWeakPassword = code === 'auth/weak-password';
  const isInvalidEmail = code === 'auth/invalid-email';

  if (isAccountExists) {
    message = 'An account already exists with this email. Please sign in or use "Reset Password" to receive a reset link by email.';
  } else if (isInvalidCredential) {
    message = 'Incorrect email or password. Use "Reset Password" if you need to reset your password via email.';
  } else if (isUserNotFound) {
    message = 'No account found with this email. If this is your first time, please create an account.';
  } else if (isWeakPassword) {
    message = 'Password must be at least 6 characters long.';
  } else if (isInvalidEmail) {
    message = 'Please enter a valid email address.';
  } else if (code === 'auth/requires-recent-login') {
    message = 'For your security, please enter your current password or sign in again to complete this action.';
  } else if (code === 'auth/too-many-requests') {
    message = 'Access temporarily restricted due to multiple failed login attempts. Please reset your password or wait a few minutes.';
  } else if (isOperationNotAllowedError(err)) {
    message = 'Email/password authentication is currently disabled on the Firebase project. Please contact risnerathletics@gmail.com.';
  }

  return {
    code,
    message,
    isAccountExists,
    isInvalidCredential,
    isWeakPassword,
    isInvalidEmail,
    isUserNotFound,
  };
}

const FirebaseContext = createContext<FirebaseContextType>({
  user: null,
  loading: true,
  isAuthenticating: false,
  isCloudConnected: false,
  authError: null,
  clearAuthError: () => {},
  signInWithEmail: async () => null,
  signUpWithEmail: async () => null,
  sendPasswordSetupEmail: async () => {},
  setUserPassword: async () => {},
  deleteUserAccount: async () => {},
  signOutUser: async () => {},
});

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(() => auth.currentUser || getFallbackAuthUser());
  const [loading, setLoading] = useState<boolean>(true);
  const [isAuthenticating, setIsAuthenticating] = useState<boolean>(false);
  const [isCloudConnected, setIsCloudConnected] = useState<boolean>(false);
  const [authError, setAuthError] = useState<AuthErrorInfo | null>(null);

  useEffect(() => {
    // 1. Check Firestore database connection test on initial boot
    testFirestoreConnection().then((connected) => {
      setIsCloudConnected(connected);
    });

    const handleOnline = () => setIsCloudConnected(true);
    const handleOffline = () => setIsCloudConnected(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Safety timeout in case IndexedDB auth state check is delayed inside a preview iframe
    const authTimeout = setTimeout(() => {
      setLoading((prev) => {
        if (prev) {
          const fallback = auth.currentUser || getFallbackAuthUser();
          if (fallback) setUser(fallback);
        }
        return false;
      });
    }, 1500);

    // 2. Auth state listener (tracks Firebase user session or seamless local fallback session)
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      clearTimeout(authTimeout);
      if (currentUser) {
        setFallbackAuthSession(null);
        setUser(currentUser);
        setIsCloudConnected(true);
        setAuthError(null);
      } else {
        const fallback = getFallbackAuthUser();
        setUser(fallback);
      }
      setLoading(false);
    });

    const handleLocalAuthChange = () => {
      if (!auth.currentUser) {
        setUser(getFallbackAuthUser());
      }
    };
    window.addEventListener('local_auth_state_changed', handleLocalAuthChange);

    return () => {
      clearTimeout(authTimeout);
      unsubscribe();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('local_auth_state_changed', handleLocalAuthChange);
    };
  }, []);

  // Sign In with Email & Password via Firebase Auth (no unverified local bypass)
  const handleSignInWithEmail = async (email: string, password: string): Promise<User | null> => {
    setIsAuthenticating(true);
    setAuthError(null);
    const cleanEmail = email.trim();
    try {
      const userCredential = await signInWithEmailAndPassword(auth, cleanEmail, password);
      setFallbackAuthSession(null);
      setUser(userCredential.user);
      setIsCloudConnected(true);
      return userCredential.user;
    } catch (err: any) {
      console.warn('[Firebase] Email sign-in error:', err);
      const parsed = parseAuthError(err);
      setAuthError(parsed);
      throw err;
    } finally {
      setIsAuthenticating(false);
    }
  };

  // Sign Up / Create Account with Email & Password via Firebase Auth
  const handleSignUpWithEmail = async (
    email: string, 
    password: string, 
    displayName?: string
  ): Promise<User | null> => {
    setIsAuthenticating(true);
    setAuthError(null);
    const cleanEmail = email.trim();
    try {
      const userCredential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      if (displayName && userCredential.user) {
        try {
          await updateProfile(userCredential.user, { displayName });
        } catch (profileErr) {
          console.warn('[Firebase] Profile display name set error:', profileErr);
        }
      }
      setFallbackAuthSession(null);
      setUser(userCredential.user);
      setIsCloudConnected(true);
      return userCredential.user;
    } catch (err: any) {
      console.warn('[Firebase] Email sign-up error:', err);
      const parsed = parseAuthError(err);
      setAuthError(parsed);
      throw err;
    } finally {
      setIsAuthenticating(false);
    }
  };

  // Secure Password Reset: ALWAYS sends a Firebase Auth verified email reset link.
  // Never allows direct unverified password overwrites or account takeover by email alone.
  const handleSendPasswordSetupEmail = async (email: string): Promise<void> => {
    setIsAuthenticating(true);
    setAuthError(null);
    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      const invalidErr = { code: 'auth/invalid-email', message: 'Please enter a valid email address.' };
      setAuthError(parseAuthError(invalidErr));
      setIsAuthenticating(false);
      throw invalidErr;
    }
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
    } catch (err: any) {
      // Do not leak whether an email address is registered (prevent account enumeration)
      if (err?.code === 'auth/user-not-found') {
        return;
      }
      console.warn('[Firebase] Password reset email error:', err);
      const parsed = parseAuthError(err);
      setAuthError(parsed);
      throw err;
    } finally {
      setIsAuthenticating(false);
    }
  };

  // Authenticated password change — requires current password verification when user has password auth
  const handleSetUserPassword = async (newPassword: string, currentPassword?: string): Promise<void> => {
    const activeUser = auth.currentUser;
    if (!activeUser || !activeUser.email) {
      const err = new Error('You must be signed in with a verified cloud account to change your password.');
      setAuthError(parseAuthError(err));
      throw err;
    }
    setIsAuthenticating(true);
    setAuthError(null);
    try {
      const hasPasswordProvider = activeUser.providerData?.some((p) => p.providerId === 'password');
      if (hasPasswordProvider) {
        if (!currentPassword) {
          throw new Error('Please enter your current password to verify your identity.');
        }
        const credential = EmailAuthProvider.credential(activeUser.email, currentPassword);
        await reauthenticateWithCredential(activeUser, credential);
        await updatePassword(activeUser, newPassword);
      } else {
        const credential = EmailAuthProvider.credential(activeUser.email, newPassword);
        await linkWithCredential(activeUser, credential);
      }
    } catch (err: any) {
      console.warn('[Firebase] Update user password error:', err);
      const parsed = parseAuthError(err);
      setAuthError(parsed);
      throw err;
    } finally {
      setIsAuthenticating(false);
    }
  };

  // Authenticated account deletion — re-authenticates with password if provided, then deletes Firebase Auth account
  const handleDeleteUserAccount = async (currentPassword?: string): Promise<void> => {
    const activeUser = auth.currentUser;
    if (!activeUser) {
      setFallbackAuthSession(null);
      setUser(null);
      return;
    }
    setIsAuthenticating(true);
    setAuthError(null);
    try {
      if (currentPassword && activeUser.email) {
        const credential = EmailAuthProvider.credential(activeUser.email, currentPassword);
        await reauthenticateWithCredential(activeUser, credential);
      }
      await deleteUser(activeUser);
      setFallbackAuthSession(null);
      setUser(null);
    } catch (err: any) {
      console.warn('[Firebase] Delete user account error:', err);
      const parsed = parseAuthError(err);
      setAuthError(parsed);
      throw err;
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleSignOut = async () => {
    try {
      setFallbackAuthSession(null);
      await signOut(auth);
      setUser(null);
      setAuthError(null);
    } catch (err) {
      console.error('[Firebase] Sign out error:', err);
      setUser(null);
    }
  };

  const clearAuthError = () => {
    setAuthError(null);
  };

  return (
    <FirebaseContext.Provider
      value={{
        user,
        loading,
        isAuthenticating,
        isCloudConnected,
        authError,
        clearAuthError,
        signInWithEmail: handleSignInWithEmail,
        signUpWithEmail: handleSignUpWithEmail,
        sendPasswordSetupEmail: handleSendPasswordSetupEmail,
        setUserPassword: handleSetUserPassword,
        deleteUserAccount: handleDeleteUserAccount,
        signOutUser: handleSignOut,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
};

export function useFirebase() {
  return useContext(FirebaseContext);
}
