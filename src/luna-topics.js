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

// Independent of the optional remote tip. Keep all record values on this device.
export const extraTips={
 home:['Em Minha situação, abra uma atividade pendente pelo nome para realizá-la.','Em Funcional, consulte Desempenho em Atividades e abra o seu histórico para conferir os créditos.'],
 checklist:['Antes de conferir o dia, veja quais arsenais ainda estão sem checagem confirmada.','Se houver uma não conformidade, registre o que encontrou e confira a sincronização antes de repetir a checagem.'],
 schedule:['Confirme o dia selecionado na escala antes de consultar o responsável. O resumo da ANE usa a data de hoje.','Confira se houve troca de turno antes de liberar uma sigla.'],
 labels:['Abra o relatório mensal de Etiquetas e toque em Dicas para consultar os totais do período selecionado.','Se uma etiqueta estiver aguardando sincronização, confirme o envio no histórico antes de fazer outro registro.'],
 events:['Compare o dia do evento com a escala antes de confirmar os participantes.','No relatório mensal, verifique se ainda há registros para carregar antes de usar os totais.'],
 occurrences:['Confira o mês do registro para localizar o relato na análise.','Revise o relato e retire informações que identifiquem pacientes antes de enviar.'],
 gra:['Veja se a ação que você escolheu pode prevenir a situação descrita.','No compromisso pessoal, explique em que momento da rotina você vai mudar sua conduta.'],
 indicators:['Confira a unidade do gráfico e compare períodos de mesma duração.','Na Fase I, confira se enviou também o compromisso pessoal. A Fase II aguarda a liberação dos resultados.'],
 phase:['Antes de confirmar cada alternativa, volte ao gráfico que sustenta a sua escolha.','Relacione seu compromisso a um problema da análise e diga como vai perceber a melhora.'],
 performance:['Abra seu nome na classificação para conferir as atividades e as datas dos lançamentos.','A posição muda conforme a pontuação do seu grupo. Verifique também a data do último crédito no histórico.'],
 surveys:['Antes de fechar, procure a confirmação do envio.','Se você começou e ainda não enviou, confira se ficou alguma pergunta obrigatória em branco.'],
 communication:['Confira se o aviso deve chegar a todos os grupos ou apenas a um deles.','Para um compromisso com prazo, confira o dia e o horário indicados na mensagem.'],
 people:['Confirme o nome e a sigla antes de editar o cadastro.','Revise o grupo e as permissões de acesso antes de salvar uma alteração.'],
 training:['Além da leitura, veja se há um questionário para concluir o treinamento.','Se a atividade continuar parcial, confira o resultado do teste e as etapas que faltam.'],
 management:['Ao registrar uma meta, indique como medir o resultado e quando revisar o progresso.','Confira o andamento e o prazo de cada ação antes de fechar o período.'],
 documents:['Veja se existe uma revisão mais recente antes de usar o arquivo.','Após a leitura, verifique se este documento pede uma confirmação de ciência.'],
 general:['Confira se o período escolhido é o da atividade que pretende realizar.','Antes de sair, aguarde a confirmação do registro. Se a conexão cair, consulte o histórico antes de reenviar.']
};
