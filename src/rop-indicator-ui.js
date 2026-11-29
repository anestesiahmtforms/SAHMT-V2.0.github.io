import {escapeNoticeHtml as escape} from './communication-notice-text.js';

const months=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit'});
const percent=new Intl.NumberFormat('pt-BR',{style:'percent',maximumFractionDigits:2});

export async function mountRopIndicator(host,{area,openRepository,current}) {
  host.innerHTML=`<div class="client-satisfaction">
    <section class="client-satisfaction-card">
      <p>${escape(area)}</p>
      <label>Competência<input type="month" data-rop-period min="2000-01" max="2099-12" value="${months.format(new Date())}"></label>
      <form>
        <label>Quantidade avaliada<input type="number" name="evaluated" inputmode="numeric" min="0" max="1000000" step="1" required></label>
        <label>Quantidade em conformidade<input type="number" name="compliant" inputmode="numeric" min="0" max="1000000" step="1" required></label>
        <p>Conformidade <output data-rop-rate>—</output></p>
        <label>Observações<textarea name="notes" maxlength="2000" rows="3"></textarea></label>
        <button type="submit" class="secondary-button" disabled>Salvar registro</button>
      </form>
      <p role="status"></p>
    </section>
  </div>`;
  const period=host.querySelector('[data-rop-period]'),form=host.querySelector('form');
  const {evaluated,compliant,notes}=form.elements;
  const rate=host.querySelector('[data-rop-rate]'),status=host.querySelector('[role=status]'),button=form.querySelector('button');
  let generation=0,version=0;
  function updateRate() {
    const total=evaluated.valueAsNumber,passes=compliant.valueAsNumber;
    compliant.max=Number.isInteger(total)&&total>=0?total:1000000;
    rate.value=Number.isInteger(total)&&total>0&&Number.isInteger(passes)&&passes>=0&&passes<=total?
      percent.format(passes/total):total===0&&passes===0?'Sem avaliações':'—';
  }
  async function load(repo) {
    const ticket=++generation;
    button.disabled=true;
    evaluated.value=compliant.value=notes.value='';
    updateRate();
    const selected=period.value;
    if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(selected)){
      status.textContent='Selecione uma competência válida.';
      return;
    }
    status.textContent='Carregando registro…';
    try {
      const record=await repo.load(selected);
      if(!current()||ticket!==generation)return;
      version=record?.version??0;
      evaluated.value=record?.evaluated??'';
      compliant.value=record?.compliant??'';
      notes.value=record?.notes??'';
      updateRate();
      button.disabled=false;
      status.textContent=record?'Registro salvo para esta competência.':'';
    }catch {if(current()&&ticket===generation)status.textContent='Não foi possível carregar. Selecione a competência novamente.';}
  }
  try {
    status.textContent='Conectando aos registros…';
    const repo=await openRepository(current);
    if(!current())return;
    period.onchange=()=>void load(repo);
    form.oninput=updateRate;
    form.onsubmit=async event=>{
      event.preventDefault();
      if(!current()||button.disabled||!form.reportValidity())return;
      const fields={evaluated:evaluated.valueAsNumber,compliant:compliant.valueAsNumber,notes:notes.value.trim()};
      if(!Number.isInteger(fields.evaluated)||!Number.isInteger(fields.compliant)||fields.compliant>fields.evaluated)return;
      const ticket=generation;
      period.disabled=button.disabled=true;
      status.textContent='Salvando…';
      try {
        const record=await repo.save(period.value,fields,version);
        if(current()&&ticket===generation){version=record.version;status.textContent='Registro salvo.';}
      }catch {
        if(current()&&ticket===generation)status.textContent='Não foi possível salvar. Reabra o indicador para conferir a versão atual.';
      }finally {if(current()&&ticket===generation)period.disabled=button.disabled=false;}
    };
    await load(repo);
  }catch {if(current())status.textContent='Não foi possível abrir o registro desta ROP.';}
}
