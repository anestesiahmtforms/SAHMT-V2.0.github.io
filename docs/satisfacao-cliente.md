# Pesquisa de Satisfação do Cliente

Em Governança → Indicadores – SAHMT, escolha o ano e clique em Primeiro semestre ou Segundo semestre. A seção Interação da equipe fica após os resultados. O atalho direto da FA é `#/modulo/satisfacao-cliente`. A área anterior em Registros de Indicadores permanece independente.

O ano e o semestre identificam a edição administrativa. Mantenha as datas de coleta originais mesmo quando ultrapassarem esse intervalo. Nos ciclos do Planejamento Inteligente, a Fase II parte da síntese da Fase I e da aprovação de uma ação. A indicação técnica é uma opção editável após essa síntese. A gestão define o prazo e registra resultado e evidência. Ações anteriores permanecem no histórico. Somente a administração ou o gestor indicado no semestre pode liberar a lista completa. A liberação encerra a inclusão de novas ações nessa edição.

## Responsabilidades e créditos

- No próprio botão da Fase II, um administrador indica, troca ou remove o gestor do semestre. A pessoa indicada deve ter cadastro ativo na FA.
- Na Fase I, a equipe lê os resultados e responde a quatro questões sobre os problemas observados. Cada questão tem quatro alternativas e uma resposta certa. A ordem varia entre pessoas e permanece estável para quem retoma. Ao confirmar, o participante vê o acerto ou erro e uma explicação. A primeira resposta é definitiva. Cada acerto vale 0,25 ponto, até 1 ponto por pesquisa. A fase fica verde e a pendência é encerrada somente após as quatro respostas e o compromisso pessoal, mesmo sem acertos. A equipe vê as contribuições enviadas com nome do autor, da mais recente para a mais antiga. O gestor ou administrador clica no nome para avaliar a contribuição. A nota aparece somente para o autor e a gestão. A avaliação do próprio trabalho cabe a outra pessoa autorizada.
- Nas edições antigas com recomendação fixa, a ação preconizada é exibida sem campo de edição. Defina o prazo da ação, salve e registre o resultado e a evidência (até 600 caracteres). Use Liberar para ciência da equipe a partir da data escolhida, pelo horário de Brasília. O prazo usa a data de liberação administrativa já existente; a edição só encerra após liberação manual. Planos históricos com múltiplas ações ou síntese distinta mantêm seus controles originais. A data sozinha não publica os resultados. Enquanto o botão estiver vermelho, a equipe vê apenas a previsão. Sem data, aparece “Data a definir pela gestão”. A pontuação de uma execução fica na tela de gestão, no nome do responsável.
- Após a liberação, o botão amarelo mostra a data efetiva. A equipe consulta a síntese e os resultados de cada ação. A única atividade na Fase II é a ciência final (1 ponto na configuração inicial), que torna o botão verde. As edições já liberadas usam a data da liberação original. Interações antigas das ações permanecem no histórico, sem novas postagens nessa etapa.
- Na Central da FK, Indicadores – SAHMT controla os dois créditos de ciência e o mínimo da avaliação de interações. Zero como mínimo permite qualquer valor positivo com até duas casas decimais. A execução segue o mínimo em Ações de melhoria. A nota, o avaliador, a versão e o total são gravados juntos. A conferência individual fica em Funcional → Desempenho em atividades → Indicadores.
- A ciência do resultado e a ciência do conjunto de ações liberadas têm recibos independentes por UID e semestre. Recarregar a página, reenviar a mesma solicitação ou abrir o relatório não cria bônus.

## Interação sobre os resultados

Formule as perguntas sobre evidências apresentadas à equipe. Compare situações, frequências e diferenças que ajudem a reconhecer as prioridades. As propostas preliminares dos relatórios originais são preservadas no arquivo.

Em novas edições, o gestor publica o conjunto de quatro questões no botão da Fase I, quando ainda não há questões. Os textos, opções, respostas certas e explicações ficam no serviço protegido da FI, vinculados à versão do relatório. A FK registra as confirmações, os pontos por acerto e a conclusão. A ciência da Fase II é independente. Teste com `npm run modules:check` e `node --test tests/satisfaction.browser.test.js`.

## Operação

O documento e as interações ficam fora do repositório e do pacote público. Para nova edição, revise o documento agregado e execute `python scripts/satisfaction-report.py entrada.docx AAAA-1 .local-preview/relatorio.json` com python-docx. Confira blocos, gráficos, legendas e tabelas. Use `AAAA-2` para o segundo semestre. Teste o arquivo local com `SAHMT_SAT_REPORT` apontando para o JSON e `node --test tests/satisfaction.browser.test.js`.

A publicação administrativa cria, por chave de período inédita, o conteúdo em `functionalSatisfactionReports` e o controle em `functionalSatisfaction` na FK. O controle inicial contém period, revision do conteúdo, enabled falso, version 1, actions e comments vazios. Confira a integridade antes de habilitar. Nunca sobrescreva o histórico de um semestre. Somente a FI acessa os documentos por meio da identidade Google validada da FA. O diretório de pessoas só é solicitado ao editar responsáveis. Não há relógio, consulta em repouso ou envio de alertas.

## Reversão

Para reverter as duas fases, republique a revisão anterior da FA e restaure a versão correspondente do Worker FI, mantendo suas configurações. Preserve o relatório, as interações, as ações, os recibos, as versões da Central e os saldos. Se for preciso suspender uma edição, desative apenas o campo enabled dessa edição na FK com a precondição de versão atual. Reponha a política original da pasta Indicadores somente se não houver outro conteúdo ativo nessa pasta.

## Planejamento Inteligente de Indicadores

Na Central Administrativa e IA, abra **Planejamento Inteligente de Indicadores** (`#/fi-control/indicadores`). O acesso exige uma identidade ativa de administrador. A pasta da FI começa desativada. O administrador pode consultar um exercício explicitamente em modo de revisão. Ativar permite preparar, editar e solicitar uma revisão com IA. Desativar suspende a edição e a IA. A pasta não muda a liberação das pesquisas ou dos avisos.

- A referência histórica protegida reúne os relatórios publicados em 2026. O plano de 2027 contém uma ficha anual para cada pesquisa de pessoas e duas fichas semestrais de Satisfação. Cada ficha identifica a edição de referência. Uma meta é uma proposta. A medição exige uma publicação real da mesma edição e revisão.
- O calendário considera 15 dias de participação, 7 para consolidação, 15 para aprovação e 30 a 90 de execução, com revisões trimestrais. Verifique alertas, férias, feriados e escalas antes de comunicar os períodos. A edição da agenda não agenda disparos.
- O gestor confere as medições nos gráficos de Indicadores, registra a porcentagem e o público previsto, e acompanha pendências. O acompanhamento usa contadores de conclusão de cada fase e não duplica créditos. O próximo exercício aproveita medições disponíveis ou mantém a referência anterior identificada.
- O botão de IA usa o Prompt Mestre e o orçamento da FI. Envia somente métricas, datas, metas e estados agregados. O parecer é para leitura, sem publicação automática. Dados pessoais, autoria, sugestões e textos de documentos ficam de fora. A revisão local do calendário funciona independentemente da IA.
- Cada integrante responde uma vez às quatro perguntas e registra uma proposta pessoal de melhoria. A administração ou o gestor indicado encerra a interação na Fase I após conferir as pendências.
- Nas edições históricas com plano 5W2H anterior, permanecem os controles originais de aprovação e liberação.
- O histórico de 2026 é importado por operação administrativa isolada, com conferência das versões, cópia local criptografada e conciliação dos créditos na FK. A interface não permite repetir a limpeza. Preserve novos lançamentos em qualquer restauração.

### Arquivo anual e impressão

Os quatro botões de consulta e impressão usam o exercício selecionado. O calendário vem da última versão salva do plano. Cada revisão concluída acrescenta um parecer numerado e uma cópia das datas e metas no banco protegido da Central. As versões anteriores ficam disponíveis no próprio parecer. Reabrir ou imprimir não consulta a IA. Se as datas mudarem enquanto a IA trabalha, a revisão não será gravada na versão errada.

O exercício de 2026 tem resultados históricos. Não há calendário a reconstruir para esse ano. As cinco fichas do plano de 2027 continuam com suas periodicidades originais.

### Indicadores trimestrais

Em **Indicadores – SAHMT** ou no planejamento anual, abra **Indicadores trimestrais · Fases I e II**. Escolha ano, trimestre, pasta e indicador. A chave de cada edição combina o ano, o trimestre e o indicador no formato `tri-AAAA-T-id`. O atalho semestral de Satisfação em Outros Indicadores continua ligado ao cadastro original.

- O administrador consulta os dados agregados, verifica a unidade e as medições e prepara o rascunho com o Prompt Mestre. Somente trimestres encerrados com pelo menos uma medição podem gerar perguntas. Percentuais mensais sem base não são somados nem usados para fazer média simples. O trimestre anterior só aparece quando há dados comparáveis. Em Outros Indicadores, os percentuais são informados pela gestão.
- As pastas de origem e a pasta Indicadores devem estar ativas para publicar. Para Qmentum, confira também Análises de Indicadores. O rascunho é privado. O administrador confere o diagnóstico e as quatro questões e usa **Ativar e publicar a Fase I**. **Desativar** oculta a edição e conserva as participações e os créditos anteriores. Não há disparo automático de banner.
- As mesmas regras de compromisso, pontuação e conclusão se aplicam a cada indicador e trimestre separadamente.
- O planejamento anual e as revisões das cinco fichas não abrem os trimestres. As séries mensais, a análise histórica e a pontuação de outras atividades continuam independentes.

### Sequência da Fase I

O serviço monta a análise a cada abertura autorizada, sem alterar o relatório de origem, a versão das questões ou os recibos de pontuação. A tela apresenta primeiro todos os gráficos e resultados permitidos para o perfil. Depois, segue o Modelo de Análise Crítica do SAHMT.

1. Identifique o indicador, a meta, o período, o resultado e a equipe de análise. A meta proposta para o próximo exercício fica identificada separadamente.
2. Contextualize a evolução dos resultados em períodos comparáveis. Para verificar a eficácia anterior, use apenas avaliações já liberadas do mesmo indicador com evidências e nova medição.
3. Discuta os principais problemas e a razão da prioridade. Quando os resultados sustentarem a conclusão de que não há problema ou oportunidade a trabalhar, mantenha as seções e explique por que não há causa ou ação corretiva a propor.
4. Para cada problema, confira as possíveis causas no quadro. As hipóteses precisam de verificação. A equipe responde às quatro perguntas e registra obrigatoriamente o que fará, a partir de quando e como acompanhará a mudança.
5. A gestão consolida as contribuições e define o plano após a participação. O cadastro no Interact é uma tarefa da gestão. A Fase II permanece sob liberação do gestor.

### Participação e resultados

No botão da Fase I, a gestão consulta as regras ativas e os acertos por pergunta, inclusive os das participações incompletas. A interação encerra para todos depois da confirmação do gestor. A nota geral só fica disponível após o encerramento. A gestão lê a síntese e as contribuições, escolhe o valor e confirma uma única vez. A FK soma a mesma nota a cada participante com as quatro respostas e um compromisso. O clique no nome permite uma nota extra individual, sem autoavaliação. As duas usam o mínimo da regra de interação e preservam os créditos por acerto.

Na geração trimestral, a FI usa as instruções da Fase I e o relatório agregado. Nas pesquisas, o gestor confere o enunciado contextualizado e os dados do gráfico antes de publicar. A FI mantém o gabarito protegido e a ordem por participante. Nenhuma questão deve usar uma hipótese de causa ou valor ausente. As análises provisórias não sustentam conclusões definitivas.

Ao encerrar, o servidor registra a Ação 1 com o número de compromissos, calcula o prazo inicial de 90 dias corridos e solicita a síntese da Central. Os textos e nomes permanecem na aplicação. O modelo recebe os dados publicados do indicador, acertos agregados e contagens de temas com vocabulário fixo. Um compromisso pode abordar vários temas. A gestão deve ler também as contribuições que não correspondem a esses temas. Se a Central estiver indisponível, a síntese local fica disponível para revisão e a gestão pode repetir a análise antes de liberar.

Na Fase II, confira a participação, edite o prazo e salve as ações extras. Para publicar ações extras é necessário registrar seus resultados e evidências. O prazo não libera a ciência automaticamente. A gestão confirma a finalização. A ciência da equipe pontua uma única vez.

Para reverter a interface, restaure a versão anterior do aplicativo e da FI em conjunto com o conteúdo anterior apenas se não houver respostas iniciadas. Após a primeira resposta, mantenha as questões, compromissos e créditos vinculados ao período e corrija a apresentação sem trocar o gabarito.

### Convocação trimestral na Central de Comunicação

Em **Atividade → Treinamentos e enquetes**, procure o grupo da Fase I de Qmentum, Planejamento Estratégico ou ROPs e selecione o trimestre. O título informa o número de indicadores incluídos. Confira o público, o prazo e os destinatários antes de confirmar. A Central oferece todos os efetivos, residentes e substitutos em conjunto, cada grupo separadamente ou um integrante elegível. A disponibilidade de uma análise não dispara mensagem.

Cada opção reúne somente as edições publicadas e abertas de uma mesma pasta em um trimestre já encerrado. Uma edição desativada ou com interação encerrada fica fora de novas convocações. Quando a composição muda, atualize a lista e confira novamente os destinatários. Os códigos da lista de convocação preservam a ordem histórica. Acrescente novos códigos apenas no fim do cadastro de cada pasta.

O link conduz à lista daquele envio, com as pendências e conclusões do próprio integrante. Cada indicador exige as quatro respostas e o compromisso pessoal. A confirmação do último indicador conclui a convocação, sem conceder um novo ponto pela mesma participação. Na Fase I, o rodapé permanece fixo. Quando o espaço é insuficiente, use **Anterior** e **Avançar** para ver os demais conteúdos, incluindo as contribuições e as opções de gestão.

Para reverter, suspenda novas convocações trimestrais. Preserve as atividades em andamento, os recibos e os créditos. Antes de retornar às versões anteriores da Central, da FI e do aplicativo, verifique se ainda há links trimestrais obrigatórios pendentes.
