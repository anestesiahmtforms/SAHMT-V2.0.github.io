# SAHMT — instruções para novos módulos no Codex

Ao receber um pedido de módulo, leia `docs/novos-modulos.md`. Use o cadastro existente e `npm run module:new -- identificador "Título"` se o módulo ainda não existir. Para outro local no menu, integre o caminho solicitado e teste o link direto. Os módulos anteriores de FA a FK mantêm seus controles próprios.

- Para todo novo banner do ecossistema, inclusive em módulos existentes, siga “Padrão dos novos banners” em `docs/novos-modulos.md`. Use a centralização e os espaçamentos da V3.296, com título centralizado, altura conforme o conteúdo, rolagem interna e Voltar centralizado no rodapé quando houver retorno. Teste no celular e no computador.
- Use o seletor de ano de Indicadores em todo novo campo de ano editável, inclusive em consultas, cadastros e importações. Inicie no ano atual e destaque os demais em vermelho com “Data passada” ou “Data futura” e o ano atual de referência. Preserve o ano de arquivos e campanhas. Siga “Seleção de ano” em `docs/novos-modulos.md`.
- Inclua sempre o controle Ativar/Desativar na própria pasta de cada nova atividade. Restrinja o controle ao administrador, oculte atividades desativadas da equipe, suspenda leituras automáticas e preserve os pontos anteriores.
- Comece desativado. Defina a pasta, o público e as ações necessárias. Proteja os dados no servidor com identidade Google verificada, perfil ativo, UID e autorização por operação. Nunca use apenas o botão oculto como controle de acesso.
- Faça leituras sob demanda. Evite consultas em repouso, agendamentos e duplicidade. Aborte requisições ao sair e ignore respostas de uma sessão anterior. Reutilize os serviços já disponíveis.
- Para atividades que pontuam, use somente a Central da FK. Registre versão e chave única do evento e preserve os saldos anteriores. Valide a exibição em Funcional e no ranking. Uma atividade sem pontuação mantém a lista de regras vazia.
- Acrescente testes do módulo e rode `npm run modules:check`, os testes relacionados e a compilação pertinente. Informe o que foi testado, o que foi publicado e como reverter. Mantenha dados pessoais e credenciais fora do Git e dos pacotes.
- Respeite a liberação indicada pelo usuário. Publicar o código do Quiz não autoriza abrir uma rodada. Somente a administração escolhe o dia e o intervalo de cada liberação.
