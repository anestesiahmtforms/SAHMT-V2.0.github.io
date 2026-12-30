import {appendFileSync,readdirSync,statSync} from 'node:fs';
import {execFileSync} from 'node:child_process';

const env=process.env;
function report(text){
 console.log(text);
 if(env.GITHUB_STEP_SUMMARY)appendFileSync(env.GITHUB_STEP_SUMMARY,text+'\n');
}
function bytes(dir){
 return readdirSync(dir,{withFileTypes:true}).reduce((sum,e)=>{
  const p=dir+'/'+e.name;
  if(e.isSymbolicLink())throw Error('Unexpected link in site');
  return sum+(e.isDirectory()?bytes(p):statSync(p).size);
 },0);
}
const mode=process.argv[2];
if(mode==='size'){
 const total=bytes('dist');
 report('### Site antes da compactação\n'+(total/1e6).toFixed(2)+' MB · '+(total/1e7).toFixed(2)+'% de 1 GB');
 if(total>=800e6)console.log('::warning::Site acima de 800 MB');
 if(!total||total>1e9)throw Error('Invalid site size');
}else if(mode==='changes'){
 const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
 const base=env.GITHUB_EVENT_NAME==='push'?env.BEFORE_SHA:'HEAD^';
 const areas=new Set();
 try{
  if(base!=='HEAD^'&&!/^[a-f0-9]{40}$/.test(base))throw Error();
  for(const f of git('diff','--no-renames','--name-only','-z',base,'HEAD').split('\0').filter(Boolean)){
   const [,name]=f.match(/^(?:src\/modules\/|src\/|tests\/modules\/|tests\/)?([a-zA-Z0-9_-]+)/)||[];
   areas.add(name||'infraestrutura');
  }
 }catch{areas.add('Comparação indisponível');}
 report('### Áreas alteradas · validação completa mantida\n'+([...areas].sort().join(', ')||'Sem diferenças'));
}else if(mode==='audit'){
 const api=async path=>{
  const response=await fetch(env.GITHUB_API_URL+'/repos/'+env.GITHUB_REPOSITORY+'/actions/'+path,{headers:env.GITHUB_TOKEN?{Authorization:'Bearer '+env.GITHUB_TOKEN}:{}});
  if(!response.ok)throw Error('GitHub API '+response.status);
  return response.json();
 };
 const {workflow_runs:runs}=await api('workflows/pages.yml/runs?branch=main&event=push&status=completed&per_page=20');
 const good=runs.filter(r=>r.conclusion==='success');
 const durations=good.map(r=>Math.round((Date.parse(r.updated_at)-Date.parse(r.run_started_at))/1000));
 const {artifacts}=await api('artifacts?name=github-pages&per_page=20');
 const sizes=artifacts.map(a=>a.size_in_bytes/1e6);
 const rows=['### Publicações da main',good.length+' sucessos em '+runs.length+' execuções concluídas.'];
 if(good.length){
  const mean=Math.round(durations.reduce((a,b)=>a+b)/good.length);
  rows.push('Tempo médio de sucesso · '+mean+' s. Última publicação · '+durations[0]+' s.');
  const {jobs}=await api('runs/'+good[0].id+'/jobs?per_page=100');
  const steps=jobs.flatMap(j=>j.steps.filter(s=>s.conclusion==='success').map(s=>[s.name,Math.round((Date.parse(s.completed_at)-Date.parse(s.started_at))/1000)]));
  rows.push('#### Etapas mais demoradas da última publicação',...steps.sort((a,b)=>b[1]-a[1]).slice(0,6).map(([name,time])=>'- '+name+' · '+time+' s'));
  if(durations[0]>360)console.log('::warning::Publicação acima da meta de seis minutos');
 }
 if(sizes.length)rows.push('Pacote mais recente · '+sizes[0].toFixed(2)+' MB. Variação desde o mais antigo disponível na amostra · '+(sizes[0]-sizes.at(-1)).toFixed(2)+' MB.');
 report(rows.join('\n\n'));
}else throw Error('Unknown mode');
