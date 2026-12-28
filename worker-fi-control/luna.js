import {topics,issues,participantTip} from '../src/luna-topics.js';
import {fiError} from './store.js';

export async function advise({actor,input,guard,budget,model}){
 if(!actor?.uid)throw fiError('FI_FORBIDDEN',403);
 const {topic,issue}=input;
 if(Object.keys(input).length!==2||typeof topic!=='string'||typeof issue!=='string'||
    !Object.hasOwn(topics,topic)||!Object.hasOwn(issues,issue))throw fiError('FI_INPUT_INVALID',400);
 if(!model.enabled||!await guard.assertOpen('assessor'))throw fiError('FI_NOT_READY');
 const ticket=await budget.reserve(actor.uid);
 if(!ticket)throw fiError('FI_AI_LIMIT',429);
 let usage;
 try{
  const [tema,orientacao]=topics[topic];
  const result=await model.generate({kind:'advisor',context:{tema,orientacao,situacao:issues[issue]}});
  usage=result.usage;
  const tip=result.data?.tip;
  if(typeof tip!=='string'||!tip.trim()||tip.length>280||/https?:|www\.|@|[<>]/i.test(tip))throw Error();
  await guard.recheck();
  return {tip:participantTip(tip,topic)};
 }catch(error){usage??=error.usage;throw fiError('FI_AI_UNAVAILABLE');}
 finally{await budget.settle(ticket,usage).catch(()=>{});}
}
