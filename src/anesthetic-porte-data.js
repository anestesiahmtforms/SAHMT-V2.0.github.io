import {doc, getDoc} from 'firebase/firestore/lite';
import {db} from './firebase-lite.js';

export async function loadAnestheticPorteCatalog() {
  if (!db) throw Error('ANESTHETIC_PORTE_UNAVAILABLE');
  const snapshot = await getDoc(doc(db, 'anestheticPorteCatalog', 'hm'));
  const catalog = snapshot.data();
  if (catalog?.schemaVersion !== 1 || typeof catalog.catalogJson !== 'string') throw Error('ANESTHETIC_PORTE_UNAVAILABLE');
  const rows = JSON.parse(catalog.catalogJson);
  if (!Array.isArray(rows) || rows.length === 0 || rows.length !== catalog.rowCount || rows.some(row =>
    !/^\d{8}$/.test(row?.code) || typeof row.procedure !== 'string' || !row.procedure.trim() || !/^\d+$/.test(row.porte) ||
    !Number.isSafeInteger(row.paidCents) || row.paidCents < 0 || !Number.isInteger(row.page) || row.page < 1
  )) throw Error('ANESTHETIC_PORTE_INVALID_CATALOG');
  return rows;
}
