import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  testFirestoreConnection,
} from '../lib/firebase';
import {
  handleFirestoreError,
  isQuotaExceededError,
  OperationType,
} from '../lib/firebaseErrors';

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  profileReady: boolean;
  authLoading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<boolean>;
  signOutUser: () => Promise<void>;
  clearAuthError: () => void;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

// Deduplicate concurrent profile syncs (e.g., onAuthStateChanged + signInWithPopup)
const inflightProfileUpserts = new Map<string, Promise<void>>();
const syncedProfileUids = new Set<string>();

function clampString(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

async function runUserProfileTransaction(user: User): Promise<void> {
  // Ensure the Auth ID token (including email_verified) is ready for Firestore rules
  await user.getIdToken();

  const userDocPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const privateRef = doc(db, 'users', user.uid, 'private', 'info');

  const displayName = clampString(
    user.displayName || user.email?.split('@')[0] || 'Territory User',
    120
  );
  const photoURL = user.photoURL ? clampString(user.photoURL, 500) : '';
  const rawEmail = user.email ? clampString(user.email, 200) : '';
  const cleanEmail = rawEmail.length >= 3 ? rawEmail : '';

  try {
    await runTransaction(db, async (tx) => {
      // Firestore transactions require all reads before any writes
      const userSnap = await tx.get(userRef);
      const privSnap = cleanEmail ? await tx.get(privateRef) : null;

      if (!userSnap.exists()) {
        const profilePayload: Record<string, unknown> = {
          uid: user.uid,
          displayName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (photoURL) {
          profilePayload.photoURL = photoURL;
        }
        tx.set(userRef, profilePayload);
      } else {
        const existingData = userSnap.data() as {
          displayName?: unknown;
          photoURL?: unknown;
        };
        const existingDisplayName =
          typeof existingData.displayName === 'string' ? existingData.displayName : '';
        const existingPhotoURL =
          typeof existingData.photoURL === 'string' ? existingData.photoURL : '';

        const updatePayload: Record<string, unknown> = {};
        if (existingDisplayName !== displayName) {
          updatePayload.displayName = displayName;
        }
        if (photoURL && existingPhotoURL !== photoURL) {
          updatePayload.photoURL = photoURL;
        }
        if (Object.keys(updatePayload).length > 0) {
          updatePayload.updatedAt = serverTimestamp();
          tx.update(userRef, updatePayload);
        }
      }

      if (cleanEmail && privSnap) {
        if (!privSnap.exists()) {
          tx.set(privateRef, {
            uid: user.uid,
            email: cleanEmail,
            updatedAt: serverTimestamp(),
          });
        } else {
          const existingPriv = privSnap.data() as { email?: unknown };
          if (existingPriv.email !== cleanEmail) {
            tx.update(privateRef, {
              email: cleanEmail,
              updatedAt: serverTimestamp(),
            });
          }
        }
      }
    });
    syncedProfileUids.add(user.uid);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userDocPath);
  }
}

function upsertUserProfileDocs(user: User): Promise<void> {
  if (!user.emailVerified) {
    return Promise.resolve();
  }
  if (syncedProfileUids.has(user.uid)) {
    return Promise.resolve();
  }
  const existing = inflightProfileUpserts.get(user.uid);
  if (existing) {
    return existing;
  }
  const promise = runUserProfileTransaction(user).finally(() => {
    inflightProfileUpserts.delete(user.uid);
  });
  inflightProfileUpserts.set(user.uid, promise);
  return promise;
}

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [profileReadyUid, setProfileReadyUid] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void testFirestoreConnection();

    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      if (!active) return;
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setProfileReadyUid(null);
        return;
      }
      if (!nextUser.emailVerified) {
        setProfileReadyUid(nextUser.uid);
        return;
      }
      void upsertUserProfileDocs(nextUser)
        .then(() => {
          if (active) {
            setProfileReadyUid(nextUser.uid);
          }
        })
        .catch((err) => {
          if (!active) return;
          if (isQuotaExceededError(err)) {
            setAuthError('Cloud sync quota reached for today. Changes stay saved locally.');
          } else {
            console.error('Failed to sync user profile:', err);
          }
        });
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      if (!result.user.emailVerified) {
        setProfileReadyUid(result.user.uid);
        setAuthError(
          'Your Google account email is not verified yet. Cloud sync requires a verified email.'
        );
      } else {
        await upsertUserProfileDocs(result.user);
        setProfileReadyUid(result.user.uid);
      }
      return true;
    } catch (err: unknown) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: string }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return false;
      }
      if (code === 'auth/popup-blocked') {
        setAuthError('Sign-in popup was blocked by your browser. Please allow popups and retry.');
      } else if (isQuotaExceededError(err)) {
        setAuthError('Cloud sync quota reached for today. Your local data remains safe.');
      } else {
        setAuthError('Could not complete Google Sign-In. Please try again.');
        console.error('Google Sign-In error:', err);
      }
      return false;
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const signOutUser = useCallback(async (): Promise<void> => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      const currentUid = auth.currentUser?.uid;
      await signOut(auth);
      if (currentUid) {
        syncedProfileUids.delete(currentUid);
      }
      setProfileReadyUid(null);
    } catch (err) {
      setAuthError('Could not sign out right now. Please try again.');
      console.error('Sign-out error:', err);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const profileReady = !user || profileReadyUid === user.uid;

  const value = useMemo<FirebaseContextValue>(
    () => ({
      user,
      authReady,
      profileReady,
      authLoading,
      authError,
      signInWithGoogle,
      signOutUser,
      clearAuthError,
    }),
    [
      user,
      authReady,
      profileReady,
      authLoading,
      authError,
      signInWithGoogle,
      signOutUser,
      clearAuthError,
    ]
  );

  return <FirebaseContext.Provider value={value}>{children}</FirebaseContext.Provider>;
};

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase must be used inside a <FirebaseProvider>.');
  }
  return ctx;
}
