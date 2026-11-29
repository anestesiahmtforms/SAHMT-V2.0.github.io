import {readFile,writeFile} from 'node:fs/promises';
import {buildFcPerformanceRules} from './lib/fc-performance-rules.js';
const path=new URL('../firestore.fc.rules',import.meta.url);
const satisfaction=await readFile(new URL('./client-satisfaction.fc.rules.inc',import.meta.url),'utf8');
const source=buildFcPerformanceRules((await readFile(path,'utf8')).replace(
  /    \/\/ BEGIN CLIENT_SATISFACTION_FC[\s\S]*?    \/\/ END CLIENT_SATISFACTION_FC\r?\n/, ''));
const close=source.lastIndexOf('  }\n}');
await writeFile(path,source.slice(0,close)+satisfaction.trimEnd()+'\n'+source.slice(close));
console.log('FC_PERFORMANCE_RULES_PREPARED_LOCAL_ONLY');
