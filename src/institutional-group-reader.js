import {doc, getDocFromServer} from 'firebase/firestore';
import {db} from './firebase.js';
import {assignedInstitutionalGroup} from './institutional-group.js';

const normalizeEmail = value => String(value || '').trim().toLowerCase();

export async function ownCategoryAssignment(user) {
  const email = normalizeEmail(user?.email);
  if (!db || !user?.uid || user.emailVerified !== true || !email) return null;
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(email)));
  const id = [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, '0')).join('');
  const snapshot = await getDocFromServer(doc(db, 'userCategories', id));
  if (!snapshot.exists()) return null;
  const row = snapshot.data();
  if (row.schemaVersion !== 1 || row.identityStatus !== 'LINKED' || row.uid !== user.uid
    || normalizeEmail(row.email) !== email || !Array.isArray(row.memberCategories)) return null;
  return row;
}

export async function readOwnInstitutionalGroup(user) {
  const assignment = await ownCategoryAssignment(user);
  return assignedInstitutionalGroup(assignment, user);
}
