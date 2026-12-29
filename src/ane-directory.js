import {governancePanels,governancePanelFolders} from './governance-navigation.js';
import {readingLibrary} from './ane-library.js';
import {QMENTUM_INDICATORS} from './qmentum-catalog.js';
import {operationalFolders,operationalRouteFolder} from './operational-folders.js';

export function aneDirectory({allowed:active,flags,resolve,go,external}){
 const entries=readingLibrary(active);
 const allowed=key=>!!key&&active(key);
 function add(key,title,group,terms='',folder=operationalRouteFolder(key)||governancePanelFolders[key.split('/')[1]]){
  const off=folder&&!active(folder)||key==='functional/activities'&&!active('desempenho-atividades')||
    (key==='management-hub/results'||key==='management-hub/qualityIndicators'||key.startsWith('modulo/'))&&!active('indicadores');
  if(off)return;
  entries.push({key:key+'|'+title,title,group,terms,open:()=>go(key)});
 }
 function route(key,title,group,terms){
  const folder=operationalRouteFolder(key);
  if(!folder||allowed(folder))add(key,title,group,terms);
 }
 add('home','Home','SAHMT','início tela inicial');
 if(flags.team&&flags.management&&active('gestao')&&active('gestao/area-gestao-de-documentos'))
  add('management','Documentos administrativos','Gestão · Acesso restrito','documentos privados acesso restrito');
 if(external){
  if(flags.management)route('management','Grupos de gestão','Gestão');
  if(flags.training)route('training','Treinamentos','Gestão','educação continuada documentos protocolos');
  return entries;
 }
 for(const [key,title,terms] of [
  ['checklist','Checklist','arsenal arsenais manutenção equipamentos conferência cal sodada'],
  ['schedule','Escala diária','agenda plantão turnos liberação'],
  ['labels','Etiquetas','etiqueta particular convênio plantão consulta complementação'],
  ['occurrences','Registros e análises de ocorrências','ocorrência incidente evento notificação não conformidade dilema ético'],
  ['communications','Mensagens recebidas','comunicação avisos caixa de entrada']
 ])if(flags[key])route(key,title,'Operação',terms);
 if(!flags.hub)return entries;
 add('management-hub','Governança','SAHMT','gestão');
 if(flags.functional&&allowed('funcional')){
  route('functional','Funcional','Governança','desempenho final dados funcionais avaliação');
  if(flags.scores&&active('desempenho-atividades'))add('functional/activities','Desempenho em atividades','Funcional','classificação ranking pontuação pontos histórico');
 }
 if(flags.management)route('management','Grupos de gestão','Governança','gestor planejamento');
 if(flags.admin)add('fi-control','Central Administrativa','Governança','pessoas administrar');
 if(flags.cards)add('community-cards','Cartões e homenagens','Comunicação','aniversário elogios');
 const hub=(panel,terms)=>{
  const folder=governancePanelFolders[panel];
  if((!folder||allowed(folder))&&governancePanels[panel])
   add('management-hub/'+panel,governancePanels[panel].title,'Governança',terms);
 };
 if(flags.communication)hub('communication','mensagem banner avisos');
 if(allowed('indicadores')){
  hub('results','painel indicadores resultados');
  for(const [key,title,terms] of [
   ['modulo/satisfacao-cliente','Pesquisa de satisfação do cliente','qualidade assistencial paciente semestre'],
   ['modulo/indicadores-pessoas','Indicadores da gestão administrativa','gestão pessoas perfil epidemiológico clima estresse fadiga']
  ])if(resolve(key))route(key,title,'Indicadores',terms);
  if(flags.qmentum)route('qmentum','Indicadores obrigatórios','Indicadores','análise trimestral');
  else if(flags.quarters)route('qmentum-team','Indicadores obrigatórios','Indicadores','análise trimestral');
  if(allowed('indicadores/satisfacao-cliente')&&resolve('modulo/satisfacao-cliente'))hub('qualityIndicators','indicadores qualidade assistencial');
 }
 // Only catalogue labels. A reference without its own URL names the destination explicitly.
 const link=(folder,title,destination,group,terms)=>{
  if(!allowed(folder)||entries.some(r=>!r.text&&r.title.toLowerCase()===title.toLowerCase()))return;
  add(destination,title,'Abrir em '+group,terms,folder);
 };
 if(allowed('indicadores')){
  const mandatory=flags.qmentum?'qmentum':flags.quarters?'qmentum-team':null;
  if(mandatory)for(const {id,name} of QMENTUM_INDICATORS)
   link(operationalRouteFolder(mandatory),name,mandatory,'Indicadores obrigatórios','indicador '+id);
  if(flags.quarters||flags.review){
   for(const item of governancePanels.strategicIndicators.items)
    link('registros/estrategicos',item.label,'management-hub/results','Painel de indicadores','planejamento estratégico indicador');
   for(const [folder,title] of Object.entries(operationalFolders))if(folder.startsWith('registros/rops/'))
    link(folder,title,'management-hub/results','Painel de indicadores','rops práticas organizacionais segurança');
  }
  if(resolve('modulo/satisfacao-cliente')&&allowed('indicadores/satisfacao-cliente'))
   for(const item of governancePanels.qualityIndicators.items)if(item.panel&&(flags.team||item.access==='satisfactionResults'))
    link(governancePanelFolders[item.panel],item.label,'management-hub/qualityIndicators','Qualidade assistencial','indicador segurança');
 }
 if(flags.review&&flags.team){
  for(const [folder,title] of Object.entries(operationalFolders)){
   if(folder.startsWith('gestao/')&&flags.management)link(folder,title,'management','Grupos de gestão','área planejamento gestão');
   if(folder.startsWith('indicadores/gestao-pessoas/')&&resolve('modulo/indicadores-pessoas'))
    link(folder,title,'modulo/indicadores-pessoas','Gestão administrativa','indicadores pessoas');
  }
 }
 if(flags.occurrences&&allowed('registros/ocorrencias'))
  link('registros/ocorrencias/analises','Análise de ocorrências','occurrences','Ocorrências','incidentes assistenciais notificações não conformidades dilema ético');
 if(allowed('consultas')){
  hub('surveys','pesquisas atividades ferramentas');hub('enquetes','questionários pesquisas');
  if(flags.tools&&allowed('consultas/pesquisas')){
   hub('tools','ferramentas anestesia');
   for(const {panel,label} of governancePanels.tools.items)
    if(allowed(governancePanelFolders[panel]))add('management-hub/'+panel,label,'Ferramentas',panel==='neuroaxis'?'neuroeixo anticoagulação':panel==='frail'?'fragilidade':'anestesia');
  }
  if(flags.vacations)hub('vacations2027','férias');
  if(flags.yearEnd)route('year-end-schedule','Escala de final de ano','Escalas','natal réveillon');
  for(const {panel,label,progress} of governancePanels.enquetes.items){
   if(!progress||!allowed(governancePanelFolders[panel]))continue;
   if(['climate','stress'].includes(progress)&&(!flags.climate||!allowed('consultas/pesquisas')))continue;
   if(progress==='vaccination'&&!allowed('consultas/biosseguranca'))continue;
   if(flags.participant||progress==='professional'&&flags.vacations)
    add('management-hub/'+panel,label,'Pesquisas e cadastros',progress==='vaccination'?'vacina vacinação imunização':'pesquisa');
  }
 }
 return entries;
}