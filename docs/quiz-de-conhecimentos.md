# Quiz de Conhecimentos

## Banco de questões

O banco privado da FK reúne as questões originais da Gestão de Documentos e mantém separado o banco próprio para importações futuras. Em 13/12/2026, a revisão 3 contém as 545 questões originais de 66 documentos. São 410 gerais e 135 de Documentos Administrativos, reservadas aos efetivos. O banco próprio está vazio. A reversão do lote suplementar preservou identificadores, versões, alternativas e gabaritos.

Na tela administrativa, a primeira questão aparece aberta. Use **Anterior** e **Próxima** para percorrer a seleção. A busca aceita trechos do enunciado, das alternativas, dos comentários e do título do documento. Os filtros de documento, público e comentário funcionam em conjunto e usam os dados já carregados. A resposta correta tem uma marca de confirmação e a palavra **Correta**.

A revisão 4 mantém 140 comentários originais e acrescenta 405 comentários no Quiz com base nas versões correspondentes de 41 documentos. Uma atualização do catálogo preserva os comentários locais quando a origem, a versão, a questão, o público, as alternativas e o gabarito permanecem iguais. Um comentário publicado na origem tem prioridade. Uma nova versão do documento exige nova conferência dos comentários locais.

A revisão 5 corrige a questão de acionamento da equipe na cópia do Quiz. O identificador original continua vinculando as tentativas e os créditos anteriores. A sincronização conserva cada correção enquanto o documento, a versão, a questão, o público e o conteúdo de origem permanecem os mesmos. Um comentário novo na fonte também exige revisão. Para reverter, restaure apenas a ficha corrigida a partir da cópia protegida anterior, conferindo a revisão atual e incrementando a revisão do banco.

A classificação restrita é copiada com a pergunta. O servidor só inclui essas perguntas no sorteio quando a identidade institucional da pessoa está vinculada ao grupo efetivo. O gabarito e as alternativas corretas não são enviados antes da resposta; o comentário explicativo e a referência de origem podem ser exibidos depois da tentativa.

1. Na conta administradora, abra **Áreas de Gestão → Coordenação Clínica → Educação Continuada → Quiz de Conhecimentos**.
2. Use **Atualizar questões de Gestão de Documentos** quando quiser copiar as versões publicadas mais recentes. Esta operação lê a fonte uma vez e grava o conjunto no banco privado da FK. Não inicia nem programa um Quiz.
3. Para acrescentar outras questões próprias, prepare um JSON com o campo `questions`. Cada item tem `question`, de duas a seis `options` distintas, `correct` (índice começando em zero) e `comment` opcional. Use **Baixar modelo JSON** e **Importar arquivo JSON**. Cada arquivo próprio pode conter até 250 questões e 180 KB. Questões próprias entram ativas. Duplicatas são recusadas.
4. Confira o banco próprio. Questões copiadas da Gestão de Documentos permanecem ativadas e sua elegibilidade acompanha a classificação de grupo.
5. Em **Liberação pelo administrador**, escolha o dia, o início e o fim em horário de Brasília. Em **Origem das questões**, escolha **Gestão de Documentos**, **Banco externo** ou **Ambos os bancos** e clique em **Ativar neste período**. A origem aparece no resumo e permanece fixa até o fim do período. Para trocá-la, desative o período e programe outra rodada.

Os números indicam questões liberadas antes das restrições de grupo e do histórico individual. Uma origem vazia fica indisponível. Se uma pessoa esgotar o banco escolhido, o Quiz não busca uma questão no outro. **Ambos os bancos** é o padrão e mantém o sorteio conjunto, inclusive para eventuais questões próprias ativas do modelo anterior. Cada pergunta elegível participa do mesmo sorteio. Consultar um cartão não altera a origem da rodada.

A FK aceita até 500 questões próprias e limita o documento principal a 950 KB. O índice dos bancos externos compartilha esse espaço. A sincronização não modifica treinamentos, respostas, pontuações, histórico de tentativas ou a Central de Pontuação. Uma publicação nova só chega ao Quiz quando a administração executar a atualização.

## Banco externo

A revisão 6 incorporou as duas correções provenientes dos treinamentos. A revisão 7 acrescenta o banco TSA com 93 questões de 1995 e 91 de 1999. As 184 estão liberadas por decisão administrativa. Os campos de revisão e de autorização do arquivo original permanecem como recebidos. Uma liberação não certifica a atualidade científica do material histórico.

Escolha o cartão **Gestão de Documentos** ou **Banco externo**. A administração pode consultar o texto completo, procurar pelo código original, filtrar pela situação, retirar uma questão ou liberá-la individualmente. A liberação de uma questão não agenda uma rodada.

Para novos arquivos externos, use **Importar arquivo JSON** com até 600 KB e 250 questões. Inclua `metadados` com `titulo`, `total_questoes` e `tempo_segundos` igual a 30. Cada item de `questoes` precisa de código `id`, `tipo` igual a `multipla_escolha` ou `multipla_escolha_combinada`, `exige_imagem` falso, `tempo_segundos` igual a 30, `enunciado` completo, `opcoes` com `id` em sequência de A até J e `texto`, `resposta_correta` por letra, `comentario`, `fonte` e `referencias_originais`. Inclua as afirmativas no enunciado das questões combinadas. Os próximos lotes entram fora do sorteio mesmo se o arquivo indicar o contrário. Confira a transcrição, a validação científica e a autorização de reprodução antes de liberar.

Cada arquivo é armazenado em um documento privado identificado pelo resumo SHA-256 do conteúdo. A leitura acontece ao abrir o cartão pela primeira vez na sessão do editor ou ao sortear ou retomar uma questão externa. A navegação local entre questões não consulta o servidor. A resposta contém o texto correto, a letra embaralhada e, para o TSA, a letra original e as referências. Ao expirar, o servidor confere o prazo e devolve o gabarito a partir da tentativa, sem gravar crédito ou reler o banco.

## Sorteio e participação

O banner e o botão **Vamos começar?** permanecem visíveis durante todo o período escolhido. Ao iniciar, o servidor verifica o grupo institucional, sorteia uma questão ainda não usada pela pessoa e embaralha as alternativas. O participante tem 30 segundos para responder. O prazo usa o horário em que o servidor recebeu a resposta. Reabrir a tentativa mantém a questão, a ordem e o tempo restante. Quando a questão tem comentário, o servidor o grava junto da tentativa no mesmo fluxo e o mostra somente após a resposta, sem reler o banco.

Uma questão usada não volta para a mesma pessoa em períodos futuros. Durante cada período, o servidor também reserva uma questão para uma só pessoa. Esgotado o banco elegível, não há novo sorteio até que novas questões sejam adicionadas. Perguntas de Documentos Administrativos não entram no sorteio de residentes ou substitutos.

## Pontuação

A configuração fica em **Central de Pontuação → Quiz de Conhecimentos → Acerto no prazo**. O servidor fixa a versão da regra quando a tentativa começa. Resposta errada ou atrasada vale zero, sem desconto. A mesma tentativa não duplica crédito em reenvios.

O lançamento aparece em **Funcional → Desempenho em Atividades → Quiz de Conhecimentos**. A carga das perguntas não gera pontos nem recalcula créditos existentes.

## Leituras e integração

- A Gestão de Documentos (FB) é consultada somente quando a administração solicita atualização do banco. O sorteio e o gabarito vêm da cópia privada da FK; cada participação não relê as versões dos documentos, a lista de permissões documentais nem o índice do acervo.
- A identidade da FA e o vínculo de grupo institucional continuam necessários para iniciar. A verificação de acesso e a pontuação usam as regras vigentes na FK e na Central.
- A API tem uma chave específica para o Quiz. A publicação preserva o valor atual do controle geral FI e das demais funções do Worker.
- A abertura do app não inicia uma consulta periódica. O banner reutiliza a programação e consulta sob demanda conforme a regra já aplicada ao Quiz.
- Uma tentativa e sua pontuação permanecem na FK. Atualizar o banco não altera esses registros.

## Reversão

Para retirar o lote TSA, encerre o período, retire apenas a entrada correspondente de `functionalQuiz/bank.external` numa transação com conferência da revisão e incremente a revisão. Preserve o arquivo privado, os demais bancos e o progresso. A cópia protegida da revisão 6 permite conferir a situação anterior.

Para reverter apenas a interface, publique a revisão anterior do PWA antes de restaurar o Worker da FI. A consulta sem o parâmetro de revisão continua compatível com o painel anterior. Preserve a revisão 3 do banco e as atualizações posteriores.

Para interromper o Quiz, desative o período. A versão anterior do Worker e o índice de referências podem ser restaurados se houver problema de publicação. Não apague o banco copiado nem os registros de progresso e crédito durante uma reversão; confira a fonte, a revisão e a contagem antes de repetir uma sincronização.
