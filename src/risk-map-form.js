import {checkMap,overview,riskReview,riskCsv,reason,riskKey,initial,residual,mismatch,flagged,
 sectors,stages,limits,missingReview,hasPlan,planFields,defaultPrompt} from './risk-map.js';
import './risk-map.css';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=v=>String(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const btn=(k,text,cls='',attrs='')=>'<button type="button" data-rm="'+k+'" class="'+cls+'" '+attrs+'>'+text+'</button>';
const options=(values,current)=>values.map(([v,t])=>'<option value="'+esc(v)+'"'+(String(v)===String(current??'')?' selected':'')+'>'+esc(t)+'</option>').join('');
const pairs=list=>list.map(v=>[v,v]);
const date=v=>v?v.split('-').reverse().join('/'):'Sem prazo';
const filters=[['all','Todos os registros'],['alert','Controles a verificar'],['mismatch','Totais divergentes'],['missing','Etapa a definir'],['todo','A conferir'],['done','Conferidos'],['plan','Com plano de ação'],['open','Ações em aberto'],['closed','Ações concluídas']];
const fits=(r,f)=>({all:true,alert:flagged(r),mismatch:mismatch(r),missing:!r.task?.trim(),todo:!r.checked,done:r.checked,plan:hasPlan(r),open:hasPlan(r)&&!['Concluída','Cancelada'].includes(r.stage),closed:r.stage==='Concluída'})[f];
export function download(name,body,type){
 const a=document.createElement('a'),url=URL.createObjectURL(new Blob([body],{type}));
 a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),30000);
}
export function riskForm({year,record,save,offline=false,locked=false}){
 const root=document.createElement('div');
 root.className='risk-map';
 let data=record?.data||{schema:1,year,rows:[]},dirty=false,phase=1,query='',sector='',filter='all',page=0,sort='score';
 const $=s=>root.querySelector(s);
 const name='Mapa-SAHMT-'+year;
 const allSectors=()=>[['','Todos os setores'],...sectors.map((s,i)=>[i,s])];
 const announce=t=>{$('[data-rm-status]').textContent=t;};
 function draw(message=''){
  const m=overview(data),ready=m.size>0;
  const tile=(f,value,label,cls='')=>btn('tile','<b>'+value+'</b><span>'+label+'</span>','rm-tile '+cls,'data-filter="'+f+'" aria-pressed="'+(filter===f)+'"');
  root.innerHTML='<div class="rm-top"><div><strong>'+(offline?'Painel do gestor':'Matriz anual de anestesia')+'</strong><small data-rm-status aria-live="polite">'+esc(message||(dirty?'Alterações pendentes':record?.version?'Versão '+record.version+' salva':offline?'Arquivo local · Salve uma cópia ao terminar.':'Importe o mapa ou registre um risco.'))+'</small></div>'+
   (!locked?btn('save',offline?'Salvar cópia editável':'Salvar mapa','rm-primary',!ready||!offline&&!dirty?'disabled':''):'<b>Somente leitura</b>')+'</div>'+
   '<div class="rm-tools">'+(!locked?btn('load','Importar JSON')+'<input type="file" accept=".json,application/json" hidden data-load>':'')+
   (ready?btn('backup','Baixar JSON')+btn('csv','Exportar CSV')+(offline?btn('print','Imprimir resumo'):'')+btn('summary',phase===1?'Análise e questões':'Resumo das ações'):'')+
   (!locked?btn('new','＋ Novo risco'):'')+'</div>'+
   (!ready?'<p class="rm-note">Escolha o arquivo JSON do ciclo de '+year+' para abrir os cinco setores. O mapa será gravado somente ao selecionar “Salvar mapa”.</p>':
   '<div class="rm-tabs" role="group" aria-label="Fases do mapa">'+
   btn('first','<b>Fase I</b>Mapa e interação','','aria-pressed="'+(phase===1)+'"')+
   btn('second','<b>Fase II</b>Plano e resultados','','aria-pressed="'+(phase===2)+'"')+'</div>'+
   '<div class="rm-stats">'+(phase===1?
   tile('all',m.size,'Registros')+tile('alert',m.alerts.length,'Controles a verificar','rm-red')+tile('mismatch',m.differences.length,'Totais divergentes','rm-amber')+tile('done',m.checked.length,'Conferidos','rm-green'):
   tile('plan',m.plans.length,'Com plano')+tile('open',m.plans.filter(r=>fits(r,'open')).length,'Em aberto','rm-amber')+tile('closed',m.plans.filter(r=>fits(r,'closed')).length,'Concluídas','rm-green')+tile('all',m.size,'Todos os riscos'))+'</div>'+
   (phase===1?'<div class="rm-info"><span>Notas iniciais, controles e risco residual de <b>'+year+'</b>. Clique em um registro para editar.</span>'+
    (m.missing.length?btn('missing',m.missing.length+' sem etapa','rm-link'):'')+'</div>':
   '<p class="rm-note">Propostas aguardam decisão da gestão. Abra um item para registrar ação, responsável, prazo, evidência e resultado. Para incluir outra ação, selecione “Todos os riscos”.</p>')+
   '<div class="rm-filters"><label>Setor<select data-sector>'+options(allSectors(),sector)+'</select></label>'+
   '<label>Exibir<select data-filter-by>'+options(filters,filter)+'</select></label>'+
   '<label>Buscar<input type="search" value="'+esc(query)+'" placeholder="Risco, etapa ou código" data-search></label>'+
   '<label>Ordenar<select data-sort>'+options([['score','Maior residual'],['code','Setor e código'],['due','Prazo mais próximo']],sort)+'</select></label></div>'+
   '<div data-rows></div><div data-review></div>')+
   '<small class="rm-privacy">Uso interno. Informe funções responsáveis e dados consolidados, sem identificação de pacientes ou profissionais.</small>';
  if(ready){list();review();}
 }
 function list(){
  const result=data.rows.map((r,i)=>({r,i})).filter(({r})=>(sector===''||r.sector===Number(sector))&&fits(r,filter)&&
    norm([riskKey(r),sectors[r.sector],r.ref?'#'+(107721+r.sector):'',...Object.values(r)].join(' ')).includes(norm(query.trim())));
  const byCode=(a,b)=>a.r.sector-b.r.sector||a.r.n-b.r.n;
  result.sort((a,b)=>(sort==='score'?(residual(b.r)||0)-(residual(a.r)||0):sort==='due'?(a.r.due||'z').localeCompare(b.r.due||'z'):0)||byCode(a,b));
  const count=result.length,pages=Math.max(1,Math.ceil(count/10));
  page=Math.min(page,pages-1);
  const matrix=phase===1;
  $('[data-rows]').innerHTML='<div class="rm-info"><b aria-live="polite">'+(count?(page*10+1)+'–'+Math.min(count,page*10+10)+' de '+count+' registros':'Nenhum registro encontrado')+'</b>'+btn('clear','Limpar filtros','rm-link')+'</div>'+
   (count?'<div class="rm-table"><div class="rm-row rm-captions"><span>Setor</span><span>Risco</span><span>'+(matrix?'Inicial → residual':'Prazo')+'</span><span>'+(matrix?'Controle':'Situação')+'</span><span></span></div>'+
    result.slice(page*10,page*10+10).map(({r,i})=>{
     const danger=flagged(r);
     const badge=matrix?(r.effective==='Não'?'Ineficaz':r.implemented==='Não'?'Não implantado':danger?'A verificar':'Eficaz'):(r.stage||(hasPlan(r)?'Em definição':'Sem ação'));
     return btn('edit','<span class="rm-sector">'+sectors[r.sector]+'<small>'+riskKey(r)+'</small></span>'+
      '<span class="rm-name">'+esc(r.risk)+'<small>'+esc(matrix?(r.task||'Etapa a definir')+(mismatch(r)?' · Conferir total':'')+(r.checked?' · ✓ Conferido':''):r.action||'Definir ação')+'</small></span>'+
      '<span class="rm-points">'+(matrix?(initial(r)??'–')+' → <b>'+(residual(r)??'–')+'</b>':date(r.due))+'</span>'+
      '<span class="rm-badge '+(matrix?danger?'red':'green':r.stage==='Concluída'?'green':'amber')+'">'+badge+'</span><span class="rm-arrow" aria-hidden="true">›</span>','rm-row','data-index="'+i+'"');
    }).join('')+'</div>':'')+
    (pages>1?'<div class="rm-pager">'+btn('prev','Anterior','',page===0?'disabled':'')+'<span>'+ (page+1)+' / '+pages+'</span>'+btn('next','Próxima','',page===pages-1?'disabled':'')+'</div>':'');
 }
 function review(){
  const {diagnosis,items,quality,personalPrompt}=riskReview(data),m=overview(data);
  $('[data-review]').innerHTML='<details class="rm-report"><summary>'+(phase===1?'Análise anual e quatro questões da Fase I':'Resumo do plano de ação por setor')+'</summary><div>'+
   '<p>'+esc(quality.result)+'</p><p>'+esc(quality.comparison)+'</p><p>'+esc(quality.efficacy)+'</p>'+
   m.groups.map(g=>'<div class="rm-group"><b>'+g.label+'</b><span>'+g.size+' registros · '+g.done+' conferidos · '+g.plans+' com plano · Maior residual '+(g.max||'—')+'</span></div>').join('')+
   (phase===1?'<h4>Análise do gestor</h4><p>'+esc(diagnosis)+'</p>'+(!locked?btn('analysis','Editar análise e compromisso')+btn('questions','Editar questões e gabarito')+(data.questions?'<small>Questões personalizadas. Confira os números após editar o mapa.</small>'+btn('automatic','Restaurar questões automáticas'):''):'')+
    '<h4>Conferência das questões e do gabarito</h4>'+items.map((q,i)=>'<div class="rm-question"><b>'+(i+1)+'. '+esc(q.prompt)+'</b><ol type="A">'+q.options.map((opt,k)=>'<li>'+(k===q.correct?'<strong>'+esc(opt)+' ✓</strong>':esc(opt))+'</li>').join('')+'</ol><p>'+esc(q.explanation)+'</p></div>').join('')+
    '<h4>Compromisso pessoal</h4><p>'+esc(personalPrompt)+'</p>':
    m.plans.map(r=>'<div class="rm-question"><b>'+riskKey(r)+' · '+sectors[r.sector]+' · '+esc(r.stage||'Em definição')+'</b><p>'+esc(r.action||'Ação a definir')+'</p><p>'+esc(r.owner||'Responsável a definir')+' · '+date(r.due)+'</p><p>Resultado esperado — '+esc(r.expected||'A definir')+'</p><p>Evidência — '+esc(r.evidence||'Pendente')+'</p><p>Resultado observado — '+esc(r.outcome||'Pendente')+'</p></div>').join(''))+
    '</div></details>';
 }
 function editQuestions(){
  if(locked)return;
  const modal=document.createElement('dialog');
  modal.className='rm-modal';
  const questions=riskReview(data).items;
  modal.innerHTML='<form><header><small>Fase I · '+year+'</small><h3>Questões e gabarito</h3></header>'+
   '<div class="rm-body"><div class="rm-form"><small>Confira os valores com o mapa. As questões personalizadas ficam fixas até que você restaure a versão automática.</small>'+
   questions.map((q,i)=>'<h4>Questão '+(i+1)+'</h4><label>Enunciado<textarea required name="q'+i+'" rows="3" maxlength="400">'+esc(q.prompt)+'</textarea></label>'+
    q.options.map((opt,j)=>'<label>Alternativa '+('ABCD'[j])+'<textarea required rows="2" maxlength="180" name="o'+i+j+'">'+esc(opt)+'</textarea></label>').join('')+
    '<label>Resposta correta<select name="a'+i+'">'+options([...('ABCD')].map((c,j)=>[j,c]),q.correct)+'</select></label>'+
    '<label>Explicação<textarea required rows="3" maxlength="800" name="e'+i+'">'+esc(q.explanation)+'</textarea></label>').join('')+
   '</div></div><footer><p role="alert"></p>'+btn('cancel','Cancelar')+'<button class="rm-primary" type="submit">Aplicar alterações</button></footer></form>';
  root.append(modal);
  const form=modal.querySelector('form');
  let changed=false;
  const close=()=>{modal.close();modal.remove();};
  function cancel(){if(!changed||confirm('Descartar as alterações nas questões?'))close();}
  modal.onclick=e=>e.stopPropagation();
  modal.oncancel=e=>{e.preventDefault();cancel();};
  modal.oninput=()=>{changed=true;};
  modal.querySelector('[data-rm=cancel]').onclick=cancel;
  form.onsubmit=e=>{
   e.preventDefault();
   const values=new FormData(form);
   const next={...data,questions:questions.map((q,i)=>({prompt:values.get('q'+i).trim(),correct:Number(values.get('a'+i)),
    explanation:values.get('e'+i).trim(),options:q.options.map((_,j)=>values.get('o'+i+j).trim())}))};
   const error=checkMap(next,year);
   if(error){modal.querySelector('[role=alert]').textContent=error;return;}
   data=next;dirty=true;close();draw();$('.rm-report').open=true;
  };
  modal.showModal();
 }
 function edit(i,notes=false){
  const isNew=i===-1,s=Number(sector||0);
  const nextN=k=>Math.max(0,...data.rows.filter(r=>r.sector===k).map(r=>r.n))+1;
  const r=notes?data:isNew?{sector:s,n:nextN(s)}:data.rows[i];
  const modal=document.createElement('dialog');
  modal.className='rm-modal';
  const f=(k,label,kind='text',attr='')=>'<label>'+label+
    (Array.isArray(kind)?'<select name="'+k+'">'+options(kind,r[k])+'</select>':
     kind==='long'?'<textarea rows="'+(k==='prevent'||k==='analysis'?5:3)+'" name="'+k+'" maxlength="'+(limits[k]|| (k==='analysis'?1600:500))+'" '+attr+'>'+esc(r[k])+'</textarea>':
     '<input type="'+kind+'" name="'+k+'" value="'+esc(r[k])+'" maxlength="'+(limits[k]||100)+'" '+attr+'>')+'</label>';
  const yesNo=pairs(['','Sim','Não','Não avaliado']),numbers=pairs(['',1,2,3,4,5]);
  const scoreLine=(title,p,i,total)=>'<h4>'+title+' · '+year+'</h4><div class="rm-score">'+f(p,'Probabilidade',numbers)+f(i,'Impacto',numbers)+
    '<div><small>Total</small><b data-total="'+total+'"></b></div></div>';
  const assessment='<div class="rm-fields">'+f('task','Etapa do processo')+f('date','Data da conferência','date','min="'+year+'-01-01" max="'+year+'-12-31"')+'</div>'+
   scoreLine('Risco inicial','p','i','total')+'<div class="rm-fields">'+f('implemented','Implementado?',yesNo)+f('effective','Eficaz?',yesNo)+'</div>'+
   scoreLine('Risco residual','rp','ri','rtotal')+'<div data-mismatch></div>'+
   '<small>Escala de 1 a 5. Ao alterar uma nota, o total passa a ser probabilidade × impacto.</small>'+
   f('note','Observação da conferência','long')+
   '<label class="rm-check"><input name="checked" type="checkbox" '+(r.checked?'checked':'')+'>Conferido pelo gestor</label>'+
   '<h4>Processo e controles</h4>'+f('hazard','Fatores de risco ou perigos','long')+f('effect','Consequência','long')+f('prevent','Medidas de prevenção','long')+f('control','Ações de controle','long')+f('indicator','Indicadores','long');
  const plan=f('action','Ação proposta ou aprovada','long')+f('owner','Função responsável')+'<div class="rm-fields">'+f('due','Prazo','date')+f('stage','Situação',pairs(['',...stages]))+'</div>'+
    f('expected','Resultado esperado','long')+f('evidence','Evidência da execução','long')+f('outcome','Resultado observado','long');
  const first=phase===1||isNew;
  const details=(title,body)=>'<details><summary>'+title+'</summary><div class="rm-form">'+body+'</div></details>';
  modal.innerHTML='<form><header><small>SAHMT · '+year+(notes||isNew?'':' · '+riskKey(r))+'</small><h3>'+(notes?'Análise e compromisso':isNew?'Novo risco':sectors[r.sector])+'</h3></header>'+
   '<div class="rm-body"><fieldset class="rm-form" '+(locked?'disabled':'')+'>'+
   (notes?f('analysis','Análise para a equipe','long','placeholder="Deixe em branco para usar a análise automática."')+f('prompt','Pergunta de compromisso pessoal','long','placeholder="'+esc(defaultPrompt)+'"')+'<small>Somente esses textos e a síntese do mapa serão usados na interação. Não inclua dados pessoais.</small>':
   (isNew?f('sector','Setor',allSectors().slice(1)):'')+f('risk','Risco','long','required')+
   (first?assessment+details('Fase II · Plano e resultados',plan):plan+details('Fase I · Avaliação e controles',assessment))+
   (r.ref?'<small>Matriz #'+(107721+r.sector)+' · registro '+r.n+' · Valores importados para '+year+'<br>Inicial '+r.ref[0]+' × '+r.ref[1]+' · total informado '+r.ref[2]+'<br>Residual '+r.ref[5]+' × '+r.ref[6]+' · total informado '+r.ref[7]+'<br>Implementado? '+r.ref[3]+' · Eficaz? '+r.ref[4]+'</small>':''))+
   '</fieldset></div><footer><p role="alert"></p>'+btn('cancel',locked?'Voltar':'Cancelar')+(!locked?'<button type="submit" class="rm-primary">Aplicar alterações</button>':'')+'</footer></form>';
  root.append(modal);
  const form=modal.querySelector('form'),el=k=>form.elements.namedItem(k);
  let changed=false;
  const recalc=(k,p,i)=>{if(r[p]!==Number(el(p).value)||r[i]!==Number(el(i).value))useProduct.add(k);};
  const useProduct=new Set();
  function read(){
   const row={...r};
   for(const [k,v] of new FormData(form)){
    if(!v.trim())delete row[k];
    else row[k]=['sector','p','i','rp','ri'].includes(k)?Number(v):v.trim();
   }
   if(!notes){
    if(isNew)row.n=nextN(row.sector);
    row.checked=el('checked').checked;
    for(const k of useProduct)delete row[k];
   }
   return row;
  }
  function totals(){
   if(notes||locked)return;
   recalc('total','p','i');recalc('rtotal','rp','ri');
   const x=read();
   for(const [k,v] of [['total',initial(x)],['rtotal',residual(x)]])modal.querySelector('[data-total='+k+']').textContent=v??'–';
   modal.querySelector('[data-mismatch]').innerHTML=mismatch(x)?'<p class="rm-warning">O total informado difere do produto das notas. Para manter o total, registre a justificativa antes de confirmar a revisão.</p>'+btn('fix','Usar o produto das notas'):'';
  }
  if(locked&&!notes){
   modal.querySelector('[data-total=total]').textContent=initial(r)??'–';
   modal.querySelector('[data-total=rtotal]').textContent=residual(r)??'–';
  }
  const close=()=>{modal.close();modal.remove();};
  function cancel(){if(!changed||confirm('Descartar as alterações desta ficha?'))close();}
  modal.oncancel=e=>{e.preventDefault();cancel();};
  modal.querySelector('[data-rm=cancel]').onclick=cancel;
  modal.onclick=e=>{
   e.stopPropagation();
   if(e.target.closest('[data-rm=fix]')){
    changed=true;useProduct.add('total');useProduct.add('rtotal');el('checked').checked=false;totals();
   }
  };
  modal.oninput=e=>{
   changed=true;
   if(!notes&&e.target.name!=='checked'&&!planFields.includes(e.target.name))el('checked').checked=false;
   totals();
  };
  form.onsubmit=e=>{
   e.preventDefault();if(locked)return;
   const x=read(),next=notes?x:{...data,rows:isNew?[...data.rows,x]:data.rows.map((item,j)=>i===j?x:item)};
   const error=(!notes&&x.checked&&missingReview(x,year))||checkMap(next,year);
   if(error){modal.querySelector('[role=alert]').textContent=error;return;}
   data=next;dirty=true;close();
   if(isNew){filter='all';query=riskKey(x);sector='';page=0;}
   draw(offline?'Alterações aplicadas. Salve uma cópia editável.':'Alterações aplicadas. Selecione “Salvar mapa”.');
  };
  totals();modal.showModal();modal.querySelector('.rm-body').scrollTop=0;
 }
 function refresh(){page=0;list();}
 root.oninput=e=>{if(e.target.matches('[data-search]')){query=e.target.value;refresh();}};
 root.onchange=async e=>{
  const target=e.target;
  if(target.matches('[data-sector]')){sector=target.value;refresh();}
  if(target.matches('[data-sort]')){sort=target.value;refresh();}
  if(target.matches('[data-filter-by]')){filter=target.value;page=0;draw();}
  if(target.matches('[data-load]')){
   const file=target.files[0];target.value='';
   if(!file)return;
   if(file.size>1000000)return announce('O arquivo JSON excede 1 MB.');
   try{
    const next=JSON.parse(await file.text());
    if(!root.isConnected||!root.contains(target))return;
    const error=checkMap(next,year);if(error)return announce(error);
    if(data.rows.length&&!confirm('Substituir a matriz aberta por '+next.rows.length+' registros de '+year+'?'))return;
    data=next;dirty=true;phase=1;sector=query='';filter='all';page=0;
    draw('Mapa importado. '+(offline?'Salve uma cópia editável.':'Selecione “Salvar mapa” para gravar.'));
   }catch{announce('Não foi possível ler o arquivo. Selecione a cópia JSON do mapa.');}
  }
 };
 root.onclick=e=>{
  const b=e.target.closest('[data-rm]');if(!b)return;
  const k=b.dataset.rm;
  if(k==='load')return $('[data-load]').click();
  if(k==='questions')return editQuestions();
  if(k==='automatic'&&!locked&&confirm('Restaurar as quatro questões com base nos dados atuais do mapa?')){
   delete data.questions;dirty=true;draw();$('.rm-report').open=true;return;
  }
  if(k==='backup')return download(name+'.json',JSON.stringify(data),'application/json');
  if(k==='csv')return download(name+'.csv',riskCsv(data),'text/csv;charset=utf-8');
  if(k==='print')return window.print();
  if(k==='summary'){
   const details=$('.rm-report');details.open=true;details.scrollIntoView({block:'start'});details.querySelector('summary').focus({preventScroll:true});return;
  }
  if(k==='edit'||k==='new'||k==='analysis')return edit(k==='new'?-1:Number(b.dataset.index),k==='analysis');
  if(k==='save'){
   const error=checkMap(data,year);if(error)return announce(error);
   return save(data,saved=>{record=saved;dirty=false;draw(offline?'Cópia preparada. Abra o arquivo baixado para continuar.':'Mapa salvo · versão '+saved.version);});
  }
  if(k==='prev'||k==='next'){page+=k==='prev'?-1:1;list();$('[data-rows]').scrollIntoView({block:'nearest'});return;}
  if(k==='first'||k==='second'){phase=k==='first'?1:2;filter=phase===1?'all':'plan';}
  if(k==='tile')filter=b.dataset.filter;
  if(k==='missing')filter='missing';
  if(k==='clear')filter='all';
  sector=query='';page=0;draw();
 };
 draw();
 return {root,dirty:()=>dirty||!!$('dialog[open]'),snapshot:()=>data};
}
