import {handleRequest,trainingRoute} from './training-http.js';
import {manualRuntime,documentRuntime} from './document-runtime.js';

const routes=new Map([
  ['/v1/training',trainingRoute],
  ['/v1/biosafety-manual',{prefix:'MANUAL',max:1024,flag:'BIOSAFETY_MANUAL_ENABLED',build:manualRuntime}],
  ['/v1/professional-documents',{prefix:'DOCUMENT',max:8*1024*1024,build:documentRuntime}]
]);

export default {
  fetch(request, env={}) {
    const route=routes.get(new URL(request.url).pathname);
    if (!route) {
      return Response.json({code:'TRAINING_ROUTE_UNKNOWN'},{status:404,headers:{'Cache-Control':'no-store'}});
    }
    return handleRequest(request,env,route,undefined,true);
  }
};
