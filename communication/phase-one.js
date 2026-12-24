// Published editions only. These obligations refer to the result receipt, not to survey submission.
export const phaseOneBundle='phase1-all-2026-1';
export const phaseOneReports=Object.freeze([
  ['epidemiological','Perfil Epidemiológico'],
  ['climate','Clima Organizacional'],
  ['stress','Estresse e Fadiga'],
  ['client','Satisfação do Cliente']
].map(([key,label])=>{
  const client=key==='client',cycle=client?'2026-1':'2026';
  return Object.freeze({
    id:'phase1-'+key+'-'+cycle,cycle,period:client?cycle:'pessoas-'+cycle+'-'+key,
    module:client?'satisfacao-cliente':'indicadores-pessoas',key:client?'1':key,
    folder:client?'indicadores/satisfacao-cliente':'indicadores/gestao-pessoas/'+key,
    label:label+(client?' · 1º semestre de 2026':' · 2026')
  });
}));
export const phaseOneActivities=Object.freeze([
  {kind:'SURVEY',id:phaseOneBundle,cycle:'2026-1',title:'Fase I · Ciência das quatro pesquisas · 2026'},
  ...phaseOneReports.map(({id,cycle,label})=>({kind:'SURVEY',id,cycle,title:'Fase I · '+label}))
].map(Object.freeze));

// Append new codes at the end. A sent invitation must retain its exact set of
// reports even if another indicator opens later or the display order changes.
export const phaseFamilies=Object.freeze({qmentum:'Indicadores Obrigatórios',strategy:'Planejamento Estratégico',rops:'ROPs'});
const roster={
 qmentum:[...Array.from({length:18},(_,i)=>'QM'+String(i+1).padStart(2,'0')),'fasting'],
 strategy:['strategic-controle-de-narcoticos',
   'strategic-abreviaturas-perigosas',
   'strategic-transferencia-de-informacao',
   'strategic-seguranca-cirurgica',
   'strategic-protocolo-de-identificacao',
   'strategic-sbar-anestesico',
   'strategic-educacao-continuada',
   'strategic-reunioes-clinicas',
   'strategic-absenteismo-dos-clientes',
   'strategic-encaixe-no-ambulatorio',
   'strategic-retorno-no-ambulatorio',
   'strategic-ocupacao-das-agendas',
   'strategic-politica-de-comunicacao',
   'strategic-reunioes-com-faturamento',
   'strategic-eventos-da-anestesiologia',
   'strategic-reunioes-administrativas',
   'strategic-faturamento',
   'strategic-eventos-sociais',
   'strategic-satisfacao-dos-clientes',
   'strategic-auditoria-consulta-pre-anestesica',
   'strategic-recomendacoes-qmentum'],
 rops:['responsabilizacao-qualidade',
   'gestao-incidentes',
   'relatorios-trimestrais',
   'divulgacao-incidentes',
   'identificacao-paciente',
   'abreviacoes-perigosas',
   'conciliacao-prioridade',
   'conciliacao-internados',
   'conciliacao-ambulatorio',
   'cirurgia-segura',
   'transferencia-informacoes',
   'eletrolitos-concentrados',
   'alta-vigilancia',
   'bomba-de-infusao',
   'narcoticos',
   'manutencao-preventiva',
   'capacitacao-seguranca',
   'violencia-trabalho',
   'plano-seguranca',
   'aderencia-higiene',
   'capacitacao-higiene',
   'profilaxia-tev']
};
const areas=['cultura','cultura','cultura','cultura','comunicacao','comunicacao','comunicacao','comunicacao','comunicacao','comunicacao','comunicacao','medicamentos','medicamentos','medicamentos','medicamentos','forca-de-trabalho','forca-de-trabalho','forca-de-trabalho','forca-de-trabalho','controle-de-infeccao','controle-de-infeccao','avaliacao-de-riscos'];
export function quarterPhase(id){
  const match=typeof id==='string'&&/^phase1-(qmentum|strategy|rops)-(20\d\d)-([1-4])-([1-9a-f][0-9a-f]{0,5})$/.exec(id);
  if(!match)return null;
  const [,family,year,q,bits]=match,mask=parseInt(bits,16),codes=roster[family];
  if(+year<2026||mask>=2**codes.length)return null;
  const cycle=year+'-'+q;
  const reports=codes.flatMap((code,i)=>{
    if(!(mask&(1<<i)))return [];
    const period='tri-'+cycle+'-'+code;
    const folder=family==='qmentum'?'registros/qmentum':family==='strategy'?'registros/estrategicos/'+code:
      'registros/rops/'+areas[i]+'/'+code;
    return [{id:period,period,folder,code}];
  });
  const title='Fase I · '+phaseFamilies[family]+' · '+q+'º trimestre de '+year+' · '+reports.length+(reports.length===1?' indicador':' indicadores');
  return {family,year:+year,q:+q,reports,activity:{kind:'SURVEY',id,cycle,title}};
}
export function quarterInvitation(family,year,q,periods){
  if(!Object.hasOwn(roster,family))return null;
  const prefix='tri-'+year+'-'+q+'-';
  const mask=roster[family].reduce((n,code,i)=>periods.has(prefix+code)?n|(1<<i):n,0);
  return quarterPhase('phase1-'+family+'-'+year+'-'+q+'-'+mask.toString(16))?.activity||null;
}
export const phaseActivity=id=>phaseOneActivities.find(item=>item.id===id)||quarterPhase(id)?.activity;
export const isPhaseOne=a=>a?.kind==='SURVEY'&&Boolean(phaseActivity(a.id));
export const reportsFor=id=>id===phaseOneBundle?phaseOneReports:quarterPhase(id)?.reports||phaseOneReports.filter(r=>r.id===id);
