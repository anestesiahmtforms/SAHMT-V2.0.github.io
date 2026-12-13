# Quiz de Conhecimentos

## Como liberar uma rodada

O sorteio usa **dois bancos ao mesmo tempo**. A Gestão de Documentos fornece as questões das versões publicadas. O banco próprio recebe um arquivo de perguntas preparado fora do Quiz e importado pela Administração. Na preparação de 13/12/2026, o acervo continha 545 questões distintas em 66 documentos, das quais 410 eram gerais e 135 administrativas.

| Público | Gestão de Documentos | Banco próprio |
| --- | --- | --- |
| Efetivos | 410 gerais e 135 administrativas | Todas as incluídas no sorteio |
| Residentes | 410 gerais | Todas as incluídas no sorteio |
| Substitutos | 410 gerais | Todas as incluídas no sorteio |

Os controles de identidade, acesso aos documentos e pastas em vigor continuam valendo. A seleção usa o banco completo da versão publicada, inclusive perguntas fora da avaliação de cinco questões. A FK armazena referências e identificadores, sem duplicar o gabarito dos documentos. Na ativação o servidor confere se as versões mudaram. Uma alteração do acervo durante o período interrompe o uso do índice desatualizado. Nesse caso, desative e programe outra rodada para usar o acervo atualizado.

1. Na conta de administração, abra **Áreas de Gestão → Coordenação Clínica → Educação Continuada → Quiz de Conhecimentos**. A tela de edição usa a sessão da entrada principal do PWA.
2. Prepare um JSON com o campo `questions`. Cada pergunta tem `question`, duas a seis `options` distintas e `correct`, o índice da alternativa correta começando em zero. O botão **Baixar modelo JSON** fornece o arquivo base.
3. No módulo, escolha o arquivo e clique em **Importar banco próprio**. Cada importação inclui as novas perguntas no sorteio dos três grupos. O arquivo pode ter até 180 KB e 250 perguntas. O banco total aceita até 250 perguntas e 300 KB. Perguntas repetidas no próprio arquivo, no banco ou em Gestão de Documentos são recusadas. Os gabaritos são armazenados na FK e só aparecem no painel de gestão.
4. Confira as perguntas importadas. Se houver um erro, retire a pergunta do sorteio. Importar ou retirar perguntas não inicia uma rodada.
5. Em **Liberação pelo administrador**, escolha o dia, o início e o fim no horário de Brasília. Clique em **Ativar neste período**. Apenas um período pode ficar programado por vez. O início e o fim ficam no mesmo dia. O banco fica protegido contra alteração até o encerramento.
6. Use **Desativar período** para encerrar ou cancelar. Os créditos anteriores continuam válidos. O servidor recusa novas tentativas e respostas após o encerramento. A próxima rodada depende de nova ativação do administrador.

A Coordenação Clínica credenciada pode importar e conferir o banco. A liberação exige privilégio administrativo confirmado na FA e na FB. Usar o modo equipe não exibe a entrada de gestão.

## O que cada participante vê

Na abertura da tela inicial, o PWA verifica se existe uma rodada disponível. O convite e o botão **Vamos começar?** ficam visíveis durante todo o período escolhido pelo administrador, por exemplo, das 7h às 11h59. Alternar janelas, redesenhar a tela e navegar pelo app reaproveitam o resultado na mesma sessão. Ao voltar do segundo plano, uma nova consulta só ocorre se chegou o horário informado pelo servidor ou se já se passaram duas horas desde a verificação sem rodada. Sem período ativo, não aparece convite. O app não envia notificações em segundo plano e não consulta o servidor em intervalos. Se o administrador criou uma rodada enquanto o app já estava aberto, uma nova abertura completa ou a atualização da página consulta a programação imediatamente.

Ao tocar em **Vamos começar?**, o servidor confere as permissões vigentes, sorteia uma questão ainda não usada por aquela pessoa e embaralha as alternativas. A questão mostra o bônus da Central e um contador de **30 segundos** para responder. O prazo considera o recebimento pelo servidor. A latência da conexão pode reduzir o tempo visível. Uma tentativa iniciada reserva a questão mesmo se o usuário sair ou o tempo esgotar. Reabrir mantém a questão, a ordem e o tempo restante. Nos últimos 30 segundos do período, o convite permanece visível, mas o servidor não inicia uma tentativa que não possa terminar antes do encerramento.

Cada pessoa tem uma tentativa por período ativado. O banco não repete a questão para a mesma pessoa em outras rodadas. Depois de esgotar o banco, ela volta a receber convites quando houver questões novas selecionadas. Durante uma rodada, o servidor reserva cada questão para uma só pessoa. Entre rodadas, uma questão pode ir para outra pessoa. O embaralhamento reduz o compartilhamento de respostas. Não impede a comunicação entre participantes.

## Pontuação

A configuração inicial em **Central de Pontuação → Quiz de Conhecimentos → Acerto no prazo** é **+1**. Uma resposta errada ou fora do prazo vale zero, sem desconto. O servidor preserva a versão vigente quando a tentativa começou. Enviar novamente a mesma resposta não duplica o bônus.

O lançamento fica em **Funcional → Desempenho em Atividades → Quiz de Conhecimentos**. A consulta seguinte mostra o resultado individual e o ranking utiliza o mesmo total da FK. Não há recálculo de períodos passados.

## Operação e reversão

- A FA autentica o participante, a FB confirma a autorização clínica, a FI processa os pedidos e a FK guarda a programação, o progresso individual e os créditos. A conta de sistema e perfis de teste ficam fora do sorteio.
- O convite lê apenas a janela e o progresso na FK. No emulador, caiu de 7 para 2 leituras FK e parou de consultar 5 documentos da FB antes do toque em **Vamos começar?**. A sequência medida de convite, início e resposta caiu de 40 para 29 leituras combinadas nas instâncias. A medição não inclui verificações de identidade do Worker, login ou outras telas do PWA.
- A programação usa o horário de Brasília. Nenhum relógio de consulta foi adicionado ao Apps Script ou à Cloudflare. A contagem local do banner só atualiza a tela.
- Para suspender o Quiz, desative a rodada. Uma eventual reversão de versão deve preservar os dados e a regra histórica da FK. A tela do Quiz pode ser desabilitada no manifesto do módulo em uma publicação posterior. Antes de remover a regra, confira se já existem créditos ou tentativas associadas.
