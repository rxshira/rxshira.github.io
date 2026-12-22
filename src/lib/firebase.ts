import { initializeApp, FirebaseApp, getApp, getApps } from "firebase/app";
import { getFirestore, Firestore } from "firebase/firestore";

// Core Firebase app + Firestore, needed by the public homepage.
// Auth and Storage live in ./firebaseAuth and ./firebaseStorage so they are only
// downloaded by the admin and carpool pages that use them.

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

// Validation: Check if we have the critical keys
const isConfigValid = !!(firebaseConfig.apiKey && 
                        firebaseConfig.projectId && 
                        firebaseConfig.apiKey !== "placeholder" &&
                        firebaseConfig.apiKey.length > 5);

try {
  if (isConfigValid) {
    app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
    db = getFirestore(app);
    console.log("✅ Firebase initialized successfully.");
  } else {
    console.warn("⚠️ Firebase configuration is missing or invalid. Running in local mode.");
    db = {} as any;
  }
} catch (error) {
  console.error("❌ Firebase initialization failed:", error);
  app = null;
  db = {} as any;
}

export { app, db, isConfigValid };
