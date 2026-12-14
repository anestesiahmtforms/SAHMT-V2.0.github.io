# Central de Pontuação • Registro de migração do SAHMT

**Produção em 12/12/2026 · V3.206 · Central ativa desde 16h25 de Brasília**

A revisão 98a2c9a3 cadastrou a integração do PWA. A migração criou 13 regras e preservou as 20 existentes. A FB confirmou a revisão 608. O Apps Script 83 da FK consolidou 51 resumos e extratos com divergência zero às 16h33. A FK continua sob demanda. Para suspender ou alterar a vigência, consulte [a configuração do servidor](../apps-script-functional/README.md).

## Histórico da preparação anterior à V3.206

As pendências abaixo retratam a preparação. Não repetir o cadastro nem reaplicar os pacotes da V3.205.

A Central define valores e vigência. Cada instância continua responsável por identificar quem realizou a atividade, quando e com qual resultado. O FK consolida os créditos e expõe a regra aplicada. A publicação será coordenada após a validação de cada origem. Nenhum valor de produção foi editado nesta etapa.

## Acompanhamento por instância

| Instância | Etapa | Próxima verificação antes de liberar |
| --- | --- | --- |
| FA · Entrada e identidade | Revisão complementar validada localmente. Sem pontuação própria no FK | Conferir versões, fila histórica, leitor e perfis reais em homologação. Revisar as políticas no FG e no FJ. |
| FB · Gestão e Desempenho | Ciência e avaliação HTML testadas localmente | Restabelecer a referência conforme a política de pastas, conferir o acionador e conciliar as versões de cálculo. Validar sugestões, tarefas e comprovantes anteriores. |
| FC · Registros | Seis regras individuais testadas localmente | Conciliar a versão 17, validar filas, horários de ciência, perfis de demonstração e saldos. Manter política mensal e rodadas coletivas. |
| FD · Indicadores | Cálculo paralelo retirado localmente. Sem regra própria de pontuação | Confirmar a versão pública, o agendamento, os acessos e os dois controles ativos antes da retirada remota. |
| FE · Enquetes e consultas | Seis regras preparadas e testadas localmente, incluindo o comprovante profissional da FC | Cadastrar e validar as seis regras antes da virada. Confirmar os dois canais de participação, as convocações e o destino do painel local. |
| FF · Comunicação | Convocações, autoavaliação e descontos verificados localmente | Cadastrar as três regras novas antes da ativação. Confirmar Worker, agenda, filas, prazos e versões dos clientes. |
| FG · Checklist | Versão 1 vigente desde 10/12. Saldos conferidos e proteção adicional preparada no FK | Confirmar gatilhos, Worker e extrato em homologação antes da publicação conjunta. |
| FH · Etiquetas | Revisada localmente. Sem evento pontuável | Comparar Apps Script e gatilhos publicados. Preservar a FH ativa na Cloudflare. |
| FI · Administração | Quatro regras preparadas. Aprovação, ciência e repetição validadas localmente | Cadastrar os mínimos e as ciências. Validar permissões do Worker e o marcador de ativação do FK. |
| FJ · Escala | Versão 1 vigente desde 10/12. Saldos conferidos e integração com FK testada localmente | Validar gatilhos, Worker, revisão de ausência e extratos em homologação. |
| FK · Funcional | Sob demanda em produção. Integração local reconciliada com V3.205 | Homologar as 13 chaves, a troca de vigência e a reversão por grupo. |

Esta tabela registra escopo e pendências. O estado de uma linha não ativa nenhuma funcionalidade. Na revisão de cada instância, indicar o evento de origem, a identidade estável, a regra da Central, os destinos, a última versão confirmada, os testes, os bloqueios e a forma de reversão.

## Revisão complementar • FA → FG, FJ e FK

**Decisão de 12/12/2026.** Incluir a FA na publicação conjunta como origem de identidade, vínculo institucional e acesso. O cálculo anterior de FaPerformanceDomain cobria Checklist e atraso. As instâncias responsáveis por essas atividades são FG e FJ. Manter uma configuração por atividade na Central evita um segundo crédito ou débito pelo mesmo fato. A revisão não acrescenta uma chave de valor à FA.

| Origem ou atividade | Tratamento validado localmente | Condição para publicação |
| --- | --- | --- |
| Identidade FA | O FK cruza users e userCategories, exige perfil ativo, acesso e vínculo coerente. Exclui demonstração, vínculo pendente e grupos incompatíveis. | Conferir troca de usuário e desligamento de perfil em homologação. |
| Checklist | A FG registra a ciência. O FK preserva FG_DAILY_ACKNOWLEDGEMENT_V4 versionado. A antiga fila da FA respeita a retirada da origem e os modos de exclusão. | Verificar o marcador de retirada em todas as versões usadas e conciliar pendências antigas sem reenviá-las. Revalidar exceções e datas de vigência na etapa FG. |
| Atraso | A FJ registra o evento. O FK preserva FJ_DAILY_EVENTS_V1 versionado e o tratamento anterior dos itens históricos. | Verificar a política por dia, o múltiplo zero, cancelamentos, ausências e estornos na etapa FJ. |
| Créditos históricos | FA não fornece saldo ao FK. A FB filtra origens externas. O FK neutraliza registros brutos de ocorrência FA e FC antes da política mensal. | Conservar o arquivo histórico e o leitor até comprovar o uso dos clientes antigos e dos serviços compartilhados. |

Quando centralScoringFrom entrar em vigor, a presença de Checklist ou ocorrência na revisão consolidada da FB interrompe a gravação do FK, mesmo com saldo aritmeticamente correto. Investigar a projeção da FB, corrigir a origem e repetir a conciliação antes de retomar. O controle da fila antiga depende do marcador de retirada FG e dos modos FA_ONLY ou FB_ONLY. Ele é independente da data do FK.

Os dois cenários de navegação pendentes na revisão FB passaram com perfis de teste. A reentrada espera o servidor antes de abrir os grupos. Uma avaliação já autorizada e pausada mantém o rascunho durante a revalidação online. Perda de acesso fecha a tela. Não houve alteração de permissões nem ativação em produção.

## Primeira etapa • FB → FK

| Evento | Chave | Valor lido na Central em 12/12 | Condição |
| --- | --- | --- | --- |
| Ciência HTML | document-read | 1 ponto, versão 2 | Primeira conclusão válida por pessoa e treinamento. |
| Avaliação HTML | document-exam | Até 5 pontos, versão 3 | Nota da melhor tentativa dividida pela nota máxima da tentativa, multiplicada pelo teto vigente naquele instante. |
| Convocação | TRAINING | 1 ponto, versão 2 | Valor geral anterior ao histórico versionado. Conferir exceções por atividade e edição antes da ativação. |

Os números acima documentam a consulta. O cálculo lê os documentos de functionalScoringRules no FK. O PWA não preenche um valor fictício quando falta a configuração de ciência ou avaliação. Uma regra explícita de zero gera registro versionado com zero. A nota original permanece na FB. Uma convocação concluída substitui somente a ciência correspondente, uma vez. O valor da convocação pode variar por edição. A substituição foi testada com dados sintéticos.

**Exemplo de validação.** Com teto de teste de 10, uma nota 4/5 resulta em 8 no ranking. Uma ciência de 3 substituída por convocação de 2 deixa 10 pontos nesse conjunto de atividades. A repetição do recibo não acrescenta outro crédito. Esses valores de teste não alteram a tabela de produção.

**Dependências.** A referência FB observada na auditoria era a revisão 607 de 09/11/2026 às 21h55 em São Paulo. A política de pastas impedia o ciclo. O código FbPerformanceDomain do editor diferia da versão local. Confirmar o acionador e as evidências de data e nota máxima, respeitando os bloqueios existentes. O teste de leitura do Apps Script FK identificou a versão 81 vinculada ao Worker, sem divergências inesperadas em relação à base consultada. Revalidar esses dados na publicação.

## Segunda etapa • FC → FK

A versão local condiciona seis atividades ao mesmo instante de ativação da FB. A tabela registra a consulta de 12/12/2026. Não copie os números para o código. O FK já consultava as revisões disponíveis. A mudança preparada torna obrigatório o histórico aplicável, registra a versão no extrato e preserva regras explícitas de zero.

| Atividade | Chave da Central | Valor consultado | Data usada no FK |
| --- | --- | --- | --- |
| Entrada mensal conferida | indicator-input | 1 · v3 | Criação do evento individual de indicador |
| Validação da análise crítica | indicator-analysis | 2 · v3 | Criação do evento individual de indicador |
| Participação na pré-análise | indicator-pre | 1 · v3 | Criação do evento individual de indicador |
| Ciência individual final | indicator-final | 1 · v3 | Criação do crédito de ciência na FC |
| Resposta à análise do NSP | event-pre | 1 · v3 | Criação do comprovante original de análise hospitalar |
| Ciência final do NSP | event-final | 1 · v3 | Criação do comprovante original de ciência hospitalar |

**Registros de ocorrências.** Desde dezembro de 2026, a FK aplica a regra mensal fixa V5 aos efetivos, residentes e substitutos. O débito é de 5 pontos. O primeiro registro identificado válido do mês vale 10 pontos e cada registro adicional vale 0,2 ponto. A FK recompõe um único crédito mensal por integrante a partir dos protocolos distintos, desconsiderando anônimos e anulados. A contagem recomeça à meia-noite de Brasília. A chave histórica event-report não gera crédito adicional. A análise pela equipe, a ciência, as sugestões e as ações mantêm regras próprias. O extrato nativo FC conserva os lançamentos originais.

**Conferência.** A referência FC consultada estava confirmada na revisão 54. Antes da ativação, comparar novamente referência e valores por pessoa, verificar a diferença de horário entre ciência e criação do crédito, testar o ciclo de filas com as políticas de pasta vigentes e conciliar o Apps Script local com a versão 17 observada. Repetir os testes de escrita das contas de demonstração com a composição final de regras. A base conjunta continua pendente das verificações da FB.

**Reversão.** Antes da publicação, o conjunto FC pode ser retirado separadamente sobre a base 7048819f. Depois de uma ativação coordenada, restaurar a configuração e as versões compatíveis de FK, FC, PWA, Worker e regras. Preservar a proteção das contas de demonstração. Conferir a última referência confirmada e os mesmos identificadores de crédito antes de repetir a consolidação.

## Revisão da FD • Desempenho consolidado no FK

**Decisão de 12/12/2026.** Incluir a FD na publicação conjunta para encerrar o caminho antigo. Não foi identificada atividade pontuável exclusiva da FD no fluxo atual. O FK consolida as origens válidas. A Central mantém as duas regras HTML da FB e as seis regras individuais da FC preparadas até aqui. Indicadores estratégicos, ROP e QMENTUM permanecem na FC. A FD conserva autenticação, categorias e réplica da política de pastas.

**Teste de duplicidade.** Com e sem centralScoringFrom, o FK manteve 12 pontos de teste mesmo com três registros simulados de 200 pontos cada em premiação, resumo e ajuste manual FD. Não houve consulta à FD nem seção FD no extrato. A retirada local dos componentes antigos passa a valer com a publicação dos respectivos arquivos e não depende da data de vigência do FK.

**Pendências em produção.** A consulta pública sem sessão retornou 401 na ação GET_SAHMT_PERFORMANCE. A versão local retorna 410 e SAHMT_PERFORMANCE_MOVED_TO_FK. Os controles fdPerformanceRuntime/current e sahmtPerformanceRuntime/current estavam habilitados, sem referência publicada em sahmtPerformanceReference/current. Isso não permite concluir que há cálculo ativo ou que a retirada já ocorreu. Antes da publicação, verificar versões, clientes antigos, acessos e agenda da conta FD. Validar os saldos por pessoa, inclusive exceções manuais, e preservar os históricos.

**Publicação e reversão.** Testar a nova navegação e o retorno 410 em homologação. O script de troca de código mantém a agenda e os segredos existentes. Tratar o desligamento da agenda, as permissões e os controles do Firestore separadamente após confirmar as dependências. Para recuar localmente, reverter somente o incremento FD sobre a base 73e5684e. Em produção, usar as versões e configurações salvas antes da mudança. Confirmar uma única consolidação antes de reabrir qualquer rotina.

## Etapa FE • Participação, histórico e comprovantes

**Decisão de 12/12/2026.** O ranking funcional usará a Central na primeira confirmação elegível de cada tema a partir de centralScoringFrom. As participações comuns ficam separadas das convocações obrigatórias. O comprovante profissional foi incluído nesta revisão porque o FK aplica o mesmo processo de validação dos comprovantes vacinais. Seu arquivo continua na FC.

| Evento | Chave a cadastrar na Central | Data e limite |
| --- | --- | --- |
| Clima Organizacional | participation-climate | Primeira confirmação do servidor por pessoa e ciclo |
| Estresse e Fadiga | participation-stress | Primeira confirmação do servidor por pessoa e ciclo |
| Cadastro Epidemiológico | participation-epidemiological | Primeira confirmação do servidor por pessoa e ciclo |
| Comprovante profissional | professional-proof | Primeiro envio armazenado na FC por pessoa |
| Histórico vacinal | vaccination-history | Primeiro registro por pessoa, considerando todos os anos |
| Comprovante vacinal | vaccination-proof | Primeiro arquivo confirmado por pessoa, considerando todas as vacinas e anos |

**Configuração pendente.** As seis novas chaves estavam ausentes na consulta. Para manter a equivalência inicial, a recomendação é conferir um ponto por tema com a gestão antes de cadastrar os valores. Nenhum valor foi salvo. A interface apresenta campos vazios para regras ausentes. Zero explícito é válido. Depois da virada, ausência de vigência, histórico inválido ou diferença entre créditos e resumos da FE bloqueia a nova consolidação. A decisão continua rastreável no extrato.

**Convocações.** A Central já continha SURVEY com 1 ponto na versão 3 e as cinco chaves por atividade com 1 ponto na versão 1. Manter o histórico e conferir as exceções por edição. Uma convocação substitui somente o crédito da pesquisa correspondente. Um recibo de zero continua comprovando a entrega. Na reabertura do ciclo 2026, 07/12 às 18h de São Paulo foi o limite inclusivo. Conferir as condições de atraso, reabertura e débitos mensais na etapa FF.

**Conciliação.** Em 12/12 foram identificados 79 créditos de pesquisa com participação confirmada, distribuídos em 27 resumos. Os 78 créditos por vacina atualizada em 25 resumos pertencem ao painel local da FE e ficam fora do cálculo do FK. Esse painel mantém consumidores. Antes de retirar seu produtor, validar a substituição do painel, o acesso a saldos históricos e a atualização de clientes antigos. Preservar também a política de pastas, os relatórios, o acesso aos comprovantes e a proteção das contas de demonstração.

**Publicação e reversão.** Conciliar o Worker publicado em 08/12, as regras geradas da FE, a composição protegida do FK e o Apps Script FK vinculado à versão 81. Testar os valores em homologação com os mesmos identificadores, inclusive quando a FE e o FK confirmam um único evento. Reverter somente o incremento FE sobre a base 3dc1490c em caso de regressão local. Após publicação, recuperar as configurações e versões compatíveis de todos os componentes, sem apagar comprovantes ou reaplicar créditos.

## Etapa FF • Comunicação e convocações

A FF registra destinatário, atividade, edição, prazo e comprovação. Enviar, abrir ou ler um comunicado comum não gera pontos. A ciência de treinamento na FB é uma atividade distinta. O Funcional cruza a confirmação da FF com os créditos nativos e consulta a Central. A versão do FK que publica o consolidado também informa a vigência para a tela individual e para o ranking dos grupos.

| Regra | Situação em 12/12/2026 | Data relevante |
| --- | --- | --- |
| TRAINING e SURVEY | 1 ponto em cada, versões 2 e 3. Há cinco configurações SURVEY por atividade e nenhuma por edição na consulta | Entrega confirmada. Prioridade da edição, depois da atividade e por último do padrão |
| obligation-self | Cadastro pendente. Hoje +1 por autoavaliação funcional no prazo | Entrega da edição |
| obligation-late | Cadastro pendente. Hoje −1 no vencimento. A entrega atrasada não repete o débito | Prazo efetivo, incluindo reaberturas |
| obligation-monthly | Cadastro pendente. Política de −1 por atividade pendente a partir de janeiro de 2027 | Primeiro dia do mês às 00h de São Paulo. Comprovação até esse instante exclui a pendência |

As três chaves novas exigem versão e vigência antes de centralScoringFrom. Os campos de desconto recebem valores negativos ou zero. A Central guarda a magnitude e o Funcional aplica o sinal. Zero explícito é válido. Os padrões antigos sem histórico conservam o valor salvo até a primeira revisão. Não apagar a linha de base ao versioná-los. Os registros anteriores à ativação mantêm as regras históricas.

Uma entrega de pesquisa substitui o crédito da mesma participação. A conclusão de treinamento substitui a ciência correspondente uma única vez e preserva a avaliação. A entrega pontual do histórico vacinal não gera crédito adicional pela convocação. O atraso e a pendência mensal são eventos distintos.

**Conferência e reversão.** Os 258 registros consultados tinham 258 chaves distintas. A reabertura de dezembro manteve 253 no prazo e 5 atrasados. Conferir as regras finais do FK com a proteção das contas de demonstração, o acesso individual e os três grupos. Confirmar na Cloudflare a agenda, a fila, o histórico e os consumidores das consultas antigas antes da publicação. Para reverter a etapa local, retirar apenas o incremento FF sobre 053983d8. Preservar históricos, entregas e apurações mensais.

### Prazos e Convocações — FF • preparação local em 12/12/2026

A seção 12 reúne os valores de entrega de pesquisas e treinamentos, as exceções por atividade e edição, a autoavaliação e os dois descontos. Os prazos continuam na convocação da FF. A seção 4 mantém a participação em pesquisas e a 7 mantém ciência e avaliação de treinamentos. O ajuste administrativo conserva o tema histórico “Enquetes e atividades obrigatórias”.

- Entregar antes do prazo vale o mesmo que entregar pontualmente. Sem bônus adicional. Mantêm-se os limites de cada atividade. A autoavaliação e as pesquisas reabertas de dezembro aceitam o instante exato do limite. Para as demais, o vencimento começa no horário indicado.
- A FF usa o prazo publicado ou cinco dias na ausência dele. Uma alteração posterior ao início da reabertura de dezembro prevalece para as pendências a partir da alteração. O aviso, o extrato e o ranking usam o prazo revisado. O horário comprovado pela origem determina qual revisão se aplica à entrega.
- O cancelamento retira a pendência de novas apurações. Preservar comprovantes e apurações mensais já fechadas. Conferir a diferença entre o desconto único por vencimento e o desconto por pendência a cada virada de mês.
- Na publicação coordenada, conferir os valores já salvos, cadastrar as três regras pendentes da tabela e verificar sua vigência antes da ativação. Validar o Worker e o PWA juntos com uma conta de teste. Comparar o aviso, o extrato e o ranking antes e depois de prorrogar uma convocação vencida.
- Para desfazer apenas esta etapa, reverter o incremento sobre c248690e no PWA e no Worker. Manter as regras e os registros. Conferir as prorrogações vigentes antes de voltar à versão que priorizava o prazo de 7 de dezembro.

## Etapa FG • Checklist diário

A Central já governa os valores da FG desde 10/12/2026. A versão 1 interna coincide com a pública. O escalado recebe +1 até as 11h inclusive. Após esse horário, o substituto efetivo autorizado recebe +1 e o escalado tem um débito único de −1. A ausência ou atraso exige validação. Se o escalado confere depois do limite e antes do fechamento, recupera o valor efetivamente debitado por atraso. Sem débito anterior, o saldo desse caso é zero. O fechamento inclui todo o minuto das 23h59 de Brasília. Fins de semana, feriados nacionais, 15/08 e 08/12 são isentos.

**Conciliação de 12/12/2026.** Os 13 lançamentos conferem com os oito saldos individuais, total de +3. Há dois lançamentos V2, nove V3 e dois V4. Os dois posteriores ao início da vigência usam V4 com versão 1. Há 19 recibos e nenhum incidente registrado na consulta. O estado operacional V3 é compatível com os lançamentos V4. A versão 1 identifica a configuração da Central.

**Limpeza local.** Removida a cópia do cálculo V3 que só atendia testes. Os testes agora executam o planejador do Apps Script. Quando a regra pública falta, a tela informa a indisponibilidade e conserva o extrato. A FG rejeita um controle inconsistente ou ausente quando há versões publicadas. Na ativação conjunta, o FK exige o histórico detalhado e a versão V4 válida desde o dia de serviço da ativação em Brasília, sem multiplicar novamente o valor. Mantidos os leitores V2 e V3 e as regras históricas de crédito e débito para reprocessamentos anteriores.

**Publicação e reversão.** Programar a ativação conjunta à meia-noite de Brasília. Verificar a versão da FG nessa data, os gatilhos de recuperação, o acesso administrativo, as permissões e o extrato do FK após correção e substituição. Preservar as versões publicadas e os lançamentos. Para reverter apenas esta etapa local, retirar o incremento FG sobre 26f8ca60. Se já publicado, restaurar em conjunto as versões anteriores do PWA e dos Apps Scripts FG e FK, sem apagar dados.

## Etapa FH • Etiquetas

**Decisão de 12/12/2026.** A FH permanece operacional e sem regra de pontuação. O valor da etiqueta é monetário. Não há evento de crédito ou débito identificado para o ranking. A autenticação continua na FA. Sessão, permissões, leitura de imagem, catálogo de plantonistas, registros, histórico, resumo e recuperação permanecem na FH.

**Limpeza local.** Retirados do Apps Script da FH os trechos de checklist, arsenal, eventos, escala, ocorrências, pontuação e Qmentum, além de funções vazias e parâmetros sem uso. A política de pastas do conector conserva a proteção de Etiquetas e dos arquivos de recuperação. As rotas compartilhadas do PWA continuam encaminhando cada módulo ao seu destino. As referências no utilitário de migração da FA preservam a separação entre módulos antigos.

**Integração com a planilha.** A edição pela planilha deixa de incluir lastEditSource, campo recusado pelas regras na edição seguinte pelo PWA. A origem PLANILHA permanece no arquivo de recuperação. Nenhum dos 38 registros ativos consultados tinha esse marcador. O teste no emulador confirmou a edição posterior pelo aplicativo e a exigência do histórico.

**Antes da publicação.** Comparar o Apps Script local com o projeto publicado e verificar os gatilhos. A consulta remota do código retornou 403. O Worker público informa a FH ativa e o Firestore confirma a migração. O arquivo local do Worker passou de inativo para ativo para preservar esse estado em uma publicação futura. Conferir o destino e os vínculos antes de publicar. Para desfazer a etapa local, reverter o incremento sobre e241d5c8 sem publicar a configuração inativa. Preservar documentos, arquivos, permissões e histórico.

## Etapa FI • Central Administrativa

A FI mantém pessoas, permissões, busca, atualizações e aprovações. As fontes da FB e da FC comprovam a atividade. O Worker da FI confere o responsável e a autorização do avaliador. A Central define os mínimos e os créditos de ciência. O FK guarda o lançamento e o saldo. Buscar, abrir o painel ou atualizar um cadastro não gera pontos.

| Seção da Central | Regra a cadastrar | Valor para preservar o comportamento atual |
| --- | --- | --- |
| 8 · Ações de melhoria | fi-action-minimum | Mínimo de 2 pontos por ação de GRA, Indicadores ou NSP |
| 8 · Ações de melhoria | fi-occurrence-ack | 1 ponto por pessoa após cumprimento de todas as ações da ocorrência |
| 8 · Ações de melhoria | fi-indicator-ack | 1 ponto por pessoa, unidade, indicador e trimestre |
| 9 · Tarefas de Gestão | fi-task-minimum | Mínimo de 2 pontos por tarefa aprovada |

Os quatro campos aceitam inteiros de 1 a 1000. Preservei a exigência de crédito positivo. O aprovador continua definindo o valor final com até duas casas decimais, entre o mínimo e 1000. A ciência após cumprimento é distinta da ciência da análise inicial. O crédito depende da elegibilidade e da conclusão de todas as ações exigidas. As notas manuais de contribuições e os ajustes administrativos permanecem separados.

**Vigência.** As quatro chaves precisam de versão e histórico até a data conjunta. A FI usa o marcador centralScoringFrom publicado no documento functionalPerformanceRuntime/current pelo FK. Até a primeira consolidação com esse marcador, valem os mínimos e créditos anteriores. Depois da ativação, regra ausente ou inválida impede o respectivo lançamento. A confirmação consulta a configuração na mesma transação que grava o crédito. Reenvios não somam novamente. A regra original da aprovação continua válida para decidir se uma ação concluída permite ciência.

**Limpeza.** O Apps Script histórico de eventos perdeu trechos exclusivos de checklist, etiquetas, arsenal e pastas alheias, além de funções vazias. A busca autorizada na FI continua consultando FG, FH e FJ. O controle de pastas voltou a exibir Registros de Indicadores com uma única chave de ativação compartilhada pelos seus painéis. Não reativar o antigo produtor de eventos na FI.

**Publicação e reversão.** Conferir o projeto e os gatilhos antigos, o acesso do Worker aos documentos FK, a autorização por unidade e as versões de FB e FC. Publicar em conjunto as regras do Firestore FK, o PWA, o Worker administrativo FI e o Apps Script FK, com as quatro regras preenchidas antes do corte. Verificar os parâmetros de produção do script de implantação da FI. Não usar os valores locais desativados do Worker diretamente em produção. Para retirar somente esta etapa local, reverter o incremento sobre 61dc8044. Após ativação, preservar créditos, versões e saldos e conciliar qualquer lançamento com mínimo diferente de 2 antes de voltar ao código anterior.

## Etapa FJ · Escala e eventos

Em 12/12/2026, a leitura de `sahmt-escala-fj` confirmou a versão 1 de `fjScoringConfig/schedule-events` desde 10/12/2026. A revisão do documento é 2. A seção Escala diária da Central já configura os valores.

- Atraso desconta 1 ponto por múltiplo de 1 a 6. Ausência sugere desconto de 12 pontos. O administrador precisa confirmar e justificar o valor inteiro entre −1000 e 0. Zero encerra a revisão sem desconto. Os demais tipos de evento não pontuam nesta rotina.
- Entre 130 documentos de eventos, incluindo arquivados, os dois atrasos ativos anteriores à vigência somam −2,5 pontos. Os lançamentos de 10/11 (−0,5) e 30/11 (−2) conferem com os dois resumos individuais. Preservar o histórico sem recalcular pela regra atual.
- A transferência da FI aparece ativa e verificada na FJ. Os 80 itens da fila estavam concluídos e os oito índices prontos. Isso resolve a dúvida da etapa FI quanto à transferência dos eventos. O Checklist da FG continua independente.
- A preparação local usa 10/12/2026 como primeira data obrigatória com base na publicação observada. Se faltar a regra desde essa data, o cálculo para. Os valores continuam na Central. A consulta antiga de ausência permanece para pendências anteriores à vigência. Atrasos com desconto zero conservam a versão aplicada.
- A partir da ativação conjunta, o FK valida data de serviço, versão da regra, versão do evento e valor dos débitos. Usa o total já calculado uma única vez. O Worker registra a data do lançamento no servidor.

### Limpeza e verificação da FJ

O conector local do Apps Script ficou restrito aos recursos da escala e dos eventos. Foram removidos resíduos de Checklist, arsenal, etiquetas, catálogo, argumentos ociosos e o campo de edição incompatível com as regras do aplicativo. A origem PLANILHA continua no arquivo de auditoria. Foram mantidos sincronização, férias, fila de projeção, arquivamento e recuperação.

O endpoint público de saúde da Cloudflare indicou FJ ativa. O arquivo local do Worker passou a refletir esse estado para evitar desativação em publicação futura. A resposta pública não comprova a configuração completa da conta. A consulta ao Apps Script retornou 403 e a API de Cloud Functions estava desativada (403). Não foi possível comparar a versão remota do script nem inventariar funções por essa API. Nenhuma API foi ativada e nenhuma alteração foi publicada.

Passaram 181 testes locais e 17 testes no emulador do Firestore. A compilação do PWA e a simulação de publicação do Worker também passaram.

### Antes da publicação conjunta

1. Conferir o código publicado e os gatilhos do Apps Script, inclusive a leitura a cada cinco minutos. Verificar na Cloudflare as variáveis, a projeção por minuto e a recuperação por hora.
2. Em homologação, conferir uma ausência com justificativa e uma com valor zero, editar um atraso pela planilha e pelo aplicativo, cancelar e reenviar. Comparar fila, extrato FJ e total FK por pessoa. Confirmar que o histórico fracionário permanece intacto.
3. Para desfazer apenas esta etapa local, aplicar o patch FJ em sentido inverso sobre a revisão correspondente. A base anterior é `114850bb`. Antes de publicar qualquer reversão, conferir o estado ativo do Worker, pois a base anterior contém a opção desligada. Preservar os dados e as versões da Central.

## Etapa FK · Pontuação sob demanda

**Publicação antecipada em 12/12/2026.** A V3.205 já executa a FK sob demanda. A integração da Central permanece local. A versão preparada verifica a data de vigência usada na última checagem para reconhecer também a correção ou retirada dessa data.

### Consumo observado

O Cloud Monitoring registrou 44.157 leituras de documentos em `sahmt-funcional-fk` no dia civil de 11/12 em Brasília. Foram 41.665 por consulta, 1.772 buscas diretas e 720 buscas sem resultado. Essa janela de medição não representa necessariamente o ciclo da cota. A métrica agregada não permite separar as telas, os trabalhos de integração e as auditorias. A auditoria de 12/12 também fez leituras antes de passar exclusivamente aos testes locais. Evitar varreduras reais para testar as próximas etapas.

A publicação consultada em 12/12 às 02h de Brasília continha 51 resumos vigentes, com 28 efetivos, 18 residentes e 5 substitutos. Os percentuais dos efetivos conferiam. Dois resumos de outro lote foram preservados e ficam fora do ranking vigente. Foram encontrados 20 documentos de regra, 45 totais de contribuição e 620 lançamentos de contribuição. Esses números descrevem o volume armazenado, sem atribuir as consultas a um consumidor específico.

### Funcionamento da FK e preparação da Central

- Removidos os acionamentos de dois em dois minutos e o diário das 02h. A configuração anterior previa 719 verificações e uma recuperação por dia. A nova prevê zero execuções agendadas para consolidar a FK. Os eventos continuam sendo registrados nas respectivas origens.
- Abrir um grupo do ranking ou o desempenho de um efetivo solicita uma verificação autorizada. O Apps Script compartilha o resultado por até duas horas sob bloqueio do proprietário. Não há execução pelo simples vencimento do prazo. A troca de mês ou de vigência da Central antecipa a verificação no próximo acesso. Durante a janela, novos pontos das origens podem aguardar a próxima consulta elegível.
- Sem publicação inicial ou após 24 horas sem publicação, o próximo uso solicita uma consolidação completa. Em caso de falha, a tentativa comum aguarda dez minutos e outro acesso. A atualização administrativa continua protegida e tem intervalo próprio de 50 minutos. Um extrato individual aberto pelo ranking consulta o lote publicado.
- A tela deixou de recarregar a cada dois minutos. O botão **Recarregar lista** consulta o grupo escolhido. Mantém-se a escuta do resumo individual enquanto o painel está aberto. Autenticação, consulta de regras, alterações, extratos e outros serviços ainda podem consumir leituras.
- O cache de até 15 minutos separa os grupos e os lotes. A autorização é refeita por solicitação. Regras e totais recebem alterações por data de atualização, com um minuto de sobreposição. A estratégia pressupõe registros atualizados com data e sem exclusão física. Em caso de correção externa com data antiga, aguardar a expiração ou invalidar o cache. Sem cache, a leitura completa continua disponível.
- As pastas de contribuições da FI passaram a carregar uma de cada vez. A próxima página depende de **Carregar mais**. O total de pendências da pasta pode ser parcial até a última página.
- Limpeza adicional restrita à ramificação de integração. Removidos o agendamento antigo, o controle de leituras sem consumidores do Worker anterior, a função que lia todos os totais sem uso e o par alternativo de configuração e regras sem referência ativa. Permanecem `firebase.fk.json`, `firestore.fk.rules` e os índices da FK.

### Validação e publicação

Passaram 190 testes locais e 3 no emulador do Firestore. Em uma simulação, 100 acessos seguidos resultaram em uma única checagem das origens. Isso não equivale a uma única leitura do Firestore. A compilação e a simulação de publicação do Worker passaram. A economia real depende do uso após a publicação.

1. A implantação 82 do Apps Script foi conferida diretamente, superando a falha inicial de acesso. O Worker atende 100% do tráfego com a agenda vazia. Preservar esses ajustes.
2. Preservar o bloqueio de gravação das contas de demonstração presente nas regras publicadas. A versão local da Central tem diferenças de validação e leitura. Conciliar as regras antes de qualquer publicação do Firebase. Esta otimização de leitura não requer publicar regras nem alterar índices.
3. Antes da virada, cadastrar e validar as 13 regras pendentes de FE (6), FF (3) e FI (4). Manter o histórico de FB, FC, FG e FJ. A leitura do marcador de produção não mostrou a ativação conjunta.
4. Publicar em conjunto Apps Script, Worker e PWA. Confirmar lista vazia de agendamentos na Cloudflare e atualização dos clientes antigos. Simular usuários simultâneos, uma alteração realista, uma origem indisponível e um período sem uso. Conferir o horário do lote, os três grupos e os extratos. No corte da Central, abrir o ranking com acesso autorizado para iniciar a primeira consolidação e confirmar o marcador.
5. Comparar o Cloud Monitoring em janelas equivalentes. Se houver picos, correlacionar horários com acessos da FI, auditorias e integrações. Não presumir que todas as leituras pertencem ao agendador da FK.
6. A base para a integração é a V3.205, revisão f4a52a18. Usar o pacote consolidado e preservar a FK sob demanda em uma reversão. Não reaplicar os patches anteriores.

## Critérios para a mudança conjunta

1. **Inventariar.** Para cada atividade, listar gravações, consultas, regras, correções, filas e consumidores antigos. Identificar os módulos que apenas exibem dados. Conservar o histórico e os identificadores de crédito.
2. **Comparar.** Simular as mesmas entradas nos dois caminhos sem gravar dois saldos. Conferir por pessoa, atividade, edição e data. Incluir zero, tentativas, concorrência, duplicação, estornos e versões históricas. Registrar a causa e a aprovação de cada mudança de saldo esperada.
3. **Preparar.** Confirmar versões e cópias recuperáveis do PWA, Workers, Apps Script, configuração de implantação e regras do Firestore. Preservar a proteção adicional de contas de demonstração ao preparar firestore.fk.rules. Ensaiar em homologação. As regras da Central precisam estar salvas antes da data escolhida.
4. **Coordenar.** A implementação local usa o campo opcional centralScoringFrom da configuração privada FK_DEPLOYMENT_CONFIG. É um instante UTC em formato ISO com milissegundos. A ausência do campo conserva a consolidação anterior. A preparação cobre duas regras HTML da FB, seis regras individuais da FC e seis regras de participação, histórico e documentos revistas na etapa FE. A FF acrescenta três regras novas e exige os dois padrões já salvos para as convocações. A FI acrescenta quatro regras de aprovação e ciência. Estender e testar o mesmo limite temporal nas próximas instâncias antes de escolher a data conjunta. Não inserir valores de pontuação nessa configuração.
5. **Validar.** A partir do corte, o FK exige uma referência FB confirmada desde a virada, histórico coerente das regras e totais conciliados. Evidência insuficiente impede a gravação do novo consolidado inteiro e mantém a publicação anterior. Planejar a primeira atualização da FB logo após o corte. Verificar os extratos e o ranking de cada grupo antes de desativar os produtores antigos.
6. **Reverter.** Se a conferência falhar, suspender a publicação, restaurar a configuração anterior preservando as outras chaves e voltar às versões conferidas. A próxima consulta autorizada ao ranking verifica a mudança de vigência. Reconciliar o saldo pelo identificador original antes de retomar. Não apagar a história das regras nem reenviar créditos já registrados.

## Verificações reproduzíveis

Na raiz do repositório SAHMT, os comandos abaixo usam dados de teste. Os comandos do emulador requerem Java. Aplicar SAHMT_FIRESTORE_RULES_FILE apenas ao teste QMENTUM que exige a versão FC.

```sh
node --test tests/fa-entry-only.test.js tests/evaluation-fb-delivery.test.js tests/connection-main.test.js tests/fg-scoring-center.test.js tests/fj-scoring-center.test.js tests/fj-performance.test.js
node --test tests/management-reentry.browser.test.js tests/management-session.browser.test.js tests/fa-fb-return.browser.test.js tests/management-sync-header.browser.test.js
node --test tests/fb-cleanup.test.js tests/functional-team-overview.test.js tests/functional-score-changes.test.js tests/functional-activity-ranking.test.js tests/functional-performance-details.test.js
node --test tests/functional-scoring-center.browser.test.js tests/functional-score-topics.browser.test.js tests/functional-total-performance.browser.test.js
npm run test:sahmt-performance
npm run test:fd-rules
npm run test:fe-performance
npm run test:fe-performance-rules
npm run test:communication
npm run test:communication-rules
node --test tests/communication-history-integration.test.js tests/communication-obligation-banner.browser.test.js tests/communication-folder-policy.test.js tests/communication-isolation.test.js
npm run test:survey-session-browser
npm run test:year-end-rules
node --test tests/functional-score-changes.test.js tests/communication-obligation-service.test.js tests/communication-activity-source.test.js tests/vacations-2027.test.js tests/vacations-2027.workerd.test.js
node --test tests/operational-folder-publication.test.js tests/operational-folder-navigation.test.js tests/app-updates.browser.test.js tests/strategic-indicators.browser.test.js tests/rop-indicators.browser.test.js
node --test tests/fc-performance-data.test.js tests/fc-performance-jobs.test.js tests/fc-integration-isolation.test.js tests/fc-home-navigation.browser.test.js
npx firebase emulators:exec --only firestore --project demo-sahmt-fc-modules "node --test --test-concurrency=1 tests/fc-occurrence.rules.test.js tests/fc-performance.rules.test.js tests/fc-source-retirement.rules.test.js"
npx firebase emulators:exec --only firestore --project demo-sahmt-fk-contributions "node --test tests/functional-contribution.rules.test.js"
```

Os testes em navegador dependem do ambiente do projeto. Para repetir a verificação completa, executar também as suítes test:domain, test:google-project-auth e test:html-training. Um resultado local positivo não confirma a execução do acionador remoto nem a equivalência de saldos reais.
