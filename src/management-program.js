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
  'area-gestao-operacional':['Melhorar a organização do fluxo cirúrgico.','Reduzir a principal causa de atraso no início das cirurgias','% de primeiras cirurgias iniciadas no horário',5],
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
export function initialPeriod(date = today()) {
  return {year:Math.max(2027, Number(date.slice(0,4))), half:date < '2027' || date.slice(5,7) <= '06' ? 1 : 2};
}
export const periodKey = (year,half) => year+'-S'+half;
export const indicatorForPeriod = (annual,half,row) =>
  half===1 && annual.frequency==='YEARLY' && !row.indicatorException && row.measuredFor!==annual.indicator ? '' : annual.indicator;
export const deadline = (year,half) => year+(half===1?'-06-30':'-12-31');
export const inYear = (date,year) => isValidDateKey(date) && date.startsWith(year+'-');
export const meetingMonth = (id,half) => themes[id][3]+(half===2?6:0);
export const meetingKey = (id,year,half) => year+'-'+String(meetingMonth(id,half)).padStart(2,'0');
export const meetingAreas = (id,half) => MANAGEMENT_AREA_SEED.filter(a=>meetingMonth(a.id,half)===meetingMonth(id,half));
export const dateLabel = value => isValidDateKey(value)?value.split('-').reverse().join('/'):'';
export const meetingLabel = (id,year,half,meeting) => dateLabel(meeting?.date) || new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(Date.UTC(year,meetingMonth(id,half)-1,1)))+' (proposta)';
export const statusOf = (row,date=today()) => !row?.title?'Sem planejamento':row.status!=='Concluída' && row.due<date?'Em atraso':row.status;
export const publicRestricted = id => ['area-gestao-financeira','area-gestao-de-conduta-etica','area-gestao-de-pessoas','area-gestao-de-prontuario'].includes(id);
export function programAccess(area, profile, uid) {
  const p=profile?.permissions||{};
  const coord=profile?.role==='administrador_app'||p.admin===true||(profile?.role==='coordenador' && p.managementManage===true);
  const manager=area?.managerUids?.includes(uid)===true;
  const member=area?.memberUids?.includes(uid)===true;
  const finance=area?.id==='area-gestao-financeira';
  const write=coord||manager||(finance&&(p.financeManage||p.financeWrite))||(area?.id==='area-gestao-da-qualidade'&&p.qualityManage);
  return {coord, write:!!write, read:!!(write||member||(finance&&p.financeRead)||(!publicRestricted(area?.id)&&p.managementRead))};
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
