import {readerDocument} from './html-training-model.js';

export async function documentLinks(api,valid,team,uid){
 const {trainings}=await api('LIST',{});
 if(!valid())return [];
 return trainings.flatMap(row=>{
  if(row.status!=='PUBLISHED'||!row.id||!row.title||!Number.isSafeInteger(row.version))return [];
  const path=[row.category,row.subcategory,...(Array.isArray(row.folderPath)?row.folderPath:[])].filter(Boolean);
  const restricted=row.audienceGroup==='RESTRICTED'||path.some(x=>/restrito|privado/i.test(x));
  if(!['GENERAL','RESTRICTED'].includes(row.audienceGroup)||restricted&&!team)return [];
  async function load(signal){
   if(!valid())throw Error('SESSION_CHANGED');
   const {sections,revision}=await api('CONTENT',{trainingId:row.id,version:row.version},{signal});
   if(!valid()||revision!==row.version||!sections?.length)throw Error('CONTENT_UNAVAILABLE');
   return sections;
  }
  return [{key:'document:'+row.id+':'+row.version,title:row.title,
   group:['Documentos',...new Set(path),'Somente leitura'].join(' · '),
   terms:'acervo documento '+path.map(x=>String(x).replace(/s\b/g,'')).join(' '),
   async extract(signal){
    const sections=await load(signal);
    return sections.map(({title,html},index)=>{
     const template=document.createElement('template');
     template.innerHTML=html;
     const root=template.content;
     root.querySelectorAll('script,style,template,iframe,object,form,svg,noscript,[hidden]').forEach(n=>n.remove());
     root.querySelectorAll('p,br,li,td,th,div,h1,h2,h3,h4,h5,h6,section').forEach(n=>n.after(' '));
     const text=((title||'')+' '+root.textContent).replace(/\s+/g,' ').trim();
     return {title,index,text,fold:text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()};
    });
   },
   async read(){
    const sections=await load();
    return sections.map(section=>({title:section.title||row.title,body:readerDocument(section.html,uid,new Date().toLocaleDateString('pt-BR'))}));
   }}];
 });
}

export async function catalog({external,user,ready,team}){
 const {createHtmlTrainingApi,createHtmlTrainingClient}=await import('./html-training.js');
 if(!ready())return [];
 if(external)return documentLinks((await createHtmlTrainingClient(user)).api,ready,team,user.uid);
 const {waitForGoogleProjectSession,getGoogleProjectAuth}=await import('./google-project-auth-runtime.js');
 if(!await waitForGoogleProjectSession('FB',{isCurrent:ready})||!ready())throw Error('FB_SESSION_REQUIRED');
 return documentLinks(createHtmlTrainingApi(getGoogleProjectAuth('FB'),user.uid,ready),ready,team,user.uid);
}
