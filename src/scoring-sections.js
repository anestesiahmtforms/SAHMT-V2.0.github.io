export const scoringSections = [
  {title:'Checklist diário', note:'Dias úteis, exceto feriados. O próprio escalado recebe crédito até as 11h. Depois, a conferência até 23h59 compensa o débito.', items:[
    ['check-credit','Conferência do preceptor',1],['check-debit','Débito do escalado pela conferência',-1]]},
  {title:'Escala diária',note:'O atraso é multiplicado pelo número de ocorrências. Na ausência, o administrador avalia a justificativa e confirma o lançamento.', items:[
    ['delay-debit','Débito por múltiplo de atraso',-1],['absence-debit','Débito sugerido na revisão de ausência',-12]]},
  {title:'Registros de ocorrências',note:'Registro anônimo vale 0. Sugestão na análise pela equipe vale 1 ponto quando aprovada em Contribuições da Equipe. A pontuação da sugestão pode ser anulada no mesmo painel.',items:[
    ['event-report','Registro identificado',3],['event-pre','Resposta à análise pela equipe',1],['event-final','Ciência da análise final',1]]},
  {title:'Enquetes e consultas',note:'Consultar escalas ou férias vale 0. Uma pesquisa pode ter um valor próprio.',items:[
    ['SURVEY','Valor padrão por pesquisa respondida',1]]},
  {title:'Registros de indicadores',note:'Pontuação do gestor indicado para o tema.',items:[
    ['indicator-input','Entrada de registros',1],['indicator-analysis','Análise crítica do indicador',2]]},
  {title:'Indicadores – SAHMT',note:'Comentários da pré-análise recebem nota individual em Contribuições da Equipe.',items:[
    ['indicator-pre','Participação na pré-análise',1],['indicator-final','Ciência da análise final',1]]},
  {title:'Grupos de gestão',note:'Em Gestão de Documentos, a avaliação distribui pontos conforme a nota. Sugestões e comentários recebem nota individual em Contribuições da Equipe.',items:[
    ['document-read','Leitura ou visualização completa de vídeo ou foto',1],['document-exam','Avaliação do conteúdo · pontuação máxima',5],['TRAINING','Conclusão de treinamento obrigatório no ranking',1]]}
];
