import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../../lib/firebase';

/**
 * Records a system-wide action to the audit log.
 */
export const logSystemAction = async (
  userId: string,
  userName: string,
  action: string,
  details: string,
  type: 'info' | 'warning' | 'success' | 'error' = 'info'
) => {
  try {
    await addDoc(collection(db, 'system_logs'), {
      user_id: userId,
      user_name: userName,
      action,
      details,
      type,
      created_at: serverTimestamp()
    });
  } catch (e) {
    console.error("Failed to log system action:", e);
  }
};
