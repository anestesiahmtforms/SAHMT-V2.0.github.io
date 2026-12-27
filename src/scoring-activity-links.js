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
    target:scoreActivityCard(obligationScoreTopic({kind:activity.kind,activityId:activity.id})),
    editable:activity.id!=='functional-self-evaluation'};
}

export function creditActivityRuleIds(activity){
  const binding=bindScoringActivity(activity);
  return [...(binding?[binding.id]:[]),activityRuleId(activity),activity.kind];
}

export const scoreActivityCard=source=>Object.hasOwn(activityCards,source)?activityCards[source]:'Outras atividades';

export function contributionActivitySource(source,title=''){
  if(source==='satisfaction'||source==='CONTRIBUTION'&&/^(?:Satisfação do cliente|Gestão de Pessoas) · /.test(title))return 'INDICATORS';
  if(source==='quiz'||source==='CONTRIBUTION'&&/^Quiz de Conhecimentos · \d{4}-\d{2}-\d{2}$/.test(title))return 'QUIZ';
  if(source==='occurrence-final-ack'||/^Ciência final após cumprimento da ação de ocorrência · /.test(title))return 'OCCURRENCE_ANALYSIS';
  if(source==='indicator-final-ack'||/^Ciência final trimestral do indicador · /.test(title))return 'INDICATORS';
  if(source==='actions'||source==='CONTRIBUTION'){
    if(/^Execução de ação · (?:GRA[A-Z0-9]*|GR) \d+/.test(title))return 'OCCURRENCE_ANALYSIS';
    if(/^Execução de ação · QM\d{2}\b/.test(title))return 'INDICATORS';
  }
  if(source==='indicators'||source==='CONTRIBUTION'&&/^Sugestão em indicador\b/.test(title))return 'INDICATORS';
  if(source==='documents')return 'TRAINING';
  if(source==='occurrences'||source==='CONTRIBUTION'&&/^Ocorrência · /.test(title))return 'OCCURRENCE_ANALYSIS';
  if(source==='checklist-adjustment'||source==='administrative-adjustment')return 'ADMINISTRATIVE_ADJUSTMENT';
  return /^clinical-ead-\d{4}$/.test(source)?'CLINICAL_EDUCATION':'CONTRIBUTION';
}

export function occurrenceActivityEntry(source,label){
  if(typeof label!=='string')return false;
  if(source==='FC')return ['Análise pela equipe','Ciência da análise final'].includes(label);
  return source==='CONTRIBUTION'&&/^(?:Sugestão em GRA|Ocorrência) · /.test(label);
}

export function scoreEntryTopic(source,entry){
  const {label,credit}=entry;
  if(occurrenceActivityEntry(source,label))return 'OCCURRENCE_ANALYSIS';
  if(source==='FC'){
    if(label==='Comprovante do Cadastro Profissional')return 'FE';
    if(/indicador/i.test(label))return 'INDICATORS';
    return 'OTHER_RECORDS';
  }
  if(source==='FB')return /^(?:Ciência de material|Avaliação de conteúdo|Contribuição em Gestão|Acesso a treinamento|Conclusão de treinamento)\b/.test(label)?'TRAINING':'FB';
  if(source==='CONTRIBUTION')return contributionActivitySource(source,label);
  return credit?.kind??source;
}

export function obligationScoreTopic({kind,activityId}){
  if(kind==='SURVEY'){
    if(['vaccination','professional','epidemiological','climate','stress'].includes(activityId))return 'FE';
    return 'MONTHLY';
  }
  return kind;
}

const activityCards=Object.freeze({
  OCCURRENCES:'Registros de Ocorrências',OCCURRENCE_ANALYSIS:'Análise de Ocorrências',
  MONTHLY:'Atividades obrigatórias',TRAINING:'Treinamentos - SAHMT',SURVEY:'Atividades obrigatórias',
  FB:'Gestão',QUIZ:'Quiz de Conhecimentos',CLINICAL_EDUCATION:'Educação Continuada',ADMINISTRATIVE_ADJUSTMENT:'Ajuste Administrativo',
  FC:'Indicadores',INDICATORS:'Indicadores',FE:'Pesquisas - SAHMT',
  OTHER_RECORDS:'Outros registros',FG:'Checklist Diário',FJ:'Escala',
  CONTRIBUTION:'Contribuições da Equipe'
});

// Current scoring themes shown even before a member earns their first points.
export const scoredActivityCards=Object.freeze([...new Set(Object.entries(activityCards)
  .filter(([source])=>source!=='OTHER_RECORDS').map(([,theme])=>theme))]);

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
  'Comprovantes profissionais e vacinais':{producer:'Cadastro Profissional e Histórico Vacinal',sources:['FE']},
  'Quiz de Conhecimentos':{producer:'Coordenação Clínica · Educação Continuada',sources:['QUIZ']},
  'Educação Continuada Institucional':{producer:'Coordenação Clínica · Educação Continuada Institucional',sources:['CLINICAL_EDUCATION']}
});
