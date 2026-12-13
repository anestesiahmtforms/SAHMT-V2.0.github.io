# Quiz de Conhecimentos

## Como liberar uma rodada

O sorteio usa **dois bancos ao mesmo tempo**. A Gestão de Documentos fornece as questões das versões publicadas. O banco próprio recebe as questões novas cadastradas aqui. Na preparação de 13/12/2026, o acervo continha 545 questões distintas em 66 documentos, das quais 410 eram gerais e 135 administrativas.

| Público | Gestão de Documentos | Banco próprio |
| --- | --- | --- |
| Efetivos | 410 gerais e 135 administrativas | Todas as incluídas no sorteio |
| Residentes | 410 gerais | Todas as incluídas no sorteio |
| Substitutos | 410 gerais | Todas as incluídas no sorteio |

Os controles de identidade, acesso aos documentos e pastas em vigor continuam valendo. A seleção usa o banco completo da versão publicada, inclusive perguntas fora da avaliação de cinco questões. A FK armazena referências e identificadores, sem duplicar o gabarito dos documentos. Na ativação o servidor confere se as versões mudaram. Uma alteração do acervo durante o período interrompe o uso do índice desatualizado. Nesse caso, desative e programe outra rodada para usar o acervo atualizado.

1. Na conta de administração, abra **Áreas de Gestão → Coordenação Clínica → Educação Continuada → Quiz de Conhecimentos**. A tela de edição usa a sessão da entrada principal do PWA.
2. Se quiser acrescentar questões próprias, escreva uma pergunta curta, preencha de duas a seis alternativas diferentes e marque uma correta. Clique em **Salvar rascunho**. Repita para montar o banco.
3. Abra cada questão própria, confira o gabarito e use **Incluir no sorteio**. O banco próprio aceita até 250 questões, sujeito a 300 KB de conteúdo. Questões com enunciado repetido são recusadas. Retire do sorteio uma questão incorreta antes de liberar o período.
4. Em **Liberação pelo administrador**, escolha o dia, o início e o fim no horário de Brasília. Clique em **Ativar neste período**. Apenas um período pode ficar programado por vez. O início e o fim ficam no mesmo dia. As questões do sorteio ficam protegidas contra alteração até o fim da rodada. Outros rascunhos podem ser preparados.
5. Use **Desativar período** para encerrar ou cancelar. Os créditos anteriores continuam válidos. O servidor recusa novas tentativas e respostas após o encerramento. A próxima rodada depende de nova ativação do administrador.

A Coordenação Clínica credenciada pode preparar o banco. A liberação exige privilégio administrativo confirmado na FA e na FB. Usar o modo equipe não exibe a entrada de gestão.

## O que cada participante vê

Na abertura da tela inicial, o PWA verifica se existe uma rodada disponível. Alternar janelas, redesenhar a tela e navegar pelo app reaproveitam o resultado na mesma sessão. Ao voltar do segundo plano, uma nova consulta só ocorre se chegou o horário informado pelo servidor ou se já se passaram duas horas desde a verificação sem rodada. Sem período ativo, não aparece convite. O app não envia notificações em segundo plano e não consulta o servidor em intervalos. Se o administrador criou uma rodada enquanto o app já estava aberto, uma nova abertura completa ou a atualização da página consulta a programação imediatamente.

A opção **Agora não** dispensa o convite. Ao tocar em **Responder**, o servidor sorteia uma questão ainda não usada por aquela pessoa, embaralha as alternativas e inicia os 10 segundos. O participante escolhe uma alternativa com um toque. O prazo considera o recebimento pelo servidor. A latência da conexão pode reduzir o tempo visível. Uma tentativa iniciada reserva a questão mesmo se o usuário sair ou o tempo esgotar. Reabrir mantém a questão, a ordem e o tempo restante. Quando faltam menos de 10 segundos para o encerramento, o servidor recusa novas tentativas.

Cada pessoa tem uma tentativa por período ativado. O banco não repete a questão para a mesma pessoa em outras rodadas. Depois de esgotar o banco, ela volta a receber convites quando houver questões novas selecionadas. Durante uma rodada, o servidor reserva cada questão para uma só pessoa. Entre rodadas, uma questão pode ir para outra pessoa. O embaralhamento reduz o compartilhamento de respostas. Não impede a comunicação entre participantes.

## Pontuação

A configuração inicial em **Central de Pontuação → Quiz de Conhecimentos → Acerto no prazo** é **+1**. Uma resposta errada ou fora do prazo vale zero, sem desconto. O servidor preserva a versão vigente quando a tentativa começou. Enviar novamente a mesma resposta não duplica o bônus.

O lançamento fica em **Funcional → Desempenho em Atividades → Quiz de Conhecimentos**. A consulta seguinte mostra o resultado individual e o ranking utiliza o mesmo total da FK. Não há recálculo de períodos passados.

## Operação e reversão

- A FA autentica o participante, a FB confirma a autorização clínica, a FI processa os pedidos e a FK guarda a programação, o progresso individual e os créditos. A conta de sistema e perfis de teste ficam fora do sorteio.
- A programação usa o horário de Brasília. Nenhum relógio de consulta foi adicionado ao Apps Script ou à Cloudflare. A contagem local do banner só atualiza a tela.
- Para suspender o Quiz, desative a rodada. Uma eventual reversão de versão deve preservar os dados e a regra histórica da FK. A tela do Quiz pode ser desabilitada no manifesto do módulo em uma publicação posterior. Antes de remover a regra, confira se já existem créditos ou tentativas associadas.
