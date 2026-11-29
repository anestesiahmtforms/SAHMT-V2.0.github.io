import {brazilianPresentations} from './neuraxial-brazilian-presentations.js';

const asra = {
  title: 'ASRA · 5ª edição (2025)',
  url: 'https://doi.org/10.1136/rapm-2024-105766'
};
const esaic = {
  title: 'ESAIC/ESRA · Diretriz de 2022',
  url: 'https://esaic.org/guideline/regional-anaesthesia-in-patients-on-antithrombotic-drugs/'
};
const sba = {
  title: 'SBA · Diretriz de 2020',
  url: 'https://www.sbahq.org/wp-content/uploads/2024/03/Atualizacao-na-diretriz-da-anestesia-regional-em-uso-de-anticoagulantesSBA-2020.pdf'
};
const orgaran = {
  title: 'Orgaran · Informação do produto (CBG-MEB)',
  url: 'https://db.cbg-meb.nl/smpc/h15006_smpc.pdf'
};

function medication(name, aliases, intervals, note, source = asra) {
  return {
    name, aliases, note,
    presentations: brazilianPresentations[name] ?? [],
    scenarios: intervals.map(([condition, interval, reference = source]) => ({condition, interval, reference}))
  };
}

const clcr = 'mL/min';
const doacNote = 'Confirme a indicação e o esquema. Dose reduzida por idade, peso ou função renal pode corresponder a tratamento, e não a baixa dose de profilaxia. Se houver cateter, consulte as recomendações específicas de retirada e reinício.';
const lmwh = (name, aliases, low = 'Dose baixa', high = 'Dose alta') => medication(name, [...aliases, 'HBPM'], [
  [low + ' · ClCr ≥ 30 ' + clcr, 'Pelo menos 12 h'],
  [high + ' · ClCr ≥ 30 ' + clcr, 'Pelo menos 24 h'],
  ['Dose baixa · ClCr < 30 ' + clcr, 'Pelo menos 24 h com a dose mantida', esaic],
  ['Dose alta · ClCr < 30 ' + clcr, 'Pelo menos 48 h com a dose mantida', esaic]
], 'Confirme o regime de HBPM na diretriz. Na insuficiência renal grave, a ESAIC/ESRA orienta ajuste da dose ou ampliação do intervalo. Em uso por mais de 4 dias, verifique a contagem de plaquetas.');

const vka = (name, aliases, time, source) => medication(name, aliases, [
  ['Punção com RNI na faixa normal do laboratório', time]
], 'Confirme o RNI antes da punção. A retirada de cateter tem critérios próprios.', source);

const plateletNote = 'Em paciente com stent coronariano, avalie o risco trombótico de interromper o antiagregante com a equipe responsável.';
const platelet = (name, aliases, time, source = asra) => medication(name, aliases, [
  ['Entre a última dose e a punção', time]
], plateletNote, source);

const gpInhibitor = (name, alias, time) => medication(name, [alias], [
  ['Tempo esperado para recuperação da função plaquetária', time]
], 'Adie a punção até confirmar a recuperação da função plaquetária. O tempo é uma estimativa, especialmente se houver associação com outros antiagregantes.');

const nsaid = name => medication(name, [], [
  ['AINE em uso isolado', 'Sem intervalo de suspensão específico para a punção']
], 'Avalie coagulopatia e a combinação com outros fármacos que alteram a hemostasia.');

const lytic = (name, aliases = []) => medication(name, aliases, [
  ['Após uso de trombolítico ou fibrinolítico', 'Evitar a punção por pelo menos 48 h']
], 'Após o intervalo, confirme a normalização da coagulação, incluindo o fibrinogênio.');

const thrombinInhibitor = (name, aliases = []) => medication(name, aliases, [
  ['Durante o tratamento parenteral', 'Evitar técnica neuraxial']
], 'A diretriz não estabelece um intervalo fixo pré-punção para essa situação.');

export const neuraxialMedications = [
  medication('Rivaroxabana', ['Xarelto'], [
    ['Dose baixa · ClCr ≥ 30 ' + clcr, 'Pelo menos 24 h'],
    ['Dose baixa · ClCr de 15 a 29 ' + clcr, 'Pelo menos 30 h'],
    ['Dose alta', 'Pelo menos 72 h']
  ], doacNote + ' Em insuficiência renal avançada ou intervalo menor, consulte a avaliação laboratorial específica.'),
  medication('Apixabana', ['Eliquis'], [
    ['Dose baixa, conforme a indicação', 'Pelo menos 36 h'],
    ['Dose alta, incluindo regimes terapêuticos com redução de dose', 'Pelo menos 72 h']
  ], doacNote),
  medication('Edoxabana', ['Lixiana'], [
    ['Dose alta, conforme a indicação', 'Pelo menos 72 h']
  ], doacNote + ' A regra ASRA exibida é de dose alta. Se o regime for de baixa dose ou houver insuficiência renal grave, consulte a diretriz específica.'),
  medication('Dabigatrana', ['Pradaxa'], [
    ['Dose baixa · ClCr ≥ 30 ' + clcr, 'Pelo menos 48 h'],
    ['Dose alta · ClCr ≥ 50 ' + clcr, 'Pelo menos 72 h'],
    ['Dose alta · ClCr de 30 a 49 ' + clcr, 'Pelo menos 120 h (5 dias)'],
    ['Qualquer dose · ClCr < 30 ' + clcr, 'Evitar a punção, salvo nível plasmático específico < 30 ng/mL e avaliação clínica']
  ], doacNote),
  lmwh('Enoxaparina', ['Clexane'], 'Dose baixa, como 40 mg/dia ou 30 mg a cada 12 h', 'Dose alta, como 1 mg/kg a cada 12 h ou 1,5 mg/kg/dia'),
  lmwh('Dalteparina', ['Fragmin']),
  lmwh('Nadroparina', ['Fraxiparina']),
  lmwh('Tinzaparina', []),
  medication('Heparina não fracionada', ['HNF', 'Heparina', 'Heparina sódica'], [
    ['Subcutânea · 5.000 UI a cada 8 ou 12 h', '4–6 h†'],
    ['Subcutânea · 7.500 a 10.000 UI duas vezes ao dia ou até 20.000 UI/dia, em regime de dose mais alta', 'Pelo menos 12 h e coagulação normal'],
    ['Subcutânea · > 10.000 UI por dose ou > 20.000 UI/dia', 'Pelo menos 24 h e coagulação normal'],
    ['Infusão intravenosa contínua', 'Pelo menos 4–6 h após interromper a infusão e coagulação normal']
  ], '† A ASRA admite avaliação da coagulação para o esquema subcutâneo de baixa dose. Em uso por mais de 4 dias, verifique a contagem de plaquetas.'),
  vka('Varfarina', ['Marevan', 'Warfarin'], 'Pelo menos 5 dias', asra),
  vka('Femprocumona', ['Marcoumar', 'Fenprocumona'], 'Cerca de 7 dias', esaic),
  vka('Acenocumarol', ['Sintrom'], 'Cerca de 3 dias', esaic),
  vka('Fluindiona', [], 'Cerca de 5 dias', esaic),
  medication('Fondaparinux', ['Arixtra'], [
    ['2,5 mg/dia · adulto jovem com função renal normal', 'Pelo menos 36 h'],
    ['2,5 mg/dia · idoso com função renal normal', 'Pelo menos 42 h'],
    ['2,5 mg/dia · ClCr de 30 a 50 ' + clcr, 'Pelo menos 58 h'],
    ['2,5 mg/dia · ClCr de 30 a < 50 ' + clcr + ' · intervalo alternativo com a dose mantida', 'Pelo menos 72 h', esaic],
    ['2,5 mg/dia · ClCr < 30 ' + clcr, 'Evitar a punção'],
    ['5–10 mg/dia · adulto jovem com função renal normal', 'Pelo menos 70 h'],
    ['5–10 mg/dia · idoso com função renal normal', 'Pelo menos 105 h'],
    ['5–10 mg/dia · insuficiência renal', 'Avaliação individualizada']
  ], 'TP e TTPa não excluem o efeito residual do fondaparinux. Consulte a diretriz quando for necessária dosagem de anti-Xa calibrado para este fármaco.'),
  medication('Ácido acetilsalicílico', ['AAS', 'Aspirina'], [
    ['AAS isolado', 'Sem intervalo de suspensão específico para a punção'],
    ['AAS < 200 mg/dia · avaliação risco-benefício favorável', 'Sem intervalo de suspensão específico', esaic],
    ['AAS ≥ 200 mg/dia', '3–7 dias. O limite inferior pressupõe contagem normal de plaquetas.', esaic]
  ], plateletNote),
  platelet('Clopidogrel', ['Plavix'], '5–7 dias'),
  platelet('Prasugrel', ['Effient', 'Efient'], '7–10 dias'),
  platelet('Ticagrelor', ['Brilinta'], 'Pelo menos 5 dias'),
  platelet('Ticlopidina', ['Ticlid'], '10 dias', sba),
  platelet('Cilostazol', ['Pletal'], 'Pelo menos 48 h'),
  medication('Dipiridamol de liberação prolongada', ['Dipiridamol', 'Persantin'], [
    ['Liberação prolongada confirmada · avalie associação com AAS', '24 h']
  ], 'A associação com AAS aumenta o risco hemorrágico. Confirme o esquema antes de aplicar o intervalo.', sba),
  platelet('Cangrelor', ['Kengreal'], 'Pelo menos 3 h após interromper a infusão'),
  gpInhibitor('Abciximab', 'ReoPro', '24–48 h'),
  gpInhibitor('Eptifibatida', 'Integrilin', '4–8 h'),
  gpInhibitor('Tirofibana', 'Aggrastat', '4–8 h'),
  nsaid('Ibuprofeno'),
  nsaid('Cetoprofeno'),
  nsaid('Diclofenaco'),
  nsaid('Naproxeno'),
  nsaid('Celecoxibe'),
  lytic('Alteplase', ['Actilyse']),
  lytic('Tenecteplase', ['Metalyse']),
  lytic('Estreptoquinase', ['Streptase']),
  lytic('Uroquinase'),
  lytic('Reteplase'),
  thrombinInhibitor('Argatrobana', ['Argatroban']),
  thrombinInhibitor('Bivalirudina', ['Angiomax']),
  thrombinInhibitor('Desirudina', ['Revasc']),
  medication('Danaparoide', ['Orgaran', 'Danaparoide sódico'], [
    ['Dose terapêutica', 'Evitar a punção nas primeiras 24 h. Após esse prazo, avaliar o efeito residual.'],
    ['Outros esquemas', 'Avaliação individualizada da técnica neuraxial']
  ], 'Consulte a informação atual do produto para as restrições específicas da dose e da técnica. A ferramenta não apresenta um intervalo aplicável a todos os esquemas.', orgaran)
].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
