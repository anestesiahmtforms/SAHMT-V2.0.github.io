import {graFolderEnabled,graPathOpen} from './gra-folders.js';

export function createGraFolderControls({request,admin,current,onChange}){
 let policy,loading,saving=false;
 const controls=new Map();
 const allowed=path=>admin()||graPathOpen(policy,path);
 const load=async(force=false)=>{
  if(loading)return loading;
  if(!force&&policy)return policy;
  loading=request('folders',{}).then(next=>{
   if(current()&&next.version>=(policy?.version??0)){policy=next;paint();}
   return policy;
  }).finally(()=>{loading=null;});
  return loading;
 };
 function paint(){
  for(const [button,{path,label,toggle}] of controls){
   if(!button.isConnected){controls.delete(button);continue;}
   button.hidden=!allowed(path);
   if(!toggle)continue;
   const active=graFolderEnabled(policy,path);
   const title=(active?'Desativar ':'Ativar ')+label;
   toggle.setAttribute('aria-label',title);
   toggle.setAttribute('aria-checked',String(active));
   toggle.title=title;
   toggle.disabled=saving||!policy;
   toggle.dataset.state=!policy?'unknown':active?'active':'inactive';
  }
 }
 function attach(button,path,{id,label=button.textContent.trim(),status}={}){
  let toggle=null;
  if(admin()){
   const row=document.createElement('div');
   row.className='folder-switch-row gra-folder-row';
   button.replaceWith(row);
   toggle=document.createElement('button');
   toggle.type='button';toggle.className='folder-switch';toggle.setAttribute('role','switch');
   toggle.dataset.graSwitch=path;
   toggle.innerHTML='<span aria-hidden="true"></span>';
   row.append(button,toggle);
   toggle.onclick=async()=>{
    if(!current()||!admin()||saving||!policy)return;
    const enabled=!graFolderEnabled(policy,path);
    saving=true;toggle.setAttribute('aria-busy','true');paint();
    status.textContent='Salvando acesso…';
    try{
     const next=await request('folderSet',{path,id,enabled,version:policy.version});
     if(!current())return;
     policy=next;
     status.textContent=!enabled?'Acesso da equipe desativado.':
      !graPathOpen(policy,path)?'Controle ativado. A pasta superior continua desativada.':
      'Acesso ativado. As demais escolhas foram mantidas.';
     onChange?.(path);
    }catch(error){
     if(!current())return;
     status.textContent=error.code==='FI_ACTION_CHANGED'?'O acesso mudou em outra sessão. Confira a chave antes de tentar novamente.':'Não foi possível confirmar a alteração. Confira a chave antes de tentar novamente.';
     try{await load(true);}catch{policy=null;status.textContent='Acesso indisponível. Reabra as análises para consultar novamente.';}
    }finally{
     saving=false;toggle.removeAttribute('aria-busy');if(current())paint();
    }
   };
  }
  controls.set(button,{path,label,toggle});
  paint();
 }
 return {load,attach,allowed,open:path=>graPathOpen(policy,path)};
}
