# Quiz de Conhecimentos

## Banco de questões

O Quiz mantém uma cópia privada das questões publicadas em Gestão de Documentos no documento `functionalQuiz/bank` da FK. Na carga inicial auditada em 13/12/2026, foram encontradas 545 perguntas distintas em 66 documentos: 410 gerais e 135 de Documentos Administrativos, restritas aos efetivos. Para ampliar o acervo sem consultar FB nas participações, foram preparadas mais 455 questões com alternativas, comentário e referência à versão/seção de origem: 335 gerais e 120 restritas a efetivos. O total preparado é 1.000 questões: 745 gerais e 255 exclusivas para efetivos.

| Público | Questões copiadas da Gestão de Documentos | Novas questões em rascunho |
| --- | --- | --- |
| Efetivos | 410 gerais e 135 de Documentos Administrativos | 335 gerais e 120 restritas; entram após revisão |
| Residentes | 410 gerais | 335 gerais; entram após revisão |
| Substitutos | 410 gerais | 335 gerais; entram após revisão |

A classificação restrita é copiada com a pergunta. O servidor só inclui essas perguntas no sorteio quando a identidade institucional da pessoa está vinculada ao grupo efetivo. O gabarito e as alternativas corretas não são enviados antes da resposta; o comentário explicativo e a referência de origem podem ser exibidos depois da tentativa.

1. Na conta administradora, abra **Áreas de Gestão → Coordenação Clínica → Educação Continuada → Quiz de Conhecimentos**.
2. Use **Atualizar questões de Gestão de Documentos** quando quiser copiar as versões publicadas mais recentes. Esta operação lê a fonte uma vez e grava o conjunto no banco privado da FK. Não inicia nem programa um Quiz.
3. As 455 questões suplementares entram como rascunhos inativos, com gabarito, comentário e referência para conferência. São perguntas de completar trechos retirados dos materiais; confira o enunciado e as alternativas antes de usar **Incluir no sorteio**.
4. Para acrescentar outras questões próprias, prepare um JSON com o campo `questions`. Cada item tem `question`, de duas a seis `options` distintas, `correct` (índice começando em zero) e `comment` opcional. Use **Baixar modelo JSON** e **Importar banco próprio**. Cada arquivo pode conter até 250 questões e 180 KB; questões importadas entram ativas. Duplicatas são recusadas.
5. Confira o banco próprio. Questões copiadas da Gestão de Documentos permanecem ativadas e sua elegibilidade acompanha a classificação de grupo.
6. Em **Liberação pelo administrador**, escolha o dia, o início e o fim em horário de Brasília e clique em **Ativar neste período**. O banner só aparece no período definido. Atualizar o banco exige encerrar qualquer período ainda vigente.

A FK aceita até 500 questões próprias e limita o documento combinado a 950 KB, abaixo do máximo do Firestore. A sincronização não modifica treinamentos, respostas, pontuações, histórico de tentativas ou a Central de Pontuação. Uma publicação nova só chega ao Quiz quando a administração executar a atualização.

## Sorteio e participação

O banner e o botão **Vamos começar?** permanecem visíveis durante todo o período escolhido. Ao iniciar, o servidor verifica o grupo institucional, sorteia uma questão ainda não usada pela pessoa e embaralha as alternativas. O participante tem 30 segundos para responder. O prazo usa o horário em que o servidor recebeu a resposta. Reabrir a tentativa mantém a questão, a ordem e o tempo restante. Quando a questão tem comentário, o servidor o grava junto da tentativa no mesmo fluxo e o mostra somente após a resposta, sem reler o banco.

Uma questão usada não volta para a mesma pessoa em períodos futuros. Durante cada período, o servidor também reserva uma questão para uma só pessoa. Esgotado o banco elegível, não há novo sorteio até que novas questões sejam adicionadas. Perguntas de Documentos Administrativos não entram no sorteio de residentes ou substitutos.

## Pontuação

A configuração fica em **Central de Pontuação → Quiz de Conhecimentos → Acerto no prazo**. O servidor fixa a versão da regra quando a tentativa começa. Resposta errada ou atrasada vale zero, sem desconto. A mesma tentativa não duplica crédito em reenvios.

O lançamento aparece em **Funcional → Desempenho em Atividades → Quiz de Conhecimentos**. A carga das perguntas não gera pontos nem recalcúla créditos existentes.

## Leituras e integração

- A Gestão de Documentos (FB) é consultada somente quando a administração solicita atualização do banco. O sorteio e o gabarito vêm da cópia privada da FK; cada participação não relê as versões dos documentos, a lista de permissões documentais nem o índice do acervo.
- A identidade da FA e o vínculo de grupo institucional continuam necessários para iniciar. A verificação de acesso e a pontuação usam as regras vigentes na FK e na Central.
- A API tem uma chave específica para o Quiz. A publicação preserva o valor atual do controle geral FI e das demais funções do Worker.
- A abertura do app não inicia uma consulta periódica. O banner reutiliza a programação e consulta sob demanda conforme a regra já aplicada ao Quiz.
- Uma tentativa e sua pontuação permanecem na FK. Atualizar o banco não altera esses registros.

## Reversão

Para interromper o Quiz, desative o período. A versão anterior do Worker e o índice de referências podem ser restaurados se houver problema de publicação. Não apague o banco copiado nem os registros de progresso e crédito durante uma reversão; confira a fonte, a revisão e a contagem antes de repetir uma sincronização.
