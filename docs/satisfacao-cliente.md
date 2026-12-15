# Pesquisa de Satisfação do Cliente

Em Governança → Indicadores – SAHMT, a equipe escolhe o ano e um semestre. O atalho direto da FA é `#/modulo/satisfacao-cliente`. A área anterior em Registros de Indicadores permanece independente.

O ano e o semestre identificam a edição administrativa. Mantenha as datas de coleta originais mesmo quando ultrapassarem esse intervalo. O relatório descreve propostas. Inclua as ações efetivas na área de gestão com um responsável para cada uma. Ao finalizar, descreva o resultado. Somente a administração ou o gestor indicado no semestre pode liberar a lista completa. A liberação encerra a inclusão de novas ações nessa edição.

## Responsabilidades e créditos

- Em Gerenciar ações e responsáveis, um administrador indica, troca ou remove o gestor do semestre. A pessoa indicada deve ter cadastro ativo na FA.
- Há uma interação aberta no resultado e outra nas ações liberadas. Cada postagem pode receber uma nota. Clique no nome do autor ou do executor de uma ação finalizada para abrir a caixa de pontuação. Para avaliar trabalho próprio, solicite revisão a outro gestor autorizado ou ao administrador.
- Na Central da FK, Indicadores – SAHMT controla os dois créditos de ciência e o mínimo da avaliação de interações. Zero como mínimo permite qualquer valor positivo com até duas casas decimais. A execução segue o mínimo em Ações de melhoria. A nota, o avaliador, a versão e o total são gravados juntos. A conferência individual fica em Funcional → Desempenho em atividades → Indicadores.
- A ciência do resultado e a ciência do conjunto de ações liberadas têm recibos independentes por UID e semestre. Recarregar a página, reenviar a mesma solicitação ou abrir o relatório não cria bônus.

## Operação

O documento e as interações ficam fora do repositório e do pacote público. Para nova edição, revise o documento agregado e execute `python scripts/satisfaction-report.py entrada.docx AAAA-1 .local-preview/relatorio.json` com python-docx. Confira blocos, gráficos, legendas e tabelas. Use `AAAA-2` para o segundo semestre. Teste o arquivo local com `SAHMT_SAT_REPORT` apontando para o JSON e `node --test tests/satisfaction.browser.test.js`.

A publicação administrativa cria, por chave de período inédita, o conteúdo em `functionalSatisfactionReports` e o controle em `functionalSatisfaction` na FK. O controle inicial contém period, revision do conteúdo, enabled falso, version 1, actions e comments vazios. Confira a integridade antes de habilitar. Nunca sobrescreva o histórico de um semestre. Somente a FI acessa os documentos por meio da identidade Google validada da FA. O diretório de pessoas só é solicitado ao editar responsáveis. Não há relógio, consulta em repouso ou envio de alertas.

## Reversão

Desative apenas o campo enabled da edição na FK com a precondição de versão atual. Se necessário, desative o manifesto e republique a FA. Preserve o relatório, as interações, as ações, os recibos, as versões da Central e os saldos. Restaure o Worker anterior se necessário, preservando suas configurações. Reponha a política original da pasta Indicadores somente se não houver outro conteúdo ativo nessa pasta.
