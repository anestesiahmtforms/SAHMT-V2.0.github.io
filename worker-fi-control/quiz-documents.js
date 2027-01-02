import {createHash} from 'node:crypto';
import {trainingAccessPath, trainingDocumentAllowed, parseTrainingFolderAccess} from '../src/html-training-folders.js';
import {assertFolderReadable} from '../server/folder-read-policy.js';
import {fiError} from './store.js';

export const libraryKey = ['functionalQuiz', 'library'];
const policyKey = ['htmlTrainingSettings', 'folders'];
const indexKey = ['htmlTrainingSettings', 'folderIndex'];
const fields = ['status', 'category', 'subcategory', 'audienceGroup', 'version', 'folderPath', 'title'];
const error = () => {throw fiError('QUIZ_SOURCE_CHANGED', 409);};
const stamp = parts => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const normalized = value => value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('pt-BR');
export const questionKey = text => stamp([normalized(text)]);
export const sourceAnswerHash = q => stamp([q.question, q.options, q.correct]);
const adminDoc = (entry, path) => [entry.category, ...path].some(value => /documentos?\s+administrativ/i.test(value ?? ''));
const valid = value => typeof value === 'string' && value.trim();
function parse(q) {
  if (!valid(q?.stem) || !valid(q.id) || !valid(q.correctOptionId) || !Array.isArray(q.options) ||
      q.options.length < 2 || q.options.length > 10 || q.options.some(o => !valid(o.text) || !valid(o.id)) ||
      new Set(q.options.map(o => normalized(o.text))).size !== q.options.length ||
      q.options.filter(o => o.id === q.correctOptionId).length !== 1) error();
  const comment = typeof q.comment === 'string' ? q.comment.trim() : '';
  return {id: questionKey(q.stem), question: q.stem, options: q.options.map(o => o.text),
    correct: q.options.findIndex(o => o.id === q.correctOptionId), ...(comment ? {comment} : {})};
}

export function librarySummary(library) {
  if (library && !Array.isArray(library.items)) return {documents:library.documents ?? 0,
    general:library.general ?? 0, restricted:library.restricted ?? 0};
  const rows = library?.items ?? [];
  const restricted = rows.filter(item => item.restricted).length;
  return {documents: library?.documents ?? 0, general: rows.length - restricted, restricted};
}

// Copy the published question text and answer key into the private Quiz bank.
// A new publication changes folderIndex.version; reuse an unchanged snapshot.
export async function buildLibrary(fb, previous) {
  const [index, folders, policy] = await fb.getMany([indexKey, policyKey, ['runtimePolicy','folders']]);
  assertFolderReadable(policy, 'gestao/area-gestao-de-documentos');
  const access = parseTrainingFolderAccess(folders);
  if (!access || index?.complete !== true || !index.cards || !index.entries || !Number.isSafeInteger(index.version)) error();
  if (previous?.schema === 3 && index.version === previous.indexVersion && access.version === previous.folderVersion) return previous;
  const ids = Object.keys(index.cards).filter(id => {
    if (index.cards[id]?.status !== 'PUBLISHED') return false;
    if (!index.entries[id]) error();
    return trainingDocumentAllowed(access, index.entries[id],id);
  }).sort();
  if (ids.length > 300) throw fiError('QUIZ_BANK_LIMIT', 409);
  const meta = await fb.getMany(ids.map(id => ['htmlTrainings',id]),fields);
  const previousById = new Map((previous?.items ?? []).map(q => [q.id,q]));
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
        const parsed=parse(q), key=parsed.id;
        if (rows.has(key) && (!restricted || rows.get(key).restricted)) return;
        // A change elsewhere in the catalog must not erase Quiz explanations.
        // Never reuse a note across documents, editions or changed answer keys.
        const prior=previousById.get(key);
        const sameSource = !parsed.comment && valid(prior?.comment) && prior.sourceTraining === id &&
            prior.sourceVersion === training.version && prior.sourceQuestionId === q.id &&
            prior.restricted === restricted;
        // Keep the original ID used for attempts and credits even if the Quiz wording differs.
        if (sameSource && prior.quizCorrectionHash === sourceAnswerHash(parsed)) {
          Object.assign(parsed, {question:prior.question, options:prior.options, correct:prior.correct,
            comment:prior.comment, quizCorrectionHash:prior.quizCorrectionHash});
        } else if (sameSource && !prior.quizCorrectionHash && prior.question === parsed.question &&
            prior.correct === parsed.correct && JSON.stringify(prior.options) === JSON.stringify(parsed.options)) {
          parsed.comment=prior.comment;
        }
        rows.set(key,{...parsed,origin:'documents',active:true,stable:stamp([id,q.id]),
          ...(valid(training.title) ? {sourceTitle:training.title.trim()} : {}),
          sourceTraining:id,sourceVersion:training.version,sourceQuestionId:q.id,restricted});
      });
    });
  }
  const result = {schema:3,indexVersion:index.version,folderVersion:access.version,documents,items:[...rows.values()]};
  if (new TextEncoder().encode(JSON.stringify(result)).length > 720000) throw fiError('QUIZ_BANK_LIMIT',409);
  return result;
}
