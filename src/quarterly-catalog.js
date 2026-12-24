import {fastingIndicator} from './qmentum-institutional-targets.js';
import {QMENTUM_INDICATORS} from './qmentum-catalog.js';
import {currentAnalysisReference} from './qmentum-analysis-reference.js';
import {ROP_INDICATORS} from './rop-indicator-catalog.js';
import {STRATEGIC_INDICATORS,STRATEGIC_RECORD_DEFINITIONS} from './strategic-indicator-catalog.js';
import {otherIndicators,qualityQuarterlyIndicatorIds} from './other-indicators.js';

export const families={qmentum:'Indicadores Essenciais',strategy:'Estratégia e Resultados',rops:'Práticas Organizacionais (ROPs)',others:'Outros Indicadores',quality:'Qualidade Assistencial'};
export const quarterlyDisplayFamily=item=>qualityQuarterlyIndicatorIds.includes(item.id)?'quality':item.family;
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
  ...otherIndicators.map(([id,title])=>item('others',qualityQuarterlyIndicatorIds.includes(id)?'indicadores/satisfacao-cliente':'registros/outros/'+id,{id,title}))
];
// Existing invitations retain the original period and folder. The current
// selector and new invitations only include the institutional planning list.
const archived=STRATEGIC_RECORD_DEFINITIONS.filter(s=>!STRATEGIC_INDICATORS.some(i=>i.id===s.id))
 .map(s=>({...item('strategy','registros/estrategicos/'+s.id,s),archived:true}));
export const quarterEnded=({year,q},today)=>today.slice(0,7)>year+'-'+String(q*3).padStart(2,'0');
export const quarterKey=(year,q,id)=>'tri-'+year+'-'+q+'-'+id;
export function quarterFor(period){
  const match=typeof period==='string'&&/^tri-(20\d\d)-([1-4])-(.+)$/.exec(period);
  if(!match||Number(match[1])<2026)return null;
  const item=quarterlyIndicators.find(x=>x.id===match[3])||archived.find(x=>x.id===match[3]);
  if(!item)return null;
  const year=Number(match[1]),q=Number(match[2]);
  return {...item,period,year,q,label:q+'º trimestre de '+year};
}
export const monthLabels='Janeiro Fevereiro Março Abril Maio Junho Julho Agosto Setembro Outubro Novembro Dezembro'.split(' ');
export const quarterLabels=q=>[...monthLabels.slice(3*q-3,3*q),'Trimestre','Trimestre anterior'];
export const rate=n=>n==null?'Sem medição':n.toLocaleString('pt-BR',{maximumFractionDigits:6})+'%';
export function goal({target,direction,inclusive}){
  if(target===null||!direction)return 'Meta a definir';
  return (direction==='higher'?(inclusive?'≥ ':'> '):(inclusive?'≤ ':'< '))+rate(target);
}
