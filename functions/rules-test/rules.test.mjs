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

test("profiles: read scope", async () => {
  await assertFails(getDoc(doc(anon(), "carpool_users/alice")));
  await assertSucceeds(getDoc(doc(as("pat"), "carpool_users/pat")));
  await assertFails(getDoc(doc(as("pat"), "carpool_users/alice")));
  await assertSucceeds(getDoc(doc(as("alice"), "carpool_users/bob")));
  await assertFails(getDoc(doc(as("alice"), "carpool_users/pat")));
  const approvedQ = query(collection(as("alice"), "carpool_users"),
    where("access_status", "==", "approved"));
  await assertSucceeds(getDocs(approvedQ));
  await assertFails(getDocs(collection(as("alice"), "carpool_users")));
  await assertSucceeds(getDocs(collection(admin(), "carpool_users")));
});

test("profiles: create own, pending only, not admin", async () => {
  const db = as("newbie");
  await assertFails(setDoc(doc(db, "carpool_users/other"), profile("other")));
  await assertFails(setDoc(doc(db, "carpool_users/newbie"),
    profile("newbie", {access_status: "approved"})));
  await assertFails(setDoc(doc(db, "carpool_users/newbie"),
    profile("newbie", {is_admin: true})));
  await assertFails(setDoc(doc(db, "carpool_users/newbie"),
    profile("newbie", {email: "spoof@x.com"})));
  await assertSucceeds(setDoc(doc(db, "carpool_users/newbie"),
    {...profile("newbie"), created_at: serverTimestamp()}));
});

test("profiles: users cannot approve themselves or edit admin fields", async () => {
  await assertFails(updateDoc(doc(as("pat"), "carpool_users/pat"), {access_status: "approved"}));
  await assertFails(updateDoc(doc(as("pat"), "carpool_users/pat"), {is_admin: true}));
  await assertFails(updateDoc(doc(as("fay"), "carpool_users/fay"), {rejection_action: "fix", rejection_reason: ""}));
  await assertFails(updateDoc(doc(as("pat"), "carpool_users/pat"), {submission_count: 0, full_name: 5}));
  await assertFails(updateDoc(doc(as("pat"), "carpool_users/bob"), {full_name: "x"}));
  await assertSucceeds(updateDoc(doc(as("pat"), "carpool_users/pat"),
    {full_name: "Pat", zip_code: "95141", submission_count: 1}));
  // Can't reset the strike counter.
  await assertFails(updateDoc(doc(as("fay"), "carpool_users/fay"), {submission_count: 0}));
});

test("profiles: resubmission after rejection", async () => {
  await assertSucceeds(updateDoc(doc(as("fay"), "carpool_users/fay"),
    {access_status: "pending", submission_count: 2}));
  await assertFails(updateDoc(doc(as("rex"), "carpool_users/rex"),
    {access_status: "pending", submission_count: 2}));
  await assertSucceeds(updateDoc(doc(admin(), "carpool_users/pat"), {access_status: "approved"}));
  await assertFails(deleteDoc(doc(as("pat"), "carpool_users/pat")));
  await assertSucceeds(deleteDoc(doc(admin(), "carpool_users/pat")));
});

test("carpools: approved read, admin-only write", async () => {
  await assertSucceeds(getDoc(doc(as("alice"), "carpools/p1")));
  await assertFails(getDoc(doc(as("pat"), "carpools/p1")));
  await assertFails(setDoc(doc(as("alice"), "carpools/p2"), {member_ids: ["alice"]}));
  await assertSucceeds(setDoc(doc(admin(), "carpools/p2"), {member_ids: []}));
});

test("ride requests", async () => {
  const good = {sender_id: "alice", receiver_id: "bob", type: "drive_offer",
    status: "pending", created_at: serverTimestamp()};
  await assertSucceeds(addDoc(collection(as("alice"), "ride_requests"), good));
  await assertFails(addDoc(collection(as("alice"), "ride_requests"), {...good, sender_id: "bob"}));
  await assertFails(addDoc(collection(as("alice"), "ride_requests"), {...good, status: "accepted"}));
  await assertFails(addDoc(collection(as("pat"), "ride_requests"),
    {...good, sender_id: "pat"}));
  await assertSucceeds(getDocs(query(collection(as("alice"), "ride_requests"),
    where("receiver_id", "==", "alice"), where("status", "==", "pending"))));
  await assertFails(getDocs(collection(as("alice"), "ride_requests")));
  await assertFails(getDoc(doc(as("pat"), "ride_requests/r1")));
  await assertFails(updateDoc(doc(as("alice"), "ride_requests/r1"), {status: "accepted"}));
  await assertFails(deleteDoc(doc(as("pat"), "ride_requests/r1")));
  await assertSucceeds(deleteDoc(doc(as("alice"), "ride_requests/r1")));
});

test("system logs: append-only, admin read", async () => {
  const log = {user_id: "pat", user_name: "Pat", action: "x", details: "y",
    type: "info", created_at: serverTimestamp()};
  await assertSucceeds(addDoc(collection(as("pat"), "system_logs"), log));
  await assertFails(addDoc(collection(as("pat"), "system_logs"), {...log, user_id: "alice"}));
  await assertFails(addDoc(collection(as("pat"), "system_logs"), {...log, created_at: new Date(0)}));
  await assertFails(addDoc(collection(anon(), "system_logs"), log));
  await assertFails(getDocs(collection(as("pat"), "system_logs")));
  await assertSucceeds(getDocs(collection(admin(), "system_logs")));
  await env.withSecurityRulesDisabled((ctx) =>
    setDoc(doc(ctx.firestore(), "system_logs/l1"), log));
  await assertFails(deleteDoc(doc(admin(), "system_logs/l1")));
});

test("storage: offer letters", async () => {
  const img = new Uint8Array([1, 2, 3]);
  const st = (uid) => env.authenticatedContext(uid, {email: `${uid}@x.com`}).storage();
  await assertSucceeds(uploadBytes(ref(st("pat"), "offers/pat/a.png"), img,
    {contentType: "image/png"}));
  await assertFails(uploadBytes(ref(st("pat"), "offers/bob/a.png"), img,
    {contentType: "image/png"}));
  await assertFails(uploadBytes(ref(st("pat"), "offers/pat/a.html"), img,
    {contentType: "text/html"}));
  await assertFails(uploadBytes(ref(st("pat"), "other/a.png"), img,
    {contentType: "image/png"}));
});

test("profiles: full ProfileForm submission is accepted", async () => {
  const form = {
    full_name: "Pat P", phone_number: "555-0100", role: "intern", start_month: "may",
    address: "1 Main St", zip_code: "95141", has_car: true, seats_available: 2,
    car_description: "Blue", willing_to_detour: true, max_detour_minutes: 10,
    preferred_arrival_time: "09:00", notes: "", offer_letter_url: "https://x/y.png",
  };
  await assertSucceeds(setDoc(doc(as("pat"), "carpool_users/pat"), {
    ...form, id: "pat", email: "pat@x.com", latitude: 37.33, longitude: -121.88,
    access_status: "pending", submission_count: 1, created_at: serverTimestamp(),
  }, {merge: true}));
  // Brand-new user whose profile doc doesn't exist yet.
  await assertSucceeds(setDoc(doc(as("zed"), "carpool_users/zed"), {
    ...form, id: "zed", email: "zed@x.com", latitude: 37.33, longitude: -121.88,
    access_status: "pending", submission_count: 1, created_at: serverTimestamp(),
  }, {merge: true}));
});
