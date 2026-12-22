import {attachYearPicker} from './year-picker.js';
import {formatDisplayDateTime} from './date-format.js';
import './vaccination.css';
import {VACCINES,VACCINATION_CATEGORIES,VACCINATION_YEARS,VACCINATION_STATUSES,VACCINATION_DECLARATIONS,validateVaccinationInput,vaccinationProfileCategory,vaccinationCatalogYear} from './vaccination-domain.js';
import {createVaccinationClient} from './vaccination-client.js';
import {prepareDocumentFile,documentBase64,documentSizeLabel} from './document-image.js';
const h=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const label=id=>({tetanus:'Antitetânica',mmr:'Triviral'}[id]||VACCINES.find(v=>v.id===id)?.label||id);
const date=value=>formatDisplayDateTime(value,{fallback:'—'});
const pct=value=>value===null?'Sem respostas':new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1}).format(value)+'%';
const btn=(action,text,extra='')=>`<button type="button" data-vac="${action}" ${extra}>${text}</button>`;
const shield='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M12 3 3 7v6c0 5 9 9 9 9s9-4 9-9V7l-9-4Z"/><path d="M12 8v8M8 12h8"/></svg>';
const options=(items,selected,placeholder)=>`${placeholder?'<option value="">'+placeholder+'</option>':''}${items.map(item=>{const id=typeof item==='object'?item.id:item,text=typeof item==='object'?item.label:item;return`<option value="${h(id)}"${String(selected)===String(id)?' selected':''}>${h(text)}</option>`;}).join('')}`;
export function mountVaccination(root,{user,profile={},clientFactory=createVaccinationClient,onBack=()=>{},requiredYear,onSaved=()=>{}}={}){
 let disposed=false,client,unsubscribe=()=>{},busy=true,generation=0,mode='form',year=VACCINATION_YEARS.includes(requiredYear)?requiredYear:(vaccinationCatalogYear(new Date())??VACCINATION_YEARS[0]);
 let documentsLoading=false,reportDocumentsUnavailable=false,registeredCategory=null;
 let record=null,draft=null,isAdmin=false,docs={documents:[],uploadsEnabled:false,folderConfigured:false},reportData=null,reportDocs=[],group='ALL',search='',error='',message='',file=null,fileUrl='',subject=VACCINES[0].id,selectionGeneration=0;
 root.classList.add('vac-app');
 const live=()=>!disposed&&root.isConnected&&client?.valid()!==false;
 function clearFile(){selectionGeneration++;if(fileUrl)URL.revokeObjectURL(fileUrl);fileUrl='';file=null;}
 function invalidate(){isAdmin=false;mode='form';generation++;clearFile();record=null;draft=null;reportData=null;reportDocs=[];docs={documents:[]};busy=false;root.innerHTML='<div class="vac-notice" role="alert">Sua sessão mudou. Entre novamente para acessar seu histórico.</div>';}
 function readDraft(){const form=root.querySelector('[data-vac-form]');if(!form)return draft;const f=new FormData(form);return{year,states:Object.fromEntries(VACCINES.map(v=>[v.id,f.get(v.id)||''])),awareness:initial().awareness===true,truth:f.get('truth')==='on',declaration:f.get('declaration')||'',notes:f.get('notes')||'',expectedVersion:record?.version||0};}
 function initial(){return draft||record||{category:vaccinationProfileCategory(profile)||'',states:{},awareness:null,truth:false,declaration:'',notes:''};}
 function notices(){return`${error?`<div class="vac-notice vac-notice--error" role="alert">${h(error)}</div>`:''}${message?`<div class="vac-notice vac-notice--success" role="status">${h(message)}</div>`:''}`;}
 function render(){
  if(disposed)return;const value=initial();
  const previous=root.querySelector('.vac-scroll');
  const scrollTop=previous?.dataset.year===String(year)?previous.scrollTop:0;
  root.innerHTML=`<div class="vac-toolbar"><div class="vac-period"><label>PERÍODO<select data-vac-year ${busy?'disabled':''}>${options(VACCINATION_YEARS.includes(requiredYear)?[requiredYear]:VACCINATION_YEARS,year)}</select></label></div></div><div class="vac-scroll" data-year="${year}" tabindex="0" role="region" aria-label="Dados do histórico vacinal">${notices()}${busy&&!record&&!reportData?'<p class="vac-loading" role="status">Carregando…</p>':''}${mode==='report'?reportView():formView(value)}</div><footer class="vac-footer"><span>Consulta de outros profissionais exclusiva do administrador.</span>${btn('back','Voltar para Biossegurança','class="vac-secondary"')}</footer>`;
  root.querySelector('.vac-scroll').scrollTop=scrollTop;
  root.setAttribute('aria-busy',String(busy));updateControls(root);
 }
 function updateControls(container) {
  container.querySelectorAll('button,input,select,textarea').forEach(el=>{
   el.disabled=busy||(el.matches('[type=submit]')&&!registeredCategory)||
    (el.dataset.vac==='upload'&&(!file||!docs.uploadsEnabled||!docs.folderConfigured))||
    (documentsLoading&&el.matches('[data-vac="attach"],[data-vac-file],[data-vac-subject]'));
  });
  attachYearPicker(container.querySelector('[data-vac-year]'));
 }
 function formView(v){return `<section class="vac-panel">${!registeredCategory?'<p class="vac-notice">Seu cadastro não possui um vínculo profissional para este formulário. Procure o administrador para revisar a classificação.</p>':''}<form data-vac-form><fieldset class="vac-vaccines"><legend>Como está seu esquema vacinal?</legend>${VACCINES.map(vaccine=>`<label class="vac-vaccine"><span class="vac-vaccine-mark" aria-hidden="true">${shield}</span><span>${h(label(vaccine.id))}</span><select name="${vaccine.id}" aria-label="${h(label(vaccine.id))}" required>${options(VACCINATION_STATUSES,v.states?.[vaccine.id],'Selecione a situação')}</select></label>`).join('')}</fieldset><label>Declaração sobre os comprovantes<select name="declaration" aria-label="Declaração sobre os comprovantes" required>${options(VACCINATION_DECLARATIONS,v.declaration,'Selecione uma opção')}</select></label><label>Ponderações ou esclarecimentos <span class="vac-optional">(opcional)</span><textarea name="notes" rows="3" maxlength="1500" placeholder="Registre somente informações necessárias ao seu histórico vacinal.">${h(v.notes)}</textarea></label><label class="vac-checkbox"><input type="checkbox" name="truth" required ${v.truth?'checked':''}><span>Confirmo que as informações declaradas são verdadeiras.</span></label><div class="vac-save-row"><button type="submit" class="vac-primary" ${!registeredCategory?'disabled':''}>Salvar meu cadastro</button><span class="vac-muted">${record?'Atualizações preservam o período selecionado.':'O envio de comprovantes é opcional para salvar o cadastro.'}</span></div></form></section>${uploadView()}`;}
 function uploadView(){return `<section class="vac-panel" data-vac-documents><div class="vac-section-title"><div><p class="vac-eyebrow">COMPROVANTES</p><h3>Fotografe ou anexe seu documento <span class="vac-optional">(opcional)</span></h3></div><span class="vac-tag">Pasta privada · Vacinação</span></div><p class="vac-muted">Você pode salvar primeiro e enviar os comprovantes depois. Em Atividades Pontuadas, o registro do Histórico Vacinal vale 1 ponto. O primeiro envio confirmado de comprovante vale mais 1 ponto, considerando todos os tipos de vacina e anos. Ao anexar um arquivo, confira a leitura de nomes, datas e doses na prévia. Fotos são preparadas em JPEG com até 1.600 pixels. PDF: até 5 MB.</p>${documentsLoading?'<p class="vac-muted" role="status">Consultando comprovantes…</p>':!docs.uploadsEnabled?'<div class="vac-notice" role="status">O serviço de comprovantes está indisponível no momento.</div>':!docs.folderConfigured?'<div class="vac-notice" role="status">Sua pasta ainda não foi vinculada. Procure o administrador para liberar os comprovantes.</div>':''}<div class="vac-upload-controls"><label>Vacina do comprovante<select data-vac-subject>${options(VACCINES.map(v=>({id:v.id,label:label(v.id)})),subject)}</select></label><div class="vac-file-picker">${btn('attach','Fotografar/Anexar arquivo','class="vac-secondary"')}</div><input hidden type="file" data-vac-file accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/avif,application/pdf"></div>${file?`<div class="vac-preview">${file.image?`<img src="${fileUrl}" alt="Prévia do comprovante; confira a legibilidade">`:'<span class="vac-pdf" aria-hidden="true">PDF</span>'}<div><strong>${h(file.image?'Foto preparada':'PDF selecionado')}</strong><p>${file.width?`${file.width} × ${file.height} pixels · `:''}${documentSizeLabel(file.blob.size)}</p><p>${h(label(file.subject))} · ${file.year}</p><p class="vac-muted">O arquivo ainda não foi enviado.</p></div>${btn('remove','Remover','class="vac-secondary"')}</div>`:''}<div class="vac-save-row">${btn('upload','Enviar comprovante','class="vac-primary"')}<span class="vac-muted">O destino é definido pelo seu cadastro e por esta página.</span></div><h4>Seus envios confirmados · ${year}</h4>${docs.documents.length?`<ul class="vac-files">${docs.documents.map(d=>`<li><span><strong>${h(label(d.subject))}</strong><small>${h(date(d.uploadedAt))} · ${documentSizeLabel(d.size)}</small></span><span class="vac-tag">Recebido em FE</span></li>`).join('')}</ul>`:'<p class="vac-muted">Nenhum comprovante confirmado neste período.</p>'}</section>`;}
 function summaryView(summary,title){return `<section class="vac-panel"><div class="vac-section-title"><h3>${h(title)}</h3><span class="vac-tag">${summary.registered} profissionais</span></div><div class="vac-metrics"><article><strong>${summary.respondents}/${summary.registered}</strong><span>Cadastros recebidos</span></article><article><strong>${pct(summary.participation.percent)}</strong><span>Participação</span></article><article><strong>${summary.missingResponses}</strong><span>Sem resposta no período</span></article></div><div class="vac-charts">${summary.vaccines.map(v=>`<article class="vac-chart"><div><strong>${h(label(v.id))}</strong><span>${pct(v.coverageRegistered.percent)}</span></div><progress class="vac-progress" aria-label="${h(label(v.id))}: atualizada entre cadastrados" max="100" value="${v.coverageRegistered.percent||0}"></progress><p>${v.updated}/${summary.registered} cadastrados declaram atualização</p><small>Entre respondentes: ${pct(v.coverageRespondents.percent)} · ${v.pending} pendentes · ${v.notAdhered} não adesões · ${v.unknown} não sabem · ${v.unreported} sem resposta</small></article>`).join('')}</div></section>`;}
 function reportView(){
  if(!reportData)return '<div class="vac-panel"><p class="vac-loading">Carregando painel…</p></div>';
  const {report,participants,records}=reportData,selected=group==='ALL'?report.general:report.byGroup.find(g=>g.category===group)||report.general;
  const visible=participants.filter(p=>{const r=records.find(r=>r.uid===p.uid),category=p.category||'Não informado';return(group==='ALL'||group===category)&&(!search||`${p.displayName} ${p.email}`.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')));});
  const pending=selected.vaccines.reduce((n,v)=>n+v.pending,0),unknown=selected.vaccines.reduce((n,v)=>n+v.unknown,0);
  return `${reportDocumentsUnavailable?'<div class="vac-notice" role="status">Cadastros disponíveis. A consulta dos comprovantes está temporariamente indisponível.</div>':''}<section class="vac-panel"><p class="vac-eyebrow">ACESSO EXCLUSIVO DO ADMINISTRADOR</p><h3>Participação e cobertura autodeclarada</h3><p class="vac-muted">${h(report.eligibilityLabel)} Percentuais de cobertura não comprovam proteção nem aptidão para o trabalho.</p><div class="vac-form-grid"><label>Grupo no painel<select data-vac-group>${options([{id:'ALL',label:'Todos os grupos'},...report.byGroup.map(g=>({id:g.category,label:g.category}))],group)}</select></label><label>Buscar profissional<input type="search" data-vac-search value="${h(search)}" placeholder="Nome ou e-mail"></label></div></section>${summaryView(selected,group==='ALL'?'Resultado geral':group)}${group==='ALL'?`<section class="vac-panel"><h3>Participação por grupo</h3><div class="vac-group-grid">${report.byGroup.map(g=>`<article><strong>${h(g.category)}</strong><b>${pct(g.participation.percent)}</b><span>${g.respondents}/${g.registered} cadastros</span></article>`).join('')}</div></section>`:''}<section class="vac-panel"><h3>Oportunidades de melhoria</h3><ul class="vac-opportunities"><li><strong>${selected.missingResponses} profissionais sem resposta:</strong> acompanhar o preenchimento do período.</li><li><strong>${pending} situações declaradas pendentes:</strong> organizar a conferência individual pelo administrador.</li><li><strong>${unknown} situações não informadas com certeza:</strong> solicitar esclarecimento ou comprovante.</li></ul><p class="vac-muted">As contagens de situações podem incluir mais de uma vacina da mesma pessoa. As ações são sugestões administrativas, sem avaliação clínica automatizada.</p></section><section class="vac-panel"><h3>Consulta individual · ${visible.length} profissionais</h3><div class="vac-individuals">${visible.map(p=>{const r=records.find(r=>r.uid===p.uid),proofs=reportDocs.filter(d=>d.uid===p.uid);return `<details><summary><span><strong>${h(p.displayName||p.email)}</strong><small>${h(p.email)}</small></span><span class="vac-tag">${r?'Cadastro recebido':'Sem resposta'}</span></summary><div class="vac-person-detail">${r?`<p>${h(p.category||'Não informado')} · Atualizado em ${h(date(r.updatedAt))}</p><dl>${VACCINES.map(v=>`<div><dt>${h(label(v.id))}</dt><dd>${h(VACCINATION_STATUSES.find(s=>s.id===r.states[v.id])?.label||'Não informado')}</dd></div>`).join('')}</dl><p><strong>Declaração:</strong> ${h(VACCINATION_DECLARATIONS.find(d=>d.id===r.declaration)?.label||'—')}</p><p><strong>Ciência:</strong> ${r.awareness?'Leu as orientações':'Solicita esclarecimentos'}</p>${r.notes?`<p><strong>Ponderações:</strong> ${h(r.notes)}</p>`:''}`:'<p>Sem cadastro neste período.</p>'}${proofs.length?`<h4>Comprovantes</h4><ul class="vac-files">${proofs.map(d=>`<li><span>${h(label(d.subject))} · ${h(date(d.uploadedAt))}</span><button type="button" class="vac-secondary" data-proof-id="${h(d.id)}" data-proof-uid="${h(d.uid)}">Baixar comprovante</button></li>`).join('')}</ul>`:'<p class="vac-muted">Nenhum comprovante confirmado neste período.</p>'}</div></details>`;}).join('')}</div></section>`;
 }
 async function run(work,{success='',sensitive=false}={}){
  if(!live()||busy)return;const ticket=generation;busy=true;error='';message='';render();
  try{await work();if(!live()||ticket!==generation)return;if(success)message=success;}
  catch(e){if(!live()||ticket!==generation)return;if(e.status===401||e.status===403&&(sensitive||['VAC_FORBIDDEN','DOCUMENT_FORBIDDEN'].includes(e.code))){invalidate();return;}error=e.message||'Não foi possível concluir. Tente novamente.';}
  finally{if(live()&&ticket===generation){busy=false;render();}}
 }
 async function loadDocuments(ticket,selectedYear) {
  const current=()=>live()&&ticket===generation;
  try {
   const result=await client.documents('LIST_OWN',{context:'VACCINATION',year:selectedYear});
   if(current())docs=result;
  } catch(e) {
   if(!current())return;
   if(e.status===401||e.code==='VAC_FORBIDDEN'){invalidate();return;}
   docs={documents:[],uploadsEnabled:false,folderConfigured:false};
  } finally {
   if(current()){
    documentsLoading=false;
    const section=root.querySelector('[data-vac-documents]');
    if(!busy&&section){section.outerHTML=uploadView();updateControls(root.querySelector('[data-vac-documents]'));}
   }
  }
 }
 async function load(){
  const ticket=++generation;
  busy=true;documentsLoading=true;error='';message='';render();
  try {
   const data=await client.api('BOOTSTRAP',{year});
   if(!live()||ticket!==generation)return;
   record=data.record;registeredCategory=data.profile?.category||null;isAdmin=data.isAdmin===true;draft=null;
   void loadDocuments(ticket,year);
  } catch(e){
   if(!live()||ticket!==generation)return;
   if([401,403].includes(e.status)){invalidate();return;}
   documentsLoading=false;error=e.message;
  } finally {
   if(live()&&ticket===generation){busy=false;render();}
  }
 }
 async function loadReport(){const ticket=generation,selectedYear=year;const data=await client.api('REPORT',{year:selectedYear});if(!live()||ticket!==generation)return;let files={documents:[]};reportDocumentsUnavailable=false;try{files=await client.documents('LIST_ADMIN',{context:'VACCINATION',year:selectedYear});}catch(e){if(!live()||ticket!==generation)return;if([401,403].includes(e.status)){invalidate();return;}reportDocumentsUnavailable=true;}if(!live()||ticket!==generation)return;reportData=data;reportDocs=files.documents||[];mode='report';}
 const submit=event=>{if(!event.target.matches('[data-vac-form]'))return;event.preventDefault();if(!registeredCategory)return;draft=readDraft();if(!event.target.reportValidity())return;let input;try{input=validateVaccinationInput(draft);}catch{error='Preencha os campos obrigatórios antes de salvar.';render();return;}void run(async()=>{const result=await client.api('SAVE',input);if(!live())return;record=result.record;draft=null;if(record?.year===input.year)onSaved();},{success:'Cadastro salvo com sucesso.'});};
 const change=event=>{
  if(event.target.closest('[data-vac-form]'))draft=readDraft();
  if(event.target.matches('[data-vac-year]')){const next=Number(event.target.value);if((draft||file)&&!window.confirm('Trocar o período descartará as alterações e o arquivo ainda não enviados. Continuar?')){event.target.value=String(year);return;}clearFile();year=next;record=null;draft=null;reportData=null;reportDocs=[];docs={documents:[],uploadsEnabled:false,folderConfigured:false};mode='form';void load();}
  if(event.target.matches('[data-vac-group]')){group=event.target.value;render();}
  if(event.target.matches('[data-vac-subject]')){subject=event.target.value;if(file){clearFile();render();}}
  if(event.target.matches('[data-vac-file]')&&event.target.files?.[0]){const chosen=event.target.files[0],ticket=++selectionGeneration,selectedYear=year,selectedSubject=subject;void run(async()=>{const prepared=await prepareDocumentFile(chosen);if(!live()||ticket!==selectionGeneration||selectedYear!==year||selectedSubject!==subject)return;clearFile();file={...prepared,requestId:crypto.randomUUID(),year,subject};if(file.image)fileUrl=URL.createObjectURL(file.blob);});}
 };
 const input=event=>{if(event.target.closest('[data-vac-form]'))draft=readDraft();if(event.target.matches('[data-vac-search]')){search=event.target.value;const selection=event.target.selectionStart;render();const field=root.querySelector('[data-vac-search]');field.focus();if(field.type!=='search')field.setSelectionRange(selection,selection);}};
 const click=event=>{
  const proof=event.target.closest('[data-proof-id]');
  if(proof){
    void run(async()=>{
      const result=await client.documents('GET',{context:'VACCINATION',year,uid:proof.dataset.proofUid,requestId:proof.dataset.proofId});
      if(!live())return;
      const bytes=Uint8Array.from(atob(result.dataBase64),character=>character.charCodeAt(0));
      const url=URL.createObjectURL(new Blob([bytes],{type:result.document.mimeType}));
      const link=document.createElement('a');link.href=url;link.download=result.document.name;link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    });return;
  }
  const el=event.target.closest('[data-vac]');if(!el||el.disabled)return;const action=el.dataset.vac;
  if(action==='back'){goBack();return;}if(action==='attach'){root.querySelector('[data-vac-file]').click();return;}
  if(action==='remove'){clearFile();render();return;}
  if(action==='form'){mode='form';render();return;}
  if(action==='report'){draft=readDraft();void run(loadReport,{sensitive:true});return;}
  if(action==='refresh'){if((draft||file)&&!window.confirm('Recarregar descartará alterações e arquivo ainda não enviados. Continuar?'))return;clearFile();record=null;draft=null;reportData=null;mode='form';void load();return;}
  if(action==='upload'&&file){const selected=file;void run(async()=>{const dataBase64=await documentBase64(selected.blob);if(!live())return;const result=await client.documents('UPLOAD',{context:'VACCINATION',year:selected.year,subject:selected.subject,requestId:selected.requestId,mimeType:selected.mimeType,dataBase64});if(!live())return;if(result.document?.status!=='STORED')throw Error('O arquivo ainda não foi confirmado. Tente novamente.');docs.documents=[...docs.documents.filter(d=>d.id!==result.document.id),result.document];clearFile();},{success:'Comprovante salvo em FE.'});}
 };
 root.addEventListener('submit',submit);root.addEventListener('click',click);root.addEventListener('change',change);root.addEventListener('input',input);render();
 void(async()=>{try{client=await clientFactory(user);if(disposed){client.dispose?.();return;}unsubscribe=client.subscribeInvalidated(invalidate);if(!client.valid()){invalidate();return;}await load();}catch(e){if(!disposed){busy=false;error=e.message;render();}}})();
 const cleanup=()=>{disposed=true;generation++;clearFile();unsubscribe();client?.dispose?.();root.removeEventListener('submit',submit);root.removeEventListener('click',click);root.removeEventListener('change',change);root.removeEventListener('input',input);root.replaceChildren();root.classList.remove('vac-app');record=null;draft=null;reportData=null;docs={documents:[]};reportDocs=[];};
 function goBack(){if((draft||file)&&!window.confirm('Sair descartará alterações e arquivo ainda não enviados. Continuar?'))return true;onBack();return true;}
 cleanup.goBack=goBack;return cleanup;
}
