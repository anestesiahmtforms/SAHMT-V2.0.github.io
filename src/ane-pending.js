import {reportsFor} from '../communication/phase-one.js';

// Only producer-confirmed, personal activities. Never infer a task from a folder color.
// Launchers open an existing view. They cannot submit an answer or issue points.
const selector='button[data-ane-pending],a[data-ane-pending],li[data-ane-task],button[data-ht="open"][data-activity-state]';
export function pendingOnScreen(root){
 if(!root?.isConnected)return [];
 const rows=[];
 for(const button of root.querySelectorAll(selector)){
  if(button.disabled||button.matches(':disabled,[aria-disabled="true"]')||
    button.closest('[hidden],[inert],[data-folder-state="inactive"],[aria-hidden="true"]')||
    !button.getClientRects().length||button.closest('dialog')!==(root.matches('dialog')?root:null))continue;
  const data=button.dataset;
  if(data.aneKey==='gra-home'&&button.aneActivities){
   rows.push(...button.aneActivities.filter(item=>item.valid()));
   continue;
  }
  const training=data.ht==='open'?data.id:null;
  const title=training?button.title: data.aneTask||data.anePending;
  if(!title||button.hasAttribute('data-material-inactive')||training&&!['red','yellow'].includes(data.activityState))continue;
  const id='screen:'+(training||data.aneKey||title);
  if(rows.some(row=>row.id===id))continue;
  const deadline=data.aneKey?.startsWith('gra-')&&Number(data.aneDue);
  rows.push({id,title,activityId:training||data.aneKey,...(deadline?{dueAt:deadline,priority:true}:{}),open:()=>{
   if(!button.isConnected||button.disabled)return;
   if(data.aneTask){
    button.scrollIntoView({block:'center'});
    button.querySelector('button,summary')?.focus({preventScroll:true});
   }else button.click();
  }});
 }
 return rows;
}

export function mergePending(primary,extra){
 const result=[...(primary||[])];
 for(const row of extra){
  if(row.periods?.length&&row.periods.every(period=>result.some(r=>r.activityId?.startsWith('phase1-')&&
    reportsFor(r.activityId).some(report=>report.period===period))))continue;
  if(result.some(r=>r.id===row.id||r.activityId&&r.activityId===row.activityId||
      r.title.trim().toLowerCase()===row.title.trim().toLowerCase()))continue;
  result.push(row);
 }
 return primary||result.length?result:null;
}

export function pendingChange(change){
 if(change.type==='attributes')return ['data-ane-pending','data-activity-state','disabled','hidden','data-folder-state'].includes(change.attributeName)&&
   (change.target.matches(selector)||change.target.querySelector(selector)||change.attributeName==='data-ane-pending'||change.attributeName==='data-activity-state');
 return [...change.addedNodes,...change.removedNodes].some(node=>node.nodeType===1&&(node.matches(selector)||node.querySelector(selector)));
}
