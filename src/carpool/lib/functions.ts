import { getFunctions, httpsCallable, Functions } from 'firebase/functions';
import { app } from '../../lib/firebase';

// Must match setGlobalOptions({ region }) in functions/src/index.ts.
export const FUNCTIONS_REGION = 'us-central1';

let instance: Functions | null = null;
const fns = (): Functions => {
  if (!app) throw new Error('Firebase is not configured.');
  if (!instance) instance = getFunctions(app, FUNCTIONS_REGION);
  return instance;
};

/** Admin only (enforced server-side). */
export const sendEmailNotification = async (to: string, subject: string, html: string) => {
  const call = httpsCallable<{ to: string; subject: string; html: string }, { success: boolean; id: string | null }>(
    fns(), 'sendEmailNotification'
  );
  return (await call({ to, subject, html })).data;
};

/** Accept a pending ride request addressed to the current user. */
export const acceptRideRequest = async (requestId: string) => {
  const call = httpsCallable<{ requestId: string }, { carpoolId: string }>(fns(), 'acceptRideRequest');
  return (await call({ requestId })).data;
};
