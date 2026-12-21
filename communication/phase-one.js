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
export const phaseActivity=id=>phaseOneActivities.find(item=>item.id===id);
export const isPhaseOne=a=>a?.kind==='SURVEY'&&Boolean(phaseActivity(a.id));
export const reportsFor=id=>id===phaseOneBundle?phaseOneReports:phaseOneReports.filter(r=>r.id===id);
