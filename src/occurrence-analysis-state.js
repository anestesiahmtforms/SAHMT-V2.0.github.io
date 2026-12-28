const labels={
  pending:'Ocorrências aguardando encerramento',
  clear:'Sem pendências em análise',
  empty:'Nenhuma GRA nesta pasta',
  preparing:'Aguardando preparação',
  open:'Em análise',
  'responses-closed':'Respostas encerradas',
  published:'Resultado publicado',
  'awaiting-acknowledgement':'Resultado disponível para ciência',
  acknowledged:'Ciência registrada',
  'pre-analysis':'Análise pela equipe publicada, análise final pendente',
  'awaiting-preparation':'Aguardando publicação da análise pela equipe',
  finalized:'Evento finalizado'
};

const graStages={
  preparing:'new',
  'awaiting-preparation':'new',
  'pre-analysis':'in-progress',
  'responses-closed':'in-progress',
  'awaiting-acknowledgement':'complete',
  acknowledged:'complete',
  clear:'complete'
};

export function setOccurrenceAnalysisState(button,state,origin) {
  button.dataset.analysisState=state;
  button.setAttribute('aria-description',labels[state]);
  if(origin==='app'&&graStages[state])button.dataset.graStage=graStages[state];
  else delete button.dataset.graStage;
}

export function occurrenceAnalysisState(entry) {
  if(entry.origin==='app'){
    if(entry.analysisClosed===true)return entry.acknowledged===true?'acknowledged':'awaiting-acknowledgement';
    if(entry.responsesClosedAt)return 'responses-closed';
    return entry.analysisStarted===true?'pre-analysis':'preparing';
  }
  if(entry.eventClosed===true)return 'finalized';
  if(entry.analysisClosed===true)return 'published';
  if(entry.responsesClosedAt)return 'responses-closed';
  return entry.analysisStarted===true?'open':'preparing';
}

export function occurrenceChainState(records,origin) {
  if(origin==='app'){
    const states=records.map(occurrenceAnalysisState);
    if(!states.length)return 'empty';
    if(states.includes('preparing'))return 'awaiting-preparation';
    if(states.some(state=>state==='pre-analysis'||state==='responses-closed'))return 'pre-analysis';
    return 'clear';
  }
  return records.some(entry=>entry.eventClosed!==true)?'pending':'clear';
}

export async function readOccurrenceChain(repository,uid,origin,onParticipation) {
  const pending=new Set();
  let after=null;
  let aggregate=origin==='app'?'empty':'clear';
  do {
    const page=await repository.listFollowups({uid,origin,after,includeAcknowledgements:false});
    if(onParticipation)for(const {gra} of page.entries){
      if(gra?.id&&((!gra.closedAt&&!gra.releasedAt&&gra.responded===false)||
         (gra.releasedAt&&gra.ackAt===0)))pending.add(gra.id);
    }
    const state=occurrenceChainState(page.entries,origin);
    if(state==='pending'||state==='awaiting-preparation'){
      if(!onParticipation)return state;
      aggregate=state;
    }
    if(aggregate!=='awaiting-preparation'&&(state==='pre-analysis'||(aggregate==='empty'&&state==='clear')))aggregate=state;
    after=page.next;
  } while(after);
  onParticipation?.(pending.size);
  return aggregate;
}
