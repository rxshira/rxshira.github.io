import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { auth } from '../../lib/firebaseAuth';

/**
 * Records an action to the append-only audit log (firestore.rules: system_logs).
 * Never throws: logging must not break the user action it describes.
 * The rules require user_id == the signed-in uid and a server timestamp.
 */
export const logSystemAction = async (
  _userId: string, // kept for call-site compatibility; the signed-in uid is used
  userName: string,
  action: string,
  details: string,
  type: 'info' | 'warning' | 'success' | 'error' = 'info'
) => {
  const uid = auth?.currentUser?.uid;
  if (!uid) return; // Not signed in: the rules would reject it anyway.
  try {
    await addDoc(collection(db, 'system_logs'), {
      user_id: uid,
      user_name: String(userName || '').slice(0, 200),
      action: String(action).slice(0, 64),
      details: String(details || '').slice(0, 1000),
      type,
      created_at: serverTimestamp()
    });
  } catch (e) {
    console.warn('Failed to write audit log entry', e);
  }
};
