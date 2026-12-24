import {ropIndicatorAreas} from './rop-indicator-catalog.js';
import {QMENTUM_DISPLAY_TITLE} from './qmentum-catalog.js';
import {STRATEGIC_INDICATORS as strategicIndicators} from './strategic-indicator-catalog.js';

const paths={
 quality:'M12 2 4 5v6c0 5 3.5 8.8 8 11 4.5-2.2 8-6 8-11V5ZM8 11l3 3 5-6',
 essential:'M2 12h5l3-8 4 16 3-8h5M5 7a9 9 0 0 1 14 0M5 17a9 9 0 0 0 14 0',
 strategy:'M21 12a9 9 0 1 1-9-9M17 12a5 5 0 1 1-5-5M12 12l6-6M18 6V3l3-2v4l-3 1',
 practice:'M9 5H5v16h14V5h-4M9 3h6v4H9zM8 12l1 1 2-2M14 12h2M8 17l1 1 2-2M14 17h2',
 portfolio:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 groups:'M3 7h18v14H3zM7 7V3h10v4M7 12h10M7 16h7',
 performance:'m3 17 6-6 4 3 8-10M15 4h6v6M3 21h18',
 records:'M5 3h14v18H5zM9 7h6M9 11h6M9 15h6',
 indicators:'M4 21V11h4v10M10 21V3h4v18M16 21V7h4v14',
 results:'M3 3v18h18M7 15l4-5 4 3 6-8',
 surveys:'M3 3h18v14H9l-6 4V3ZM7 7h10M7 11h6',
 professional:'M4 3h16v18H4zM8 7h8M8 11h8M8 15h5',
 epidemiological:'M12 3v18M3 12h18M6 6l12 12M18 6 6 18',
 climate:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 3a4 4 0 1 0 0 8a4 4 0 0 0 0-8M16 3a4 4 0 0 1 0 8M22 21v-2a4 4 0 0 0-3-3.87',
 wellbeing:'M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78M3 12h4l2-4 4 8 2-4h6',
 festive:'m7 4-4 6h2l-3 5h3l-3 4h10l-3-4h3l-3-5h2L7 4ZM7 19v3M17 2v3M17 11v3M11 8h3M20 8h3M13 4l2 2M19 10l2 2M13 12l2-2M19 6l2-2',
 calendar:'M4 5h16v16H4zM8 3v4M16 3v4M4 10h16M8 14h2M14 14h2M8 18h2'
};
export const governanceIcon=kind=>'<svg class="management-hub-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[kind]+'"></path></svg>';
import {otherIndicators,otherIndicatorPeriodicity,qualityQuarterlyIndicatorIds} from './other-indicators.js';

const qualityQuarterlyIndicators=otherIndicators.filter(([id])=>qualityQuarterlyIndicatorIds.includes(id));
const remainingOtherIndicators=otherIndicators.filter(([id])=>!qualityQuarterlyIndicatorIds.includes(id));
const otherPeriodLabels={quarterly:'Trimestral · 4 ciclos ao ano',semiannual:'Semestral · 2 ciclos ao ano',annual:'Anual · 1 ciclo ao ano'};

export const governancePanels={
 home:{title:'Governança',icon:'groups',items:[
  {label:'PESQUISAS - SAHMT',icon:'surveys',panel:'surveys',access:'surveys'},
  {label:'FUNCIONAL',icon:'professional',route:'functional',access:'functional'},
  {label:'PAINEL DE INDICADORES',icon:'results',panel:'results',access:'results'},
  {label:'Grupos de Gestão',icon:'groups',route:'management',access:'groups',className:'management-hub-button--wide'},
  {label:'CENTRAL DE COMUNICAÇÃO',icon:'surveys',panel:'communication',access:'communication',className:'management-hub-button--wide'},
  {label:'CENTRAL ADMINISTRATIVA E IA',icon:'groups',route:'fi-control',access:'fiControl',className:'management-hub-button--wide'}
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
