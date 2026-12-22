// A data de cada marco é inclusiva. Datas administrativas usam o calendário local do SAHMT.
export const indicators={
  epidemiological:{name:'Perfil Epidemiológico',metric:'Pausas raras ou inexistentes',lower:true,
    purpose:'Entender se a equipe consegue fazer pausas durante o trabalho.',
    formula:'Respostas “nunca” ou “raramente” à pergunta sobre pausas, divididas pelas respostas válidas desse item, em porcentagem.',
    source:'Cadastro Epidemiológico · Trabalho e bem-estar',support:'Saúde ocupacional e responsáveis pelas escalas'},
  climate:{name:'Clima Organizacional',metric:'Respostas favoráveis em condições de trabalho e bem-estar',
    purpose:'Acompanhar como a equipe percebe as condições em que trabalha.',
    formula:'Respostas 4 ou 5 divididas pelas respostas válidas da dimensão, em porcentagem. Cada item respondido entra uma vez.',
    source:'Pesquisa de Clima Organizacional · Condições de trabalho e bem-estar',support:'Lideranças e representantes dos três grupos'},
  stress:{name:'Estresse e Fadiga',metric:'Fadiga física e recuperação',lower:true,
    purpose:'Acompanhar o cansaço relatado e a dificuldade de recuperação.',
    formula:'Média da dimensão de fadiga física e recuperação dividida pelo máximo da mesma escala, em porcentagem. Manter a mesma janela de observação.',
    source:'Avaliação de Estresse e Fadiga · Semana pesquisada',support:'Saúde ocupacional e coordenação das escalas'},
  customer:{name:'Satisfação do Cliente',metric:'Clareza das orientações pós-anestésicas',
    purpose:'Verificar se o paciente entende as orientações para o período de recuperação.',
    formula:'Respostas positivas sobre clareza divididas pelas respostas válidas da pergunta, em porcentagem.',
    source:'Pesquisa de Satisfação do Cliente · Qualidade assistencial',support:'Qualidade e equipe de recuperação pós-anestésica'}
};
export const milestones={
  start:'Início da coleta',end:'Fim da coleta',analysis:'Análise dos resultados',
  first:'Abertura da Fase I',firstEnd:'Fim da Fase I',review:'Consolidar sugestões até',
  decide:'Aprovar plano até',execute:'Concluir execução até',measure:'Reavaliar efetividade',
  second:'Abertura prevista da Fase II',secondEnd:'Fim da Fase II'
};
export const ranges=[['start','end','Coleta'],['first','firstEnd','Fase I'],['second','secondEnd','Fase II']];
export const kind=id=>id.startsWith('pessoas-')?id.split('-')[2]:'customer';
export const title=id=>indicators[kind(id)].name+(kind(id)==='customer'?' · '+id.slice(-1)+'º semestre':'');
export const labelDate=date=>date?date.split('-').reverse().join('/'):'A definir';
export const percent=n=>Number.isFinite(n)?n.toLocaleString('pt-BR',{maximumFractionDigits:2})+'%':'A medir';
export const days=(a,b)=>(Date.parse(b)-Date.parse(a))/86400000;
export const moveDay=(date,n)=>new Date(Date.parse(date)+n*86400000).toISOString().slice(0,10);

export function buildCalendar(year){
  // Datas sugeridas. As campanhas permanecem fechadas até liberação manual.
  const cycles=[
    ['pessoas-'+year+'-epidemiological','01-25','02-17',42],
    ['pessoas-'+year+'-climate','03-08','03-29',42],
    [year+'-1','04-05','04-26',63],
    ['pessoas-'+year+'-stress','06-07','07-19',42],
    [year+'-2','08-16','09-08',35]
  ];
  return cycles.map(([id,begin,interaction,duration])=>{
    const start=year+'-'+begin,first=year+'-'+interaction,shift=n=>moveDay(first,n);
    const dates={start,end:moveDay(start,14),analysis:moveDay(start,16),first,firstEnd:shift(14),review:shift(21),
      decide:shift(36),execute:shift(36+duration),measure:shift(42+duration),second:shift(49+duration),secondEnd:shift(63+duration)};
    return {id,dates};
  });
}

export function validSchedule(year,dates){
  const keys=Object.keys(milestones);
  return dates&&Object.keys(dates).length===keys.length&&keys.every((key,i)=>{
    const d=dates[key];
    return typeof d==='string'&&d.startsWith(year+'-')&&/^20\d\d-\d\d-\d\d$/.test(d)&&
      Number.isFinite(Date.parse(d))&&moveDay(d,0)===d&&(!i||d>dates[keys[i-1]]);
  });
}

export function monitor(cycles){
  const months=Array.from({length:12},()=>({events:[],counts:[0,0,0]})),alerts=[];
  const windows=[];
  for(const {id,dates:d} of cycles){
    if(!d)continue;
    for(const [key,label] of Object.entries(milestones)){
      const month=months[Number(d[key].slice(5,7))-1];
      month.events.push({id,label,date:d[key]});
    }
    ranges.forEach(([key,end,label],i)=>{
      const month=Number(d[key].slice(5,7));
      if(++months[month-1].counts[i]>2)alerts.push('Mês '+month+' · Mais de duas aberturas de '+label+'. Redistribua a última para um mês mais livre.');
      if(days(d[key],d[end])<14)alerts.push(title(id)+' · Reserve 15 dias para '+label+'.');
      if(i===0&&kind(id)==='customer')return;
      for(const w of windows)if(w.id!==id&&w.start<=d[end]&&w.end>=d[key])
        alerts.push(title(id)+' · '+label+' coincide com '+w.label+' de '+title(w.id)+'. Reveja as datas antes de comunicar a equipe.');
      windows.push({id,label,start:d[key],end:d[end]});
    });
    if(days(d.firstEnd,d.review)<7||days(d.review,d.decide)<15)
      alerts.push(title(id)+' · Reserve 7 dias para consolidar e 15 para decidir.');
    if(days(d.decide,d.execute)<30||days(d.decide,d.execute)>90)
      alerts.push(title(id)+' · Reveja o prazo de execução sugerido de 30 a 90 dias.');
  }
  for(const month of months)month.events.sort((a,b)=>a.date.localeCompare(b.date));
  return {months,alerts};
}
