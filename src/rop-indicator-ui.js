import {ROP_INDICATORS,ropIndicatorAreas} from './rop-indicator-catalog.js';
import {renderStrategicOverview,renderStrategicIndicator,createStrategicIndicatorController} from './strategic-indicator-ui.js';

export function renderRopOverview({areaId=null,...options}={}) {
 const indicators=areaId?ROP_INDICATORS.filter(indicator=>indicator.areaId===areaId):ropIndicatorAreas;
 if(!indicators.length)return '';
 return renderStrategicOverview({...options,indicators,scope:'rop',firstYear:2000,areas:!areaId});
}

export function renderRopIndicator(options={}) {
 return renderStrategicIndicator({...options,indicators:ROP_INDICATORS,scope:'rop',firstYear:2000});
}

export function createRopIndicatorController(options) {
 return createStrategicIndicatorController({...options,indicators:ROP_INDICATORS,entryScope:'rop'});
}
