import { getAuth, Auth } from "firebase/auth";
import { app } from "./firebase";

// Stand-in used when Firebase isn't configured, so auth listeners are no-ops.
const noAuth = { onAuthStateChanged: () => () => {}, currentUser: null } as unknown as Auth;

let auth: Auth;

try {
  auth = app ? getAuth(app) : noAuth;
} catch (error) {
  console.error("Firebase Auth initialization failed:", error);
  auth = noAuth;
}

export { auth };
