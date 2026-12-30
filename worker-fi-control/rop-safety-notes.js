import {ROP_INDICATORS} from '../src/rop-indicator-catalog.js';
import {quarterKey} from '../src/quarterly-catalog.js';

const topics=[
 [/comunica|passagem de plantao|transferencia de informa/,'comunicação entre equipes'],
 [/identifica[cç]ao do paciente/,'identificação do paciente'],
 [/equipamento|monitor|aparelho/,'equipamentos e monitorização'],
 [/medicamento|medicacao|prescricao|farmac/,'medicamentos'],
 [/prontuario|documentacao|preenchimento/,'documentação assistencial'],
 [/jejum/,'jejum'],
 [/checklist|lista de verificacao/,'listas de verificação'],
 [/higien|assepsia/,'higiene e assepsia'],
 [/material|insumo/,'materiais e insumos'],
 [/atraso|demora/,'tempo de atendimento']
];
// Never copy free text, identifiers, or participant responses into the report.
function themes(text){
 const s=String(text||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 return topics.filter(([re])=>re.test(s)).map(([,label])=>label);
}
async function rows(db,name,fields,filter){
 const list=[];
 let cursor=null;
 do{
  const page=await db.page(name,{fields,filter,cursor,limit:30});
  list.push(...page.map(p=>p.data));
  cursor=page.length===30?page.at(-1).path:null;
  if(list.length>450)throw Error('limit');
 }while(cursor);
 return list;
}
export async function safetyNotes({gra,fb,dates,item,attempt,guard,admin}){
 const recommendations={
  'comunicação entre equipes':'Revisar com as equipes a passagem de informações e verificar, por amostragem, se o recebimento foi confirmado.',
  'equipamentos e monitorização':'Revisar os relatos sobre equipamentos, conferir os registros de checagem e acompanhar a resolução das falhas comunicadas.',
  'tempo de atendimento':'Identificar em quais etapas houve espera, registrar os intervalos e comparar os tempos na próxima revisão.',
  'documentação assistencial':'Conferir uma amostra dos registros e devolver à equipe os campos que precisam de correção.',
  'medicamentos':'Revisar as etapas citadas nos relatos e acompanhar as não conformidades relacionadas a medicamentos.'
 };
 const frequency=new Map();
 const notes=[[],[],[]],periods=dates.map(m=>m.key);
 if(!periods.length)return {};
 const add=(i,text)=>notes[i].push(text);
 const labels=text=>themes(text).join(', ')||'tema a detalhar pelo gestor';
 const action=(title,what,deadline,result)=>{
  if(what?.trim())add(1,title+' · '+labels(what)+(deadline?' · prazo '+deadline.split('-').reverse().join('/'):'')+'.');
  if(typeof result==='string'&&result.trim())add(2,title+' · resultado registrado sobre '+labels(result)+'. Conferir a evidência e descrever o efeito observado.');
 };
 await attempt('Análises de ocorrências',async()=>{
  await guard.assertOpen('registros/ocorrencias');
  const list=await rows(gra,'functionalGraCycles',['period','formId','ids','analise','result.acao2','result.observado','releasedAt','deadline'],{field:'period',op:'IN',value:periods});
  for(const [form,title] of [['F03','Incidentes assistenciais'],['F10','Não conformidades']]){
   const group=list.filter(c=>c.formId===form&&periods.includes(c.period));
   if(!group.length)continue;
   const ids=new Set(group.flatMap(c=>c.ids)),counts=new Map();
   for(const c of group){
    for(const t of themes(c.analise))counts.set(t,(counts.get(t)||0)+1);
    if(c.releasedAt||admin)action(title+' · '+c.period+(c.releasedAt?'':' · proposta em revisão'),c.result?.acao2,c.deadline,c.releasedAt&&c.result?.observado);
   }
   const summary=[...counts].sort((a,b)=>b[1]-a[1]).map(([k,n])=>k+' ('+n+')').join(', ');
   for(const [theme,n] of counts)frequency.set(theme,(frequency.get(theme)||0)+n);
   add(0,title+' · '+ids.size+' registros em '+group.length+' análises por mês de registro.'+(summary?' Temas mencionados nas análises: '+summary+'.':''));
  }
  if(admin)await attempt('Rascunhos de ocorrências',async()=>{
   const pending=await gra.getMany(periods.flatMap(p=>['F03','F10'].map(f=>['functionalGraDrafts',f+'_'+p])),undefined,['parts','period','formId']);
   const seen=new Set(list.flatMap(c=>c.ids));
   for(const d of pending){
    const parts=d?.parts?.filter(p=>p.ids?.length&&p.ids.every(id=>!seen.has(id)))||[];
    if(parts.length)add(0,(d.formId==='F10'?'Não conformidades':'Incidentes')+' · '+d.period+' · '+parts.length+' rascunhos para revisar ('+new Set(parts.flatMap(p=>p.ids)).size+' registros). Não incluídos nas análises publicadas.');
   }
  });
 });
 await attempt('Planos das ROPs',async()=>{
  const rops=ROP_INDICATORS.filter(r=>r.id!==item.id&&r.id!=='relatorios-trimestrais');
  const plans=await gra.getMany(rops.map(r=>['functionalSatisfaction',quarterKey(item.year,item.q,r.id)]),undefined,['releasedAt','masterCycle.extra','masterCycle.outcome','masterCycle.deadline','masterCycle.suggestedPlan']);
  plans.forEach((p,i)=>{
   const c=p?.masterCycle;
   if(c&&!c.suggestedPlan&&(p.releasedAt||admin))action(rops[i].title+(p.releasedAt?'':' · em revisão'),c.extra,c.deadline,p.releasedAt&&c.outcome);
  });
 });
 await attempt('Planos da Gestão da Qualidade',async()=>{
  const plans=await rows(fb,'actionPlans',['id','status'],{field:'managementAreaId',op:'EQUAL',value:'area-gestao-da-qualidade'});
  const ids=plans.filter(p=>p.id&&p.status!=='CANCELLED').map(p=>p.id);
  for(let i=0;i<ids.length;i+=10){
   const tasks=await rows(fb,'actionPlanItems',['dueAt','description','status'],{field:'planId',op:'IN',value:ids.slice(i,i+10)});
   for(const t of tasks)if(periods.includes(t.dueAt?.slice(0,7))&&['OPEN','IN_PROGRESS','COMPLETED'].includes(t.status))
    action('Gestão da Qualidade · '+(t.status==='COMPLETED'?'execução concluída':'em acompanhamento'),t.description,t.dueAt);
  }
 });
 const priorities=[...frequency].filter(([t,n])=>n>1&&recommendations[t]).sort((a,b)=>b[1]-a[1]).slice(0,3);
 if(priorities.length){
  add(0,'Revisar os temas recorrentes com a equipe para identificar falhas evitáveis. As menções não comprovam a causa dos eventos.');
  if(!notes[1].length)add(1,'Propostas para validação do gestor, ainda sem aprovação:\n'+priorities.map(([t])=>'• '+recommendations[t]).join('\n'));
 }
 return Object.fromEntries(notes.map((lines,i)=>{
  let text='';
  for(const line of lines){
   if(text.length+line.length>3910){text+='\nHá outros itens. Consulte as fontes antes de finalizar.';break;}
   text+=(text?'\n':'')+line;
  }
  return ['note'+i,text];
 }));
}

