const names={personal:'Pessoal',public:'Público',management:'Gestão'};
const hints={personal:'Só você verá o lembrete e o halo azul na sigla.',public:'Todos os grupos com acesso à escala verão o lembrete e o halo azul na sigla.',management:'Somente Márcio Henrique e Francisco Tadeu verão o lembrete e o halo azul na sigla.'};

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
    const audience=add('fieldset','',panel);add('legend','Quem pode ver?',audience);
    const hint=add('small',hints.personal,panel);
    let scope='personal',id=crypto.randomUUID();
    for(const [key,name] of Object.entries(names)){
     const choice=add('label','',audience);
     const radio=add('input','',choice);radio.type='radio';radio.name='schedule-reminder-audience';radio.value=key;radio.checked=key===scope;
     choice.append(name);radio.onchange=()=>{scope=key;hint.textContent=hints[key];id=crypto.randomUUID();};
    }
    field.oninput=()=>{id=crypto.randomUUID();};
    const save=add('button','Salvar lembrete',panel);save.type='button';save.className='primary-button';
    save.onclick=()=>{
     if(!field.value.trim()){status.textContent='Escreva o lembrete antes de salvar.';field.focus();return;}
     void mutate({action:'save',scope,text:field.value.trim(),id},'Lembrete salvo · '+names[scope]);
    };
   }
   for(const n of notes().slice().reverse()){
    const article=add('article','',panel);
    add('strong',n.sigla+' · '+names[n.scope],article);
    add('p',n.text,article);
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
