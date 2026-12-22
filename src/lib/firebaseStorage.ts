import { getStorage, FirebaseStorage } from "firebase/storage";
import { app } from "./firebase";

let storage: FirebaseStorage;

try {
  storage = app ? getStorage(app) : ({} as unknown as FirebaseStorage);
} catch (error) {
  console.error("Firebase Storage initialization failed:", error);
  storage = {} as unknown as FirebaseStorage;
}

export { storage };
