// Apenas instruções públicas de navegação. Nenhum valor digitado compõe o contexto enviado.
export const topics=Object.freeze({
 home:['Home','Na tela inicial, toque na pasta da atividade que você quer fazer. Se eu avisar de uma pendência, toque no nome dela para abrir.'],
 schedule:['Escala','Confira seu nome, o dia e o turno na escala. Se houve uma troca, veja se o novo horário já aparece para você.'],
 checklist:['Checklist','Confira a estação e o dia antes de registrar sua checagem. Se estiver substituindo um colega, veja se o seu nome aparece na conferência.'],
 labels:['Etiquetas','Antes de confirmar a etiqueta, confira o tipo, a data e o valor. Se a conexão cair, procure seu registro no histórico antes de repetir.'],
 occurrences:['Ocorrências','Conte o que você observou e o que já fez. Evite nomes e deixe claro quando algo for apenas uma hipótese.'],
 gra:['Análise de ocorrências','Leia o relato e escolha a medida que você considera mais útil para evitar que a situação se repita. Depois, diga o que você vai fazer na sua rotina.'],
 indicators:['Indicadores','Veja qual período o gráfico cobre e o que está sendo medido. Antes de interpretar um zero, confira se há dados daquele período.'],
 phase:['Interação da equipe','Leia a análise e confira os resultados antes de responder. No compromisso pessoal, descreva uma mudança que você consegue fazer na rotina.'],
 performance:['Desempenho','Confira as datas e as atividades no seu histórico. Se uma contribuição ainda estiver em avaliação, a nota pode aparecer depois.'],
 surveys:['Pesquisas','Confira o período da pesquisa e revise suas respostas antes de enviar. Evite dados pessoais nos comentários.'],
 communication:['Comunicação','Leia o aviso até o fim. Veja se ele pede uma resposta, uma confirmação de leitura ou a realização de uma atividade.'],
 people:['Pessoas','Confira se o seu nome, a sua sigla e o seu grupo estão corretos no cadastro. Se notar alguma diferença, peça a correção.'],
 training:['Educação continuada','Leia o material e confira o período da atividade. Antes de sair, veja se sua conclusão ficou registrada.'],
 management:['Gestão','Veja se há uma atividade atribuída a você. Confira o prazo e o que precisa entregar antes de começar.'],
 events:['Eventos','Confira o dia, o horário e o local do evento. Veja se você está na escala desse período.'],
 documents:['Documentos','Confira a versão e a data do documento. Depois de ler, veja se precisa registrar sua ciência.'],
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
 home:['Você pode me arrastar para outro canto. Para fechar o balão, toque no X ou na seringa.','Toque em +DICAS para ver outras orientações sobre a tela em que você está.'],
 checklist:['Toque em +DICAS para ver quais arsenais ainda estão sem checagem confirmada e quem está escalado para a conferência.','Se sua checagem ainda não apareceu, confira a conexão e consulte o relatório do dia antes de repetir o registro.'],
 schedule:['Confira o dia selecionado antes de consultar sua escala. O resumo do Checklist mostra quem está escalado hoje.','Se a sua sigla aparecer mais de uma vez, confira o horário e o local de cada turno.'],
 labels:['No relatório de Etiquetas, escolha o mês e toque em +DICAS para conferir os totais do período.','Se uma etiqueta estiver aguardando sincronização, veja se o envio foi confirmado no histórico antes de registrá-la outra vez.'],
 events:['Antes de confirmar presença, veja se o evento coincide com seu turno.','Para localizar um registro, confira se o mês selecionado é o mesmo em que o evento ocorreu.'],
 occurrences:['Para acompanhar um relato, procure o mês em que você o registrou no app.','Antes de enviar, releia o relato e retire informações que possam identificar pacientes.'],
 gra:['Na hora de escolher uma ação, pense em qual delas ajudaria mais na situação descrita.','No seu compromisso, conte em que momento da rotina você vai agir de forma diferente.'],
 indicators:['Compare resultados de períodos de mesma duração e veja o que mudou.','Na Fase I, confira se você enviou seu compromisso pessoal. Na Fase II, leia os resultados antes de registrar sua ciência.'],
 phase:['Antes de confirmar a resposta, volte ao trecho da análise que sustenta a sua escolha.','Escolha um problema citado na análise e conte como você vai perceber se a sua mudança ajudou.'],
 performance:['Em Desempenho em Atividades, toque no seu nome na classificação para consultar os seus lançamentos.','Para conferir um crédito, procure o nome da atividade e a data no seu histórico antes de refazê-la.'],
 surveys:['Antes de sair, veja se apareceu a confirmação do envio das suas respostas.','Se não conseguir concluir, confira se alguma pergunta obrigatória ficou em branco.'],
 communication:['Ao receber um convite, confira a data e o horário antes de confirmar sua participação.','Se o aviso indicar um prazo, confira até quando você pode responder e se precisa concluir outra etapa.'],
 people:['Se houver nomes parecidos, use a sua sigla para conferir se abriu o cadastro certo.','Confira seu e-mail de acesso antes de procurar os registros da sua conta.'],
 training:['Depois da leitura, veja se há um questionário para concluir o treinamento.','Se a atividade continuar parcial, confira o resultado do teste e as etapas que faltam.'],
 management:['Abra sua atividade e leia a descrição. Veja se você precisa anexar algum comprovante.','Depois de registrar sua participação, confira se ficou alguma etapa pendente para você.'],
 documents:['Antes de usar uma cópia salva, confira se existe uma versão mais recente no app.','Se o documento pedir confirmação de leitura, confira se a sua ciência ficou registrada.'],
 general:['Confira se o período escolhido é o da atividade que você pretende realizar.','Antes de sair, aguarde a confirmação do registro. Se a conexão cair, consulte o histórico antes de reenviar.']
};

// Keep the same participant-facing rules for every profile, including team preview.
// An out-of-scope suggestion falls back to a reviewed tip for this screen.
export function participantTip(value,topic){
 const text=typeof value==='string'?value.trim():'';
 const plain=text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 // Reading a shift status is a team action. Keep commands to release or publish restricted.
 const normalized=topic==='schedule'
  ?plain.replace(/\b(?:sua liberacao|horario de liberacao|nenhuma escala publicada)\b/g,'situacao do turno')
  :plain;
 const management=/\b(?:administr\w*|gestor\w*|gestao|gerenc\w*|coordena\w*|supervis\w*|permisso\w*|permissao|credencia\w*|privilegio\w*|aprova\w*|aprove\w*|desativ\w*|ativar|ative|liber\w*|publi(?:c|qu)\w*|configur\w*|encerr\w*|pontue\w*|pontuar\w*|convoc\w*|atribua\w*|dispar\w*|habilit\w*|destinatari\w*|autorize\w*|deleg\w*)\b/;
 const staffAction=/\b(?:dar|aplicar|definir|alterar|lancar|distribuir|conceder|defina|altere|lance|aplique|distribua|conceda|edite|escolha|selecione|ajuste|monte|envie|escalar|escale|avaliar|avalie|crie|criar|excluir|exclua|remova|bloqueie|feche|finalize)\b.{0,60}\b(?:nota|notas|pontos|pontuacao|meta|metas|escalas?|prazos?|grupos?|turmas?|usuarios?|colaboradores?|equipes?|acessos?|publico|responsaveis|responsavel|convites?|avisos?|fases?|indicadores?|banners?|pastas?|participantes?|campanhas?)\b/;
 if(!text||text.length>280||/https?:|www\.|@|[<>]/i.test(text)||management.test(normalized)||staffAction.test(normalized))return (extraTips[topic]||extraTips.general)[0];
 return text;
}
