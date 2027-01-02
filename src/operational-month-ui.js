import {mountSemester,unavailable} from './operational-semester-ui.js';
import {previousMonth,daysInMonth} from './operational-month.js';
import {prepareDocumentFile,documentBase64} from './document-image.js';
const rate=(n,d)=>d?100*n/d:null;
const pct=value=>value==null?'—':value.toLocaleString('pt-BR',{maximumFractionDigits:1})+'%';
const metrics=[['late','Atrasos','#a3313c'],['covered','Substituições','#14649b'],['away','Férias','#007567']];
export function chart(report){
 const {month,days,team}=report;
 if(!Number.isInteger(team)||team<1||!Array.isArray(days)||days.length!==daysInMonth(month))throw Error();
 const valid=days.every((d,i)=>d.day===i+1&&Number.isInteger(d.team)&&d.team>=0&&d.team<=team&&
  Number.isInteger(d.away)&&d.away>=0&&d.away<=d.team&&
  (d.scheduled===null?d.late===null&&d.covered===null:
   Number.isInteger(d.scheduled)&&d.scheduled>0&&d.scheduled<=d.team&&
   [d.late,d.covered].every(v=>Number.isInteger(v)&&v>=0&&v<=d.scheduled)));
 if(!valid)throw Error();
 const sum=k=>days.reduce((n,d)=>n+(d[k]||0),0);
 const missing=days.filter(d=>!d.scheduled).map(d=>d.day);
 const per=(d,k)=>rate(d[k],k==='away'?d.team:d.scheduled);
 const analysis=[];
 const cards=metrics.map(([k,label,color])=>{
  if(k!=='away'&&unavailable(month))return '<section><strong>'+label+' · S/R</strong><small>Sem eventos ativos disponíveis.</small></section>';
  const denom=sum(k==='away'?'team':'scheduled');
  const peak=days.filter(d=>d[k]>0).sort((a,b)=>per(b,k)-per(a,k)||b[k]-a[k])[0];
  if(peak){
   const impact={late:'Verifique se foi necessário ajustar a distribuição da equipe ou a cobertura de plantões.',covered:'Revise as trocas de plantão e a continuidade da equipe.',away:'Confira se a reserva de pessoal comportou as ausências.'}[k];
   analysis.push('<li><b>'+label+' · dia '+peak.day+'</b> · '+pct(per(peak,k))+'. '+impact+'</li>');
  }
  const bars=days.map(d=>{
   const value=per(d,k);
   return '<i title="Dia '+d.day+' · '+pct(value)+'" style="height:'+(value??100)+'%;background:'+(value==null?'repeating-linear-gradient(45deg,#eee 0 3px,#c5d0d9 3px 5px)':color)+'"></i>';
  }).join('');
  return '<section><strong>'+label+' · '+pct(rate(sum(k),denom))+'</strong><small>'+sum(k)+' de '+denom+' pessoas-dia</small>'+
   '<div class="op-bars" aria-hidden="true">'+bars+'</div><div class="op-axis"><span>Dia 1</span><span>15</span><span>'+days.length+'</span></div></section>';
 }).join('');
 const rows=days.map(d=>'<tr>'+[d.day,d.scheduled??'—',d.team,...(unavailable(month)&&d.scheduled?['S/R','S/R']:[d.late??'—',d.covered??'—']),d.away].map(n=>'<td>'+n+'</td>').join('')+'</tr>').join('');
 return '<h4>Equipe efetiva · '+month.slice(5)+'/'+month.slice(0,4)+'</h4><p>'+team+' efetivos com vínculo confirmado · '+(days.length-missing.length)+' dias com escala válida.</p>'+
  (missing.length?'<p>Sem escala efetiva confirmada nos dias '+missing.join(', ')+'. As faixas hachuradas indicam ausência de base.</p>':'')+
  cards+'<p>Base diária de 0 a 100%. Atrasos e substituições usam os efetivos escalados. Férias usam o total de efetivos. O percentual mensal divide a soma dos casos pela soma das bases diárias.</p>'+
  '<p>Cada efetivo conta uma vez por tipo e dia. Substituição indica o efetivo coberto. Férias reúnem eventos e períodos registrados, sem duplicação. As categorias podem coincidir.</p>'+
  '<h4>Possíveis impactos · picos diários</h4>'+(analysis.length?'<ul>'+analysis.join('')+'</ul>':'<p>Sem eventos confirmados na base disponível.</p>')+
  '<p>Avalie os impactos das ausências e substituições na cobertura da escala. Analise separadamente as causas das suspensões pela Anestesiologia.</p>'+
  '<details><summary>Conferir contagens por dia</summary><div style="overflow:auto"><table><thead><tr><th>Dia</th><th>Escala</th><th>Equipe</th><th>Atrasos</th><th>Trocas</th><th>Férias</th></tr></thead><tbody>'+rows+'</tbody></table></div></details>';
}
async function readReport(month,user,signal){
 const {auth}=await import('./firebase-auth.js');
 const who=auth.currentUser;
 if(!who||who.uid!==user.uid||auth.app.options.projectId!=='sahmt-gestao-5ae66')throw Error();
 const res=await fetch('https://sahmt-fi-control.sahmt-fi-948f8565.workers.dev/v1/operational-month?'+(month.includes('-S')?'semester=':'month=')+month,
  {method:'POST',headers:{Authorization:'Bearer '+await who.getIdToken()},cache:'no-store',redirect:'error',signal});
 if(!res.ok||who!==auth.currentUser)throw Error();
 const report=await res.json();
 if(!report.pending&&(report.period||report.month)!==month)throw Error();
 return report;
}
export function mountOperationalMonth(host,{store,user,current,signal,read=readReport,reviewPeriod,lazy=false}){
 const latest=previousMonth();
 const panel=document.createElement('div');
 panel.dataset.semester='';
 mountSemester(panel,{store,user,current,signal,read,chart,latest,reviewPeriod});
 if(reviewPeriod){host.replaceChildren(panel);return;}
 host.innerHTML='<h4>Relatório mensal da equipe</h4><label>Mês avaliado<input type="month" min="2026-07" max="'+latest+'" value="'+latest+'"></label>'+
  '<button type="button" data-load>Consultar mês</button><div data-chart role="status"></div>'+
  '<section><h4>Suspensões pela Anestesiologia</h4><p>Anexe o gráfico de suspensões e suas causas, elaborado com a Enfermagem. Use somente imagem agregada, sem identificação de pacientes ou profissionais.</p>'+
  '<label>Enviar print ou colar com Ctrl+V<input type="file" accept="image/png,image/jpeg,image/webp"></label>'+
  '<div tabindex="0" data-paste>Selecione aqui para colar a imagem</div><img hidden alt="Gráfico de suspensões pela Anestesiologia">'+
  '<p data-note role="status"></p><button type="button" data-save disabled>Salvar print</button></section>';
 host.prepend(panel);
 const q=s=>host.querySelector(s),month=q('[type=month]'),load=q('[data-load]'),file=q('[type=file]'),save=q('[data-save]'),image=q('img'),note=q('[data-note]'),body=q('[data-chart]');
 let before,preview,job,seq=0,saving=false,loaded;
 const valid=n=>n===seq&&current()&&!signal.aborted;
 const path=()=> 'managementAreas/area-gestao-operacional/operationalMonths/'+month.value;
 const show=src=>{image.hidden=!src;if(src)image.src='data:image/jpeg;base64,'+src;else image.removeAttribute('src');};
 async function refresh(){
  if(saving)return;
  const n=++seq,m=month.value;
  job?.abort();job=new AbortController();
  before=null;preview=null;file.value='';file.disabled=save.disabled=true;show('');note.textContent='';
  if(!/^20\d\d-(0[1-9]|1[0-2])$/.test(m)||m<'2026-07'||m>latest){body.textContent='Escolha um mês já encerrado desde julho de 2026.';return;}
  body.textContent='Consultando o relatório…';
  const key=path();store.refresh([key]);
  store.read(key).then(data=>{
   if(!valid(n))return;
   before=data;loaded=m;show(data.image);file.disabled=false;
   note.textContent=data.image?'Print registrado para este mês.':'Ainda não há print neste mês.';
  }).catch(()=>{if(valid(n))note.textContent='Não foi possível consultar o print.';});
  try{
   const result=await read(m,user,job.signal);
   if(valid(n))body.innerHTML=result.pending?'<p>Relatório ainda não disponível. Consulte novamente mais tarde.</p>':chart(result);
  }catch{if(valid(n))body.textContent='Não foi possível confirmar o relatório. Tente consultar novamente.';}
 }
 async function prepare(blob){
  if(!before||saving||file.disabled||!blob)return;
  const n=seq;file.disabled=save.disabled=true;preview=null;show(before.image);
  try{
   const prepared=await prepareDocumentFile(blob);
   if(!prepared.image||prepared.blob.size>675000)throw Error();
   const src=await documentBase64(prepared.blob);
   if(!valid(n))return;
   preview=src;show(src);save.disabled=false;note.textContent='Prévia · confira o mês e a imagem antes de salvar.';
  }catch{if(valid(n))note.textContent='Use um print de imagem menor ou recorte o gráfico.';}
  finally{if(valid(n))file.disabled=false;}
 }
 host.onpaste=e=>{const pic=[...(e.clipboardData?.files||[])].find(f=>f.type.startsWith('image/'));if(pic){e.preventDefault();void prepare(pic);}};
 file.onchange=()=>prepare(file.files[0]);
 save.onclick=async()=>{
  if(!preview||!before||saving||!valid(seq)||month.value!==loaded)return;
  if(before.image&&!window.confirm('Substituir o print de '+month.value+'?'))return;
  const n=seq;saving=month.disabled=load.disabled=save.disabled=file.disabled=true;
  try{
   before=await store.save(path(),before,{image:preview});
   if(valid(n)){preview=null;note.textContent='Print salvo para '+month.value+'.';}
  }catch{if(valid(n))note.textContent='Não foi possível salvar. Consulte o mês antes de tentar de novo.';}
  finally{saving=false;if(valid(n))month.disabled=load.disabled=file.disabled=false;}
 };
 signal.addEventListener('abort',()=>job?.abort(),{once:true});
 month.onchange=()=>{
  ++seq;job?.abort();before=preview=loaded=undefined;
  file.disabled=save.disabled=true;show('');note.textContent='';
  body.textContent='Clique em Consultar mês para abrir o resultado salvo.';
 };
 load.onclick=refresh;
 file.disabled=true;
 if(!lazy)void refresh();
}
