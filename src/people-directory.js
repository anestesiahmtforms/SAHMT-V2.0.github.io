import {formatDisplayDate} from './date-format.js';
import {MEMBER_CATEGORIES,administrativeProfileGroup} from './member-categories.js';
import {renderProfessionalRegistration} from './functional-results.js';
import {watchRegistrationChanges} from './registration-refresh.js';
import {isSystemOwnerEmail} from './system-account-exclusions.js';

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
  return {contact,profile,email:email||address(profile?.email),name:text(contact.name)||text(profile?.displayName)||email};
 });
 for(const profile of accounts){
  if(linked.has(profile))continue;
  rows.push({contact:null,profile,email:address(profile.email),name:text(profile.displayName)||profile.email});
 }
 const byDirectoryEmail=uniqueBy(rows,row=>row.email);
 for(const row of rows)row.canLinkProfessional=Boolean(row.email&&byDirectoryEmail.get(row.email)===row&&
  (!row.profile||byUid.get(row.profile.uid)===row.profile)&&!isSystemOwnerEmail(row.email));
 return rows.sort((a,b)=>a.name.localeCompare(b.name,'pt-BR',{sensitivity:'base'}));
}

function fieldList(rows){
 const fields=rows.filter(([,value])=>value);
 return fields.length?`<dl class="people-fields">${fields.map(([label,value])=>`<div><dt>${h(label)}</dt><dd>${h(value)}</dd></div>`).join('')}</dl>`:'';
}

const participationLabels={
 epidemiological:'Cadastro Epidemiológico',
 vaccination:'Meu Histórico Vacinal',
 climate:'Pesquisa de Clima Organizacional',
 stress:'Avaliação de Estresse e Fadiga'
};
const pendingDocumentsBadge='<span class="people-documents-pending" data-documents-pending hidden>Documentos pendentes</span>';

function personCard({contact,profile,name,email},index,roleLabel,showRegistration,participationKinds,renderAccountActions){
 const categories=Array.isArray(profile?.memberCategories)?profile.memberCategories.map(key=>MEMBER_CATEGORIES[key]):[];
 const search=[name,email,contact?.sigla,profile?.sigla,profile?.uid,roleLabel(profile?.role),...categories].filter(Boolean).join(' ');
 return `<li data-people-card data-people-search="${h(searchText(search))}">
  <div class="contact-list-heading"><strong>${h([contact?.sigla||profile?.sigla,name].filter(Boolean).join(' · '))}</strong></div>
  <small>${h([contact?.role||roleLabel(profile?.role),contact?.phone||profile?.phone,email].filter(Boolean).join(' · '))}</small>
  <details data-person="${index}"><summary>Informações pessoais</summary>
   ${fieldList([['Nome',name],['E-mail',email],['Telefone',contact?.phone||text(profile?.phone)],
    ['Link WhatsApp',contact?.whatsAppLink],['CRM',contact?.crm],['Entrada na equipe',formatDisplayDate(contact?.entryDate)],
    ['Função',contact?.role],['Perfil no app',roleLabel(profile?.role)],
    ['Grupo',Array.isArray(profile?.memberCategories)?profile.memberCategories.map(key=>MEMBER_CATEGORIES[key]).filter(Boolean).join(' · '):''],
    ['Contato',contact?(contact.active?'Ativo':'Inativo'):''],
    ['Acesso ao app',profile?(profile.active&&profile.access?'Ativo':'Bloqueado'):'']])}
   <div data-person-fk></div>
  </details>
  ${showRegistration?`<details class="people-registration" data-person-registration="${index}">
   <summary>Cadastro Profissional <span class="people-registration__status" data-registration-status>Consultando…</span>${pendingDocumentsBadge}</summary>
   <div data-person-fc aria-live="polite"></div>
  </details>`:''}
  ${participationKinds.map(kind=>`<details class="people-registration" data-person-participation="${kind}" data-participation-person="${index}">
   <summary>${participationLabels[kind]} <span class="people-registration__status" data-registration-status>Consultando…</span>${kind==='vaccination'?pendingDocumentsBadge:''}</summary>
   <div data-participation-record aria-live="polite"></div>
  </details>`).join('')}
  ${profile?renderAccountActions?.(profile)||'':''}
 </li>`;
}

const peopleGroups=[
 ['EFETIVO','Efetivos',['equipe','efetivo']],
 ['RESIDENTE','Residentes',['residente','residentes','r1','r2','r3','residente 1','residente 2','residente 3','residente r1','residente r2','residente r3']],
 ['SUBSTITUTO','Substitutos',['substituto','substituta']]
];

const searchText=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR');

function renderPeopleGroups(rows,roleLabel,registrationRequest,participationKinds,renderAccountActions){
 if(!rows.length)return '<p class="empty-state">Nenhuma pessoa encontrada nas fontes consultadas.</p>';
 const unassigned='SEM_GRUPO';
 const order=[...peopleGroups,[unassigned,'Sem grupo definido'],['ADMINISTRADOR','Administradores']];
 const groups=new Map(order.map(([id])=>[id,[]]));
 rows.forEach((row,index)=>{
  const role=text(row.contact?.role).toLowerCase().replace(/\s+/g,' ');
  const group=administrativeProfileGroup(row.profile)||peopleGroups.find(([, , roles])=>roles.includes(role))?.[0]||unassigned;
  groups.get(group).push(personCard(row,index,roleLabel,
   registrationRequest&&row.canLinkProfessional,row.profile&&row.canLinkProfessional?participationKinds:[],renderAccountActions));
 });
 return order.map(([id,label])=>{
  const cards=groups.get(id);
  if(!cards.length)return '';
  return `<section data-people-group aria-labelledby="people-group-${id}">
   <h3 id="people-group-${id}">${label}</h3>
   <ul class="record-list people-directory">${cards.join('')}</ul>
  </section>`;
 }).join('');
}

export function mountPeopleDirectory(host,{contacts,profiles,registrationRequest,readRegistrationFiles,participationReaders={},readTeamEntry,occurrenceGrantAccess,contactFailed=false,profilesFailed=false,isCurrent,registrationCurrent=isCurrent,roleLabel,renderAccountActions}) {
 const rows=combinePeople(contacts,profiles);
 const participationKinds=Object.keys(participationLabels).filter(kind=>typeof participationReaders[kind]==='function');
 const partial=[contactFailed&&'Contatos',profilesFailed&&'Contas do app'].filter(Boolean);
 host.innerHTML=`${partial.length?`<p role="status">${h(partial.join(' e '))} · consulta indisponível.</p>`:''}
 ${rows.length?'<label class="people-search">Buscar pessoas<input type="search" data-people-filter placeholder="Nome, sigla, e-mail ou categoria"></label><p data-people-no-match class="empty-state" hidden>Nenhuma pessoa encontrada.</p>':''}
 ${renderPeopleGroups(rows,roleLabel,registrationRequest,participationKinds,renderAccountActions)}`;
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
 let catalogRequest;
 const registrations=()=>catalogRequest||=(registrationRequest('LIST',{includeDocumentStatus:true}).then(({rows})=>{
  if(!Array.isArray(rows))throw Error('PEOPLE_FC_LIST');
  return uniqueBy(rows,row=>address(row.email));
 }).finally(()=>{catalogRequest=null;}));
 host.querySelectorAll('[data-person]').forEach(details=>{
  const row=rows[Number(details.dataset.person)];
  let loading=false,loaded=false;
  const fk=details.querySelector('[data-person-fk]');
  if(occurrenceGrantAccess&&row.profile&&row.canLinkProfessional)for(const [kind,title,label] of [
   ['hospital','Núcleo de Segurança do Hospital','Pode registrar relatos no SAHMT'],
   ['descriptions','Registros de Ocorrências','Pode editar as descrições das ocorrências']
  ]){
   details.insertAdjacentHTML('beforeend',`<div class="people-occurrence-grant" data-people-occurrence-grant="${kind}"><h4>${title}</h4>`+
    `<label><input type="checkbox" disabled> ${label}</label>`+
    '<button type="button" class="secondary-button" disabled>SALVAR PERMISSÃO</button><p role="status"></p></div>');
   const grant=details.querySelector(`[data-people-occurrence-grant="${kind}"]`),checkbox=grant.querySelector('input'),button=grant.querySelector('button'),status=grant.querySelector('p');
   let ready=false,busy=false;
   const refresh=async()=>{
    busy=true;button.disabled=true;status.textContent='Consultando permissão…';
    try{
     const enabled=await occurrenceGrantAccess(kind,row.profile.uid);
     if(!isCurrent())return;
     checkbox.checked=enabled;checkbox.disabled=false;ready=true;status.textContent='';button.textContent='SALVAR PERMISSÃO';
    }catch{if(isCurrent()){status.textContent='Permissão indisponível no FC.';button.textContent='TENTAR NOVAMENTE';}}
    finally{busy=false;button.disabled=false;}
   };
   details.addEventListener('toggle',()=>{if(details.open&&!ready&&!busy&&isCurrent())void refresh();});
   button.addEventListener('click',async()=>{
    if(busy||!isCurrent())return;
    if(!ready){void refresh();return;}
    busy=true;checkbox.disabled=button.disabled=true;status.textContent='Salvando…';
    try{await occurrenceGrantAccess(kind,row.profile.uid,checkbox.checked);if(isCurrent())status.textContent='Permissão salva.';}
    catch{if(isCurrent())status.textContent='Não foi possível confirmar a permissão. Tente novamente.';}
    finally{busy=false;checkbox.disabled=button.disabled=false;}
   });
   checkbox.addEventListener('input',()=>{button.textContent='SALVAR PERMISSÃO';});
  }
  if(readTeamEntry&&row.profile?.active===true&&row.profile?.access===true&&row.canLinkProfessional&&!formatDisplayDate(row.contact?.entryDate)){
   details.addEventListener('toggle',async()=>{
    if(!details.open||!isCurrent()||loading||loaded)return;
    loading=true;
    try{
     const date=await readTeamEntry(row.profile.uid);
     if(isCurrent()&&date)fk.innerHTML=fieldList([['Entrada na equipe',formatDisplayDate(date)]]);
     loaded=true;
    }catch{}finally{loading=false;}
   });
  }
 });
 const refreshPanels = Array.from(host.querySelectorAll('[data-person-registration]'), details=>{
  const row=rows[Number(details.dataset.personRegistration)];
  const target=details.querySelector('[data-person-fc]');
  const status=details.querySelector('[data-registration-status]');
  const documents=details.querySelector('[data-documents-pending]');
  const setStatus=(state,label)=>{
   if(!registrationCurrent())return;
   if(details.dataset.registrationState!==state)details.dataset.registrationState=state;
   if(status.textContent!==label)status.textContent=label;
  };
  const readEntry=async()=>{
   try{
    const entry=(await registrations()).get(row.email);
    if(entry===null)setStatus('unknown','Vínculo ambíguo');
    else if(entry)setStatus('complete','Preenchido');
    else setStatus('pending','Não preenchido');
    if(registrationCurrent()&&documents)documents.hidden=entry?.documentsPending!==true;
    return entry;
   }catch(error){
    setStatus('unknown','Status indisponível');
    if(registrationCurrent()&&documents)documents.hidden=true;
    throw error;
   }
  };
  let loading=false,hasResult=false,lastMarkup;
  async function refreshPanel({openOnly=false}={}){
   if(!registrationCurrent()||(openOnly&&!details.open))return;
   if(loading)return;
   loading=true;
   if(details.open&&!hasResult)target.textContent='Consultando Cadastro Profissional…';
   try{
    const entry=await readEntry();
    if(!registrationCurrent()||!details.open)return;
    let markup;
    if(entry===null)markup='<p>Há mais de um cadastro profissional para este e-mail.</p>';
    else if(!entry)markup='<p>Cadastro Profissional ainda não preenchido.</p>';
    else{
     const {record}=await registrationRequest('DETAIL',{uid:entry.uid});
     if(!registrationCurrent()||!details.open)return;
     if(record?.uid!==entry.uid||address(record?.email)!==row.email)throw Error('PEOPLE_FC_IDENTITY');
     const receipts=await readRegistrationFiles?.(entry.uid).catch(()=>null);
     if(!registrationCurrent()||!details.open)return;
     markup=renderProfessionalRegistration({record,files:Array.isArray(receipts?.files)?receipts.files:null});
    }
    if(markup!==lastMarkup)target.innerHTML=markup;
    lastMarkup=markup;
    hasResult=true;
   }catch(error){
    if(registrationCurrent()&&details.open&&(!hasResult||[401,403].includes(error?.status)||error?.message==='PEOPLE_FC_IDENTITY')){
     target.textContent='Cadastro Profissional indisponível. Feche e reabra para tentar novamente.';
     lastMarkup=undefined;
     hasResult=false;
    }
   }finally{loading=false;}
  }
  void readEntry().catch(()=>{});
  details.addEventListener('toggle',()=>refreshPanel({openOnly:true}));
  return refreshPanel;
 });
 const refreshParticipation=participationKinds.flatMap(kind=>{
  const panels=Array.from(host.querySelectorAll(`[data-person-participation="${kind}"]`),details=>({
   details,uid:rows[Number(details.dataset.participationPerson)].profile.uid,
   status:details.querySelector('[data-registration-status]'),
   target:details.querySelector('[data-participation-record]'),
   documents:kind==='vaccination'?details.querySelector('[data-documents-pending]'):null
  }));
  if(!panels.length)return [];
  let request;
  function refresh(){
   if(!registrationCurrent())return;
   return request||=(async()=>{
   try{
    const {cycle,completedUids,completionDates,pendingDocumentUids}=await participationReaders[kind]();
    if(typeof cycle!=='string'||!/^\d{4}$/.test(cycle)||!Array.isArray(completedUids)||
      completedUids.some(uid=>typeof uid!=='string'||!uid))throw Error('PEOPLE_PARTICIPATION_LIST');
    if(!registrationCurrent())return;
    const completed=new Set(completedUids);
    const pendingDocuments=new Set(Array.isArray(pendingDocumentUids)?pendingDocumentUids:[]);
    for(const {details,uid,status,target,documents} of panels){
     const confirmed=completed.has(uid);
     details.dataset.registrationState=confirmed?'complete':'pending';
     status.textContent=confirmed?'Realizado':'Pendente';
     if(documents)documents.hidden=!confirmed||!pendingDocuments.has(uid);
     const date=confirmed&&completionDates&&Object.hasOwn(completionDates,uid)?formatDisplayDate(completionDates[uid]):'';
     target.innerHTML=`<dl class="people-fields"><div><dt>Ciclo</dt><dd>${h(cycle)}</dd>${
      confirmed?`<dd>${h(date||'Data indisponível')}</dd>`:''}</div></dl>`;
    }
   }catch{
    if(!registrationCurrent())return;
    for(const {details,status,target,documents} of panels){
     details.dataset.registrationState='unknown';
     status.textContent='Status indisponível';
     if(documents)documents.hidden=true;
     target.textContent='Não foi possível consultar a participação. Feche e reabra para tentar novamente.';
    }
   }
   })().finally(()=>{request=null;});
  }
  for(const {details} of panels)details.addEventListener('toggle',()=>{if(details.open)void refresh();});
  void refresh();
  return [refresh];
 });
 if(refreshPanels.length||refreshParticipation.length)watchRegistrationChanges(
  ()=>Promise.all([...refreshPanels,...refreshParticipation].map(refresh=>refresh())),
  {isCurrent:()=>host.isConnected&&registrationCurrent(),document:host.ownerDocument,intervalMs:300_000}
 );
}
