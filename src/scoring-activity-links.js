// Producer catalogues and completed obligations carry the same kind, ID and edition.
export const activityRuleId=({kind,id})=>kind+'-'+encodeURIComponent(id);
export const scoringActivityKinds=Object.freeze(['TRAINING','SURVEY']);
const validActivityId=/^[A-Za-z0-9][A-Za-z0-9_.:@+-]{0,199}$/;
const validEdition=/^[A-Za-z0-9][A-Za-z0-9_.:@+-]{0,199}$/;

export function bindScoringActivity(activity){
  if(!scoringActivityKinds.includes(activity?.kind)||typeof activity.id!=='string'||!validActivityId.test(activity.id))return null;
  const edition=activity.kind==='TRAINING'?activity.version:activity.cycle;
  if(activity.kind==='TRAINING'?(!Number.isSafeInteger(edition)||edition<1):
    (typeof edition!=='string'||!validEdition.test(edition)))return null;
  const family=activityRuleId(activity);
  const producer=activity.kind==='TRAINING'?'Gestão de Documentos':
    ({professional:'Cadastro Profissional',vaccination:'Histórico Vacinal','functional-self-evaluation':'Autoavaliação Funcional'})[activity.id]||'Enquetes';
  return {id:family+'~'+encodeURIComponent(edition),family,edition,producer,kind:activity.kind,
    target:scoreActivityCard(activity.kind),
    editable:activity.id!=='functional-self-evaluation'};
}

export function creditActivityRuleIds(activity){
  const binding=bindScoringActivity(activity);
  return [...(binding?[binding.id]:[]),activityRuleId(activity),activity.kind];
}

export const scoreActivityCard=source=>Object.hasOwn(activityCards,source)?activityCards[source]:'Outras atividades';

export function contributionActivitySource(source){
  if(source==='occurrences')return 'OCCURRENCE_ANALYSIS';
  if(source==='checklist-adjustment'||source==='administrative-adjustment')return 'ADMINISTRATIVE_ADJUSTMENT';
  return /^clinical-ead-\d{4}$/.test(source)?'CLINICAL_EDUCATION':'CONTRIBUTION';
}

export function occurrenceActivityEntry(source,label){
  if(typeof label!=='string')return false;
  if(source==='FC')return ['Análise pela equipe','Ciência da análise final'].includes(label);
  return source==='CONTRIBUTION'&&/^(?:Sugestão em GRA|Ocorrência) · /.test(label);
}

const activityCards=Object.freeze({
  OCCURRENCES:'Registros de Ocorrências',OCCURRENCE_ANALYSIS:'Análises de Ocorrências',
  MONTHLY:'Atividades obrigatórias',TRAINING:'Treinamentos obrigatórios',SURVEY:'Pesquisas',
  FB:'Gestão e treinamentos',CLINICAL_EDUCATION:'Educação Continuada',ADMINISTRATIVE_ADJUSTMENT:'Ajuste Administrativo',
  FC:'Registros e Indicadores',FE:'Pesquisas',FG:'Checklist Diário',FJ:'Escala',
  CONTRIBUTION:'Contribuições da Equipe'
});

export const scoringModuleLinks=Object.freeze({
  'Checklist diário':{producer:'Checklist Diário',sources:['FG']},
  'Escala diária':{producer:'Escala Diária e revisão administrativa de ausências',sources:['FJ']},
  'Registros de ocorrências':{producer:'Registros identificados no app, análise pela equipe e aprovação de sugestões',sources:['OCCURRENCES','OCCURRENCE_ANALYSIS']},
  'Enquetes e atividades obrigatórias':{producer:'Enquetes e comprovação da entrega da convocação',sources:['FE','MONTHLY']},
  'Registros de indicadores':{producer:'Indicadores, conferência dos dados e validação da análise',sources:['FC']},
  'Indicadores – SAHMT':{producer:'Indicadores, rodadas e revisão de sugestões',sources:['FC','CONTRIBUTION']},
  'Grupos de gestão':{producer:'Gestão de Documentos e convocação de treinamentos',sources:['FB','TRAINING']},
  'Ações de melhoria':{producer:'Central Administrativa · Ações',sources:['CONTRIBUTION']},
  'Tarefas de Gestão':{producer:'Central Administrativa · Ações',sources:['CONTRIBUTION']},
  'Comprovantes profissionais e vacinais':{producer:'Cadastro Profissional e Histórico Vacinal',sources:['FC','FE']},
  'Educação Continuada Institucional':{producer:'Coordenação Clínica · Educação Continuada Institucional',sources:['CLINICAL_EDUCATION']}
});
