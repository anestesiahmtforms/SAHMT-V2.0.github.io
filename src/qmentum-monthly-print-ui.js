import {FIELD_LABELS} from './qmentum-catalog.js';
import {escapeQ as escape} from './qmentum-charts.js';
import {MONTHLY_PRINTS,makeMonthlyPrintPreview,readMonthlyPrints} from './qmentum-monthly-print-reader.js';

const number=value=>value.toLocaleString('pt-BR');

export function monthlyPrintSummary(preview) {
 const totals=[
  ['Bloco / Hemodinâmica',preview.block],
  ['Endoscopia',preview.endoscopy],
  ['Procedimentos cirúrgicos',preview.counts.surgical],
  ['Procedimentos anestésicos',preview.counts.anestheticProcedures]
 ];
 const counts=Object.entries(preview.counts).filter(([key])=>key!=='surgical'&&key!=='anestheticProcedures')
  .map(([key,value])=>[FIELD_LABELS[key],value]);
 return `<section class="qm-monthly-print-preview" aria-label="Prévia da leitura dos prints"><h4>Prévia dos prints · ${escape(preview.period)}</h4>`+
  `<dl>${[...totals,...counts].map(([label,value])=>`<div><dt>${escape(label)}</dt><dd>${number(value)}</dd></div>`).join('')}</dl></section>`;
}

export function mountMonthlyPrints(host,{period,onRead,isCurrent=()=>true,read=readMonthlyPrints}) {
 const sources=Object.entries(MONTHLY_PRINTS);
 host.innerHTML=`<section class="qm-monthly-print" data-print-root aria-busy="false">
  <div class="qm-monthly-print-files">${sources.map(([kind,label])=>`<label class="qm-field">${label}<input data-monthly-print="${kind}" type="file" accept="image/png,image/jpeg"></label>`).join('')}</div>
  <details><summary>Regras de leitura dos quatro prints</summary>
   <p><strong>Técnicas anestésicas.</strong> Use a primeira coluna Quantidade. Cada técnica de uma combinação recebe a quantidade integral. Geral + Analgesia Sistêmica conta em Geral. Outra Técnica conta em Sedação e Regional. Raquianestesia Analgésica e Peridural Analgésica contam em seus respectivos grupos. O total anestésico soma os sete grupos. O Total geral, quando aparece, confere a soma das linhas da tabela.</p>
   <p><strong>Bloco / Hemodinâmica e Endoscopia.</strong> Leia o valor do canto inferior direito de cada gráfico, com o ponto como separador de milhar. A soma dos dois valores fornece o total cirúrgico.</p>
   <p><strong>Indicadores obrigatórios.</strong> Leia os cartões de 01 a 09, incluindo 7A e 7B. Zeros legíveis serão preenchidos. Corrija os anexos que tiverem valores ausentes, ambíguos ou ilegíveis.</p>
  </details>
  <button type="button" class="secondary-button" data-monthly-run>Executar leitura dos prints</button>
  <p role="status" aria-live="polite" data-monthly-status></p><ul data-monthly-errors hidden></ul>
 </section>`;
 const root=host.firstElementChild,status=root.querySelector('[data-monthly-status]');
 const errors=root.querySelector('[data-monthly-errors]'),start=root.querySelector('[data-monthly-run]');
 const controls=[...root.querySelectorAll('input,button')];
 function showErrors(issues) {
  errors.innerHTML=Object.entries(issues).map(([kind,error])=>`<li><strong>${escape(MONTHLY_PRINTS[kind])}</strong> · ${escape(error)}</li>`).join('');
  errors.hidden=!Object.keys(issues).length;
 }
 start.onclick=async()=>{
  const files=Object.fromEntries(sources.map(([kind])=>[kind,root.querySelector(`[data-monthly-print="${kind}"]`).files[0]]));
  const missing=Object.fromEntries(sources.filter(([kind])=>!files[kind]).map(([kind])=>[kind,'Anexe este print.']));
  showErrors(missing);
  if(Object.keys(missing).length){status.textContent='A leitura precisa dos quatro prints da competência.';return;}
  root.setAttribute('aria-busy','true');
  controls.forEach(control=>control.disabled=true);
  status.textContent='Preparando a leitura das imagens…';
  try{
   const {readings,errors:issues}=await read(files,{onProgress:label=>{
    if(isCurrent())status.textContent='Lendo '+label+'…';
   },isCurrent});
   if(!isCurrent())return;
   showErrors(issues);
   if(Object.keys(issues).length){status.textContent='Confira os prints indicados e execute a leitura novamente.';return;}
   onRead(makeMonthlyPrintPreview(period,readings));
  }catch(error){
   if(isCurrent())status.textContent=error.message||'Não foi possível ler os prints.';
  }finally{
   root.setAttribute('aria-busy','false');
   controls.forEach(control=>control.disabled=false);
  }
 };
}
