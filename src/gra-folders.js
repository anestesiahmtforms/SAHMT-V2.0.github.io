import {OCCURRENCE_FORMS,OCCURRENCE_GROUPS,getOccurrenceForm} from './occurrence-schema.js';

// Single-form groups go directly to months. There is no invisible intermediate switch.
export const graFolderRoots=['app','hospital'];
export function graFormPath(origin,formId){
 const form=getOccurrenceForm(formId);
 if(!form||!graFolderRoots.includes(origin))return '';
 const group=origin+'/'+form.group;
 return OCCURRENCE_FORMS.filter(f=>f.group===form.group).length>1?group+'/'+formId:group;
}
export function graMonthPath(formId,period){
 const path=graFormPath('app',formId);
 return path&&/^\d{4}-(0[1-9]|1[0-2])$/.test(period)?path+'/'+period:'';
}
export const graStaticFolders=new Set(graFolderRoots.flatMap(origin=>[
 origin,...OCCURRENCE_GROUPS.map(g=>origin+'/'+g.id),...OCCURRENCE_FORMS.map(f=>graFormPath(origin,f.id))
]));
export function graFolderEnabled(policy,path){
 if(!path||!policy)return false;
 return graStaticFolders.has(path)?!policy.disabled.includes(path):policy.months.includes(path);
}
export function graPathOpen(policy,path){
 if(!path)return false;
 const keys=path.split('/');
 return keys.every((_,i)=>graFolderEnabled(policy,keys.slice(0,i+1).join('/')));
}
export function graHasMonths(policy){
 return policy?.months.some(path=>graPathOpen(policy,path))||false;
}
