import {localDateKey} from '../src/schedule-date.js';
import {validateDemandCalendar,checklistScoringDayExemption} from '../src/checklist-calendar.js';
import {resolveChecklistRotationCore} from '../src/checklist-rotation-core.js';
import {checklistConferenceDisplay} from '../src/checklist-conference-display.js';
import {fiError} from './store.js';

// Only today's own assignment. Never send names, vacation lists or signatures.
export async function checklistPending({actor,fg,fj,guard,now}){
 const day=localDateKey(new Date(now)),none={day,pending:false};
 const matches=p=>p?.uid===actor.uid&&p.active===true&&p.access===true&&p.email?.toLowerCase()===actor.email;
 const can=(p,k)=>p.permissions?.[k]===true||p.role==='administrador_app'||p.permissions?.admin===true;
 await guard.assertOpen('operacao/checklist');
 await guard.assertOpen('operacao/escala');
 const profile=await fg.get('users',actor.uid);
 if(!matches(profile)||!profile.sigla||!can(profile,'checklistRead')||!can(profile,'checklistSign'))return none;
 const calendar=await fg.get('fgScoringPublic','checklist-demand');
 if(checklistScoringDayExemption(day,calendar?validateDemandCalendar(calendar).periods:[]))return none;
 const user=await fj.get('users',actor.uid);
 if(!matches(user)||!can(user,'scheduleRead'))return none;
 const schedule=await fj.get('scheduleDays',day);
 if(!schedule)return none;
 const vacations=await fj.list('vacations',[{field:'active',op:'EQUAL',value:true}],501);
 const rotation=resolveChecklistRotationCore({day,schedule,vacations:vacations.filter(v=>v.start<=day&&day<=v.end)});
 if(!rotation.complete)throw fiError('FG_ROTATION_UNCONFIRMED');
 if(rotation.sigla!==profile.sigla)return none;
 const [request,signatures]=await Promise.all([fg.get('checklistSignatureRequests',day),
   fg.list('checklistSignatures',[{field:'date',op:'EQUAL',value:day}],101)]);
 await guard.recheck();
 return {day,pending:!checklistConferenceDisplay({day,uid:actor.uid,ownSigla:profile.sigla,request:request&&{...request,id:day},signatures})};
}
