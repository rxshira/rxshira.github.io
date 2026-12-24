import React, { createContext, useContext, useState, useEffect } from 'react';
import { 
  signInWithPopup, 
  GoogleAuthProvider, 
  signOut, 
  onAuthStateChanged,
  signInWithEmailAndPassword,
  User as FirebaseUser 
} from 'firebase/auth';
import { isConfigValid } from '../lib/firebase';
import { auth } from '../lib/firebaseAuth';
import { isSiteAdminUser } from '../lib/siteAdmin';

interface AuthContextType {
  user: FirebaseUser | null;
  loading: boolean;
  /**
   * May edit the public site content. Mirrors isAdmin() in firestore.rules, which is
   * what actually enforces it; this only decides what the admin UI shows.
   */
  isSiteAdmin: boolean;
  authError: string | null;
  loginWithEmail: (email: string, pass: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Friendlier text for the common Firebase Auth failures.
const authMessage = (error: unknown): string => {
  const code = (error as { code?: string })?.code || '';
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Sign-in was cancelled.';
    case 'auth/popup-blocked':
      return 'The browser blocked the sign-in popup. Allow popups for this site and try again.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-email':
      return 'Wrong email or password.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a few minutes and try again.';
    case 'auth/network-request-failed':
      return "Couldn't reach Firebase. Check your connection and try again.";
    case 'auth/unauthorized-domain':
      return 'This domain is not authorised for sign-in (add it under Firebase Console > Authentication > Settings > Authorized domains).';
    default:
      return (error as { message?: string })?.message || String(error);
  }
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    // Clear any leftover session from the old password login, which never signed in to Firebase.
    localStorage.removeItem('admin_session');

    // Listen to Firebase Auth. This also fires when a session ends or can't be
    // refreshed (signed out elsewhere, account disabled), so the UI follows.
    if (isConfigValid) {
      return onAuthStateChanged(auth, (firebaseUser) => {
        setUser(firebaseUser);
        setLoading(false);
      });
    } else {
      setLoading(false);
    }
  }, []);

  const loginWithGoogle = async () => {
    if (!isConfigValid) {
      setAuthError("Firebase is not configured.");
      return;
    }
    try {
      const provider = new GoogleAuthProvider();
      const result = await signInWithPopup(auth, provider);
      setUser(result.user);
    } catch (error) {
      console.error("Google login failed:", error);
      setAuthError(authMessage(error));
    }
  };

  const loginWithEmail = async (email: string, pass: string) => {
    if (!isConfigValid) return;
    try {
      const result = await signInWithEmailAndPassword(auth, email, pass);
      setUser(result.user);
    } catch (error) {
      setAuthError(authMessage(error));
      throw error;
    }
  };


  const logout = async () => {
    if (isConfigValid) {
      await signOut(auth);
    }
    setUser(null);
  };

  const clearError = () => setAuthError(null);

  return (
    <AuthContext.Provider value={{ 
      user,
      loading,
      isSiteAdmin: isSiteAdminUser(user),
      authError,
      loginWithEmail,
      loginWithGoogle,
      logout,
      clearError,
    }}>
      {children}
    </AuthContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
