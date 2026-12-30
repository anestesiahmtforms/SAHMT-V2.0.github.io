import {safetyCsv,fields,months,indicators,headings,notes} from './rop-safety-template.js';
import './rop-safety.css';

export function safetyForm(item,record,save,sources){
 const root=document.createElement('details');
 root.open=true;
 root.className='rop-safety';
 const quarter=months.slice(3*item.q-3,3*item.q);
 root.innerHTML='<summary>Relatório trimestral de segurança · '+item.label+'</summary><p>Confira os dados preenchidos pelo SAHMT. Complete ou ajuste os campos manualmente. Registre dados consolidados, sem nomes ou identificações pessoais. Deixe em branco o que ainda não foi medido. Salvar não publica a Fase I.</p>';
 const section=(title,open=false)=>{
  const el=document.createElement('details');
  el.innerHTML='<summary>'+title+'</summary>';el.open=open;root.append(el);return el;
 };
 const field=(key,label,initial='',long=false)=>{
  const wrap=document.createElement('label'),input=document.createElement(long?'textarea':'input');
  wrap.textContent=label;
  input.name=key;input.maxLength=fields[key];input.value=record?.data[key]??initial;
  if(long)input.rows=key.startsWith('note')?4:2;
  wrap.append(input);return wrap;
 };
 const grid=(parent,...elements)=>{
  const block=document.createElement('div');block.className='rop-grid';block.append(...elements);parent.append(block);
 };
 const carry=sources?.carry;
 if(carry){
  const block=section('Acompanhamento do trimestre anterior',true);
  const line=document.createElement('p');
  line.textContent='Referência '+carry.period+' · prazo de análise até '+carry.deadline+'. Não somar aos incidentes do trimestre atual.';
  const previous=field('carry','Notificações do mês anterior','',true);
  const box=previous.querySelector('textarea');
  box.readOnly=true;
  block.append(line,previous,field('followup','Análises concluídas, pendências e medidas de acompanhamento','',true));
 }else{
  root.append(field('carry','Referência anterior','',true),field('followup','Acompanhamento do trimestre anterior','',true));
 }
 const meetings=section('Cronograma anual de reuniões do NSP · '+item.year);
 months.forEach((month,i)=>grid(meetings,field('p'+i,month+' · Planejada'),field('r'+i,month+' · Realizada')));
 const manual=new Set((record?.data.manual||'').split(',').filter(Boolean));
 const basis=document.createElement('select');
 basis.name='basis';
 basis.innerHTML='<option value="event">Mês do evento</option><option value="registration">Mês do registro</option>';
 basis.value=record?.data.basis||'event';
 const basisLabel=document.createElement('label');
 basisLabel.textContent='Incidentes assistenciais · agrupar por';
 basisLabel.append(basis);
 const summary=document.createElement('p');
 summary.textContent='Notificações F03 · '+quarter.map((m,i)=>{
  const key='abc'[i]+'0';
  return m+' · evento '+(sources?.values[key]?.value??'—')+' / registro '+(sources?.registrations[key]?.value??'—');
 }).join(' • ')+'. Confira possíveis duplicidades. O prazo de análise vai até o fim do mês seguinte.';
 const results=section('Resultados dos indicadores e auditorias',true);
 results.append(basisLabel,summary);
 if(sources?.missing.length){
  const warning=document.createElement('p');
  warning.className='ip-alert';warning.textContent='Não foi possível consultar · '+sources.missing.join(', ')+'. Confira os campos antes de salvar.';
  results.append(warning);
 }
 const reset=document.createElement('button');
 reset.type='button';reset.textContent='Restaurar valores automáticos';
 results.append(reset);
 indicators.forEach(([name,goal],i)=>{
  const box=document.createElement('fieldset');
  box.innerHTML='<legend>Indicador '+(i+1)+'</legend>';
  box.append(field('name'+i,'Indicador '+(i+1),name,true));
  grid(box,field('goal'+i,'Meta',goal),...quarter.map((m,j)=>field('abc'[j]+i,m+' '+item.year)));
  results.append(box);
 });
 const suggested=[];
 for(let i=0;i<3;i++){
  const key='note'+i,text=sources?.notes?.[key]||'';
  const block=field(key,notes[i],text,true),box=block.querySelector('textarea');
  root.append(block);
  if(text&&!record)suggested.push(key);
  if(!sources?.notes)continue;
  const hint=document.createElement('small');
  hint.textContent=text?'Sugestão editável · confira os dados antes de salvar. Os temas podem se repetir entre análises.':
   ['Sem análises disponíveis para este período.','Sem ações identificadas nas fontes consultadas. Complete manualmente, se aplicável.','Sem resultados observados disponíveis. Registre apenas melhorias verificadas.'][i];
  root.append(hint);
  if(text&&box.value!==text){
   const view=section('Conferir sugestão atualizada');
   const preview=document.createElement('p'),apply=document.createElement('button');
   preview.style.whiteSpace='pre-line';preview.textContent=text;
   apply.type='button';apply.textContent='Usar esta sugestão';
   apply.onclick=()=>{
    if(box.value&&!confirm('Substituir o texto deste campo pela sugestão?'))return;
    box.value=text;mark();view.open=false;
   };
   view.append(preview,apply);
  }
 }
 const rec=section('Recomendações para a Alta Direção');
 for(let i=0;i<3;i++){
  const box=document.createElement('fieldset');
  box.innerHTML='<legend>Recomendação '+(i+1)+'</legend>';
  headings.forEach((label,j)=>box.append(field('rec'+(i*5+j),label,'',true)));
  rec.append(box);
 }
 root.append(field('note3',notes[3],'',true));
 const controls=document.createElement('div');
 controls.className='rop-save';
 controls.innerHTML='<span role="status"></span><button type="button" class="sat-primary">Salvar relatório</button><button type="button">Baixar CSV</button>';
 root.append(controls);
 const status=controls.firstChild;
 const values=()=>({...Object.fromEntries([...root.querySelectorAll('[name]')].map(el=>[el.name,el.value])),manual:[...manual].join(',')});
 const message=()=>record?'Salvo em '+new Date(record.updatedAt).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})+' (Brasília)':'Novo registro';
 status.textContent=message();
 let dirty=false;
 const mark=()=>{dirty=true;status.textContent='Alterações não salvas';};
 if(suggested.length)mark();
 if(carry&&(carry.events||carry.registrations)){
  const box=root.querySelector('[name=carry]');
  const text=carry.period+' · por evento '+(carry.events??'sem dados')+' / por registro '+(carry.registrations??'sem dados')+' · analisar até '+carry.deadline+'. Não somar ao trimestre atual.';
  if(box.value!==text){box.value=text;mark();}
 }
 function fill(){
  for(const el of root.querySelectorAll('input')){
   const k=el.name;
   if(!/^[abc]\d+$/.test(k))continue;
   const row=Number(k.slice(1));
   const entry=row===0&&basis.value==='registration'?sources?.registrations[k]:sources?.values[k];
   const changed=root.querySelector('[name=name'+row+']').value!==indicators[row][0];
   let note=el.parentNode.querySelector('small');
   if(!note){note=document.createElement('small');el.after(note);}
   if(manual.has(k)||changed){
    note.textContent=entry?'Manual · fonte '+entry.value:'';
    continue;
   }
   if(entry&&entry.value!==el.value){el.value=entry.value;mark();}
   note.textContent=entry?.source||(el.value?'Salvo · sem nova leitura':'');
  }
 }
 root.oninput=e=>{
  mark();
  if(/^[abc]\d+$/.test(e.target.name))manual.add(e.target.name);
  fill();
 };
 basis.onchange=()=>{
  for(const k of ['a0','b0','c0']){
   if(!manual.has(k))root.querySelector('[name='+k+']').value='';
  }
  mark();fill();
 };
 reset.onclick=()=>{
  if(!confirm('Substituir os ajustes mensais pelos valores disponíveis nas fontes?'))return;
  for(const k of manual){
   const entry=/^[abc]0$/.test(k)&&basis.value==='registration'?sources?.registrations[k]:sources?.values[k];
   if(entry)manual.delete(k);
  }
  mark();fill();
 };
 fill();
 controls.children[1].onclick=()=>save(values(),saved=>{record=saved;dirty=false;status.textContent=message();});
 controls.children[2].onclick=()=>{
  const csv=safetyCsv(item,values());
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));
  link.download='Seguranca-'+item.year+'-T'+item.q+'.csv';link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),10000);
 };
 return {root,dirty:()=>dirty};
}
