import {operationalPeriod} from './operational-month.js';

const names='Janeiro Fevereiro Março Abril Maio Junho Julho Agosto Setembro Outubro Novembro Dezembro'.split(' ');
const pct=(n,d)=>d?(100*n/d).toLocaleString('pt-BR',{maximumFractionDigits:2})+'%':'—';
const sum=(days,k)=>days.reduce((n,x)=>n+(x[k]||0),0);
export const unavailable=m=>m>='2026-07'&&m<='2026-09';

export function semesterView(period,months,chart){
 if(!/^20\d\d-S[12]$/.test(period)||!Array.isArray(months)||months.length>6)throw Error();
 const rows=new Map();
 for(const report of months){
  if(!/^20\d\d-(0[1-9]|1[012])$/.test(report.month)||operationalPeriod(report.month)!==period||rows.has(report.month))throw Error();
  rows.set(report.month,chart(report));
 }
 const days=months.flatMap(x=>x.days),scheduled=sum(days,'scheduled'),team=sum(days,'team');
 const partial=period==='2026-S2';
 let html='<h4>'+period.at(-1)+'º semestre de '+period.slice(0,4)+' · Equipe efetiva</h4>'+
 '<p>'+months.length+' de 6 meses apurados · '+days.filter(d=>d.scheduled).length+' de '+days.length+' dias com escala · '+scheduled+' pessoas-dia escaladas.</p>';
 function bar(label,n,d,color){
  return '<div><b>'+label+'</b> · '+n+' de '+d+' ('+pct(n,d)+')</div><div class="op-track"><i style="width:'+(d?100*n/d:0)+'%;background:'+color+'"></i></div>';
 }
 function bars(ds,missing){
  const s=sum(ds,'scheduled');
  return (missing?'<p>Atrasos e substituições · S/R</p>':bar('Atrasos',sum(ds,'late'),s,'#b43142')+bar('Substituições',sum(ds,'covered'),s,'#14649b'))+
   bar('Férias',sum(ds,'away'),sum(ds,'team'),'#007567');
 }
 html+='<section>'+bars(days,false)+'</section>'+
 '<p>Escala de 0 a 100%. Atrasos e substituições por efetivos escalados. Férias por total de efetivos. Somamos as bases diárias antes de calcular cada taxa.</p>';
 if(partial)html+='<p class="op-caution">Cobertura parcial · Julho a setembro sem eventos ativos de atraso ou substituição (S/R). Os índices semestrais incluem toda a escala e podem estar subestimados. Dois registros de atraso não atenderam aos critérios de vínculo e escala. Base de 28 vínculos confirmados na apuração, com data de entrada quando disponível.</p>';
 let peak=null;
 for(let i=0;i<6;i++){
  const j=(period.endsWith('2')?6:0)+i,m=period.slice(0,4)+'-'+String(j+1).padStart(2,'0');
  const r=months.find(x=>x.month===m);
  if(!r){html+='<p>'+names[j]+' · Sem fechamento disponível</p>';continue;}
  for(const d of r.days)if(d.covered&&(!peak||d.covered/d.scheduled>peak.ratio))peak={ratio:d.covered/d.scheduled,text:d.day+' de '+names[j].toLowerCase()+' · '+d.covered+' de '+d.scheduled+' ('+pct(d.covered,d.scheduled)+')'};
  html+='<section><h4>'+names[j]+'</h4>'+bars(r.days,unavailable(m))+'<details><summary>Gráficos diários e impactos</summary>'+rows.get(m)+'</details></section>';
 }
 return html+'<h4>Análise operacional</h4>'+(peak?'<p>Maior proporção de substituições em '+peak.text+'. Confira a continuidade da assistência e a passagem dos plantões.</p>':'')+
 '<p>Compare os picos diários com os horários e cancelamentos da Enfermagem antes de atribuir causas. As categorias podem coincidir.</p>';
}

export function mountSemester(host,{store,user,current,signal,read,chart,latest,reviewPeriod}){
 const periods=[];
 for(let y=2026;y<=Number(latest.slice(0,4));y++)for(const h of [1,2]){
  const id=y+'-S'+h;
  if(id>='2026-S2'&&id<=operationalPeriod(latest)&&(!reviewPeriod||id===reviewPeriod))periods.unshift(id);
 }
 if(!periods.length){host.textContent='Sem semestre encerrado ou em apuração para este período.';return;}
 host.innerHTML='<label>Semestre da escala<select>'+periods.map(p=>'<option value="'+p+'">'+p.at(-1)+'º semestre de '+p.slice(0,4)+'</option>').join('')+'</select></label><button type="button">Consultar semestre</button><div role="status"></div>';
 const select=host.querySelector('select'),load=host.querySelector('button'),out=host.querySelector('[role=status]');
 const cache=new Map();
 let selected=select.value;
 const live=()=>current()&&!signal.aborted;
 select.onchange=()=>{
  const text=out.querySelector('textarea');
  if(text&&text.value!==text.defaultValue&&!confirm('Descartar alterações do parecer?')){select.value=selected;return;}
  selected=select.value;out.replaceChildren();load.disabled=false;
 };
 load.onclick=async()=>{
  const id=select.value,path='managementAreas/area-gestao-operacional/operationalSemesters/'+id;
  load.disabled=select.disabled=true;out.textContent='Abrindo resultado salvo…';
  try{
   const result=cache.get(id)||await read(id,user,signal);
   if(!live())return;
   if(result.pending){out.textContent='Sem fechamento disponível.';load.disabled=false;return;}
   if(result.period!==id)throw Error();
   const html=semesterView(id,result.months,chart);
   cache.set(id,result);
   let prior=await store.read(path);
   if(!live())return;
   out.innerHTML=html+'<h4>Parecer do gestor operacional</h4>';
   if(reviewPeriod){
    const p=document.createElement('p');p.textContent=prior.opinion||'Parecer ainda não registrado.';out.append(p);
    out.insertAdjacentHTML('beforeend','<p>Registre a avaliação da Qualidade no campo da ficha do período selecionado.</p>');return;
   }
   out.insertAdjacentHTML('beforeend','<textarea maxlength="1500" rows="5" aria-label="Parecer operacional"></textarea><button type="button">Salvar parecer operacional</button><p role="status"></p><p>A avaliação da Qualidade fica na ficha Avaliação da Gestão. Para consultar ou anexar um print, escolha o mês abaixo.</p>');
   const field=out.querySelector('textarea'),save=out.querySelector('button'),note=out.querySelector('[role=status]');
   field.defaultValue=prior.opinion||'';
   save.onclick=async()=>{
    if(!live()||!field.value.trim())return;
    select.disabled=save.disabled=field.disabled=true;
    try{
     prior=await store.save(path,prior,{opinion:field.value.trim()});
     if(live()){field.defaultValue=field.value=prior.opinion;note.textContent='Parecer salvo para '+id+'.';}
    }catch{note.textContent='Não foi possível salvar. Copie o texto e reabra a ficha para verificar a versão.';}
    finally{select.disabled=save.disabled=field.disabled=false;}
   };
  }catch{out.textContent='Não foi possível consultar o semestre.';load.disabled=false;}
  finally{select.disabled=false;}
 };
 if(reviewPeriod)void load.onclick();
}
