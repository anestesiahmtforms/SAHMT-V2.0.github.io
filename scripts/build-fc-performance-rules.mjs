import {readFile,writeFile} from 'node:fs/promises';
import {buildFcPerformanceRules} from './lib/fc-performance-rules.js';
import {ropIndicatorIds} from '../src/rop-indicator-catalog.js';
import {STRATEGIC_INDICATORS,STRATEGIC_RECORD_DEFINITIONS} from '../src/strategic-indicator-catalog.js';
import {STRATEGIC_COUNT_LIMIT,STRATEGIC_PERCENTAGE_LIMIT} from '../src/strategic-indicator-data.js';
const path=new URL('../firestore.fc.rules',import.meta.url);
const satisfaction=await readFile(new URL('./client-satisfaction.fc.rules.inc',import.meta.url),'utf8');
const rop=(await readFile(new URL('./rop-indicators.fc.rules.inc',import.meta.url),'utf8'))
  .replace('ROP_INDICATOR_IDS',JSON.stringify(ropIndicatorIds));
const strategic=(await readFile(new URL('./strategic-indicator.fc.rules.inc',import.meta.url),'utf8'))
  .replace('STRATEGIC_RATE_ONLY_IDS',JSON.stringify(STRATEGIC_INDICATORS.filter(item=>item.pendingDefinition).map(item=>item.id)))
  .replace('STRATEGIC_EDITABLE_IDS',JSON.stringify(STRATEGIC_RECORD_DEFINITIONS.filter(item=>!item.pendingDefinition).map(item=>item.id)))
  .replaceAll('STRATEGIC_COUNT_LIMIT',String(STRATEGIC_COUNT_LIMIT))
  .replaceAll('STRATEGIC_PERCENTAGE_LIMIT',String(STRATEGIC_PERCENTAGE_LIMIT));
let source=buildFcPerformanceRules((await readFile(path,'utf8')).replace(
  /    \/\/ BEGIN (CLIENT_SATISFACTION_FC|ROP_INDICATORS_FC|STRATEGIC_INDICATORS_FC)[\s\S]*?    \/\/ END \1\r?\n/g, ''));
const fasting=(await readFile(new URL('./qmentum-fasting.fc.rules.inc',import.meta.url),'utf8')).replaceAll('\r\n','\n').trimEnd();
const anchor='      match /teamAnalyses/{analysis}';
if(source.split(anchor).length!==2)throw Error('QMENTUM_UNIT_RULES_ANCHOR_INVALID');
if(!source.includes(fasting))source=source.replace(anchor,()=>fasting+'\n\n'+anchor);
const close=source.lastIndexOf('  }\n}');
await writeFile(path,source.slice(0,close)+satisfaction.trimEnd()+'\n'+rop.trimEnd()+'\n'+strategic.trimEnd()+'\n'+source.slice(close));
console.log('FC_PERFORMANCE_RULES_PREPARED_LOCAL_ONLY');
