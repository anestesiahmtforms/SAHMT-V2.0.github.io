import {localDateKey} from './schedule-date.js';

export function indicatorWeek(now){
 const day=localDateKey(new Date(now));
 const number=Math.floor((Date.parse(day+'T00:00:00Z')-Date.UTC(1970,0,5))/604800000);
 const monday=new Date(Date.UTC(1970,0,5)+number*604800000).toISOString().slice(0,10);
 return {number,monday,year:Number(monday.slice(0,4))};
}
