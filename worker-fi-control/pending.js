import {participation} from '../src/activity-eligibility.js';
import {isObligationBannerExempt} from '../src/system-account-exclusions.js';
import {validateObligation,effectiveObligationDueAt,registrationConvocationGroup,registrationConvocationScope} from '../communication/obligations.js';
import {fiError} from './store.js';

export function pendingFor(state,actor,serverNow){
 const {uid,email,scoredPolicy}=actor;
 if(!uid||!email||!scoredPolicy)throw fiError('FI_FORBIDDEN',403);
 if(isObligationBannerExempt(email))return {items:[],serverNow};
 const rule=participation(uid,scoredPolicy);
 if(rule.disabled||rule.optional)return {items:[],serverNow,participationDisabled:true};
 if(state.bannerVersion!==1||!Array.isArray(state.pending)||!Array.isArray(state.dismissals))throw fiError('FI_RECEIPT_INVALID');
 const dismissedIds=state.dismissals.find(d=>d.uid===uid)?.ids||[];
 const items=[];
 for(const m of state.pending){
  if(m.bannerExcluded?.includes(uid)||!m.uids.includes(uid)||dismissedIds.includes(m.id)||m.status!=='published'||m.publishAt>serverNow||rule.since&&m.publishAt<=rule.since)continue;
  if(typeof m.title!=='string'||typeof m.message!=='string'||!Number.isSafeInteger(m.publishAt))throw fiError('FI_RECEIPT_INVALID');
  const activity=validateObligation(m.activity);
  items.push({id:m.id,title:m.title,message:m.message,publishAt:m.publishAt,dueAt:effectiveObligationDueAt(m,undefined,serverNow),
   ...(m.activityDeadlineHistory?.length?{deadlineAdjusted:true}:{}),activity,status:'PENDING',
   ...registrationConvocationScope(m.audienceType==='GROUP'&&registrationConvocationGroup(activity,m.audienceValue))});
 }
 items.sort((a,b)=>a.publishAt-b.publishAt||a.id.localeCompare(b.id));
 return {items,serverNow,...(dismissedIds.length?{dismissedIds}:{}),...(rule.since?{participationSince:rule.since}:{})};
}
