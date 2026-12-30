import {safetyNotes} from './rop-safety-notes.js';
import {localDateKey,isValidDateKey} from '../src/schedule-date.js';
import {ROP_INDICATORS} from '../src/rop-indicator-catalog.js';
import {ropResult} from '../src/rop-indicator-data.js';
import {monthLabels,quarterKey} from '../src/quarterly-catalog.js';
import {months} from '../src/rop-safety-template.js';

// Only exact equivalents of the template rows. A training completion is not an audit.
const rowIds={1:'identificacao-paciente',2:'transferencia-informacoes',6:'aderencia-higiene',7:'profilaxia-tev',8:'alta-vigilancia',9:'cirurgia-segura',11:'narcoticos',12:'eletrolitos-concentrados',13:'abreviacoes-perigosas'};
const linked=Object.entries(rowIds).map(([row,id])=>({row,id,def:ROP_INDICATORS.find(r=>r.id===id),path:'ropIndicatorRecords/'+id+'/periods'}));
export const safetyCollections=['occurrenceFollowups','qmentumUnits',...linked.map(r=>r.path)];
const pct=n=>Number.isFinite(n)&&n>=0&&n<=100?Number(n.toFixed(6)).toLocaleString('pt-BR',{maximumFractionDigits:6})+'%':null;
const normalized=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
function publishedValue(body,month,year){
 const labels=[months[month-1],monthLabels[month-1]].flatMap(s=>[s,s+' '+year,s+'/'+year]).map(normalized);
 const matches=body.filter(b=>b.type==='bars'&&b.unit==='%'&&Array.isArray(b.rows)&&
  !/^comparativo/i.test(b.text)&&/adesao|conformidade|efetividade|aderencia/.test(normalized(b.series)))
  .flatMap(b=>b.rows.filter(r=>labels.includes(normalized(r.label))));
 return matches.length===1?pct(matches[0].value):null;
}
export async function safetySources({fc,fk,item,guard,clock,safetyReads,admin}){
 const values={},registrations={},missing=[],year=item.year,today=localDateKey(new Date(clock())).slice(0,7);
 const dates=Array.from({length:3},(_,i)=>{
  const month=(item.q-1)*3+i+1;
  return {month,key:year+'-'+String(month).padStart(2,'0'),col:'abc'[i]};
 }).filter(m=>m.key<=today);
 const put=(m,row,value,source)=>{
  if(value!=null)values[m.col+row]={value:String(value),source};
 };
 const start=(item.q-1)*3;
 const previous=new Date(Date.UTC(year,start,0)).toISOString().slice(0,7);
 const deadline=new Date(Date.UTC(year,start+1,0)).toISOString().slice(0,10).split('-').reverse().join('/');
 const carry={period:previous.split('-').reverse().join('/'),deadline};
 async function attempt(label,job){try{await job();}catch{missing.push(label);}}
 await Promise.all([
  attempt('Incidentes',async()=>{
   await guard.assertOpen('registros/ocorrencias');
   let cursor=null,count=0;
   const totals={},events={};
   do{
    const page=await fc.page('occurrenceFollowups',{cursor,limit:30,fields:['createdAt','origin','occurredOn'],filter:{field:'formId',op:'EQUAL',value:'F03'}});
    for(const {data:r} of page)if(r.origin==='app'&&Number.isFinite(r.createdAt)&&r.createdAt>0&&r.createdAt<=clock()){
     const key=localDateKey(new Date(r.createdAt)).slice(0,7);
     if(typeof r.occurredOn==='string'&&isValidDateKey(r.occurredOn)&&r.occurredOn<=localDateKey(new Date(clock()))){
      const month=r.occurredOn.slice(0,7);
      events[month]=(events[month]||0)+1;
     }
     totals[key]=(totals[key]||0)+1;
    }
    cursor=page.length===30?page.at(-1).path:null;
    if(++count>30)throw Error();
   }while(cursor);
   carry.events=events[previous]||null;
   carry.registrations=totals[previous]||null;
   for(const m of dates){
    if(events[m.key])put(m,0,events[m.key],'F03 · data do evento');
    if(totals[m.key])registrations[m.col+'0']={value:String(totals[m.key]),source:'F03 · data do registro'};
   }
  }),
  attempt('Indicadores Obrigatórios',async()=>{
   if(!dates.length)return;
   await guard.assertOpen('registros/qmentum');
   const rows=await fc.getMany(dates.map(m=>['qmentumUnits/sahmt/months',m.key]),undefined,['period','unitId','status','results.QM17','results.QM18']);
   rows.forEach((row,i)=>{
    if(row?.period!==dates[i].key||row.unitId!=='sahmt')return;
    for(const [id,index] of [['QM17',10],['QM18',9]]){
     const r=row.results?.[id];
     if(r?.indicatorId===id&&['VALID','INFORMED','PROVISIONAL'].includes(r.status)&&Number.isFinite(r.ratio))
      put(dates[i],index,pct(r.ratio*100),id+(row.status==='DRAFT'?' · rascunho, conferir':r.status==='PROVISIONAL'?' · provisório':''));
    }
   });
  }),
  attempt('ROPs',async()=>{
   if(!dates.length)return;
   const allowed=[];
   for(const r of linked){
    try{await guard.assertOpen('registros/rops/'+r.def.areaId+'/'+r.id);allowed.push(r);}
    catch(e){if(e.code!=='FOLDER_DISABLED')throw e;}
   }
   await attempt('Registros mensais das ROPs',async()=>{
    const keys=allowed.flatMap(r=>dates.map(m=>[r.path,m.key]));
    const docs=await fc.getMany(keys,undefined,['schemaVersion','version','input.mode','input.percentage','input.numerator','input.denominator','compliant','evaluated']);
    docs.forEach((d,i)=>{
     if(!d?.version)return;
     const r=allowed[Math.floor(i/dates.length)],m=dates[i%dates.length];
     const input=d.schemaVersion===2?d.input:{mode:'COUNTS',numerator:d.compliant,denominator:d.evaluated};
     const result=ropResult({indicatorId:r.id,input});
     if(Number.isFinite(result.ratio))put(m,r.row,pct(result.ratio*100),'ROP · '+r.def.title+(result.status==='PROVISIONAL'?' · provisório':''));
    });
   });
   const ids=allowed.map(r=>quarterKey(year,item.q,r.id));
   const states=await fk.getMany(ids.map(id=>['functionalSatisfaction',id]),['period','revision','enabled']);
   const published=allowed.filter((r,i)=>states[i]?.enabled&&states[i].period===ids[i]).map(r=>({...r,state:states[allowed.indexOf(r)]}));
   if(!published.length)return;
   const reports=await fk.getMany(published.map(r=>['functionalSatisfactionReports',r.state.period]),['body','revision','period']);
   reports.forEach((doc,i)=>{
    const r=published[i];
    if(!doc||doc.period!==r.state.period||doc.revision!==r.state.revision)return;
    for(const m of dates)put(m,r.row,publishedValue(JSON.parse(doc.body),m.month,year),'ROP publicada · '+r.def.title);
   });
  })
 ]);
 const notes=safetyReads?await safetyNotes({...safetyReads,dates,item,attempt,guard,admin}):{};
 await guard.recheck?.();
 return {values,missing,registrations,carry,notes};
}
