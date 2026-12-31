import {clinicalPolicy} from './clinical-annual.js';

export const scoringSections = [
  {title:'Checklist diário', note:'A versão vigente define o horário limite do escalado e o fechamento em horário de Brasília. Após o limite, podem assinar o escalado e membros efetivos autorizados.', items:[
    ['check-credit','Conferência do preceptor',1],['check-debit','Débito do escalado pela conferência',-1]]},
  {title:'Escala diária',note:'O atraso é multiplicado pelo número de ocorrências. Na ausência, o administrador avalia a justificativa e confirma o lançamento.', items:[
    ['delay-debit','Débito por múltiplo de atraso',-1],['absence-debit','Débito sugerido na revisão de ausência',-12]]},
  {title:'Registros de ocorrências',note:'Desde dezembro de 2026, contam os registros identificados feitos no app do primeiro ao último dia de cada mês, no horário de Brasília. Cada integrante começa com −5 pontos. O primeiro registro válido soma +10 pontos uma vez no mês. Cada registro adicional soma +0,2 ponto. Consulte o saldo em Atividades Pontuadas, no cartão Registros de Ocorrências.',
    fixedItems:[
      ['Início do mês','Débito automático de 5 pontos por integrante no ranking.'],
      ['Primeiro registro válido','Crédito único de 10 pontos, com saldo mensal de +5.'],
      ['Registros adicionais','Cada nova ocorrência válida soma +0,2 ponto. Com três registros, o saldo é +5,4.'],
      ['Revisão e anulação','O administrador ou gestor autorizado de GRA pode anular um registro com justificativa. O saldo é recalculado pelos registros válidos restantes. Sem registros válidos, fica em −5.'],
      ['Registro anônimo','0 pontos'],
      ['Resposta à análise pela equipe','1 ponto por pessoa em cada GRA'],
      ['Ciência da análise final','1 ponto por pessoa em cada GRA.'],
      ['Análise mensal de ocorrências','A participação na Fase I vale 1 ponto por análise. O compromisso recebe nota individual ou coletiva. A ciência da Fase II vale 1 ponto.'],
      ['Ação de ocorrência executada','O crédito aprovado em Ações aparece no cartão Análise de Ocorrências.'],
      ['Ciência após cumprimento','Após a aprovação de todas as ações, vale o crédito por pessoa definido em Ações de melhoria.'],
      ['Sugestão em GRA aprovada','1 ponto por sugestão aprovada pelo administrador ou gestor autorizado do GRA em Contribuições da Equipe. O crédito aparece em Análise de Ocorrências. Sem aprovação, vale 0.']
    ],
    settingsTitle:'Ajustes de análise do NSP',
    items:[
      ['event-pre','Resposta à análise do NSP',null],
      ['event-final','Ciência da análise final do NSP',null]
    ]},
  {title:'Participação em pesquisas',link:{producer:'Pesquisas da equipe',sources:['FE']},note:'A participação aceita conta uma vez por pesquisa e edição. Para entregas obrigatórias, consulte Prazos e Convocações.',items:[
    ['participation-climate','Participação em Clima Organizacional',null],
    ['participation-stress','Participação em Estresse e Fadiga',null],
    ['participation-epidemiological','Participação no Cadastro Epidemiológico',null]]},
  {title:'Registros de indicadores',note:'A entrada pontua para o gestor que preenche o mês manualmente, após a conferência, uma vez por unidade e mês. A análise crítica pontua para o gestor que valida a análise, uma vez por unidade, indicador e trimestre.',items:[
    ['indicator-input','Entrada mensal conferida',null],['indicator-analysis','Validação da análise crítica',null]]},
  {title:'Indicadores – SAHMT',note:'As participações individuais confirmadas e os resultados das rodadas em equipe entram em Funcional › Desempenho em Atividades.',fixedItems:[
    ['Sugestão aprovada pelo gestor','1 ponto, exibido no cartão Indicadores. A decisão aparece em Contribuições da Equipe.'],
    ['Pesquisas de indicadores','Na Fase I há uma tentativa por pesquisa. O acerto vale 1 ponto. O gestor ou administrador avalia as sugestões mesmo em caso de erro. A ciência da Fase II vale uma vez por edição. O mínimo de Ações de melhoria se aplica à execução.'],
    ['Execução de ação de indicador','O crédito aprovado em Ações aparece no cartão Indicadores.'],
    ['Ciência final trimestral','Após a aprovação, vale o crédito por pessoa, indicador, unidade e trimestre definido em Ações de melhoria.'],
    ['Rodada de análise em equipe','+1 para quem participa e −1 para quem não participa, entre as pessoas convocadas. O lançamento ocorre na confirmação do resultado.'],
    ['Rodada de ciência em equipe','+1 para quem dá ciência e −1 para quem fica pendente, entre as pessoas convocadas. O lançamento ocorre no encerramento da rodada.']
  ],items:[
    ['indicator-pre','Participação individual na pré-análise',null],['indicator-final','Ciência individual da análise final',null],
    ['satisfaction-result-ack','Indicadores · Fase I · resposta correta',null],
    ['satisfaction-actions-ack','Indicadores · Fase II · ciência das ações liberadas',null],
    ['satisfaction-interaction-minimum','Indicadores · Fase I · mínimo por sugestão avaliada',null]]},
  {title:'Grupos de gestão',note:'Nos treinamentos de Gestão de Documentos, o envio final registra a ciência uma vez por pessoa e treinamento. A avaliação usa a maior nota de até duas tentativas. O ranking aplica a pontuação máxima configurada de forma proporcional à nota obtida. As duas tentativas compartilham uma única nota pelas sugestões, limitada a 2 pontos no total por pessoa e treinamento. As duas telas de avaliação consultam a mesma nota. A convocação concluída substitui o crédito de ciência correspondente e preserva a nota da avaliação.',items:[
    ['document-read','Ciência do treinamento confirmada no envio final',null],['document-exam','Avaliação do conteúdo · pontuação máxima no ranking',null]]},
  {title:'Ações de melhoria',note:'O administrador ou o gestor indicado confirma a conclusão em Ações e atribui os pontos ao responsável pela execução, uma vez por ação.',items:[
    ['fi-action-minimum','Mínimo por ação de GRA, Indicadores ou NSP',null],
    ['fi-occurrence-ack','Ciência após cumprimento das ações da ocorrência',null],
    ['fi-indicator-ack','Ciência final trimestral do indicador',null]]},
  {title:'Tarefas de Gestão',note:'Em Central Administrativa › Ações, o administrador ou gestor autorizado aprova a conclusão de uma tarefa com um único responsável. O crédito entra no ranking na aprovação, uma vez por tarefa.',items:[
    ['fi-task-minimum','Mínimo por tarefa aprovada',null]]},
  {title:'Comprovantes profissionais e vacinais',note:'O envio é facultativo e a ausência de comprovante vale 0 pontos. Os créditos aparecem no ranking na próxima consolidação do Desempenho Funcional. Cada pessoa recebe um único crédito por tema, na data da primeira confirmação. Novos arquivos, vacinas ou anos não renovam o crédito. Os registros anteriores à ativação mantêm o valor original.',items:[
    ['professional-proof','Primeiro comprovante do Cadastro Profissional',null],
    ['vaccination-history','Primeiro registro do Histórico Vacinal',null],
    ['vaccination-proof','Primeiro comprovante do Histórico Vacinal',null]
  ]},
  {title:'Educação Continuada Institucional',note:'Coordenação Clínica · EAD 2026. O histórico anual reúne as participações informadas pela instituição. Os lançamentos individuais aparecem em Desempenho em Atividades.',fixedItems:[
    ['Participação em curso institucional',clinicalPolicy.points+' ponto por participação, até '+clinicalPolicy.limit*clinicalPolicy.points+' pontos por pessoa em '+clinicalPolicy.year+'. Sem débito.'],
    ['Índice de participação','Participações computadas divididas por '+clinicalPolicy.limit+'. O relatório preserva a contagem original acima do limite.'],
    ['Conferência dos créditos','Os 12 cursos EAD têm um lançamento consolidado por pessoa. Cada um dos 13 treinamentos complementares gera um crédito único por presença confirmada.']
  ],items:[]},
  {title:'Prazos e Convocações',link:{producer:'Convocações da Comunicação',sources:['MONTHLY','TRAINING']},note:'O prazo é definido na mensagem de convocação. Sem prazo específico, valem cinco dias a partir da publicação. Os horários seguem Brasília. Consultar escalas ou férias vale 0.',fixedItems:[
    ['Entrega antecipada ou no prazo','A entrega vale uma vez, sem bônus por antecipação. O crédito da convocação substitui o da pesquisa ou da ciência do treinamento. A avaliação continua separada.'],
    ['Prorrogação e reabertura','Confira o prazo vigente na convocação. Na reabertura das pesquisas e cadastros de 2026, o limite foi 7 de dezembro às 18h, inclusive.'],
    ['Cancelamento','A pendência cancelada vale 0 e não gera novos descontos.'],
    ['Atividade vencida','O desconto é aplicado no vencimento. A entrega em atraso mantém o desconto original.'],
    ['Desconto mensal a partir de janeiro de 2027','O desconto é multiplicado pelas atividades vencidas e pendentes à meia-noite do dia 1, no horário de Brasília. A entrega comprovada até esse instante evita a cobrança daquele mês.']
  ],items:[
    ['obligation-self','Autoavaliação funcional no prazo',null],
    ['obligation-late','Desconto por atividade vencida ou entregue em atraso',null],
    ['obligation-monthly','Desconto mensal por atividade ainda pendente',null],
    ['SURVEY','Valor padrão da enquete obrigatória entregue no prazo',null],
    ['TRAINING','Conclusão de treinamento obrigatório no ranking',null]]},
  {title:'Quiz de Conhecimentos',note:'O bônus vale por acerto em até 10 segundos. Erros e tempo esgotado não descontam pontos. A versão vigente no início da tentativa determina o crédito.',items:[
    ['fi-quiz-bonus','Acerto no prazo',null]
  ]}
];
