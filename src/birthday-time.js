const brasilia=new Intl.DateTimeFormat('en-CA',{
 timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',
 hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit'
});

// Re-evaluate the local day at the only two boundaries, even if the tab slept.
export function birthdayTime(now=Date.now()){
 const p=Object.fromEntries(brasilia.formatToParts(now).map(({type,value})=>[type,value]));
 const seconds=Number(p.hour)*3600+Number(p.minute)*60+Number(p.second);
 const open=seconds>=7*3600;
 return {day:p.year+'-'+p.month+'-'+p.day,open,delay:((open?86400:25200)-seconds)*1000-now%1000+50};
}
