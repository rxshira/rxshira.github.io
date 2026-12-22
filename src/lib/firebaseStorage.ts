import { getStorage, FirebaseStorage } from "firebase/storage";
import { app } from "./firebase";

let storage: FirebaseStorage;

try {
  storage = app ? getStorage(app) : ({} as any);
} catch (error) {
  console.error("❌ Firebase Storage initialization failed:", error);
  storage = {} as any;
}

export { storage };
