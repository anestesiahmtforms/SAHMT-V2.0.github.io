import {QMENTUM_DISPLAY_TITLE} from './qmentum-catalog.js';
import {reportPeriod,peopleIndicators,fileFamily,periodOptions,periodKey,quarterEnded,quarterlyIndicators,quarterlyDisplayFamily,quarterlyAccessPath} from './quarterly-catalog.js';
import {localDateKey} from './schedule-date.js';
import {attachYearPicker,currentSahmtYear} from './year-picker.js';
import {mountIndicator} from './modules/satisfacao-cliente/index.js';

const titles={people:'Indicadores da Gestão Administrativa',qmentum:QMENTUM_DISPLAY_TITLE,rops:'Práticas Organizacionais (ROPs)',strategy:'Indicadores do Planejamento Estratégico',quality:'Qualidade Assistencial'};
const headings={people:'GESTÃO ADMINISTRATIVA · ANÁLISE ANUAL',qmentum:'INDICADORES OBRIGATÓRIOS · ANÁLISE TRIMESTRAL',rops:'PRÁTICAS ORGANIZACIONAIS · ANÁLISE TRIMESTRAL',strategy:'PLANEJAMENTO ESTRATÉGICO · ANÁLISE TRIMESTRAL',quality:'QUALIDADE ASSISTENCIAL'};

export function openIndicatorDirectory(host,{uid,current,request,admin=false,records,exit,activityButton,folderControls,family,id:requestedId,allowed=()=>true},prepare){
 if(family==='others')family='quality';
 const catalog=(family==='people'?peopleIndicators:quarterlyIndicators).filter(item=>quarterlyDisplayFamily(item)===family&&(!requestedId||item.id===requestedId)&&(family==='qmentum'||allowed(quarterlyAccessPath(item))));
 const areas=new Map(catalog.filter(i=>i.areaId).map(i=>[i.areaId,i.areaTitle]));
 let area='';
 const doc=host.ownerDocument,dialog=doc.createElement('dialog'),session=new AbortController();
 const make=(tag,text='',cls='')=>Object.assign(doc.createElement(tag),{textContent:text,className:cls});
 const button=(caption,click,cls='sat-primary')=>Object.assign(make('button',caption,cls),{type:'button',onclick:click});
 const heading=make('h2',titles[family]),body=make('div','','sat-scroll'),foot=make('footer','','sat-footer');
 const top=make('header','','sat-head'),label=make('div','','sat-heading');
 heading.id='mandatory-heading';heading.tabIndex=-1;
 label.append(make('span',headings[family]||'INDICADORES · SAHMT'),heading);
 top.append(label);
 dialog.className='sat-dialog sat-compact';
 dialog.dataset.mandatoryDirectory=family;dialog.dataset.view='choose';
 dialog.setAttribute('aria-labelledby',heading.id);
 dialog.append(top,body,foot);host.append(dialog);
 let dataMode=false,delegated=[];
 let loading=null,year=Math.max(2026,currentSahmtYear()),selected=null,child=null,version=0,lastScroll=0;
 const live=()=>!session.signal.aborted&&dialog.isConnected&&current();
 const close=()=>{session.abort();loading?.abort();child?.();dialog.close();dialog.remove();};
 const back=()=>{
  if(foot.inert||child)return;
  if(dataMode){periods();return;}
  if(selected&&!requestedId){const id=selected.id;selected=null;directory();body.scrollTop=lastScroll;body.querySelector('[data-mandatory="'+id+'"]')?.focus({preventScroll:true});}
  else if(area){const key=area;area='';directory();body.querySelector('[data-folder="'+key+'"]')?.focus();}
  else{close();exit?.();}
 };
 const returnButton=button('Voltar',back,'sat-secondary');
 returnButton.dataset.return='';foot.append(returnButton);
 dialog.oncancel=e=>{e.preventDefault();back();};
 function recordTools(container,initial=false){
  const unit=make('select'),status=make('p','','sat-status');
  status.setAttribute('role','status');
  for(const u of records.units)unit.append(Object.assign(make('option',u.name||u.unitId),{value:u.unitId}));
  unit.setAttribute('aria-label','Unidade');
  if(records.units.length>1)container.append(unit);
  const open=async (q,tool)=>{
   const ticket=version;
   if(!live()||body.inert||!initial&&!body.querySelector('input').reportValidity())return;
   body.inert=foot.inert=true;
   status.textContent='Carregando registros…';
   try{
    await records.open(initial?null:selected.id,initial?Math.max(2026,currentSahmtYear()):year,q,unit.value,...(tool?[tool]:[]));
    status.textContent='';
   }catch{if(live()&&ticket===version)status.textContent='Não foi possível consultar os registros da unidade. Tente novamente.';}
   finally{body.inert=foot.inert=false;}
  };
  const entry=button('Entrada de dados',()=>open(0),'sat-secondary');
  entry.dataset.recordsEntry='';
  container.append(entry,status);
  if(initial)return;
  for(const [action,caption] of records.tools||[])container.append(button(caption,()=>open(0,action),'sat-secondary'));
  const sheet=records.sheet(selected.id);
  if(sheet)container.append(Object.assign(make('a','Ficha técnica'),{href:sheet,target:'_blank',rel:'noopener noreferrer'}));
  if(selected.id!=='fasting'){
   for(let q=1;q<=4;q++)container.append(button('Histórico · '+q+'º trimestre',()=>open(q),'sat-secondary'));
  }
 }
 function ropCard(path,card){
  const toggle=admin&&folderControls?.toggle?.(path);
  if(!toggle)return card;
  const row=make('div','','folder-switch-row');
  row.append(card);
  row.insertAdjacentHTML('beforeend',toggle);
  return row;
 }
 function directory(){
  loading?.abort();++version;
  heading.textContent=areas.get(area)||titles[family];
  const list=make('div','','sat-indicators');
  list.setAttribute('aria-label',heading.textContent);
  if(records)recordTools(list,true);
  if(family==='rops'&&!area){
   for(const [key,title] of areas){
    const folder=button(title,()=>{area=key;directory();heading.focus();});
    folder.dataset.indicatorProgress='area:'+key;folder.dataset.action='area';folder.dataset.folder=key;
    list.append(ropCard('registros/rops/'+key,folder));
   }
  }else for(const item of catalog){
   if(area&&item.areaId!==area)continue;
   const entry=button(item.title,()=>{lastScroll=body.scrollTop;selected=item;periods();});
   entry.dataset.indicatorProgress=family==='people'?'period:'+periodKey(item,year,1):'id:'+item.id;entry.dataset.progressYear=year;
   entry.dataset.mandatory=entry.dataset.id=item.id;
   const card=activityButton?activityButton(item.id,entry):entry;
   if(card)list.append(family==='rops'?ropCard(item.path,card):card);
  }
  if(!list.childElementCount)list.append(make('p','Nenhum indicador disponível neste momento.'));
  body.replaceChildren(list);body.scrollTop=0;
 }
 function report(item){
  const controller=new AbortController(),panel=make('div');
  host.append(panel);
  const finish=()=>{controller.abort();panel.remove();child=null;};
  child=finish;
  mountIndicator(panel,{uid,signal:controller.signal,isCurrent:()=>live()&&!controller.signal.aborted,
   request:(op,input)=>request(op,input,controller.signal),attachYearPicker,
   quarterly:{...item,close:finish}},[[item.id,item.title]]);
 }
 function periods(entry=false){
  const quality=fileFamily(family);
  dataMode=entry&&quality&&(admin||delegated.length>0);
  const ticket=++version,active=()=>live()&&version===ticket;
  heading.textContent=dataMode?'Entrada de dados':selected.title;
  const pick=make('div','','sat-pick'),yearBox=make('div','','sat-year'),yearLabel=make('label','Ano');
  const field=Object.assign(make('input'),{type:'number',inputMode:'numeric',min:'2026',max:family==='qmentum'?'2200':'2099',value:String(year),required:true});
  yearLabel.append(field);yearBox.append(yearLabel);
  const quarters=make('div','','sat-indicators'),status=make('p','','sat-status');
  status.setAttribute('role','status');
  if(dataMode)pick.append(make('h3',selected.title));
  const entryButton=button('ENTRADA DE DADOS',()=>{if(active()&&!child&&field.reportValidity())periods(true);},'sat-data-button');
  if(!dataMode&&quality&&admin)pick.append(entryButton);
  pick.append(yearBox,quarters,status);
  body.replaceChildren(pick);body.scrollTop=0;
  attachYearPicker(field);
  function refresh(){
   loading?.abort();
   const ctrl=new AbortController();loading=ctrl;
   const valid=()=>active()&&loading===ctrl;
   const today=localDateKey(),buttons=[];
   if(quality&&!admin){entryButton.remove();delegated=[];}
   quarters.replaceChildren();status.replaceChildren();
   function setup(item){
    child=prepare(item,()=>{child=null;if(active())refresh();});
   }
   for(const {index:q,label} of periodOptions(selected)){
    const item=reportPeriod(periodKey(selected,year,q));
    const ended=year<=2099&&item&&(family==='people'?year<=Number(today.slice(0,4)):quarterEnded(item,today));
    if(dataMode){
     const upload=button(selected.id==='mapa-de-risco'?'Mapa anual · '+year:selected.periodicity==='annual'?'Arquivo anual · '+year:label,()=>{
      if(valid()&&!child&&field.reportValidity())setup(item);
     });
     upload.disabled=!admin;
     upload.dataset.qualityUpload=q;
     quarters.append(upload);
     continue;
    }
    const b=button(selected.periodicity==='annual'?'Abrir '+selected.title:label,null);
    b.dataset.progressYear=year;b.dataset.indicatorProgress='period:'+periodKey(selected,year,q);
    b.dataset.mandatoryQuarter=q;b.disabled=true;
    if(!ended)b.append(make('small',quality?'Aguardando publicação':'Inativo'));
    buttons.push({item,b,ended});quarters.append(b);
   }
   if(!(quality&&!admin)&&(dataMode||!buttons.some(x=>x.ended)))return;
   status.textContent='Consultando os períodos liberados…';
   void request('satisfaction.quarter.list',{year,id:selected.id},ctrl.signal).then(({available,reviewOnly,allowed=[]})=>{
    if(!valid())return;
    status.textContent=reviewOnly?'Pasta desativada · Consulta administrativa.':'';
    if(quality&&!admin&&!reviewOnly){
     delegated=allowed;
     if(dataMode){
      for(const b of quarters.querySelectorAll('[data-quality-upload]'))b.disabled=!allowed.includes(Number(b.dataset.qualityUpload));
      if(!allowed.length)status.textContent='Nenhum período atribuído a você neste ano.';
      return;
     }
     if(allowed.length)pick.prepend(entryButton);
    }
    for(const {item,b,ended} of buttons){
     if(!ended)continue;
     const released=available.includes(item.period);
     b.disabled=!released&&(quality||!admin||reviewOnly===true);
     if(!released)b.append(make('small',reviewOnly?'Sem publicação':admin&&!quality?'Preparar análise':'Aguardando liberação'));
     if(!b.disabled)b.onclick=()=>{if(valid()&&!child&&field.reportValidity())released?report(item):setup(item);};
    }
    if(!quality&&admin&&!reviewOnly&&buttons.some(({item})=>item&&available.includes(item.period))){
     const manage=make('details');manage.append(make('summary','Gerenciar publicações'));
     for(const {item} of buttons)if(item&&available.includes(item.period))
      manage.append(button(item.label+' · Revisar publicação',()=>setup(item),'sat-secondary'));
     quarters.append(manage);
    }
   }).catch(error=>{
    if(!valid())return;
    if(error.code==='FOLDER_DISABLED'){status.textContent='Pasta desativada. Volte à lista de indicadores.';return;}
    status.replaceChildren(make('span','Não foi possível consultar os períodos.'),button('Tentar novamente',refresh,'sat-secondary'));
   });
  }
  field.onchange=()=>{
   if(!field.reportValidity()){field.value=String(year);attachYearPicker(field);return;}
   year=field.valueAsNumber;refresh();
  };
  if(records){
   const tools=make('details');
   tools.append(make('summary','Registros e histórico'));
   recordTools(tools);
   pick.append(tools);
  }
  heading.focus({preventScroll:true});
  refresh();
 }
 if(requestedId)selected=catalog[0];
 if(selected)periods();else directory();
 dialog.showModal();heading.focus({preventScroll:true});
 return close;
}
