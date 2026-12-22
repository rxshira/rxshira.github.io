// Who may edit the public site content (site/content).
//
// This MUST mirror isAdmin() in firestore.rules. The rules are what actually
// protect the data; this copy only decides what the admin UI shows, so that a
// signed-in account the database would refuse isn't shown an editor it can't save.

export const SITE_ADMIN_UIDS = ['GXPa6y5Nt1aQYz4IZhOzRpIalxG2'];
export const SITE_ADMIN_VERIFIED_EMAILS = ['shirar@andrew.cmu.edu'];

interface MinimalUser {
  uid?: string;
  email?: string | null;
  emailVerified?: boolean;
}

export const isSiteAdminUser = (user: MinimalUser | null | undefined): boolean => {
  if (!user?.uid) return false;
  if (SITE_ADMIN_UIDS.includes(user.uid)) return true;
  const email = (user.email || '').toLowerCase();
  return !!user.emailVerified && SITE_ADMIN_VERIFIED_EMAILS.includes(email);
};
