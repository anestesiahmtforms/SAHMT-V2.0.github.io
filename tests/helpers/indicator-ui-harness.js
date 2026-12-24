import {parseFragment} from 'parse5';

// Only the controller's form event surface is emulated; HTML is parsed from its real renderer.
export function indicatorUiHarness({createController,renderOverview,resultFor,year=2026,indicatorId=null,quarter=null,canWrite=true,rows=[],write=null}={}) {
 const state={rows:structuredClone(rows),writes:[],opens:0,reads:0,html:'',active:null};
 let nodes=[],controller;
 const text=node=>node.value??(node.childNodes||[]).map(text).join('');
 const host={querySelector(selector){
  const match=selector.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
  return nodes.find(node=>match?Object.hasOwn(node.attributes,match[1])&&(match[2]===undefined||node.attributes[match[1]]===match[2]):node.tagName===selector)||null;
 }};
 const repo={
  open:async()=>{state.opens++;return {canWrite};},
  year:async year=>{state.reads++;return state.rows.filter(row=>row.year===year).map(row=>({...structuredClone(row),result:resultFor(row)}));},
  save:async command=>{
   state.writes.push(structuredClone(command));
   if(write)return write(command,state);
   const saved={indicatorId:command.indicatorId,year:command.year,month:command.month,input:structuredClone(command.input),version:command.baseVersion+1};
   state.rows=state.rows.filter(row=>row.indicatorId!==saved.indicatorId||row.year!==saved.year||row.month!==saved.month);
   state.rows.push(saved);return {...saved,result:resultFor(saved)};
  }
 };
 const draw=()=>{
  state.html=controller.entryOpen?controller.renderEntry():renderOverview({year,...controller.props(year)});
  nodes=[];
  const walk=node=>{
   if(node.tagName){
    const attributes=Object.fromEntries((node.attrs||[]).map(attr=>[attr.name,attr.value]));
    let value=attributes.value??'';
    if(node.tagName==='textarea')value=text(node);
    if(node.tagName==='select'){
     const options=node.childNodes.filter(child=>child.tagName==='option');
     const selected=options.find(option=>option.attrs.some(attr=>attr.name==='selected'))||options[0];
     value=selected?.attrs.find(attr=>attr.name==='value')?.value||'';
    }
    nodes.push({tagName:node.tagName,attributes,value,focus(){state.active=attributes;}});
   }
   for(const child of node.childNodes||[])walk(child);
  };
  walk(parseFragment(state.html));
  controller.bind(host,{year,indicatorId,quarter});
 };
 controller=createController({openRepository:async()=>repo,isCurrent:()=>true,onChange:draw,now:new Date('2026-12-07T15:00:00Z')});
 const choose=(selector,value)=>{const node=host.querySelector(selector);node.value=value;node.onchange({target:node});};
 const fill=(field,value)=>{host.querySelector(`[data-strategic-input="${field}"]`).value=value;host.querySelector('[data-strategic-entry-form]').oninput();};
 draw();
 return {state,host,controller,choose,fill,submit:()=>host.querySelector('[data-strategic-entry-form]').onsubmit({preventDefault(){}})};
}
