import {formatDisplayDate} from '../src/date-format.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import * as model from '../src/html-training-model.js';
import {manualDocumentId, otherInstitutionalDocuments, trainingDocumentAllowed, trainingCategories, trainingFolderLevel, trainingPathAllowed, trainingAccessPath, validTrainingFolderPath, initialTrainingFolderAccess} from '../src/html-training-folders.js';
import {renderTrainingDocumentCard} from '../src/html-training-card.js';
import * as activity from '../src/html-training-activity.js';
import {randomUUID} from 'node:crypto';
import {installMaterialViewer} from '../src/material-viewer.js';
import {renderManagementDocumentCard} from '../src/management-document-folders.js';

const tick = () => new Promise(resolve => setImmediate(resolve));
function trainings({holdOpen = false, holdBegin = false, completed = false,admin=false,path,disabled=[],watchPolicy=false} = {}) {
  const listeners = new Map(), calls = [];
  const classes = new Set();
  const frame={srcdoc:'',addEventListener(){}};
  const root = {isConnected: true, innerHTML: '', classList: {add(...names) { names.forEach(name => classes.add(name)); }, remove(...names) { names.forEach(name => classes.delete(name)); }, toggle(name, force) { if(force) classes.add(name); else classes.delete(name); }, contains(name) { return classes.has(name); }}, setAttribute() {}, removeAttribute() {}, querySelector: selector => selector==='.ht-content-frame'?frame:null, querySelectorAll: () => [], contains: () => true,
    addEventListener: (key, value) => listeners.set(key, value), removeEventListener() {}, replaceChildren() { this.innerHTML = ''; }};
  const training = {id: 'one', title: 'Documento sintético', status: 'PUBLISHED', category: 'Protocolos', subcategory: 'Protocolos do SAHMT', version: 1, sectionCount: 1};
  if(path)training.folderPath=path;
  let folderAccess={version:0,disabled:disabled.map(path=>JSON.stringify(path))};
  let releaseOpen, releaseBegin;
  const api = async (action,input) => {
    calls.push(action);
    if (action === 'LIST') {
      const folderPath=trainingAccessPath(training),inactive=!admin&&!trainingPathAllowed(folderAccess,folderPath);
      return {trainings:inactive?[]:[structuredClone(training)],inactiveTrainings:inactive?[{id:training.id,title:training.title,folderPath}]:[],
        folderAccess:structuredClone(folderAccess),folderIndexReady:true,canManageFolders:admin,folderPaths:[folderPath]};
    }
    if(action==='SET_FOLDER_ACCESS'){const disabled=new Set(folderAccess.disabled),key=JSON.stringify(input.path);if(input.enabled)disabled.delete(key);else disabled.add(key);folderAccess={version:folderAccess.version+1,disabled:[...disabled]};return {folderAccess:structuredClone(folderAccess)};}
    if (action === 'OPEN') { if (holdOpen) await new Promise(resolve => { releaseOpen = resolve; }); return {training: structuredClone(training), state: {uid:'one',trainingId:'one',attempts: completed?[{trainingVersion:1,score:5,maxScore:5,suggestion:'Texto',completedAt:2,acknowledgedAt:1}]:[],run:completed?{stage:'COMPLETED',trainingVersion:1,readCount:1}:null}, questions: []}; }
    if (action === 'CONTENT') return {sections: [{id: 's', title: 'Seção', html: '<p>Texto</p>'}]};
    if (action === 'BEGIN') {if(holdBegin)await new Promise(resolve=>{releaseBegin=resolve;});return {state:{uid:'one',trainingId:'one',attempts:[],run:{id:'run-1',trainingVersion:1,stage:'READING',readCount:0}}};}
    throw Error(action);
  };
  const source = readFileSync(new URL('../src/html-training.js', import.meta.url), 'utf8');
  const ctx = vm.createContext({formatDisplayDate, ...model, ...activity, crypto:{randomUUID}, h: model.escapeHtml, manualDocumentId, otherInstitutionalDocuments, trainingDocumentAllowed, trainingCategories, trainingFolderLevel, trainingPathAllowed, trainingAccessPath, validTrainingFolderPath, initialTrainingFolderAccess, renderTrainingDocumentCard, mountTrainingAudit() {}, root, api});
  vm.runInContext(source.replace(/^import[^\n]+\n/gm, '').replaceAll('export ', '').replaceAll('import.meta.env', '{}'), ctx);
  let notifyPolicy;
  const controller = ctx.mountHtmlTrainings(root, {user: {uid: 'one'},profile:admin?{role:'administrador_app'}:{}, api,
    subscribeFolderAccess:watchPolicy?callback=>{notifyPolicy=callback;return ()=>{notifyPolicy=null;};}:undefined});
  const click = (action, data = {}) => listeners.get('click')({target: {closest: () => ({dataset: {ht: action, ...data}})}});
  return {root, frame, controller, calls, click, training, releaseOpen: () => releaseOpen?.(),releaseBegin:()=>releaseBegin?.(),
    policy(paths){folderAccess={version:folderAccess.version+1,disabled:paths.map(path=>JSON.stringify(path))};notifyPolicy?.(structuredClone(folderAccess));},
    disconnect(){notifyPolicy?.(null);}};
}

test('folder policy changes remove an open document and discard a pending response',async t=>{
 const h=trainings({holdBegin:true,watchPolicy:true});t.after(()=>h.controller());
 await tick();assert.deepEqual(h.calls,[]);
 h.policy([]);await tick();h.click('folder',{folder:JSON.stringify(['Protocolos','Protocolos do SAHMT'])});await tick();
 h.click('open',{id:'one'});await tick();await tick();
 assert.match(h.root.innerHTML,/ht-content-frame/);
 h.policy([['Protocolos']]);await tick();
 assert.doesNotMatch(h.root.innerHTML,/ht-content-frame|data-ht="open"/);
 assert.doesNotMatch(h.root.innerHTML,/Documento sint\u00e9tico|data-ht="toggle-folder"/);
 h.releaseBegin();await tick();
 assert.doesNotMatch(h.root.innerHTML,/ht-content-frame|data-ht="open"/);
 const before=[...h.calls];h.click('open',{id:'one'});h.click('edit',{id:'one'});await tick();
 assert.deepEqual(h.calls,before);
 h.disconnect();await tick();
 assert.doesNotMatch(h.root.innerHTML,/data-ht="open"/);
});

test('disabled deep folders cannot hydrate stale catalog or expose folder commands to nonadministrators',async t=>{
 const path=['Protocolos','Protocolos do SAHMT','Adultos','Via aérea'];
 const h=trainings({path,disabled:[path.slice(0,3)]});t.after(()=>h.controller());await tick();
 h.click('folder',{folder:JSON.stringify(path)});await tick();
 h.click('toggle-folder',{folder:JSON.stringify(path)});await tick();
 assert.deepEqual(h.calls,['LIST']);assert.doesNotMatch(h.root.innerHTML,/data-ht="toggle-folder"|data-ht="open"/);
});

test('administrator opens documents behind disabled parents and keeps visibility of their status',async t=>{
 const path=['Protocolos','Protocolos do SAHMT','Adultos','Via aérea'];
 const h=trainings({admin:true,path,disabled:[path.slice(0,1),path.slice(0,3)]});t.after(()=>h.controller());await tick();
 assert.match(h.root.innerHTML,/Ativar Protocolos/);
 assert.match(h.root.innerHTML,/data-folder-state="inactive"/);
 assert.doesNotMatch(h.root.innerHTML,/inativa para os demais usuários/i);
 for(let depth=1;depth<=path.length;depth++){
  h.click('folder',{folder:JSON.stringify(path.slice(0,depth))});await tick();
  if(depth===2)assert.match(h.root.innerHTML,/Ativar Adultos/);
 }
 assert.match(h.root.innerHTML,/data-folder-state="inactive"/);
 assert.doesNotMatch(h.root.innerHTML,/inativa para os demais usuários/i);
 h.click('open',{id:'one'});await tick();await tick();
 assert.ok(h.calls.includes('CONTENT'));assert.match(h.frame.srcdoc,/<p>Texto<\/p>/);
 assert.match(h.root.innerHTML,/data-folder-state="inactive"/);
 assert.doesNotMatch(h.root.innerHTML,/inativa para os demais usuários/i);
 assert.ok(!h.calls.includes('SET_FOLDER_ACCESS'));
});

test('the protected text is visible before a slow BEGIN completes, without another opening button',async t=>{
  const h=trainings({holdBegin:true});t.after(()=>h.controller());await tick();h.click('open',{id:'one'});await tick();await tick();
  assert.match(h.frame.srcdoc,/<p>Texto<\/p>/);
  assert.doesNotMatch(h.root.innerHTML,/Iniciar leitura|Prepare-se para começar/);
  assert.ok(h.root.innerHTML.indexOf('ht-content-frame')<h.root.innerHTML.indexOf('ht-summary'));
  assert.equal(h.calls.includes('SUBMIT'),false);h.releaseBegin();await tick();
  assert.match(h.root.innerHTML,/Li esta seção e desejo continuar/);
});

test('a completed document opens its text again without starting another attempt',async t=>{
  const h=trainings({completed:true});t.after(()=>h.controller());await tick();h.click('open',{id:'one'});await tick();await tick();
  assert.match(h.frame.srcdoc,/<p>Texto<\/p>/);assert.match(h.root.innerHTML,/Resultado registrado/);
  assert.equal(h.calls.includes('BEGIN'),false);assert.equal(h.calls.includes('SUBMIT'),false);
});

test('document back preserves its subfolder and traverses only one ancestor per tap', async t => {
  const h = trainings(); t.after(() => h.controller()); await tick();
  h.click('folder', {folder: JSON.stringify(['Protocolos'])}); await tick();
  h.click('folder', {folder: JSON.stringify(['Protocolos', 'Protocolos do SAHMT'])}); await tick();
  h.click('open', {id: 'one'}); await tick(); await tick();
  assert.match(h.root.innerHTML, /ht-content-frame/);
  assert.doesNotMatch(h.root.innerHTML, /Prepare-se para começar|Iniciar leitura/);
  assert.equal(typeof h.controller.goBack, 'function');
  assert.equal(h.controller.goBack(), true);
  await tick();
  assert.match(h.root.innerHTML, /<h2 data-folder-state="active">Protocolos do SAHMT<\/h2>/);
  assert.match(h.root.innerHTML, /data-ht="open" data-id="one"/);
  assert.match(h.root.innerHTML, /Documento sintético/);
  assert.equal(h.controller.goBack(), true);
  assert.match(h.root.innerHTML, /<strong>Protocolos do SAHMT<\/strong>/);
  assert.doesNotMatch(h.root.innerHTML, /data-ht="open"/);
  assert.equal(h.controller.goBack(), true);
  assert.match(h.root.innerHTML, /<h2 data-folder-state="active">GESTÃO DE DOCUMENTOS<\/h2>/);
  assert.equal(h.controller.goBack(), false);
  assert.deepEqual(h.calls.filter(action=>action!=='OPEN'), ['LIST', 'CONTENT', 'BEGIN', 'LIST']);
});

test('back cancels a stalled document open and ignores its late response', async t => {
  const h = trainings({holdOpen: true}); t.after(() => h.controller()); await tick();
  h.click('folder', {folder: '["Protocolos"]'}); await tick();
  h.click('open', {id: 'one'}); await tick();
  assert.equal(h.controller.goBack(), true);
  assert.equal(h.controller.goBack(), true);
  assert.match(h.root.innerHTML, /<h2 data-folder-state="active">GESTÃO DE DOCUMENTOS<\/h2>/);
  h.releaseOpen(); await tick(); await tick();
  assert.doesNotMatch(h.root.innerHTML, /ht-content-frame/);
  assert.equal(h.calls.includes('BEGIN'), false);
});

test('returning to the same folder refreshes catalog metadata', async t => {
  const h = trainings(); t.after(() => h.controller()); await tick();
  h.click('folder', {folder: '["Protocolos","Protocolos do SAHMT"]'}); await tick();
  h.click('open', {id: 'one'}); await tick(); await tick();
  h.training.title = 'Título publicado atualizado';
  h.controller.goBack(); await tick();
  assert.match(h.root.innerHTML, /<h2 data-folder-state="active">Protocolos do SAHMT<\/h2>/);
  assert.match(h.root.innerHTML, /data-ht="open" data-id="one"/);
  assert.match(h.root.innerHTML, /Título publicado atualizado/);
});

test('a disposed document controller cannot intercept the area back action', async () => {
  const h = trainings(); await tick(); h.click('folder', {folder: '["Protocolos"]'}); await tick(); h.controller();
  assert.equal(h.root.classList.contains('html-trainings'), false);
  assert.equal(h.root.classList.contains('ht-reading'), false);
  assert.equal(typeof h.controller.goBack, 'function');
  assert.equal(h.controller.goBack(), false);
});

test('management document triggers identify their own return context', () => {
  const html = renderManagementDocumentCard({id: 'one', title: 'Documento', category: 'Protocolos', driveUrl: 'https://drive.google.com/file/d/Document_123456789/view'});
  assert.match(html, /data-material-return="management"/);
});

test('shared viewer returns to the same management document and resets its label for other modules', t => {
  const previousDocument = globalThis.document;
  const events = new Map(), frame = {}, back = {textContent: 'FECHAR'};
  const edit = {addEventListener: (name, callback) => events.set('edit-' + name, callback)};
  const inactiveNotice = {querySelector: () => edit};
  let edited = 0;
  let focus = 0;
  const dialog = {open: false, prepend() {}, classList: {toggle() {}}, setAttribute() {}, querySelector: selector => selector === 'iframe' ? frame : back,
    addEventListener: (name, callback) => events.set(name, callback), removeEventListener() {},
    showModal() { this.open = true; }, close() { this.open = false; events.get('close')?.(); }, remove() {}};
  const doc = {body: {append() {}}, getElementById: () => null, createElement: tag => tag === 'dialog' ? dialog : inactiveNotice,
    addEventListener: (name, callback) => events.set('root-' + name, callback), removeEventListener() {}};
  globalThis.document = doc;
  const dispose = installMaterialViewer(doc);
  t.after(() => { dispose(); globalThis.document = previousDocument; });
  const trigger = {isConnected: true, dataset: {materialUrl: 'https://drive.google.com/file/d/Document_123456789/view', materialReturn: 'management'}, focus: () => focus++,
    hasAttribute: name => name === 'data-material-inactive' && trigger.inactive === true,
    closest: () => ({querySelector: () => ({click: () => edited++})})};
  const open = () => events.get('root-click')({target: {closest: selector => selector === '[data-open-material-viewer]' ? trigger : null}});
  open(); assert.equal(back.textContent, 'VOLTAR');
  events.get('root-click')({target: {closest: selector => selector === '[data-material-viewer-close]' ? back : null}});
  assert.equal(dialog.open, false); assert.equal(frame.src, 'about:blank'); assert.equal(focus, 1);
  trigger.inactive = true; open();
  assert.equal(inactiveNotice.hidden, false);
  assert.equal(edit.hidden, false);
  events.get('edit-click')();
  assert.equal(dialog.open, false);
  assert.equal(edited, 1);
  trigger.inactive = false; delete trigger.dataset.materialReturn;
  open(); assert.equal(back.textContent, 'FECHAR');
  assert.equal(inactiveNotice.hidden, true);
});

