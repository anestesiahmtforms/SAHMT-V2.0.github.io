import {escapeNoticeHtml as escape} from './communication-notice-text.js';
const labels={team:'Efetivos',resident:'Residentes',substitute:'Substitutos'};
const percentage=new Intl.NumberFormat('pt-BR',{style:'percent',maximumFractionDigits:2});

function roster(data){
 if(!data.first||!data.groups.every(g=>Array.isArray(g.people)))return '';
 return '<section class="gra-roster"><h4>Participação por integrante</h4><p>Quem participou de pelo menos uma análise aparece em “Já participou”. A contagem mostra o avanço em cada fase.</p>'+
 data.groups.map(group=>{
  const phase=(key,label)=>{
   if(!data[key])return '<p>'+label+' · Aguardando liberação</p>';
   const list=done=>{
    const rows=group.people.filter(p=>(p[key]>0)===done);
    return '<div><b>'+(done?'Já participou':'Ainda não participou')+' ('+rows.length+')</b>'+
     (rows.length?'<ul>'+rows.map(p=>'<li><span>'+escape(p.name)+'</span><strong>'+p[key]+' de '+data[key]+'</strong></li>').join('')+'</ul>':'<p>Ninguém nesta lista.</p>')+'</div>';
   };
   return '<h6>'+label+'</h6><div class="gra-names">'+list(true)+list(false)+'</div>';
  };
  return '<article><h5>'+labels[group.id]+' · '+group.people.length+'</h5>'+(group.people.length!==group.size?'<p>Base fixa do gráfico · '+group.size+' pessoas. A lista inclui os '+group.people.length+' cadastros elegíveis, inclusive contas de teste.</p>':'')+phase('first','Fase I · Respostas')+phase('second','Fase II · Ciências')+'</article>';
 }).join('')+'</section>';
}

export function participationContent(data){
 const charts=(phase,title,unit)=>{
  const count=data[phase];
  if(!Number.isSafeInteger(count)||count<0)throw Error('Invalid cycle count');
  const heading='<h4>'+title+'</h4>';
  if(!count)return '<section>'+heading+'<p>'+(phase==='first'?'Nenhuma análise ativa.':'Aguardando a liberação dos resultados.')+'</p></section>';
  const cards=data.groups.map(row=>{
   const n=row[phase],base=row.size*count;
   if(!Object.hasOwn(labels,row.id)||!Number.isSafeInteger(base)||base<1||!Number.isSafeInteger(n)||n<0)throw Error('Invalid group');
   const rate=n/base;
   const value=percentage.format(rate);
   const chart=rate>1?'<span>Revisar base</span>':'<div class="gra-pie" role="img" aria-label="'+labels[row.id]+' · '+value+' de participação" style="--slice:'+rate*360+'deg"></div>';
   return '<article>'+chart+'<div><strong>'+labels[row.id]+' · '+row.size+'</strong>'+
    '<b>'+value+'</b><small>'+n+' de '+base+' participações</small></div></article>';
  }).join('');
  return '<section>'+heading+'<p>'+unit+' · '+count+(count===1?' análise':' análises')+'</p><div class="gra-pies">'+cards+'</div></section>';
 };
 return '<div class="gra-team-stats"><div class="gra-key"><span>Participação</span><span>Sem participação</span></div>'+
  charts('first','Fase I · Ciência e interação','Respostas enviadas')+
  charts('second','Fase II · Plano de ação e resultados','Ciências registradas')+
  '<p>O total esperado é o tamanho do grupo multiplicado pelas análises liberadas nas pastas ativas. Protocolos agrupados contam uma vez.</p>'+
  roster(data)+
  '<button type="button" class="secondary-button" data-refresh-team>Atualizar participação</button></div>';
}
