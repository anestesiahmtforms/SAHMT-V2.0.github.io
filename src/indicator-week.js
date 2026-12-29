import {localDateKey} from './schedule-date.js';

// One clock for the Home card and its server-side selection. Brasília is UTC−3.
export function indicatorDay(now){
 const date=localDateKey(new Date(now));
 const number=Math.floor((Date.parse(date+'T00:00:00Z')-Date.UTC(2026,0,1))/86400000);
 const next=Date.parse(date+'T00:00:00-03:00')+86400000;
 return {date,number,year:Number(date.slice(0,4)),next};
}

// Older versions of the PWA still check the week in the response.
export function indicatorWeek(now){
 const day=localDateKey(new Date(now));
 const number=Math.floor((Date.parse(day+'T00:00:00Z')-Date.UTC(1970,0,5))/604800000);
 const monday=new Date(Date.UTC(1970,0,5)+number*604800000).toISOString().slice(0,10);
 return {number,monday,year:Number(monday.slice(0,4))};
}
