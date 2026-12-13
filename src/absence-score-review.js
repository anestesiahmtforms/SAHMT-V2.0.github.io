import {collection,doc,documentId,getDocFromServer,getDocsFromServer,limit,orderBy,query,runTransaction,serverTimestamp,startAfter,where} from 'firebase/firestore';
import {getOperationalModuleDatabase} from './operational-module-firebase.js';
import {escapeNoticeHtml as esc} from './communication-notice-text.js';
import {waitForGoogleProjectSession} from './google-project-auth-runtime.js';
import {getFunctionalFirestore} from './functional-firebase.js';
import {fjPublishedRule,fjScoringConfigId} from './fj-scoring-policy.js';

const types=['Ausência','Ausencia','Falta','AUSENCIA','FALTA','AUSÊNCIA'];
const pageSize=12;
export async function openAbsenceReview(host, uid, current) {
  const session=()=>getOperationalModuleDatabase('FJ',uid,{realtime:true});
  let legacySuggestion;
  host.innerHTML = '<h3>Ausências pendentes de pontuação</h3><div data-rows></div><p role="status"></p><button type="button" data-more>Carregar ausências</button>';
  const list = host.querySelector('[data-rows]'), more = host.querySelector('[data-more]'), status = host.querySelector('[role=status]');
  let cursor;
  async function load() {
    if(more.disabled||!current())return;
    more.disabled = true;
    try {
      const db=await session();
      if(!current())return;
      const page = await getDocsFromServer(query(collection(db,'events'),where('active','==',true),where('status','==','OPEN'),
        where('eventType','in',types),orderBy(documentId()),...(cursor?[startAfter(cursor)]:[]),limit(pageSize)));
      if (!current()) return;
      const events = page.docs.filter(row=>{
        const event=row.data();
        return /^(?:[A-Z]{2}|L2)$/.test(event.memberSigla||'')&&Number.isSafeInteger(event.version)&&event.version>0;
      });
      const decisions = events.length ? await getDocsFromServer(query(collection(db,'absenceScoreReviews'),where(documentId(),'in',events.map(row => row.id)))) : null;
      if (!current()) return;
      const versions = new Map(decisions?.docs.map(row => [row.id,row.data().eventVersion]));
      const pending=events.filter(row=>versions.get(row.id)!==row.data().version);
      const config=pending.length?(await getDocFromServer(doc(db,'fjScoringConfig',fjScoringConfigId))).data():null;
      if(!current())return;
      const suggestions=pending.map(row=>fjPublishedRule(config?.versions??[],row.data().date));
      if(suggestions.includes(null)&&legacySuggestion===undefined){
        if(!await waitForGoogleProjectSession('FK',{isCurrent:current}))throw Error('FK_SESSION_REQUIRED');
        if(!current())return;
        const old=await getDocFromServer(doc(getFunctionalFirestore(),'functionalScoringRules','absence-debit'));
        if(!current())return;
        const value=old.data()?.points;
        legacySuggestion=Number.isInteger(value)&&value>=0&&value<=1000?value:12;
      }
      for (const [index,row] of pending.entries()) {
        const event = row.data();
        const form = document.createElement('form');
        form.className = 'functional-scoring-form';
        form.innerHTML = '<h4>'+esc(event.memberSigla)+' · '+esc(event.date)+'</h4><label>Justificativa da decisão<textarea name="reason" required maxlength="1000"></textarea></label><label>Pontos a lançar<input type="number" step="1" max="0" min="-1000" name="points" required></label><button class="secondary-button">Confirmar decisão</button><p role="status"></p>';
        form.elements.points.value = -(suggestions[index]?.absenceDebit??legacySuggestion);
        form.onsubmit = async e => {
          e.preventDefault();
          if (!current() || form.querySelector('button').disabled) return;
          const reason = form.elements.reason.value.trim(), points = form.elements.points.valueAsNumber;
          if (!reason || !Number.isInteger(points) || points > 0 || points < -1000) return;
          form.querySelector('button').disabled = true;
          try {
            const db=await session();
            if(!current())return;
            await runTransaction(db, async tx => {
              const ref = doc(db,'absenceScoreReviews',row.id);
              const [fresh,prior] = await Promise.all([tx.get(row.ref),tx.get(ref)]);
              const live=fresh.data();
              if(!current()||live?.version!==event.version||prior.data()?.eventVersion===event.version||
                live.active!==true||live.status!=='OPEN'||!types.includes(live.eventType))throw Error('CHANGED');
              const time=serverTimestamp();
              tx.set(ref,{eventVersion:event.version,memberSigla:live.memberSigla,date:live.date,reason,points,reviewerUid:uid,reviewedAt:time});
              tx.set(doc(db,'eventProjectionOutbox',row.id+'-'+event.version+'-absence-score'),{
                eventId:row.id,version:event.version,status:'PENDING',kind:'ABSENCE_SCORE_REVIEW',actorUid:uid,updatedAt:time
              });
            });
            if (current()) {form.remove();status.textContent='Decisão registrada. O lançamento será processado pela Escala.';}
            void import('./fj-score-dispatch.js').then(({dispatchFjScore})=>dispatchFjScore(uid,row.id,event.version,true))
              .then(code=>{if(current()&&code==='DOMAIN_FJ_SCORE_CONFIRMED')status.textContent='Decisão e pontuação confirmadas pela Escala.';}).catch(()=>{});
          } catch {if(current()){form.querySelector('p').textContent='Não foi possível confirmar. Reabra as pendências para conferir a versão atual.';form.querySelector('button').disabled=false;}}
        };
        list.append(form);
      }
      cursor = page.docs.at(-1);
      more.hidden = page.size < pageSize;
      more.textContent = 'Carregar mais';
      status.textContent = !list.childElementCount ? (more.hidden?'Nenhuma ausência pendente.':'Nenhuma pendência nesta página.') : '';
    } catch(error) {if(current())status.textContent=/^FJ_RULE_/.test(error.message)?'Regra de pontuação da Escala indisponível. Confira a Central antes de decidir.':'Não foi possível carregar as pendências.';}
    finally {if(current())more.disabled=false;}
  }
  more.onclick = load;
  await load();
}
