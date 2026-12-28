// Apenas instruções públicas de navegação. Nenhum valor digitado compõe o contexto enviado.
export const topics=Object.freeze({
 home:['Home','Toque em mim para ver uma dica da tela atual. Você pode me arrastar para outro canto.'],
 schedule:['Escala','Antes de liberar, confira a data, a sigla e o turno. Pessoas com nomes parecidos podem estar em horários diferentes.'],
 checklist:['Checklist','Confira a estação e o dia. Se você substituiu o escalado, confira quem ficará registrado como responsável pela conferência.'],
 labels:['Etiquetas','Confira o tipo de etiqueta, a data e o valor antes de confirmar. Se a conexão falhar, consulte o histórico antes de repetir.'],
 occurrences:['Ocorrências','Descreva o que aconteceu e o que já foi feito. Evite nomes e separe o que você observou das possíveis causas.'],
 gra:['Análise de ocorrências','Procure a ocorrência pelo mês de registro. Antes de liberar a Fase I, confira se os relatos agrupados admitem a mesma ação preventiva.'],
 indicators:['Indicadores','Confira o período do gráfico antes de comparar resultados. Um mês sem lançamento pode aparecer zerado.'],
 phase:['Interação da equipe','Leia a análise antes de responder. No compromisso pessoal, descreva uma mudança que você pode fazer e como acompanhará o resultado.'],
 performance:['Desempenho','Consulte o histórico da atividade antes de refazê-la. A nota de uma contribuição pode depender da avaliação do gestor.'],
 surveys:['Pesquisas','Confira o período da pesquisa e revise as respostas antes de enviar. Evite dados pessoais em comentários livres.'],
 communication:['Comunicação','Confira o público escolhido e o prazo antes do envio. Um aviso obrigatório pode alcançar todo o grupo selecionado.'],
 people:['Pessoas','Confira o cadastro e o perfil selecionados antes de alterar permissões. Desativar atividades pontuadas pode apagar participações.'],
 training:['Educação continuada','Confira o material e o período da atividade. Antes de sair, verifique se a conclusão ficou registrada.'],
 management:['Gestão','Ao definir uma ação, registre o responsável, o prazo e como será possível verificar o resultado.'],
 events:['Eventos','Confira as datas de início e término e a lista de participantes antes de confirmar.'],
 documents:['Documentos','Confira a versão, o período e o arquivo escolhido antes de publicar.'],
 general:['SAHMT','Antes de confirmar, confira a data e os campos obrigatórios. Se tiver dúvida sobre um registro anterior, consulte o histórico.']
});
export const issues=Object.freeze({
 tip:'Orientação sobre esta tela.',
 required:'Falta preencher este campo obrigatório.',
 format:'Confira o formato do campo destacado. Use o exemplo indicado no formulário.',
 range:'Confira os limites permitidos para este campo.',
 date:'A data final está antes da inicial. Confira as duas datas.',
 year:'Você selecionou outro ano. Confira o período antes de salvar.',
 invalid:'O formulário sinalizou uma inconsistência. Confira a orientação junto ao campo.'
});
