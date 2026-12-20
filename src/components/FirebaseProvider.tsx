import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import { auth, googleProvider, testConnection } from '../firebase';

interface FirebaseContextValue {
  firebaseUser: FirebaseUser | null;
  authReady: boolean;
  firestoreReady: boolean;
  signInWithGoogle: () => Promise<FirebaseUser | null>;
  registerWithPhoneCredentials: (
    syntheticEmail: string,
    password: string,
    displayName?: string
  ) => Promise<FirebaseUser>;
  signInWithPhoneCredentials: (
    syntheticEmail: string,
    password: string
  ) => Promise<FirebaseUser>;
  signOutFirebase: () => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [firestoreReady, setFirestoreReady] = useState(false);

  useEffect(() => {
    let active = true;
    void testConnection().then((ok) => {
      if (active) {
        setFirestoreReady(ok);
      }
    });

    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setFirebaseUser(nextUser);
      setAuthReady(true);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  async function signInWithGoogle(): Promise<FirebaseUser | null> {
    const credential = await signInWithPopup(auth, googleProvider);
    return credential.user ?? null;
  }

  async function registerWithPhoneCredentials(
    syntheticEmail: string,
    password: string,
    displayName?: string
  ): Promise<FirebaseUser> {
    const credential = await createUserWithEmailAndPassword(auth, syntheticEmail, password);
    const trimmedName = displayName?.trim();
    if (trimmedName) {
      await updateProfile(credential.user, { displayName: trimmedName }).catch(() => {});
    }
    return credential.user;
  }

  async function signInWithPhoneCredentials(
    syntheticEmail: string,
    password: string
  ): Promise<FirebaseUser> {
    const credential = await signInWithEmailAndPassword(auth, syntheticEmail, password);
    return credential.user;
  }

  async function signOutFirebase(): Promise<void> {
    await signOut(auth);
  }

  return (
    <FirebaseContext.Provider
      value={{
        firebaseUser,
        authReady,
        firestoreReady,
        signInWithGoogle,
        registerWithPhoneCredentials,
        signInWithPhoneCredentials,
        signOutFirebase,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase must be used inside FirebaseProvider');
  }
  return ctx;
}
