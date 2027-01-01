const names={personal:'Pessoal',public:'Público',management:'Gestão'};


const stateLabel=n=>n.pending?'Com pendências':'Sem pendências';
function noteButton(article,n,change){
 article.dataset.pending=String(!!n.pending);
 const header=document.createElement('strong'),body=document.createElement('span');
 header.textContent=n.sigla+' · '+names[n.scope]+' · '+stateLabel(n);
 body.textContent=n.text;
 const content=document.createElement(n.id&&change?'button':'div');
 content.className='reminder-content';
 content.append(header,body);
 if(n.id&&change){
  content.type='button';
  const hint=document.createElement('small');
  hint.textContent='Alterar situação';
  content.append(hint);
  content.onclick=()=>{
   if(confirm('Marcar como “'+stateLabel({pending:!n.pending})+'”?'))change(content);
  };
 }
 article.replaceChildren(content);
}
async function call(uid,input){
 const [{auth},{appCheckReady},{sessionEndpoint}]=await Promise.all([import('./firebase-auth.js'),import('./firebase-app.js'),import('./firebase-config-fj.js')]);
 const user=auth.currentUser;
 if(!user||user.uid!==uid)throw Error('SESSION');
 const headers={Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'};
 const check=await appCheckReady;
 if(check)headers['X-Firebase-AppCheck']=(await (await import('firebase/app-check')).getToken(check)).token;
 if(user!==auth.currentUser)throw Error('SESSION');
 const res=await fetch(new URL('/v1/schedule-reminders',sessionEndpoint),{method:'POST',headers,body:JSON.stringify(input),credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)});
 const data=await res.json();
 if(!res.ok||user!==auth.currentUser||data.date!==input.date)throw Error(data.code||'SESSION');
 return data;
}
export function reminderController({uid,email,current,request=call}){
 let day='',candidate,view,pending,seq=0,grid,positions,card,failed=false;
 function paint(){
  if(!current()||!grid)return;
  const visible=new Set(view?.notes.map(n=>n.sigla));
  grid.querySelectorAll('[data-schedule-position-index]').forEach(b=>{
   const marks=positions[Number(b.dataset.schedulePositionIndex)]?.siglas.filter(s=>visible.has(s))||[];
   b.classList.toggle('has-reminder',!!marks.length);
   if(marks.length)b.setAttribute('aria-description','Lembretes · '+marks.join(', '));
   else b.removeAttribute('aria-description');
  });
  card?.();
 }
 async function load(){
  const token=++seq;
  failed=false;
  try{
   const data=await request(uid,{action:'read',date:day,own:candidate});
   if(current()&&seq===token)view=data;
  }catch{if(seq===token)failed=true;}
  finally{if(seq===token){pending=null;paint();}}
 }
 function update(host,date,items,contacts){
  grid=host;positions=items;
  const own=contacts.find(c=>email&&c.active!==false&&c.email?.trim().toLowerCase()===email.toLowerCase())?.sigla;
  if(day!==date||own!==candidate){
   if(day!==date)card=null;
   day=date;candidate=own;view=null;
   pending=load();
  }
  paint();
 }
 function attach(actions,context){
  const date=context.date,members=context.groupSiglas;
  const add=(tag,text,parent=actions)=>{
   const node=document.createElement(tag);node.textContent=text;parent.append(node);return node;
  };
  const button=add('button','Lembretes');button.type='button';button.className='secondary-button';button.hidden=true;
  const panel=add('section','');panel.className='schedule-reminders';panel.hidden=true;
  const active=()=>current()&&date===day&&actions.isConnected&&card===refresh;
  const own=()=>view?.own&&members.includes(view.own);
  const notes=()=>view?.notes.filter(r=>members.includes(r.sigla))||[];
  function refresh(){
   if(!active())return;
   button.hidden=!failed&&!own()&&!notes().length;
   if(failed)button.textContent='Lembretes · tentar novamente';
   else button.textContent='Lembretes'+(notes().length?' ('+notes().length+')':'');
   button.disabled=!!pending;
  }
  card=refresh;refresh();
  button.onclick=async()=>{
   if(!active())return;
   if(failed){button.disabled=true;pending=load();await pending;if(failed||button.hidden||!active())return;}
   panel.hidden=!panel.hidden;button.setAttribute('aria-expanded',String(!panel.hidden));
   if(!panel.hidden)show();
  };
  function show(message=''){
   if(!active())return;
   panel.replaceChildren();
   const dateLabel=date.split('-').reverse().join('/');
   add('strong','Lembretes · '+dateLabel,panel);
   const status=add('p',message,panel);status.setAttribute('role','status');
   async function mutate(input,success){
    if(!active()||panel.inert)return;
    panel.inert=true;button.disabled=true;status.textContent='Salvando…';
    try{
     const result=await request(uid,{...input,date,own:view.own});
     if(!current()||day!==date)return;
     view=result;paint();
     if(active())show(success);
    }catch(e){
     if(active())status.textContent=e.message==='DOMAIN_REMINDER_LIMIT'?'Limite de lembretes do dia atingido.':
      e.message==='DOMAIN_REMINDER_CHANGED'?'Outra alteração foi salva. Tente novamente.':'Não foi possível confirmar. Verifique a conexão e tente novamente.';
    }finally{panel.inert=false;button.disabled=false;}
   }
   if(own()){
    const label=add('label','Anotação para '+view.own,panel);
    const field=add('textarea','',label);field.rows=3;field.maxLength=600;field.placeholder='Escreva seu lembrete';
    let scope='personal',id=crypto.randomUUID();
    const state=add('fieldset','',panel);add('legend','Situação',state);
    let unresolved=false;
    for(const flag of [true,false]){
     const choice=add('label','',state);
     const radio=add('input','',choice);radio.type='radio';radio.name='schedule-reminder-state';
     radio.checked=!flag;radio.value=String(flag);
     radio.onchange=()=>{unresolved=flag;id=crypto.randomUUID();};
     choice.append(stateLabel({pending:flag}));
    }
    const audience=add('fieldset','',panel);add('legend','Quem pode ver?',audience);

    for(const [key,name] of Object.entries(names)){
     const choice=add('label','',audience);
     const radio=add('input','',choice);radio.type='radio';radio.name='schedule-reminder-audience';radio.value=key;radio.checked=key===scope;
     choice.append(name);radio.onchange=()=>{scope=key;id=crypto.randomUUID();};
    }
    field.oninput=()=>{id=crypto.randomUUID();};
    const save=add('button','Salvar lembrete',panel);save.type='button';save.className='primary-button';
    save.onclick=()=>{
     if(!field.value.trim()){status.textContent='Escreva o lembrete antes de salvar.';field.focus();return;}
     void mutate({action:'save',scope,pending:unresolved,text:field.value.trim(),id},'Lembrete salvo · '+names[scope]);
    };
   }
   for(const n of notes().slice().reverse()){
    const article=add('article','',panel);
    noteButton(article,n,own()&&view.own===n.sigla?
     ()=>mutate({action:'status',id:n.id,pending:!n.pending},'Situação atualizada.'):null);
    if(n.id&&own()&&view.own===n.sigla){
     const remove=add('button','Remover',article);remove.type='button';remove.className='secondary-button';
     remove.onclick=()=>{if(confirm('Remover este lembrete de '+dateLabel+'?'))void mutate({action:'remove',id:n.id},'Lembrete removido.');};
    }
   }
   panel.scrollIntoView({block:'nearest'});
  }
 }
 return {update,attach,reset(){seq++;view=null;day='';card=null;pending=null;grid=null;}};
}

export async function readReminderAlerts(uid,date,request=call){
 const notes=[];
 let cursor,through;
 do{
  const page=await request(uid,{action:'alerts',date,...(cursor?{cursor}:{})});
  if(page.date!==date||!page.through||!Array.isArray(page.notes)||
    (page.next&&(page.next>=date||page.next<=(cursor||''))))throw Error('PAGE');
  through=page.through;
  notes.push(...page.notes);
  cursor=page.next;
 }while(cursor);
 return {date,through,notes};
}
export function showRecentReminders({uid,signal,date,alerts,request=call}){
 if(signal.aborted||document.getElementById('ane-reminders'))return;
 const dialog=document.createElement('dialog');
 dialog.id='ane-reminders';
 dialog.setAttribute('aria-labelledby','ane-reminders-title');
 dialog.innerHTML='<h2 id="ane-reminders-title">Meus Lembretes</h2><p role="status">Últimos três meses e próximos 12 meses</p><section aria-label="Lembretes por data"></section><button type="button" hidden>Tentar novamente</button><button type="button" autofocus>Fechar</button>';
 const status=dialog.querySelector('p'),list=dialog.querySelector('section');
 const [retry,close]=dialog.querySelectorAll('button');
 const dispose=()=>{signal.removeEventListener('abort',dispose);dialog.remove();};
 signal.addEventListener('abort',dispose,{once:true});
 dialog.onclose=dispose;
 close.onclick=()=>dialog.close();
 document.body.append(dialog);
 dialog.showModal();
 const format=d=>d.split('-').reverse().join('/');
 function add(parent,tag,text){
  const el=document.createElement(tag);
  el.textContent=text;
  parent.append(el);
 }
 async function load(){
  retry.hidden=true;
  status.textContent=alerts?'Alertas de hoje':'Buscando lembretes dos últimos três meses e dos próximos 12 meses…';
  const notes=[];
  let cursor,from,to;
  try{
   if(alerts){
    notes.push(...alerts.notes);
   }else do{
    const page=await request(uid,{action:'recent',date,includeFuture:true,...(cursor?{cursor}:{})});
    if(!dialog.open||signal.aborted)return;
    if(!page.from||!page.to||!Array.isArray(page.notes)||page.next&&(page.next<=(cursor||page.from)||page.next>page.to))throw Error('PAGE');
    from=page.from;to=page.to;
    notes.push(...page.notes);
    cursor=page.next;
   }while(cursor);
   notes.sort((a,b)=>b.date.localeCompare(a.date)||b.at-a.at);
   const range=alerts?'Alertas de hoje':format(from)+' a '+format(to);
   status.textContent=notes.length?range+' · '+notes.length+(notes.length===1?' lembrete':' lembretes'):'Nenhum lembrete de '+range+'.';
   let groupDate;
   list.replaceChildren();
   for(const note of notes){
    if(groupDate!==note.date){
     groupDate=note.date;
     const prefix=!alerts?'':groupDate<date?'Vencido · ':groupDate===date?'Hoje · ':'';
     add(list,'h3',prefix+format(groupDate));
    }
    const item=document.createElement('article');
    async function change(button){
     if(button.disabled||!dialog.open||signal.aborted)return;
     button.disabled=true;
     try{
      const data=await request(uid,{action:'status',own:note.sigla,id:note.id,date:note.date,pending:!note.pending});
      if(!dialog.open||signal.aborted)return;
      const saved=data.notes.find(n=>n.id===note.id&&n.sigla===note.sigla);
      if(!saved)throw Error('MISSING');
      note.pending=saved.pending;
      noteButton(item,note,change);
      status.textContent=range+' · Situação atualizada · '+stateLabel(note);
     }catch{button.disabled=false;status.textContent='Não foi possível alterar a situação. Tente novamente.';}
    }
    noteButton(item,note,change);
    list.append(item);
   }
  }catch{
   status.textContent='Não foi possível consultar os lembretes do período.';
   retry.hidden=false;
  }
 }
 retry.onclick=load;
 void load();
}
