import {fastingIndicator} from './qmentum-institutional-targets.js';
import {QMENTUM_INDICATORS} from './qmentum-catalog.js';
import {currentAnalysisReference} from './qmentum-analysis-reference.js';
import {ROP_INDICATORS} from './rop-indicator-catalog.js';
import {STRATEGIC_INDICATORS,STRATEGIC_RECORD_DEFINITIONS} from './strategic-indicator-catalog.js';
import {otherIndicators,otherIndicatorPeriodicity,qualityQuarterlyIndicatorIds} from './other-indicators.js';

export const families={people:'Indicadores da Gestão Administrativa',qmentum:'Indicadores Obrigatórios',strategy:'Indicadores do Planejamento Estratégico',rops:'Práticas Organizacionais (ROPs)',others:'Qualidade Assistencial',quality:'Qualidade Assistencial'};
export const quarterlyDisplayFamily=item=>item.family==='others'?'quality':item.family;
export const quarterlyAccessPath=item=>item.family==='strategy'?'registros/estrategicos':item.path;
function item(family,path,{id,title,name,direction,benchmark}){
  const target=benchmark?.target;
  return {family,path,id,title:title||name,direction:benchmark?.direction||direction||null,
    inclusive:benchmark?.targetInclusive!==false,target:Number.isFinite(target)?Number((target*100).toFixed(6)):null};
}
export const quarterlyIndicators=[
  ...QMENTUM_INDICATORS.map(q=>item('qmentum','registros/qmentum',{...q,benchmark:currentAnalysisReference(q.id)})),
  item('qmentum','registros/qmentum',{id:'fasting',...fastingIndicator}),
  ...STRATEGIC_INDICATORS.map(s=>({...item('strategy','registros/estrategicos/'+s.id,s),manual:s.pendingDefinition})),
  ...ROP_INDICATORS.map(r=>({...item('rops','registros/rops/'+r.areaId+'/'+r.id,r),areaId:r.areaId,areaTitle:r.areaTitle})),
  ...otherIndicators.map(([id,title])=>({...item('others',qualityQuarterlyIndicatorIds.includes(id)?'indicadores/satisfacao-cliente':'registros/outros/'+id,{id,title}),
    periodicity:otherIndicatorPeriodicity[id]||'quarterly'}))
];
// Existing invitations retain the original period and folder. The current
// selector and new invitations only include the institutional planning list.
const archived=STRATEGIC_RECORD_DEFINITIONS.filter(s=>!STRATEGIC_INDICATORS.some(i=>i.id===s.id))
 .map(s=>({...item('strategy','registros/estrategicos/'+s.id,s),archived:true}));
export function quarterEnded(item,today){return periodEnded(item,today);}
export const quarterKey=(year,q,id)=>'tri-'+year+'-'+q+'-'+id;
export const periodOptions=item=>item?.periodicity==='semiannual'?[1,2].map(index=>({index,label:index+'º semestre'})):
 item?.periodicity==='annual'?[{index:1,label:'Ano'}]:[1,2,3,4].map(index=>({index,label:index+'º trimestre'}));
export const peopleIndicators=[
 ['epidemiological','Perfil Epidemiológico'],['climate','Pesquisa de Clima Organizacional'],['stress','Avaliação de Estresse']
].map(([id,title])=>({...item('people','indicadores/gestao-pessoas/'+id,{id,title}),periodicity:'annual'}));
export const fileFamily=family=>['people','strategy','quality','others','rops'].includes(family);
export function reportPeriod(period){
 const match=/^pessoas-(20\d{2})-([a-z]+)$/.exec(period);
 if(!match)return quarterFor(period);
 const base=peopleIndicators.find(i=>i.id===match[2]),year=Number(match[1]);
 return base&&year>=2026?{...base,year,period,q:1,cycleIndex:1,cadence:'annual',label:'Ano de '+year}:null;
}
export function periodKey(item,year,index){
 if(item?.family==='people')return 'pessoas-'+year+'-'+item.id;
 if(!item)return '';
 if(item.periodicity==='semiannual')return 'sem-'+year+'-'+index+'-'+item.id;
 if(item.periodicity==='annual')return 'ano-'+year+'-'+item.id;
 return quarterKey(year,index,item.id);
}
export function indicatorPeriodKey(year,index,id){
 const item=quarterlyIndicators.find(row=>row.id===id);
 return item?periodKey(item,year,index):quarterKey(year,index,id);
}
export function periodMonthRange(item){
 const start=item?.periodicity==='semiannual'?(item.q-1)*6:item?.periodicity==='annual'?0:(item?.q-1)*3;
 const count=item?.periodicity==='semiannual'?6:item?.periodicity==='annual'?12:3;
 return Array.from({length:count},(_,offset)=>start+offset);
}
export function periodValueLabels(item){
 if(item?.periodicity==='semiannual')return [...periodMonthRange(item).map(index=>monthLabels[index]),'Média do semestre',item.q===2?'Média do semestre anterior':'Média do mesmo semestre no ano anterior'];
 if(item?.periodicity==='annual')return [...monthLabels,'Média anual','Média anual anterior'];
 return [...monthLabels.slice((item.q-1)*3,item.q*3),'Média mensal','Média mensal do trimestre anterior'];
}
export function periodFor(period){
 const quarterly=/^tri-(20\d\d)-([1-4])-(.+)$/.exec(period||'');
 const semiannual=/^sem-(20\d\d)-([1-2])-(.+)$/.exec(period||'');
 const annual=/^ano-(20\d\d)-(.+)$/.exec(period||'');
 const match=quarterly||semiannual||annual;
 if(!match)return null;
 const cadence=quarterly?'quarterly':semiannual?'semiannual':'annual';
 const year=Number(match[1]),index=Number(quarterly?match[2]:semiannual?match[2]:1),id=quarterly?match[3]:semiannual?match[3]:match[2];
 if(year<2026)return null;
 const base=quarterlyIndicators.find(row=>row.id===id)||archived.find(row=>row.id===id);
 if(!base||!quarterly&&base.periodicity!==cadence&&!(semiannual&&base.id==='mapa-de-risco'))return null;
 const item={...base,period,year,q:index,cycleIndex:index,cadence,legacyPeriod:cadence!==(base.periodicity||'quarterly')};
 item.label=cadence==='semiannual'?index+'º semestre de '+year:cadence==='annual'?'Ano de '+year:index+'º trimestre de '+year;
 return item;
}
export function quarterFor(period){
  return periodFor(period);
}
export function periodEnded(item,today){
 const endMonth=item?.cadence==='semiannual'?item.q*6:item?.cadence==='annual'?12:item?.q*3;
 return Number.isInteger(item?.year)&&today.slice(0,7)>item.year+'-'+String(endMonth).padStart(2,'0');
}
export const monthLabels='Janeiro Fevereiro Março Abril Maio Junho Julho Agosto Setembro Outubro Novembro Dezembro'.split(' ');
export const quarterLabels=q=>[...monthLabels.slice(3*q-3,3*q),'Trimestre','Trimestre anterior'];
export function cycleMonthRange(item){
 const cadence=item?.cadence||item?.periodicity||'quarterly';
 const start=cadence==='semiannual'?(item.q-1)*6:cadence==='annual'?0:(item.q-1)*3;
 const count=cadence==='semiannual'?6:cadence==='annual'?12:3;
 return Array.from({length:count},(_,offset)=>start+offset);
}
export function cycleValueLabels(item){
 const cadence=item?.cadence||item?.periodicity||'quarterly';
 if(cadence==='semiannual')return [...cycleMonthRange(item).map(index=>monthLabels[index]),'Média do semestre',item.q===2?'Média do semestre anterior':'Média do mesmo semestre no ano anterior'];
 if(cadence==='annual')return [...monthLabels,'Média anual','Média anual anterior'];
 return [...monthLabels.slice((item.q-1)*3,item.q*3),'Média mensal','Média mensal do trimestre anterior'];
}
export const rate=n=>n==null?'Sem medição':n.toLocaleString('pt-BR',{maximumFractionDigits:6})+'%';
export function goal({target,direction,inclusive}){
  if(target===null||!direction)return 'Meta a definir';
  return (direction==='higher'?(inclusive?'≥ ':'> '):(inclusive?'≤ ':'< '))+rate(target);
}
