import {ropIndicatorAreas} from './rop-indicator-catalog.js';
import {QMENTUM_DISPLAY_TITLE} from './qmentum-catalog.js';
import {STRATEGIC_INDICATORS as strategicIndicators} from './strategic-indicator-catalog.js';

export {governanceIcon} from './governance-icons.js';
import {otherIndicators,otherIndicatorPeriodicity,qualityQuarterlyIndicatorIds} from './other-indicators.js';

const qualityQuarterlyIndicators=otherIndicators.filter(([id])=>qualityQuarterlyIndicatorIds.includes(id));
const remainingOtherIndicators=otherIndicators.filter(([id])=>!qualityQuarterlyIndicatorIds.includes(id));
const otherPeriodLabels={quarterly:'Trimestral · 4 ciclos ao ano',semiannual:'Semestral · 2 ciclos ao ano',annual:'Anual · 1 ciclo ao ano'};

export const governancePanels={
 home:{title:'Governança',icon:'groups',items:[
  {label:'PESQUISAS - SAHMT',icon:'practice',panel:'surveys',access:'surveys'},
  {label:'FUNCIONAL',icon:'identity',route:'functional',access:'functional'},
  {label:'PAINEL DE INDICADORES',icon:'results',panel:'results',access:'results'},
  {label:'Grupos de Gestão',icon:'groups',route:'management',access:'groups',className:'management-hub-button--wide'},
  {label:'CENTRAL DE COMUNICAÇÃO',icon:'message',panel:'communication',access:'communication',className:'management-hub-button--wide'},
  {label:'CENTRAL ADMINISTRATIVA E IA',icon:'control',route:'fi-control',access:'fiControl',className:'management-hub-button--wide'}
 ]},
 managementGroups:{title:'GRUPOS DE GESTÃO',icon:'groups',parent:'home',items:[
  {label:'MINHAS ÁREAS DE GESTÃO',icon:'groups',route:'management',access:'assignedGroups'},
  {label:'GESTÃO DE PESSOAS',icon:'groups',panel:'peopleManagement',access:'peopleManagement'}
 ]},
 peopleManagement:{title:'GESTÃO DE PESSOAS',icon:'groups',parent:'managementGroups',items:[
  {label:'DESEMPENHO FUNCIONAL',icon:'performance',route:'functional-evaluation',access:'peopleManagement'}
 ]},
 communication:{title:'CENTRAL DE COMUNICAÇÃO',icon:'surveys',parent:'home'},
 ropIndicators:{title:'Práticas Organizacionais (ROPs)',icon:'indicators',parent:'results',access:'records',
  items:ropIndicatorAreas.map(({id,title})=>({label:title,icon:'indicators',panel:'rop-area-'+id,access:'records'}))},
 ...Object.fromEntries(ropIndicatorAreas.flatMap(area=>[
  ['rop-area-'+area.id,{title:area.title,icon:'indicators',parent:'ropIndicators',access:'records',ropAreaId:area.id,
   items:area.items.map(([id,title])=>({label:title,icon:'indicators',panel:'rop-'+id,access:'records'}))}],
  ...area.items.map(([id,title])=>['rop-'+id,{title,icon:'indicators',parent:'rop-area-'+area.id,access:'records',ropId:id,area:area.title}])
 ])),
 otherIndicators:{title:'OUTROS INDICADORES - SAHMT',icon:'indicators',parent:'results',access:'clientSatisfaction',items:[
  ...remainingOtherIndicators.map(([panel,label,icon])=>({label,subtitle:otherPeriodLabels[otherIndicatorPeriodicity[panel]]||'Trimestral',icon,panel,access:'clientSatisfaction'}))
 ]},
 ...Object.fromEntries(remainingOtherIndicators.map(([panel,title,icon])=>[panel,{
  title,icon,parent:'otherIndicators',access:'clientSatisfaction',message:'Conteúdo a cadastrar.'
 }])),
 clientSatisfaction:{title:'PESQUISA DE SATISFAÇÃO DOS CLIENTES - SAHMT',icon:'surveys',parent:'otherIndicators',access:'clientSatisfaction',items:[
  {label:'PRIMEIRO SEMESTRE - 2026',icon:'calendar',panel:'clientSatisfaction2026',access:'clientSatisfaction'}
 ]},
 clientSatisfaction2026:{title:'PRIMEIRO SEMESTRE - 2026',icon:'results',parent:'clientSatisfaction',access:'clientSatisfaction'},
 strategicIndicators:{title:'Estratégia e Resultados',icon:'indicators',parent:'results',access:'records',
  items:strategicIndicators.map(({id,title})=>({label:title,icon:'indicators',panel:id,access:'records'}))},
 ...Object.fromEntries(strategicIndicators.map(({id,title})=>[id,{
  title,icon:'indicators',parent:'strategicIndicators',access:'records'
 }])),
results:{title:'Painel de Indicadores SAHMT',icon:'results',parent:'home',items:[
  {label:'Qualidade Assistencial',subtitle:'Experiência, resultados e melhoria',icon:'quality',panel:'qualityIndicators',access:'satisfactionResults'},
  {label:'Gestão Administrativa',subtitle:'Pessoas, processos e desenvolvimento',icon:'climate',panel:'administrativeIndicators',access:'peopleIndicators'},
  {label:QMENTUM_DISPLAY_TITLE,subtitle:'Obrigatórios · qualidade e segurança',icon:'essential',route:'qmentum',access:'qmentum',participantRoute:'qmentum-team'},
  {label:'Estratégia Institucional',subtitle:'Metas e resultados do planejamento',icon:'strategy',panel:'strategicIndicators',access:'records'},
  {label:'Práticas Organizacionais (ROPs)',subtitle:'Segurança e conformidade',icon:'practice',panel:'ropIndicators',access:'records'},
  {label:'OUTROS INDICADORES - SAHMT',subtitle:'Mapa de risco, relatórios e plano de segurança',icon:'portfolio',panel:'otherIndicators',access:'clientSatisfaction'}
 ]},
 qualityIndicators:{title:'Qualidade Assistencial',icon:'results',parent:'results',access:'satisfactionResults',items:[
  {label:'PESQUISA DE SATISFAÇÃO DO CLIENTE - SAHMT',icon:'surveys',route:'modulo/satisfacao-cliente',access:'satisfactionResults'},
  ...qualityQuarterlyIndicators.map(([panel,label,icon])=>({label,icon,panel,access:'satisfactionResults'}))
 ]},
 ...Object.fromEntries(qualityQuarterlyIndicators.map(([panel,title,icon])=>[panel,{
  title,icon,parent:'qualityIndicators',access:'satisfactionResults',message:'Consulte os resultados e as Fases I e II no fluxo trimestral abaixo.'
 }])),
 administrativeIndicators:{title:'Gestão Administrativa',icon:'groups',parent:'results',access:'peopleIndicators',items:[
  {label:'INDICADORES-GESTÃO DE PESSOAS',icon:'groups',route:'modulo/indicadores-pessoas',access:'peopleIndicators'}
 ]},
 surveys:{title:'PESQUISAS - SAHMT',icon:'surveys',parent:'home',items:[
  {label:'PESQUISAS',icon:'surveys',panel:'enquetes'},
  {label:'CONSULTAS DE ESCALAS',icon:'calendar',panel:'consultations'},
  {label:'FERRAMENTAS - ANESTESIA',icon:'groups',panel:'tools'}
 ]},
 enquetes:{title:'PESQUISAS',icon:'surveys',parent:'surveys',items:[
  {label:'MEU HISTÓRICO VACINAL',icon:'professional',panel:'vaccinationHistory',access:'biosafety',progress:'vaccination'},
  {label:'PESQUISA DE CLIMA ORGANIZACIONAL',icon:'climate',panel:'climateForm',access:'participantSurveys',progress:'climate'},
  {label:'AVALIAÇÃO DE ESTRESSE E FADIGA',icon:'wellbeing',panel:'stressForm',access:'participantSurveys',progress:'stress'},
  {label:'CADASTRO PROFISSIONAL - SAHMT',icon:'professional',panel:'professional',access:'professional',progress:'professional'},
  {label:'CADASTRO EPIDEMIOLÓGICO - SAHMT',icon:'epidemiological',panel:'epidemiological',access:'epidemiological',progress:'epidemiological'},
  {label:'DESEMPENHO FE',icon:'performance',panel:'fePerformance',access:'fePerformance'}
 ]},
 consultations:{title:'CONSULTAS DE ESCALAS',icon:'calendar',parent:'surveys',items:[
  {label:'ESCALA DE FÉRIAS',icon:'calendar',panel:'vacations2027',access:'vacations2027'},
  {label:'ESCALA DE FINAL DE ANO',icon:'festive',panel:'yearEnd',access:'yearEndSchedule',className:'management-hub-button--festive'}
 ]},
 vaccinationHistory:{title:'Meu histórico vacinal',icon:'professional',parent:'enquetes'},
 yearEnd:{title:'Escala Final de Ano',icon:'festive',parent:'consultations'},
 vacations2027:{title:'Escala de Férias 2027',icon:'calendar',parent:'consultations'},
 professional:{title:'Cadastro Profissional - SAHMT',icon:'professional',parent:'enquetes'},
 epidemiological:{title:'Cadastro Epidemiológico - SAHMT',icon:'epidemiological',parent:'enquetes'},
 tools:{title:'FERRAMENTAS - ANESTESIA',icon:'groups',parent:'surveys',items:[
  {label:'ANTICOAGULANTES E BLOQUEIOS',icon:'wellbeing',panel:'neuroaxis'},
  {label:'Escala FRAIL',icon:'records',panel:'frail'},
  {label:'Porte anestésico',icon:'records',panel:'anestheticPorte'},
  {label:'Classificação de Mallampati',icon:'wellbeing',panel:'mallampati'}
 ]},
 neuroaxis:{title:'ANTICOAGULANTES E BLOQUEIOS',icon:'wellbeing',parent:'tools'},
 frail:{title:'Escala FRAIL',icon:'records',parent:'tools'},
 anestheticPorte:{title:'Porte anestésico',icon:'records',parent:'tools'},
 mallampati:{title:'Classificação de Mallampati',icon:'wellbeing',parent:'tools'},
 fePerformance:{title:'Desempenho FE',icon:'performance',parent:'enquetes'},
 climateForm:{title:'Pesquisa de clima organizacional',icon:'climate',parent:'enquetes'},
 stressForm:{title:'Estresse e fadiga',icon:'wellbeing',parent:'enquetes'}
};

export const governancePanelFolders={biosafety:'consultas/biosseguranca',vaccinationHistory:'consultas/biosseguranca/vacinacao',functional:'funcional',management:'gestao',communication:'comunicacao','fi-control':'fi-control',results:'indicadores',records:'registros',strategicIndicators:'registros',occurrences:'registros/ocorrencias',qmentum:'registros/qmentum',surveys:'consultas',enquetes:'consultas',consultations:'consultas',tools:'consultas/pesquisas',neuroaxis:'consultas/pesquisas',frail:'consultas/pesquisas',anestheticPorte:'consultas/pesquisas',mallampati:'consultas/pesquisas',fePerformance:'desempenho/fe',climateForm:'consultas/pesquisas/clima',stressForm:'consultas/pesquisas/estresse',professional:'consultas/cadastro-profissional',epidemiological:'consultas/epidemiologico',yearEnd:'consultas/escala-final-de-ano',vacations2027:'consultas/ferias-2027'};
// Keep the existing IDs for published activities. Each previously shared menu
// or empty card gets its own stable key, independent of its translated title.
Object.assign(governancePanelFolders,{
 managementGroups:'gestao',peopleManagement:'gestao/area-gestao-de-pessoas',
 'functional-evaluation':'gestao/area-gestao-de-pessoas/avaliacao',
 // Each new category uses its report's existing switch, including prior suspensions.
 qualityIndicators:'indicadores/satisfacao-cliente',administrativeIndicators:'indicadores/gestao-pessoas',
 'modulo/satisfacao-cliente':'indicadores/satisfacao-cliente',
 'modulo/indicadores-pessoas':'indicadores/gestao-pessoas',
 enquetes:'consultas/enquetes',consultations:'consultas/escalas',tools:'consultas/pesquisas/ferramentas',
 strategicIndicators:'registros/estrategicos',ropIndicators:'registros/rops',otherIndicators:'registros/outros',
 clientSatisfaction:'registros/outros/satisfacao',clientSatisfaction2026:'registros/outros/satisfacao/2026-1'
});
for(const {panel} of governancePanels.tools.items)governancePanelFolders[panel]=governancePanelFolders.tools+'/'+panel;
for(const {id} of strategicIndicators)governancePanelFolders[id]='registros/estrategicos';
governancePanelFolders['qmentum-team']='registros/analises-indicadores';
for(const area of ropIndicatorAreas){
 const branch='registros/rops/'+area.id;
 governancePanelFolders['rop-area-'+area.id]=branch;
 for(const [id] of area.items)governancePanelFolders['rop-'+id]=branch+'/'+id;
}
for(const [panel] of remainingOtherIndicators)governancePanelFolders[panel]='registros/outros/'+panel;
for(const [panel] of qualityQuarterlyIndicators)governancePanelFolders[panel]='indicadores/satisfacao-cliente';
const governanceFolderLabels=Object.fromEntries(
 Object.values(governancePanels).flatMap(panel=>panel.items||[]).map(item=>[
  governancePanelFolders[item.panel||item.route],item.label
 ]).filter(([id])=>id&&id!=='fi-control')
);
governanceFolderLabels['indicadores/satisfacao-cliente']='Qualidade Assistencial';
governanceFolderLabels['registros/estrategicos']='Estratégia Institucional';
export const governanceFolderCatalog=Object.freeze(governanceFolderLabels);
