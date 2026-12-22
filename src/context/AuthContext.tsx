import React, { createContext, useContext, useState, useEffect } from 'react';
import { 
  signInWithPopup, 
  GoogleAuthProvider, 
  signOut, 
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  User as FirebaseUser 
} from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db, isConfigValid } from '../lib/firebase';
import { auth } from '../lib/firebaseAuth';
import { CarpoolUser } from '../carpool/types';
import { isSiteAdminUser } from '../lib/siteAdmin';

interface AuthContextType {
  // Typed loosely because carpool code relies on it (e.g. user?.uid passed as string).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  user: FirebaseUser | any | null;
  carpoolUser: CarpoolUser | null;
  loading: boolean;
  /** Carpool admin (env allow-list or carpool_users.is_admin). UI only. */
  isAdmin: boolean;
  /**
   * May edit the public site content. Mirrors isAdmin() in firestore.rules, which is
   * what actually enforces it; this only decides what the admin UI shows.
   */
  isSiteAdmin: boolean;
  authError: string | null;
  signup: (email: string, pass: string) => Promise<void>;
  loginWithEmail: (email: string, pass: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  clearError: () => void;
  refreshCarpoolUser: () => Promise<void>;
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
  const [carpoolUser, setCarpoolUser] = useState<CarpoolUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const fetchCarpoolUser = async (uid: string) => {
    if (!isConfigValid) return null;
    try {
      const userDoc = await getDoc(doc(db, 'carpool_users', uid));
      if (userDoc.exists()) {
        return userDoc.data() as CarpoolUser;
      }
    } catch (error) {
      console.error("Error fetching carpool user:", error);
    }
    return null;
  };

  const checkAdminStatus = (email: string | null) => {
    if (!email) return false;
    const allowedEmails = (import.meta.env.VITE_ALLOWED_EMAILS || '').split(',').map((e: string) => e.trim().toLowerCase());
    return allowedEmails.includes(email.toLowerCase());
  };

  const ensureCarpoolUserExists = async (firebaseUser: FirebaseUser) => {
    const userRef = doc(db, 'carpool_users', firebaseUser.uid);
    const userSnap = await getDoc(userRef);
    
    if (!userSnap.exists()) {
      const newUser: Partial<CarpoolUser> = {
        id: firebaseUser.uid,
        full_name: firebaseUser.displayName || '',
        email: firebaseUser.email || '',
        access_status: 'pending',
        is_admin: checkAdminStatus(firebaseUser.email),
        created_at: serverTimestamp(),
      };
      await setDoc(userRef, newUser);
      setCarpoolUser(newUser as CarpoolUser);
    } else {
      setCarpoolUser(userSnap.data() as CarpoolUser);
    }
    setIsAdmin(checkAdminStatus(firebaseUser.email) || userSnap.data()?.is_admin || isAdmin);
  };

  useEffect(() => {
    // Clear any leftover session from the old password login, which never signed in to Firebase.
    localStorage.removeItem('admin_session');

    // Listen to Firebase Auth. This also fires when a session ends or can't be
    // refreshed (signed out elsewhere, account disabled), so the UI follows.
    if (isConfigValid) {
      let active = true;
      const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
        if (firebaseUser) {
          setUser(firebaseUser);
          const cUser = await fetchCarpoolUser(firebaseUser.uid);
          if (!active) return;
          setCarpoolUser(cUser);

          const isEmailAdmin = checkAdminStatus(firebaseUser.email);
          setIsAdmin(isEmailAdmin || (cUser?.is_admin ?? false));
        } else {
          setUser(null);
          setCarpoolUser(null);
          setIsAdmin(false);
        }
        setLoading(false);
      });
      return () => {
        active = false;
        unsubscribe();
      };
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
      try {
        await ensureCarpoolUserExists(result.user);
      } catch (error) {
        // The sign-in itself worked; don't block the site admin on a carpool profile.
        console.error("Could not create carpool profile:", error);
      }
    } catch (error) {
      console.error("Google login failed:", error);
      setAuthError(authMessage(error));
    }
  };

  const signup = async (email: string, pass: string) => {
    if (!isConfigValid) return;
    try {
      const result = await createUserWithEmailAndPassword(auth, email, pass);
      await ensureCarpoolUserExists(result.user);
      setUser(result.user);
    } catch (error) {
      setAuthError(authMessage(error));
      throw error;
    }
  };

  const loginWithEmail = async (email: string, pass: string) => {
    if (!isConfigValid) return;
    try {
      const result = await signInWithEmailAndPassword(auth, email, pass);
      const cUser = await fetchCarpoolUser(result.user.uid);
      setCarpoolUser(cUser);
      setUser(result.user);
      setIsAdmin(checkAdminStatus(result.user.email) || cUser?.is_admin || false);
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
    setCarpoolUser(null);
    setIsAdmin(false);
    localStorage.removeItem('admin_session');
    localStorage.removeItem('testing_session');
  };

  const refreshCarpoolUser = async () => {
    if (user?.uid) {
      const cUser = await fetchCarpoolUser(user.uid);
      setCarpoolUser(cUser);
    }
  };

  const clearError = () => setAuthError(null);

  return (
    <AuthContext.Provider value={{ 
      user, 
      carpoolUser, 
      loading, 
      isAdmin, 
      isSiteAdmin: isSiteAdminUser(user),
      authError, 
      signup,
      loginWithEmail,
      loginWithGoogle, 
      logout, 
      clearError,
      refreshCarpoolUser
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
