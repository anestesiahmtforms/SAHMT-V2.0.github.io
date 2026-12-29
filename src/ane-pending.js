import {reportsFor} from '../communication/phase-one.js';

// Only producer-confirmed, personal activities. Never infer a task from a folder color.
// Launchers open an existing view. They cannot submit an answer or issue points.
const selector='button[data-ane-pending],a[data-ane-pending],li[data-ane-task],button[data-ht="open"][data-activity-state]';
// A color alone is never an invitation. The source must expose a confirmed launcher.
const colors=['red','yellow'];
function visibleLauncher(button,root){
 return button.isConnected&&!button.disabled&&!button.matches(':disabled,[aria-disabled="true"],[data-material-inactive]')&&
  !button.closest('[hidden],[inert],[data-folder-state="inactive"],[aria-hidden="true"]')&&
  button.getClientRects().length&&button.closest('dialog')===(root.matches('dialog')?root:null);
}

export function actionable(item){
 return item&&!item.completed&&!item.closed&&!item.opened&&!item.unavailable&&item.active!==false&&
  (!item.progress||colors.includes(item.progress))&&typeof item.open==='function'&&(!item.valid||item.valid());
}

export function pendingOnScreen(root,onlyGra=false){
 if(!root?.isConnected)return [];
 const rows=[];
 for(const button of root.querySelectorAll(selector)){
  if(!visibleLauncher(button,root))continue;
  const data=button.dataset;
  if(data.aneKey==='gra-home'&&button.aneActivities){
   rows.push(...button.aneActivities.filter(item=>item.valid()));
   continue;
  }
  if(onlyGra)continue;
  const training=data.ht==='open'?data.id:null;
  const title=training?button.title: data.aneTask||data.anePending;
  const color=data.progressColor||data.trainingState||data.activityState;
  if(!title||color&&!colors.includes(color)||data.activityCompletion==='complete'||training&&!color)continue;
  const progress=color==='yellow'||data.activityCompletion==='incomplete'?'yellow':'red';
  const id='screen:'+(training||data.aneKey||title);
  if(rows.some(row=>row.id===id))continue;
  const deadline=data.aneKey?.startsWith('gra-')&&Number(data.aneDue);
  rows.push({id,title,progress,activityId:training||data.aneKey,...(deadline?{dueAt:deadline,priority:true}:{}),open:()=>{
   if(!visibleLauncher(button,root))return;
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
  const index=result.findIndex(r=>r.id===row.id||r.activityId&&r.activityId===row.activityId||
      r.title.trim().toLowerCase()===row.title.trim().toLowerCase());
  if(index>=0){
   // Keep the official deadline and launcher, adding the participant's actual progress when known.
   if(!result[index].progress&&row.progress)result[index]={...result[index],progress:row.progress};
   continue;
  }
  result.push(row);
 }
 return primary||result.length?result:null;
}

export const pendingAttributes=['data-ane-pending','data-ane-task','data-ane-due','data-activity-state','data-activity-completion',
 'data-progress-color','data-training-state','data-material-inactive','disabled','aria-disabled','inert','hidden','aria-hidden','data-folder-state'];
export function pendingChange(change){
 if(change.type==='attributes')return pendingAttributes.includes(change.attributeName)&&
   (change.target.matches(selector)||change.target.querySelector(selector)||['data-ane-pending','data-ane-task','data-activity-state'].includes(change.attributeName));
 return [...change.addedNodes,...change.removedNodes].some(node=>node.nodeType===1&&(node.matches(selector)||node.querySelector(selector)));
}
