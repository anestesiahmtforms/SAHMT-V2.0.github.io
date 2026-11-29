import {recipientCategory} from './communication-recipient-directory.js';
import {escapeNoticeHtml as esc} from './communication-notice-text.js';
import {activityEdition,activityEditionKey,keepActivityScore,OBLIGATION_LATE_POINTS,obligationScoreStatus} from '../communication/obligations.js';

export const rankingGroups = {EFETIVO:'Efetivos', RESIDENTE:'Residentes', SUBSTITUTO:'Substitutos'};

export function activityRuleId(activity) {
  return activity.kind + '-' + encodeURIComponent(activity.id);
}

export const activityScorePoints=(activity,status,rules)=>
  status==='LATE'||status==='OVERDUE'?OBLIGATION_LATE_POINTS:rules.get(activityRuleId(activity))?.points??rules.get(activity.kind)?.points??1;

export async function loadActivityRanking(send, current, rules = new Map(), registrationSeed = []) {
  async function request(action, input) {
    while (current()) {
      try {
        return await send(action, input);
      } catch (error) {
        const wait = error.resetsAt - Date.now();
        if (error.code !== 'COMM_RATE_LIMIT' || !Number.isFinite(wait) || wait > 60000) throw error;
        await new Promise(resolve => setTimeout(resolve, Math.max(1000, wait + 250)));
      }
    }
    throw Error('COMM_SESSION_INVALID');
  }
  const directory = await request('DIRECTORY');
  const people = new Map();
  for (const person of directory.items) {
    const group = recipientCategory(person);
    if (!group || !Object.hasOwn(rankingGroups, group.id)) continue;
    people.set(person.uid, {name: person.displayName || person.email, group: group.id, total: 0, activities: new Map()});
  }
  function add(uid,activity,status){
    const person=people.get(uid);
    if(!person||!status)return;
    const edition=activityEdition(activity);
    keepActivityScore(person.activities,activityEditionKey(activity),{status,points:activityScorePoints(activity,status,rules),title:activity.title,
      edition:activity.kind==='TRAINING'?'Versão '+edition:edition});
  }
  for(const entry of registrationSeed)add(entry.uid,entry.activity,'COMPLETED');
  const messages = new Set(), cursors = new Set();
  let cursor = '';
  do {
    if (!current()) return [];
    if (cursors.has(cursor)) throw Error('COMM_CURSOR_REPEATED');
    cursors.add(cursor);
    const page = await request('SENT_MESSAGES', {cursor});
    for (const item of page.items) {
      if (!current()) return [];
      if (!item.activity || messages.has(item.id)) continue;
      messages.add(item.id);
      const detail = await request('SENT_DETAIL', {id: item.id, ...(item.historyRow ? {historyRow: item.historyRow} : {})});
      const activity = detail.message.activity;
      if (!activity) continue;
      for (const receipt of detail.recipients) {
        add(receipt.uid,activity,obligationScoreStatus(detail.message,receipt,detail.serverNow));
      }
    }
    cursor = page.cursor;
  } while (cursor);
  for (const person of people.values()) {
    for (const item of person.activities.values()) person.total += item.points;
  }
  return [...people.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'pt-BR'));
}

export function renderActivityRanking(rows, group) {
  const people = rows.filter(person => person.group === group);
  if (!people.length) return '<p>Nenhum integrante cadastrado neste grupo.</p>';
  let previous, rank;
  return '<p>Selecione um nome para ver as atividades e os pontos de cada conclusão.</p>' + people.map((person, index) => {
    const points = person.total;
    if (previous !== points) rank = index + 1;
    previous = points;
    const items = [...person.activities.values()].map(a => '<li>' + esc(a.title) + ' · ' + esc(String(a.edition)) +
      (a.status === 'LATE' ? ' · Entregue após o prazo' : a.status === 'OVERDUE' ? ' · Pendente após o prazo' : '') +
      ' · ' + a.points + (Math.abs(a.points) === 1 ? ' ponto' : ' pontos') + '</li>').join('');
    return '<details><summary><strong>' + rank + 'º · ' + esc(person.name) + '</strong> · ' + points + (points === 1 ? ' ponto' : ' pontos') + '</summary>' + (items ? '<ul>' + items + '</ul>' : '<p>Nenhuma atividade pontuada.</p>') + '</details>';
  }).join('');
}
