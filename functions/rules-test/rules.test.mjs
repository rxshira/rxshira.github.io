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
import {ref, uploadBytes, getBytes, deleteObject} from "firebase/storage";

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
  await assertSucceeds(setDoc(doc(cmu, "site/content"), {settings: {name: "a"}}, {merge: true}));
  const unverified = env.authenticatedContext("cmu2", {
    email: "shirar@andrew.cmu.edu", email_verified: false,
  }).firestore();
  await assertFails(setDoc(doc(unverified, "site/content"), {settings: {name: "b"}}, {merge: true}));
});

test("site content: shape limits on what the admin can write", async () => {
  const ref = doc(admin(), "site/content");
  // Lists must stay lists, settings must stay a map of known, typed fields.
  await assertFails(setDoc(ref, {projects: "oops"}, {merge: true}));
  await assertFails(setDoc(ref, {projects: {a: 1}}, {merge: true}));
  await assertFails(setDoc(ref, {settings: "oops"}, {merge: true}));
  await assertFails(setDoc(ref, {settings: {evil: "x"}}, {merge: true}));
  await assertFails(setDoc(ref, {settings: {name: 5}}, {merge: true}));
  await assertFails(setDoc(ref, {settings: {degree: 5}}, {merge: true}));
  await assertSucceeds(setDoc(ref, {settings: {degree: "B.S.", school: "A university"}}, {merge: true}));
  await assertFails(setDoc(ref, {settings: {linkedin: "x".repeat(2001)}}, {merge: true}));
  await assertFails(setDoc(ref, {settings: {aboutLinks: "x"}}, {merge: true}));
  await assertFails(setDoc(ref, {projects: Array.from({length: 501}, (_, i) => ({id: String(i)}))}, {merge: true}));
  // What the admin UI really writes is accepted, including the legacy aboutMe field
  // and an uploaded image as a data: URL.
  await assertSucceeds(setDoc(ref, {settings: {
    name: "Shira", tagline: "t", linkedin: "https://linkedin.com/in/x", github: "https://github.com/x",
    xcom: "https://x.com/x", emails: ["a@b.c"], spotifyLink: "https://open.spotify.com/embed/playlist/1",
    primaryColor: "#ff006e", colorHistory: ["#ff006e"], aboutMe: "old", aboutMarkdown: "hi",
    heroImage: "data:image/jpeg;base64," + "A".repeat(200000), aboutLinks: [{label: "x", url: "https://y.z"}],
  }}, {merge: true}));
  await assertSucceeds(setDoc(ref, {projects: [{id: "a", title: "A"}], courses: []}, {merge: true}));
});

test("site content: unrelated saves still work when stored settings hold odd data", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "site/content"), {settings: {unknownLegacy: 1}, projects: []});
  });
  await assertSucceeds(setDoc(doc(admin(), "site/content"), {projects: [{id: "a"}]}, {merge: true}));
  // ...but a settings save must clean it up first.
  await assertFails(setDoc(doc(admin(), "site/content"), {settings: {name: "x"}}, {merge: true}));
});

test("site: only site/content exists; other docs are closed", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "site/other"), {secret: 1});
  });
  await assertFails(getDoc(doc(anon(), "site/other")));
  await assertFails(getDoc(doc(admin(), "site/other")));
  await assertFails(setDoc(doc(admin(), "site/new"), {projects: []}));
  await assertFails(getDoc(doc(anon(), "random/doc")));
  await assertFails(setDoc(doc(admin(), "random/doc"), {a: 1}));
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

test("storage: admin-only, images/PDFs under 10 MB", async () => {
  const bytes = new Uint8Array([1, 2, 3]);
  const meta = {contentType: "image/png"};
  const adminStorage = () => env.authenticatedContext(ADMIN_UID).storage();
  await assertFails(uploadBytes(ref(env.authenticatedContext("alice").storage(), "offers/alice/a.png"), bytes, meta));
  await assertFails(uploadBytes(ref(env.unauthenticatedContext().storage(), "x/a.png"), bytes, meta));
  await assertSucceeds(uploadBytes(ref(adminStorage(), "offers/alice/a.png"), bytes, meta));
  await assertSucceeds(uploadBytes(ref(adminStorage(), "offers/alice/a.pdf"), bytes, {contentType: "application/pdf"}));
  // No HTML/SVG/script on the storage domain, even from the admin.
  await assertFails(uploadBytes(ref(adminStorage(), "x/a.html"), bytes, {contentType: "text/html"}));
  await assertFails(uploadBytes(ref(adminStorage(), "x/a.svg"), bytes, {contentType: "image/svg+xml"}));
  await assertFails(uploadBytes(ref(adminStorage(), "x/big.png"), new Uint8Array(10 * 1024 * 1024 + 1), meta));
  await assertFails(getBytes(ref(env.authenticatedContext("alice").storage(), "offers/alice/a.png")));
  await assertFails(getBytes(ref(env.unauthenticatedContext().storage(), "offers/alice/a.png")));
  await assertSucceeds(getBytes(ref(adminStorage(), "offers/alice/a.png")));
});

test("storage: site photos are public to view, admin-only to change, images only", async () => {
  const bytes = new Uint8Array([1, 2, 3]);
  const png = {contentType: "image/png"};
  const adminStorage = () => env.authenticatedContext(ADMIN_UID).storage();
  const path = "site-photos/sparrow/1.png";
  await assertFails(uploadBytes(ref(env.unauthenticatedContext().storage(), path), bytes, png));
  await assertFails(uploadBytes(ref(env.authenticatedContext("alice").storage(), path), bytes, png));
  await assertSucceeds(uploadBytes(ref(adminStorage(), path), bytes, png));
  await assertSucceeds(uploadBytes(ref(adminStorage(), "site-photos/sparrow/2.gif"), bytes, {contentType: "image/gif"}));
  await assertFails(uploadBytes(ref(adminStorage(), "site-photos/sparrow/x.pdf"), bytes, {contentType: "application/pdf"}));
  await assertFails(uploadBytes(ref(adminStorage(), "site-photos/sparrow/x.svg"), bytes, {contentType: "image/svg+xml"}));
  await assertFails(uploadBytes(ref(adminStorage(), "site-photos/sparrow/big.png"), new Uint8Array(10 * 1024 * 1024 + 1), png));
  await assertSucceeds(getBytes(ref(env.unauthenticatedContext().storage(), path)));
  await assertSucceeds(getBytes(ref(env.authenticatedContext("alice").storage(), path)));
  await assertFails(deleteObject(ref(env.authenticatedContext("alice").storage(), path)));
  await assertSucceeds(deleteObject(ref(adminStorage(), path)));
});

test("storage: papers are public to read, admin-only to change, PDFs only", async () => {
  const bytes = new Uint8Array([1, 2, 3]);
  const pdf = {contentType: "application/pdf"};
  const adminStorage = () => env.authenticatedContext(ADMIN_UID).storage();
  const path = "site-papers/sparrow/1-paper.pdf";
  await assertFails(uploadBytes(ref(env.unauthenticatedContext().storage(), path), bytes, pdf));
  await assertFails(uploadBytes(ref(env.authenticatedContext("alice").storage(), path), bytes, pdf));
  await assertSucceeds(uploadBytes(ref(adminStorage(), path), bytes, pdf));
  await assertSucceeds(uploadBytes(ref(adminStorage(), "site-papers/sparrow/15mb.pdf"), new Uint8Array(15 * 1024 * 1024), pdf));
  await assertFails(uploadBytes(ref(adminStorage(), "site-papers/sparrow/big.pdf"), new Uint8Array(20 * 1024 * 1024 + 1), pdf));
  await assertFails(uploadBytes(ref(adminStorage(), "site-papers/sparrow/x.png"), bytes, {contentType: "image/png"}));
  await assertFails(uploadBytes(ref(adminStorage(), "site-papers/sparrow/x.html"), bytes, {contentType: "text/html"}));
  await assertSucceeds(getBytes(ref(env.unauthenticatedContext().storage(), path)));
  await assertFails(deleteObject(ref(env.authenticatedContext("alice").storage(), path)));
  await assertSucceeds(deleteObject(ref(adminStorage(), path)));
});
