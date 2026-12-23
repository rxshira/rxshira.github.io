// Security rules tests. Run from functions/:  npm run test:rules
// (starts the Firestore + Storage emulators for a throwaway demo project;
// nothing touches the live Firebase project).
import {test, before, after, beforeEach} from "node:test";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {
  initializeTestEnvironment, assertFails, assertSucceeds,
} from "@firebase/rules-unit-testing";
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection, query, where,
  getDocs, serverTimestamp,
} from "firebase/firestore";
import {ref, uploadBytes} from "firebase/storage";

const root = fileURLToPath(new URL("../../", import.meta.url));
const ADMIN_UID = "GXPa6y5Nt1aQYz4IZhOzRpIalxG2";
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-rules-test",
    firestore: {rules: readFileSync(root + "firestore.rules", "utf8")},
    storage: {rules: readFileSync(root + "storage.rules", "utf8")},
  });
});
after(async () => env?.cleanup());

const profile = (id, extra = {}) => ({
  id, full_name: id, email: `${id}@x.com`, access_status: "pending",
  is_admin: false, submission_count: 0, ...extra,
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "site/content"), {title: "hi"});
    await setDoc(doc(db, "carpool_users/alice"), profile("alice", {access_status: "approved"}));
    await setDoc(doc(db, "carpool_users/bob"), profile("bob", {access_status: "approved"}));
    await setDoc(doc(db, "carpool_users/pat"), profile("pat"));
    await setDoc(doc(db, "carpool_users/rex"), profile("rex", {
      access_status: "rejected", rejection_action: "contact", submission_count: 1,
    }));
    await setDoc(doc(db, "carpool_users/fay"), profile("fay", {
      access_status: "rejected", rejection_action: "fix", submission_count: 1,
    }));
    await setDoc(doc(db, "ride_requests/r1"), {
      sender_id: "bob", receiver_id: "alice", type: "pickup_request", status: "pending",
    });
    await setDoc(doc(db, "carpools/p1"), {member_ids: ["alice"], driver_id: "alice"});
  });
});

const as = (uid, email) => env.authenticatedContext(uid, {
  email: email ?? `${uid}@x.com`, email_verified: true,
}).firestore();
const anon = () => env.unauthenticatedContext().firestore();
const admin = () => as(ADMIN_UID, "someone@else.com");

test("site content: public read, admin write", async () => {
  await assertSucceeds(getDoc(doc(anon(), "site/content")));
  await assertFails(setDoc(doc(as("alice"), "site/content"), {projects: []}, {merge: true}));
  await assertSucceeds(setDoc(doc(admin(), "site/content"), {projects: []}, {merge: true}));
  // A full overwrite that drops existing fields is refused (guards against content wipes).
  await assertFails(setDoc(doc(admin(), "site/content"), {projects: []}));
  await assertFails(setDoc(doc(admin(), "site/content"), {junk: 1}, {merge: true}));
  await assertFails(deleteDoc(doc(admin(), "site/content")));
  const cmu = env.authenticatedContext("cmu", {
    email: "shirar@andrew.cmu.edu", email_verified: true,
  }).firestore();
  await assertSucceeds(setDoc(doc(cmu, "site/content"), {settings: {a: 1}}, {merge: true}));
  const unverified = env.authenticatedContext("cmu2", {
    email: "shirar@andrew.cmu.edu", email_verified: false,
  }).firestore();
  await assertFails(setDoc(doc(unverified, "site/content"), {settings: {a: 2}}, {merge: true}));
});

test("carpool is closed: signed-in users can't read or write anything", async () => {
  const alice = as("alice"); // seeded as an approved user
  await assertFails(getDoc(doc(alice, "carpool_users/alice")));
  await assertFails(getDocs(query(collection(alice, "carpool_users"),
    where("access_status", "==", "approved"))));
  await assertFails(setDoc(doc(as("newbie"), "carpool_users/newbie"), {
    id: "newbie", email: "newbie@x.com", access_status: "pending", is_admin: false,
  }));
  await assertFails(updateDoc(doc(alice, "carpool_users/alice"), {full_name: "x"}));
  await assertFails(getDocs(collection(alice, "carpools")));
  await assertFails(addDoc(collection(alice, "ride_requests"), {
    sender_id: "alice", receiver_id: "bob", status: "pending", created_at: serverTimestamp(),
  }));
  await assertFails(addDoc(collection(alice, "system_logs"), {
    user_id: "alice", action: "x", created_at: serverTimestamp(),
  }));
  await assertFails(getDoc(doc(anon(), "carpool_users/alice")));
});

test("carpool is closed: admin can still read and clean up", async () => {
  await assertSucceeds(getDoc(doc(admin(), "carpool_users/alice")));
  await assertSucceeds(getDocs(collection(admin(), "carpool_users")));
  await assertSucceeds(getDocs(collection(admin(), "system_logs")));
  await assertSucceeds(deleteDoc(doc(admin(), "carpool_users/alice")));
});

test("storage: offer letters are admin-only", async () => {
  const bytes = new Uint8Array([1, 2, 3]);
  const meta = {contentType: "image/png"};
  await assertFails(uploadBytes(ref(env.authenticatedContext("alice").storage(), "offers/alice/a.png"), bytes, meta));
  await assertSucceeds(uploadBytes(ref(env.authenticatedContext(ADMIN_UID).storage(), "offers/alice/a.png"), bytes, meta));
});
