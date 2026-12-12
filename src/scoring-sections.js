import {clinicalPolicy} from './clinical-annual.js';

export const scoringSections = [
  {title:'Checklist diário', note:'A versão vigente define o horário limite do escalado e o fechamento em horário de Brasília. Após o limite, podem assinar o escalado e membros efetivos autorizados.', items:[
    ['check-credit','Conferência do preceptor',1],['check-debit','Débito do escalado pela conferência',-1]]},
  {title:'Escala diária',note:'O atraso é multiplicado pelo número de ocorrências. Na ausência, o administrador avalia a justificativa e confirma o lançamento.', items:[
    ['delay-debit','Débito por múltiplo de atraso',-1],['absence-debit','Débito sugerido na revisão de ausência',-12]]},
  {title:'Registros de ocorrências',note:'A partir de dezembro de 2026, contam os registros identificados feitos no app do primeiro ao último dia de cada mês, no horário de Brasília. Cada integrante começa com −4 pontos. Ao registrar duas ocorrências diferentes no mesmo mês, são creditados +8 pontos uma única vez, com saldo mensal de +4. Os registros identificados contam automaticamente a partir do envio. O crédito aparece no cartão Registros de Ocorrências, em Atividades Pontuadas.',
    fixedItems:[
      ['Início do mês','Débito automático de 4 pontos por integrante no ranking.'],
      ['2 ocorrências diferentes registradas','Crédito único de 8 pontos, com saldo mensal de +4.'],
      ['Revisão e anulação','O administrador ou gestor autorizado de GRA pode anular um registro a qualquer momento, com justificativa. Se a contagem do mês ficar abaixo de 2, o crédito é revertido.'],
      ['Registro anônimo','0 pontos'],
      ['Resposta à análise pela equipe','1 ponto por pessoa em cada GRA'],
      ['Ciência da análise final','1 ponto por pessoa em cada GRA.'],
      ['Ação de ocorrência executada','O crédito aprovado em Ações aparece no cartão Análise de Ocorrências.'],
      ['Ciência após cumprimento','1 ponto por pessoa dos três grupos após a aprovação de todas as ações da ocorrência.'],
      ['Sugestão em GRA aprovada','1 ponto por sugestão aprovada pelo administrador ou gestor autorizado do GRA em Contribuições da Equipe. O crédito aparece em Análise de Ocorrências. Sem aprovação, vale 0.']
    ],
    settingsTitle:'Ajustes de análise do NSP',
    items:[
      ['event-pre','Resposta à análise do NSP',1],
      ['event-final','Ciência da análise final do NSP',1]
    ]},
  {title:'Enquetes e atividades obrigatórias',note:'Clima, Estresse e Cadastro Epidemiológico valem 1 ponto por participação aceita da equipe, uma vez por edição. A convocação obrigatória usa o prazo da publicação ou cinco dias na ausência de prazo. Na reabertura dos cadastros e pesquisas do ciclo 2026, o prazo foi 7 de dezembro às 18h, inclusive, no horário de Brasília. Consultar escalas ou férias vale 0.',fixedItems:[
    ['Entrega obrigatória no prazo','Vale a pontuação configurada para a atividade. Se já houver crédito pela enquete, o Funcional contabiliza apenas o da convocação.'],
    ['Autoavaliação funcional no prazo','1 ponto pela entrega dentro do prazo da sua convocação.'],
    ['Atividade vencida','−1 ponto no vencimento. A entrega em atraso mantém esse desconto.'],
    ['Desconto mensal a partir de janeiro de 2027','−1 ponto por atividade obrigatória ainda vencida e pendente à meia-noite do dia 1, no horário de Brasília. A entrega comprovada até esse instante evita a cobrança daquele mês.']
  ],items:[
    ['SURVEY','Valor padrão da enquete obrigatória entregue no prazo',1]]},
  {title:'Registros de indicadores',note:'A entrada pontua para o gestor que preenche o mês manualmente, após a conferência, uma vez por unidade e mês. A análise crítica pontua para o gestor que valida a análise, uma vez por unidade, indicador e trimestre.',items:[
    ['indicator-input','Entrada mensal conferida',1],['indicator-analysis','Validação da análise crítica',2]]},
  {title:'Indicadores – SAHMT',note:'As participações individuais confirmadas e os resultados das rodadas em equipe entram em Funcional › Desempenho em Atividades.',fixedItems:[
    ['Sugestão aprovada pelo gestor','1 ponto, exibido no cartão Indicadores. A decisão aparece em Contribuições da Equipe.'],
    ['Execução de ação de indicador','O crédito aprovado em Ações aparece no cartão Indicadores.'],
    ['Ciência final trimestral','1 ponto por pessoa dos três grupos, por indicador, unidade e trimestre, após a aprovação da ação.'],
    ['Rodada de análise em equipe','+1 para quem participa e −1 para quem não participa, entre as pessoas convocadas. O lançamento ocorre na confirmação do resultado.'],
    ['Rodada de ciência em equipe','+1 para quem dá ciência e −1 para quem fica pendente, entre as pessoas convocadas. O lançamento ocorre no encerramento da rodada.']
  ],items:[
    ['indicator-pre','Participação individual na pré-análise',1],['indicator-final','Ciência individual da análise final',1]]},
  {title:'Grupos de gestão',note:'Nos treinamentos de Gestão de Documentos, o envio final registra a ciência uma vez por pessoa e treinamento. A avaliação usa a maior nota de até duas tentativas. O ranking aplica a pontuação máxima configurada de forma proporcional à nota obtida. As duas tentativas compartilham uma única nota pelas sugestões, limitada a 2 pontos no total por pessoa e treinamento. As duas telas de avaliação consultam a mesma nota. A convocação concluída substitui o crédito de ciência correspondente e preserva a nota da avaliação.',items:[
    ['document-read','Ciência do treinamento confirmada no envio final',1],['document-exam','Avaliação do conteúdo · pontuação máxima no ranking',5],['TRAINING','Conclusão de treinamento obrigatório no ranking',1]]},
  {title:'Ações de melhoria',note:'O administrador ou o gestor indicado confirma a conclusão em Ações e atribui os pontos ao responsável pela execução, uma vez por ação.',fixedItems:[
    ['Ações propostas nas GRAs','2 ou mais pontos'],
    ['Ações dos Indicadores e do NSP','2 ou mais pontos']
  ],items:[]},
  {title:'Tarefas de Gestão',note:'Em Central Administrativa › Ações, o administrador ou gestor autorizado aprova a conclusão de uma tarefa com um único responsável. O crédito entra no ranking na aprovação, uma vez por tarefa.',fixedItems:[
    ['Conclusão aprovada','2 ou mais pontos, definidos por quem aprova']
  ],items:[]},
  {title:'Comprovantes profissionais e vacinais',note:'O envio é facultativo e a ausência de comprovante vale 0 pontos. Os créditos aparecem no ranking na próxima consolidação do Desempenho Funcional. O primeiro envio confirmado vale 1 ponto por pessoa em cada tema de documentos. Os demais envios do mesmo tema não geram pontos, mesmo quando são arquivos diferentes. O limite também vale para envios anteriores.',fixedItems:[
    ['Cadastro Profissional','Até 1 ponto por pessoa pelo primeiro envio confirmado no Cadastro Profissional.'],
    ['Registro do Histórico Vacinal','1 ponto por pessoa pelo primeiro registro confirmado, considerando todos os tipos de vacina e anos.'],
    ['Comprovantes do Histórico Vacinal','1 ponto por pessoa pelo primeiro envio confirmado, independentemente do número de arquivos, tipos de vacina ou anos.']
  ],items:[]},
  {title:'Educação Continuada Institucional',note:'Coordenação Clínica · EAD 2026. O histórico anual reúne as participações informadas pela instituição. Os lançamentos individuais aparecem em Desempenho em Atividades.',fixedItems:[
    ['Participação em curso institucional',clinicalPolicy.points+' ponto por participação, até '+clinicalPolicy.limit*clinicalPolicy.points+' pontos por pessoa em '+clinicalPolicy.year+'. Sem débito.'],
    ['Índice de participação','Participações computadas divididas por '+clinicalPolicy.limit+'. O relatório preserva a contagem original acima do limite.'],
    ['Conferência dos créditos','Os 12 cursos EAD têm um lançamento consolidado por pessoa. Cada um dos 13 treinamentos complementares gera um crédito único por presença confirmada.']
  ],items:[]}
];
