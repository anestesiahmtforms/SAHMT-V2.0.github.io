# Como pedir um novo módulo ao Codex

Para criar um módulo, abra a pasta do projeto SAHMT no Codex e descreva a atividade em português. Inclua o caminho no menu, o público, quem gerencia a atividade e o que deve acontecer quando o usuário a conclui. Se houver pontos, informe a condição, o valor e a frequência máxima.

## Pedido que pode ser reutilizado

> Crie o módulo [nome] em [caminho do menu]. A equipe [ação permitida]. A administração [ação permitida]. A atividade [não pontua ou vale X por evento, limitado a Y]. Mostre o resultado em [local]. Aplique as instruções de AGENTS.md e docs/novos-modulos.md. Reutilize o catálogo do PWA, valide as permissões no servidor e faça leituras sob demanda. Teste a tela no celular, a integração e a reversão. Deixe como rascunho até a liberação prevista no pedido.

## Controle direto de novas atividades

Toda atividade nova deve ter uma pasta própria cadastrada e um controle Ativar/Desativar na linha do botão. Verde significa ativa e vermelho significa desativada. Apenas o administrador pode usar o controle. O cartão da Home usa o controle do catálogo. Nos banners, use `activityButton(chave, botão)` para atividades filhas e cadastre o caminho no catálogo de pastas operacionais. Valide no servidor a pasta correspondente a cada operação. Publique também o catálogo do serviço que grava as mudanças de estado.

A equipe só vê as atividades ativas. O administrador pode revisar a pasta desativada por iniciativa própria. Suspenda leituras automáticas, preserve os pontos e teste os dois perfis sem alterar pastas reais.

## O que o projeto já prepara

- O comando `npm run module:new -- biblioteca "Biblioteca"` cria `src/modules/biblioteca/module.json` e `index.js`. O identificador é único, em minúsculas e sem acentos. O gerador recusa a sobrescrita.
- O manifesto começa com `enabled: false`, `access: "admin"`, pasta pendente e listas vazias de ações e de pontuação. O Vite só inclui módulos habilitados na compilação da FA. A verificação da FB impede que o módulo seja carregado dentro da sessão errada.
- Defina `folder` com uma chave de `src/operational-folders.js`. A opção `members` permite a entrada de usuários ativos e verificados. Os privilégios de cada operação são validados novamente no servidor. O padrão `home` cria o cartão e o link `#/modulo/<id>`. Um local especial, como o menu clínico na FB, precisa de um ponto de entrada e teste próprios.
- Exporte `mount(panel, {signal, isCurrent, request})`. Use `textContent` para dados variáveis. Registre eventos com `{signal}`, confira `isCurrent()` após cada espera e devolva uma função de encerramento quando necessário. A tela recebe somente as ações declaradas. Chamadas idênticas simultâneas são agrupadas. O projeto cancela solicitações ao ocultar a tela e ao sair.
- Para integrar dados, crie `src/module-adapters/<id>.js` com `request(action, input, {uid, signal, isCurrent})`. Revise o contrato no mapa `reviewedAdapters` de `scripts/lib/module-catalog.js` e confirme que pasta, público, ações e regras coincidem. O serviço deve conferir identidade, acesso, situação das pastas e escopo de cada ação. Use os serviços existentes de FA a FK quando aplicáveis.
- Se houver pontuação, declare apenas os identificadores em `scoreRules`. Cadastre e confira a regra na Central, preserve a revisão aplicada e registre o crédito e o total na mesma transação com chave única. Inclua o cartão no desempenho individual e no ranking. Valide a vigência e o histórico. O catálogo não cria saldos nem concede acesso.
- Crie `tests/modules/<id>.test.js`, remova a marca de rascunho ao concluir a implementação e execute `npm run modules:check`. O fluxo do GitHub repete a validação antes da publicação. Os testes devem cobrir o conteúdo real, a duplicidade, as recusas, o funcionamento no celular e os serviços afetados. A análise estática detecta erros comuns e precisa ser acompanhada de revisão do servidor.
- Para desativar uma tela, volte a `enabled: false` e publique. Desative separadamente a operação no serviço quando necessário. Preserve recibos, versões e saldos. O catálogo atende novas entradas. Os módulos anteriores continuam com suas rotas e permissões.

## Primeiro módulo integrado

O Quiz de Conhecimentos usa a entrada em Educação Continuada na FB. Ele abre o editor autenticado na FA, envia as operações à FI e registra os créditos na FK. O participante só recebe a pergunta no banner da entrada principal. O controle de publicação da pergunta é independente da publicação do código. Consulte [o guia do Quiz](quiz-de-conhecimentos.md).
