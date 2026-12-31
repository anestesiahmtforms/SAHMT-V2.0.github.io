# Monitoramento FL

O Worker sahmt-fl-monitoramento consolida a cada 15 minutos os contadores do app e mantém o relatório diário das 00h52 de Brasília por 32 dias. O Durable Object retém intervalos de cinco minutos por oito dias. O agendamento usa UTC e o ciclo de cota segue o horário do Pacífico, inclusive no horário de verão.

O aplicativo transmite apenas contagens agregadas por projeto, sem caminhos, conteúdo de consultas, nomes, identificadores de pessoas ou tokens nesse envio. As contagens do navegador são aproximadas e não autenticadas. Não representam toda a atividade dos servidores, dos listeners, de versões antigas do app ou de clientes desconectados. Chamadas de serviço e documentos retornados são grandezas distintas. Uma consulta vazia é contada como uma unidade. O painel separa as amostras dos totais oficiais e indica o instante observado. As previsões extrapolam o ritmo da última hora e não asseguram disponibilidade.

No menu da ANE na Home, Relatório FL exige sessão FA do administrador e App Check. A consulta usa o perfil ativo em FA para conferir a autorização. O endereço de política retorna somente níveis temporários. O aplicativo permanece independente da entrega de telemetria. Ele agrupa leituras equivalentes no mesmo turno de JavaScript e amplia a busca de duplicatas sob pressão. No FF, apenas a repetição de eventos de retorno ao primeiro plano é espaçada, respeitando os vencimentos. Abertura, atualização explícita, confirmação e push mantêm os fluxos próprios. O FL não executa mudanças arbitrárias de código.

## Operação local

Com a sessão administrativa autorizada no dispositivo original, use `node scripts/fl-report.mjs --sync` para atualizar os totais de Cloud Monitoring. A credencial local do relatório é protegida por DPAPI. A sincronização transmite apenas os totais numéricos e horários ao FL. O Google recusou o acesso direto da conta de serviço sem faturamento. Essa conta foi desativada e as permissões removidas. Não copie sessões do Firebase para o Worker. Com o aparelho desligado o relatório se baseia nas amostras recebidas e nos últimos dados oficiais válidos do ciclo. Para ler o relatório atual, use `node scripts/fl-report.mjs`. Para o histórico acrescente a data no formato AAAA-MM-DD.

## Verificação e reversão

Execute `node --test tests/fl-audit.test.js tests/fl-ane.browser.test.js`, `npm run modules:check` e `npm run build`. Verifique o acesso anônimo negado no relatório, a data no painel e a atualização agendada. Para reverter, reverta o commit de integração do app e aguarde a publicação verificada. Suspenda o Cron Trigger exclusivo do FL se necessário. Preserve os relatórios privados e não altere os Workers de FA a FK.
