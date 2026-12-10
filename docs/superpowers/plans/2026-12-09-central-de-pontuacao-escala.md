# Central de Pontuação da Escala Diária

A data da ocorrência em São Paulo determina a versão usada. Mantenha os valores de produção na primeira versão. Use 1 de débito por múltiplo de atraso e 12 como sugestão de débito na revisão de ausência.

## Implementação e verificação

1. Guardar rascunho e versões na Escala. Permitir apenas à administração de pontuação salvar ou acrescentar versões. Testar vigência futura e tentativas de alterar a primeira publicação.
2. Usar a versão da data do evento no cálculo da Escala. Gravar a diferença no saldo e a versão na entrada do evento. Auditar decisões e correções sem enviar justificativas ao ranking.
3. Solicitar apuração após gravação do evento ou revisão. Confirmar no servidor que a sessão corresponde ao autor da entrada na fila. Separar o agendamento de recuperação de pontos da frequência usada para projetar eventos na escala.
4. Fazer o ranking usar o valor apurado nos eventos versionados. Preservar o leitor legado para eventos anteriores à primeira vigência. Testar atraso legado de −0,5, ajuste por regra nova e falta revisada.
5. Testar compartilhamento da sessão FJ entre a Central e a revisão de ausências, além dos fluxos de rascunho, simulação e publicação. Conferir a compilação da PWA e as permissões no emulador.

## Implantação

Comparar as regras e os saldos vigentes antes de ativar a versão. Atualizar as permissões do Firestore FJ e o leitor FK. Publicar o Worker FJ preservando as variáveis e segredos existentes. Configurar a recuperação na hora cheia e confirmar que a projeção operacional continua funcionando. Publicar a PWA e testar a simulação com os valores atuais. A primeira configuração deve ter vigência futura em São Paulo. Usar somente os serviços existentes e manter o faturamento desativado.
