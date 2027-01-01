import {graMonthStatus} from './gra-month.js';
import {graProtocolLabel} from './gra-event-ui.js';

export function monthlyGraTools({host,entries,period,formId,current,request,changed,reload,canInteract}){
 const cycles=entries.map(e=>e.gra).filter(Boolean);
 host.replaceChildren();
 if(!cycles.length)return;
 const ids=cycles.map(c=>c.id),input={ids,id:ids[0],formId,period};
 const add=(tag,label,parent=host)=>{
  const el=document.createElement(tag);el.textContent=label;parent.append(el);return el;
 };
 const note=add('p','');note.setAttribute('role','status');
 let busy=false;
 function button(label,fn,parent=host){
  const b=add('button',label,parent);
  b.type='button';b.className='secondary-button';
  b.onclick=async()=>{
   if(busy||!current()||!canInteract())return;
   busy=true;host.inert=true;
   try{await fn();}
   catch(e){
    if(current()){
     note.textContent=/AI_.*LIMIT/.test(e.code)?'Limite de análises atingido. Retome o preparo quando a cota for renovada.':
      'Operação interrompida. Atualize o mês para conferir o que foi salvo antes de retomar.';
     note.scrollIntoView({block:'nearest'});
     button('Atualizar mês',reload);
    }
   }finally{busy=false;host.inert=false;}
  };
  return b;
 }
 if(cycles.every(c=>!c.closedAt)){
  const date=add('input','',add('label','Prazo da Fase I · até 23h59 de Brasília '));
  date.type='date';date.value=cycles[0].firstDeadline||graMonthStatus(period,[]).deadline;
  button('Salvar prazo da Fase I',async()=>{
   if(!date.value){note.textContent='Informe uma data válida.';return;}
   await request('setMonthDeadline',{...input,deadline:date.value});changed();if(current())reload();
  });
 }
 const remaining=cycles.filter(c=>!c.prepared&&!c.releasedAt);
 if(remaining.length)button(remaining.some(c=>!c.closedAt)?'Finalizar Fase I e preparar Fase II':'Retomar preparo da Fase II',async()=>{
  if(!confirm('Preparar '+remaining.length+' análise(s) deste mês? A votação será encerrada. A liberação será individual.'))return;
  note.textContent='Encerrando a votação do mês…';
  const {items}=await request('freezeMonth',input);
  changed();
  const pending=items.filter(c=>!c.prepared);
  for(const [i,c] of pending.entries()){
   if(!current()||!canInteract())return;
   note.textContent='Preparando Fase II · '+(i+1)+' de '+pending.length;
   await request('close',{id:c.id});
  }
  if(current())reload();
 });
 const gradeButton=button('Pontuar respostas abertas do mês',review);
 const panel=add('div','');panel.className='gra-cycle';
 async function review(){
  note.textContent='Consultando respostas…';
  const {items}=await request('reviewMonth',input);
  if(!current())return;
  panel.replaceChildren();
  const people=new Map();
  let count=0;
  for(const c of items){
   for(const r of c.responses){
    if(!people.has(r.uid))people.set(r.uid,{name:r.name,answers:[]});
    const pending=!!c.closedAt&&r.cents==null;
    if(pending)count++;
    people.get(r.uid).answers.push({c,r,pending});
   }
  }
  note.textContent=people.size+' participantes · '+count+' respostas aguardando nota.'+
   (items.some(c=>!c.closedAt)?' Encerre a Fase I para pontuar as respostas em aberto.':'');
  async function grade(target,name,selected,n){
   const raw=prompt('Nota por resposta para '+name+' · '+n+' resposta(s) sem nota. Use até duas casas decimais.');
   if(!raw?.trim())return;
   const cents=Math.round(Number(raw.trim().replace(',','.'))*100);
   if(!/^\d{1,4}([,.]\d{1,2})?$/.test(raw.trim())||cents>100000){alert('Informe de 0 a 1.000 pontos por resposta.');return;}
   if(!confirm('Confirmar '+(cents/100).toLocaleString('pt-BR')+' ponto(s) por resposta para '+name+'? Notas lançadas são definitivas.'))return;
   for(const c of selected){
    if(!current()||!canInteract())return;
    note.textContent='Registrando notas · '+graProtocolLabel(c.protocols);
    await request('grade',{id:c.id,target,cents});changed();
   }
   if(current())await review();
  }
  if(count){
   add('small','Clique no nome para pontuar individualmente antes da nota do grupo. A nota do grupo vale apenas para respostas sem nota.',panel);
   button('Pontuar grupo',()=>grade('group','o grupo',items.filter(c=>c.closedAt&&c.responses.some(r=>r.cents==null)),count),panel);
  }
  for(const [uid,{name,answers}] of [...people].sort((a,b)=>a[1].name.localeCompare(b[1].name,'pt-BR'))){
   const pending=answers.filter(a=>a.pending).map(a=>a.c);
   if(pending.length)button(name+' · '+pending.length+' sem nota',()=>grade(uid,name,pending,pending.length),panel);
   else add('strong',name,panel);
   const details=add('details','',panel);add('summary','Ver respostas ('+answers.length+')',details);
   for(const {c,r} of answers){
    add('strong',graProtocolLabel(c.protocols)+(r.cents==null?'':' · '+(r.cents/100).toLocaleString('pt-BR')+' ponto(s)'),details);
    add('p',r.text,details);
   }
  }
  gradeButton.textContent='Atualizar respostas abertas';
 }
}
