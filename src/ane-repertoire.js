// Practical reminders for the team. Only the caller's open screen selects the set.
export const teamTips=Object.freeze({
 occurrences:[
  'Preencha todos os campos que se aplicam ao caso. Antes de enviar, confira se as informações estão completas.',
  'Confira se você já registrou esse mesmo evento no mês. Se aconteceu de novo, faça um novo registro, mesmo que seja do mesmo tipo.',
  'Descreva o evento em detalhes. Conte o que aconteceu antes, durante e depois, sem identificar pacientes ou colegas.',
  'Neste módulo, registre eventos relacionados à Anestesiologia. Explique em que momento do atendimento ou da rotina o problema ocorreu.',
  'Inclua uma sugestão de melhoria no relato. Que mudança na rotina poderia evitar que o problema se repetisse?',
  'A pasta de Registros e Análises de Ocorrências está vermelha? Abra a pasta e veja de quais análises você já pode participar.'
 ],
 gra:[
  'Imagine que você é responsável por resolver o problema. Qual medida ajudaria mais a evitar que ele se repita? Escolha a ação que você priorizaria.',
  'Compare as ações propostas com o que aconteceu. Pense no que teria feito diferença naquele momento.',
  'No compromisso pessoal, descreva o que você vai fazer, em qual situação e como saberá se a mudança ajudou.'
 ],
 checklist:[
  'Confira a estação e o dia. Faça o Checklist completo, item por item, e confirme apenas o que você verificou.',
  'Confira os prazos de manutenção preventiva, elétrica e de calibração dos equipamentos. Compare as datas do cadastro com as do equipamento.',
  'Se você é o preceptor escalado, conclua a conferência diária até as 11h, no horário de Brasília. Essa regra vale nos dias de conferência obrigatória.',
  'Se identificar uma falha em um equipamento, comunique-a imediatamente à equipe responsável.',
  'Registre em Ocorrências os problemas relacionados ao uso de equipamentos. Informe qual equipamento apresentou a falha e descreva o que aconteceu.',
  'No Checklist por demanda, o preceptor escalado fica dispensado da conferência diária. A checagem de cada arsenal que será usado continua obrigatória, inclusive em feriados e fins de semana.'
 ],
 labels:[
  'Escolha uma etiqueta nítida e use boa iluminação. Antes da leitura, confira se todo o texto aparece na câmera.',
  'Para confirmar o envio, abra o Relatório diário de Etiquetas e procure o registro na data correspondente.',
  'Se o leitor estiver instável, use o registro manual. Antes de salvar, confira se a etiqueta já aparece no relatório para evitar duplicidade.',
  'Revise todos os campos antes de enviar a etiqueta, inclusive os preenchidos pelo leitor.',
  'No fim do mês, confira suas etiquetas no relatório mensal e compare os registros com o setor financeiro.',
  'Fez um atendimento de plantão, particular ou com complementação? Lembre-se de enviar a etiqueta pelo app.',
  'Lembre-se também de fazer a leitura das etiquetas de consulta pré-anestésica e de endoscopia.'
 ],
 home:[
  'Confira suas atividades pendentes e os prazos. Quando eu mostrar uma pendência, toque no nome da atividade para abri-la.',
  'As atividades pontuadas contam para a sua avaliação de desempenho na equipe. Confira os créditos em Funcional, na opção Desempenho em Atividades.',
  'Nas atividades, vermelho pode indicar que você ainda não começou ou que o prazo venceu. Amarelo indica uma etapa em andamento ou um prazo próximo. Verde indica conclusão. Em algumas telas, azul indica atividade finalizada ou inativa. Confira a legenda do módulo.'
 ]
});

// Keep each user's position only in memory, independently for each screen.
export function teamTipOrder(topic,positions){
 const tips=teamTips[topic];
 if(!tips)return [];
 const index=positions.get(topic)||0;
 positions.set(topic,(index+1)%tips.length);
 return tips.slice(index).concat(tips.slice(0,index));
}
