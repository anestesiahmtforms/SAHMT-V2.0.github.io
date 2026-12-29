// Public, bundled reference text only. Never use answers, patient data, unpublished
// activities, external downloads or user credentials to build these result cards.
import {STRATEGIC_INDICATORS} from './strategic-indicator-catalog.js';
import {ROP_INDICATORS} from './rop-indicator-catalog.js';
import {QMENTUM_INDICATORS,FIELD_LABELS} from './qmentum-catalog.js';
import {neuraxialMedications} from './neuraxial-interruption-reference.js';
import {teamTips} from './ane-repertoire.js';
import {topics,extraTips} from './luna-topics.js';
import {operationalFolders} from './operational-folders.js';

export function readingLibrary(active){
 const rows=[];
 function append(key,title,category,lines,folder){
  const text=lines.filter(x=>typeof x==='string'&&x.trim()).join('\n\n');
  if(!text)return;
  const blocked=folder&&!active(folder);
  rows.push({key:'read:'+key,title,group:category+(blocked?' · Pasta desativada':'')+' · Só leitura',text,terms:text});
 }
 for(const [key,tips] of Object.entries(teamTips)){
  const folder={checklist:'operacao/checklist',labels:'operacao/etiquetas',schedule:'operacao/escala',gra:'registros/ocorrencias/analises',occurrences:'registros/ocorrencias'}[key];
  append(key,topics[key][0],'Orientações',[...tips,...(extraTips[key]||[])],folder);
 }
 for(const [key,[name,intro]] of Object.entries(topics)){
  if(!teamTips[key])append(key,name,'Orientações',[intro,...(extraTips[key]||[])]);
 }
 for(const [category,list] of [['Planejamento estratégico',STRATEGIC_INDICATORS],['ROPs',ROP_INDICATORS]]){
  for(const {title,id,definition:d,areaTitle} of list){
   if(!d)continue;
   append(category+id,title,category,[areaTitle,d.numerator&&'Numerador — '+d.numerator,d.denominator&&'Denominador — '+d.denominator,d.note],
    !active('indicadores')?'indicadores':areaTitle?Object.keys(operationalFolders).find(k=>k.startsWith('registros/rops/')&&k.endsWith('/'+id)):'registros/estrategicos');
  }
 }
 for(const item of QMENTUM_INDICATORS){
  const base=FIELD_LABELS[item.denominator];
  append(item.id,item.name,'Indicadores obrigatórios',[item.id,item.numeratorLabel,base&&'Base de cálculo — '+base,item.unit&&'Unidade — '+item.unit],
   active('indicadores')?'registros/qmentum':'indicadores');
 }
 for(const med of neuraxialMedications){
  append('drug-'+med.name,med.name,'Anticoagulantes e bloqueios',[
   med.aliases.join(', '),med.note,
   ...med.scenarios.map(s=>[s.condition,s.interval,s.reference?.title].filter(Boolean).join(' — ')),
   ...med.presentations.map(([name,forms])=>name+' — '+forms.join(', '))
  ],'consultas/pesquisas/ferramentas/neuroaxis');
 }
 return rows;
}