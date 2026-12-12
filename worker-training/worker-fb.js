import {handleRequest,trainingRoute} from './training-http.js';

export default {
  fetch(request, env={}) {
    if (new URL(request.url).pathname !== '/v1/training') {
      return Response.json({code:'TRAINING_ROUTE_UNKNOWN'},{status:404,headers:{'Cache-Control':'no-store'}});
    }
    return handleRequest(request,env,trainingRoute);
  }
};
