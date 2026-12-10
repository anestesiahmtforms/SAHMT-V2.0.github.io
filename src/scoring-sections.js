export const scoringSections = [
  {title:'Checklist diário', note:'Dias úteis, exceto feriados. O próprio escalado recebe crédito até as 11h. Depois, a conferência até 23h59 compensa o débito.', items:[
    ['check-credit','Conferência do preceptor',1],['check-debit','Débito do escalado pela conferência',-1]]},
  {title:'Escala diária',note:'O atraso é multiplicado pelo número de ocorrências. Na ausência, o administrador avalia a justificativa e confirma o lançamento.', items:[
    ['delay-debit','Débito por múltiplo de atraso',-1],['absence-debit','Débito sugerido na revisão de ausência',-12]]},
  {title:'Registros de ocorrências',note:'Registro anônimo vale 0. Sugestão na análise pela equipe vale 1 ponto quando aprovada em Contribuições da Equipe. A pontuação da sugestão pode ser anulada no mesmo painel.',items:[
    ['event-report','Registro identificado',3],['event-pre','Resposta à análise pela equipe',1],['event-final','Ciência da análise final',1]]},
  {title:'Enquetes e consultas',note:'Clima, Estresse e Cadastro Epidemiológico valem 1 ponto por participação aceita da equipe, uma vez por edição. Na convocação obrigatória, vale o prazo definido na publicação ou, na ausência de prazo, cinco dias. Na reabertura dos cadastros e pesquisas do ciclo 2026, o prazo foi 7 de dezembro às 18h, inclusive, no horário de Brasília. A autoavaliação funcional segue o prazo da sua convocação. A entrega no prazo vale a pontuação configurada, sem duplicar o crédito pela pesquisa. Cada atividade vencida vale −1, inclusive se for entregue em atraso. A partir de janeiro de 2027, cada atividade ainda vencida e pendente à meia-noite do primeiro dia do mês gera −1 adicional. A entrega comprovada até o corte mensal dispensa esse desconto. Consultar escalas ou férias vale 0.',items:[
    ['SURVEY','Valor padrão por pesquisa respondida',1]]},
  {title:'Registros de indicadores',note:'Pontuação do gestor indicado para o tema.',items:[
    ['indicator-input','Entrada de registros',1],['indicator-analysis','Análise crítica do indicador',2]]},
  {title:'Indicadores – SAHMT',note:'Sugestão aprovada pelo gestor vale 1 ponto. Contribuições da Equipe mostra o valor registrado no indicador.',items:[
    ['indicator-pre','Participação na pré-análise',1],['indicator-final','Ciência da análise final',1]]},
  {title:'Grupos de gestão',note:'Nos treinamentos de Gestão de Documentos, o envio final registra a ciência uma vez por pessoa e treinamento. A avaliação usa a maior nota de até duas tentativas. O ranking aplica a pontuação máxima configurada de forma proporcional à nota obtida. As duas tentativas compartilham uma única nota pelas sugestões, limitada a 2 pontos no total por pessoa e treinamento. As duas telas de avaliação consultam a mesma nota. A convocação concluída substitui o crédito de ciência correspondente e preserva a nota da avaliação.',items:[
    ['document-read','Ciência do treinamento confirmada no envio final',1],['document-exam','Avaliação do conteúdo · pontuação máxima no ranking',5],['TRAINING','Conclusão de treinamento obrigatório no ranking',1]]},
  {title:'Ações de melhoria',note:'O administrador ou o gestor indicado confirma a conclusão em Ações. Ao salvar, atribui 2 pontos ou mais ao responsável pela execução, uma vez por ação. A regra se aplica às ações dos Indicadores e das Ocorrências.',items:[]}
];
