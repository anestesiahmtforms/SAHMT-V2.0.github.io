import {graLayout,protectedField,narrativeField} from './gra-event-layout.js';

const compareProtocols=(a,b)=>a.localeCompare(b,'pt-BR',{numeric:true});

export function graProtocolLabel(protocols){
 if(protocols.length<2)return protocols.join('');
 return [...protocols].sort(compareProtocols).join(' / ')+' · OCORRÊNCIAS AGRUPADAS';
}

export function graProtocolHeading(add,protocols,period){
 const label=graProtocolLabel(protocols);
 add('h4',label+(period?' · '+period.split('-').reverse().join('/'):''));
 // Os campos dos relatórios salvos referem-se à ordem original dos relatos.
 if(protocols.some((p,i)=>i>0&&compareProtocols(protocols[i-1],p)>0)){
  add('small',protocols.map((p,i)=>'Relato '+(i+1)+' · '+p).join('  |  '));
 }
}

const guidance={
 eventClassification:'Classificação indicada por quem registrou o evento.',
 causingSector:'Setor indicado no relato. Isso, por si só, não determina responsabilidade.',
 patientFactors:'Condições do paciente que podem ter influenciado o evento.',
 taskFactors:'Aspectos da tarefa, dos protocolos ou das informações disponíveis.',
 individualFactors:'Aspectos ligados ao conhecimento, à experiência ou à execução da tarefa.',
 teamFactors:'Comunicação, apoio e coordenação entre os integrantes da equipe.',
 workEnvironmentFactors:'Condições do ambiente, dos recursos e da organização do trabalho.',
 informationTechnologyFactors:'Influência dos sistemas e das ferramentas digitais.',
 chartDisclosure:'Indica se a comunicação sobre o ocorrido foi documentada no prontuário.',
 immediateAction:'O que foi feito no momento do evento, conforme o relato.',
 eventPeriod:'Turno em que o evento ocorreu.',
 admissionType:'Modalidade de atendimento indicada no momento do incidente.',
 symptomAfterEvent:'Informa se houve sinais ou sintomas depois do incidente. A sequência, por si só, não confirma a causa.',
 reactionEvent:'Manifestação registrada como suspeita de reação ao medicamento.',
 eventSector:'Setor onde a possível reação adversa ao medicamento foi observada.',
 medicationRegimen:'Medicamento ou esquema de quimioterapia registrado na notificação.',
 originSector:'Setor indicado como origem da lesão por pressão.',
 lesionType:'Tipo de lesão por pressão descrito no registro.',
 lesionStage:'Estágio informado na avaliação da lesão por pressão.',
 topography:'Região do corpo onde a lesão foi identificada.',
 fallRisk:'Classificação do risco de queda informada na avaliação.',
 fallMechanism:'Como a queda aconteceu segundo o relato.',
 redWristband:'Indica se a pulseira vermelha estava em uso no momento do evento.',
 clinicalEngineeringCalled:'Indica se a equipe responsável pelo suporte técnico foi acionada.',
 causedDamage:'Indica se houve dano observado. Não mede a gravidade do risco.',
 securityIncidentType:'Tipo de incidente de segurança da informação registrado.',
 sourceSector:'Setor de onde partiu o processo descrito.',
 destinationSector:'Setor de destino indicado no registro.',
 incidentEffect:'Consequências observadas ou relatadas até o registro.',
 bradenRisk:'Risco de lesão por pressão na avaliação registrada.',
 previousOccurrence:'Indica se já havia relato de situação semelhante.'
};

export function renderGraEvent(add,data,formId,edit,view=data){
 const fields=graLayout(formId).filter(f=>f.id!=='author');
 if(view.incomplete)add('p','Parte do registro original está indisponível. Confira os dados antes de prosseguir.');
 const summary=(parent,label)=>edit?edit(label,data,'analise',6000,parent):add('p',data.analise,parent);
 if(!fields.length){summary(undefined,'Análise crítica');return;}
 let section,card,factors;
 for(const f of fields){
  if(section!==f.section){
   section=f.section;
   card=add('section');card.className='gra-event';
   if(section)add('h4',section,card);
  }
  if(f.factor&&!factors){
   factors=add('fieldset','',card);
   add('legend','FATORES CONTRIBUINTES',factors);
  }
  const row=add('div','',f.factor?factors:card);
  row.dataset.graField=f.id;
  const original=view.registro?.[f.id];
  const value=protectedField(f)?undefined:data.campos?.[f.id];
  const editable=edit&&narrativeField(f)&&typeof value==='string';
  const description=f.id==='description';
  const revised=description?data.analise:value;
  const both=original&&(description||narrativeField(f))&&(editable||edit&&description||revised&&revised!==original);
  if(both||!editable&&!(edit&&description))add('strong',f.label,row);
  if(both){
   add('p',original,row);
   if(!edit)add('small',description?'Síntese da análise':'Explicação da análise',row);
  }
  if(description)summary(row,both?'Síntese da análise':f.label);
  else if(editable)edit(both?'Explicação da análise':f.label,data.campos,f.id,3000,row);
  else if(both||f.fixedValue||original||value)add('p',both?value:f.fixedValue||original||value,row);
  else add('small',view.incomplete?'Registro original indisponível.':'Não informado no registro.',row);
  if(guidance[f.id])add('small',guidance[f.id],row);
 }
 if(!fields.some(f=>f.id==='description')){
  const extra=add('section');extra.className='gra-event';
  if(!edit)add('h4','Síntese da análise',extra);
  summary(extra,'Síntese da análise');
 }
}
