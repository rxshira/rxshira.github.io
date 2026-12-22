import { getAuth, Auth } from "firebase/auth";
import { app } from "./firebase";

let auth: Auth;

try {
  auth = app ? getAuth(app) : ({ onAuthStateChanged: () => () => {} } as any);
} catch (error) {
  console.error("❌ Firebase Auth initialization failed:", error);
  auth = { onAuthStateChanged: () => () => {} } as any;
}

export { auth };
