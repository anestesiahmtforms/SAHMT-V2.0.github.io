import {reportPeriod} from '../src/quarterly-catalog.js';
import {indicators,kind} from '../src/indicator-calendar.js';
import {dashboardGoal} from '../src/qmentum-institutional-targets.js';
import {quarterFigures} from '../src/quarterly-figures.js';
import {monthlyLabels,usesMonthlyMean} from '../src/quarterly-months.js';
import {quarterFor,quarterKey,periodKey,cycleMonthRange,cycleValueLabels,quarterLabels,rate,goal} from '../src/quarterly-catalog.js';

const heading=(text,part)=>({type:'h2',text,part});
const p=text=>({type:'p',text});
const label=text=>({type:'h3',text});
const problem=(name,process,check)=>({name,process,check});
const percent=n=>Number.isFinite(n)&&n>=0;
const monthName=label=>label.toLocaleLowerCase('pt-BR');
const pp=n=>Math.abs(n).toLocaleString('pt-BR',{maximumFractionDigits:6})+
 (Math.abs(n)<=1?' ponto percentual':' pontos percentuais');
const change=(first,last)=>Math.abs(last-first)<1e-9?'a taxa ficou igual':
 (last>first?'a taxa subiu ':'a taxa caiu ')+pp(last-first);

// Compare only the same indicator across neighboring editions. A published evaluation
// may be quoted after release. Draft actions, identities and suggestions stay private.
export function priorPeriod(period){
 const item=quarterFor(period);
 if(item){
  if(item.cadence==='semiannual')return 'sem-'+(item.q===2?item.year:item.year-1)+'-'+(item.q===2?1:2)+'-'+item.id;
  if(item.cadence==='annual')return periodKey(item,item.year-1,1);
  return quarterKey(item.year-Number(item.q===1),item.q===1?4:item.q-1,item.id);
 }
 if(period.startsWith('pessoas-'))return period.replace(/20\d\d/,year=>String(Number(year)-1));
 return period.endsWith('-2')?period.slice(0,4)+'-1':(Number(period.slice(0,4))-1)+'-2';
}

async function previousEffect(fk,period){
 const prior=priorPeriod(period);
 const unavailable='Não há avaliação de uma ação do período anterior publicada para este indicador. Ainda não é possível concluir se houve efeito.';
 if(Number(prior.match(/20\d\d/)?.[0])<2026)return unavailable;
 const key=['functionalSatisfaction',prior];
 const [status]=await fk.getMany([key],['enabled','period','releasedAt']);
 if(!status?.enabled||!status.releasedAt||status.period!==prior)return unavailable;
 const [past]=await fk.getMany([key],['enabled','period','releasedAt','masterCycle.plan','masterCycle.effect','masterCycle.actionOne','masterCycle.outcome']);
 const {plan,effect,actionOne,outcome}=past?.masterCycle||{};
 if(past?.enabled&&past.period===prior&&past.releasedAt===status.releasedAt&&actionOne)
  return 'No período anterior, a equipe registrou sua participação. '+(outcome?'A gestão informou “'+outcome+'”. ':'')+
   'Para atribuir uma mudança às ações, é preciso comparar medições equivalentes.';
 if(!past?.enabled||past.period!==prior||past.releasedAt!==status.releasedAt||!plan||!effect?.evidence||
    !effect.assessment||![plan.before,plan.goal,effect.after].every(percent))return unavailable;
 const achieved=plan.direction==='up'?effect.after>=plan.goal:effect.after<=plan.goal;
 return 'Na avaliação anterior, a gestão registrou a ação “'+plan.what+'”. A medição passou de '+rate(plan.before)+' para '+
  rate(effect.after)+'. A meta de '+rate(plan.goal)+(achieved?' foi atingida.':' não foi atingida.')+' Avaliação da gestão. '+effect.assessment;
}

// Keep all source figures, captions, denominators and data protections. Move
// interpretation to the analysis, including prose embedded between NPS charts.
export function splitEvidence(blocks){
 const evidence=[],reading=[];
 let summary=false,interpretation=false,proposal=false;
 for(const block of blocks){
  const text=block.text?.trim()||'';
  if(block.type==='h2'){
   proposal=/^(?:\d+[. ·-]*)?(?:Proposta de ação|Plano de ação prioritário|Metas de acompanhamento)/i.test(text);
   summary=/^(?:\d+[. ·-]*)?(?:Análise geral|Análise crítica|Diagnóstico da equipe|Conclusão executiva)/i.test(text);
   interpretation=false;
   if(summary)continue;
  }
  if(proposal)continue;
  if(block.type==='h3')interpretation=/^(Pontos fortes|Principal oportunidade|Fragilidades|Oportunidades de melhoria)/i.test(text);
  if(block.type==='p'&&/^Assuntos de nutrição.*devem ser encaminhados/i.test(text)){
   reading.push(p('Os comentários sobre alimentação, privacidade, acompanhantes e conforto envolvem também outros setores do hospital.'));
   continue;
  }
  if(['bars','chart','caption','table'].includes(block.type))evidence.push(block);
  else if((block.type==='p'||block.type==='h3')&&(summary||interpretation||/^Análise\s*:/i.test(text))){
   reading.push({...block,text:text.replace(/^Análise\s*:\s*/i,'')});
  }else evidence.push(block);
 }
 return {evidence,reading};
}

const surveyPrompts={
 customer:[
  problem('Clareza das orientações para a recuperação','O momento e a forma de explicar os cuidados podem dificultar a compreensão.','A equipe consegue conferir o que o paciente entendeu antes da saída?'),
  problem('Experiência durante a recuperação','As dificuldades podem se concentrar em uma etapa da recuperação.','Os registros distinguem dificuldades na recuperação de dúvidas sobre cuidados depois da alta?')
 ],
 epidemiological:[
  problem('Dificuldade para fazer pausas','Horários com pouca cobertura podem dificultar as pausas.','As pausas mudam conforme o turno ou a duração da jornada?'),
  problem('Tempo disponível para dormir','Intervalos curtos entre jornadas podem reduzir o tempo de descanso.','O período pesquisado incluiu mais plantões que o habitual?')
 ],
 climate:[
  problem('Condições de trabalho e bem-estar','A distribuição das demandas pode deixar pouco espaço para recuperação.','Em que turnos a equipe sente mais dificuldade para equilibrar as tarefas?')
 ],
 stress:[
  problem('Cansaço físico e dificuldade de recuperação','A sequência de turnos pode limitar a recuperação física.','A semana avaliada foi típica em relação à carga de trabalho?'),
  problem('Dificuldade para desligar a mente','Pendências do turno podem prolongar a preocupação depois da saída.','O que a equipe observa na passagem de um turno para o outro?')
 ]
};

async function surveyAnalysis(fk,plans,row,blocks){
 const year=Number(row.period.match(/20\d\d/)[0]),key=kind(row.period),metric=indicators[key];
 const [plan]=await fk.getMany([[plans,String(year)]],['year','historical','cycles']);
 const c=plan?.year===year&&plan.cycles?.find(x=>x.id===row.period);
 const measured=c?.measuredRevision===row.revision&&percent(c?.measurement);
 const historical=!!plan?.historical;
 const period=key==='customer'?row.period.slice(-1)+'º semestre de '+year:'Ciclo de '+year;
 const result=measured?metric.metric+' · '+rate(c.measurement):blocks.find(b=>b.type==='p'&&/^Resultado geral de/.test(b.text))?.text||'Ver a distribuição das respostas nos gráficos.';
 const target=percent(c?.target)&&(!historical||measured)?(metric.lower?'≤ ':'≥ ')+rate(c.target)+
   (historical?' · proposta para '+(year+1):' · planejamento de '+year):'Sem meta registrada para o período.';
 const previous=measured&&!historical&&percent(c.baseline)&&c.source===row.period.replace(String(year),String(year-1));
 const comparison=previous?'Em relação à referência de '+(year-1)+' ('+rate(c.baseline)+'), '+change(c.baseline,c.measurement)+'.':
  'A coleta apresenta um retrato do período. Não há uma série mensal comparável para afirmar se o resultado melhorou ou piorou.';
 const gap=measured&&percent(c.target)?(metric.lower?c.measurement-c.target:c.target-c.measurement):null;
 let note='';
 if(gap!==null){
  note=historical?'A meta proposta para '+(year+1)+' serve de referência para o próximo ciclo. ':
   'O resultado '+(gap>0?'ficou fora da meta. ':'ficou dentro da meta. ');
  if(gap>0)note+='Para chegar a esse valor, a diferença é de '+pp(gap)+'.';
 }
 // Specific themes only belong to the reviewed 2026 report. Do not reuse
 // last year's findings as the diagnosis for a new collection.
 const known=historical&&year===2026&&measured&&c.sourceRevision===row.revision&&row.masterCycle?.diagnosis;
 const problems=row.customerStats?.length?row.customerStats.map(({label,no})=>problem(label+' · '+no+' respostas negativas',
   no?'Verificar em que momento do atendimento surgem as dificuldades.':'Preservar as práticas atuais e acompanhar a próxima coleta.',
   'Como confirmar a percepção do paciente sobre '+label.toLowerCase()+'?')):known?surveyPrompts[key]:
   [problem('Verificar a distribuição das respostas sobre '+metric.metric.toLocaleLowerCase('pt-BR'),
    'A composição do grupo ou a época da coleta podem ter influenciado as respostas.',
    'As perguntas e a composição da equipe foram comparáveis entre as coletas?')];
 return {period,result,target,name:blocks.find(b=>b.type==='title')?.text||metric.name,
  comparison:[comparison,note].filter(Boolean).join(' '),problems,
  criterion:(known||row.customerStats)?({
   customer:'A ordem segue o número de respostas negativas por quesito. Uma pessoa pode ter assinalado mais de uma dificuldade.',
   epidemiological:'Os dois temas têm a mesma frequência. As pausas vêm primeiro porque a equipe pode discutir a organização dos turnos diretamente.',
   climate:'A prioridade é a dimensão com menor média. A comparação considera também a proporção de respostas favoráveis.',
   stress:'A dimensão de maior média vem primeiro. A frequência das dificuldades de recuperação também pesa na escolha.'
  })[key]:'A prioridade é entender a frequência das respostas desfavoráveis e sua relação com o resultado geral.'};
}

export const probes={
 QM01:'Que circunstâncias levaram à mudança de técnica no mês em destaque?',
 QM02:'Quais informações estavam disponíveis antes do procedimento e quais surgiram durante a anestesia?',
 QM03:'Houve casos elegíveis em todos os meses registrados?',
 QM04:'Os registros distinguem encaminhamentos previstos e não previstos?',
 QM05:'A observação dos sintomas cobriu o mesmo intervalo em todos os meses?',
 QM06:'Em que momento da recuperação a dor foi registrada com maior frequência?',
 QM07:'Quais casos entraram no acompanhamento do controle glicêmico?',
 QM08:'A frequência das verificações foi semelhante nos meses comparados?',
 QM09:'A temperatura foi registrada nos mesmos momentos em todos os meses?',
 QM10:'Em que etapa ocorreram os eventos e como foram classificados?',
 QM11:'A duração do acompanhamento foi a mesma nos períodos avaliados?',
 QM12:'Como os procedimentos eletivos foram incluídos na contagem de consultas?',
 QM13:'Em quais etapas o registro da classificação de risco pode ficar incompleto?',
 QM14:'Quais tipos de evento apareceram com mais frequência nos registros de saída?',
 QM15:'O acompanhamento incluiu todas as pessoas elegíveis até 48 horas?',
 QM16:'O acompanhamento incluiu todas as pessoas elegíveis até 30 dias?',
 QM17:'Qual critério de conformidade teve mais divergências no período?',
 QM18:'Em que etapa do protocolo se concentram os registros incompletos?',
 fasting:'Os prontuários têm os horários necessários para conferir a duração do jejum?'
};

// Read only previously released snapshots of this indicator, in this year.
// No participation, notes or person-level fields are included in the plots.
async function quarterHistory(fk,item,blocks){
 const previous=Array.from({length:item.q-1},(_,i)=>quarterKey(item.year,i+1,item.id));
 const snapshots=new Map([[item.period,blocks]]);
 if(previous.length){
  const keys=previous.flatMap(id=>[['functionalSatisfaction',id],['functionalSatisfactionReports',id]]);
  const docs=await fk.getMany(keys,['period','revision','enabled','body']);
  previous.forEach((period,i)=>{
   const state=docs[i*2],report=docs[i*2+1];
   if(!state?.enabled||state.period!==period||report?.period!==period||!state.revision||report.revision!==state.revision)return;
   try{
    const prior=JSON.parse(report.body);
    if(Array.isArray(prior))snapshots.set(period,prior);
   }catch{/* A damaged earlier snapshot must not prevent the current report opening. */}
  });
 }
 const months=[],totals=[];
 for(const period of [...previous,item.period]){
  const q=quarterFor(period).q,source=snapshots.get(period);
  const labels=usesMonthlyMean(item.family)?monthlyLabels(quarterLabels(q)):quarterLabels(q),rates=source?.find(b=>b.type==='bars')?.rows||[];
  const get=label=>rates.find(r=>r.label===label)?.value;
  const point=(label,value)=>({label,value:percent(value)?value:null,display:rate(percent(value)?value:null)});
  for(const m of labels.slice(0,3))months.push(point(m,get(m)));
  totals.push(point(q+'º trimestre',get(labels[3])));
 }
 const figures=quarterFigures(item,months.map(r=>r.value),totals.map(r=>r.value));
 const period=months.slice(-3),prior=months.slice(-6,-3);
 const compare=[];
 if(prior.length){
  const common=period.flatMap((m,i)=>percent(m.value)&&percent(prior[i].value)?[[prior[i],m]]:[]);
  if(common.length){
   const [from,to]=common.reduce((best,pair)=>Math.abs(pair[1].value-pair[0].value)>Math.abs(best[1].value-best[0].value)?pair:best);
   compare.push('Comparando meses da mesma posição no trimestre, de '+monthName(from.label)+' ('+from.display+') a '+monthName(to.label)+' ('+to.display+'), '+change(from.value,to.value)+'.');
  }
 }
 // The selected quarter's evidence remains the basis of its existing questions.
 const current=blocks.filter(b=>b.type==='table'||b.type==='p'&&/^Resultados provisórios/i.test(b.text));
 return {figures:[{type:'title',text:item.title},...figures,...current,
  p('Fonte · Medições publicadas pelo SAHMT. Os meses sem medição não entram nos cálculos.')],compare:compare.join(' ')};
}

function quarterlyAnalysis(item,blocks){
 const rows=blocks.find(b=>b.type==='bars')?.rows||[];
 const monthly=usesMonthlyMean(item)||rows.some(r=>r.label==='Média mensal');
 const labels=monthly?cycleValueLabels(item):quarterLabels(item.q),monthCount=monthly?cycleMonthRange(item).length:3;
 const values=labels.map(name=>rows.find(r=>r.label===name)?.value);
 const months=values.slice(0,monthCount).map((value,i)=>({name:monthName(labels[i]),value})).filter(m=>percent(m.value));
 const total=values[monthCount],prior=values[monthCount+1],periodName=item.cadence==='semiannual'?'semestre':item.cadence==='annual'?'ano':'trimestre';
 const provisional=blocks.some(b=>b.type==='p'&&/^Resultados provisórios/i.test(b.text));
 const target=goal(item),known=percent(item.target)&&item.direction;
 const adopted=item.family==='qmentum'&&item.id!=='fasting'?dashboardGoal(item.id):null;
 const institutional=adopted&&{direction:adopted.direction,inclusive:adopted.targetInclusive!==false,target:Number((adopted.target*100).toFixed(6))};
 const distinct=institutional&&goal(institutional)!==target;
 const gap=(value,ref=item)=>(ref.direction==='lower'?1:-1)*(value-ref.target);
 const outside=(value,ref=item)=>percent(value)&&known&&(gap(value,ref)>0||(!ref.inclusive&&gap(value,ref)===0));
 const worse=months.filter(m=>outside(m.value));
 const unmet=distinct?months.filter(m=>outside(m.value,institutional)):[];
 const first=months[0],last=months.at(-1);
 const detailed=item.family==='qmentum'||monthly;
 const comparison=[];
 if(months.length>1)comparison.push('De '+first.name+' a '+last.name+', '+change(first.value,last.value)+' ('+rate(first.value)+' para '+rate(last.value)+').');
 else comparison.push('Faltam medições mensais para comparar a evolução dentro do período.');
 if(percent(total)&&percent(prior))comparison.push('Em relação à '+(monthly?labels.at(-1).toLocaleLowerCase('pt-BR'):'período anterior')+' ('+rate(prior)+'), '+change(prior,total)+'.');
 else if(!detailed)comparison.push(monthly?'Ainda não há média mensal anterior para comparar.':'Ainda não há dois períodos com resultados consolidados comparáveis.');
 const result=percent(total)?(monthly?(item.cadence==='quarterly'?'Média mensal do trimestre de ':'Média do período de '):'')+rate(total):months.length?months.map(m=>m.name+' '+rate(m.value)).join(', ')+'. Sem consolidado do período.':'Sem medição no período.';
 if(detailed&&known&&months.length>0){
  const sorted=[...months].sort((a,b)=>gap(b.value)-gap(a.value));
  const peak=sorted[0];
  if(sorted.length>1&&peak.value!==sorted.at(-1).value){
   const names=months.filter(m=>m.value===peak.value).map(m=>m.name);
   comparison.push('O valor menos favorável foi '+rate(peak.value)+' em '+names.join(' e ')+'.');
  }
  comparison.push(worse.length?'A referência de '+target+' não foi atendida em '+worse.map(m=>m.name+' ('+rate(m.value)+')').join(', ')+'.':
    'Os valores registrados estão dentro da referência de '+target+'.');
  if(distinct)comparison.push(unmet.length?'A meta institucional de '+goal(institutional)+' não foi atingida em '+unmet.map(m=>m.name).join(', ')+'.':
    'Todos os meses com medição atendem à meta institucional de '+goal(institutional)+'.');
  if(provisional)comparison.push('A leitura é provisória até a validação dos registros.');
 }
 const problems=[];
 const institutionalSignal=distinct&&(unmet.length||outside(total,institutional));
 const signal=worse.length||outside(total)||institutionalSignal;
 const worsening=known&&months.length>1&&gap(last.value)>gap(first.value);
 const previousWorse=known&&percent(total)&&percent(prior)&&gap(total)>gap(prior);
 if(signal||worsening||previousWorse){
  const issue=institutionalSignal?'Meta institucional de '+goal(institutional)+' não atingida '+(unmet.length?'em '+unmet.map(m=>m.name).join(', '):'no consolidado'):
    worse.length?'Taxa fora da referência de '+target+' em '+worse.map(m=>m.name).join(', '):
    outside(total)?(monthly?'Média mensal fora da referência':'Consolidado fora da referência'):previousWorse?'Variação desfavorável entre os períodos':'Variação desfavorável entre '+first.name+' e '+last.name;
  problems.push(problem(issue,'O volume, o perfil dos casos ou a forma de registro podem ter mudado entre os meses.',
    probes[item.id]||'O que mudou no processo nos períodos em que o resultado foi menos favorável?'));
 }
 if(months.length<monthCount||!percent(total)||provisional||!known){
  const missing=labels.slice(0,monthCount).filter((_,i)=>!percent(values[i])).map(monthName);
  const issue=missing.length?'Faltam medições em '+missing.join(' e '):provisional?'Resultado provisório que precisa de validação':
    !percent(total)?(monthly?'A média do período depende de todos os lançamentos mensais':'Falta o consolidado do período'):'Falta definir a meta';
  problems.push(problem(issue,missing.length?'Pode ter faltado o registro ou pode não ter havido casos elegíveis.':
   !known&&percent(total)&&!provisional?'A referência pode ainda não ter sido pactuada.':
   'Pode haver pendências de conferência dos registros ou dos critérios de inclusão.',
   missing.length?'Houve casos elegíveis nos meses sem medição?':
   (!signal&&!worsening&&!previousWorse&&probes[item.id])||'A equipe conferiu os registros e a base de cálculo de todos os meses do período?'));
 }
 const criterion=institutionalSignal?'A prioridade é verificar os desvios da meta institucional e se eles se repetem entre os meses.':signal?'A prioridade considera quantos meses tiveram desvio e a distância até a referência de '+target+'.':
   worsening||previousWorse?'A tendência desfavorável merece investigação, mesmo quando a meta ainda é atendida.':
   problems.length?'A prioridade é a qualidade das informações. Sem uma base comparável, uma variação isolada pode levar a uma conclusão errada.':
   (monthly?'Os meses do período e a média mensal':'Os meses e o consolidado')+' estão dentro da referência, sem piora entre o início e o fim da série. Não foi identificado problema que justifique um plano de ação neste ciclo.';
 return {name:item.title,period:item.label,target:distinct?goal(institutional)+' (SAHMT) · '+target+' (referência da análise e das questões)':target,result:(provisional?'Provisório · ':'')+result,comparison:comparison.join(' '),criterion,problems};
}

function phaseOneAction(row){
 const cycle=row.masterCycle;
 if(!cycle?.personalPrompt)return [];
 return [{type:'action-one',title:'Conscientização da equipe e compromisso pessoal com as melhorias',
   text:cycle.closedAt
    ?cycle.actionOne+' A gestão acompanhará os compromissos na Fase II e verificará os resultados nas próximas medições.'
    :'Cada participante analisa os resultados, responde às questões e registra como pretende contribuir para a melhoria dos pontos prioritários. A gestão acompanhará as propostas na Fase II.'}];
}

export async function criticalReview({fk,plans,row,blocks}){
 const quarter=row.quality?reportPeriod(row.period):quarterFor(row.period);
 const {evidence,reading}=splitEvidence(blocks);
 const quality=quarter&&row.quality;
 const mandatory=quarter?.family==='qmentum';
 const baseline=mandatory?quarterlyAnalysis(quarter,evidence):null;
 const review=quality?{...quality,name:quarter.title,period:quarter.label,...(baseline?{
  target:baseline.target,result:baseline.result,comparison:[baseline.comparison,quality.comparison].filter(Boolean).join(' '),
  problems:quality.problems.length?quality.problems:baseline.problems
 }:{})}:baseline||(quarter?quarterlyAnalysis(quarter,evidence):await surveyAnalysis(fk,plans,row,evidence));
 const detailed=mandatory||(!quality&&usesMonthlyMean(quarter));
 const history=detailed&&quarter.cadence==='quarterly'?await quarterHistory(fk,quarter,evidence):null;
 const {name,period,target,result,comparison,criterion,problems}=review;
 const effect=await previousEffect(fk,row.period);
 const cumulative=[];
 if(quality&&!mandatory&&quarter.cadence==='quarterly'&&quarter.q>1){
  const earlier=Array.from({length:quarter.q-1},(_,i)=>quarterKey(quarter.year,i+1,quarter.id));
  const docs=await fk.getMany(earlier.flatMap(id=>[['functionalSatisfaction',id],['functionalSatisfactionReports',id]]),['period','revision','enabled','body']);
  earlier.forEach((id,i)=>{
   const state=docs[2*i],report=docs[2*i+1];
   if(!state?.enabled||state.period!==id||report?.period!==id||!state.revision||report.revision!==state.revision)return;
   const charts=JSON.parse(report.body).filter(b=>b.type==='bars'&&!b.text?.startsWith('Comparativo · '));
   if(charts.length)cumulative.push(heading((i+1)+'º trimestre de '+quarter.year),...charts);
  });
  if(cumulative.length)cumulative.push(heading(quarter.label));
 }
 const sections=[...cumulative,...(history?.figures||evidence),heading('Análise crítica','analysis'),
  {type:'table',layout:'identity',rows:[['Indicador',name],['Meta',target],['Período analisado',period],
    ['Resultado',result],['Equipe de análise','Efetivos, residentes e substitutos do SAHMT']]},
  label('Análise do item'),...reading];
 if(row.masterCycle?.diagnosis){
  const diagnosis=row.masterCycle.diagnosis;
  // Older cycles already explain the extrema and the reference. Keep their
  // indicator-specific observations, without repeating the whole table.
  const specific=quarter?.family==='qmentum'?diagnosis.split(/(?<=[.!?])\s+/).filter(s=>!/^(O resultado menos favorável|O mais favorável|Entre as taxas disponíveis|Os três meses têm taxas registradas|A leitura é provisória|O consolidado do trimestre ainda depende)/i.test(s)).join(' '):diagnosis;
  if(specific)sections.push(p(specific));
 }
 sections.push(p([comparison,history?.compare].filter(Boolean).join(' ')),label('Verificação de eficácia das ações implantadas'),...(quality?.efficacy?[p(quality.efficacy),p('Histórico do SAHMT · '+effect)]:[p(effect)]),
  label('Identificação do problema'),p(criterion));
 if(quality&&!mandatory&&!problems.length)return sections;
 if(!problems.length)return sections.concat(label('Identificação das causas'),p('Sem desvio identificado que exija investigação.'),
   label('Priorização das causas'),p('Não há causas a priorizar neste período.'),
   label('Plano de ação'),...phaseOneAction(row),
   p('Manter o acompanhamento nas próximas medições. Não há indicação de ação corretiva adicional.'));
 for(const [i,issue] of problems.entries())sections.push(p((i+1)+'. '+issue.name));
 const rank=problems.length>1?'O primeiro item merece atenção pela frequência ou pelo impacto do resultado. ':'';
 const priority=quarter&&problems[0].name.startsWith('Faltam medições')?
  'A primeira hipótese a verificar é uma lacuna de registro. Sem confirmar se houve casos elegíveis, não podemos interpretar os meses em branco.':
  'Para avaliar a hipótese sobre “'+problems[0].name+'”, comece por esta pergunta. '+problems[0].check;
 sections.push(label('Identificação das causas'),
  {type:'table',layout:'causes',rows:[['Problema ou oportunidade','Possíveis causas para discutir em equipe','O que conferir'],
    ...problems.map(v=>[v.name,v.process,v.check])]},
  label('Priorização das causas'),
  p(quality?.priority?quality.priority:detailed?'Começar por “'+problems[0].name+'”. '+(/^(Taxa fora|Meta institucional)/.test(problems[0].name)?
    'Conferir primeiro os meses com maior desvio e verificar se o mesmo fator se repetiu.':
    'Conferir a consistência dos registros antes de atribuir a variação a uma mudança no processo avaliado.'):
    rank+priority+' A equipe ainda precisa confirmar as causas. Dê prioridade à que explicar mais ocorrências ou tiver maior impacto.'),
  label('Plano de ação'),
  ...phaseOneAction(row),
  ...(quality?.problems.length&&!row.masterCycle?.closedAt?[label('Propostas para avaliação após a participação da equipe'),...problems.map((issue,i)=>p((i+1)+'. '+issue.action))]:[]),
  ...(mandatory&&!quality?.problems.length&&!row.releasedAt&&!row.masterCycle?.closedAt?[
    label('Propostas para avaliação após a participação da equipe'),
    ...problems.map((issue,i)=>p((i+1)+'. Revisar com a equipe os registros referentes a “'+issue.name+'”. '+issue.check)),
    p('Registrar o que foi confirmado, definir quem vai acompanhar a mudança e comparar o próximo trimestre com os mesmos critérios.')
  ]:[]),
  ...(!mandatory&&detailed&&!row.releasedAt&&!row.masterCycle?.closedAt?[p('Revisar os registros do período com a equipe. '+problems[0].check+' Registrar as conclusões e comparar os próximos resultados.')]:[]),
  p(row.releasedAt?'A gestão já liberou o resultado das ações. Consulte a Fase II.':row.masterCycle?.closedAt?'A gestão encerrou as contribuições. As ações e a avaliação de eficácia serão apresentadas na Fase II.':'Depois das contribuições, a gestão avaliará as causas e definirá as ações com responsáveis, prazos e evidências. A Fase II apresentará os resultados após a liberação.'));
 return sections;
}
