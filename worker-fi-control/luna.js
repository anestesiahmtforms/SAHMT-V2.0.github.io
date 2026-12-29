import {readBank,remember} from './ane-bank.js';
import {topics,issues,participantTip} from '../src/luna-topics.js';
import {fiError} from './store.js';
import {recordUsage} from './ane-usage.js';

const week=7*86400000;
export async function advise({actor,input,guard,budget,model,store,enabled=true,signal,wait,now=Date.now}){
 if(!actor?.uid)throw fiError('FI_FORBIDDEN',403);
 const {topic,issue}=input;
 if(Object.keys(input).length!==2||typeof topic!=='string'||typeof issue!=='string'||
    !Object.hasOwn(topics,topic)||(issue!=='bank'&&!Object.hasOwn(issues,issue)))throw fiError('FI_INPUT_INVALID',400);
 if(!await guard.assertOpen('assessor'))throw fiError('FI_NOT_READY');
 // Only enumerated prompt keys and participant-safe generic output. No clinical input.
 const bank=store?await readBank(store,topic):null;
 if(issue==='bank'){
  await guard.recheck();
  return {items:bank?.items||[]};
 }
 const stats={start:now(),requests:1};
 let usage,ticket;
 try{
  const cached=bank?.recent[issue];
  if(cached?.at<=now()&&now()-cached.at<week&&cached.tip&&participantTip(cached.tip,topic)===cached.tip){
   await guard.recheck();
   stats.hits=1;
   return {tip:cached.tip,expiresAt:cached.at+week};
  }
  if(!enabled||!model.enabled){stats.paused=1;throw fiError('FI_NOT_READY');}
  ticket=await budget.reserve(actor.uid);
  if(!ticket)throw fiError('FI_AI_LIMIT',429);
  stats.calls=1;
  const [tema,orientacao]=topics[topic];
  const result=await model.generate({kind:'advisor',context:{tema,orientacao,situacao:issues[issue]}});
  usage=result.usage;
  const tip=result.data?.tip;
  if(typeof tip!=='string'||!tip.trim()||tip.length>280||/https?:|www\.|@|[<>]/i.test(tip))throw Error();
  await guard.recheck();
  const clean=participantTip(tip,topic),at=now();
  if(store&&!await remember(store,topic,issue,clean,at))throw fiError('FI_NOT_READY');
  return {tip:clean,expiresAt:at+week};
 }catch(error){
  if(!stats.paused)stats.failed=1;
  if(!ticket)throw error;
  usage??=error.usage;throw fiError('FI_AI_UNAVAILABLE');
 }finally{
  if(ticket)await budget.settle(ticket,usage).catch(()=>{});
  if(store){
   stats.elapsed=now()-stats.start;
   if(ticket){
    stats.late=signal?.aborted||stats.elapsed>=35000?1:0;
    if(Number.isSafeInteger(usage?.inputTokens)&&Number.isSafeInteger(usage?.outputTokens)){
     stats.inputTokens=usage.inputTokens;stats.outputTokens=usage.outputTokens;
     stats.micros=Math.ceil(stats.inputTokens*0.1+stats.outputTokens*0.5);
    }else stats.unknown=1;
   }
   const job=recordUsage(store,stats).catch(()=>{});
   if(wait)wait(job);else await job;
  }
 }
}
