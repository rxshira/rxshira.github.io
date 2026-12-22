import { initializeApp, FirebaseApp, getApp, getApps } from "firebase/app";
import { getFirestore, Firestore } from "firebase/firestore";

// The ONE place the Firebase app is created. Everything else (Auth in ./firebaseAuth,
// Storage in ./firebaseStorage, carpool code) reuses `app` from here; those live in
// separate modules so the public homepage never downloads them.
//
// These values are the public Firebase *web* config. They are not secrets: access is
// enforced by firestore.rules, not by hiding this config.

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

let app: FirebaseApp | null = null;
let db: Firestore;

// Validation: check we have the critical keys (a build without them runs on the
// bundled fallback content instead of crashing).
let isConfigValid = !!(firebaseConfig.apiKey &&
                       firebaseConfig.projectId &&
                       firebaseConfig.apiKey !== "placeholder" &&
                       firebaseConfig.apiKey.length > 5);

try {
  if (isConfigValid) {
    app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
    db = getFirestore(app);
  } else {
    console.warn("Firebase configuration is missing or invalid. Showing built-in content only.");
    db = {} as unknown as Firestore;
  }
} catch (error) {
  console.error("Firebase initialization failed:", error);
  app = null;
  isConfigValid = false;
  db = {} as unknown as Firestore;
}

export { app, db, isConfigValid };
