import {isValidDateKey} from './schedule-date.js';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const admin=p=>p?.role==='administrador_app'||p?.permissions?.admin===true;
const passiveLink=value=>{
 if(typeof value!=='string')return '';
 if(/^#\/(?:management|schedule|labels|checklist|communications|home)(?:\/[^\s<>"']*)?$/.test(value))return value;
 try{const u=new URL(value);if(u.protocol==='https:'&&!u.username&&!u.password&&['drive.google.com','docs.google.com'].includes(u.hostname)&&/^\/(?:file|document|spreadsheets|presentation)\/d\/[A-Za-z0-9_-]+\/preview$/.test(u.pathname))return u.href;}catch{}return '';
};
export function renderFiControl({profile={},pilot=false,searchOnly=false,showFolderAdmin=false,folderBackToRoot=false,scoreAdministrator=false,graReviewer=false,analysisActionManager=false}={}){
 const back=searchOnly?'<button type="button" data-fi-nav="home">Voltar à Home</button>':'<button type="button" data-fi-nav="management-hub">Voltar</button>';
 if(!searchOnly&&!admin(profile)&&!graReviewer&&!analysisActionManager)return `<section class="fi-control"><p>Acesso reservado a administradores.</p>${back}</section>`;
 const title=searchOnly?'Buscar no ecossistema':'Central Administrativa';
 const userName=profile.displayName?.trim()||'Usuário';
 const hasFolderAdmin=!searchOnly&&!pilot&&showFolderAdmin;
 const navigation=!searchOnly&&!pilot?
  (admin(profile)?'<button type="button" data-fi-nav="people">Pessoas</button>'+
   '<button type="button" data-fi-planning-route="gestao">GESTÃO</button>':'')+
  (admin(profile)||analysisActionManager?'<button type="button" data-fi-planning-route="acoes">AÇÕES</button>':'')+
  (hasFolderAdmin?'<button type="button" data-fi-folder-open aria-haspopup="dialog" aria-controls="fi-folder-dialog">Controle de pastas</button>':'')+
  (scoreAdministrator?'<button type="button" data-fi-scoring>Central de pontuação</button>':'')+
  (scoreAdministrator||graReviewer?'<button type="button" data-fi-contributions>Contribuições da Equipe</button>':'') : '';
 const search=searchOnly||pilot?`<section class="fi-control-panel"><h2>Pesquisar no app</h2><p>Digite palavras-chave ou faça uma pergunta, como “Qual minha posição na escala amanhã?”. A pesquisa respeita a disponibilidade das pastas e suas permissões.</p><form data-fi-search><label>O que você procura?<input name="query" type="search" maxlength="1000" required autocomplete="off" placeholder="Ex.: protocolo de segurança"></label><button type="submit">Pesquisar</button></form><p data-fi-status role="status" aria-live="polite"></p><div data-fi-results></div></section>`:'';
 const folderDialog=hasFolderAdmin?`<dialog id="fi-folder-dialog" class="fi-folder-dialog" data-fi-folder-dialog aria-labelledby="fi-folder-title">
  <header class="fi-folder-header"><p>Central Administrativa</p><h2 id="fi-folder-title" tabindex="-1" autofocus>Controle de pastas</h2></header>
  <div class="fi-folder-scroll" data-fi-folder-admin></div>
  <footer class="fi-folder-footer"><button type="button" ${folderBackToRoot?'data-fi-folder-back':'data-fi-nav="management-hub"'}><span aria-hidden="true">←</span> <span>Voltar</span></button></footer>
 </dialog>`:'';
 if(!searchOnly)return `<section class="fi-control fi-control--center${pilot?'':' fi-control--menu'}" aria-labelledby="fi-control-title"><header class="fi-control-heading">${pilot?'<span class="fi-control-kicker">SAHMT · PILOTO FI</span>':''}<h1 id="fi-control-title">${title}</h1><p class="fi-control-user">${esc(userName)}</p></header><div class="fi-control-center-content">${navigation?`<nav class="fi-control-navigation" aria-label="Navegação">${navigation}</nav>`:''}${folderDialog}${search}</div><footer class="fi-control-center-footer">${back}</footer></section>`;
 return `<section class="fi-control"><header class="fi-control-heading"><div><span class="fi-control-kicker">SAHMT · PESQUISA</span><h1>${title}</h1></div></header><nav class="fi-control-navigation" aria-label="Navegação">${back}</nav>${search}</section>`;
}
export async function searchFiSources(request,query,current){
 const first=await request('search',{query});
 if(!first.continuation||!current())return first;
 let next;
 try{next=await request('search',{query,continuation:first.continuation});}
 catch(error){
  if(!current()||['FI_FORBIDDEN','FI_SESSION_CHANGED','FI_FOLDER_POLICY_CHANGED','FI_APP_CHECK_REQUIRED'].includes(error.code))throw error;
  return first;
 }
 return {results:[...first.results,...next.results].sort((a,b)=>b.rank-a.rank||a.id.localeCompare(b.id)),
  totalMatches:first.totalMatches+next.totalMatches,
  coverage:[...first.coverage.filter(item=>!item.deferred),...next.coverage]};
}
const isSearchPartial=data=>data?.coverage?.some(r=>r.status==='UNAVAILABLE')===true;
function renderScheduleAnswer(schedule){
 const day=isValidDateKey(schedule.day)?schedule.day:'';
 const date=day.split('-').reverse().join('/');
 const positions=Array.isArray(schedule.positions)?schedule.positions.filter(p=>Number.isSafeInteger(p)&&p>0):[];
 const messages={
  found:positions.length===1?`Sua posição na escala de ${date} é ${positions[0]}.`:`Suas posições na escala de ${date} são ${positions.join(', ')}.`,
  not_assigned:`Sua sigla não aparece na escala de ${date}.`,
  schedule_missing:`A escala de ${date} ainda não está disponível para consulta.`,
  date_required:'Informe uma data para consultar sua posição na escala. Você também pode usar “hoje” ou “amanhã”.',
  invalid_date:'Informe uma data válida por vez, no formato DD/MM/AAAA.',
  identity_unlinked:'A Escala precisa ter uma sigla ativa vinculada ao e-mail da sua conta para identificar sua posição.',
  forbidden:'Sua conta não tem permissão para consultar a Escala.',
  unavailable:'A Escala está temporariamente indisponível. Tente novamente.'
 };
 const message=Object.hasOwn(messages,schedule.status)?messages[schedule.status]:messages.unavailable;
 const link=day?`<a href="#/schedule/${day}">Abrir escala desta data</a>`:'';
 return `<section class="fi-answer" role="status"><h3>Escala</h3><p>${esc(message)}</p>${link}</section>`;
}
const pageSize=20;
const sourceNames={FB:'Gestão',FF:'Comunicados',FG:'Checklist',FH:'Etiquetas',FJ:'Escala e Eventos'};
export function renderFiResults(data,limit=pageSize){
 if(data?.schedule)return renderScheduleAnswer(data.schedule);
 const results=Array.isArray(data?.results)?data.results:[];
 const notes=(data?.coverage||[]).filter(r=>r.status==='CONTENT_NOT_INDEXED'||r.status==='INVOLVEMENT_MAPPING_REQUIRED'||r.status==='UNAVAILABLE').map(r=>r.detail||'Parte dos conteúdos está temporariamente indisponível.');
 const unique=[...new Set(notes)];
 const visible=results.slice(0,limit),total=Number.isSafeInteger(data?.totalMatches)?data.totalMatches:results.length;
 const summary=results.length?`Exibindo ${visible.length} de ${total} resultado(s) autorizado(s).`:isSearchPartial(data)?'Não houve resultados nas fontes consultadas.':'Nenhum resultado encontrado entre os materiais disponíveis para sua conta.';
 const more=visible.length<results.length?'<button type="button" data-fi-more>Ver mais resultados</button>':'';
 return `<p role="status">${summary}</p>${visible.map(r=>{const url=passiveLink(r.url),source=Object.hasOwn(sourceNames,r.source)?sourceNames[r.source]:'';return `<article class="fi-result" tabindex="-1"><h3>${esc(r.title)}</h3>${source?`<p class="fi-muted">${source}</p>`:''}${r.readOnly?'<span class="fi-readonly">Inativo — somente consulta</span>':''}<p>${esc(r.snippet)}</p>${url?`<a href="${esc(url)}"${url.startsWith('https:')?' target="_blank" rel="noopener noreferrer"':''}>Abrir material para consulta</a>`:'<p class="fi-muted">Somente a descrição está disponível neste resultado.</p>'}</article>`;}).join('')}${more}${unique.map(note=>`<p class="fi-muted">${esc(note)}</p>`).join('')}`;
}
export function mountFiControl(host,{request,isCurrent=()=>true,onNavigate=()=>{},profile={},pilot=false,searchOnly=false,folderAdmin=null,folderId,openFolders=false,functionalFolderRequest=request,scoreAdministrator=false,graReviewer=false,analysisActionManager=false}){
 const functionalFolder=folderId?.startsWith('funcional')===true;
 host.innerHTML=renderFiControl({profile,pilot,searchOnly,showFolderAdmin:typeof folderAdmin==='function',folderBackToRoot:functionalFolder,scoreAdministrator,graReviewer,analysisActionManager});let disposed=false,searchGeneration=0;
 const current=()=>!disposed&&isCurrent(),search=host.querySelector('[data-fi-search]'),status=host.querySelector('[data-fi-status]');
 const resultHost=host.querySelector('[data-fi-results]');
 let found=null,visible=pageSize;
 resultHost?.addEventListener('click',event=>{
  if(!current()||!found||!event.target.closest('[data-fi-more]'))return;
  const firstNew=visible;
  visible+=pageSize;
  resultHost.innerHTML=renderFiResults(found,visible);
  resultHost.querySelectorAll('.fi-result')[firstNew]?.focus();
 });
 const folderHost=host.querySelector('[data-fi-folder-admin]');
 const cleanupFolders=folderHost?folderAdmin(folderHost,{request:functionalFolder?functionalFolderRequest:request,isCurrent:current,folderId}):null;
 const folderDialog=host.querySelector('[data-fi-folder-dialog]');
 if((folderId||openFolders)&&folderDialog&&!folderDialog.open)folderDialog.showModal();
 host.querySelector('[data-fi-folder-open]')?.addEventListener('click',()=>{
  if(current()&&!folderDialog.open)folderDialog.showModal();
 });
 host.querySelector('[data-fi-scoring]')?.addEventListener('click',()=>{if(current())location.hash='#/fi-control/pontuacao';});
 host.querySelector('[data-fi-contributions]')?.addEventListener('click',()=>{if(current())location.hash='#/fi-control/contribuicoes';});
 for(const button of host.querySelectorAll('[data-fi-planning-route]')){
  button.addEventListener('click',()=>{if(current())location.hash='#/fi-control/'+button.dataset.fiPlanningRoute;});
 }
 const closeFolders=()=>{
  if(!current())return;
  if(functionalFolder)location.hash='#/fi-control/pastas';else onNavigate('management-hub');
 };
 host.querySelector('[data-fi-folder-back]')?.addEventListener('click',closeFolders);
 folderDialog?.addEventListener('cancel',event=>{
  event.preventDefault();
  closeFolders();
 });
 host.querySelectorAll('[data-fi-nav]').forEach(button=>button.addEventListener('click',()=>{if(current())onNavigate(button.dataset.fiNav);}));
 search?.addEventListener('submit',async event=>{
  event.preventDefault();if(!current())return;const ticket=++searchGeneration,button=search.querySelector('button');button.disabled=true;status.textContent='Pesquisando conteúdos autorizados…';
  found=null;visible=pageSize;resultHost.replaceChildren();
  try{const result=await searchFiSources(request,search.elements.query.value,()=>current()&&ticket===searchGeneration);if(!current()||ticket!==searchGeneration)return;found=result;resultHost.innerHTML=renderFiResults(found,visible);status.textContent=result.schedule?'':isSearchPartial(result)?'Pesquisa parcial. Algumas fontes não puderam ser consultadas.':'Pesquisa concluída.';}
  catch(error){if(current()&&ticket===searchGeneration)status.textContent=['FI_DAILY_REQUEST_LIMIT','FI_SOURCE_READ_BUDGET'].includes(error.code||error.message)?'O limite diário de consultas foi atingido. Tente novamente amanhã.':'Não foi possível pesquisar. Confira sua conexão e tente novamente.';}
  finally{if(current()&&ticket===searchGeneration)button.disabled=false;}
 });
 return ()=>{disposed=true;found=null;searchGeneration++;cleanupFolders?.();if(folderDialog?.open)folderDialog.close();host.replaceChildren();};
}
