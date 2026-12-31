const endpoint='https://sahmt-fl-monitoramento.sahmt-fl-886c1e77.workers.dev/admin/report';
const number=n=>Number.isFinite(n)?n.toLocaleString('pt-BR'):'—';
const time=t=>new Date(t).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
const stamp=t=>new Date(t-10800000).toISOString().slice(0,10);
const names=['Cadastro','Gestão','Registros','Indicadores','Pesquisas','Comunicação','Checklist','Etiquetas','Controle','Escala','Funcional'];
async function read(uid,date,signal){
 const [{auth},{appCheckReady},{getToken}]=await Promise.all([import('./firebase-auth.js'),import('./firebase-app.js'),import('firebase/app-check')]);
 const user=auth.currentUser,check=await appCheckReady;
 if(!check||user?.uid!==uid)throw Error('Acesso administrativo indisponível.');
 const [token,proof]=await Promise.all([user.getIdToken(),getToken(check)]);
 if(user!==auth.currentUser)throw Error();
 const response=await fetch(endpoint+(date?'?date='+date:''),{signal,credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',headers:{Authorization:'Bearer '+token,'X-Firebase-AppCheck':proof.token}});
 if(!response.ok||auth.currentUser!==user)throw Error(String(response.status));
 const data=await response.json();
 if(auth.currentUser!==user||data.rows?.length!==11)throw Error();
 return data;
}
export function openFlReport({shadow,uid,signal,current,back,load=read}){
 const dialog=document.createElement('dialog');
 dialog.id='fl';dialog.setAttribute('aria-label','ANE · Relatório administrativo FL');
 dialog.innerHTML=`<style>
 #fl{width:min(94vw,540px);height:min(88dvh,750px);padding:10px;overflow:hidden;border:1px solid #a6ccdb;color:#10334e;background:#f2f7fa;border-radius:22px;box-shadow:0 15px 60px #001f3655;font:14px/1.42 system-ui}
 #fl[open]{display:flex;flex-direction:column;gap:10px}#fl::backdrop{background:#06223ec4;backdrop-filter:blur(4px)}
 #fl h2{font-size:17px;text-align:center;color:white;margin:0;background:linear-gradient(120deg,#0c3451,#006861);padding:14px 5px;border-radius:15px}
 #fl nav{display:flex;gap:8px}#fl select,#fl button{border-radius:12px;padding:8px 12px;min-height:44px;font:inherit;font-weight:700;border:1px solid #aac6d5;background:#fff;color:#10334e}#fl select{min-width:0;flex:1}#fl button{background:#dfedf5}#fl button:last-child{background:#103b59;color:white}
 #fl main{overflow:auto;overscroll-behavior:contain;flex:1;padding:0 3px}#fl article{padding:12px;margin:0 0 9px;background:white;border:1px solid #cfdee5;border-radius:14px}
 #fl h3{font-size:15px;margin:0 0 6px}#fl small{display:block;font-size:12px;color:#385568;margin:4px 0}
 #fl .warning{font-weight:700;color:#903213}#fl .ok{color:#006359;font-weight:650}
 #fl progress{width:100%;height:10px;display:block;margin:6px 0;accent-color:#08766d}#fl .high progress{accent-color:#bc4a20}
 </style><h2>ANE · Relatório FL</h2><nav><select aria-label="Período do relatório"><option value="">Última atualização</option></select><button type="button">Atualizar</button></nav><main tabindex="0" aria-live="polite"></main><button type="button">Voltar à ANE</button>`;
 const main=dialog.querySelector('main'),select=dialog.querySelector('select'),refresh=dialog.querySelector('nav button');
 for(let i=0;i<32;i++){const d=stamp(Date.now()-86400000*i);select.add(new Option(d.split('-').reverse().join('/')+' · diário',d));}
 const add=(el,tag,text,cls='')=>{const child=document.createElement(tag);child.textContent=text;child.className=cls;el.append(child);return child;};
 function show(data){
  main.replaceChildren();
  const n=data.rows.filter(r=>r.official).length;
  const high=data.rows.filter(r=>r.level>0).map(r=>r.alias);
  const intro=add(main,'article','');
  add(intro,'h3',time(data.at)+' · Brasília');
  add(intro,'div',data.onlyFF?'Apenas os fechamentos de conexões estão disponíveis nesta data.':'Medição geral disponível em '+n+' de 11 instâncias.');
  if(high.length)add(intro,'div','Atenção em '+high.join(', ')+'.','warning');
  add(intro,'small','A cota de 50.000 leituras é individual. As amostras do app são parciais e não se somam ao Google. Os horários podem diferir.');
  add(intro,'small','O aviso de proteção indica o nível sugerido na coleta. Consultas agrupadas são pedidos duplicados evitados no app.');
  const links=data.links;
  if(links){
   add(intro,'strong','Conexões de FA a FK · '+links.date.split('-').reverse().join('/'));
   for(const source of ['fl','remote']){
    const x=links[source];
    add(intro,'small',x?x.source+' · '+time(x.at)+' · '+(x.total-x.failed.length)+' de '+x.total+' endereços responderam'+(x.failed.length?' · Falhas em '+x.failed.join(', '):''):(source==='fl'?'FL':'CODEX')+' · Teste de rede ainda indisponível');
   }
   add(intro,'small','O teste de rede verifica se houve resposta HTTP, inclusive de erro. As interrupções reais aparecem nas métricas do Cloudflare.');
  }
  for(const row of data.rows){
   if(data.onlyFF&&!links?.rows?.[row.alias]&&!(row.alias==='FF'&&data.ffDaily))continue;
   const {alias,official:o,partial:p,level}=row;
   const card=add(main,'article','',level>=2?'high':'');
   add(card,'h3',alias+' · '+names[alias.charCodeAt(1)-65]);
   const link=links?.rows?.[alias];
   if(link){
    const metric=link.cloud,prev=links.prior?.[alias]?.cloud;
    add(card,'strong','Conexões · '+links.date.split('-').reverse().join('/'));
    if(metric){
     add(card,'div','Cloudflare · '+number(metric.interrupted)+' desconexões em '+number(metric.total)+' chamadas ('+number(metric.percent)+'%)');
     if(prev)add(card,'small','Ciclo anterior · '+number(prev.percent)+'%');
    }else add(card,'small',link.state==='empty'?'Sem chamadas registradas':link.state==='pending'?'Aguardando autorização do Analytics':'Métrica oficial indisponível');
   }
   if(alias==='FF'&&data.ffDaily){
    const f=data.ffDaily;
    add(card,'strong','Conexões · ciclo de '+f.date.split('-').reverse().join('/'));
    const delta=(n,base)=>base==null?'':(' · '+(n>base?'+':'')+(n-base).toFixed(1).replace('.',',')+' p.p.');
    add(card,'div',f.reads==null?'Leituras do ciclo indisponíveis':number(f.reads)+' leituras oficiais de 50.000 · '+(f.reads/500).toFixed(1).replace('.',',')+'%',f.reads>=35000?'warning':'');
    if(f.prior?.reads!=null)add(card,'small','Ciclo anterior · '+number(f.prior.reads)+' leituras');
    if(f.cloud){
     const base=99600/3839;
     const baseline=f.date==='2026-12-30';
     add(card,'div','Cloudflare · '+number(f.cloud.interrupted)+' desconexões em '+number(f.cloud.total)+' chamadas ('+String(f.cloud.percent).replace('.',',')+'%)');
     add(card,'small',baseline?'Referência anterior à correção':delta(f.cloud.percent,Math.round(base*10)/10).slice(3)+' em relação aos 25,9% de 30/12/2026',f.cloud.percent>base?'warning':'');
     if(f.date==='2026-12-31')add(card,'small','A atualização ocorreu durante este ciclo.');
    }
    else add(card,'small','Taxa do Cloudflare indisponível.');
    if(f.app)add(card,'div','Amostra do app · '+f.app.aborted+' cancelamentos e '+f.app.network+' falhas de transporte ou resposta em '+f.app.total+' chamadas ('+f.app.percent+'%)'+(f.prior?.app==null?'':delta(f.app.percent,f.prior.app)+' vs. ciclo anterior'));
    else add(card,'small','Sem amostra de conexões do app neste ciclo.');
   }
   if(data.onlyFF)continue;
   if(alias==='FF'&&data.ffDaily)add(card,'strong','Medição geral de FL');
   if(o){
    add(card,'strong',number(o.reads)+' leituras · '+number(Math.round(o.reads/5)/100)+'%');
    const meter=add(card,'progress','');meter.max=50000;meter.value=o.reads;meter.setAttribute('aria-label','Consumo de '+alias);
    add(card,'div',number(Math.max(0,50000-o.reads))+' disponíveis na medição');
    add(card,'small','Google até '+time(o.end)+' · Gravações '+number(o.writes)+' · Exclusões '+number(o.deletes));
    add(card,'small','Projeção no ritmo observado · '+number(row.forecast)+' leituras',row.forecast>=50000?'warning':'');
   }else add(card,'div','Sem medição oficial neste ciclo.');
   if(p){
    add(card,'small','Amostra do app · '+number(p.docs)+' documentos retornados · '+number(p.calls)+' chamadas de serviço');
    add(card,'small','Consultas agrupadas '+number(p.shared)+' · Erros '+number(p.errors)+' · Alertas de cota '+number(p.quota));
    if(row.peak?.docs)add(card,'small','Pico em 5 min · '+number(row.peak.docs)+' documentos às '+time(row.peak.time));
    if(row.days)add(card,'small','Média de '+row.days+' dias · '+number(row.mean)+' documentos',row.spike?'warning':'');
   }else add(card,'small','Sem amostra do app.');
   if(level)add(card,'div','Proteção · '+['','Atenção','Economia','Alta','Crítica'][level],'warning');
  }
  main.scrollTop=0;
 }
 let job;
 async function update(){
  job?.abort();job=new AbortController();const own=job;
  const timer=setTimeout(()=>own.abort(),18000);
  refresh.disabled=true;main.textContent='Consultando o FL…';
  try{
   const data=await load(uid,select.value,own.signal);
   if(current()&&own===job&&dialog.open)show(data);
  }catch(e){
   if(job===own&&dialog.open)main.textContent=e.message==='404'?'Ainda não há relatório para esse período.':e.message==='403'?'Acesso restrito à administração.':'Não foi possível consultar o FL. Tente atualizar.';
  }finally{clearTimeout(timer);if(job===own)refresh.disabled=false;}
 }
 const stop=()=>{job?.abort();dialog.remove();};
 signal.addEventListener('abort',stop,{once:true});
 dialog.onclose=()=>{signal.removeEventListener('abort',stop);stop();if(current())back();};
 dialog.lastElementChild.onclick=()=>dialog.close();select.onchange=refresh.onclick=update;
 shadow.append(dialog);dialog.showModal();void update();
}
