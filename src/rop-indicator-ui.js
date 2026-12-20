import {ROP_INDICATORS,ropIndicatorAreas} from './rop-indicator-catalog.js';
import {renderStrategicOverview,renderStrategicIndicator,createStrategicIndicatorController} from './strategic-indicator-ui.js';
import {escapeQ as e} from './qmentum-charts.js';

export function renderRopOverview({areaId=null,folderButton=(_name,html)=>html,...options}={}) {
 const area=areaId?ropIndicatorAreas.find(item=>item.id===areaId):null;
 if(areaId&&!area)return '';
 const indicators=area?ROP_INDICATORS.filter(indicator=>area.items.some(([id])=>id===indicator.id)):ROP_INDICATORS;
 const areas=area?'':`<nav class="rop-area-navigation" aria-label="Áreas das ROPs">${ropIndicatorAreas.map((item,index)=>
  folderButton('rop-area-'+item.id,`<button type="button" class="secondary-button" data-hub-item="${index}">${e(item.title)}</button>`)).join('')}</nav>`;
 return areas+renderStrategicOverview({...options,indicators,scope:'rop',firstYear:2000,openPanel:indicator=>'rop-'+indicator.id});
}

export function renderRopIndicator(options={}) {
 return renderStrategicIndicator({...options,indicators:ROP_INDICATORS,scope:'rop',firstYear:2000});
}

export function createRopIndicatorController(options) {
 return createStrategicIndicatorController({...options,indicators:ROP_INDICATORS});
}
