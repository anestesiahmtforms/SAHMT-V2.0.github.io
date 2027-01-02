import {MANAGEMENT_AREA_SEED} from './management-seed.js';
import {isValidDateKey, localDateKey} from './schedule-date.js';

export const programSections = [
  ['identity','Identidade da Gestão','#E7EDF4','#405E79','professional'],
  ['annual','Planejamento Anual','#DCEBFC','#24558C','calendar'],
  ['action','Plano de Ações','#DDF1E4','#287443','records'],
  ['routine','Rotinas e Atividades','#DDF2F1','#217B7D','calendar'],
  ['indicator','Indicadores e Metas','#E8E2F8','#69449A','indicators'],
  ['risk','Riscos e Melhorias','#FCEBD6','#A66B24','results'],
  ['documents','Documentos e Evidências','#FFF2CE','#92701B','records'],
  ['meeting','Reuniões e Atas','#F6E3EF','#98547D','groups'],
  ['report','Relatórios de Gestão','#E1EAF7','#456A99','performance'],
  ['assessment','Avaliação da Gestão','#DCEFE5','#307653','professional']
];
const themes = {
  'area-gestao-de-documentos':['Manter a documentação institucional vigente.','Atualizar os documentos prioritários vencidos','% de documentos vigentes',6],
  'area-coordenacao-administrativa':['Acompanhar as decisões da gestão.','Resolver as pendências das reuniões de gestão','% de decisões cumpridas no prazo',4],
  'area-gestao-operacional':["1. Acompanhar e analisar semestralmente os atrasos, as ausências e as substituições por motivos de saúde, pessoais, de gestão ou de férias.\n\n2. Acompanhar e analisar semestralmente o número de cirurgias suspensas pela Anestesiologia, identificar as principais causas e propor ações.\n\n3. Analisar os resultados da pesquisa anual de clima organizacional e propor ações de melhoria.\n\n4. Analisar os resultados da avaliação de estresse e fadiga da equipe e propor ações de melhoria.\n\n5. Analisar os plantões e propor ajustes para melhorar a qualidade e a segurança assistencial.\n\n6. Acompanhar a escala diária e organizar a distribuição da equipe.\n\n7. Acompanhar diariamente o Bate Mapa e propor melhorias para a segurança dos pacientes.\n\n8. Realizar anualmente uma pesquisa de clima organizacional com os stakeholders.",'Analisar as causas de atrasos e ausências da equipe de anestesia e propor melhorias','% de efetivos escalados com atraso registrado por dia',5],
  'area-coordenacao-clinica':['Acompanhar a revisão dos protocolos clínicos.','Atualizar um protocolo prioritário com a equipe','% de protocolos revisados no prazo',6],
  'area-gestao-da-qualidade':['Acompanhar as melhorias identificadas nas auditorias.','Resolver a principal pendência de uma auditoria','% de pendências de auditoria resolvidas',6],
  'area-gestao-das-areas-assistenciais-extra-bloco':['Acompanhar as rotinas assistenciais fora do bloco.','Corrigir a falha mais frequente no checklist dos setores','% de checklists completos',5],
  'area-gestao-de-conduta-etica':['Orientar a equipe sobre a conduta institucional.','Divulgar o Código de Conduta à equipe','% da equipe com ciência registrada',4],
  'area-gestao-de-equipamentos':['Acompanhar a manutenção dos equipamentos.','Regularizar as pendências de manutenção preventiva','% de preventivas realizadas no prazo',5],
  'area-gestao-de-pessoas':['Manter atualizado o cadastro profissional da equipe.','Completar os cadastros profissionais pendentes','% de cadastros completos',4],
  'area-gestao-de-prontuario':['Acompanhar a qualidade dos registros auditados.','Corrigir a omissão mais comum nos registros auditados','% de prontuários auditados completos',6],
  'area-gestao-do-ambulatorio-pre-anestesico':['Acompanhar o comparecimento às consultas pré-anestésicas.','Melhorar a confirmação das consultas','% de faltas às consultas',5],
  'area-gestao-financeira':['Acompanhar o exercício orçamentário.','Rever a principal despesa acima do previsto','Desvio entre despesa realizada e orçada (%)',4]
};
export const programTheme = id => themes[id];
export const today = () => localDateKey();
export const programYears = () => [2026,2027,2028,2029,2030];
export function initialPeriod(date = today()) {
  const years=programYears();
  return {year:Math.min(years.at(-1),Math.max(years[0],Number(date.slice(0,4))))};
}
// A entrega anual existente permanece em S2. A partir de 2027 cada grupo usa os dois períodos.
export const semesterYear=year=>Number(year)>=2027;
export const semiannual=(id,year)=>Object.hasOwn(themes,id)&&semesterYear(year);
export const currentHalf=(date=today())=>Number(date.slice(5,7))<=6?1:2;
export const opinionField=(id,year,half)=>semiannual(id,year)?'opinionS'+half:'opinion';
export const periodKey = (year,half=2) => year+(semesterYear(year)&&half===1?'-S1':'-S2');
export const previousDeliveryPath = (id,year) => deliveryPath(id,year+'-S1');
export const deadline = (year,half=2) => year+(semesterYear(year)&&half===1?'-06-30':'-12-31');
export const inYear = (date,year) => isValidDateKey(date) && date.startsWith(year+'-');
export const meetingMonth = id => themes[id][3]+6;
export const meetingKey = (id,year) => year+'-'+meetingMonth(id);
export const meetingAreas = id => MANAGEMENT_AREA_SEED.filter(a=>meetingMonth(a.id)===meetingMonth(id));
export const dateLabel = value => isValidDateKey(value)?value.split('-').reverse().join('/'):'';
export const meetingLabel = (id,year,meeting) => dateLabel(meeting?.date) || new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(Date.UTC(year,meetingMonth(id)-1,1)))+' (proposta)';
export const statusOf = (row,date=today()) => !row?.title?'Sem planejamento':row.status!=='Concluída' && row.due<date?'Em atraso':row.status;
export const publicRestricted = id => ['area-gestao-financeira','area-gestao-de-conduta-etica','area-gestao-de-pessoas','area-gestao-de-prontuario'].includes(id);
export function programAccess(area, profile, uid, assignedOnly=false) {
  const p=profile?.permissions||{};
  const coord=profile?.role==='administrador_app'||p.admin===true||(profile?.role==='coordenador' && p.managementManage===true);
  const manager=area?.managerUids?.includes(uid)===true;
  if(assignedOnly)return {coord:false,read:manager,write:manager};
  const member=area?.memberUids?.includes(uid)===true;
  const finance=area?.id==='area-gestao-financeira';
  const write=coord||manager||(finance&&(p.financeManage||p.financeWrite))||(area?.id==='area-gestao-da-qualidade'&&p.qualityManage);
  return {coord, write:!!write, read:!!(write||member||(finance&&p.financeRead))};
}
export function numberOrNull(value) {
  if(value==null || String(value).trim()==='')return null;
  const n=Number(value);
  if(!Number.isFinite(n))throw Error('Confira o valor informado.');
  return n;
}
export function combinedRate(rows,indicator) {
  const samples=rows.filter(row=>indicator && row?.measuredFor===indicator && Number.isFinite(row.num) && Number.isFinite(row.den) && row.den>0);
  if(!samples.length)return null;
  return 100*samples.reduce((v,r)=>v+r.num,0)/samples.reduce((v,r)=>v+r.den,0);
}
export const rateLabel = rate => rate===null?'Sem dados':rate.toLocaleString('pt-BR',{maximumFractionDigits:2})+'%';
export const safeLink = value => {
  if(!value)return '';
  try {const url=new URL(value);if(url.protocol==='https:'&&!url.username&&!url.password)return url.href;}catch{}
  throw Error('Use um link HTTPS válido.');
};

export const yearPath=(id,year)=>'managementAreas/'+id+'/programYears/'+year;
export const deliveryPath=(id,key)=>'managementAreas/'+id+'/programDeliveries/'+key;
export const agendaPath=key=>'managementProgramMeetings/'+key;

// A prioridade e a entrega são registros distintos do mesmo exercício.
export function annualProgress(annual,row,date=today()){
  if(!row.title?.trim())return annual.priority?.trim()?'Em planejamento':'Não iniciado';
  if(row.status==='Concluída')return 'Concluído';
  if(row.due && row.due<date)return 'Em atraso';
  return row.status==='Em andamento'?'Em andamento':'Planejado';
}

export function sectionProgress(id,area,annual,row,meeting,date=today()){
  const filled=value=>!!value?.trim();
  const action=annualProgress({},row,date);
  switch(id){
    case 'identity':return area.managerUids?.length?'Com gestor':'Sem gestor';
    case 'annual':return filled(annual.priority)?'Prioridade definida':'Sem prioridade';
    case 'action':return action;
    case 'routine':return row.quarterResult||row.quarterNum!=null?'Com registro':row.due?'Prazo definido':'Sem prazo';
    case 'indicator':return !filled(annual.indicator)?'Sem indicador':filled(annual.target)?'Meta definida':'Sem meta';
    case 'risk':return filled(row.risk)?'Registrado':'Sem registro';
    case 'documents':return filled(row.evidence)?'Com evidência':'Sem evidência';
    case 'meeting':return row.minuteDate&&filled(row.minuteDecision)&&filled(row.minuteOwner)?'Com ata':meeting.date?'Agendada':'Data proposta';
    case 'report':return !row.title?'Sem ação':row.status==='Concluída'?'Final':'Parcial';
    case 'assessment':return filled(annual.opinion)?'Com parecer':'Sem parecer';
  }
}
