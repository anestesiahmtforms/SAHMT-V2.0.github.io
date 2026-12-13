import {createHash} from 'node:crypto';
import {questionKey} from './quiz-documents.js';
import {fiError} from './store.js';

const digest = raw => createHash('sha256').update(raw).digest('hex');
const invalid = () => { throw fiError('QUIZ_INPUT_INVALID', 400); };
const duplicate = () => { throw fiError('QUIZ_DUPLICATE', 409); };
const text = (s, max) => typeof s === 'string' && s.trim() && s.length <= max && !/[\0-\x08\x0b\x0c\x0e-\x1f]/u.test(s);
export const externalKey = id => ['functionalQuiz','external-'+id];
export const approved = entry => entry.active === true && entry.released === true;
export const externalEntries = bank => (bank.external ?? []).flatMap(b => b.entries);
export const candidates = bank => (bank.external ?? []).flatMap(batch =>
  batch.entries.filter(approved).map(entry => ({id:entry.id, batch:batch.id, active:true})));

export function validateExternal(data) {
  const rows = data?.questoes, meta = data?.metadados;
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 250 || !text(meta?.titulo,180) ||
      meta.total_questoes !== rows.length || meta.tempo_segundos !== 30) invalid();
  const raw = JSON.stringify(data);
  if (new TextEncoder().encode(raw).length > 600000) throw fiError('QUIZ_BANK_LIMIT',409);
  const entries = rows.map(q => {
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(q?.id ?? '') || typeof q.id !== 'string' ||
        !['multipla_escolha','multipla_escolha_combinada'].includes(q.tipo) || q.exige_imagem !== false ||
        q.tempo_segundos !== 30 || !text(q.enunciado,4000) || !text(q.comentario,10000) ||
        !text(q.fonte,2000) || !text(q.referencias_originais,6000) ||
        !Array.isArray(q.opcoes) || q.opcoes.length < 2 || q.opcoes.length > 10 ||
        q.opcoes.some((o,i) => o?.id !== String.fromCharCode(65+i) || !text(o.texto,2000)) ||
        new Set(q.opcoes.map(o=>questionKey(o.texto))).size !== q.opcoes.length ||
        !q.opcoes.some(o=>o.id===q.resposta_correta) ||
        (q.observacoes_extracao !== undefined && (!Array.isArray(q.observacoes_extracao) ||
          !q.observacoes_extracao.every(s=>text(s,2000))))) invalid();
    // Approval is never taken from an uploaded file.
    return {id:questionKey(q.enunciado),code:q.id,active:false,released:false};
  });
  return {raw, batch:{id:digest(raw),title:meta.titulo,entries}};
}

export function addExternal(bank, data) {
  const {raw,batch} = validateExternal(data);
  const existing = externalEntries(bank);
  const seen = new Set([...existing.map(e=>e.id), ...bank.items.flatMap(q=>[q.id,questionKey(q.question)])]);
  const codes = new Set(existing.map(e=>e.code.toUpperCase()));
  for (const e of batch.entries) {
    if (codes.has(e.code.toUpperCase()) || seen.has(e.id)) duplicate();
    seen.add(e.id);
    codes.add(e.code.toUpperCase());
  }
  (bank.external ??= []).push(batch);
  return {raw,batch};
}

export async function loadExternal(tx, batch) {
  const payload = await tx.get(...externalKey(batch.id));
  if (!payload?.raw || digest(payload.raw)!==batch.id) throw fiError('QUIZ_SOURCE_CHANGED',409);
  return JSON.parse(payload.raw).questoes;
}

export function externalQuestion(q) {
  return {question:q.enunciado, options:q.opcoes.map(o=>o.texto),
    correct:q.opcoes.findIndex(o=>o.id===q.resposta_correta), comment:q.comentario,
    sourceTitle:q.fonte, sourceSection:q.id, references:q.referencias_originais,
    notes:q.observacoes_extracao ?? []};
}

export async function resolveQuestion(tx, bank, item) {
  if (!item.batch) return item;
  const batch = bank.external.find(b=>b.id===item.batch);
  const i = batch.entries.findIndex(e=>e.id===item.id && approved(e));
  if (i < 0) invalid();
  const q = (await loadExternal(tx,batch))[i];
  if (questionKey(q.enunciado)!==item.id || batch.entries[i].code!==q.id) invalid();
  return {...item,...externalQuestion(q)};
}
