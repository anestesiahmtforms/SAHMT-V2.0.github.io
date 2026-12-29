import {letters} from './luna-stream.js';
export function injectWeek(host,copy,onFinish){
 host.dataset.injecting='true';
 const stop=letters(host,copy,()=>{delete host.dataset.injecting;onFinish?.();});
 if(!stop)delete host.dataset.injecting;
 return stop;
}
