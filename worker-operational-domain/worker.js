import {scheduleReminders} from '../worker-fj-escala/reminders.js';
import {responsibleToday} from '../worker-fj-escala/checklist.js';
import {DOMAIN_PROJECTS, fail, serviceIdentity, verifyFaSession} from './identity.js';
import {createSessionHandler} from './session-handler.js';
import {createModuleStore} from './module-store.js';
import {applyEventProjection, verifyProjectionRequest, drainEventProjections, scoreFjFromActor} from './projection-runtime.js';

export function createOperationalDomainWorker({verify = verifyFaSession, createService = serviceIdentity, createStore = createModuleStore, fetchImpl = fetch} = {}) {
  const storeFor = (env, bounded=false, existingService=null) => {
    let credentials; try {credentials = JSON.parse(env.MODULE_SERVICE_ACCOUNT_JSON || 'null');} catch {throw fail('DOMAIN_CONFIG_REQUIRED');}
    const service = existingService || createService(credentials, env.MODULE_STATION, {fetchImpl});
    return createStore({station: env.MODULE_STATION, getAccessToken: () => service.accessToken(), fetchImpl,
      ...(bounded && env.MODULE_STATION==='FJ'?{scheduledRequestLimit:44}:{})});
  };
  const handler=createSessionHandler({verify,createService,fetchImpl},{
    reminders:scheduleReminders,
    async project(request,env,json){
      if (env.MODULE_CUTOVER_ACTIVE !== 'true') return json({code: 'DOMAIN_PROJECTION_NOT_ACTIVE'}, 503);
      try {
        const event = await verifyProjectionRequest(request, env.EVENT_PROJECTION_SHARED_SECRET);
        return json(await applyEventProjection(event, storeFor(env)));
      } catch (error) {return json({code: /^DOMAIN_[A-Z_]+$/.test(error.code || '') ? error.code : 'DOMAIN_SERVICE_UNAVAILABLE'},
        [400, 401, 403, 409, 413].includes(error.status) ? error.status : 503);}
    },
    async score(env,actor,body,json){
      if(env.FJ_PERFORMANCE_ENABLED!=='true')throw fail('DOMAIN_FJ_SCORE_INACTIVE');
      return json(await scoreFjFromActor(storeFor(env),{...body,uid:actor.uid}));
    },
    recover(env,ctx,station,service){
        ctx.waitUntil(Promise.resolve().then(()=>drainEventProjections({
          station,store:storeFor(env,true,service),scoreFj:true
        })).then(result=>{
          if(result.failed||result.deferred)console.warn(JSON.stringify({code:'FJ_RECOVERY_INCOMPLETE',...result}));
        }).catch(()=>console.warn(JSON.stringify({code:'FJ_RECOVERY_DEFERRED'}))));
    }
  });
  return {async scheduled(controller, env, ctx) {
    if (env.MODULE_STATION !== 'FI') return;
    if (env.MODULE_CUTOVER_ACTIVE !== 'true') return;
    if (DOMAIN_PROJECTS[env.MODULE_STATION] !== env.MODULE_PROJECT_ID) throw fail('DOMAIN_CONFIG_REQUIRED');
    ctx.waitUntil(drainEventProjections({station: 'FI', store: storeFor(env),secret: env.EVENT_PROJECTION_SHARED_SECRET,
      fetchImpl}).then(result => console.log(JSON.stringify({code: 'DOMAIN_PROJECTION_DRAIN', ...result}))));
  },fetch(request,env,ctx){
    if(env.MODULE_STATION==='FJ'&&new URL(request.url).pathname==='/internal/v1/checklist-responsible')
      return responsibleToday(request,env,{createService,fetchImpl});
    return handler(request,env,ctx);
  }};
}
export default createOperationalDomainWorker();
