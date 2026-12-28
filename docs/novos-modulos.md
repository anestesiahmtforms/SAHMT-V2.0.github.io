# Como pedir um novo módulo ao Codex

Para criar um módulo, abra a pasta do projeto SAHMT no Codex e descreva a atividade em português. Inclua o caminho no menu, o público, quem gerencia a atividade e o que deve acontecer quando o usuário a conclui. Se houver pontos, informe a condição, o valor e a frequência máxima.

## Pedido que pode ser reutilizado

> Crie o módulo [nome] em [caminho do menu]. A equipe [ação permitida]. A administração [ação permitida]. A atividade [não pontua ou vale X por evento, limitado a Y]. Mostre o resultado em [local]. Aplique as instruções de AGENTS.md e docs/novos-modulos.md. Reutilize o catálogo do PWA, valide as permissões no servidor e faça leituras sob demanda. Teste a tela no celular, a integração e a reversão. Deixe como rascunho até a liberação prevista no pedido.

## Padrão dos novos módulos e banners

Use a identidade de Governança e Operação da V3.337 em todo módulo novo do SAHMT e em cada novo banner, inclusive nas telas existentes. Preserve a centralização e os espaçamentos adaptáveis da V3.296. O gerador `npm run module:new` já cria o diálogo com título e retorno à Home. Se a entrada vier de outra pasta, ajuste o retorno à pasta de origem.

- Separe o título do conteúdo em um cartão azul e verde com texto branco centralizado. Mantenha a descrição legível e evite repetir o nome do módulo acima do título.
- Use `.sahmt-menu-button` nos cartões de navegação. Em telas fora do catálogo, use `governanceIcon` de `src/governance-icons.js` antes do texto. Em módulos do catálogo, crie os elementos com `createElement` e use `textContent`, como no rascunho gerado. Preserve as cores de situação, os avisos e os controles de ativação. Os comandos de salvar, confirmar ou excluir mantêm o estilo próprio de cada ação.
- Reutilize `src/styles.css`, `src/governance-palette.css` e `src/governance-theme.css`, já carregados no app. Em telas com estrutura própria, aplique os mesmos estilos compartilhados ao cabeçalho, aos cartões, aos ícones e ao retorno.

O exemplo abaixo serve para um banner aberto dentro de uma tela.

```html
<dialog class="sahmt-banner" aria-labelledby="titulo-pesquisas">
  <h2 id="titulo-pesquisas">Pesquisas da equipe</h2>
  <div class="sahmt-banner-body">
    <button class="sahmt-menu-button" type="button">Consultar resultados</button>
    <button class="sahmt-menu-button" type="button">Ver plano de ação</button>
  </div>
  <footer>
    <form method="dialog"><button class="secondary-button">Voltar</button></form>
  </footer>
</dialog>
```

- Abra com `showModal()`, atribua um identificador único ao título e mantenha a navegação do módulo. Quando houver retorno, use **Voltar** centralizado no rodapé. Se voltar exigir mudança de rota, use o manipulador da tela. Preserve as regras de conclusão dos avisos obrigatórios.
- Deixe a altura acompanhar o conteúdo. Centralize o banner nos dois eixos e o título na horizontal. Reserve a rolagem ao corpo, mantendo o cabeçalho e o rodapé visíveis. Permita a quebra de textos longos.
- Use `--banner-inset` nas margens internas, `--banner-menu-gap` entre botões de menu, `--banner-gap` entre as seções e `--banner-control-gap` entre controles relacionados. Para formulários, agrupe os campos em `.sahmt-banner-controls`. Mantenha cada chave Ativar/Desativar junto ao botão correspondente.
- Valide com uma opção, várias opções, textos longos e conteúdo que exija rolagem. Confira celular em pé e deitado e computador. O teste do modelo é `node --test tests/banner-layout.browser.test.js`.

## Seleção de ano

Em consultas, cadastros e importações, apresente o rótulo centralizado acima do ano, com **Ano anterior** à esquerda e **Ano seguinte** à direita. O campo central continua permitindo escolha direta. Mantenha campos de data completa, mês e ano fixo em seus formatos próprios.

O contexto de `mount` fornece `attachYearPicker`. Nas telas fora do catálogo, importe a mesma função de `src/year-picker.js`. Envolva o controle em um `label` com o nome do campo e chame a função após inserir o conteúdo. Por exemplo, com os anos fornecidos pela tela, use um `select` com uma opção por ano permitido.

```js
const label = document.createElement('label');
const year = document.createElement('select');
label.append('Ano', year);
for (const value of anosPermitidos) year.add(new Option(String(value), String(value)));
panel.append(label);
attachYearPicker(year, {startCurrent: true});
```

Ao abrir, use o ano atual de São Paulo quando permitido. Para campos livres novos, passe `startCurrent: true` antes da primeira leitura. Se a tela usa o período para carregar dados, inicialize o estado com o mesmo ano. Em uma edição, um período já escolhido, uma campanha ou uma importação, preserve o ano explícito e sincronize o controle sem `startCurrent`. O componente destaca em vermelho os demais anos e mostra **Data passada** ou **Data futura** com o ano atual para conferência. O aviso desaparece ao voltar ao ano atual. Um campo ainda pendente de confirmação mostra o ano atual como referência e permanece vazio.

Se a tela aceitar digitação, use `input type="number"` com mínimo e máximo. Preserve a seleção inicial, inclusive quando vazia, as opções autorizadas, os bloqueios de campanha e a confirmação de rascunhos. Ao mudar o valor ou o bloqueio por código, reaplique `attachYearPicker` para sincronizar as setas. Trate a mudança em um único evento `change`. As setas não devem salvar, enviar formulários ou confirmar importações. Confira o teste `node --test tests/year-picker.browser.test.js`.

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

## Cores de atividades pontuadas

Nos cartões de atividades e suas pastas, use `data-progress-color` com `red` antes da primeira participação, `yellow` quando houver início e pendências e `green` após a conclusão. Para agrupar os cartões use `combinedProgress` de `src/activity-colors.js`. Uma pasta com três concluídos e um sem início fica amarela. Preserve os critérios de cada atividade e o perfil efetivo da sessão. Pontos recebidos, publicação e acesso ao conteúdo não comprovam conclusão. Na gestão use o encerramento previsto no próprio fluxo.

O interruptor de acesso continua com o estado da pasta. Uma troca de acesso não altera os registros de participação. Reutilize a situação disponível na tela, sem iniciar leitura de pasta desativada. Para cartões sem situação disponível, não presuma conclusão. Mantenha os atalhos de consulta, ferramentas administrativas e os avisos de segurança com os estilos próprios.

## Convites da ANE

Ao confirmar pelo serviço do módulo que uma atividade está liberada e pendente para a pessoa da sessão, defina no botão de abertura `data-ane-pending` com o título e `data-ane-key` com uma chave estável da atividade e do período. Use o mesmo identificador da Comunicação quando houver uma convocação equivalente. Remova os atributos ao concluir, encerrar, trocar o perfil, entrar em modo de consulta ou perder a confirmação. Não marque botões de envio, ciência, pontuação ou publicação. O convite abre a tela e deixa a realização com o participante.

O aviso de participação funciona sem convocação. Prazos obrigatórios, bloqueios e consequências de pontuação continuam sob as regras próprias da Central. A cor da pasta, isoladamente, não indica se a pessoa pode responder.

Os resumos de Dicas usam apenas o acesso atual. Não inclua dados de pessoas ou registros no pedido remoto, limitado a tema e tipo de orientação. Teste uma pendência aberta, uma atividade fechada, uma concluída, troca de usuário e perda de acesso durante a consulta.
