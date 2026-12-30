import {participationBlocked,unscoredParticipant} from '../src/activity-eligibility.js';
import {randomInt, randomUUID, createHash} from 'node:crypto';
import {assertFolderReadable} from '../server/folder-read-policy.js';
import {assignedInstitutionalGroup, institutionalAssignmentKey} from '../src/institutional-group.js';
import {isSystemOwnerEmail} from '../src/system-account-exclusions.js';
import {buildLibrary, librarySummary, questionKey} from './quiz-documents.js';
import {recordActionCredit} from './action-credit.js';
import {fiError} from './store.js';
import {addExternal, approved, candidates, externalEntries, externalKey, externalQuestion, loadExternal, resolveQuestion} from './quiz-external.js';

export const quizActions = new Set(['quiz.bank', 'quiz.import', 'quiz.toggle', 'quiz.sync', 'quiz.schedule', 'quiz.stop', 'quiz.offer', 'quiz.start', 'quiz.answer', 'quiz.feedback']);
const areaId = 'area-coordenacao-clinica';
const ruleId = 'fi-quiz-bonus';
const durationMs = 30000;
const dayKey = at => new Date(at - 3 * 3600000).toISOString().slice(0, 10);
const bankKey = ['functionalQuiz', 'bank'];
const slotKey = ['functionalQuiz', 'window'];
const bankByteLimit = 950000;
const ownQuestionLimit = 500;
// Windows created before source selection used the combined pool, including manual imports.
function poolFor(bank, source = 'both') {
  if (source === 'documents') return bank.items.filter(q => q.active && q.origin === 'documents');
  if (source === 'external') return candidates(bank);
  if (source === 'both') return [...bank.items.filter(q => q.active), ...candidates(bank)];
  invalid();
}
function schedule(input, now) {
  const explicit = Object.hasOwn(input,'source');
  exact(input, 'revision', 'date', 'start', 'end', ...(explicit ? ['source'] : []));
  const source = explicit ? input.source : 'both';
  if (!['documents','external','both'].includes(source)) invalid();
  if (typeof input.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(input.date) ||
      ![input.start, input.end].every(value => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value))) invalid();
  const stamp = time => Date.parse(input.date + 'T' + time + ':00-03:00');
  const from = stamp(input.start), until = stamp(input.end);
  if (!Number.isSafeInteger(from) || dayKey(from) !== input.date || until - Math.max(now, from) < durationMs ||
      dayKey(until) !== input.date) throw fiError('QUIZ_WINDOW_INVALID', 400);
  return {id: randomUUID(), source, date: input.date, start: input.start, end: input.end, from, until};
}
const isOpen = (slot, now) => slot && !slot.stopped && slot.from <= now && now < slot.until;
const progressKey = uid => ['functionalQuizProgress', uid];
const denied = () => { throw fiError('FI_FORBIDDEN', 403); };
const invalid = () => { throw fiError('QUIZ_INPUT_INVALID', 400); };
const changed = () => { throw fiError('QUIZ_CHANGED', 409); };
const normalized = value => value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('pt-BR');
const hash = values => createHash('sha256').update(JSON.stringify(values)).digest('hex');
function exact(input, ...keys) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length !== keys.length ||
      !keys.every(k => Object.hasOwn(input, k))) invalid();
}
function text(value, max) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max || /[\u0000-\u001f]/u.test(value)) invalid();
  return value.trim();
}

function newQuestion(input) {
  exact(input, ...(Object.hasOwn(input ?? {}, 'comment')
    ? ['revision', 'question', 'options', 'correct', 'comment']
    : ['revision', 'question', 'options', 'correct']));
  const question = text(input.question, 260);
  if (!Array.isArray(input.options) || input.options.length < 2 || input.options.length > 6 ||
      !Number.isInteger(input.correct) || input.correct < 0 || input.correct >= input.options.length) invalid();
  const options = input.options.map(option => text(option, 180));
  if (new Set(options.map(normalized)).size !== options.length) invalid();
  const comment = input.comment === undefined ? undefined : text(input.comment, 1200);
  return {id: questionKey(question), question, options, correct: input.correct, origin:'manual', active: false,
    ...(comment ? {comment} : {})};
}

function rule(runtime, row, now) {
  // New activities can start after the original Central cutover.
  if (!Number.isSafeInteger(runtime?.centralScoringFrom) || runtime.centralScoringFrom <= 0 || runtime.centralScoringFrom > now ||
      row?.module !== 'Quiz de Conhecimentos' || !Number.isSafeInteger(row.points) || row.points < 1 || row.points > 1000 ||
      !Number.isSafeInteger(row.version) || row.version < 1 || !Array.isArray(row.revisions) || row.revisions.length !== row.version - 1 ||
      !Number.isSafeInteger(row.updatedAt) || row.updatedAt <= 0 || row.updatedAt > now) throw fiError('FI_SCORING_UNAVAILABLE', 503);
  return {ruleId, ruleVersion: row.version, creditPoints: row.points};
}

export function createQuiz({fk, fb, people, clock = Date.now, draw = randomInt}) {
  async function manage(actor, action, input) {
    const [area, user, folders] = await fb.getMany([['managementAreas', areaId], ['users', actor.uid], ['runtimePolicy', 'folders']]);
    const admin = p => p?.role === 'administrador_app' || p?.permissions?.admin === true;
    if (area?.active !== true || user?.uid !== actor.uid || user.active !== true || user.access !== true ||
        user.email?.trim().toLowerCase() !== actor.email || !((admin(user) && admin(actor.profile)) ||
        (Array.isArray(area.managerUids) && area.managerUids.includes(actor.uid)))) denied();
    assertFolderReadable(folders, 'gestao/' + areaId);
    const canSchedule = admin(user) && admin(actor.profile);
    const scheduling = ['quiz.schedule', 'quiz.stop'].includes(action);
    if (scheduling && !canSchedule) denied();
    if ((action === 'quiz.sync' || Object.hasOwn(input,'external')) && !canSchedule) denied();
    const beforeSync = action === 'quiz.sync' ? await fk.get(...bankKey) : null;
    const previousSource = beforeSync?.source ? {...beforeSync.source,
      items:beforeSync.items.filter(item => item.origin === 'documents')} : null;
    const snapshot = action === 'quiz.sync' ? await buildLibrary(fb, previousSource) : null;
    return fk.transaction(async tx => {
      const [saved, prior] = await tx.getMany([bankKey, slotKey]);
      const bank = saved ?? {revision: 0, items: []};
      const now = clock();
      let slot = prior;
      if (action === 'quiz.bank') {
        if (Object.hasOwn(input,'external')) {
          exact(input, 'external', 'revision');
          if (input.revision !== bank.revision) changed();
          const batch = bank.external?.find(b=>b.id===input.external);
          if (!batch) invalid();
          const rows = await loadExternal(tx,batch);
          return {revision:bank.revision, questions:rows.map(externalQuestion)};
        }
        if (input?.review === true) exact(input, 'review');
        else exact(input);
      }
      else {
        if (input.revision !== bank.revision) changed();
        const reserved = slot && !slot.stopped && slot.until > now;
        if (action === 'quiz.schedule') {
          if (reserved) throw fiError('QUIZ_WINDOW_EXISTS', 409);
          slot = schedule(input, now);
          if (!poolFor(bank,slot.source).length) throw fiError('QUIZ_EMPTY', 409);
          const [runtime, scoring, folders] = await tx.getMany([['functionalPerformanceRuntime', 'current'],
            ['functionalScoringRules', ruleId], ['runtimePolicy', 'folders']]);
          assertFolderReadable(folders, 'funcional/desempenho');
          rule(runtime, scoring, clock());
        } else if (action === 'quiz.stop') {
          exact(input, 'revision');
          if (!reserved) changed();
          slot = {...slot, stopped: true};
        } else if (action === 'quiz.sync') {
          exact(input, 'revision');
          if (reserved) throw fiError('QUIZ_WINDOW_EXISTS', 409);
          const own = bank.items.filter(item => item.origin !== 'documents');
          const usedIds = new Set([...own,...externalEntries(bank)].map(item => item.id));
          for (const item of snapshot.items) {
            const displayedId = item.quizCorrectionHash ? questionKey(item.question) : item.id;
            if (usedIds.has(item.id) || usedIds.has(displayedId)) throw fiError('QUIZ_DUPLICATE', 409);
            usedIds.add(item.id);
            usedIds.add(displayedId);
          }
          bank.items = [...own, ...snapshot.items];
          bank.source = {schema:snapshot.schema, indexVersion:snapshot.indexVersion, folderVersion:snapshot.folderVersion,
            documents:snapshot.documents, general:librarySummary(snapshot).general, restricted:librarySummary(snapshot).restricted,
            syncedAt:now};
        } else if (action === 'quiz.import' && Object.hasOwn(input,'external')) {
          exact(input,'revision','external');
          if (reserved) throw fiError('QUIZ_WINDOW_EXISTS',409);
          const {raw,batch} = addExternal(bank,input.external);
          tx.create(...externalKey(batch.id),{raw,createdAt:now,createdBy:actor.uid});
        } else if (action === 'quiz.toggle' && Object.hasOwn(input,'external')) {
          exact(input,'revision','external','id','active','release');
          if (reserved) throw fiError('QUIZ_WINDOW_EXISTS',409);
          const batch = bank.external?.find(b=>b.id===input.external);
          const entry = batch?.entries.find(e=>e.id===input.id);
          if (!entry || typeof input.active!=='boolean' || input.release!==input.active) invalid();
          Object.assign(entry,{active:input.active,released:input.release,updatedAt:now,updatedBy:actor.uid});
        } else if (action === 'quiz.import') {
          exact(input, 'revision', 'questions');
          if (reserved) throw fiError('QUIZ_WINDOW_EXISTS', 409);
          if (!Array.isArray(input.questions) || !input.questions.length || input.questions.length > 250) invalid();
          const incoming = input.questions.map(row => ({...newQuestion({...row, revision:0}),origin:'manual',active:true}));
          const seen = new Set([...bank.items,...externalEntries(bank)].map(q=>q.id));
          for (const q of bank.items) if (q.quizCorrectionHash) seen.add(questionKey(q.question));
          for (const item of incoming) {
            if (seen.has(item.id)) throw fiError('QUIZ_DUPLICATE', 409);
            seen.add(item.id);
          }
          bank.items.push(...incoming);
        } else {
          exact(input, 'revision', 'id', 'active');
          if (reserved) throw fiError('QUIZ_WINDOW_EXISTS', 409);
          const item = bank.items.find(q => q.id === input.id);
          if (!item || item.origin === 'documents' || typeof input.active !== 'boolean') invalid();
          item.active = input.active;
        }
        if (bank.items.filter(q => q.origin !== 'documents').length > ownQuestionLimit ||
            new TextEncoder().encode(JSON.stringify(bank)).length > bankByteLimit)
          throw fiError('QUIZ_BANK_LIMIT', 409);
        bank.revision++;
        if (scheduling) tx.set(...slotKey, {...slot, updatedBy: actor.uid, updatedAt: now});
        tx.set(...bankKey, {...bank, updatedBy: actor.uid, updatedAt: now});
      }
      const items = bank.items.filter(q => q.origin !== 'documents');
      const library = librarySummary(bank.source);
      const restrictedCount = bank.items.filter(q => q.restricted).length;
      const external = (bank.external ?? []).map(b=>({id:b.id,title:b.title,count:b.entries.length,
        active:b.entries.filter(approved).length,
        ...(canSchedule ? {entries:b.entries.map(e=>({id:e.id,code:e.code,active:approved(e)}))} : {})}));
      const totalQuestions = bank.items.length + externalEntries(bank).length;
      // Only the verified administrator may review the original answer keys.
      const review = canSchedule && (action !== 'quiz.bank' || input.review === true);
      const documents = review ? bank.items.filter(q => q.origin === 'documents').map(q => ({
        question:q.question, options:q.options, correct:q.correct, restricted:q.restricted,
        comment:q.comment ?? '', sourceTitle:q.sourceTitle ?? '', sourceVersion:q.sourceVersion
      })) : undefined;
      return {revision: bank.revision, items, library, totalQuestions, external,
        ...(review ? {documents} : {}),
        totalGeneral: totalQuestions - restrictedCount, totalRestricted: restrictedCount,
        activeCount: bank.items.filter(q => q.active).length + externalEntries(bank).filter(approved).length, canSchedule, today: dayKey(now),
        slot: slot && !slot.stopped && slot.until > now ?
          {date: slot.date, start: slot.start, end: slot.end, source: slot.source ?? 'both'} : null};
    });
  }

  const run = async (actor, action, input, receivedAt = clock(), checkedWindow) => {
    if (!quizActions.has(action) || !actor?.uid || actor.profile?.active !== true || actor.profile?.access !== true) denied();
    if (['quiz.bank', 'quiz.import', 'quiz.toggle', 'quiz.sync', 'quiz.schedule', 'quiz.stop'].includes(action)) return manage(actor, action, input);
    if (action === 'quiz.feedback') exact(input,'attempt');
    else if (action === 'quiz.answer') exact(input, 'attempt', 'choice');
    else if (action === 'quiz.start') exact(input, 'slot');
    else exact(input);
    if (isSystemOwnerEmail(actor.email)) denied();
    const uid = actor.uid;
    if(participationBlocked(uid,actor.scoredPolicy))return {state:'empty'};
    const progress = progressKey(uid);
    if (action === 'quiz.feedback') {
      // A timeout needs no bank read or write, even if the window has just closed.
      const [record,folders] = await fk.getMany([progress,['runtimePolicy','folders']]);
      assertFolderReadable(folders,'funcional/desempenho');
      const a = record?.attempt;
      if (record?.uid!==uid || !a || a.id!==input.attempt) invalid();
      if (a.result) return a.result;
      if (receivedAt <= a.deadline) return {state:'waiting',remainingMs:a.deadline-receivedAt+1};
      return {state:'expired',points:0,feedback:a.feedback};
    }
    const offer = action === 'quiz.offer';
    // Do not load any roster or individual statement to decide if a bank exists.
    const execute = async tx => {
      const slot = offer && checkedWindow ? checkedWindow : await tx.get(...slotKey);
      const now = clock();
      if (!isOpen(slot, action === 'quiz.answer' ? receivedAt : now)) {
        if (offer && slot && !slot.stopped && slot.from > now) return {state:'empty', checkAfterMs:slot.from-now};
        return {state: 'empty'};
      }
      if (action === 'quiz.start' && input.slot !== slot.id) return {state: 'empty'};
      const previous = await tx.get(...progress);
      if (previous && previous.uid !== uid) denied();
      const attempt = previous?.attempt?.slot === slot.id ? previous.attempt : null;
      const answer = action === 'quiz.answer';
      if (answer && (!attempt || input.attempt !== attempt.id || !Number.isInteger(input.choice) ||
          input.choice < 0 || input.choice >= attempt.order.length)) invalid();
      if (answer && attempt.result) return attempt.result;
      if (!answer && (attempt?.result || attempt?.deadline <= now || !offer && !attempt && slot.until-now < durationMs)) {
        return {state:'done',checkAfterMs:slot.until-now};
      }
      // An invitation needs only the active window and this participant's progress.
      // Defer roster, document permissions, banks and the scoring rule until they tap Respond.
      if (offer) return {...(unscoredParticipant(uid,actor.scoredPolicy)?{unscored:true}:{}),state:'available', durationMs, slot:slot.id,
        availableMs:Math.max(0, (attempt ? attempt.deadline : slot.until)-now)};
      const assignment = answer ? null : await people.get('userCategories', await institutionalAssignmentKey(actor.email));
      const area = answer ? null : await fb.get('managementAreas', areaId);
      const group = answer ? null : assignedInstitutionalGroup(assignment, actor);
      if (!answer && (area?.active !== true || !group)) denied();
      const keys = [['runtimePolicy', 'folders']];
      // The answer is bound to an authenticated user's private attempt; no source-bank reads recur here.
      if (!answer) keys.push(bankKey);
      const [folders, bank] = await tx.getMany(keys);
      assertFolderReadable(folders, 'funcional/desempenho');
      if (answer) {
        const inTime = receivedAt >= attempt.start && receivedAt <= attempt.deadline;
        const correct = inTime && hash([attempt.id, input.choice]) === attempt.commitment;
        const result = {state: !inTime ? 'expired' : correct ? 'correct' : 'incorrect', points: 0,
          ...(attempt.feedback ? {feedback:attempt.feedback} : {})};
        if (correct && !unscoredParticipant(uid,actor.scoredPolicy)) {
          const id = hash(['quiz', uid, attempt.questionId]);
          await recordActionCredit(tx, {id, uid, title: 'Quiz de Conhecimentos · ' + attempt.day,
            actorUid: uid, timestamp: now, policy: attempt.policy, source: 'quiz'});
          result.points = attempt.policy.creditPoints;
        }
        tx.set(...progress, {...previous, attempt: {...attempt, result, answeredAt: receivedAt}});
        return result;
      }
      if (!bank) return {state:'empty'};
      const pool = poolFor(bank,slot.source).filter(q => !q.restricted || group === 'team');
      const used = previous?.used ?? [];
      const item = pool.find(q => q.id === attempt?.questionId);
      const show = (q, a) => ({state: 'question', attempt: a.id, question: q.question, points:unscoredParticipant(uid,actor.scoredPolicy)?0:a.policy.creditPoints,
        options: a.order.map(i => q.options[i]), deadline: a.deadline});
      if (attempt && !attempt.result && attempt.deadline > now && item) return show(await resolveQuestion(tx,bank,item), attempt);
      if (attempt || slot.until - now < durationMs) return {state: 'done'};
      const seen = new Set(used);
      const available = pool.filter(q => !seen.has(q.id) && (!q.stable || !seen.has(q.stable)));
      if (!available.length) return {state: 'empty'};
      const [runtime, scoring] = await tx.getMany([['functionalPerformanceRuntime', 'current'], ['functionalScoringRules', ruleId]]);
      const policy = rule(runtime, scoring, clock());
      // Reserve each question for at most one person during the entire round.
      // Independent reservation documents avoid locking one global counter.
      let selected, reservation;
      for (let pass = 0; available.length; pass++) {
        const samples = [];
        while (available.length && samples.length < ([1, 4, 20, 100][pass] ?? 350)) {
          samples.push(available.splice(draw(available.length), 1)[0]);
        }
        if (!samples.length) break;
        const keys = samples.map(q=>['functionalQuizDraws',hash([slot.id, q.id])]);
        const reserved = await tx.getMany(keys);
        const free = reserved.findIndex(row=>!row);
        if (free >= 0) {
          selected = samples[free]; reservation = keys[free]; break;
        }
      }
      if (!selected) return {state: 'empty'};
      const row = await resolveQuestion(tx,bank,selected);
      const order = row.options.map((_, i) => i);
      for (let i = order.length - 1; i > 0; i--) {
        const j = draw(i + 1);
        [order[i], order[j]] = [order[j], order[i]];
      }
      const start = clock();
      if (!isOpen(slot, start) || start + durationMs > slot.until) return {state: 'done'};
      const attemptId = randomUUID();
      const next = {id: attemptId, slot: slot.id, questionId: selected.id, day: dayKey(start), start,
        commitment: hash([attemptId, order.indexOf(row.correct)]),
        deadline: start + durationMs, order, policy,
        feedback:{answer:row.options[row.correct],choice:order.indexOf(row.correct),
          ...(row.comment ? {comment:row.comment} : {}),
          ...(row.references ? {references:row.references,originalLetter:String.fromCharCode(65+row.correct)} : {}),
          ...(row.sourceTitle ? {sourceTitle:row.sourceTitle} : {}),
          ...(row.sourceSection ? {sourceSection:row.sourceSection} : {}),
          ...(row.sourceVersion ? {sourceVersion:row.sourceVersion} : {})}};
      tx.create(...reservation, {slot: slot.id, question: selected.id});
      tx.set(...progress, {uid, used: [...used, selected.id, ...(selected.stable ? [selected.stable] : [])], attempt: next});
      return show(row, next);
    };
    if (offer) return execute(fk);
    const result = await fk.transaction(execute);
    // Commit and transaction retries consume part of the authoritative clock.
    if (result.state === 'question') {
      const {deadline, ...payload} = result;
      return {...payload, remainingMs: Math.max(0, deadline - clock())};
    }
    return result;
  };
  run.window = () => fk.get(...slotKey);
  return run;
}
