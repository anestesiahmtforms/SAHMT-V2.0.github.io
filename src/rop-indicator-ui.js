import {ROP_INDICATORS,ropIndicatorAreas} from './rop-indicator-catalog.js';
import {yearControl,strategicIndicatorYear,renderStrategicOverview,renderStrategicIndicator,createStrategicIndicatorController} from './strategic-indicator-ui.js';
import {escapeQ as e} from './qmentum-charts.js';

export function renderRopOverview({areaId=null,folderButton=(_name,html)=>html,...options}={}) {
 const area=areaId?ropIndicatorAreas.find(item=>item.id===areaId):null;
 if(areaId&&!area)return '';
 if(!area){
  const year=strategicIndicatorYear(options.year,options.now,2000);
  return yearControl(year,false,2000,'rop')+'<nav class="rop-area-navigation" aria-label="Áreas das ROPs">'+
   ropIndicatorAreas.map((item,index)=>folderButton('rop-area-'+item.id,
    '<button type="button" class="secondary-button" data-hub-item="'+index+'">'+e(item.title)+'</button>')).join('')+'</nav>';
 }
 const indicators=ROP_INDICATORS.filter(indicator=>indicator.areaId===area.id);
 return renderStrategicOverview({...options,indicators,scope:'rop',firstYear:2000,openPanel:indicator=>'rop-'+indicator.id});
}

export function renderRopIndicator(options={}) {
 return renderStrategicIndicator({...options,indicators:ROP_INDICATORS,scope:'rop',firstYear:2000});
}

export function createRopIndicatorController(options) {
 return createStrategicIndicatorController({...options,indicators:ROP_INDICATORS});
}
