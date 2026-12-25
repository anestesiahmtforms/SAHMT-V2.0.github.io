import {initialDemandPeriod,validateDemandCalendar} from './checklist-calendar.js';
import {isValidDateKey} from './schedule-date.js';

const label=day=>day.split('-').reverse().join('/');
const range=p=>label(p.start)+' a '+label(p.end);
const following=day=>new Date(Date.parse(day+'T00:00:00Z')+86400000).toISOString().slice(0,10);

export function demandIssue({start,end,original=null},calendar) {
  const prior=calendar.periods.find(p=>p.start===original);
  if(!isValidDateKey(start)||!isValidDateKey(end)||end==='9999-12-31')return 'Informe as duas datas válidas.';
  if(end<start)return 'A data final deve ser igual ou posterior à inicial.';
  if(start<calendar.day&&start!==prior?.start||end<calendar.day)return 'Mantenha os dias anteriores sem alteração.';
  if(prior?.start<=calendar.day&&start!==prior.start)return 'O início de um período em andamento não pode mudar.';
  const overlap=[initialDemandPeriod,...calendar.periods].find(p=>p!==prior&&start<=p.end&&end>=p.start);
  if(overlap)return 'Já existe um período de '+range(overlap)+'. Escolha outras datas.';
  return '';
}

export async function readDemandDay(uid,day) {
  const [{getOperationalModuleDatabase},{getDoc,doc}]=await Promise.all([
    import('./operational-module-firebase.js'),import('firebase/firestore/lite')
  ]);
  const db=await getOperationalModuleDatabase('FG',uid);
  const snapshot=await getDoc(doc(db,'fgScoringPublic','checklist-demand'));
  return snapshot.exists()&&validateDemandCalendar(snapshot.data()).periods.some(p=>day>=p.start&&day<=p.end);
}

export function openDemandDialog({launcher,uid,allowed,request}) {
  if(!allowed()||!launcher.isConnected)return;
  const dialog=document.createElement('dialog');
  dialog.className='sahmt-banner checklist-demand';
  dialog.setAttribute('aria-labelledby','demand-title');
  dialog.innerHTML=`<h2 id="demand-title">Checklist por demanda</h2>
    <div class="sahmt-banner-body">
      <p>O Checklist continua disponível, sem lembrete das 8h, crédito ou penalidade pela conferência.</p>
      <div data-periods></div>
      <form class="sahmt-banner-controls" novalidate hidden>
        <strong data-heading>Novo período</strong>
        <div class="demand-fields">
          <label>Data inicial<input type="date" name="start" required></label>
          <label>Data final<input type="date" name="end" required></label>
        </div>
        <p data-preview></p>
        <button class="primary-button" type="submit">Salvar período</button>
        <button class="secondary-button" type="button" data-reset hidden>Cancelar edição</button>
      </form>
      <p role="status" tabindex="-1"></p>
      <button type="button" class="secondary-button" data-reload hidden>Consultar períodos novamente</button>
    </div>
    <footer><form method="dialog"><button class="secondary-button">Voltar</button></form></footer>`;
  launcher.parentElement.after(dialog);
  const find=s=>dialog.querySelector(s),form=find('.sahmt-banner-controls'),start=form.elements.start,end=form.elements.end;
  const status=find('[role=status]'),periods=find('[data-periods]'),reload=find('[data-reload]');
  const reset=find('[data-reset]'),preview=find('[data-preview]'),heading=find('[data-heading]');
  const submit=form.querySelector('[type=submit]'),back=find('footer button');
  const current=()=>dialog.open&&dialog.isConnected&&launcher.isConnected&&allowed();
  const controller=new AbortController();
  let calendar,original=null,busy=false;
  const observer=new MutationObserver(()=>{if(!dialog.isConnected)dispose();});
  function dispose(){observer.disconnect();controller.abort();dialog.remove();}
  dialog.addEventListener('close',dispose,{once:true});
  dialog.addEventListener('cancel',event=>{if(busy&&calendar)event.preventDefault();});
  observer.observe(document.body,{childList:true,subtree:true});
  function previewPeriod(){
    end.min=start.value>calendar.day?start.value:start.min>calendar.day?start.min:calendar.day;
    const input={start:start.value,end:end.value,original};
    const issue=demandIssue(input,calendar);
    preview.classList.toggle('demand-invalid',!!issue&&!!input.end&&!!input.start);
    preview.textContent=!input.start||!input.end?'Inclui o primeiro e o último dia, no horário de Brasília.':
      issue||'Regras habituais a partir de '+label(following(input.end))+'.'+
      (input.start===calendar.day?' Avisos já enviados hoje não podem ser recolhidos.':'');
    submit.disabled=busy||!!issue;
  }
  function edit(p){
    original=p?.start??null;
    heading.textContent=p?'Editar período':'Novo período';
    start.value=original||'';end.value=p?.end||'';
    start.disabled=!!p&&p.start<=calendar.day;
    start.min=start.disabled?p.start:calendar.day>initialDemandPeriod.end?calendar.day:following(initialDemandPeriod.end);
    reset.hidden=!p;
    status.textContent='';
    previewPeriod();
    if(p)(start.disabled?end:start).focus();
  }
  function render(){
    periods.replaceChildren();
    for(const p of [initialDemandPeriod,...calendar.periods]){
      if(p.end<calendar.day)continue;
      const row=document.createElement('div'),title=document.createElement('strong'),dates=document.createElement('span');
      title.textContent=p.start<=calendar.day?'Em andamento':'Agendado';
      dates.textContent=range(p);
      row.append(title,dates);
      if(p!==initialDemandPeriod){
        const action=(text,click)=>{
          const button=document.createElement('button');
          button.type='button';button.className='secondary-button';button.textContent=text;
          button.setAttribute('aria-label',text+' período de '+range(p));button.onclick=click;row.append(button);
        };
        action('Editar',()=>edit(p));
        if(p.start>calendar.day)action('Cancelar',()=>{
          if(confirm('Cancelar o período de '+range(p)+'?'))void run('remove',{original:p.start,revision:calendar.revision});
        });
      }
      periods.append(row);
    }
    form.hidden=false;
    edit(null);
  }
  async function run(action,data={}){
    if(busy||!current())return;
    busy=true;reload.hidden=true;
    const read=action==='read';
    dialog.querySelectorAll('.sahmt-banner-body :is(button,input)').forEach(el=>{el.disabled=true;});
    back.disabled=!read;
    status.textContent=read?'Consultando períodos…':'Salvando…';
    try{
      const result=await request(uid,'rules-demand-'+action,data,controller.signal);
      if(!current())return;
      if(result.code!==(read?'FG_DEMAND_CALENDAR':'FG_DEMAND_SAVED')||!isValidDateKey(result.data?.day))throw Error('FG_DEMAND_UNAVAILABLE');
      calendar=validateDemandCalendar(result.data);
      render();
      status.textContent=read?'':action==='remove'?'Período cancelado.':'Período salvo de '+range(data)+'.';
      if(!read)status.focus();
    }catch(error){
      if(!current())return;
      status.textContent=({
        FG_RULE_CONFLICT:'O calendário mudou. Consulte novamente antes de salvar.',
        FG_RULE_OVERLAP:'As datas coincidem com outro período.',
        FG_RULE_DATE:'As datas não podem alterar dias já encerrados.',
        FG_RULE_DAY_SETTLED:'Hoje já houve apuração. Escolha uma data futura.',
        FG_SCIENCE_DENIED:'Apenas administradores podem definir os períodos.'
      })[error.code]||(read?'Não foi possível consultar os períodos.':'Não foi possível confirmar a alteração. Consulte os períodos antes de tentar novamente.');
      reload.hidden=false;reload.disabled=false;status.focus();
    }finally{
      busy=false;back.disabled=false;
      if(current()&&calendar&&reload.hidden){
        end.disabled=false;reset.disabled=false;previewPeriod();
      }
    }
  }
  form.oninput=()=>{status.textContent='';previewPeriod();};
  form.onsubmit=event=>{
    event.preventDefault();
    const data={start:start.value,end:end.value,original,revision:calendar.revision};
    if(!demandIssue(data,calendar))void run('save',data);
  };
  reset.onclick=()=>edit(null);reload.onclick=()=>void run('read');
  dialog.showModal();
  void run('read');
}
