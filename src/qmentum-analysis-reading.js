// Reading support for the four questions of the institutional quality analysis.
// All observed results and action history remain in the published report.
// The text below explains the measurement and the evidence needed to interpret
// it; it never invents a case, cause, risk classification or action already taken.
import {FIELD_LABELS,getIndicator} from './qmentum-catalog.js';

// Evidence to examine in the original records, not findings from the period.
const auditFocus=Object.freeze({
 QM01:'motivos documentados da mudança de técnica, distinção entre mudanças planejadas e não planejadas e universo de procedimentos cirúrgicos',
 QM02:'registros de via aérea, distinção entre dificuldade prevista e encontrada e total de anestesias gerais',
 QM03:'registros dos casos de intoxicação, critério documentado de manejo efetivo e desfecho registrado',
 QM04:'planejamento prévio da UTI, motivo do encaminhamento e classificação da relação com o ato anestésico',
 QM05:'registros de náuseas e vômitos, janela do intraoperatório à alta anestésica e completude do acompanhamento',
 QM06:'registros de dor aguda, critério adotado e janela do intraoperatório à alta anestésica',
 QM07:'universo de pacientes diabéticos ou hiperglicêmicos, registros de aferição e critério institucional de controle efetivo',
 QM08:'registros de aferição glicêmica, critério institucional do evento e cobertura do acompanhamento perioperatório',
 QM09:'registros de temperatura, momento e método de aferição e critério documentado de hipotermia',
 QM10:'registros individuais dos eventos de parada cardiorrespiratória, janela de observação e universo cirúrgico',
 QM11:'registros de raquianestesias, acompanhamento de cefaleia e distinção entre incidência e seu complemento',
 QM12:'identificação dos eletivos elegíveis, registros de consulta pré-anestésica e reconciliação das contagens',
 QM13:'universo elegível, registros de estratificação e critério de classificação utilizado',
 QM14:'procedimentos cirúrgicos únicos, registros de eventos e distinção entre número de episódios e número de procedimentos afetados',
 QM15:'coorte elegível, seguimentos realizados e pendentes e atribuição documentada dos óbitos no intervalo de 48 horas',
 QM16:'coorte elegível, seguimentos realizados e pendentes e atribuição documentada dos óbitos no intervalo de 30 dias',
 QM17:'procedimentos elegíveis, registros de conformidade e critério de avaliação da profilaxia antimicrobiana',
 QM18:'procedimentos elegíveis, itens documentados do protocolo de cirurgia segura e critério de conformidade'
});

// Specific interpretation limits from the institutional measurement definitions.
const interpretationLimit=Object.freeze({
 QM01:'Uma mudança de técnica registrada não demonstra, isoladamente, uma falha de planejamento.',
 QM02:'A identificação de dificuldade de via aérea não demonstra, isoladamente, falha da equipe.',
 QM03:'Um mês sem casos de intoxicação não pode ser interpretado como manejo 100% efetivo.',
 QM04:'O encaminhamento à UTI, isoladamente, não permite afirmar que o evento era evitável.',
 QM05:'A comparação exige a mesma janela de observação e o mesmo critério de registro.',
 QM06:'A frequência de dor aguda não informa, isoladamente, sua intensidade ou gravidade.',
 QM07:'A proporção de pacientes com controle efetivo não equivale ao percentual de tempo em faixa glicêmica.',
 QM08:'Ausência de aferição não é evidência de ausência de hipoglicemia.',
 QM09:'A análise depende de registros comparáveis de temperatura, inclusive do momento de aferição.',
 QM10:'A taxa de parada cardiorrespiratória não esclarece, isoladamente, sua causa ou atribuição.',
 QM11:'O complemento da incidência não comprova, por si só, eficácia causal do protocolo.',
 QM12:'Sem as contagens de elegíveis e de consultas, o percentual informado não revela quantos ficaram sem consulta.',
 QM13:'A proporção depende de um universo elegível definido e do registro da estratificação.',
 QM14:'Vários episódios em um procedimento não equivalem a vários procedimentos com eventos.',
 QM15:'Taxa zero informada sem coorte e seguimento suficientes não valida ausência de óbitos atribuídos.',
 QM16:'Taxa zero informada sem coorte e seguimento suficientes não valida ausência de óbitos atribuídos.',
 QM17:'O percentual de conformidade precisa ser interpretado com o universo elegível e o critério adotado.',
 QM18:'O percentual informado não demonstra, isoladamente, a conformidade de cada item do protocolo.'
});

export function indicatorAnalysisReading(indicatorId){
 const indicator=getIndicator(indicatorId);
 if(!indicator)return [];
 const factor=indicator.numeratorLabel.toLocaleLowerCase('pt-BR');
 const population=FIELD_LABELS[indicator.denominator].toLocaleLowerCase('pt-BR');
 const calculation=indicator.rule==='complement'
  ? 'O resultado é o complemento da proporção de '+factor+' em relação a '+population+'. '
  : 'O resultado é a proporção de '+factor+' em relação a '+population+'. ';
 const direction=indicator.direction==='higher'?'Taxas mais altas correspondem à direção favorável do indicador. ':'Taxas mais baixas correspondem à direção favorável do indicador. ';
 return [
  {title:'Identificação do problema',text:calculation+direction+
   'Os resultados do período apresentados acima, quando válidos e comparáveis, permitem examinar desvio da referência, oscilação e recorrência. '+interpretationLimit[indicatorId]+' Registro incompleto, ausência de casos elegíveis e taxa zero medida não são equivalentes.'},
  {title:'Identificação das causas',text:'A taxa agregada descreve o resultado, mas não comprova suas causas. Neste indicador, as evidências para confirmar ou descartar hipóteses são: '+auditFocus[indicatorId]+'. Se esses dados não estiverem documentados na análise, a causa permanece uma hipótese a investigar.'},
  {title:'Priorização das causas',text:'O número de casos e o universo avaliado, quando informados no texto, ajudam a dimensionar o impacto; a distribuição entre os meses permite verificar recorrência. A gravidade depende de revisão documentada dos casos. Sem evidências de frequência, impacto ou gravidade de uma causa, não é possível estabelecer sua prioridade com segurança.'},
  {title:'Plano de ação',text:'Considere o resultado da verificação de eficácia acima e as lacunas de documentação identificadas. A evidência de acompanhamento deve estar vinculada aos registros de '+factor+' e ao universo elegível. Um plano avaliável associa a causa investigada a uma medida verificável, com responsável, prazo, registro da execução e nova medição comparável.'}
 ];
}
