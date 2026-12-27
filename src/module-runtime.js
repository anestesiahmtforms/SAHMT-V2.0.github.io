import {attachYearPicker} from './year-picker.js';
import {governanceSessionReady} from './governance-access.js';
import {withinDeadline} from './async-deadline.js';

const indicatorModules=new Set(['satisfacao-cliente','indicadores-pessoas']);
const indicatorReads=new Set(['satisfaction.open','satisfaction.people','satisfaction.phaseStatus']);

// An unrelated policy/profile refresh must not remount an open report. Capture
// the authorization context, not the revision of the entire governance policy.
function indicatorScope(item,session,folderState){
  const folders=[item.folder,...(item.id==='indicadores-pessoas'?
    ['epidemiological','climate','stress'].map(key=>item.folder+'/'+key):[])];
  return JSON.stringify([
    session.user?.uid,session.user?.email,session.user?.emailVerified,session.accountMode,
    session.profile?.uid,session.profile?.email,session.profile?.role,
    Object.entries(session.profile?.permissions||{}).sort(([a],[b])=>a.localeCompare(b)),
    folders.map(folder=>folderState(folder))
  ]);
}

// The same gate is used for cards, deep links, lazy imports and each call.
// Server permissions remain authoritative. Nothing here grants a Firebase role.
export function createModuleHost(entries, {target, folderState}) {
  const modules = new Map(entries.map(entry => ['modulo/' + entry.id, entry]));

  function resolve(route, session,reviewHome=false) {
    const item = modules.get(route);
    if (target !== 'FA' || !item?.enabled || !item.folder || !governanceSessionReady(session)
      || session.offline || session.validatingProfile || session.activityPreview
      || !session.user.providerData?.some(provider => provider?.providerId === 'google.com')) return;
    const admin = session.accountMode !== 'team' &&
      (session.profile.role === 'administrador_app' || session.profile.permissions?.admin === true);
    if (item.access !== 'members' && !(item.access === 'admin' && admin)) return;
    const state=folderState(item.folder);
    return state==='active'||((['satisfacao-cliente','indicadores-pessoas'].includes(item.id)||reviewHome&&item.placement==='home')&&admin&&state==='inactive')?item:undefined;
  }

  function cards(session, escape, controls) {
    return [...modules.keys()].map(route => {
      const item = resolve(route, session,Boolean(controls?.admin()));
      if (!item || item.placement !== 'home') return '';
      const active=folderState(item.folder)==='active';
      const button=`<button type="button" class="module-card" data-route="${escape(route)}" data-folder-state="${active?'active':'inactive'}"${active?'':' disabled'}>
        <span class="module-mark" aria-hidden="true">${escape(item.title.slice(0, 2).toUpperCase())}</span>
        <span><strong>${escape(item.title)}</strong><small>${escape(item.description)}</small></span>
        <span class="arrow" aria-hidden="true">›</span></button>`;
      return controls?controls.card(item.folder,button):button;
    }).join('');
  }

  // Return disposal immediately. Navigation can finish before import() or mount().
  function open(route, content, getSession, onRoute, controls, phaseLink=null) {
    const item = resolve(route, getSession());
    if (!item || !content?.isConnected || !onRoute()) return;
    const uid = getSession().user.uid;
    const doc = content.ownerDocument;
    const panel = doc.createElement('div');
    const lifecycle = new AbortController();
    const {signal} = lifecycle;
    const pending = new Map();
    const indicator=indicatorModules.has(item.id);
    const scope=indicator?indicatorScope(item,getSession(),folderState):null;
    let cleanup;
    const isCurrent = () => !signal.aborted && content.isConnected && onRoute()
      && getSession().user?.uid === uid && resolve(route, getSession()) === item
      && (!indicator||scope===indicatorScope(item,getSession(),folderState));

    function cancelRequests() {
      for (const call of pending.values()) call.controller.abort();
      pending.clear();
    }
    function dispose() {
      if (signal.aborted) return;
      lifecycle.abort();
      cancelRequests();
      panel.remove();
      return cleanup?.();
    }
    doc.addEventListener('visibilitychange', () => {
      if (doc.hidden) cancelRequests();
    }, {signal});

    // Only the reviewed adapter can call a service. Coalesce concurrent
    // identical actions within this view. No cache across users or navigations.
    function requester(adapter) {
      return async (action, data = {}) => {
        if (!isCurrent() || doc.hidden) throw new DOMException('Acesso interrompido', 'AbortError');
        if (!item.actions.includes(action) || !adapter) throw Error('Ação indisponível');
        const key = JSON.stringify([action, data]);
        if (pending.has(key)) return pending.get(key).promise;
        const controller = new AbortController();
        const valid = () => isCurrent() && !controller.signal.aborted && !doc.hidden;
        const call = {controller};
        const work = Promise.resolve().then(() => {
          if (!valid()) throw new DOMException('Acesso interrompido', 'AbortError');
          return adapter.request(action, data, {uid, signal: controller.signal, isCurrent: valid});
        });
        // In the indicators view even authentication/App Check or a suspended
        // WebKit transport can remain pending after fetch has been aborted.
        // Bound the caller too. Never automatically repeat a write.
        let abortListener;
        const guarded=indicator?withinDeadline(()=>Promise.race([work,new Promise((_,reject)=>{
          abortListener=()=>reject(controller.signal.reason);
          if(controller.signal.aborted)abortListener();
          else controller.signal.addEventListener('abort',abortListener,{once:true});
        })]),{
          timeoutMs:(action==='satisfaction.collection'&&data.mode==='publish'||action==='satisfaction.quarter.draft')?80000:indicatorReads.has(action)?20000:45000,
          code:'INDICATOR_TIMEOUT',onTimeout:error=>controller.abort(error)
        }):work;
        call.promise = guarded.then(result => {
          if (!valid()) throw new DOMException('Resposta descartada', 'AbortError');
          return result;
        }).finally(() => {
          if(abortListener)controller.signal.removeEventListener('abort',abortListener);
          if (pending.get(key) === call) pending.delete(key);
        });
        pending.set(key, call);
        return call.promise;
      };
    }

    async function run() {
      const [view, adapter] = await Promise.all([item.load(), item.adapter?.()]);
      if (!isCurrent()) return;
      content.replaceChildren(panel);
      // Activities may only address a direct child of the reviewed module folder.
      function activityButton(key,button) {
        if(!/^[a-z][a-z0-9-]*$/.test(key)||!isCurrent())return null;
        const folder=item.folder+'/'+key;
        const state=folderState(folder);
        if(!controls?.admin())return state==='active'?button:null;
        const toggle=controls.toggle(folder);
        if(!toggle)return null;
        const row=doc.createElement('div');
        row.className='folder-switch-row';
        row.append(button);
        row.insertAdjacentHTML('beforeend',toggle);
        return row;
      }
      const requiredPhase=phaseLink?.route===route?phaseLink:null;
      const peopleDirectory=async()=>{
        const {openQuarterly}=await import('./quarterly-ui.js');
        if(!isCurrent())return;
        const session=getSession();
        const admin=session.accountMode!=='team'&&(session.profile.role==='administrador_app'||session.profile.permissions?.admin===true);
        return openQuarterly(panel,{uid,admin,activityButton,current:isCurrent,request:requester(adapter),
          family:'people',restrictFamily:true,exit:()=>{if(isCurrent())doc.defaultView.location.hash='#/management-hub/results';}});
      };
      const close = await view.mount(panel, Object.freeze({...(item.id==='indicadores-pessoas'&&!requiredPhase?{peopleDirectory}:{}),signal, isCurrent, activityButton, attachYearPicker, requiredPhase, uid, customerEntry:item.id==='satisfacao-cliente'&&getSession().accountMode!=='team', request: requester(adapter)}));
      if (typeof close === 'function') {
        if (signal.aborted) await close();
        else cleanup = close;
      }
      if (!isCurrent()) await dispose();
    }
    void run().catch(() => {
      if (isCurrent()) content.textContent = 'Não foi possível abrir o módulo. Volte ao início e tente novamente.';
      void dispose();
    });
    if(indicator)dispose.canPreserveIndicatorView=isCurrent;
    return dispose;
  }

  const pending = route => modules.has(route) && folderState(modules.get(route).folder) === null;
  return {resolve, cards, open, pending, routes: [...modules.keys()]};
}
