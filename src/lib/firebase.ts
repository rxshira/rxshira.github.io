import { initializeApp, FirebaseApp, getApp, getApps } from "firebase/app";
import { getFirestore, Firestore } from "firebase/firestore";
import { firebaseConfig, hasFirebaseConfig } from "./firebaseConfig";

// The ONE place the Firebase app is created. Auth (./firebaseAuth, admin pages only)
// reuses `app` from here; it lives in a separate module so the public homepage never
// downloads it.
//
// The config (./firebaseConfig) is the public Firebase *web* config. It is not a secret:
// access is enforced by firestore.rules, not by hiding this config.

let app: FirebaseApp | null = null;
let db: Firestore;
let isConfigValid = hasFirebaseConfig;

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
