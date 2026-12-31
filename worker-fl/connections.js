import {periods,cloudFF,ratio} from './ff-daily.js';
export const stations={
 FA:["1851e9f4cd5f026371beaa2c5a85f1b8","anestesiahmtforms","auth-broker","operational-channel"],
 FB:["679464db2379db8562b62ae982f30471","anestesiahmtforms2","fb-performance","html-training"],
 FC:["57b8b02c577b6f61e96a61ce44142d2e","anestesiahmtforms3","fc-integration"],
 FD:["434b7325287b58f36d214c9403819db2","anestesiahmtforms4","indicators"],
 FE:["fb3d38f501820ddf90764aadaa94fc89","anestesiahmtforms5","fe-surveys","fe-vacations"],
 FF:["7c4c3dcb7472c5daa58620efd358dfb1","anestesiahmtforms6","ff-comunicacao"],
 FG:["32d626bfc004f82f58be357bef26c66c","sahmt-fg-32d626bf","fg-checklist"],
 FH:["f7b8a88b3a8fb51563a0b1943b4f03c0","sahmt-fh-f7b8a88b","fh-etiquetas"],
 FI:["948f85652861c7c25506625091d2120d","sahmt-fi-948f8565","fi-control"],
 FJ:["563bc56aba4539b2621b9a0eb4520e32","sahmt-fj-563bc56a","fj-escala"],
 FK:["735b93b5ee83e7b713a494ca297a1812","sahmt-v2","functional-auth-fk"],
};
const targets=Object.entries(stations).flatMap(([alias,[,zone,...names]])=>names.map(name=>({alias,url:'https://sahmt-'+name+'.'+zone+'.workers.dev/cdn-cgi/trace'})));
const ttl={expirationTtl:33*86400};
export async function connections(env,now){
 const p=periods(now)[0];
 if(!p)return;
 const key='connections:'+p.date;
 const hadReport=await env.AUDIT.get(key,'json');
 const report=hadReport||{date:p.date,rows:{}};
 const tasks=[];
 for(const [alias,[account,,...names]] of Object.entries(stations)){
  if(alias==='FF'||report.rows[alias]?.cloud||report.rows[alias]?.state==='empty')continue;
  const token=env[alias+'_ANALYTICS'];
  if(!token){report.rows[alias]={state:'pending'};continue;}
  tasks.push(async()=>{
   const stats=[];
   for(const name of names){
    const row=await cloudFF(p,token,account,'sahmt-'+name).catch(()=>null);
    if(!row){report.rows[alias]={state:'error'};return;}
    stats.push(row);
   }
   const total=stats.reduce((s,x)=>s+x.total,0),lost=stats.reduce((s,x)=>s+x.interrupted,0);
   report.rows[alias]={state:total?'ok':'empty',cloud:ratio(total,lost),workers:stats};
  });
 }
 const tasksStarted=tasks.length;
 async function run(){while(tasks.length)await tasks.shift()();}
 await Promise.all([run(),run(),run()]);
 if(tasksStarted||!hadReport)await env.AUDIT.put(key,JSON.stringify(report),ttl);
 return report;
}
export async function network(env,now){
 const results=[];
 for(const {url} of targets){
  try{
   const response=await fetch(url,{method:'HEAD',redirect:'manual',signal:AbortSignal.timeout(5000)});
   results.push(response.status);
  }catch{results.push(0);}
 }
 return save(env,now,'FL',results);
}
async function save(env,at,source,results){
 const failed=targets.filter((_,i)=>!results[i]).map(x=>x.alias);
 const row={at,source,total:results.length,failed};
 await env.AUDIT.put('transport:'+source+(source==='CODEX'?':v2:':':')+new Date(at-9*3600000).toISOString().slice(0,10),JSON.stringify(row),ttl);
 return row;
}
export async function details(env,date){
 if(!date)return null;
 const previous=new Date(Date.parse(date+'T12:00:00Z')-86400000).toISOString().slice(0,10);
 const day=new Date(Date.parse(date+'T12:00:00Z')+86400000).toISOString().slice(0,10);
 const keys=['connections:'+date,'connections:'+previous,'transport:FL:'+day,'transport:CODEX:v2:'+day];
 const values=await env.AUDIT.get(keys,{type:'json'});
 const [report,prior,fl,remote]=keys.map(k=>values.get(k));
 return {date,rows:report?.rows||{},prior:prior?.rows||{},fl,remote};
}
const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),x=>x.toString(16).padStart(2,'0')).join('');
export async function station(req,env,path){
 const reply=(status,text=null)=>new Response(text,{status,headers:{'Cache-Control':'no-store'}});
 if(path==='/codex'&&req.method==='GET'){
  const nonce=crypto.randomUUID();
  return new Response(page(nonce),{headers:{'Content-Type':'text/html;charset=UTF-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; script-src 'nonce-"+nonce+"'; style-src 'unsafe-inline'; connect-src 'self' "+targets.map(t=>new URL(t.url).origin).join(' ')}});
 }
 if(req.method!=='POST'||req.headers.get('Origin')!==new URL(req.url).origin||Number(req.headers.get('content-length')||Infinity)>256)return reply(403);
 const key=req.headers.get('X-Station');
 if(!/^[a-f0-9-]{36}$/.test(key||''))return reply(403);
 const hash=await digest(key);
 if(hash!==await env.AUDIT.get('codex-device'))return reply(403);
 const already=await env.AUDIT.get('transport:CODEX:v2:'+new Date(Date.now()-9*3600000).toISOString().slice(0,10),'json');
 if(already)return reply(204);
 if(path==='/codex/check')return reply(200);
 const results=await req.json().catch(()=>null);
 if(!Array.isArray(results)||results.length!==targets.length||!results.every(x=>typeof x==='boolean'))return reply(400);
 await save(env,Date.now(),'CODEX',results);
 return reply(200);
}
function page(nonce){
 return `<!doctype html><meta charset=utf-8><title>SAHMT · CODEX</title>
 <style>body{background:#103650;color:white;font:20px system-ui;margin:10%}main{max-width:650px;margin:auto}strong{color:#91ffce}code{overflow-wrap:anywhere;font-size:16px}</style>
 <main><h2>SAHMT · Monitor de rede CODEX</h2><strong id="msg">Verificando cadastro…</strong><p id="info"></p><code id="id"></code>
 <p>Deixe esta aba aberta. O teste diário verifica a conexão aos 14 endereços de FA a FK. Não acessa mensagens ou documentos.</p></main>
 <script nonce="${nonce}">
 const key=localStorage.deviceKey||=crypto.randomUUID();
 const post=(path,data)=>fetch('/codex/'+path,{method:'POST',headers:{'X-Station':key},body:JSON.stringify(data),redirect:'error',signal:AbortSignal.timeout(15000)});
 async function run(){
  let delay=3600000;
  try{
   const today=new Date(Date.now()-9*3600000).toISOString().slice(0,10);
   if(localStorage.dayV2===today){msg.textContent='Teste enviado · '+localStorage.last;return}
   const check=await post('check',[]);
   if(check.status===403){
    msg.textContent='Aguardando cadastro em FL';
    document.getElementById('id').textContent=await (${digest.toString()})(key);
    delay=300000;return;
   }
   if(!check.ok)throw Error();
   if(check.status===204){localStorage.dayV2=today;localStorage.last=today;msg.textContent='Teste enviado · '+today;return}
   document.getElementById('id').textContent='';
   msg.textContent='Medindo conectividade…';
   const results=[];
   for(const url of ${JSON.stringify(targets.map(t=>t.url))}){
    try{await fetch(url,{method:'HEAD',mode:'no-cors',cache:'no-store',credentials:'omit',redirect:'follow',signal:AbortSignal.timeout(8000)});results.push(true)}catch{results.push(false)}
   }
   if(!(await post('sample',results)).ok)throw Error();
   localStorage.last=new Date().toLocaleString('pt-BR');localStorage.dayV2=today;
   msg.textContent='Teste enviado · '+localStorage.last;
   info.textContent=results.filter(Boolean).length+' de 14 endereços responderam.';
  }catch{msg.textContent='Sem confirmação. Nova tentativa em uma hora.'}
  finally{setTimeout(run,delay)}
 }
 run();
 </script>`;
}

