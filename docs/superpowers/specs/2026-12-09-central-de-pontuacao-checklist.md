# Central de Pontuação e Checklist Diário

Proposta para revisão em 09/12/2026. Primeira etapa da migração das regras de pontuação do PWA.

## Escopo e abordagem

O Checklist Diário continua responsável pelos arsenais, preenchimento, conferência do preceptor, histórico e identificação do profissional em **Escalado**. A Central Administrativa passa a publicar as regras de pontuação. O serviço FG aplica essas regras e mantém o registro oficial de cada lançamento. O ranking funcional FK lê o valor registrado pelo FG.

A publicação por módulo foi escolhida para que cada grupo de regras tenha seus valores, exceções e saldos conferidos antes de entrar em vigor. A alternativa de ativar todos os módulos numa só entrega exigiria validar e reconciliar, ao mesmo tempo, todas as origens levantadas na auditoria. Nesta etapa, a Central mostra a configuração completa do Checklist Diário. Escala, Ocorrências, Indicadores, Qmentum, Pesquisas, obrigações, comprovantes, treinamentos, Gestão, Governança e contribuições ficam para as etapas seguintes.

## Configuração na Central

- Uma atividade tem identificador estável, módulo de origem, destino do ponto, descrição, estado e lista de regras. Quando um módulo integrado habilitar pontuação para uma atividade nova ou existente, seu servidor cadastra ou atualiza a mesma entrada da Central. A atividade aparece como pendente de configuração se faltar regra válida ou vínculo com o evento de origem.
- Uma versão publicada registra os gatilhos aceitos, os destinatários elegíveis, valores, limite por dia, prazos, calendário, estados e condições de revisão. Inclui data de início, responsável pela publicação e justificativa. Rascunhos podem ser editados. Versões publicadas são imutáveis e visualizáveis no histórico.
- O FG recebe, por canal autenticado, uma cópia validada das versões publicadas aplicáveis ao seu módulo. A publicação informa se a entrega ao FG foi confirmada. A vigência começa na data de serviço em São Paulo. A versão fica vinculada ao dia inteiro, inclusive em reprocessamentos após uma mudança de regra. Se a versão esperada estiver indisponível, a pontuação fica pendente e a assinatura continua disponível para processamento.
- Os controles do Checklist permitem ajustar o crédito do escalado, o crédito de substituição, o débito único, o horário do escalado, o fechamento da conferência e as isenções de calendário. A regra de compensação usa o próprio débito lançado. A publicação valida sinal, faixa, horário em São Paulo, ordem dos cortes, destinatários e coerência do conjunto. O formulário mostra exemplos calculados pelo mesmo avaliador usado no FG.
- A redação das telas da Central e de Desempenho FG usa a versão aplicável. O texto informa o que está em vigor e o que já foi publicado para uma data futura. No piloto, somente a administração de pontuação já autorizada na Central e com acesso administrativo ao Checklist pode registrar ou corrigir ausências e atrasos. O servidor verifica ambos os acessos. A trilha guarda os autores e motivos do lançamento e da correção, inclusive quando a mesma pessoa praticar os dois atos.

## Regras do Checklist

Os valores abaixo vêm do código atual e da regra informada pelo usuário. Antes da ativação, conferir os valores e exceções efetivamente configurados em produção e apresentar qualquer divergência.

| Situação validada | Resultado inicial |
|---|---|
| Escalado confere até 11h, inclusive | +1 para o próprio escalado. |
| Escalado confere após 11h e antes da meia-noite, sem débito registrado | Saldo do dia 0. |
| Escalado confere após 11h e antes da meia-noite, depois de débito por atraso | Compensação de valor igual ao débito efetivamente lançado. Saldo do dia 0. |
| Outro integrante efetivo autorizado confere | +1 para quem conferiu e −1 para o escalado. Se esse débito do Checklist já existe, aplica-se apenas o crédito que falta. |
| Pessoa autorizada de outro grupo confere | A assinatura pode ser válida. O ato gera 0 ponto. Um débito por atraso previamente confirmado continua valendo. |
| Ausência confirmada após o fechamento, com escalado identificado e sem conferência válida ou pendente de validação | −1 para o escalado na validação do registro. |
| Atraso confirmado após o horário do escalado | −1 para o escalado na validação do registro, se o dia ainda não tiver sido apurado. A conferência posterior segue as regras acima. |
| Dia isento | A conferência é registrada sem pontos. A configuração inicial preserva fins de semana, feriados nacionais previstos no aplicativo e as datas locais de 15 de agosto e 8 de dezembro. |
| Identidade, escala ou elegibilidade inconclusiva | Apuração pendente de revisão. |

O dia usa o fuso **America/Sao_Paulo**. Na configuração inicial a conferência aceita todo o último minuto, até 23h59. A primeira conferência válida do dia é a referência para a assinatura e a pontuação. O prazo e a data considerados vêm do horário e do dia do registro aceito pelo servidor. Uma assinatura pendente de validação é revisada antes de se confirmar ausência ou atraso. A apuração exige que o servidor confirme a identidade vinculada e as permissões do autor e do escalado, inclusive quando houve substituição na escala.

A primeira decisão válida de pontuação do dia, por conferência ou registro administrativo, fixa a referência do escalado a partir da escala validada para aquele dia. A decisão guarda a referência da escala consultada. Se a escala mudar e uma ação posterior apontar para outro escalado, a Administração deve verificar qual atribuição vale para aquele dia e registrar a correção. A alteração na escala, isoladamente, não troca a pessoa debitada.

### Registro de ausência ou atraso

A proposta inclui a ação **Registrar ausência ou atraso** no relatório diário do Checklist. A pessoa autorizada vê o escalado identificado pelo sistema, escolhe o motivo, informa a justificativa e confirma. O servidor valida a autorização e fixa a referência do escalado, o dia, o corte e a versão da regra. A ação registra o fato do Checklist e retorna se o débito foi lançado, dispensado ou encaminhado para revisão. O autor não escolhe quem será debitado nem o valor.

O registro é próprio do Checklist. Atrasos e faltas gerais em **Eventos da Escala** continuam sujeitos às regras da Escala. Cópias ou vínculos da mesma ocorrência devem apontar para o mesmo registro de origem. Uma data e pessoa em comum, por si só, não justificam unir dois fatos. A confirmação de ausência exige o fechamento do dia. O registro de atraso exige que o horário limite já tenha passado e que inexista conferência válida anterior. A correção de um registro validado exige autorização e justificativa e fica vinculada ao original.

O débito único pode ter mais de um fundamento. Se o atraso for corrigido após uma substituição válida, o débito continua devido pela substituição. Quando a correção remover o último fundamento, compensa-se apenas a parcela do débito que ainda estiver em vigor. Uma conferência tardia que já compensou integralmente aquele débito impede uma segunda compensação.

## Lançamentos, recuperação e histórico

- A conferência confirmada aciona a apuração imediatamente. Quando há substituição, o recibo do dia, o débito, o crédito e os saldos afetados são gravados juntos no FG. Se já houver débito válido no mesmo dia, a transação o reutiliza e grava somente o crédito pendente. Uma divergência de identidade vai para revisão.
- O registro administrativo validado aciona o débito imediatamente. A transação usa o mesmo identificador de débito do dia usado pela substituição. Repetições, concorrência e reenvios reaproveitam o resultado. Estornos usam seus próprios identificadores e apontam para o lançamento original.
- O extrato registra pessoa, dia, evento e motivo, valor, versão da regra e instante de lançamento. O FK incorpora o valor registrado pelo FG nas regras novas. Na migração, o valor de referência do histórico é o que já era exibido para cada integrante no lançamento e no ranking. Se houver divergência entre essas duas origens, ela é identificada para revisão, sem recálculo automático dos dias passados.
- O ciclo de 60 minutos reprocessa apenas assinaturas e registros administrativos existentes que ainda estejam pendentes. Um dia sem registro não gera débito no ciclo. A rotina também recupera atrasos de sincronização do ranking a partir do mesmo lançamento, com fila verificável e retomada após falha. O agendamento do PR nº 247 permanece uma entrega separada e deve ser reconciliado com essa mudança antes da ativação.
- Falha na validação ou na entrega da regra fica visível para a Administração. Registro recebido, pontuação pendente e lançamento confirmado têm estados distintos. O painel de recuperação identifica o motivo e a regra sem expor a justificativa administrativa no ranking.

## Validação antes da publicação

1. Conferir a configuração ativa de produção em leitura e comparar FG e FK com o mesmo recorte de dados. Guardar os totais e os lançamentos de referência. Fixar a data de início em São Paulo.
2. Simular os cenários da tabela sem gravar pontuação. Cobrir o limite das 11h, todo o minuto das 23h59, fins de semana e feriados, usuário sem vínculo ou permissão, registro de ausência com assinatura pendente, troca do escalado, perda da resposta do servidor e recuperação após indisponibilidade.
3. Reproduzir com dados de teste o caso informado de substituição. Confirmar +1 para quem assinou e −1 para o escalado. Repetir com o débito já existente, duas solicitações concorrentes e um reprocessamento. Verificar também correção do atraso depois de substituição, correção após compensação por conferência tardia e assinatura por outro grupo após débito confirmado. O extrato e o ranking devem refletir o mesmo valor para cada lançamento novo.
4. Confirmar que uma edição futura não altera dias anteriores e que nenhuma falta de assinatura isolada é cobrada pelo agendamento. Conferir que a publicação de uma atividade de teste aparece automaticamente na Central e que uma regra incompleta fica pendente.
5. Liberar a regra de Checklist apenas depois da publicação confirmada nos dois serviços. Em caso de divergência de apuração, pausar a aplicação de novas regras no FG, manter a fila e verificar os lançamentos já gravados antes de retomar.

## Referências no código

- `src/functional-scoring-center.js` e `src/functional-score-rules.js` para administração, permissões e histórico atuais.
- `apps-script-fg/ChecklistValidation.gs`, `PerformancePlan.gs`, `Performance.gs`, `Runtime.gs` e `ScienceWebhook.gs` para o caminho da assinatura, conferência da escala e apuração.
- `apps-script-functional/Gateway.gs` para o valor mostrado no ranking e as revisões de regras.
