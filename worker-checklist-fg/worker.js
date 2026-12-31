import {createChecklistJob} from './notice.js';
import {createSessionHandler} from '../worker-operational-domain/session-handler.js';
import {demandToday} from './demand.js';
import {relayFgScience} from './science-relay.js';

const session=createSessionHandler();
export default {
  scheduled:createChecklistJob(),
  fetch(request,env){
    if(env.MODULE_STATION!=='FG'||env.MODULE_PROJECT_ID!=='sahmt-checklist-fg')
      return Response.json({code:'DOMAIN_CONFIG_REQUIRED'},{status:503,headers:{'Cache-Control':'no-store'}});
    if(new URL(request.url).pathname==='/internal/v1/checklist-notice')return demandToday(request,env);
    if(new URL(request.url).pathname==='/v1/science/settle')return relayFgScience(request,env);
    return session(request,env);
  }
};
