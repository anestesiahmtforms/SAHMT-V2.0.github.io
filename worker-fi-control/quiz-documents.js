import {createHash} from 'node:crypto';
import {trainingAccessPath, trainingPathAllowed, parseTrainingFolderAccess} from '../src/html-training-folders.js';
import {documentGroupsFromAccess} from '../src/document-access.js';
import {assertFolderReadable} from '../server/folder-read-policy.js';
import {fiError} from './store.js';

export const libraryKey = ['functionalQuiz', 'library'];
const policyKey = ['htmlTrainingSettings', 'folders'];
const indexKey = ['htmlTrainingSettings', 'folderIndex'];
const fields = ['status', 'category', 'subcategory', 'audienceGroup', 'version', 'folderPath'];
const error = () => {throw fiError('QUIZ_SOURCE_CHANGED', 409);};
const stamp = parts => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const normalized = value => value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('pt-BR');
export const questionKey = text => stamp([normalized(text)]);
const adminDoc = (entry, path) => [entry.category, ...path].some(value => /documentos?\s+administrativ/i.test(value ?? ''));
const valid = value => typeof value === 'string' && value.trim();
function parse(q) {
  if (!valid(q?.stem) || !valid(q.id) || !valid(q.correctOptionId) || !Array.isArray(q.options) ||
      q.options.length < 2 || q.options.length > 10 || q.options.some(o => !valid(o.text) || !valid(o.id)) ||
      new Set(q.options.map(o => normalized(o.text))).size !== q.options.length ||
      q.options.filter(o => o.id === q.correctOptionId).length !== 1) error();
  return {id: questionKey(q.stem), question: q.stem, options: q.options.map(o => o.text),
    correct: q.options.findIndex(o => o.id === q.correctOptionId)};
}

export function librarySummary(library) {
  const rows = library?.items ?? [];
  const restricted = rows.filter(item => item.restricted).length;
  return {documents: library?.documents ?? 0, general: rows.length - restricted, restricted};
}

// Keep only references, eligibility and irreversible identifiers in FK.
// A new publication changes folderIndex.version. Reuse the same index across visits.
export async function buildLibrary(fb, previous) {
  const [index, folders, policy] = await fb.getMany([indexKey, policyKey, ['runtimePolicy','folders']]);
  assertFolderReadable(policy, 'gestao/area-gestao-de-documentos');
  const access = parseTrainingFolderAccess(folders);
  if (!access || index?.complete !== true || !index.cards || !index.entries || !Number.isSafeInteger(index.version)) error();
  if (previous?.schema === 1 && index.version === previous.indexVersion && access.version === previous.folderVersion) return previous;
  const ids = Object.keys(index.cards).filter(id => {
    if (index.cards[id]?.status !== 'PUBLISHED') return false;
    if (!index.entries[id]) error();
    return trainingPathAllowed(access, index.entries[id]);
  }).sort();
  if (ids.length > 300) throw fiError('QUIZ_BANK_LIMIT', 409);
  const meta = await fb.getMany(ids.map(id => ['htmlTrainings',id]),fields);
  const rows = new Map();
  let documents = 0;
  for (let i=0; i<ids.length; i+=12) {
    const batch=ids.slice(i,i+12);
    const versions = await fb.getMany(batch.map((id,j)=>['htmlTrainingVersions',id+'_v'+meta[i+j]?.version]),
      ['trainingId','version','bank']);
    versions.forEach((snapshot,j)=>{
      const id=batch[j], training=meta[i+j];
      if (training?.status !== 'PUBLISHED' || !Number.isSafeInteger(training.version) || training.version < 1 ||
          !['GENERAL','RESTRICTED'].includes(training.audienceGroup) || snapshot?.trainingId !== id ||
          snapshot.version !== training.version || !Array.isArray(snapshot.bank) ||
          JSON.stringify(trainingAccessPath(training)) !== JSON.stringify(index.entries[id])) error();
      const restricted=adminDoc(training,index.entries[id]);
      documents++;
      // The training test uses only selectedQuestionIds. The quiz uses the full bank.
      snapshot.bank.forEach((q,position)=>{
        const key=parse(q).id;
        if (rows.has(key) && (!restricted || rows.get(key).restricted)) return;
        rows.set(key,{id:key,stable:stamp([id,q.id]),training:id,version:training.version,position,restricted});
      });
    });
  }
  const result = {schema:1,indexVersion:index.version,folderVersion:access.version,documents,items:[...rows.values()]};
  if (new TextEncoder().encode(JSON.stringify(result)).length > 720000) throw fiError('QUIZ_BANK_LIMIT',409);
  return result;
}

export async function liveQuizAccess(fb, actor, group, library) {
  const [grant, folders, index] = await fb.getMany([['documentAccessEmails',actor.email],policyKey,indexKey]);
  const groups=documentGroupsFromAccess(grant,actor.email);
  const access=parseTrainingFolderAccess(folders);
  if (!access || !index?.complete || !index.cards || !index.entries || index.version!==library.indexVersion ||
      access.version!==library.folderVersion) error();
  const team=group==='team';
  const permits = item => {
    if (item.restricted && !team) return false;
    if (!item.training) return true;
    const card=index.cards[item.training], path=index.entries[item.training];
    return card?.status==='PUBLISHED' && Array.isArray(path) && trainingPathAllowed(access,path)
      && groups.includes(card.audienceGroup) && (!adminDoc(card,path) || team);
  };
  async function load(item) {
    if (!permits(item)) error();
    if (!item.training) return item;
    const id=item.training;
    const [source, snapshot]=await fb.getMany([['htmlTrainings',id],['htmlTrainingVersions',id+'_v'+item.version]],
      [...fields,'trainingId','bank']);
    if (source?.status!=='PUBLISHED' || source.version!==item.version || snapshot?.version!==item.version ||
        snapshot.trainingId!==id || !groups.includes(source.audienceGroup) ||
        !trainingPathAllowed(access,trainingAccessPath(source)) || (adminDoc(source,trainingAccessPath(source)) && !team)) error();
    const q=snapshot.bank?.[item.position];
    const row=parse(q);
    if (item.id!==row.id || item.stable!==stamp([id,q.id])) error();
    return row;
  }
  return {permits,load};
}
