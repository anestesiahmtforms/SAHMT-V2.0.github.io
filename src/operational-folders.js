import {MANAGEMENT_AREA_SEED} from './management-seed.js';
import {QMENTUM_TITLE} from './qmentum-catalog.js';
import {folderReadable} from '../server/folder-read-policy.js';
import {governanceFolderCatalog} from './governance-navigation.js';

export const operationalFolders = Object.freeze({
 ...governanceFolderCatalog,
 'assessor':'Luna · Orientações do SAHMT',
 'comunicacao':'Central de Comunicação',
 'funcional':'Funcional',
 'notificacoes':'Notificações',
 'ciencia-acoes':'Ciência de ações concluídas',
 'desempenho-atividades':'Desempenho em Atividades',
 'funcional/desempenho':'Desempenho - SAHMT',
 'funcional/cadastro-profissional':'Cadastro profissional - SAHMT',
 'funcional/cadastro-epidemiologico':'Cadastro epidemiológico - SAHMT',
 'funcional/pesquisas-institucionais':'Pesquisas institucionais',
 'funcional/pesquisas-institucionais/clima':'Pesquisa de clima organizacional',
 'funcional/pesquisas-institucionais/estresse-fadiga':'Avaliação de estresse e fadiga',
 'funcional/biosseguranca':'Biossegurança',
 'funcional/biosseguranca/manual':'Manual de Biossegurança',
 'funcional/biosseguranca/vacinacao':'Vacinação',
 'funcional/biosseguranca/dosimetria':'Dosimetria',
 'indicadores':'Indicadores SAHMT',
 'indicadores/gestao-pessoas/epidemiological':'Perfil Epidemiológico',
 'indicadores/gestao-pessoas/climate':'Pesquisa de Clima Organizacional',
 'indicadores/gestao-pessoas/stress':'Avaliação de Estresse',
 'registros':'Registros',
 'registros/ocorrencias':'Ocorrências',
 'registros/ocorrencias/analises':'Análises de Ocorrências',
 'registros/qmentum':QMENTUM_TITLE,
 'registros/analises-indicadores':'Análises de Indicadores',
 'consultas':'ATIVIDADES E FERRAMENTAS',
 'consultas/pesquisas':'Pesquisas institucionais',
 'consultas/pesquisas/clima':'Pesquisa de clima',
 'consultas/pesquisas/estresse':'Pesquisa de estresse e fadiga',
 'consultas/epidemiologico':'Cadastro epidemiológico',
 'consultas/cadastro-profissional':'Cadastro profissional',
 'consultas/biosseguranca':'Histórico vacinal',
 'consultas/biosseguranca/vacinacao':'Meu Histórico Vacinal',
 'consultas/escala-final-de-ano':'Escala Final de Ano',
 'consultas/ferias-2027':'Escala de Férias 2027',
 'gestao':'Grupos de Gestão',
 ...Object.fromEntries(MANAGEMENT_AREA_SEED.map(area=>['gestao/'+area.id,area.name])),
 'gestao/area-gestao-de-pessoas/documentacao':'Documentação da equipe',
 'gestao/area-gestao-de-pessoas/documentacao/cadastral':'Documentação cadastral',
 'gestao/area-gestao-de-pessoas/documentacao/certificados':'Certificados e cursos',
 'gestao/area-gestao-de-pessoas/documentacao/profissional':'Documentação profissional',
 'gestao/area-gestao-de-pessoas/biosseguranca':'Biossegurança',
 'gestao/area-gestao-de-pessoas/biosseguranca/manual':'Manual de Biossegurança',
 'desempenho':'Desempenho',
 'desempenho/fb':'Desempenho FB',
 'desempenho/fc':'Desempenho FC',
 'desempenho/fe':'Desempenho FE',
 'operacao':'Operação',
 'operacao/checklist':'Checklist',
 'operacao/checklist/desempenho':'Desempenho do Checklist',
 'operacao/etiquetas':'Etiquetas',
 'operacao/eventos':'Eventos',
 'operacao/pessoas':'Pessoas',
 'operacao/escala':'Escala diária',
 'operacao/escala/ferias':'Férias da escala diária'
});

// FK has an independent policy document in the Funcional project's Firestore.
// These IDs remain in the shared registry for route labels and path validation,
// but are excluded from the FA policy and its publisher.
export const functionalFolders=Object.freeze(Object.fromEntries(
 Object.entries(operationalFolders).filter(([id])=>id==='funcional'||id.startsWith('funcional/'))
));
export const functionalFolderRoots=Object.freeze(['funcional']);
export const initialFunctionalFolderPolicy=Object.freeze({schemaVersion:1,revision:0,disabled:functionalFolderRoots});

const routes = Object.freeze({
 communications:'comunicacao',
 'functional-evaluation':'gestao/area-gestao-de-pessoas/avaliacao',
 'modulo/satisfacao-cliente':'indicadores/satisfacao-cliente',
 'modulo/indicadores-pessoas':'indicadores/gestao-pessoas',
 management:'gestao',
 training:'desempenho',
 functional:'funcional',
 occurrences:'registros/ocorrencias',
 qmentum:'registros/qmentum',
 'qmentum-team':'registros/analises-indicadores',
 'year-end-schedule':'consultas/escala-final-de-ano',
 'fb-performance':'desempenho/fb',
 'fc-performance':'desempenho/fc',
 'fe-performance':'desempenho/fe',
 checklist:'operacao/checklist',
 'fg-performance':'operacao/checklist/desempenho',
 labels:'operacao/etiquetas',
 events:'operacao/eventos',
 people:'operacao/pessoas',
 schedule:'operacao/escala'
});

// Governance starts closed for ordinary users. Operational workflows and the
// user's personal records remain available until an administrator changes them.
// Communication and Administrative Centers are permanently outside this
// folder policy; their own role checks continue to control who can enter.
export const governanceFolderRoots=Object.freeze([
 'assessor','gestao','indicadores','registros','consultas','desempenho',
 'operacao/checklist/desempenho'
]);
export const initialOperationalFolderPolicy=Object.freeze({schemaVersion:1,revision:0,disabled:governanceFolderRoots});
export const operationalFolderAllowed=(policy,id)=>{
 if(policy===initialOperationalFolderPolicy){
  return typeof id!=='string'||!governanceFolderRoots.some(folder=>id===folder||id.startsWith(folder+'/'));
 }
 if(!folderReadable(policy,id))return false;
 // Historical source IDs stay unchanged when their display parent differs.
 const menu=folderMenuParents[id];
 return !menu||folderReadable(policy,menu);
};
export const folderMenuParents=Object.freeze({
 'consultas/cadastro-profissional':'consultas/enquetes','consultas/epidemiologico':'consultas/enquetes',
 'consultas/pesquisas/clima':'consultas/enquetes','consultas/pesquisas/estresse':'consultas/enquetes',
 'consultas/biosseguranca/vacinacao':'consultas/enquetes','desempenho/fe':'consultas/enquetes',
 'consultas/escala-final-de-ano':'consultas/escalas','consultas/ferias-2027':'consultas/escalas'
});
export const operationalRouteFolder=route=>Object.hasOwn(routes,route)?routes[route]:null;
export const functionalFolderAllowed=(policy,id)=>{
 if(policy===null||policy===undefined)return false;
 if(policy===initialFunctionalFolderPolicy){
  return typeof id!=='string'||!functionalFolderRoots.some(folder=>id===folder||id.startsWith(folder+'/'));
 }
 return folderReadable(policy,id);
};
export const functionalFolderPolicyValid=policy=>policy===initialFunctionalFolderPolicy||
 !!policy&&policy.schemaVersion===1&&Number.isSafeInteger(policy.revision)&&policy.revision>=1&&Array.isArray(policy.disabled)&&
 policy.disabled.every(id=>typeof id==='string'&&Object.hasOwn(functionalFolders,id));
