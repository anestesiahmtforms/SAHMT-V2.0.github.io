# Checklist Diário na Central de Pontuação

**Objetivo.** Publicar regras versionadas na Central, aplicá-las em FG e refletir os lançamentos em FK.

**Arquitetura.** A Central usa o canal autenticado do Checklist para editar e publicar diretamente no projeto FG. A assinatura e o registro administrativo produzem entradas no extrato em transações do FG. O FK lê o valor aplicado nas entradas versionadas.

**Tecnologia.** PWA em JavaScript, Firebase, Cloudflare Workers, Google Apps Script, testes Node.

**Especificação.** [Central de Pontuação e Checklist Diário](../specs/2026-12-09-central-de-pontuacao-checklist.md).

## Restrições

- Datas de serviço e vigência usam America/Sao_Paulo.
- O crédito compensatório é igual ao débito vigente se o próprio escalado conferir antes do fechamento.
- O agendamento recupera registros recebidos. A mera passagem do horário não cria débito sob a nova regra.
- O histórico anterior à vigência continua com o tratamento existente em cada origem.

## Implementação

- [x] Versionamento, vigência futura, rascunho, histórico, configuração do calendário e simulação.
- [x] Transporte autenticado entre Central, Worker FG e Apps Script FG.
- [x] Apuração transacional pelo Checklist e lançamento com a versão aplicada.
- [x] Registro e correção administrativa de ausência e atraso no relatório.
- [x] Recuperação horária de registros e leitura dos valores versionados no extrato, em FK e em Indicadores.
- [x] Testes FG, FK, Indicadores, interface em navegador, regras em emulador e build da PWA.

## Ativação em produção

1. Conferir em leitura os créditos e débitos configurados no FK legado. Anotar o saldo de referência e uma amostra correspondente do extrato FG e do ranking. Investigar divergências. A primeira publicação da Central deve usar os valores já conferidos e iniciar em uma data futura de São Paulo.
2. Publicar as regras de leitura do FG e os leitores de pontuação de FK e Indicadores. Os lançamentos legados devem permanecer disponíveis durante essa etapa.
3. Publicar os arquivos do Apps Script FG e o Worker do Checklist. Confirmar que a conferência ainda chega pelo mesmo endereço. Publicar a PWA.
4. Na Central, conferir a autorização de acesso, simular os valores e salvar o rascunho. A confirmação da publicação indica que a versão e seu identificador foram gravados no FG. Conferir que existe um único gatilho de recuperação por hora.
5. Na vigência, conferir a política ativa, lançar e conferir apenas registros operacionais reais e comparar o extrato e o ranking. O gatilho legado encerra sua atividade ao alcançar o primeiro dia versionado. Em caso de falha da projeção, manter os lançamentos originais e verificar a fila antes de alterar regras.
