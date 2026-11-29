import {activityEditionKey,keepActivityScore} from '../communication/obligations.js';
import {createCommunicationClient} from './communication-client.js';
import {formatDisplayDateTime} from './date-format.js';
import {activityScorePoints} from './functional-activity-ranking.js';
import {loadOwnActivityRules} from './functional-score-rules.js';

export function mountFunctionalObligationScores(host,isCurrent){
  const client=createCommunicationClient({isCurrent});
  const doc=host.ownerDocument,rules=new Map(),items=new Map();
  let cursor='',busy=false;
  const text=(element,value)=>{
    const node=doc.createElement(element);
    node.textContent=value;
    return node;
  };
  const button=text('button','Ver mais atividades');
  button.className='secondary-button';
  button.type='button';
  const heading=text('h3','Atividades obrigatórias');
  const status=text('p','Carregando pontuação…');
  status.setAttribute('role','status');
  const list=doc.createElement('ul');
  host.append(heading,status,list,button);
  button.hidden=true;
  async function load(){
    if(busy||!isCurrent())return;
    busy=true;
    button.disabled=true;
    try{
      const page=await client.request('ACTIVITY_SCORES',{cursor});
      const activities=page.items.map(row=>({...row,id:row.activityId,...(row.kind==='TRAINING'?{version:row.edition}:{cycle:row.edition})}));
      await loadOwnActivityRules(activities.filter(row=>row.status==='COMPLETED'),rules);
      if(!isCurrent())return;
      for(const row of activities)keepActivityScore(items,activityEditionKey(row),row);
      cursor=page.cursor;
      const format=new Intl.NumberFormat('pt-BR',{signDisplay:'always',maximumFractionDigits:2});
      const ordered=[...items.values()].sort((a,b)=>(b.completedAt||b.deadlineAt)-(a.completedAt||a.deadlineAt));
      list.replaceChildren(...ordered.map(row=>{
        const points=activityScorePoints(row,row.status,rules);
        const item=doc.createElement('li');
        const reason=row.status==='LATE'?'Entregue após o prazo':row.status==='OVERDUE'?'Pendente após o prazo':'Concluída';
        item.append(text('strong',row.title),' · '+reason+' · '+format.format(points)+' '+(Math.abs(points)===1?'ponto':'pontos'));
        const when=row.completedAt?'Entrega em ':'Prazo encerrado em ';
        item.append(text('small',when+formatDisplayDateTime(row.completedAt||row.deadlineAt)));
        return item;
      }));
      status.textContent=ordered.length?'':'Nenhuma atividade obrigatória pontuada.';
    }catch{
      if(isCurrent())status.textContent='Pontuação das atividades obrigatórias indisponível. Reabra o Desempenho para tentar novamente.';
    }finally{
      if(isCurrent()){button.hidden=!cursor;button.disabled=false;busy=false;}
    }
  }
  button.addEventListener('click',load);
  void load();
  return ()=>{client.dispose();button.removeEventListener('click',load);};
}
