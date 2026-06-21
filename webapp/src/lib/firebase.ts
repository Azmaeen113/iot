import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { getDatabase } from 'firebase/database';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getDatabase(app);

export const DEMO_BED_ID = import.meta.env.VITE_DEMO_BED_ID || 'bed-a101';
export const DEMO_DEVICE_ID = import.meta.env.VITE_DEMO_DEVICE_ID || 'ESP32-BED-A101';

/** Anonymous auth so Realtime DB rules (auth != null) pass for the web app. */
export async function ensureAuth(): Promise<void> {
  if (auth.currentUser) return;
  await signInAnonymously(auth);
}

export function waitForAuth(): Promise<void> {
  return new Promise((resolve) => {
    const unsub = onAuthStateChanged(auth, (user) => {
      if (user) {
        unsub();
        resolve();
      }
    });
    ensureAuth().catch(console.error);
  });
}
