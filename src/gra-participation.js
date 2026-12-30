const labels={team:'Efetivos',resident:'Residentes',substitute:'Substitutos'};
const percentage=new Intl.NumberFormat('pt-BR',{style:'percent',maximumFractionDigits:2});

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
  '<button type="button" class="secondary-button" data-refresh-team>Atualizar participação</button></div>';
}
