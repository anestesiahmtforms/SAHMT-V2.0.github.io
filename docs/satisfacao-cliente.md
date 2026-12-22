# Pesquisa de Satisfação do Cliente

Em Governança → Indicadores – SAHMT, escolha o ano e clique em Primeiro semestre ou Segundo semestre. A seção Interação da equipe fica após os resultados. O atalho direto da FA é `#/modulo/satisfacao-cliente`. A área anterior em Registros de Indicadores permanece independente.

O ano e o semestre identificam a edição administrativa. Mantenha as datas de coleta originais mesmo quando ultrapassarem esse intervalo. O relatório descreve propostas. Inclua as ações efetivas na área de gestão com um responsável para cada uma. Ao finalizar, descreva o resultado. Somente a administração ou o gestor indicado no semestre pode liberar a lista completa. A liberação encerra a inclusão de novas ações nessa edição.

## Responsabilidades e créditos

- Em Gerenciar ações e responsáveis, um administrador indica, troca ou remove o gestor do semestre. A pessoa indicada deve ter cadastro ativo na FA.
- Na Fase I, a equipe lê os resultados e responde a quatro questões sobre os problemas observados. Cada questão tem quatro alternativas e uma resposta certa. A ordem varia entre pessoas e permanece estável para quem retoma. Ao confirmar, o participante vê o acerto ou erro e uma explicação. A primeira resposta é definitiva. Cada acerto vale 0,25 ponto, até 1 ponto por pesquisa. A fase fica verde e a pendência é encerrada depois da quarta resposta, inclusive se todas estiverem erradas. A sugestão é opcional. A equipe vê as sugestões enviadas com nome do autor, da mais recente para a mais antiga. O gestor ou administrador clica no nome para avaliar a contribuição. A nota aparece somente para o autor e a gestão. A avaliação do próprio trabalho cabe a outra pessoa autorizada.
- Em Gerenciar ações e responsáveis, defina a previsão de liberação da Fase II e, se desejar, uma síntese final do indicador. Salve o plano, registre a conclusão de todas as ações e use Liberar Fase II a partir da data escolhida, pelo horário de Brasília. A data sozinha não publica os resultados. Enquanto o botão estiver vermelho, a equipe vê apenas a previsão. Sem data, aparece “Data a definir pela gestão”. A pontuação de uma execução fica na tela de gestão, no nome do responsável.
- Após a liberação, o botão amarelo mostra a data efetiva. A equipe consulta a síntese e os resultados de cada ação. A única atividade na Fase II é a ciência final (1 ponto na configuração inicial), que torna o botão verde. As edições já liberadas usam a data da liberação original. Interações antigas das ações permanecem no histórico, sem novas postagens nessa etapa.
- Na Central da FK, Indicadores – SAHMT controla os dois créditos de ciência e o mínimo da avaliação de interações. Zero como mínimo permite qualquer valor positivo com até duas casas decimais. A execução segue o mínimo em Ações de melhoria. A nota, o avaliador, a versão e o total são gravados juntos. A conferência individual fica em Funcional → Desempenho em atividades → Indicadores.
- A ciência do resultado e a ciência do conjunto de ações liberadas têm recibos independentes por UID e semestre. Recarregar a página, reenviar a mesma solicitação ou abrir o relatório não cria bônus.

## Interação sobre os resultados

As perguntas e os comentários devem usar linguagem simples e dados disponíveis a toda a equipe. Compare situações, frequências e diferenças que ajudem a reconhecer as prioridades. Só depois da interação a gestão avalia as sugestões e define as ações. As propostas preliminares dos relatórios originais são preservadas no arquivo. A equipe vê os resultados e a análise antes de participar.

Em novas edições, o gestor publica o conjunto de quatro questões em Gerenciar ações e responsáveis. Os textos, opções, respostas certas e explicações ficam no serviço protegido da FI, vinculados à versão do relatório. A FK registra as confirmações, os pontos por acerto e a conclusão. A ciência da Fase II é independente. Teste com `npm run modules:check` e `node --test tests/satisfaction.browser.test.js`.

## Operação

O documento e as interações ficam fora do repositório e do pacote público. Para nova edição, revise o documento agregado e execute `python scripts/satisfaction-report.py entrada.docx AAAA-1 .local-preview/relatorio.json` com python-docx. Confira blocos, gráficos, legendas e tabelas. Use `AAAA-2` para o segundo semestre. Teste o arquivo local com `SAHMT_SAT_REPORT` apontando para o JSON e `node --test tests/satisfaction.browser.test.js`.

A publicação administrativa cria, por chave de período inédita, o conteúdo em `functionalSatisfactionReports` e o controle em `functionalSatisfaction` na FK. O controle inicial contém period, revision do conteúdo, enabled falso, version 1, actions e comments vazios. Confira a integridade antes de habilitar. Nunca sobrescreva o histórico de um semestre. Somente a FI acessa os documentos por meio da identidade Google validada da FA. O diretório de pessoas só é solicitado ao editar responsáveis. Não há relógio, consulta em repouso ou envio de alertas.

## Reversão

Para reverter as duas fases, republique a revisão anterior da FA e restaure a versão correspondente do Worker FI, mantendo suas configurações. Preserve o relatório, as interações, as ações, os recibos, as versões da Central e os saldos. Se for preciso suspender uma edição, desative apenas o campo enabled dessa edição na FK com a precondição de versão atual. Reponha a política original da pasta Indicadores somente se não houver outro conteúdo ativo nessa pasta.
