// Fixed upper reservation: 48 KB request + framing allowance and 4096 output
// tokens at gpt-6-luna Standard USD 0.10/M input and 0.50/M output.
// Unknown usage retains the full reservation, including network/parse failures.
import {fiError} from './store.js';
export const RESERVATION_MICROS=8000;
export function createGraBudget({store,now,config,admin}){
 // Keep FI's shared daily counter and monthly ledger. Only the authenticated
 // administrator's GRA operations get a higher daily ceiling.
 const dailyUserLimit=admin?(config.graAdminDailyLimit??100):config.dailyUserLimit;
 if(admin&&(!Number.isSafeInteger(dailyUserLimit)||dailyUserLimit<1||dailyUserLimit>100))
  return {async reserve(){throw fiError('FI_AI_BUDGET_CONFIG');}};
 return createAiBudget({store,now,config:{...config,dailyUserLimit},explain:true});
}
export function createAiBudget({store,now,config={},explain=false,advisor=false}) {
 function reject(code){
  if(explain)throw fiError(code,code==='FI_AI_BUDGET_CONFIG'?503:429);
  return null;
 }
 const limit=Number.isSafeInteger(config.monthlyBudgetMicros)&&config.monthlyBudgetMicros>0?config.monthlyBudgetMicros:0;
 const quota=Number.isSafeInteger(config.dailyUserLimit)&&config.dailyUserLimit>0?Math.min(config.dailyUserLimit,100):30;
 return {
  async reserve(uid,file=false){
   const amount=file?120000:RESERVATION_MICROS;
   if(!limit)return reject('FI_AI_BUDGET_CONFIG');
   const timestamp=now(), day=new Date(timestamp).toISOString().slice(0,10),month=day.slice(0,7),id=crypto.randomUUID(),quotaId=`${day}_${encodeURIComponent(uid)}`;
   return store.transaction(async tx=>{
    const [budget,daily]=await tx.getMany([['fiAiBudget',month],['fiAiQuota',quotaId]]);
    const committed=budget?.committedMicros??0,count=daily?.count??0;
    if(!Number.isSafeInteger(committed)||committed<0||!Number.isSafeInteger(count)||count<0)return reject('FI_AI_BUDGET_CONFIG');
    if(committed+amount>limit)return reject('FI_AI_MONTHLY_LIMIT');
    if(count>=quota)return reject('FI_AI_DAILY_LIMIT');
    await tx.set('fiAiBudget',month,{committedMicros:committed+amount,updatedAt:timestamp});
    await tx.set('fiAiQuota',quotaId,{count:count+1,updatedAt:timestamp});
    await tx.create('fiAiReservations',id,{month,...(advisor?{feature:'ane.tip'}:{}),reservedMicros:amount,status:'reserved',createdAt:timestamp});
    return {id,month};
   });
  },
  async settle(reservation,usage){
   if(!reservation||!Number.isSafeInteger(usage?.inputTokens)||!Number.isSafeInteger(usage?.outputTokens)||usage.inputTokens<0||usage.outputTokens<0)return;
   const cost=Math.ceil(usage.inputTokens*0.1+usage.outputTokens*0.5);
   await store.transaction(async tx=>{
    const [entry,budget]=await tx.getMany([['fiAiReservations',reservation.id],['fiAiBudget',reservation.month]]);
    if(entry?.status!=='reserved'||!budget)return;
    await tx.set('fiAiBudget',reservation.month,{...budget,committedMicros:Math.max(0,budget.committedMicros-entry.reservedMicros+cost),updatedAt:now()});
    await tx.set('fiAiReservations',reservation.id,{...entry,status:'settled',actualMicros:cost,...(advisor?{inputTokens:usage.inputTokens,outputTokens:usage.outputTokens}:{}),updatedAt:now()});
   });
  }
 };
}
