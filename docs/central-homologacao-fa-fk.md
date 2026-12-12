# Central de Pontuação • Homologação local de FA a FK

**12/12/2026 · Base V3.205 · Sem publicação nesta etapa**

## Resultado

A integração acumulada preserva a FK sob demanda e os dois controles versionados de Checklist e Escala. A tela da Central identifica cadastros ausentes ou incompletos entre as 23 regras gerais da FK usando a consulta que já existia. A contagem inclui 2 regras da FB, 6 da FC, 6 da FE, 5 da FF e 4 da FI. Os dois padrões de convocação já existentes fazem parte das 5 da FF. A contagem não certifica a vigência nem substitui a conciliação.

Foram aprovados 271 testes locais e 4 testes no emulador Firestore. A validação da tela foi repetida após a inclusão da lista de pendências. As compilações independentes e a verificação de execução da FA passaram. A simulação do Worker da FK foi feita sem publicação.

| Cenário com dados simulados | Resultado |
|---|---|
| Remover cada uma das 13 chaves novas individualmente | Bloqueio antes de gravar qualquer saldo |
| Importar as 13 regras com uma inválida em lote no emulador | Nenhuma gravação parcial |
| Cadastrar o lote válido e repetir | Cadastro preservado e segunda criação recusada |
| Regras existentes | A regra de exemplo da FB manteve o conteúdo e a versão |
| Efetivos, residentes e substitutos | Soma dos lançamentos do extrato igual ao resumo por participante |
| Perfil com vínculo ambíguo | Excluído do ranking simulado |
| Conta de demonstração com identidade administrativa simulada | Escrita bloqueada no emulador |
| Alteração da data de vigência e reversão | Próxima consulta revalida a configuração |
| Regra com zero permitido | A tela distingue zero cadastrado de campo ausente |

## Limites e liberação

Os valores foram usados em dados fictícios. Nenhum valor, saldo, regra remota ou gatilho de produção foi alterado. Os resultados não comprovam os saldos reais nem a comunicação entre contas remotas. O teste em lote foi realizado no emulador. A interface permite salvar cada regra individualmente.

Antes da virada, validar os valores da proposta, conferir o histórico existente, comparar as implantações remotas e as permissões, testar os três grupos com dados autorizados de homologação e comprovar a recuperação após falha de uma origem. Confirmar a referência FB após a data de corte e verificar o marcador no primeiro acesso autorizado. Não reativar agendas da FK. Conservar os métodos históricos até a validação de cada substituição.

## Uso do pacote

O patch completo parte de f4a52a18. Substitui os patches de preparação anteriores para uma instalação de teste limpa. Não combinar com o patch anterior nem reaplicar sobre a ramificação local integrada. O inventário lista as alterações por arquivo. O registro histórico e a proposta acompanham o pacote. Para o estado atual, prevalece este relatório.
