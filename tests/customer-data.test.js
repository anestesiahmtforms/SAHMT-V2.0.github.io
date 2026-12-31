import test from 'node:test';
import assert from 'node:assert/strict';
import {createSatisfaction} from '../worker-fi-control/satisfaction.js';
import {customerEvidence} from '../worker-fi-control/customer-data.js';
const period='2026-2',data={start:'2026-06-01',end:'2026-07-31',counts:[561,515,36,10,28,556,523,486,8,3,2,1,1,0]};
test('Semestre · denominadores e NPS do exemplo, rejeita inconsistências',()=>{
 const {blocks,stats}=customerEvidence(period,data);
 assert.match(blocks[3].text,/90,02/);
 assert.equal(stats[0].no,75);
 assert.equal(blocks.at(-2).rows[0].display,'8 · 28,57%');
 for(const index of [0,1,5,8])assert.throws(()=>customerEvidence(period,{...data,counts:data.counts.map((v,i)=>i===index?900:v)}));
});
test('Gestão por semestre, troca de gestor, publicação única e leitura sem gabarito',async()=>{
 const records=new Map();
 const profile=uid=>({uid,access:true,active:true,displayName:uid,role:uid==='admin'?'administrador_app':'member'});
 const db={get:async(c,k)=>records.get(c+'/'+k)||null,getMany:keys=>Promise.all(keys.map(k=>db.get(...k))),
  transaction:fn=>fn(db),set:(c,k,v)=>records.set(c+'/'+k,v),create:(c,k,v)=>{assert(!records.has(c+'/'+k));db.set(c,k,v);}};
 const copies=[];
 db.syncReport=edition=>copies.push(edition);
 const run=createSatisfaction({fk:db,fd:{get:async()=>copies[0]},guard:{assertOpen:async()=>{}},people:{get:(_,uid)=>profile(uid),list:async()=>[]}});
 const items=Array.from({length:4},(_,i)=>({prompt:'Qual o resultado '+i+'?',options:['A','B','C','D'],correct:i,explanation:'Explicação da resposta'}));
 const ai={model:{enabled:true,generate:async({kind})=>kind==='customerFile'?{data:{...data,valid:true}}:({data:{items,diagnosis:'Análise',personalPrompt:'Como ajudar?'}})},budget:{reserve:()=>true,settle:()=>{}}};
 const call=(uid,mode,extra={})=>run({uid,profile:profile(uid)},'satisfaction.collection',{period,mode,version:0,published:false,data:null,uid:null,...extra},ai);
 await assert.rejects(call('team','read'),/FORBIDDEN/);
 await call('admin','assign',{uid:'first'});
 await call('admin','assign',{uid:'second',version:1});
 await assert.rejects(call('first','publish',{version:2,data}),/FORBIDDEN/);
 assert.deepEqual((await call('second','access')).allowed,[2]);
 await assert.rejects(call('second','assign',{uid:'first',version:2}),/FORBIDDEN/);
 await assert.rejects(call('second','publish',{version:2,data}),/DOCUMENT_INVALID/);
 await call('second','publish',{version:2,data:{ext:'csv',content:'YWJj'}});
 await assert.rejects(call('admin','publish',{version:2,data}),/CHANGED/);
 assert.equal(copies.length,1);
 assert.deepEqual(Object.keys(copies[0]).sort(),['body','period','revision']);
 assert.match(records.get('functionalSatisfaction/'+period).fdDigest,/^[0-9a-f]{64}$/);
 records.delete('functionalSatisfactionReports/'+period);
 db.set('functionalPerformanceRuntime','current',{centralScoringFrom:11});
 db.set('functionalScoringRules','satisfaction-result-ack',{version:1,revisions:[],updatedAt:15,points:1,module:'Indicadores – SAHMT'});
 const result=await run({uid:'team',profile:profile('team')},'satisfaction.open',{period});
 assert.ok(result.blocks.some(b=>b.text==='Análise crítica'));
 assert.ok(result.phaseI);
 assert.ok(!JSON.stringify(result).includes('"correct":'));
});

test('Anexos do semestre chegam ao extrator sem nome original nem armazenamento na API',async()=>{
 const {createOpenAIProvider}=await import('../worker-fi-control/ai-provider.js');
 const {zipSync,strToU8}=await import('fflate');
 const {jsPDF}=await import('jspdf');
 const pdf=new jsPDF();pdf.text('Total: 561',12,14);
 for(const [ext,bytes] of Object.entries({csv:strToU8('total;promotores\n561;515'),pdf:pdf.output('arraybuffer'),
   docx:zipSync({'word/document.xml':strToU8('<w:t>561</w:t>')}),
   xlsx:zipSync({'xl/worksheets/sheet1.xml':strToU8('<v>561</v>')})})){
  const provider=createOpenAIProvider({apiKey:'example',fetchImpl:async(_,options)=>{
   const body=JSON.parse(options.body),file=body.input[0].content[1];
   assert.equal(body.store,false);
   assert.equal(file.filename,'pesquisa.'+ext);
   assert.deepEqual(Buffer.from(file.file_data.split(',')[1],'base64'),Buffer.from(bytes));
   assert.equal(body.text.format.name,'survey_data');
   return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({...data,valid:true})}]}]});
  }});
  const result=await provider.generate({kind:'customerFile',period,ext,file:'data:application/octet-stream;base64,'+Buffer.from(bytes).toString('base64')});
  assert.equal(result.data.counts[0],561);
 }
});

test('Manifestações, oportunidades e classificações usam bases distintas',()=>{
 const source={...data,opportunities:13,classifications:15};
 const {blocks}=customerEvidence(period,source);
 const [subset,themes]=blocks.filter(b=>b.type==='bars').slice(-2);
 assert.equal(subset.rows[0].display,'13 · 46,43%');
 assert.equal(themes.rows[0].display,'8 · 61,54%');
 assert.ok(blocks.some(b=>b.text?.includes('15 classificações temáticas')));
 for(const change of [{opportunities:29},{opportunities:7},{classifications:14},{classifications:16}])
  assert.throws(()=>customerEvidence(period,{...source,...change}));
});
