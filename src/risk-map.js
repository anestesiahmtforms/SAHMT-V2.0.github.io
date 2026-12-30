import {isValidDateKey} from './schedule-date.js';

export const riskId='mapa-de-risco';
export const isRiskMap=item=>item?.id===riskId&&item.cadence==='annual'&&!item.legacyPeriod;
export const sectors=['Bloco Ambulatorial','Centro Cirúrgico','Endoscopia','Hemodinâmica','Imagem'];
export const codes=['BA','CC','EN','HE','IM'];
export const stages=['Proposta','Planejada','Em andamento','Concluída','Cancelada'];
export const limits={risk:250,task:160,hazard:2000,effect:1600,prevent:3600,control:1600,indicator:1600,
 note:900,action:700,owner:100,expected:550,evidence:750,outcome:750};
export const riskKey=r=>codes[r.sector]+'-'+String(r.n).padStart(2,'0');
export const planFields=['action','owner','expected','due','stage','evidence','outcome'];
export const hasPlan=r=>planFields.some(k=>r[k]);
export const initial=r=>r.total??(r.p&&r.i?r.p*r.i:null);
export const residual=r=>r.rtotal??(r.rp&&r.ri?r.rp*r.ri:null);
export const mismatch=r=>!!(initial(r)&&initial(r)!==r.p*r.i||residual(r)&&residual(r)!==r.rp*r.ri);
export const flagged=r=>r.effective!=='Sim'||r.implemented!=='Sim';
export const reason=r=>r.checked?'Conferido':'A conferir';
const score=v=>Number.isInteger(v)&&v>=1&&v<=5;
const answer=v=>['Sim','Não','Não avaliado'].includes(v);
const validText=(v,n)=>typeof v==='string'&&v.length<=n&&!/[\x00-\x08\x0b-\x1f]/.test(v);
export function missingReview(r,year){
 if(!r.risk?.trim()||!r.task?.trim())return 'Informe o risco e a etapa do processo.';
 if(!isValidDateKey(r.date)||!r.date.startsWith(year+'-'))return 'Informe a data da revisão em '+year+'.';
 if(![r.p,r.i,r.rp,r.ri].every(score))return 'Preencha probabilidade e impacto nas duas avaliações.';
 if(!answer(r.implemented)||!answer(r.effective))return 'Informe a implementação e a eficácia do controle.';
 if(r.implemented==='Não'&&r.effective==='Sim')return 'Confira a eficácia indicada para o controle não implementado.';
 if(mismatch(r)&&!r.note?.trim())return 'Explique como conferiu o total divergente da matriz de origem.';
 return '';
}
export function checkMap(data,year){
 const bad='Arquivo de mapa inválido. Use a cópia JSON exportada pelo editor.';
 if(!data||data.schema!==1||!Array.isArray(data.rows)||!data.rows.length||data.rows.length>450||
    !Object.keys(data).every(k=>['year','schema','rows','prompt','analysis','questions'].includes(k))||
    !validText(data.prompt??'',500)||!validText(data.analysis??'',1600))return bad;
 if(data.year!==year)return 'O arquivo deve corresponder ao ciclo anual de '+year+'.';
 if(data.questions!==undefined){
  const key=v=>v.trim().replace(/\s+/g,' ').toLocaleLowerCase('pt-BR');
  const text=(v,n)=>validText(v,n)&&v.trim().length>0;
  const qs=data.questions;
  if(!Array.isArray(qs)||qs.length!==4||!qs.every(q=>q&&Object.keys(q).length===4&&text(q.prompt,400)&&text(q.explanation,800)&&
    Number.isInteger(q.correct)&&q.correct>=0&&q.correct<=3&&Array.isArray(q.options)&&q.options.length===4&&
    q.options.every(v=>text(v,180))&&new Set(q.options.map(key)).size===4)||new Set(qs.map(q=>key(q.prompt))).size!==4)
   return 'Preencha quatro questões diferentes, com alternativas distintas, resposta correta e explicação.';
 }
 const keys=new Set();
 for(const r of data.rows){
  if(!r||!Number.isInteger(r.sector)||!sectors[r.sector]||!Number.isInteger(r.n)||r.n<1||r.n>999||
     keys.has(riskKey(r))||typeof r.risk!=='string'||!r.risk.trim())return 'Confira a identificação e o título de cada risco.';
  keys.add(riskKey(r));
  for(const [k,v] of Object.entries(r)){
   if(Object.hasOwn(limits,k)){if(!validText(v,limits[k]))return bad;}
   else if(k==='ref'){
    if(!Array.isArray(v)||v.length!==8||![v[0],v[1],v[5],v[6]].every(score)||![v[3],v[4]].every(answer)||
       ![v[2],v[7]].every(x=>Number.isInteger(x)&&x>=1&&x<=25))return bad;
   }else if(k==='total'||k==='rtotal'){
    if(!Number.isInteger(v)||v<1||v>25||!(k==='total'?r.p&&r.i:r.rp&&r.ri))return bad;
   }else if(['p','i','rp','ri'].includes(k)){if(!score(v))return bad;}
   else if(['implemented','effective'].includes(k)){if(!answer(v))return bad;}
   else if(k==='stage'){if(!stages.includes(v))return bad;}
   else if(k==='checked'){if(typeof v!=='boolean')return bad;}
   else if(k==='date'||k==='due'){
    if(typeof v!=='string'||!isValidDateKey(v)||k==='date'&&!v.startsWith(year+'-'))return riskKey(r)+' · Confira a data.';
   }else if(k!=='n'&&k!=='sector')return bad;
  }
  if(r.checked&&missingReview(r,year))return riskKey(r)+' · '+missingReview(r,year);
  if(r.stage==='Concluída'&&(!r.action?.trim()||!r.evidence?.trim()||!r.outcome?.trim()))return riskKey(r)+' · Para concluir, informe a ação, a evidência e o resultado.';
 }
 if(new TextEncoder().encode(JSON.stringify(data)).length>750000)return 'O mapa excede o limite de 750 KB. Reduza os textos antes de salvar.';
 return '';
}
export function overview({rows}){
 const checked=rows.filter(r=>r.checked),alerts=rows.filter(flagged);
 const notEffective=rows.filter(r=>r.effective==='Não');
 const groups=sectors.map((label,i)=>{
  const group=rows.filter(r=>r.sector===i);
  return {label,size:group.length,done:group.filter(r=>r.checked).length,alert:group.filter(flagged).length,
   max:Math.max(0,...group.map(residual)),plans:group.filter(hasPlan).length};
 });
 return {size:rows.length,groups,checked,alerts,notEffective,plans:rows.filter(hasPlan),
   differences:rows.filter(mismatch),missing:rows.filter(r=>!r.task?.trim())};
}

export const defaultPrompt='Que controle do seu setor você vai conferir, quando começará e como vai acompanhar se ele funciona? Dê um exemplo da sua rotina e sugira uma melhoria para a equipe, sem identificar pessoas.';
const countOptions=n=>[n,n+1,Math.max(n-1,n===0?2:0),n+3].map(String);
export function riskReview(data){
 const {year,rows}=data,{size,groups,checked,alerts,notEffective,differences,missing}=overview(data);
 const comparable=rows.filter(r=>initial(r)&&residual(r));
 const lower=comparable.filter(r=>residual(r)<initial(r)).length;
 const higher=comparable.filter(r=>residual(r)>initial(r)).length;
 const max=Math.max(0,...rows.map(residual)),top=rows.filter(r=>max&&residual(r)===max);
 const atTop=new Intl.ListFormat('pt-BR').format(sectors.filter((_,i)=>top.some(r=>r.sector===i)));
 const increased=comparable.filter(r=>residual(r)>initial(r));
 const result=size+' registros em '+groups.filter(g=>g.size).length+' setores. '+checked.length+' conferidos pela gestão.';
 const comparison='No ciclo de '+year+', o risco residual ficou abaixo do inicial em '+lower+' registros, igual em '+(comparable.length-lower-higher)+' e acima em '+higher+'. A comparação usa '+comparable.length+' pares de totais informados.';
 const efficacy='Controles registrados como eficazes em '+rows.filter(r=>r.effective==='Sim').length+' registros, ineficazes em '+notEffective.length+' e sem avaliação em '+rows.filter(r=>!r.effective||r.effective==='Não avaliado').length+'.';
 const chart=(text,field)=>({type:'bars',text,scale:Math.max(1,...groups.map(g=>g[field])),rows:groups.map(g=>({label:g.label,value:g[field],display:String(g[field])}))});
 const blocks=[{type:'title',text:'Mapa de Risco do SAHMT'},{type:'p',text:'Anestesia · Ciclo anual de '+year},
  {type:'h2',text:'Riscos e controles por setor'},chart('Registros por setor','size'),chart('Controles a verificar por setor','alert'),
  {type:'p',text:'Cada linha representa um risco em um setor. O mesmo risco pode constar em setores diferentes. A contagem não representa incidentes.'},
  {type:'p',text:result},{type:'p',text:efficacy},
  {type:'table',rows:[['Setor','Conferidos','Maior risco residual de '+year],...groups.map(g=>[g.label,String(g.done),g.max?String(g.max):'Sem avaliação'])]}];
 if(max)blocks.push({type:'p',text:'O maior risco residual de '+year+' foi de '+max+' pontos em '+top.length+' registros nos setores de '+atTop+'.'});
 if(max&&top.length<=12)blocks.push({type:'table',rows:[['Setor','Risco','Eficácia'],...top.map(r=>[sectors[r.sector],r.risk,r.effective||'A avaliar'])]});
 const diagnosis=data.analysis?.trim()||[max?'O maior risco residual foi de '+max+' pontos em '+atTop+'.':'',
  ...increased.slice(0,3).map(r=>riskKey(r)+' · '+sectors[r.sector]+' — '+r.risk.replace(/[.]$/,'')+' passou de '+initial(r)+' para '+residual(r)+' pontos.'),
  differences.length?'Em '+differences.length+' registros, o total informado difere de probabilidade × impacto. Confira a nota antes de interpretar a variação.':'',
  missing.length?'Há '+missing.length+' registros sem etapa do processo.':'',
  'Compare os controles com as evidências do próprio setor antes de concluir se foram eficazes.'].filter(Boolean).join(' ');
 const problems=[];
 if(alerts.length)problems.push({name:'Controles a verificar em '+alerts.length+' registros',process:'A execução ou a avaliação do controle pode estar incompleta.',check:'Que evidência do setor permite verificar a implementação e a eficácia?',action:'Rever os controles com a equipe do setor e registrar o resultado da verificação.'});
 if(differences.length||missing.length)problems.push({name:'Conferência das informações da matriz',process:'Pode haver uma etapa sem registro ou uma diferença no critério de cálculo.',check:'A equipe confirma a etapa e o critério utilizado para a pontuação?',action:'Revisar os campos sinalizados e documentar o critério para as notas divergentes.'});
 if(!problems.length)problems.push({name:'Acompanhamento dos controles',process:'As condições de execução podem variar entre turnos.',check:'A evidência representa os diferentes turnos?',action:'Conferir o resultado observado com a equipe e documentar mudanças.'});
 const quality={result,comparison,efficacy,problems,target:'Sem meta quantitativa informada nas matrizes.',
  criterion:'Considere o risco residual e a eficácia do controle em cada setor. A revisão administrativa pode ocorrer após a avaliação.',
  priority:'Confira os controles sem eficácia demonstrada e os maiores escores residuais. Identifique o setor e a etapa antes de decidir uma ação.'};
 const items=[
  {prompt:'Quantos registros compõem o mapa anual de '+year+', somando todos os setores?',options:countOptions(size),correct:0,explanation:'A soma do gráfico de registros por setor é '+size+'. Cada linha pertence a um setor.'},
  {prompt:'O que significa o total de '+alerts.length+' controles a verificar?',options:['É o número de incidentes confirmados','É o número de pacientes distintos','É a quantidade de registros sem confirmação de implementação ou eficácia','É o número de controles eficazes'],correct:2,explanation:'Entre os '+size+' registros, '+alerts.length+' precisam de verificação de implementação ou eficácia. A contagem não mede incidentes.'},
  {prompt:'O que a equipe deve investigar ao analisar o risco residual'+(max?' de '+max+' pontos':'')+'?',options:['Somente o volume de pacientes','Se as barreiras foram aplicadas e quais evidências demonstram seu efeito','Somente a quantidade de treinamentos','Se a revisão administrativa foi concluída'],correct:1,explanation:max?'O maior risco residual foi '+max+' em '+atTop+'. É preciso verificar os controles no contexto de cada setor.':'Confira a implementação e a eficácia em cada um dos '+size+' registros.'},
  {prompt:'Que registro permite acompanhar o efeito de uma ação na Fase II?',options:['Só o número de riscos do setor','Somente a data da reunião','Apenas a confirmação de que a ação começou','A ação, o responsável, o prazo e a comparação do resultado com a evidência'],correct:3,explanation:'Para cada um dos '+size+' registros, distinga a execução da ação da avaliação do resultado e guarde a evidência usada.'}
 ];
 return {blocks,quality,items:data.questions||items,diagnosis,personalPrompt:data.prompt?.trim()||((alerts.length?'O mapa aponta '+alerts.length+' registros com controles a verificar. ':max?'O maior risco residual foi de '+max+' pontos. ':'')+defaultPrompt)};
}

// Only proposed steps and expected results enter the editable phase II draft.
// Evidence, owner details and internal notes remain in the protected map.
export function planDraft(data){
 const plans=data.rows.filter(r=>r.action?.trim()&&!['Cancelada','Concluída'].includes(r.stage));
 if(!plans.length)return null;
 const extra=[],expected=[];
 for(const r of plans){
  const prefix=riskKey(r)+' · '+sectors[r.sector]+' — ';
  const line=prefix+r.action.trim(),target=r.expected?.trim()?prefix+r.expected.trim():'';
  if([...extra,line].join('\n').length>2890||[...expected,target].join('\n').length>3000)break;
  extra.push(line);
  if(target)expected.push(target);
 }
 if(extra.length<plans.length)extra.push('Consulte as demais propostas no mapa anual antes de finalizar.');
 return {extra:extra.join('\n'),expected:expected.join('\n'),suggestedPlan:true};
}

export function riskCsv(data){
 const y=data.year;
 const table=[['Ano','Setor','Código','Etapa','Fatores de risco','Risco','Consequência','Prevenção','Controle','Indicadores',
 'P importada','I importado','Total inicial importado','Implementado na importação','Eficaz na importação','P residual importada','I residual importado','Total residual importado','Divergência atual',
 'Revisão '+y,'Data de revisão','P inicial '+y,'I inicial '+y,'Total inicial '+y,'Implementado '+y,'Eficaz '+y,'P residual '+y,'I residual '+y,'Total residual '+y,'Observação',
 'Ação','Função responsável','Prazo','Situação','Resultado esperado','Evidência','Resultado observado']];
 for(const r of data.rows)table.push([y,sectors[r.sector],riskKey(r),r.task,r.hazard,r.risk,r.effect,r.prevent,r.control,r.indicator,
   ...(r.ref||Array(8).fill('')),r.ref?(mismatch(r)?'Sim':'Não'):'',reason(r),r.date,r.p,r.i,initial(r),r.implemented,r.effective,r.rp,r.ri,residual(r),r.note,
   r.action,r.owner,r.due,r.stage,r.expected,r.evidence,r.outcome]);
 return '\ufeff'+table.map(line=>line.map(v=>{
  const s=String(v??'').replace(/\r?\n/g,' ').replace(/"/g,'""');
  return '"'+(/^\s*[+=@-]/.test(s)?"'":'')+s+'"';
 }).join(';')).join('\r\n');
}
