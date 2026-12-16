import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  setDoc,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { Complaint } from './types';

// Initialize Firebase App
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// Initialize Auth
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

// Initialize Firestore
export const db = getFirestore(
  app,
  firebaseConfig.firestoreDatabaseId || '(default)'
);

// Sign in with Google
export async function signInWithGoogle(): Promise<FirebaseUser | null> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const user = result.user;

    // Save/update user profile in Firestore
    if (user) {
      await setDoc(
        doc(db, 'users', user.uid),
        {
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
          photoURL: user.photoURL,
          lastLoginAt: new Date().toISOString(),
        }
      );
    }
    return user;
  } catch (error: any) {
    console.error('Google Sign-in error:', error);
    throw error;
  }
}

// Sign out
export async function logoutUser() {
  await signOut(auth);
}

export async function authenticatedFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sign in is required for this request.');
  }

  const token = await user.getIdToken();
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${token}`);
  return fetch(input, { ...init, headers });
}

// Save complaint to Firestore
export async function saveComplaintToFirestore(complaint: Complaint) {
  if (!complaint.citizenUid) {
    console.error('Cannot persist a complaint without its authenticated reporter UID.');
    return;
  }

  const citizenComplaint = {
    id: complaint.id,
    citizenUid: complaint.citizenUid,
    category: complaint.category,
    title: complaint.title,
    description: complaint.description,
    originalLanguage: complaint.originalLanguage,
    ...(complaint.englishTranslation !== undefined
      ? { englishTranslation: complaint.englishTranslation }
      : {}),
    area: complaint.area,
    zone: complaint.zone,
    ward: complaint.ward,
    landmark: complaint.landmark,
    latitude: complaint.latitude,
    longitude: complaint.longitude,
    createdAt: complaint.createdAt,
    severity: complaint.severity,
    status: complaint.status,
    ...(complaint.photoUrl !== undefined ? { photoUrl: complaint.photoUrl } : {}),
    ...(complaint.citizenName !== undefined ? { citizenName: complaint.citizenName } : {}),
    ...(complaint.citizenPhone !== undefined ? { citizenPhone: complaint.citizenPhone } : {}),
  };

  try {
    await setDoc(doc(db, 'complaints', complaint.id), citizenComplaint);
  } catch (err) {
    console.warn('Error persisting complaint to Firestore:', err);
  }
}
