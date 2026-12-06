import {formatDisplayDateTime} from './date-format.js';
import {MEMBER_CATEGORIES,administrativeProfileGroup} from './member-categories.js';
import {watchRegistrationChanges} from './registration-refresh.js';
import {isSystemOwnerEmail} from './system-account-exclusions.js';
import {institutionalGroup} from './institutional-group.js';

const text=value=>typeof value==='string'?value.trim():'';
const address=value=>{
 const email=text(value).toLowerCase();
 return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)?email:'';
};
const h=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function uniqueBy(items,key) {
 const index=new Map();
 for(const item of items){
  const value=key(item);
  if(value)index.set(value,index.has(value)?null:item);
 }
 return index;
}

export function combinePeople(contacts,profiles) {
 const accounts=profiles.filter(profile=>text(profile.uid)&&(!profile.id||profile.id===profile.uid)
  &&address(profile.email)&&!isSystemOwnerEmail(profile.email));
 const byUid=uniqueBy(accounts,profile=>profile.uid);
 const byEmail=uniqueBy(accounts,profile=>address(profile.email));
 const bySigla=uniqueBy(accounts,profile=>text(profile.sigla));
 const contactEmails=uniqueBy(contacts,contact=>address(contact.email));
 const contactSiglas=uniqueBy(contacts,contact=>text(contact.sigla));
 const linked=new Set();
 const rows=contacts.map(contact=>{
  const email=address(contact.email),sigla=text(contact.sigla);
  let profile=email?byEmail.get(email):bySigla.get(sigla);
  if(profile&&(
   byUid.get(profile.uid)!==profile||byEmail.get(address(profile.email))!==profile||
   contactSiglas.get(sigla)!==contact||(email&&contactEmails.get(email)!==contact)||
   (profile.sigla&&profile.sigla!==sigla)||(!email&&contactEmails.has(address(profile.email)))))profile=null;
  if(profile)linked.add(profile);
  return {contact,profile,email:email||address(profile?.email),name:text(contact.name)||text(profile?.displayName)};
 });
 for(const profile of accounts){
  if(linked.has(profile))continue;
  rows.push({contact:null,profile,email:address(profile.email),name:text(profile.displayName)});
 }
 const byDirectoryEmail=uniqueBy(rows,row=>row.email);
 for(const row of rows)row.canLinkProfessional=Boolean(row.email&&byDirectoryEmail.get(row.email)===row&&
  (!row.profile||byUid.get(row.profile.uid)===row.profile)&&!isSystemOwnerEmail(row.email));
 return rows.sort((a,b)=>a.name.localeCompare(b.name,'pt-BR',{sensitivity:'base'}));
}

const participationLabels={
 epidemiological:'Cadastro Epidemiológico',
 vaccination:'Meu Histórico Vacinal',
 climate:'Pesquisa de Clima Organizacional',
 stress:'Avaliação de Estresse e Fadiga'
};
const pendingDocumentsBadge='<span class="people-documents-pending" data-documents-pending hidden>Incompleto</span>';
const participationStatusLabels={complete:'Completo',incomplete:'',unanswered:'Não realizado',unknown:'Status indisponível'};
const peopleActivityLabels={
 complete:'Todas as atividades completas',
 incomplete:'Atividades incompletas',
 unanswered:'Há atividades não realizadas',
 unknown:'Situação geral das atividades indisponível'
};
const validCycle=cycle=>typeof cycle==='string'&&/^\d{4}$/.test(cycle);

function setParticipationState({card,details,status,documents},state,label=participationStatusLabels[state]) {
 details.dataset.registrationState=state;
 status.textContent=label;
 if(documents)documents.hidden=state!=='incomplete';
 if(!card)return;
 const states=Array.from(card.querySelectorAll('[data-person-registration], [data-person-participation]'),panel=>panel.dataset.registrationState);
 let overall='unknown';
 if(states.includes('unanswered'))overall='unanswered';
 else if(states.length&&states.every(value=>value==='complete'||value==='incomplete'))
  overall=states.includes('incomplete')?'incomplete':'complete';
 card.dataset.peopleActivityState=overall;
 card.querySelector('[data-people-activity-label]').textContent=peopleActivityLabels[overall];
}

function cycleCard(cycle,confirmed,completion) {
 const date=typeof completion==='string'&&/^\d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}:\d{2}$/.test(completion)
  ?formatDisplayDateTime(completion,{seconds:true}):'';
 return `<dl class="people-fields"><div><dt>Ciclo</dt><dd>${h(cycle)}</dd>${
  confirmed?`<dd>${h(date||'Data e hora indisponíveis')}</dd>`:''}</div></dl>`;
}

function personCard({contact,profile,email,name},index,{group,showContact,showRegistration,participationKinds,renderAccountActions}){
 const categories=Array.isArray(profile?.memberCategories)?profile.memberCategories.map(key=>MEMBER_CATEGORIES[key]):[];
 const displayName=h(name||'Nome não informado');
 const search=h(searchText([name,...categories].filter(Boolean).join(' ')));
 const contactInfo=showContact?`<dl class="people-fields">
   <div><dt>E-mail</dt><dd>${h(email||'Não informado')}</dd></div>
   <div><dt>Telefone</dt><dd>${h(text(contact?.phone)||text(profile?.phone)||'Não informado')}</dd></div>
  </dl>`:'';
 const accountActions=profile?renderAccountActions?.(profile)||'':'';
 const participation=participationKinds.map(kind=>`<details class="people-registration" data-person-participation="${kind}" data-participation-person="${index}">
   <summary>${participationLabels[kind]} <span class="people-registration__status" data-registration-status>Consultando…</span>${kind==='vaccination'?pendingDocumentsBadge:''}</summary>
   <div data-participation-record aria-live="polite"></div>
  </details>`).join('');
 const professional=showRegistration?`<details class="people-registration" data-person-registration="${index}">
   <summary>Cadastro Profissional <span class="people-registration__status" data-registration-status>Consultando…</span>${pendingDocumentsBadge}</summary>
   <div data-person-fc aria-live="polite"></div>
  </details>`:'';
 const contents=contactInfo+accountActions+professional+participation;
 const activityLabelId=professional||participation?`people-activity-label-${index}`:'';
 const nameGroup=institutionalGroup(profile?.memberCategories)||group;
 return `<li data-people-card="${index}" data-member-group="${nameGroup}" data-people-search="${search}">${contents
  ?`<details class="people-card"><summary class="people-card-name"${activityLabelId?` aria-describedby="${activityLabelId}"`:''}><strong>${displayName}</strong></summary><div class="people-card-body">${contents}</div></details>${activityLabelId?`<span class="sr-only" id="${activityLabelId}" data-people-activity-label>Consultando situação das atividades</span>`:''}`
  :`<div class="people-card-name"><strong>${displayName}</strong></div>`}</li>`;
}

const peopleGroups=[
 ['EFETIVO','Efetivos',['equipe','efetivo']],
 ['RESIDENTE','Residentes',['residente','residentes','r1','r2','r3','residente 1','residente 2','residente 3','residente r1','residente r2','residente r3']],
 ['SUBSTITUTO','Substitutos',['substituto','substituta']]
];
export const peopleDirectoryGroups=[...peopleGroups,['SEM_GRUPO','Sem grupo definido'],['ADMINISTRADOR','Administradores']];

export function peopleDirectoryGroup({profile,contact}){
 const role=text(contact?.role).toLowerCase().replace(/\s+/g,' ');
 return administrativeProfileGroup(profile)||peopleGroups.find(([, , roles])=>roles.includes(role))?.[0]||'SEM_GRUPO';
}

const searchText=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR');

function renderPeopleGroups(rows,registrationRequest,participationKinds,renderAccountActions){
 if(!rows.length)return '<p class="empty-state">Nenhuma pessoa encontrada nas fontes consultadas.</p>';
 const order=peopleDirectoryGroups;
 const groups=new Map(order.map(([id])=>[id,[]]));
 rows.forEach((row,index)=>{
  const group=peopleDirectoryGroup(row);
  groups.get(group).push(personCard(row,index,{
   group,
   showContact:group==='RESIDENTE'||group==='SUBSTITUTO',
   showRegistration:registrationRequest&&row.canLinkProfessional,
   participationKinds:row.profile&&row.canLinkProfessional?participationKinds:[],
   renderAccountActions
  }));
 });
 return order.map(([id,label])=>{
  const cards=groups.get(id);
  if(!cards.length)return '';
  return `<section data-people-group="${id}" aria-labelledby="people-group-${id}">
   <h3 id="people-group-${id}">${label}</h3>
   <ul class="record-list people-directory">${cards.join('')}</ul>
  </section>`;
 }).join('');
}

export function mountPeopleDirectory(host,{contacts,profiles,registrationRequest,participationReaders={},contactFailed=false,profilesFailed=false,isCurrent,registrationCurrent=isCurrent,renderAccountActions}) {
 const rows=combinePeople(contacts,profiles);
 const participationKinds=Object.keys(participationLabels).filter(kind=>typeof participationReaders[kind]==='function');
 const partial=[contactFailed&&'Contatos',profilesFailed&&'Contas do app'].filter(Boolean);
 host.innerHTML=`${partial.length?`<p role="status">${h(partial.join(' e '))} · consulta indisponível.</p>`:''}
 ${rows.length?'<label class="people-search">Buscar pessoas<input type="search" data-people-filter placeholder="Nome ou categoria"></label><p data-people-no-match class="empty-state" hidden>Nenhuma pessoa encontrada.</p>':''}
 ${renderPeopleGroups(rows,registrationRequest,participationKinds,renderAccountActions)}`;
 const filter=host.querySelector?.('[data-people-filter]');
 filter?.addEventListener('input',()=>{
  const term=searchText(filter.value.trim());
  let visible=0;
  for(const group of host.querySelectorAll('[data-people-group]')){
   let matches=0;
   for(const card of group.querySelectorAll('[data-people-card]')){
    card.hidden=!card.dataset.peopleSearch.includes(term);
    if(!card.hidden)matches++;
   }
   group.hidden=matches===0;
   visible+=matches;
  }
  host.querySelector('[data-people-no-match]').hidden=visible>0;
 });
 const cards=new Map(Array.from(host.querySelectorAll('[data-people-card]'),card=>[Number(card.dataset.peopleCard),card]));
 const professionalPanels=Array.from(host.querySelectorAll('[data-person-registration]'),details=>{
  const index=Number(details.dataset.personRegistration);
  const person=rows[index];
  const group=peopleDirectoryGroup(person);
  return {card:cards.get(index),details,email:person.email,checksDocuments:group!=='RESIDENTE'&&group!=='SUBSTITUTO',
   target:details.querySelector('[data-person-fc]'),status:details.querySelector('[data-registration-status]'),
   documents:details.querySelector('[data-documents-pending]')};
 });
 let professionalRequest;
 function refreshProfessional(){
  if(!professionalPanels.length||!registrationCurrent())return;
  return professionalRequest||=(async()=>{
   try{
    const {cycle,rows}=await registrationRequest('LIST',{includeDocumentStatus:true});
    if(!validCycle(cycle)||!Array.isArray(rows))throw Error('PEOPLE_FC_LIST');
    if(!registrationCurrent())return;
    const entries=uniqueBy(rows,row=>address(row.email));
    for(const panel of professionalPanels){
     const entry=entries.get(panel.email);
     if(entry===null)setParticipationState(panel,'unknown','Vínculo ambíguo');
     else if(entry&&panel.checksDocuments&&typeof entry.documentsPending!=='boolean')setParticipationState(panel,'unknown','Realizado · documentos indisponíveis');
     else setParticipationState(panel,entry?.documentsPending===true?'incomplete':entry?'complete':'unanswered');
     panel.target.innerHTML=cycleCard(cycle,Boolean(entry),entry?.completedAt);
    }
   }catch{
    if(!registrationCurrent())return;
    for(const panel of professionalPanels){
     setParticipationState(panel,'unknown');
     panel.target.textContent='Não foi possível consultar a participação. Feche e reabra para tentar novamente.';
    }
   }
  })().finally(()=>{professionalRequest=null;});
 }
 for(const {details} of professionalPanels)details.addEventListener('toggle',()=>{if(details.open)return refreshProfessional();});
 void refreshProfessional();
 const refreshParticipation=participationKinds.flatMap(kind=>{
  const panels=Array.from(host.querySelectorAll(`[data-person-participation="${kind}"]`),details=>{
   const index=Number(details.dataset.participationPerson);
   return {card:cards.get(index),details,uid:rows[index].profile.uid,
    status:details.querySelector('[data-registration-status]'),
    target:details.querySelector('[data-participation-record]'),
    documents:kind==='vaccination'?details.querySelector('[data-documents-pending]'):null};
  });
  if(!panels.length)return [];
  let request;
  function refresh(){
   if(!registrationCurrent())return;
   return request||=(async()=>{
   try{
    const {cycle,completedUids,completionDates,pendingDocumentUids}=await participationReaders[kind]();
    if(!validCycle(cycle)||!Array.isArray(completedUids)||
      completedUids.some(uid=>typeof uid!=='string'||!uid))throw Error('PEOPLE_PARTICIPATION_LIST');
    if(!registrationCurrent())return;
    const completed=new Set(completedUids);
    const documentsChecked=Array.isArray(pendingDocumentUids);
    const pendingDocuments=new Set(documentsChecked?pendingDocumentUids:[]);
    for(const panel of panels){
     const {uid,target}=panel;
     const confirmed=completed.has(uid);
     if(confirmed&&kind==='vaccination'&&!documentsChecked)
      setParticipationState(panel,'unknown','Realizado · comprovantes indisponíveis');
     else setParticipationState(panel,!confirmed?'unanswered':pendingDocuments.has(uid)?'incomplete':'complete');
     const completion=completionDates&&Object.hasOwn(completionDates,uid)?completionDates[uid]:null;
     target.innerHTML=cycleCard(cycle,confirmed,completion);
    }
   }catch{
    if(!registrationCurrent())return;
    for(const panel of panels){
     setParticipationState(panel,'unknown');
     panel.target.textContent='Não foi possível consultar a participação. Feche e reabra para tentar novamente.';
    }
   }
   })().finally(()=>{request=null;});
  }
  for(const {details} of panels)details.addEventListener('toggle',()=>{if(details.open)void refresh();});
  void refresh();
  return [refresh];
 });
 if(professionalPanels.length||refreshParticipation.length)watchRegistrationChanges(
  ()=>Promise.all([refreshProfessional(),...refreshParticipation.map(refresh=>refresh())]),
  {isCurrent:()=>host.isConnected&&registrationCurrent(),document:host.ownerDocument,intervalMs:300_000}
 );
}
