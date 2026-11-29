import {readFile,writeFile} from 'node:fs/promises';
import {buildFcPerformanceRules} from './lib/fc-performance-rules.js';
import {ropIndicatorIds} from '../src/rop-indicator-catalog.js';
const path=new URL('../firestore.fc.rules',import.meta.url);
const satisfaction=await readFile(new URL('./client-satisfaction.fc.rules.inc',import.meta.url),'utf8');
const rop=(await readFile(new URL('./rop-indicators.fc.rules.inc',import.meta.url),'utf8'))
  .replace('ROP_INDICATOR_IDS',JSON.stringify(ropIndicatorIds));
const source=buildFcPerformanceRules((await readFile(path,'utf8')).replace(
  /    \/\/ BEGIN (CLIENT_SATISFACTION_FC|ROP_INDICATORS_FC)[\s\S]*?    \/\/ END \1\r?\n/g, ''));
const close=source.lastIndexOf('  }\n}');
await writeFile(path,source.slice(0,close)+satisfaction.trimEnd()+'\n'+rop.trimEnd()+'\n'+source.slice(close));
console.log('FC_PERFORMANCE_RULES_PREPARED_LOCAL_ONLY');
