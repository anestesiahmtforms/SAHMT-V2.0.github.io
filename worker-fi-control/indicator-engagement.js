import {voluntaryParticipant,earnsPrivateCredit} from '../src/activity-eligibility.js';
import {reportPeriod} from '../src/quarterly-catalog.js';
import {phaseIPrompt,closurePrompt} from './phase-prompts.js';
import {localDateKey,shiftDateKey} from '../src/schedule-date.js';
import {recordActionCredit} from './action-credit.js';
import {fiError} from './store.js';

// Only fixed vocabulary and counts leave this module. No raw free text, names,
// account identifiers, timestamps or per-person answer sequences go to the model.
import {assessmentFor} from './indicator-question.js';
const groupFor=row=>reportPeriod(row.period)?.family||(/^20\d{2}-[12]$/.test(row.period)?'quality':undefined);
export const clinicalQuality=row=>!!row.quality||!!groupFor(row)||/^(pessoas-20\d{2}-|tri-20\d{2}-[1-4]-(?:strategic-|QM(?:0[1-9]|1[0-8])$|fasting$))/.test(row.period)||/^20\d{2}-[12]$/.test(row.period)||/(mapa-de-risco|pesquisa-politica-comunicacao|pesquisa-cultura-qualidade-seguranca|plano-de-seguranca-do-paciente|relatorios-trimestrais-de-seguranca)$/.test(row.period);
export async function completedAccuracy(tx,row,receipts,hash){
 const members=[...new Set(row.comments.filter(c=>c.stage==='result'&&!voluntaryParticipant(c.uid)).map(c=>c.uid))];
 if(!members.length||members.length!==row.masterCycle.completed)throw fiError('SATISFACTION_CHANGED',409);
 const records=await tx.getMany(members.map(uid=>[receipts,hash(row.period,uid)]));
 const stats=row.phaseQuestion.items.map(()=>({hits:0,total:members.length}));
 for(const [i,uid] of members.entries()){
  const receipt=records[i],questions=assessmentFor(row,uid);
  if(receipt?.uid!==uid||receipt.period!==row.period||!receipt.result?.at||receipt.answers?.length!==4||!questions)throw fiError('SATISFACTION_CHANGED',409);
  for(const [index,q] of questions.entries()){
   const answer=receipt.answers[index];
   if(answer?.questionId!==q.id)throw fiError('SATISFACTION_CHANGED',409);
   const pos=row.phaseQuestion.items.findIndex(item=>item.prompt.trim()===q.prompt);
   if(q.correct===answer.choice)stats[pos].hits++;
  }
 }
 row.masterCycle.completedStats=stats;
}
const themes=[
 ['avaliar riscos e barreiras de segurança',/risco|barreira|seguranc|prevenc/],
 ['acolher e ouvir pacientes e familiares',/acolh|escut|ouvir|familia|paciente/],
 ['dar retorno e esclarecer dúvidas',/retorno|feedback|respond|esclare|duvida/],
 ['identificar falhas e oportunidades de melhoria',/falha|dificuldade|problema|oportunidade|fragilidade/],
 ['explicar e confirmar o entendimento',/explic|orient|esclare|entend|duvid|compreen|informar/],
 ['conversar com a equipe e repassar informações',/comunic|convers|discut|compartilh|passagem|dialog|relatar|reuniao/],
 ['rever registros e notificações',/registr|anotar|notific|document|preench|ficha|prontuario/],
 ['acompanhar os resultados',/acompanh|monitor|medir|mensur|avali|compar|indicador|taxa|rever/],
 ['conferir etapas do trabalho',/confer|verific|chec|revis|protocolo|checklist|validar/],
 ['organizar pausas, descanso e rotina',/pausa|descans|sono|dormir|horario|turno|escala|jornada|cansaco/],
 ['dividir tarefas e apoiar colegas',/ajudar|apoi|divid|distribui|cobertura|colabor|sobrecarga/],
 ['participação em reuniões e atividades',/particip|presenca|comparecer|assiduidade/],
 ['revisão de fluxos e prazos',/fluxo|prazo|agenda|atraso|espera/],
 ['buscar capacitação',/estud|trein|capacit|atualiz|aprend/]
];
const percent=(a,b)=>b?Number((a*100/b).toFixed(2)):null;
export function participationStats(row){
 const m=row.masterCycle;
 const questions=row.phaseQuestion.items.map(({prompt},i)=>{
  const {hits=0,total=0}=(m.completedStats||m.stats)?.[i]||{};
  return {prompt,hits,total,percent:percent(hits,total)};
 });
 const hits=questions.reduce((n,q)=>n+q.hits,0),total=questions.reduce((n,q)=>n+q.total,0);
 const commitments=row.comments.filter(c=>c.stage==='result'&&!voluntaryParticipant(c.uid));
 const subjects=themes.map(([topic])=>({topic,count:0}));
 let other=0;
 for(const c of commitments){
  const normalized=c.text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  let matched=false;
  for(const [i,[,re]] of themes.entries())if(re.test(normalized)){subjects[i].count++;matched=true;}
  if(!matched)other++;
 }
 return {completed:commitments.length,started:m.started||0,total,hits,percent:percent(hits,total),questions,
   topics:subjects.filter(s=>s.count).sort((a,b)=>b.count-a.count),other};
}

export function engagementView(row,manage,receipt){
 const m=row.masterCycle;
 if(!m.personalPrompt)return {};
 const g=m.groupGrade;
 return {qualityClosure:clinicalQuality(row),personalPrompt:m.personalPrompt,participated:!!receipt?.result?.at,
  ...(manage?{prompts:[phaseIPrompt,closurePrompt(groupFor(row),false)],stats:participationStats(row)}:{}),
  ...(g&&(manage||receipt?.result?.at)?{grade:{points:g.points,count:g.count}}:{}),
  ...(manage&&m.suggestedPlan&&!row.releasedAt?{suggestedPlan:true}:{}),
  ...(manage||row.releasedAt?{actionOne:m.actionOne||'',deadline:m.deadline||'',extra:m.extra||'',
    expected:m.expected||'',outcome:m.outcome||'',analysisSource:m.analysisSource||''}:{})};
}

function averageCorrect(stats){
 return stats.total===4*stats.completed&&stats.completed?Number((stats.hits/stats.completed).toFixed(2)):null;
}

function teamSummary(row,s,summary=''){
 const count=s.completed===1?'Uma pessoa concluiu':s.completed+' pessoas concluíram';
 const average=averageCorrect(s);
 const score=row.masterCycle.completedStats&&average!==null
  ?' Média de '+average.toLocaleString('pt-BR')+' acertos em 4 ('+s.percent.toLocaleString('pt-BR')+'%).'
  :' Há respostas parciais na base histórica.';
 const topics=s.topics.slice(0,3).map(t=>t.topic);
 const short=summary.trim().replace(/\s+/g,' ');
 const commitments=!topics.length?'Os compromissos precisam de leitura pela gestão.':
  short&&short.length<=260&&!/[0-9%]/.test(short)?short:
  'Os compromissos destacam '+new Intl.ListFormat('pt-BR').format(topics)+'.';
 return count+' a Fase I.'+score+' '+commitments;
}

export function startClosure(row,now,uid){
 const m=row.masterCycle,s=participationStats(row);
 if(!s.completed||s.completed!==m.completed||m.closedAt)throw fiError('SATISFACTION_CHANGED',409);
 const complete=!!m.completedStats;
 if(complete&&averageCorrect(s)===null)throw fiError('SATISFACTION_CHANGED',409);
 const actionOne=teamSummary(row,s);
 const lowest=Math.min(...s.questions.map(q=>q.percent));
 const weakest=s.questions.filter(q=>q.percent===lowest);
 const synthesis=[
  s.other?'Contribuições que exigem leitura individual para identificar o tema principal · '+s.other+'.':'',
  lowest<100?'Vale retomar '+(weakest.length===1?'a pergunta ':'as perguntas ')+weakest.map(q=>'“'+q.prompt+'”').join(' e ')+' com '+lowest.toLocaleString('pt-BR')+'% de acertos.':'Todas as respostas registradas estavam corretas.',
  'Na próxima medição, compare o mesmo indicador e confira quais compromissos foram colocados em prática. A participação por si só não comprova melhora.'
 ].filter(Boolean).join('\n\n');
 Object.assign(m,{closedAt:now,closedBy:uid,actionOne,synthesis,analysisSource:'local',
   deadline:shiftDateKey(localDateKey(new Date(now)),90),extra:'',outcome:'',...m.riskPlan});
 delete m.riskPlan;
}

function improvementDraft(row,actions){
 const cycle=row.masterCycle;
 // A retry must never replace a manager's saved draft, even if deliberately cleared.
 if(!clinicalQuality(row)||cycle.editedAt||cycle.extra||cycle.expected||cycle.outcome)return {};
 if(!Array.isArray(actions)||!actions.length||actions.length>3||!cycle.closedAt)return null;
 const start=localDateKey(new Date(cycle.closedAt));
 const valid=t=>typeof t==='string'&&t.trim()&&t.length<=650&&!/https?:|@|\d{8}/i.test(t);
 const steps=[],results=[];
 for(const [i,item] of actions.entries()){
  if(!valid(item?.acao)||!valid(item.resultadoEsperado)||!Number.isInteger(item.prazoDias)||item.prazoDias<1||item.prazoDias>90)return null;
  const date=shiftDateKey(start,item.prazoDias).split('-').reverse().join('/');
  steps.push((i+1)+'. Até '+date+' · '+item.acao.trim());
  results.push((i+1)+'. '+item.resultadoEsperado.trim());
 }
 return {extra:steps.join('\n\n'),expected:results.join('\n\n'),suggestedPlan:true};
}

export async function analyzeClosure(ai,uid,row,blocks,evidence=blocks){
 if(!ai?.model?.enabled)return null;
 let ticket,usage;
 try{
  ticket=await ai.budget.reserve(uid);
  if(!ticket)return null;
  const s=participationStats(row);
  // Use the published report only. Never serialize a row, receipt or the feed.
  const identity=blocks.find(b=>b.layout==='identity')?.rows.slice(0,4);
  const issues=blocks.find(b=>b.layout==='causes')?.rows.slice(1).map(r=>r[0]);
  const context={grupo:groupFor(row),indicador:identity,problemas:issues,participacao:s,
    evidencias:row.phaseQuestion.items.map(x=>x.explanation),analise:row.masterCycle.diagnosis||''};
  // Use the published measurements for this cycle, never the year-to-date display or placeholder zeros.
  const months=evidence.find(b=>b.type==='bars'&&b.rows?.some(r=>['Média mensal','Média anual','Média do semestre'].includes(r.label)))?.rows;
  if(months&&/^(tri|sem|ano)-/.test(row.period))context.meses=months.map(({label,value})=>({label,value}));
  if(clinicalQuality(row)){
   context.fechamentoEquipe={mediaAcertosEmQuatro:row.masterCycle.completedStats?averageCorrect(s):null,aproveitamentoPercentual:s.percent,participacoesIncompletas:Math.max(0,s.started-s.completed),base:row.masterCycle.completedStats?'Apenas as quatro respostas de quem concluiu':'Histórico incluindo respostas parciais',perguntaDeCompromisso:row.masterCycle.personalPrompt};
   context.graficos=evidence.filter(b=>b.type==='bars').map(b=>({titulo:b.text,dados:b.rows.map(r=>[r.label,r.display])}));
   context.conclusoes=evidence.filter(b=>b.type==='p').map(b=>b.text);
   const analysis=blocks.findIndex(b=>b.layout==='identity');
   if(analysis>=0)context.leituraCritica=blocks.slice(analysis+1)
    .filter(b=>['h3','p'].includes(b.type)&&b.text!==context.analise).map(b=>b.text);
   context.analiseCritica=blocks.filter(b=>b.layout==='causes'||b.layout==='identity').map(b=>b.rows);
  }
  if(row.quality)context.qualidade={resultado:row.quality.result,criterio:row.quality.criterion,prioridade:row.quality.priority,propostasParaValidar:row.quality.problems.map(p=>p.action)};
  const reply=await ai.model.generate({kind:'phaseClosure',period:row.period,context});
  usage=reply.usage;
  const parts=['compromissos','leitura','acompanhamento'].map(k=>reply.data?.[k]);
  if(!parts.every(p=>typeof p==='string'&&p.trim()&&p.length<=1600&&!/https?:|@|\d{8}/i.test(p)))return null;
  const draft=reply.data.acoes===undefined?{}:improvementDraft(row,reply.data.acoes);
  if(!draft)return null;
  return {...draft,actionOne:teamSummary(row,s,parts[0]),synthesis:parts.slice(1).map(p=>p.trim()).join('\n\n')};
 }catch(error){usage??=error.usage;return null;}
 finally{if(ticket)await ai.budget.settle(ticket,usage).catch(()=>{});}
}

export async function gradeGroup({tx,row,points,ruleVersion,uid,now,policy,hash,title,scoredPolicy}){
 const cycle=row.masterCycle,cents=Math.round(points*100);
 const members=[...new Set(row.comments.filter(c=>c.stage==='result'&&!voluntaryParticipant(c.uid)).map(c=>c.uid))];
 if(!cycle.closedAt||cycle.groupGrade||!members.length||members.length!==cycle.completed||
    ruleVersion!==policy.ruleVersion)throw fiError('SATISFACTION_CHANGED',409);
 if(!Number.isFinite(points)||points<policy.minimumPoints||points>1000||Math.abs(cents-100*points)>1e-6)
   throw fiError('FI_INPUT_INVALID',400);
 if(members.length>224)throw fiError('SATISFACTION_LIMIT',409);
 if(cents){
  const extra=row.comments.filter(c=>c.stage==='result'&&earnsPrivateCredit(c.uid,c.at,scoredPolicy)).map(c=>c.uid);
  const recipients=[...new Set([...members,...extra])];
  if(recipients.length>224)throw fiError('SATISFACTION_LIMIT',409);
  const events=recipients.map(member=>({uid:member,id:hash('satisfaction',row.period,'group',member)}));
  // Firestore requires all reads before the first write. One atomic batch, two keys per participant.
  const keys=events.flatMap(e=>[['functionalContributionScores',e.id],['functionalContributionTotals',e.uid]]);
  const values=await tx.getMany(keys);
  const cache=new Map(keys.map((key,i)=>[key.join('/'),values[i]]));
  const batch={...tx,getMany:async requested=>requested.map(k=>cache.get(k.join('/')))};
  for(const event of events)await recordActionCredit(batch,{...event,cents,title,actorUid:uid,timestamp:now,policy,source:'satisfaction'});
 }
 cycle.groupGrade={points,count:members.length,at:now,by:uid,ruleVersion,ruleId:policy.ruleId};
}
