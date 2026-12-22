import {onCall, HttpsError, CallableRequest} from "firebase-functions/v2/https";
import {setGlobalOptions} from "firebase-functions/v2";
import {defineSecret} from "firebase-functions/params";
import * as logger from "firebase-functions/logger";
import {initializeApp} from "firebase-admin/app";
import {getFirestore, FieldValue, Transaction} from "firebase-admin/firestore";
import {Resend} from "resend";

initializeApp();
const db = getFirestore();

// Keep in sync with FUNCTIONS_REGION in src/carpool/lib/functions.ts.
setGlobalOptions({maxInstances: 10, region: "us-central1"});

// Stored in Secret Manager: `firebase functions:secrets:set RESEND_API_KEY`.
const RESEND_API_KEY = defineSecret("RESEND_API_KEY");

// Browsers allowed to call these functions. Auth is still enforced in code.
const CORS_ORIGINS: (string | RegExp)[] = [
  "https://www.shirarubin.com",
  "https://shirarubin.com",
  "https://rxshira.github.io",
  /^http:\/\/localhost:\d+$/,
  /^http:\/\/127\.0\.0\.1:\d+$/,
];

// Must match isAdmin() in firestore.rules / storage.rules.
const ADMIN_UIDS = ["GXPa6y5Nt1aQYz4IZhOzRpIalxG2"];
const ADMIN_EMAIL = "shirar@andrew.cmu.edu";

type Auth = NonNullable<CallableRequest["auth"]>;

/**
 * Throws unless the caller is signed in.
 * @param {CallableRequest} request the callable request
 * @return {Auth} the caller's auth context
 */
function requireAuth(request: CallableRequest): Auth {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Please sign in first.");
  }
  return request.auth;
}

/**
 * Throws unless the caller is the site admin.
 * @param {CallableRequest} request the callable request
 * @return {Auth} the caller's auth context
 */
function requireAdmin(request: CallableRequest): Auth {
  const auth = requireAuth(request);
  const admin = ADMIN_UIDS.includes(auth.uid) ||
    (auth.token.email === ADMIN_EMAIL && auth.token.email_verified === true);
  if (!admin) {
    throw new HttpsError("permission-denied", "Admin access required.");
  }
  return auth;
}

/**
 * Narrows callable input to a plain object.
 * @param {unknown} data raw request.data
 * @return {Record<string, unknown>} the payload
 */
function asObject(data: unknown): Record<string, unknown> {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new HttpsError("invalid-argument", "Expected an object payload.");
  }
  return data as Record<string, unknown>;
}

/**
 * Reads a required, non-empty, length-limited string field.
 * @param {Record<string, unknown>} obj payload
 * @param {string} key field name
 * @param {number} max max length
 * @return {string} trimmed value
 */
function requireString(
  obj: Record<string, unknown>, key: string, max: number,
): string {
  const v = obj[key];
  if (typeof v !== "string" || v.trim().length === 0 || v.length > max) {
    throw new HttpsError("invalid-argument", `Invalid "${key}".`);
  }
  return v.trim();
}

const EMAIL_RE = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;

/**
 * Sends a transactional email through Resend. Admin only: otherwise any
 * signed-in user could use the site as an open mail relay.
 */
export const sendEmailNotification = onCall({
  secrets: [RESEND_API_KEY],
  cors: CORS_ORIGINS,
}, async (request) => {
  const auth = requireAdmin(request);
  const data = asObject(request.data);
  const to = requireString(data, "to", 254);
  const subject = requireString(data, "subject", 200);
  const html = requireString(data, "html", 20000);
  if (!EMAIL_RE.test(to)) {
    throw new HttpsError("invalid-argument", "Invalid recipient address.");
  }

  const apiKey = RESEND_API_KEY.value();
  if (!apiKey) {
    logger.error("RESEND_API_KEY is not set");
    throw new HttpsError("failed-precondition",
      "Email service is not configured.");
  }

  try {
    const {data: sent, error} = await new Resend(apiKey).emails.send({
      from: "IBM Carpool <onboarding@resend.dev>",
      to,
      subject,
      html,
    });
    if (error) {
      logger.error("Resend rejected email", {by: auth.uid, error});
      throw new HttpsError("internal", "Email could not be sent.");
    }
    return {success: true, id: sent?.id ?? null};
  } catch (err) {
    if (err instanceof HttpsError) throw err;
    logger.error("Email send failed", {by: auth.uid, err});
    throw new HttpsError("internal", "Email could not be sent.");
  }
});

/**
 * Accepts a pending ride request addressed to the caller and puts both people
 * in the same carpool. Runs server-side so clients never write `carpools`
 * directly (firestore.rules makes that collection admin-write only).
 */
export const acceptRideRequest = onCall({
  cors: CORS_ORIGINS,
}, async (request) => {
  const auth = requireAuth(request);
  const requestId = requireString(asObject(request.data), "requestId", 200);
  if (requestId.includes("/")) {
    throw new HttpsError("invalid-argument", "Invalid \"requestId\".");
  }
  const uid = auth.uid;

  try {
    return await db.runTransaction(async (tx: Transaction) => {
      const reqRef = db.collection("ride_requests").doc(requestId);
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists) {
        throw new HttpsError("not-found", "That request no longer exists.");
      }
      const req = reqSnap.data() as Record<string, unknown>;
      if (req.receiver_id !== uid) {
        throw new HttpsError("permission-denied",
          "This request was not sent to you.");
      }
      if (req.status !== "pending") {
        throw new HttpsError("failed-precondition",
          "This request was already handled.");
      }
      const senderId = req.sender_id;
      if (typeof senderId !== "string" || !senderId || senderId === uid) {
        throw new HttpsError("failed-precondition",
          "This request is malformed.");
      }

      const usersCol = db.collection("carpool_users");
      const pools = db.collection("carpools");
      // All reads must happen before any write in a transaction.
      const [meSnap, senderSnap, myPools, senderPools] = await Promise.all([
        tx.get(usersCol.doc(uid)),
        tx.get(usersCol.doc(senderId)),
        tx.get(pools.where("member_ids", "array-contains", uid).limit(1)),
        tx.get(pools.where("member_ids", "array-contains", senderId).limit(1)),
      ]);
      const me = meSnap.data();
      const sender = senderSnap.data();
      if (!me || me.access_status !== "approved") {
        throw new HttpsError("permission-denied",
          "Your account is not approved.");
      }
      if (!sender || sender.access_status !== "approved") {
        throw new HttpsError("failed-precondition",
          "The other person is no longer approved.");
      }

      const myPool = myPools.docs[0];
      const senderPool = senderPools.docs[0];
      if (myPool && senderPool && myPool.id !== senderPool.id) {
        throw new HttpsError("failed-precondition",
          "You are already in different carpools. Ask the admin to merge.");
      }

      let carpoolId: string;
      const target = myPool ?? senderPool;
      if (target) {
        const pool = target.data();
        const driver = pool.driver_id === uid ? me :
          pool.driver_id === senderId ? sender : undefined;
        const members = new Set<string>(pool.member_ids ?? []);
        members.add(uid);
        members.add(senderId);
        const seats = driver?.seats_available;
        if (typeof seats === "number" && members.size > seats + 1) {
          throw new HttpsError("failed-precondition", "That carpool is full.");
        }
        const newcomer = myPool ? senderId : uid;
        tx.update(target.ref, {
          member_ids: FieldValue.arrayUnion(uid, senderId),
          accepted_ids: FieldValue.arrayUnion(uid, senderId),
          pickup_order: FieldValue.arrayUnion(newcomer),
          status: "active",
        });
        carpoolId = target.id;
      } else {
        const driverId = me.has_car ? uid : senderId;
        const riderId = driverId === uid ? senderId : uid;
        const ref = pools.doc();
        tx.set(ref, {
          id: ref.id,
          driver_id: driverId,
          member_ids: [driverId, riderId],
          pickup_order: [riderId],
          accepted_ids: [driverId, riderId],
          status: "active",
          created_at: FieldValue.serverTimestamp(),
        });
        carpoolId = ref.id;
      }

      tx.update(reqRef, {
        status: "accepted",
        handled_at: FieldValue.serverTimestamp(),
      });
      tx.create(db.collection("system_logs").doc(), {
        user_id: uid,
        user_name: String(me.full_name || me.email || "User").slice(0, 200),
        action: "ride_accepted",
        details: "Accepted ride request from " +
          `${String(sender.full_name || "intern").slice(0, 200)}.`,
        type: "success",
        created_at: FieldValue.serverTimestamp(),
      });
      return {carpoolId};
    });
  } catch (err) {
    if (err instanceof HttpsError) throw err;
    logger.error("acceptRideRequest failed", {uid, requestId, err});
    throw new HttpsError("internal",
      "Could not accept the request. Please try again.");
  }
});
