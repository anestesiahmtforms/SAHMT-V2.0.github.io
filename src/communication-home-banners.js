import {escapeNoticeHtml as escapeHtml, linkedNoticeText} from './communication-notice-text.js';
import {inboxUnread,setInboxUnread} from './communication-inbox-state.js';

const MAX_INBOX_PAGES = 18;
const MAX_DISMISSED_IDS = 500;
function localDateKey(date = new Date(), timeZone = 'America/Sao_Paulo') {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({type, value}) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}
const checklistNoticeId = () => `event-checklist-conference-${localDateKey()}`;
const isChecklistConference = item => item?.id === checklistNoticeId();
const isReleasePush = id => /^release-\d{4}-\d{2}-\d{2}-(?:[A-Z]{2}|L2)-\d+$/.test(id);

function dismissedStorageKey(uid) {
  return `sahmt-communication-dismissed-v1:${encodeURIComponent(uid)}`;
}

function readDismissed(uid) {
  try {
    const value = JSON.parse(localStorage.getItem(dismissedStorageKey(uid)) || '[]');
    return new Set(Array.isArray(value) ? value.filter(id => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

function saveDismissed(uid, dismissed) {
  try {
    localStorage.setItem(dismissedStorageKey(uid), JSON.stringify([...dismissed].slice(-MAX_DISMISSED_IDS)));
  } catch {}
}

export function mountCommunicationHomeBanners(root, {client, user, inboxShortcut, isCurrent = () => true} = {}) {
  let disposed = false;
  let visibleItems = [];
  let pushedItems = [];
  let loading = false, refreshPending = false;
  let lastLoadAt = 0, resumeTimer;
  let renderedMarkup = '';
  const acknowledging = new Set();
  const acknowledgementErrors = new Map();
  const active = () => !disposed && root.isConnected && isCurrent();
  const dismissed = readDismissed(user.uid);
  const deferred = new Set();
  let footerReady=false, footerTimer, observer;
  const copy=document.querySelector?.('.home-welcome__copy');
  function checkFooter(timeout=false){
    if(!active()||footerReady)return;
    if(copy&&!timeout&&!copy.dataset.weekReady&&!copy.dataset.weekSettled)return;
    const flight=document.querySelector?.('[data-luna][data-injecting]');
    if(flight){
      observer?.disconnect();
      observer=new MutationObserver(()=>checkFooter(true));
      observer.observe(flight,{attributes:true,attributeFilter:['data-injecting']});
      return;
    }
    footerReady=true;
    if(footerTimer)clearTimeout(footerTimer);
    observer?.disconnect();
    render(visibleItems);
  }
  if(copy){
    observer=new MutationObserver(()=>checkFooter());
    observer.observe(copy,{attributes:true,attributeFilter:['data-week-ready','data-week-settled']});
    footerTimer=setTimeout(()=>checkFooter(true),5000);
  }
  function rank(item){
    if(item.audienceType==='USER')return 0;
    if(item.audienceType==='GROUP'&&!item.audienceValue?.startsWith('institutional-'))return 1;
    if(['AREA','ROLE','GROUP'].includes(item.audienceType))return 2;
    return item.category==='INFORMAÇÃO INSTITUCIONAL'?4:3;
  }
  const urgent=m=>m.priority==='URGENT'||m.category==='AVISO URGENTE';
  const compare=(a,b)=>Number(urgent(b))-Number(urgent(a))||rank(a)-rank(b)||
    Number(b.priority==='HIGH')-Number(a.priority==='HIGH')||b.publishAt-a.publishAt||a.id.localeCompare(b.id);



  let nextUnreadCheck=0,checkingUnread=false,checkAgain=false,unreadCursor='';
  function unread(value){
    if(!inboxShortcut||!active())return;
    setInboxUnread(user.uid,value);
    inboxShortcut.dataset.unread=String(value);
    if(inboxShortcut===root){document.dispatchEvent(new Event('sahmt-ane-inbox'));return;}
    if(value)inboxShortcut.setAttribute('aria-label','Mensagens recebidas — há mensagens não lidas');
    else inboxShortcut.removeAttribute('aria-label');
  }

  async function checkUnread(force){
    if(!inboxShortcut||!active()||document.visibilityState==='hidden')return;
    if(checkingUnread){if(force)checkAgain=true;return;}
    if(!force&&Date.now()<nextUnreadCheck)return;
    checkingUnread=true;
    nextUnreadCheck=Date.now()+30000;
    if(force)unreadCursor='';
    let cursor=unreadCursor;
    try{
      // Leave headroom in FF for the Home checklist and regular user actions.
      for(let page=0;page<10;page++){
        if(!active()||document.visibilityState==='hidden')return;
        const result=await client.request('INBOX',{individual:true,unreadOnly:true,cursor});
        if(!active()||typeof result.hasUnread!=='boolean')return;
        if(result.hasUnread||!result.cursor){unreadCursor='';unread(result.hasUnread);return;}
        if(result.cursor===cursor)return;
        cursor=result.cursor;
        unreadCursor=cursor;
      }
    }catch{
      nextUnreadCheck=0;
      // A transient connection failure must not mark messages as seen.
    }finally{
      checkingUnread=false;
      if(checkAgain){checkAgain=false;void checkUnread(true);}
    }
  }
  function render(items) {
    if (!active()) return;
    const merged = new Map(items.map(item => [item.id, item]));
    for (const item of pushedItems) if (!merged.has(item.id)) merged.set(item.id, item);
    visibleItems = [...merged.values()].filter(m=>!dismissed.has(m.id)&&!m.activity&&
      (!m.status||m.status==='published')&&(!m.expiresAt||m.expiresAt>Date.now())&&
      (!m.id.startsWith('event-checklist-conference-')||isChecklistConference(m))).sort(compare);
    if(!footerReady)return;
    if(root.dataset&&root.dataset.pending!==String(visibleItems.length)){
      root.dataset.pending=String(visibleItems.length);
      document.dispatchEvent(new Event('sahmt-ane-inbox'));
    }
    const queue=visibleItems.filter(m=>!deferred.has(m.id));
    const markup = queue.slice(0,1).map(item => {
      const checklistConference = item.id.startsWith('event-checklist-conference-');
      return `<article class="comm-home-notice${urgent(item) ? ' comm-home-notice--urgent' : ''}${checklistConference ? ' comm-home-notice--checklist-conference' : ''}" role="status" aria-label="${checklistConference ? 'Conferência do Checklist' : 'Novo aviso institucional'}">
        <header><strong>ANE · ${urgent(item) ? "URGENTE · " : ""}${checklistConference ? "Conferência do Checklist" : ["Para você","Para seu grupo","Para sua equipe","Para todos","Informativo"][rank(item)]}</strong><span>${queue.length} pendente${queue.length===1?"":"s"}</span></header>
        <h2>${escapeHtml(item.title)}</h2><p>${linkedNoticeText(item.message)}</p>
        ${item.linkUrl&&/^https:\/\//.test(item.linkUrl)?`<a class="comm-home-notice__destination" href="${escapeHtml(item.linkUrl)}"${item.linkUrl.startsWith('https://anestesiahmtforms.github.io/')?'':' target="_blank" rel="noopener noreferrer"'}>${escapeHtml(item.linkLabel||'ABRIR DESTINO')}</a>`:''}
        <p class="comm-home-notice__ack-status" role="status">${escapeHtml(acknowledgementErrors.get(item.id) || '')}</p><button type="button" class="comm-home-notice__ack" data-ack-comm="${escapeHtml(item.id)}" ${acknowledging.has(item.id) ? 'disabled' : ''}>${acknowledging.has(item.id) ? 'REGISTRANDO…' : 'Entendi'}</button>
        ${checklistConference ? '' : `<button type="button" data-dismiss-comm="${escapeHtml(item.id)}">Lembrar depois</button><a class="comm-home-notice__details" href="#/communications/message/${encodeURIComponent(item.id)}">ABRIR COMUNICAÇÃO</a>`}
      </article>`;
    }).join('');
    if (markup !== renderedMarkup) {
      root.innerHTML = markup;
      root.scrollTop=0;
      renderedMarkup = markup;
    }
  }

  async function appendPushedMessage(id) {
    if ((id !== checklistNoticeId() && !isReleasePush(id)) || dismissed.has(id) || !active() || visibleItems.some(item => item.id === id)) return;
    try {
      const result = await client.request('MESSAGE', {id});
      if (!active() || result.message?.id !== id || result.message.status !== 'published') return;
      pushedItems = [result.message, ...pushedItems.filter(item => item.id !== id)].slice(0, 5);
      render(visibleItems);
    } catch {
      // The server also returns the eligible message on the next Home visit.
    }
  }

  async function load(force=false) {
    if(force){if(resumeTimer!==undefined)clearTimeout(resumeTimer);resumeTimer=undefined;}
    if (loading || !active() || document.visibilityState === 'hidden') return;
    loading = true;
    lastLoadAt = Date.now();
    let cursor = '';
    let pages = 0;
    let loadFailed = false;
    const items = [];
    const seen = new Set();

    try {
      do {
        if (!active() || document.visibilityState === 'hidden') return;
        const combined=!!client.economy&&!!inboxShortcut&&!cursor;
        const result = await client.request('INBOX', {ane:true,todayChecklist:true,recent:true,chronological:true,cursor,...(combined?{summary:true,force}:{})});
        if(combined&&active()){
          const info=result.unread;
          if(typeof info?.hasUnread==='boolean'&&(info.hasUnread||!info.cursor)){
            unreadCursor='';nextUnreadCheck=Date.now()+30000;unread(info.hasUnread);
          }else{
            unreadCursor=info?.cursor||'';nextUnreadCheck=0;void checkUnread(false);
          }
        }
        if (!active()) return;
        for (const item of result.items || []) {
          if (typeof item?.id === 'string' && !seen.has(item.id)) {
            seen.add(item.id);
            items.push(item);
          }
        }
        cursor = typeof result.cursor === 'string' ? result.cursor : '';
        pages++;
        if(!cursor||(!result.ane&&items.every(isChecklistConference)))render(items);
      } while (cursor && pages < MAX_INBOX_PAGES);
    } catch(error) {
      if(active()&&lastLoadAt&&client.economy&&[401,403].includes(error?.status)){
        pushedItems=[];visibleItems=[];items.length=0;
      }
      // Home refresh failures are silent: preserve already loaded notices without
      // repeatedly presenting a connection warning every time the app resumes.
      loadFailed = true;
    } finally {
      loading = false;
      if(refreshPending){refreshPending=false;void load(true);}
    }
    if (active()) render(loadFailed && !items.length ? visibleItems : items);
  }

  const onClick = event => {
    const acknowledge = event.target.closest('[data-ack-comm]');
    if (acknowledge && root.contains(acknowledge)) {
      const id = acknowledge.dataset.ackComm;
      if (!id || acknowledging.has(id)) return;
      acknowledging.add(id);
      acknowledgementErrors.delete(id);
      render(visibleItems);
      const item=visibleItems.find(m=>m.id===id);
      void client.request('MESSAGE_READ', item?.audienceType==='USER'?{id,individual:true}:{id}).then(result => {
        if (!active()) return;
        if (result.recorded !== true && !result.legacy) throw new Error('O servidor ainda não confirmou o registro de leitura. Tente novamente.');
        dismissed.add(id);
        saveDismissed(user.uid, dismissed);
        acknowledgementErrors.delete(id);
        void checkUnread(true);
      }).catch(error => {
        if (active()) acknowledgementErrors.set(id, ['COMM_SESSION_INVALID','COMM_IDENTITY_MISMATCH'].includes(error.code)
          ? 'Conecte sua conta à Central para registrar a leitura.'
          : error.message || 'Não foi possível registrar a leitura. Tente novamente.');
      }).finally(() => {
        acknowledging.delete(id);
        if (active()) render(visibleItems);
      });
      return;
    }
    const button = event.target.closest('[data-dismiss-comm]');
    if (!button || !root.contains(button)) return;
    const id = button.dataset.dismissComm;
    if (typeof id !== 'string') return;
    deferred.add(id);
    render(visibleItems);
  };

  const onServiceWorkerMessage = event => {
    const data = event.data;
    if (data?.source === 'SAHMT_FF' && data.type === 'NEW_COMMUNICATION') {
      if(isReleasePush(data.communicationId)||data.communicationId===checklistNoticeId())void appendPushedMessage(data.communicationId);
      else if(loading)refreshPending=true;
      else void load(true);
      if(!client.economy||isReleasePush(data.communicationId)||data.communicationId===checklistNoticeId())void checkUnread(true);
    }
  };

  const onResume = () => {
    if (!active()) return;
    if (document.visibilityState === 'hidden') {
      if(resumeTimer!==undefined)clearTimeout(resumeTimer);resumeTimer=undefined;
      nextUnreadCheck=0;lastLoadAt=0;return;
    }
    if (lastLoadAt && Date.now() - lastLoadAt <= 2000) return;
    const start=()=>{
      resumeTimer=undefined;
      if(!active()||document.visibilityState==='hidden')return;
      if(!client.economy)void checkUnread(false);
      if(loading)refreshPending=true;
      else void load();
      void client.refreshPushRegistration?.().catch(() => {});
    };
    // Collapse transient Home mounts and focus/visibility pairs. Pushes bypass this delay.
    if(client.economy&&inboxShortcut){
      if(resumeTimer===undefined)resumeTimer=setTimeout(start,180);
    }else start();
  };

  const review=()=>{deferred.clear();render(visibleItems);};
  root.addEventListener('ane-review',review);
  root.addEventListener('click', onClick);
  navigator.serviceWorker?.addEventListener('message', onServiceWorkerMessage);
  document.addEventListener('visibilitychange', onResume);
  const onFocus=()=>{
    // A slow inbox request already covers focus. A real hide resets lastLoadAt,
    // and a push still explicitly queues a fresh read.
    if(loading&&lastLoadAt)return;
    const level=client.economy?.()?.level()||0;
    if(!lastLoadAt||!inboxShortcut||Date.now()-lastLoadAt>=[30000,60000,120000,300000,900000][level])onResume();
  };
  window.addEventListener('focus', onFocus);
  const cached=inboxShortcut?inboxUnread(user.uid):undefined;
  if(cached!==undefined)unread(cached);
  checkFooter();
  onResume();
  return () => {
    disposed = true;
    if(resumeTimer!==undefined)clearTimeout(resumeTimer);
    observer?.disconnect();
    if(footerTimer)clearTimeout(footerTimer);
    root.removeEventListener('ane-review',review);
    root.removeEventListener('click', onClick);
    navigator.serviceWorker?.removeEventListener('message', onServiceWorkerMessage);
    document.removeEventListener('visibilitychange', onResume);
    window.removeEventListener('focus', onFocus);
    root.replaceChildren();
    client.dispose();
  };
}
