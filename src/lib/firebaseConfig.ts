// The public Firebase *web* config, and whether this build has one. Kept apart from
// ./firebase so code that only needs to know "is there a database?" (the first render
// of DataContext) doesn't pull the Firebase SDK into the homepage's entry chunk.

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

/** Validation: the critical keys are present (a build without them runs on the bundled content). */
export const hasFirebaseConfig = !!(firebaseConfig.apiKey &&
                                    firebaseConfig.projectId &&
                                    firebaseConfig.apiKey !== "placeholder" &&
                                    firebaseConfig.apiKey.length > 5);
