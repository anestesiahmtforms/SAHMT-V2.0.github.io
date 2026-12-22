// A technical recommendation uses only aggregate report evidence, never the
// team's answers, suggestions or scores. Do not expose individual data.
const normalize=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const themes=[
  [/orienta|explica|informac|comunic|clareza|feedback/,'Padronizar a comunicação e as orientações relacionadas ao ponto crítico identificado, com verificação de entendimento e acompanhamento do indicador.'],
  [/recupera|pos.anestes/,'Padronizar a checagem das orientações de recuperação e monitorar a avaliação dos usuários sobre esse processo.'],
  [/espera|demora|tempo de atendimento|acesso|agendamento/,'Revisar o fluxo de acesso e atendimento, identificar os gargalos e monitorar o tempo de espera.'],
  [/seguranca|confianca/,'Revisar o processo de comunicação e checagem de segurança percebida pelos usuários e acompanhar a avaliação do serviço.'],
  [/sobrecarga|carga de trabalho|jornada|plantao|volume de trabalho|demanda|ritmo|pressao/,'Revisar a distribuição da carga de trabalho e das pausas com a gestão, pactuar ajustes organizacionais e reavaliar o indicador.'],
  [/apoio|suporte|lideranca|reconhecimento|valorizacao/,'Instituir uma rotina de escuta e devolutiva da liderança, com registro dos encaminhamentos e reavaliação do indicador.'],
  [/conflito|relacionamento|respeito|assedi|equipe|colaboracao/,'Organizar uma intervenção de alinhamento das relações de trabalho e dos canais de escuta, com acompanhamento dos resultados coletivos.'],
  [/autonomia|controle|participacao|decisao|organizacao|papel|responsabil/,'Revisar as atribuições e a organização do trabalho, definir encaminhamentos com a gestão e monitorar o indicador.'],
  [/sono|descanso|fadiga|cansaco/,'Revisar a organização das escalas e oportunidades de descanso, com acompanhamento coletivo do indicador.'],
  [/vacina|imuniz/,'Articular com a Saúde Ocupacional a revisão das pendências de vacinação em nível agregado e acompanhar a cobertura, sem expor dados individuais.'],
  [/sedentar|atividade fisica|exercicio/,'Organizar, com a Saúde Ocupacional, uma iniciativa de promoção da atividade física e acompanhar a adesão coletiva.'],
  [/aliment|nutric|peso|obesidade/,'Articular com a Saúde Ocupacional uma iniciativa de promoção de hábitos saudáveis e acompanhar a adesão coletiva.'],
  [/estresse|ansiedade|emocional|saude mental|esgotamento/,'Organizar, com a Saúde Ocupacional, uma intervenção sobre os fatores organizacionais de estresse e acompanhar a evolução coletiva.'],
  [/tabag|alcool/,'Articular com a Saúde Ocupacional uma iniciativa de promoção da saúde e acesso voluntário ao apoio especializado, acompanhando apenas resultados agregados.'],
  [/hipertens|diabet|colesterol|doenc|risco cardiovascular|saude/,'Articular com a Saúde Ocupacional o acompanhamento preventivo dos riscos identificados no perfil agregado e monitorar os encaminhamentos coletivos.']
];
const adverse=/critic|desfavor|insatisf|negativ|alto estresse|estresse elevado|risco alto|nao conform|deficien|problema|pendencia|dificuldade|fragilidade|oportunidade de melhoria|abaixo da meta/;
const priority=/maior prevalencia|mais prevalent|mais frequent|principal (?:problema|fragilidade|dificuldade|ponto|prioridade|risco|desafio)|prioridade (?:principal|central|imediata|de melhoria)|maior (?:fragilidade|risco|deficit|deficiencia|frequencia)|foco prioritario|ponto critico/;
const themeFor=value=>{
  const text=normalize(value);
  return themes.map(([pattern,action])=>({index:text.search(pattern),action})).filter(x=>x.index>=0).sort((a,b)=>a.index-b.index)[0]?.action;
};
const percent=value=>{const match=/^\s*(\d{1,3}(?:[.,]\d+)?)\s*%\s*$/.exec(String(value));const n=match?Number(match[1].replace(',','.')):NaN;return n>=0&&n<=100?n:null;};
export function recommendImprovement(blocks,period){
  const annual=period.startsWith('pessoas-');
  const candidates=[];
  let heading='',proposal=false;
  function add(label,rank,strength){
    const action=themeFor(label);
    // Satisfaction survey labels are aggregate topics; annual survey text may
    // contain private distributions, so use only the prewritten thematic action.
    if(action)candidates.push({action,rank,strength});
    else if(!annual&&typeof label==='string'&&label.trim()&&label.length<=150)
      candidates.push({action:'Revisar e padronizar o processo relacionado a “'+label.trim()+'”, corrigir as deficiências identificadas e acompanhar o indicador.',rank,strength});
  }
  for(const block of blocks||[]){
    const value=normalize(block.text);
    if(block.type==='h2'){heading=block.text||'';proposal=/proposta de acao|plano de acao prioritario/.test(value);}
    if(block.type==='p'&&priority.test(value))add(block.text,4,0);
    if(proposal&&block.type==='p'&&themeFor(block.text))add(block.text,3,0);
    if(block.type==='bars'){
      const overall=block.rows?.find(row=>row.series==='overall');
      if(overall&&adverse.test(normalize(overall.display)))add(block.text,2,0);
    }
    if(block.type!=='table'||!Array.isArray(block.rows)||block.rows.length<2)continue;
    const [header,...rows]=block.rows,cols=header.map(normalize);
    const label=cols.findIndex(value=>/indicador|item|dimensao|aspecto|fator|categoria|tema|questao|condicao/.test(value));
    if(label<0)continue;
    const meta=cols.findIndex(value=>/^meta\b/.test(value));
    const result=cols.findIndex(value=>/^resultado\b|^satisfacao\b|^favoravel\b/.test(value));
    const negative=cols.findIndex(value=>adverse.test(value)&&/percentual|%|proporcao|prevalencia|frequencia|insatisf|desfavor|critic/.test(value));
    const prevalence=cols.findIndex(value=>/prevalencia|percentual|^%$/.test(value));
    for(const row of rows){
      if(!row[label])continue;
      const name=row[label];
      const bad=negative>=0?percent(row[negative]):null;
      if(bad!==null&&bad>0)add(name,3,bad);
      else if(prevalence>=0&&(adverse.test(normalize(heading+' '+name))||/sedentar|sobrecarga|fadiga|tabag|hipertens|diabet|obesidade|esgotamento/.test(normalize(name)))){
        const proportion=percent(row[prevalence]);if(proportion!==null&&proportion>0)add(name,3,proportion);
      }
      // Higher satisfaction/favourability is the only known direction here.
      if(!annual&&meta>=0&&result>=0){
        const target=percent(row[meta]),actual=percent(row[result]);
        if(target!==null&&actual!==null&&actual<target)add(name,3,target-actual);
      }
    }
  }
  candidates.sort((a,b)=>b.rank-a.rank||b.strength-a.strength);
  if(candidates.length)return {text:candidates[0].action,basis:'Prioridade identificada na análise ou nos resultados agregados do relatório.'};
  const fallback=annual?{
    epidemiological:'Organizar com a Saúde Ocupacional o acompanhamento preventivo das necessidades apontadas pelo perfil epidemiológico e registrar a evolução coletiva.',
    climate:'Estabelecer uma rotina de escuta e devolutiva sobre os pontos de atenção do clima organizacional, com registro dos encaminhamentos e reavaliação coletiva.',
    stress:'Revisar com a gestão e a Saúde Ocupacional os fatores organizacionais de estresse apontados na pesquisa e acompanhar a evolução coletiva.'
  }[period.split('-').at(-1)]:'Revisar as oportunidades de melhoria apontadas pela pesquisa de satisfação, padronizar o processo de atendimento correspondente e acompanhar a evolução do indicador.';
  return {text:fallback||'Organizar o acompanhamento dos pontos de atenção apontados no relatório e reavaliar o indicador.',basis:'O relatório não oferece uma prioridade comparável de forma automática. Ação de acompanhamento técnico do indicador.'};
}
