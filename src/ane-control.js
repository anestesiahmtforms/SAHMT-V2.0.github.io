import {openBank} from './ane-bank.js';
import {sessionCounters} from './ane-reads.js';
// The control is mounted only on the Administrator menu, never in team mode.
export function openAneControl(host,request,current){
 const dialog=document.createElement('dialog');
 dialog.className='sahmt-banner';
 dialog.setAttribute('aria-labelledby','ane-control-title');
 dialog.innerHTML='<h2 id="ane-control-title">ANE · Dicas adicionais</h2>'+
  '<div class="sahmt-banner-body"><p role="status">Consultando…</p>'+
  '<button class="sahmt-menu-button" type="button" hidden></button><p>As dicas já disponíveis, os alertas e os atalhos continuam funcionando com a geração pausada.</p>'+
  '<button type="button" class="secondary-button" data-bank>Banco de dicas</button>'+
  '<section aria-label="Uso nos últimos sete dias"></section></div>'+
  '<footer><form method="dialog"><button class="secondary-button">Voltar</button></form></footer>';
 const status=dialog.querySelector('[role=status]'),toggle=dialog.querySelector('.sahmt-menu-button'),body=dialog.querySelector('section');
 dialog.querySelector('[data-bank]').onclick=()=>openBank(dialog,request,current);
 async function load(input={}){
  if(!current()||!dialog.open)return;
  toggle.disabled=true;
  status.textContent='Consultando…';
  try{
   const result=await request('advisor.control',input);
   if(!current()||!dialog.open)return;
   status.textContent=result.enabled?'Geração de novas dicas ativa.':'Geração de novas dicas pausada.';
   toggle.textContent=result.enabled?'Pausar geração de dicas':'Ativar geração de dicas';
   toggle.onclick=()=>load({enabled:!result.enabled});
   toggle.hidden=false;
   body.replaceChildren();
   const labels={indicator:'Indicadores',scheduled:'Conferência',survey:'Pesquisas',score:'Desempenho',affiliation:'Grupo',maintenance:'Manutenções',summary:'Relatórios'};
   const local=document.createElement('details'),caption=document.createElement('summary');
   caption.textContent='Consultas neste aparelho · hoje nesta sessão';local.append(caption);
   for(const item of sessionCounters()){
    const p=document.createElement('p');
    p.textContent=(labels[item.name]||'Outras')+' · '+item.reads+' consultas · '+item.hits+' reutilizações · '+item.failed+' falhas · '+Math.round(item.elapsed/Math.max(1,item.reads))+' ms em média';
    local.append(p);
   }
   if(local.children.length===1)local.append('Nenhuma consulta nesta sessão.');
   body.append(local);
   const note=document.createElement('p');
   note.textContent='Últimos 7 dias em Brasília. Apenas pedidos recebidos pela Central. O custo estimado considera os tokens informados. Atrasos incluem cancelamentos detectados e respostas a partir de 35 segundos.';
   body.append(note);
   for(const day of result.days){
    const details=document.createElement('details'),summary=document.createElement('summary'),p=document.createElement('p');
    summary.textContent=day.date.split('-').reverse().join('/')+' · '+day.calls+' chamadas · '+day.hits+' reutilizações';
    p.textContent=day.requests+' pedidos · '+day.failed+' falhas · '+day.paused+' pausados · '+day.late+' atrasos · '+
      (day.requests?Math.round(day.elapsed/day.requests):0)+' ms em média · '+day.inputTokens+' tokens de entrada · '+day.outputTokens+
      ' de saída · US$ '+(day.micros/1e6).toFixed(6).replace('.',',')+' · '+day.unknown+' sem consumo confirmado.';
    details.append(summary,p);body.append(details);
   }
  }catch{
   if(current()&&dialog.open){
    status.textContent='Não foi possível confirmar a configuração.';
    toggle.textContent='Consultar novamente';toggle.onclick=()=>load();toggle.hidden=false;
   }
  }finally{toggle.disabled=false;}
 }
 dialog.onclose=()=>dialog.remove();
 host.append(dialog);dialog.showModal();void load();
}
