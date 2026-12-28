import {markFirstPhase} from './ane-indicators.js';
import {localDateKey} from './schedule-date.js';

export function combinedProgress(colors){
  if(!colors.length||colors.every(c=>c==='red'))return 'red';
  return colors.every(c=>c==='green')?'green':'yellow';
}

export function progressFor(rows,key,expected=[]){
  const [field,value]=key.split(':');
  const items=field==='all'?rows:rows.filter(r=>r[field]===value);
  const colors=items.flatMap(r=>[r.first,r.second]);
  if(['family','area','all'].includes(field)){
    const covered=new Set(items.map(r=>r.id));
    if(expected.some(r=>(field==='all'||r[field]===value)&&!covered.has(r.id)))colors.push('red');
  }
  return combinedProgress(colors);
}

const labels={red:'Não iniciado',yellow:'Em andamento',green:'Concluído'};
export function installActivityColors(doc,getSession,read,readPhases){
  let scope,queue=false;
  const cache=new Map(),pending=new Map(),summaries=new Map();
  // Only reuse states seen in this session. Home must not open producers or poll paused folders.
  function paintSummaries(){
    for(const source of doc.querySelectorAll('[data-progress-source][data-progress-color]')){
      const {progressSource,progressColor}=source.dataset;
      if(source.dataset.progressEmpty==='true')summaries.delete(progressSource);
      else if(Object.hasOwn(labels,progressColor))summaries.set(progressSource,progressColor);
    }
    for(const card of doc.querySelectorAll('.module-card[data-route="checklist"],.module-card[data-route="occurrences"],[data-progress-summary]')){
      const key=card.dataset.progressSummary||card.dataset.route;
      const color=summaries.get(key==='functional'?'functional-topics':key)||'red';
      if(card.dataset.progressColor!==color)card.dataset.progressColor=color;
      const description=card.dataset.progressDescription??card.getAttribute('aria-description')??'';
      card.dataset.progressDescription=description;
      card.setAttribute('aria-description',[description,labels[color]].filter(Boolean).join(' · '));
    }
  }
  function reset(){
    for(const task of pending.values())task.abort();
    pending.clear();cache.clear();
  }
  function update(){
    queue=false;
    const session=getSession(),uid=session?.user?.uid;
    const key=JSON.stringify([uid,localDateKey(),session?.accountMode,session?.profile?.role,session?.profile?.permissions?.admin]);
    if(scope!==key){
      reset();summaries.clear();scope=key;
      for(const button of doc.querySelectorAll('button[data-indicator-progress]')){
        delete button.dataset.progressColor;button.removeAttribute('aria-description');
        markFirstPhase(button,[],null);
      }
    }
    if(uid&&session.status==='signed-in')paintSummaries();
    const years=new Map();
    if(uid&&session.status==='signed-in')for(const button of doc.querySelectorAll('button[data-indicator-progress]')){

      const year=Number(button.dataset.progressYear||localDateKey().slice(0,4));
      if(!Number.isInteger(year)||year<2026||year>2099)continue;
      // Inactive folders never trigger a background request.
      if(button.closest('[data-folder-state="inactive"]')){
        markFirstPhase(button,[],null);
        const snapshot=cache.get(year);
        const color=snapshot?progressFor(snapshot.rows,button.dataset.indicatorProgress,snapshot.expected):'red';
        button.dataset.progressColor=color;
        button.setAttribute('aria-description',labels[color]);
        continue;
      }
      if(!years.has(year))years.set(year,[]);
      years.get(year).push(button);
    }
    for(const [year,task] of pending)if(!years.has(year)){task.abort();pending.delete(year);}
    for(const [year,buttons] of years){
      const cached=cache.get(year);
      if(cached){
        for(const button of buttons){
          markFirstPhase(button,cached.rows,cached.active);
          const color=progressFor(cached.rows,button.dataset.indicatorProgress,cached.expected);
          button.dataset.progressColor=color;
          button.setAttribute('aria-description',labels[color]);
        }
        if(Date.now()-cached.at<60000)continue;
      }
      // Home can reuse the last confirmed summary without opening any activity.
      if(buttons.every(b=>b.dataset.indicatorProgress==='all:*')||pending.has(year))continue;
      const controller=new AbortController();
      pending.set(year,controller);
      void read(uid,year,controller.signal).then(({progress,expected})=>{
        if(controller.signal.aborted||!Array.isArray(progress)||getSession()?.user?.uid!==uid||getSession()?.accountMode!==session.accountMode)return;
        const snapshot={rows:progress,expected,at:Date.now()};
        cache.set(year,snapshot);schedule();
        if(readPhases&&progress.length)return readPhases(uid,progress,controller.signal).then(active=>{
          if(controller.signal.aborted||cache.get(year)!==snapshot||getSession()?.user?.uid!==uid)return;
          snapshot.active=active;schedule();
        });
      }).catch(()=>{}).finally(()=>{if(pending.get(year)===controller)pending.delete(year);});
    }
  }
  function schedule(){if(!queue){queue=true;queueMicrotask(update);}}
  const selector='[data-indicator-progress],[data-progress-source],[data-progress-summary],.module-card[data-route="checklist"],.module-card[data-route="occurrences"]';
  const observer=new MutationObserver(changes=>{
    if(changes.some(c=>c.type==='attributes'?c.attributeName!=='data-progress-color'||c.target.hasAttribute('data-progress-source'):[...c.addedNodes,...c.removedNodes].some(n=>
      n.nodeType===1&&(n.matches(selector)||n.querySelector(selector)))))schedule();
  });
  observer.observe(doc.body,{subtree:true,childList:true,attributes:true,attributeFilter:['data-indicator-progress','data-progress-year','data-folder-state','data-progress-source','data-progress-color']});
  doc.addEventListener('indicator-updated',()=>{reset();schedule();});
  schedule();
  return ()=>{reset();schedule();};
}
