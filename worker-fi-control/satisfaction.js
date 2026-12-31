import {participationBlocked,unscoredParticipant,voluntaryParticipant,earnsPrivateCredit} from '../src/activity-eligibility.js';
import {clinicalQuality,completedAccuracy,analyzeClosure,engagementView,gradeGroup,startClosure} from './indicator-engagement.js';
import {criticalReview} from './critical-review.js';
import {quarterFor,quarterEnded,quarterlyIndicators,quarterlyAccessPath,quarterlyDisplayFamily} from '../src/quarterly-catalog.js';
import {quarterlyActions,quarterlyRequest,quarterOpen} from './quarterly-indicators.js';
import {planningActions,planningRequest,plans} from './indicator-planning.js';
import {createHash} from 'node:crypto';
import {publishedReport} from './fd-reports.js';
import {releases} from './fd-manifest.js';
import {assessmentFor,assessmentView,questionFor,questionView,validateQuestion} from './indicator-question.js';
import {fiError} from './store.js';
import {recordActionCredit,fiScoringPolicy} from './action-credit.js';
import {isValidDateKey,localDateKey} from '../src/schedule-date.js';
import {createPhaseChecks,phaseChecks} from './phase-one.js';

const indicatorTitles={epidemiological:'Perfil Epidemiológico',climate:'Pesquisa de Clima Organizacional',stress:'Avaliação de Estresse'};
const periods='functionalSatisfaction', reports='functionalSatisfactionReports', receipts='functionalSatisfactionReceipts';
export const satisfactionCollections=[periods,reports,receipts,plans,'functionalScoringRules','functionalPerformanceRuntime','functionalContributionScores','functionalContributionTotals'];
import {customerData} from './customer-data.js';
const actions={
  collection:['mode','version','published','uid','data'],
  closePhase:['version'],retryAnalysis:['version'],groupGrade:['version','points','ruleVersion'],
  saveImprovements:['version','extra','deadline','outcome'],finalize:['version','extra','deadline','outcome'],
  answer:['questionId','choice'],question:['prompt','options','correct','explanation','version'],
  open:[], people:[], ack:['stage'], comment:['stage','text','key'], manager:['uid','version'],
  add:['uid','text','key'], finish:['id','outcome'], schedule:['version','releaseDate','summary'],
  consolidate:['version','synthesis'], approve:['version','plan'], evaluate:['version','effect'],
  release:['version'], score:['kind','id','points','ruleVersion']
};
export const satisfactionActions=new Set([...Object.keys(actions).map(id=>'satisfaction.'+id),...phaseChecks]);
const fail=(code='FI_INPUT_INVALID',status=400)=>{throw fiError(code,status)};
const denied=()=>fail('FI_FORBIDDEN',403);
const stale=()=>fail('SATISFACTION_CHANGED',409);
const hash=(...parts)=>createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const validUid=uid=>typeof uid==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(uid);
const active=(u,id)=>validUid(id)&&u?.uid===id&&u.active===true&&u.access===true;
const display=u=>String(u.displayName||u.name||'').trim().slice(0,128);
function text(value,limit=1000){
  if(typeof value!=='string'||!value.trim()||value.length>limit||/[\x00-\x08\x0b-\x1f]/.test(value))fail();
  return value.trim();
}
const ruleNames={result:'satisfaction-result-ack',actions:'satisfaction-actions-ack',comment:'satisfaction-interaction-minimum',action:'fi-action-minimum'};
async function policy(store,kind,at){
  const ruleId=ruleNames[kind];
  if(kind==='action')return fiScoringPolicy(store,ruleId,at);
  const [runtime,rule]=await store.getMany([['functionalPerformanceRuntime','current'],['functionalScoringRules',ruleId]]);
  const from=runtime?.centralScoringFrom,manual=kind==='comment';
  if(!Number.isSafeInteger(from)||from<1||from>at||rule?.module!=='Indicadores – SAHMT'||
    !Number.isSafeInteger(rule.version)||rule.version<1||!Array.isArray(rule.revisions)||rule.revisions.length!==rule.version-1||
    !Number.isSafeInteger(rule.updatedAt)||rule.updatedAt<1||rule.updatedAt>at||!Number.isInteger(rule.points)||
    rule.points<(manual?0:1)||rule.points>1000)fail('FI_SCORING_UNAVAILABLE',503);
  if(kind==='result'&&rule.points!==1)fail('FI_SCORING_UNAVAILABLE',503);
  return {ruleId,ruleVersion:rule.version,...(manual?{minimumPoints:rule.points}:{creditPoints:rule.points})};
}
function checkPeriod(row,period){
  if(!row||row.enabled!==true)fail('SATISFACTION_UNPUBLISHED',404);
  if(row.period!==period||!Array.isArray(row.actions)||!Array.isArray(row.comments)||typeof row.revision!=='string')stale();
  applyCycle(row);
}
// Published four-question cycles use the participatory flow. Existing completed plans stay readable.
function applyCycle(row){
  if(!row.masterCycle&&row.phaseQuestion?.items&&Number(row.period.match(/20\d\d/)?.[0])>=2027&&!row.actions.length&&!row.releasedAt){
    row.masterCycle={completed:0,seen:0,suggestions:0};
  }
}
function masterView(row,manage,receipt){
  const m=row.masterCycle;
  if(!m)return {};
  const visible=manage||row.releasedAt;
  return {cycle:{closed:!!m.closedAt,...engagementView(row,manage,receipt),...(manage?{completed:m.completed}:{}),
    ...(visible?{synthesis:m.synthesis||'',plan:m.plan||null,effect:m.effect||null}:{})}};
}
function prepareAction(input,now,limit){
  const plan=input.plan;
  const fields=['what','why','where','how','cost','metric','proof','criterion'];
  if(!plan||Object.keys(plan).length!==fields.length+4||!isValidDateKey(plan.deadline)||
    plan.deadline<localDateKey(new Date(now))||!plan.deadline.startsWith('20')||
    !['up','down'].includes(plan.direction)||![plan.before,plan.goal].every(n=>Number.isFinite(n)&&n>=0&&n<=limit))fail();
  const values=Object.fromEntries(fields.map(k=>[k,text(plan[k],600)]));
  return {...values,direction:plan.direction,deadline:plan.deadline,before:plan.before,goal:plan.goal};
}
// Keep the archived report intact. Draft plans are not decisions made by the team.
function resultsForDiscussion(blocks,period){
  let proposal=false;
  const results=blocks.filter(block=>{
    if(block.type==='h2')proposal=/^Proposta de ação$/i.test(block.text)||
      (period==='2026-1'&&/^(5\. Plano de ação prioritário|6\. Metas de acompanhamento)$/i.test(block.text));
    if(proposal)return false;
    return block.type!=='p'||!block.text?.startsWith('Registre sua ciência na Fase I.');
  });
  if(period==='2026-1'){
    const conclusion=results.find(block=>block.type==='h2'&&block.text==='7. Conclusão executiva');
    if(conclusion)conclusion.text='5. O que os resultados mostram';
  }
  return results;
}
const mayManage=(row,actor,admin)=>!actor.participantOnly&&(admin||row.manager?.uid===actor.uid);
function view(row,actor,admin,receipt,now){
  const manage=mayManage(row,actor,admin);
  const item=({id,uid,name,text,stage,finishedAt,outcome,points,at})=>({
    id,name,text,stage,at,finishedAt,outcome,mine:uid===actor.uid,
    ...(uid===actor.uid||manage&&!voluntaryParticipant(uid)?{points}:{}),
    canScore:manage&&(!voluntaryParticipant(uid)||earnsPrivateCredit(uid,finishedAt||at,actor.scoredPolicy))&&uid!==actor.uid&&points==null
  });
  return {...(participationBlocked(actor.uid,actor.scoredPolicy)?{functionalOnly:true}:{}),...(unscoredParticipant(actor.uid,actor.scoredPolicy)?{unscored:true}:{}),...masterView(row,manage,receipt),period:row.period,version:row.version,admin,manage,released:!!row.releasedAt,
    releaseDate:row.releaseDate||null,releasedDate:row.releasedAt?localDateKey(new Date(row.releasedAt)):null,
    ...(manage?{today:localDateKey(new Date(now))}:{}),
    summary:manage||row.releasedAt?row.summary||'':'',
    manager:admin?row.manager:undefined,
    actions:manage||row.releasedAt?row.actions.map(item):[],
    comments:row.comments.filter(c=>c.stage==='result'||manage||row.releasedAt).map(item),
    pointsPerCorrect:1,phaseI:assessmentView(row,actor.uid,receipt),question:questionView(row,receipt),resultPoints:receipt?.result?.points,actionsPoints:receipt?.actions?.points};
}
export function createSatisfaction({fd,safetyFc,safetyReads,fk,people,assignments,guard,clock=Date.now}){
  const phaseCheck=createPhaseChecks({fk,people,assignments,guard,hash,clock});
  async function member(uid){
    if(!validUid(uid))fail();
    const profile=await people.get('users',uid);
    if(!active(profile,uid)||!display(profile))fail('FI_ACTION_MEMBER_NOT_ELIGIBLE');
    return {uid,name:display(profile)};
  }
  return async function run(actor,action,input,ai){
    if(!active(actor?.profile,actor?.uid)||!display(actor.profile))denied();
    if(action==='satisfaction.quarter.list'&&input?.progress===true){
      const invitations=input.invitations===true;
      if(Object.keys(input).length!==(invitations?3:2)||!Number.isInteger(input.year)||input.year<2026||input.year>2099)fail();
      const {year}=input;
      const {available}=await quarterlyRequest({plans,actor,admin:false,action,input:{year},fk,guard,clock});
      // One catalog entry per enabled indicator. Unpublished future periods are not tasks.
      const expected=[],paths=new Map();
      for(const item of quarterlyIndicators){
        const path=quarterlyAccessPath(item);
        if(!paths.has(path)){
          try{await quarterOpen(guard,item);paths.set(path,true);}
          catch(error){if(error.code!=='FOLDER_DISABLED')throw error;paths.set(path,false);}
        }
        if(paths.get(path))expected.push({id:item.id,family:quarterlyDisplayFamily(item),area:item.areaId||''});
      }
      const keys=new Set(available.filter(period=>!quarterFor(period)?.legacyPeriod));
      for(const id of ['1','2',...Object.keys(indicatorTitles)]){
        const people=id.length>1;
        try{
          await guard.assertOpen(people?'indicadores/gestao-pessoas/'+id:'indicadores/satisfacao-cliente');
          if(people||id==='1')expected.push({id:people?id:'satisfaction',family:people?'people':'quality'});
          keys.add((people?'pessoas-':'')+year+'-'+id);
        }catch(error){if(error.code!=='FOLDER_DISABLED')throw error;}
      }
      // Only the signed-in person's receipts. Never send answers or manager identities.
      const progress=[],candidates=[];
      let partial=false;
      const today=localDateKey(new Date(clock()));
      for(let offset=0;offset<keys.size;offset+=180){
        const page=[...keys].slice(offset,offset+180);
        const rows=await fk.getMany(page.flatMap(p=>[[periods,p],[receipts,hash(p,actor.uid)]]),
          [...(invitations?['revision','phaseQuestion']:[]),'uid','period','enabled','manager.uid','masterCycle.started','masterCycle.completed','masterCycle.closedAt','masterCycle.personalPrompt','releasedAt','answers','answer','result.at','actions.at']);
        page.forEach((period,i)=>{
          const row=rows[2*i],receipt=rows[2*i+1];
          if(row?.period!==period||row.enabled!==true)return;
          if(receipt&&(receipt.uid!==actor.uid||receipt.period!==period))throw fiError('FI_STORE_RESPONSE_INVALID',503);
          const q=quarterFor(period);
          const manage=mayManage(row,actor,actor.profile.role==='administrador_app'||actor.profile.permissions?.admin===true);
          const closed=!!row.masterCycle?.closedAt||!!row.releasedAt;
          const done=receipt?.result?.at||(!row.masterCycle?.personalPrompt&&receipt?.answer);
          const started=row.masterCycle?.started>0||row.masterCycle?.completed>0||!!receipt?.answers?.length||!!done;
          const first=manage?(closed?'green':started?'yellow':'red'):done?'green':receipt?.answers?.length?'yellow':'red';
          const second=manage?(row.releasedAt?'green':closed?'yellow':'red'):receipt?.actions?.at?'green':'red';
          progress.push({period,id:q?.id||(/pessoas-/.test(period)?period.slice(13):'satisfaction'),
            family:q?(q.family==='others'?'quality':q.family):period.startsWith('pessoas-')?'people':'quality',
            area:q?.areaId||'',first,second,...(invitations?{invited:false}:{})});
          if(invitations&&!closed&&!done&&first!=='green'&&(!q||quarterEnded(q,today)&&row.phaseQuestion?.items?.length===4)&&row.revision){
            try{
              if(questionFor(row))candidates.push({entry:progress.at(-1),revision:row.revision});
            }catch(error){
              if(error.code!=='FI_INPUT_INVALID')throw error;
              partial=true;
            }
          }
        });
      }
      // Same publication and receipt as phaseStatus, without transmitting questions or answers.
      if(candidates.length){
        const editions=await fk.getMany(candidates.map(({entry})=>[reports,entry.period]),['period','revision']);
        candidates.forEach(({entry,revision},i)=>{
          entry.invited=editions[i]?.period===entry.period&&editions[i]?.revision===revision;
        });
      }
      return {progress,expected,...(partial?{partial:true}:{})};
    }
    if(quarterlyActions.includes(action))return quarterlyRequest({safetyFc,safetyReads,plans,actor,action,input,ai,fk,guard,clock,people,member,
      admin:!actor.participantOnly&&(actor.profile.role==='administrador_app'||actor.profile.permissions?.admin===true)});
    if(planningActions.includes(action)){
      if(actor.profile.role!=='administrador_app'&&actor.profile.permissions?.admin!==true)denied();
      return planningRequest({actor,action,input,ai,fk,guard,clock});
    }
    if(!satisfactionActions.has(action))fail();
    if(phaseChecks.includes(action))return phaseCheck(actor,action,input);
    const op=action.slice('satisfaction.'.length),{period}=input;
    const fields=['saveImprovements','finalize'].includes(op)&&Object.hasOwn(input,'expected')?[...actions[op],'expected']:op==='question'&&Object.hasOwn(input,'items')?(Object.hasOwn(input,'personalPrompt')?['items','version','personalPrompt']:['items','version']):actions[op];
    const quarter=quarterFor(period);
    const annual=typeof period==='string'&&/^pessoas-(20\d{2})-(epidemiological|climate|stress)$/.exec(period);
    if(typeof period!=='string'||(!quarter&&!annual&&!/^20\d{2}-[12]$/.test(period))||!fields.every(k=>Object.hasOwn(input,k))||
      Object.keys(input).length!==fields.length+1)fail();
    const {uid}=actor,admin=!actor.participantOnly&&(actor.profile.role==='administrador_app'||actor.profile.permissions?.admin===true);
    if(participationBlocked(uid,actor.scoredPolicy)&&['answer','ack','comment'].includes(op))denied();
    if(quarter&&!quarterEnded(quarter,localDateKey(new Date(clock()))))fail('SATISFACTION_UNPUBLISHED',404);
    let reviewOnly=false;
    try{
      if(quarter)await quarterOpen(guard,quarter);
      else await guard.assertOpen(annual?'indicadores/gestao-pessoas/'+annual[2]:'indicadores/satisfacao-cliente');
    }catch(error){
      if((!annual&&!quarter)||!admin||op!=='open'||error.code!=='FOLDER_DISABLED')throw error;
      reviewOnly=true;
    }
    const stateKey=[periods,period],receiptKey=[receipts,hash(period,uid)];
    const canManage=row=>mayManage(row,actor,admin);
    if(op==='collection')return customerData({actor,admin,input,fk,plans,people,member,guard,ai,clock});
    if(op==='open'){
      const mirrored=fd&&Object.hasOwn(releases,period)&&!(annual&&admin);
      const [row,...parts]=await fk.getMany([stateKey,...mirrored?[]:[[reports,period]],...reviewOnly?[]:[receiptKey]]);
      checkPeriod(row,period);
      const report=mirrored?await publishedReport(fd,fk,period,row.revision):parts.shift();
      const receipt=parts[0];
      if(report?.period!==period||row.revision!==report.revision||!report.body)stale();
      // The detailed distributions are never supplied to members or designated managers.
      const body=annual&&admin&&typeof report.adminBody==='string'&&report.adminBody?report.adminBody:report.body;
      const original=JSON.parse(body);
      let blocks=row.phaseQuestion?.items?resultsForDiscussion(original,period):original;
      if(annual&&blocks.at(-1)?.text?.startsWith('Registre sua ciência na Fase I.')){
        blocks.at(-1).text='Na Fase I, analise os resultados e as ações propostas antes de responder. Você também pode enviar sugestões. A Fase II apresentará o resultado das melhorias realizadas.';
      }
      if(quarter?.family==='qmentum')blocks=blocks.map(b=>b.type==='p'&&/^Qmentum · /i.test(b.text)?
        {...b,text:b.text.replace(/^Qmentum/i,'Indicadores Obrigatórios')}:b);
      if(reviewOnly&&!quarter)return {period,reviewOnly:true,blocks};
      if(row.phaseQuestion?.items&&blocks.some(b=>b.type==='bars'||b.type==='chart'||b.type==='table')){
        blocks=await criticalReview({fk,plans,row,blocks});
      }else if(row.masterCycle?.diagnosis)blocks.push({type:'h2',text:'O que merece atenção da equipe'},{type:'p',text:row.masterCycle.diagnosis});
      if(reviewOnly)return {period,reviewOnly:true,blocks};
      const kinds=['result',...(row.releasedAt||canManage(row)?['actions']:[]),...(canManage(row)?['action','comment']:[])];
      const at=clock(),policies={};
      const keys=[['functionalPerformanceRuntime','current'],...kinds.map(k=>['functionalScoringRules',ruleNames[k]])];
      const rows=await fk.getMany(keys);
      const cached={getMany:async docs=>docs.map(key=>rows[keys.findIndex(a=>a[0]===key[0]&&a[1]===key[1])])};
      for(const kind of kinds)policies[kind]=await policy(cached,kind,at);
      return {...view(row,actor,admin,receipt,at),blocks,policies};
    }
    if(op==='people'){
      const row=await fk.get(...stateKey);
      checkPeriod(row,period);
      if(!canManage(row))denied();
      const list=await people.list('users',[{field:'active',op:'EQUAL',value:true}],501);
      return {people:list.filter(u=>active(u,u.id)&&display(u)).map(u=>({uid:u.id,name:display(u)}))
        .sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'))};
    }
    if(op==='closePhase'||op==='retryAnalysis'){
      // Freeze participation before contacting the model. A provider failure leaves a
      // complete local summary and the manager can request another review.
      const snapshot=await fk.transaction(async tx=>{
        const [row,report]=await tx.getMany([stateKey,[reports,period]]);
        checkPeriod(row,period);
        if(!canManage(row))denied();
        const m=row.masterCycle;
        if(!m?.personalPrompt||row.version!==input.version||row.releasedAt||report?.revision!==row.revision)stale();
        if(op==='closePhase'){
          if(clinicalQuality(row))await completedAccuracy(tx,row,receipts,hash);
          startClosure(row,clock(),uid);
        }
        else if(!m.closedAt||m.analysisSource!=='local')stale();
        row.version++;
        row.updatedBy=uid;row.updatedAt=clock();
        tx.set(...stateKey,row);
        return {row,report};
      });
      const evidence=resultsForDiscussion(JSON.parse(snapshot.report.body),period);
      const blocks=await criticalReview({fk,plans,row:snapshot.row,blocks:evidence});
      const analysis=await analyzeClosure(ai,uid,snapshot.row,blocks,evidence);
      await guard.recheck?.();
      return fk.transaction(async tx=>{
        const [row,receipt]=await tx.getMany([stateKey,receiptKey]);
        checkPeriod(row,period);
        if(!canManage(row))denied();
        if(analysis&&row.version===snapshot.row.version&&!row.releasedAt){
          Object.assign(row.masterCycle,{...analysis,analysisSource:'central'});
          row.version++;row.updatedAt=clock();
          tx.set(...stateKey,row);
        }
        return {...view(row,actor,admin,receipt,clock()),blocks};
      });
    }
    return fk.transaction(async tx=>{
      const [row,receipt]=await tx.getMany([stateKey,receiptKey]);
      checkPeriod(row,period);
      const now=clock(),stage=input.stage,manager=canManage(row);
      const respond=()=>view(row,actor,admin,receipt,now);
      const m=row.masterCycle,engaged=!!m?.personalPrompt;
      const titleFor=label=>quarter?quarter.title+' · '+quarter.label+' · '+label:annual?'Gestão de Pessoas · '+indicatorTitles[annual[2]]+' · '+annual[1]+' · '+label:
        'Satisfação do cliente · '+period.slice(-1)+'º semestre de '+period.slice(0,4)+' · '+label;
      const credit=async(kind,subject,id,label,cents,ruleVersion)=>{
        if(unscoredParticipant(subject,actor.scoredPolicy))return {at:now,points:0,ruleVersion:0};
        await guard.assertOpen('funcional/desempenho');
        const p=await policy(tx,kind,now);
        if(ruleVersion!==undefined&&p.ruleVersion!==ruleVersion)stale();
        if(cents!=null&&cents<p.minimumPoints*100)fail('SATISFACTION_MINIMUM');
        // A zero is a completed assessment, with no credit to post to FK.
        if(kind==='comment'&&cents===0)return {points:0,ruleVersion:p.ruleVersion};
        const title=titleFor(label);
        await recordActionCredit(tx,{id:hash('satisfaction',period,kind,id),uid:subject,cents,
          title,actorUid:uid,timestamp:now,policy:p,source:'satisfaction'});
        return {at:now,points:p.creditPoints??cents/100,ruleVersion:p.ruleVersion,ruleId:p.ruleId};
      };
      const saveState=()=>{
        row.version++;
        row.updatedBy=uid;
        row.updatedAt=now;
        if(new TextEncoder().encode(JSON.stringify(row)).length>840000)fail('SATISFACTION_LIMIT');
        tx.set(...stateKey,row);
      };
      if(engaged&&['answer','comment'].includes(op)&&m.closedAt)stale();
      if(engaged&&['consolidate','approve','evaluate','release','question'].includes(op))stale();
      if(op==='answer'&&row.phaseQuestion?.items){
        const questions=assessmentFor(row,uid);
        const {choice,questionId}=input;
        if(!questions)stale();
        const index=questions.findIndex(q=>q.id===questionId);
        const answers=receipt?.answers||[];
        if(index<0||index>answers.length||answers.some((a,i)=>a.questionId!==questions[i]?.id))stale();
        if(!Number.isInteger(choice)||choice<0||choice>=4)fail();
        if(index<answers.length){
          if(answers[index].choice!==choice)fail('SATISFACTION_ALREADY_ANSWERED',409);
          return respond();
        }
        if(receipt?.result||receipt?.answer)stale();
        const correct=choice===questions[index].correct;
        const award=correct?await credit('result',uid,questionId,'Fase I · Questão '+(index+1)+' de 4') : null;
        const answer={questionId,choice,at:now,earned:award?.points??0};
        if(award)answer.ruleVersion=award.ruleVersion;
        const saved={...receipt,period,uid,answers:[...answers,answer]};
        // Obligations read result.at. Partial attempts must never dismiss the banner.
        if(engaged){
          if(!voluntaryParticipant(uid)){
          if(!answers.length)m.started=(m.started||0)+1;
          m.stats??=questions.map(()=>({hits:0,total:0}));
          const position=row.phaseQuestion.items.findIndex(q=>q.prompt.trim()===questions[index].prompt);
          m.stats[position].total++;
          if(correct)m.stats[position].hits++;
          saveState();
          }
        }else if(saved.answers.length===questions.length){
          if(row.masterCycle&&!voluntaryParticipant(uid)){row.masterCycle.completed++;saveState();}
          saved.result={at:now,points:saved.answers.reduce((sum,a)=>sum+a.earned,0)};
        }else if(row.masterCycle&&!answers.length&&!voluntaryParticipant(uid)){
          // Mark the first legacy answer so a concurrent bank revision cannot replace it.
          row.masterCycle.started=(row.masterCycle.started||0)+1;
          saveState();
        }
        tx.set(...receiptKey,saved);
        return view(row,actor,admin,saved,now);
      }
      if(op==='answer'){
        const q=questionFor(row),{choice,questionId}=input;
        if(!q||questionId!==q.id)stale();
        if(!Number.isInteger(choice)||choice<0||choice>=5)fail();
        if(receipt?.answer){
          if(receipt.answer.questionId!==questionId||receipt.answer.choice!==choice)fail('SATISFACTION_ALREADY_ANSWERED',409);
          return respond();
        }
        const correct=choice===q.correct,priorCredit=!!receipt?.result;
        const earned=Number(correct&&!priorCredit);
        const saved={...receipt,period,uid,answer:{questionId,choice,correct,priorCredit,earned,at:now}};
        if(!priorCredit)saved.result=correct
          ?await credit('result',uid,uid,'Fase I · Resposta correta')
          :{at:now,points:0};
        tx.set(...receiptKey,saved);
        return view(row,actor,admin,saved,now);
      }
      if(op==='ack'||op==='comment'){
        if(!['result','actions'].includes(stage))fail();
        if(stage==='actions'&&(!row.releasedAt||op==='comment'))denied();
        if(op==='ack'&&stage==='result')fail('SATISFACTION_ANSWER_REQUIRED',409);
        if(op==='comment'&&(engaged?receipt?.answers?.length!==4:row.phaseQuestion?.items?!receipt?.result:!receipt?.answer))fail('SATISFACTION_ANSWER_REQUIRED',409);
        if(op==='ack'){
          if(receipt?.[stage])return respond();
          const ack=await credit(stage,uid,uid,'Ciência das ações de melhoria');
          if(row.masterCycle&&!voluntaryParticipant(uid)){row.masterCycle.seen++;saveState();}
          const saved={...receipt,period,uid,[stage]:ack};
          tx.set(...receiptKey,saved);
          return view(row,actor,admin,saved,now);
        }
      }else if(!manager)denied();
      const cycle=row.masterCycle;
      if(['groupGrade','saveImprovements','finalize'].includes(op)){
        if(!engaged||!cycle.closedAt||row.version!==input.version)stale();
        if(op==='groupGrade'){
          await guard.assertOpen('funcional/desempenho');
          await gradeGroup({tx,row,points:input.points,ruleVersion:input.ruleVersion,uid,now,scoredPolicy:actor.scoredPolicy,
            policy:await policy(tx,'comment',now),hash,title:titleFor('Fase I · Nota geral de participação')});
        }else{
          if(row.releasedAt)stale();
          const {deadline}=input;
          const extra=input.extra===''?'':text(input.extra,3000);
          const outcome=input.outcome===''?'':text(input.outcome,3000);
          const today=localDateKey(new Date(now));
          if(!isValidDateKey(deadline)||!deadline.startsWith('20')||
            deadline<today&&deadline!==cycle.deadline)fail('SATISFACTION_DATE');
          if(clinicalQuality(row)&&Object.hasOwn(input,'expected')){
            cycle.expected=input.expected===''?'':text(input.expected,3000);
            if(op==='finalize'&&(!extra||!cycle.expected))fail('QUALITY_ACTION_REQUIRED',409);
          }
          Object.assign(cycle,{extra,outcome,deadline,suggestedPlan:false,editedBy:uid,editedAt:now});
          if(op==='finalize'){
            if(!cycle.actionOne||!cycle.synthesis||extra&&!outcome&&!cycle.expected)fail('SATISFACTION_OUTCOME_REQUIRED',409);
            Object.assign(row,{releasedAt:now,releasedBy:uid,releaseDate:today,summary:outcome||cycle.actionOne});
          }
        }
      }else if(['consolidate','approve','evaluate'].includes(op)){
        if(!cycle||row.version!==input.version||row.releasedAt||!cycle.completed)stale();
        if(op==='consolidate'){
          if(cycle.closedAt)stale();
          Object.assign(cycle,{closedAt:now,closedBy:uid,synthesis:text(input.synthesis,2000)});
        }else if(op==='approve'){
          if(!cycle.closedAt||cycle.plan||row.actions.length)stale();
          const plan=prepareAction(input,now,quarter?1e8:100);
          const owner=await member(row.manager?.uid||uid);
          row.actions.push({id:hash(period,uid,'master',row.version),...owner,text:plan.what,at:now,createdBy:uid});
          Object.assign(cycle,{plan,approvedAt:now,approvedBy:uid});
        }else{
          const item=row.actions[0],e=input.effect;
          if(!item||!cycle.plan||cycle.effect||!e||Object.keys(e).length!==5||!Number.isFinite(e.after)||e.after<0||e.after>(quarter?1e8:100)||
            !isValidDateKey(e.releaseDate)||e.releaseDate<localDateKey(new Date(now))||!e.releaseDate.startsWith('20'))fail();
          const effect={after:e.after,done:text(e.done,600),evidence:text(e.evidence,600),assessment:text(e.assessment,600)};
          Object.assign(cycle,{effect,evaluatedAt:now,evaluatedBy:uid});
          Object.assign(item,{finishedAt:now,finishedBy:uid,outcome:effect.done});
          Object.assign(row,{summary:effect.assessment,releaseDate:e.releaseDate});
        }
      }else if(cycle&&['add','finish','schedule'].includes(op))stale();
      else if(op==='question'){
        if(input.version!==row.version||questionFor(row))stale();
        row.phaseQuestion=validateQuestion(input,row.revision);
        if(row.phaseQuestion.items&&!row.actions.length&&!row.releasedAt&&Object.hasOwn(input,'personalPrompt')){
          row.masterCycle??={completed:0,seen:0,suggestions:0};
          row.masterCycle.personalPrompt=text(input.personalPrompt,500);
        }
      }else if(op==='manager'){
        if(!admin)denied();
        if(input.version!==row.version||cycle?.plan)stale();
        row.manager=input.uid===null?null:await member(input.uid);
      }else if(op==='add'||op==='comment'){
        const add=op==='add',items=add?row.actions:row.comments,content=text(input.text);
        if(typeof input.key!=='string'||!/^[0-9a-f-]{36}$/.test(input.key))fail();
        const id=hash(period,uid,op,input.key);
        const prior=items.find(x=>x.id===id);
        if(prior){
          if(prior.text!==content||(add?prior.uid!==input.uid:prior.stage!==stage))stale();
          return respond();
        }
        if(add&&row.releasedAt||!add&&cycle?.closedAt)stale();
        if(!add&&engaged){
          if(receipt.result||items.some(x=>x.uid===uid&&x.stage==='result'))stale();
          if((content.match(/\p{L}+/gu)||[]).length<4)fail('SATISFACTION_COMMITMENT');
          receipt.result={at:now,points:receipt.answers.reduce((n,a)=>n+a.earned,0)};
          if(!voluntaryParticipant(uid))cycle.completed++;
          tx.set(...receiptKey,receipt);
        }
        if(!add&&cycle&&!voluntaryParticipant(uid))cycle.suggestions++;
        if(items.length>=(add?30:300))fail('SATISFACTION_LIMIT');
        if(items.some(x=>x.text===content&&(add||x.uid===uid&&x.stage===stage)))fail('SATISFACTION_DUPLICATE',409);
        const person=add?await member(input.uid):{uid,name:display(actor.profile),stage};
        if(!add&&!row.phaseQuestion?.items&&receipt.answer.questionId!==questionFor(row)?.id)stale();
        items.push({id,...person,text:content,at:now,createdBy:uid});
      }else if(op==='finish'){
        const item=row.actions.find(x=>x.id===input.id);
        if(!item||item.finishedAt||row.releasedAt)stale();
        Object.assign(item,{finishedAt:now,finishedBy:uid,outcome:text(input.outcome,600)});
      }else if(op==='schedule'){
        if(row.version!==input.version||row.releasedAt)stale();
        const date=input.releaseDate,today=localDateKey(new Date(now));
        if(typeof date!=='string'||!isValidDateKey(date)||!date.startsWith('20')||
          (date<today&&date!==row.releaseDate))fail('SATISFACTION_DATE');
        Object.assign(row,{releaseDate:date,summary:input.summary===''?'':text(input.summary,2000)});
      }else if(op==='release'){
        if(row.releasedAt)return respond();
        if(cycle&&(!cycle.effect?.evidence||!cycle.effect.assessment))stale();
        if(row.version!==input.version||!row.actions.length||row.actions.some(x=>!x.finishedAt))stale();
        if((annual||quarter)&&!row.summary?.trim())fail('SATISFACTION_OUTCOME_REQUIRED',409);
        if(!isValidDateKey(row.releaseDate)||row.releaseDate>localDateKey(new Date(now)))fail('SATISFACTION_DATE',409);
        Object.assign(row,{releasedAt:now,releasedBy:uid});
      }else if(op==='score'){
        const {kind,points}=input,cents=Math.round(points*100);
        if(!['comment','action'].includes(kind)||!Number.isFinite(points)||points<0||cents<(kind==='comment'?0:1)||cents>100000||Math.abs(cents-points*100)>1e-6)fail();
        const items=kind==='comment'?row.comments:row.actions;
        const item=items.find(x=>x.id===input.id);
        if(!item||kind==='action'&&!item.finishedAt)stale();
        if(item.uid===uid)fail('FI_ACTION_SELF_REVIEW');
        if(voluntaryParticipant(item.uid)&&!earnsPrivateCredit(item.uid,item.finishedAt||item.at,actor.scoredPolicy))denied();
        if(item.points!=null){
          if(item.points===points&&item.scoredBy===uid)return respond();
          stale();
        }
        await member(item.uid);
        const label=(kind==='action'?'Execução da ação ':engaged?'Fase I · Nota extra individual ':'Interação ')+(items.indexOf(item)+1);
        const record=await credit(kind,item.uid,item.id,label,cents,input.ruleVersion);
        Object.assign(item,{points:record.points,ruleVersion:record.ruleVersion,scoredAt:now,scoredBy:uid});
      }else fail();
      saveState();
      return respond();
    });
  };
}
