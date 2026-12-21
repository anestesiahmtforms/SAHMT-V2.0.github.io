import {MEMBER_CATEGORIES,administrativeProfileGroup} from './member-categories.js';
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

function personCard({contact,profile,email,name},index,{group,showContact,renderAccountActions}){
 const categories=Array.isArray(profile?.memberCategories)?profile.memberCategories.map(key=>MEMBER_CATEGORIES[key]):[];
 const displayName=h(name||'Nome não informado');
 const search=h(searchText([name,...categories].filter(Boolean).join(' ')));
 const contactInfo=showContact?`<dl class="people-fields">
   <div><dt>E-mail</dt><dd>${h(email||'Não informado')}</dd></div>
   <div><dt>Telefone</dt><dd>${h(text(contact?.phone)||text(profile?.phone)||'Não informado')}</dd></div>
  </dl>`:'';
 const contents=(profile&&renderAccountActions?.(profile,contactInfo))||contactInfo;
 const nameGroup=institutionalGroup(profile?.memberCategories)||group;
 return `<li data-people-card="${index}" data-member-group="${nameGroup}" data-people-search="${search}">${contents
  ?`<details class="people-card"><summary class="people-card-name"><strong>${displayName}</strong></summary><div class="people-card-body">${contents}</div></details>`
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

function renderPeopleGroups(rows,renderAccountActions){
 if(!rows.length)return '<p class="empty-state">Nenhuma pessoa encontrada nas fontes consultadas.</p>';
 const order=peopleDirectoryGroups;
 const groups=new Map(order.map(([id])=>[id,[]]));
 rows.forEach((row,index)=>{
  const group=peopleDirectoryGroup(row);
  groups.get(group).push(personCard(row,index,{
   group,
   showContact:group==='RESIDENTE'||group==='SUBSTITUTO',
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

export function mountPeopleDirectory(host,{contacts,profiles,contactFailed=false,profilesFailed=false,renderAccountActions}) {
 const rows=combinePeople(contacts,profiles);
 const partial=[contactFailed&&'Contatos',profilesFailed&&'Contas do app'].filter(Boolean);
 host.innerHTML=`${partial.length?`<p role="status">${h(partial.join(' e '))} · consulta indisponível.</p>`:''}
 ${rows.length?'<label class="people-search">Buscar pessoas<input type="search" data-people-filter placeholder="Nome ou categoria"></label><p data-people-no-match class="empty-state" hidden>Nenhuma pessoa encontrada.</p>':''}
 ${renderPeopleGroups(rows,renderAccountActions)}`;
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
}
