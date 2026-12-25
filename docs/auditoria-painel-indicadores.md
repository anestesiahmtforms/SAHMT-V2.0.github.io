# Auditoria do Painel de Indicadores

Base revisada em 25/12/2026, a2f4b450. Escopo de código, contratos, testes locais e navegação em navegador com dados de teste. Não houve republicação de análises, recalculação de créditos ou alteração de registros históricos.

## Navegação e períodos

| Grupo | Verificação e decisão |
| --- | --- |
| Qualidade Assistencial | Satisfação mantém os semestres. Cultura da Qualidade e Segurança, Política de Comunicação, Mapa de Risco e Plano de Segurança abrem o ano com um botão. Relatórios de Segurança abrem quatro trimestres. O plano existente foi preservado. |
| Gestão Administrativa | Mantido o fluxo das três pesquisas e das duas fases. |
| Indicadores Obrigatórios | A lista preserva Jejum. Entrada de dados mantém ano, mês, entrada manual e imagem. Ferramentas administrativas ficam em Registros e histórico do indicador, condicionadas ao perfil. |
| Indicadores do Planejamento Estratégico | A entrada respeita o trimestre escolhido ao voltar dos gráficos. |
| Práticas Organizacionais (ROPs) | Mantidas as áreas, medições e análises trimestrais. |

## Progresso individual

O resumo do serviço de Indicadores identifica os indicadores habilitados e as etapas publicadas no ano consultado. Cada indicador reúne as etapas dos períodos publicados. Um indicador sem publicação aparece vermelho. Um período futuro não cria outra pendência dentro de um indicador já publicado. Convites históricos conservam suas chaves. Períodos de periodicidade substituída não determinam a cor atual.

- Todos vermelhos ou nenhum início resultam em vermelho.
- Qualquer início sem conclusão integral resulta em amarelo. Três concluídos e um sem publicação mantêm a pasta amarela.
- Todos concluídos resultam em verde. Acertar as questões não substitui o compromisso pessoal nem a ciência final.
- A gestão considera o encerramento e a liberação. A visualização como participante considera o progresso individual.

## Análise e prompts

A seleção do prompt em worker-fi-control/ai-provider.js distingue trimestre, período anual ou semestral e fechamento. Em phase-prompts.js, a orientação anual exige os doze meses. O cálculo comum considera 3, 6 ou 12 meses completos com pesos iguais. Um zero entra na média, uma lacuna impede o cálculo. Três registros de 0% e nove de 100% resultam em 75%. O gráfico anual não repete os seis meses finais como se fossem o ano.

A revisão crítica em critical-review.js usa resultados, meta, comparação, problemas, hipóteses, prioridade, ação e eficácia anterior. Na Fase I, quatro perguntas com quatro opções e uma correta, 0,25 por acerto, compromisso individual e avaliação da gestão. Na Fase II, indicator-engagement.js passa medições publicadas do período, acertos agregados e síntese da participação. A orientação destaca a Ação 1, distingue propostas de execução e reserva prazo, avaliação e liberação à gestão.

## Verificação e limites

Testes locais cobrem a agregação de cores, navegação e retorno, seleção de ano, meses por trimestre, lançamento anual em ambiente isolado, gráfico, perguntas, notas, encerramento, sigilo e ciência única. Foram usados Chromium e WebKit. O teste do Mapa de Risco grava 72,5% apenas em memória. Não foram enviadas respostas reais à IA, emitidos banners ou realizadas ações com contas de participantes. A qualidade editorial de cada resposta futura da IA requer avaliação do gestor antes da publicação.

Para reverter, restaurar a versão anterior da interface e do serviço de Indicadores em conjunto. Preservar os dados de períodos anuais já inseridos e verificar suas chaves antes de reabrir seletores antigos.
