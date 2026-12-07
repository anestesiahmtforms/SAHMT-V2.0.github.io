import {getIndicator} from './qmentum-catalog.js';

// References adopted on 2026-12-07. Observed rates remain identified as observed,
// even when adopted as a target; none is a universal acceptable Qmentum limit.
const sources={
 rishikesh:{title:'AIIMS Rishikesh — indicadores de qualidade em anestesia (2024), Tabela 2: benchmarks',url:'https://pmc.ncbi.nlm.nih.gov/articles/PMC11042104/'},
 dadAirway:{title:'Danish Anaesthesia Database — coorte de via aérea difícil (2018), PMID 30288736',url:'https://pubmed.ncbi.nlm.nih.gov/30288736/'},
 lastOutcomes:{title:'AACT — revisão de emulsão lipídica na toxicidade por anestésicos locais (2016), PMID 26853119',url:'https://pubmed.ncbi.nlm.nih.gov/26853119/'},
 last:{title:'ASRA — checklist de toxicidade por anestésicos locais (2020)',url:'https://asra.com/news-publications/asra-updates/blog-landing/guidelines/2020/11/01/checklist-for-treatment-of-local-anesthetic-systemic-toxicity'},
 achs:{title:'ACHS — Australian Clinical Indicator Report, 27ª edição, dados de 2025',url:'https://www.achs.org.au/news/acir-27th'},
 achsAnesthesia:{title:'ACHS — 27ª edição, anestesiologia, página 46: UTI não planejada em até 24 horas',url:'https://cdnm.heyzine.com/flip-book/pdf/0389c81b20b429938adec11a62dd04b045930c9a.pdf#page=49'},
 dad:{title:'Danish Anaesthesia Database — relatório de 2025, metas de desenvolvimento',url:'https://www.sundk.dk/reports/6782/content/index.html'},
 einsteinAnesthesia:{title:'Einstein — Dossiê de Valor 2025, metas de anestesiologia, página 108',url:'https://www.einstein.br/DocumentosAcessoLivre/DossieValor2025.pdf#page=108'},
 einsteinAnesthesiaDefinitions:{title:'Einstein — definições dos indicadores de anestesiologia, página 109',url:'https://www.einstein.br/DocumentosAcessoLivre/DossieValor2025.pdf#page=109'},
 rcoaDiabetes:{title:'RCoA — Quality Improvement Compendium, 4ª edição, página 81: metas de controle glicêmico',url:'https://www.rcoa.ac.uk/sites/default/files/documents/2024-09/RCoA%20Audit%20Recipe%20Book_Combined_Final_23_09_24.pdf#page=81'},
 diabetes:{title:'ADA — Diabetes Care in the Hospital (2026)',url:'https://doi.org/10.2337/dc26-s016'},
 hypoglycemia:{title:'ADA/EASD e sociedades colaboradoras — consenso internacional sobre CGM hospitalar (2026), seção 2',url:'https://doi.org/10.1007/s00125-026-06838-8'},
 temperature:{title:'NICE CG65 — prevenção de hipotermia perioperatória',url:'https://www.nice.org.uk/guidance/cg65/chapter/Recommendations'},
 nap7:{title:'RCoA — resumo NAP7 (2024), incidência observada de parada cardíaca',url:'https://rcoa.ac.uk/sites/default/files/documents/2024-09/NAP7-Summary2024.pdf'},
 nap7Methods:{title:'RCoA — NAP7, definição e métodos',url:'https://pmc.ncbi.nlm.nih.gov/articles/PMC9826156/'},
 rcoaPdph:{title:'RCoA — Quality Improvement Compendium, 4ª edição, página 262: incidência observada de PDPH',url:'https://www.rcoa.ac.uk/sites/default/files/documents/2024-09/RCoA%20Audit%20Recipe%20Book_Combined_Final_23_09_24.pdf#page=262'},
 pdph:{title:'Diretriz multissocietária — cefaleia pós-punção dural (2023/2024)',url:'https://rapm.bmj.com/content/early/2023/08/13/rapm-2023-104817'},
 perioperative:{title:'NICE NG180 — cuidado perioperatório, itens 1.3.1 e 1.4.8',url:'https://www.nice.org.uk/guidance/ng180/chapter/Recommendations'},
 sirio:{title:'Sírio-Libanês — qualidade e segurança, meta de antibioticoprofilaxia cirúrgica',url:'https://siriolibanes.org.br/quem-somos/qualidade-e-seguranca'},
 antibiotic:{title:'WHO — prevenção de infecção de sítio cirúrgico, seção 4.4 (2018)',url:'https://www.ncbi.nlm.nih.gov/sites/books/NBK536431/?report=reader'},
 antibioticIndication:{title:'NICE NG125 — profilaxia antimicrobiana, itens 1.2.12 a 1.2.16',url:'https://www.nice.org.uk/guidance/ng125/chapter/recommendations'},
 surgery:{title:'Accreditation Canada — ROP Handbook (2021), página 31',url:'https://vitalitenb.ca/images/files/documents/medecins/2021_rop_handbook.pdf'}
};
const entries=[
 ['QM01',['rishikesh'],'Meta adotada de até 1%, a partir do benchmark publicado para modificações do plano anestésico.'],
 ['QM02',['dadAirway'],'Meta adotada de até 0,74%, a partir da frequência observada de manejo difícil da via aérea na coorte DAD.'],
 ['QM03',['lastOutcomes','last'],'Meta adotada de pelo menos 98%, usando o percentual arredondado de sobrevivência publicado na revisão AACT.'],
 ['QM04',['achs','achsAnesthesia'],'Meta adotada de até 0,11%, a partir da taxa agregada observada de UTI não planejada em até 24 horas no relatório ACHS.'],
 ['QM05',['einsteinAnesthesia','einsteinAnesthesiaDefinitions'],'Meta adotada inferior a 3%, adaptada da meta Einstein para náuseas e vômitos na recuperação pós-anestésica.'],
 ['QM06',['dad'],'Meta adotada inferior a 1%, adaptada da meta de desenvolvimento DAD 2025 para dor intensa na alta da recuperação.'],
 ['QM07',['rcoaDiabetes','diabetes'],'Meta adotada de 100%, adaptada do padrão de auditoria RCoA para tempo com controle glicêmico pré e intraoperatório.'],
 ['QM08',['hypoglycemia','rcoaDiabetes'],'Meta adotada de 0%, adaptada do objetivo publicado de ausência de tempo abaixo de 70 mg/dL. Qualquer episódio exige revisão clínica, sem presumir culpa.'],
 ['QM09',['dad','temperature'],'Meta adotada inferior a 5%, adaptada da meta de desenvolvimento DAD 2025 para hipotermia ao fim da anestesia.'],
 ['QM10',['nap7','nap7Methods'],'Meta adotada de até 0,03%, usando a incidência observada publicada de 3 paradas cardíacas por 10.000 anestesias no NAP7.'],
 ['QM11',['rcoaPdph','pdph'],'Meta adotada de pelo menos 98,5% sem cefaleia, calculada como complemento de 1,5%, extremo superior da faixa observada citada pelo RCoA.'],
 ['QM12',['einsteinAnesthesia','einsteinAnesthesiaDefinitions'],'Meta adotada mínima de 95%, inclusiva, a partir da meta Einstein para avaliação pré-anestésica documentada antes da cirurgia eletiva.'],
 ['QM13',['perioperative'],'Meta adotada de 100% de adesão à estratificação de risco aplicável. É tradução normativa de cumprimento integral; não é percentual estatístico publicado.'],
 ['QM14',['rishikesh'],'Meta adotada mínima de 99% sem eventos, calculada como complemento do benchmark publicado de 1% de pacientes com eventos adversos anestésicos.'],
 ['QM15',['rishikesh'],'Meta adotada de 0% de mortalidade associada à anestesia em 48 horas, adaptada do benchmark de mortalidade zero publicado na Tabela 2. Qualquer óbito exige revisão, sem presumir culpa.'],
 ['QM16',['rishikesh'],'Meta adotada de 0% de mortalidade associada à anestesia em 30 dias, adaptada do benchmark de mortalidade zero publicado na Tabela 2. Qualquer óbito exige revisão, sem presumir culpa.'],
 ['QM17',['sirio','antibiotic','antibioticIndication'],'Meta adotada mínima de 90%, inclusiva, adaptada da meta Sírio-Libanês de antibioticoprofilaxia no tempo preconizado ao protocolo completo.'],
 ['QM18',['surgery','perioperative'],'Meta adotada de 100% de execução conforme do checklist em cada procedimento elegível. É tradução normativa de cumprimento integral; não é percentual estatístico publicado, média hospitalar ou tolerância Qmentum.']
];

const adaptedCriterion='Adaptação ao campo local mais amplo; não é benchmark equivalente nem tolerância Qmentum. A classificação expressa cumprimento da meta adotada, sem estabelecer aceitabilidade clínica universal.';
const observedCriterion='Referência observada adotada como nova meta, não meta publicada na fonte nem limite aceitável universal. A adaptação não torna as populações, definições ou janelas diretamente comparáveis.';
const adoptedTargets={
 QM01:{limit:.01,targetInclusive:true,referenceType:'PUBLISHED_TARGET',kind:'INSTITUTIONAL_ADAPTATION',shortLabel:'AIIMS Rishikesh · meta publicada adaptada',
  sourceScope:'AIIMS Rishikesh, estudo de 2024, Tabela 2: benchmark de 1% de modificações do plano anestésico no dia da cirurgia, incluindo mudanças clínicas e preferências do paciente.',
  localScope:'SAHMT: procedimentos com mudança da técnica anestésica planejada por total de procedimentos cirúrgicos.',
  adaptation:`${adaptedCriterion} Mudança de plano e mudança de técnica não são sinônimos; alterações clinicamente apropriadas e intervenções de resgate não devem ser desencorajadas.`},
 QM02:{limit:.0074,targetInclusive:true,referenceType:'OBSERVED_REFERENCE',kind:'INSTITUTIONAL_ADAPTATION',shortLabel:'DAD · referência observada adotada como meta',
  sourceScope:'DAD, coorte publicada em 2018 (PMID 30288736): frequência observada de 0,74% de manejo difícil da via aérea em adultos, incluindo três ou mais tentativas, falha de intubação ou ventilação difícil por máscara; não restrita a dificuldades inesperadas.',
  localScope:'SAHMT: procedimentos com via aérea difícil identificada no intraoperatório por procedimentos sob anestesia geral.',
  adaptation:`${observedCriterion} Compatibilizar os critérios de dificuldade e a população adulta da fonte; a ficha local não distingue se a dificuldade era prevista. Registrar o evento não demonstra falha da equipe.`},
 QM03:{limit:.98,targetInclusive:true,referenceType:'OBSERVED_REFERENCE',kind:'INSTITUTIONAL_ADAPTATION',shortLabel:'AACT · referência observada adotada como meta',sourceNumerator:81,sourceDenominator:83,sourceReportedPercent:98,
  sourceScope:'AACT, revisão de 2016 (PMID 26853119): 81 sobreviventes em 83 casos de toxicidade por anestésicos locais tratados com emulsão lipídica intravenosa; a publicação arredonda a sobrevivência para 98%. Evidência de qualidade muito baixa, baseada em relatos e séries de casos.',
  localScope:'SAHMT: casos de intoxicação por anestésicos locais com manejo efetivo por total de intoxicações registradas.',
  adaptation:`${observedCriterion} A nova meta é 98%, não a fração exata 81/83 (aproximadamente 97,59%); esse resultado amostral ficaria abaixo da meta adotada. Sobrevivência não equivale a adesão ou eficácia causal do protocolo; o checklist ASRA não publica percentual mínimo de sucesso. Definir manejo efetivo e acompanhamento.`},
 QM04:{limit:.0011,targetInclusive:true,referenceType:'OBSERVED_REFERENCE',kind:'INSTITUTIONAL_ADAPTATION',shortLabel:'ACHS · referência observada adotada como meta',
  sourceScope:'ACHS, Australian Clinical Indicator Report, 27ª edição, dados de 2025: taxa agregada observada de 0,11% de admissão não planejada em UTI em até 24 horas após o procedimento, por qualquer causa.',
  localScope:'SAHMT: procedimentos com transferência não planejada para UTI relacionada ao ato anestésico por total de procedimentos cirúrgicos.',
  adaptation:`${observedCriterion} A fonte não exige atribuição exclusiva à anestesia. A indicação oportuna de UTI pode ser um resgate adequado e não deve ser evitada para cumprir a meta.`},
 QM05:{limit:.03,targetInclusive:false,referenceType:'PUBLISHED_TARGET',kind:'INSTITUTIONAL_ADAPTATION',shortLabel:'Einstein · meta publicada adaptada',
  sourceScope:'Einstein, Dossiê de Valor 2025: incidência de náuseas e vômitos nos pacientes durante a recuperação pós-anestésica, com meta inferior a 3%.',
  localScope:'SAHMT: procedimentos com náuseas ou vômitos de qualquer intensidade, do intraoperatório até a alta anestésica, por total de procedimentos cirúrgicos; sem recorte etário declarado.',
  adaptation:adaptedCriterion},
 QM06:{limit:.01,targetInclusive:false,referenceType:'PUBLISHED_TARGET',kind:'INSTITUTIONAL_ADAPTATION',shortLabel:'DAD · meta publicada adaptada',
  sourceScope:'DAD 2025: meta inferior a 1% de dor com NRS maior ou igual a 7 no momento da alta da recuperação, em pacientes com mais de 15 anos.',
  localScope:'SAHMT: procedimentos com qualquer dor aguda, do intraoperatório até a alta anestésica, por total de procedimentos cirúrgicos; sem recorte etário declarado.',
  adaptation:adaptedCriterion},
 QM07:{limit:1,targetInclusive:true,referenceType:'PUBLISHED_TARGET',kind:'INSTITUTIONAL_ADAPTATION',shortLabel:'RCoA · meta publicada adaptada',
  sourceScope:'RCoA, Quality Improvement Compendium, 4ª edição, página 81: padrão de 100% do tempo pré e intraoperatório de pessoas com diabetes com glicemia entre 6 e 12 mmol/L (aproximadamente 108 a 216 mg/dL).',
  localScope:'SAHMT: pacientes diabéticos ou hiperglicêmicos com controle efetivo por pacientes diabéticos ou hiperglicêmicos acompanhados no perioperatório.',
  adaptation:'A meta publicada mede tempo em faixa, enquanto o campo local mede pacientes com controle efetivo. Definir faixa, momentos de aferição e exceções clínicas; preservar a individualização e a prevenção da hipoglicemia. A meta não justifica insulinização excessiva e não altera automaticamente o protocolo assistencial.'},
 QM08:{limit:0,targetInclusive:true,referenceType:'PUBLISHED_TARGET',kind:'INSTITUTIONAL_ADAPTATION',shortLabel:'Consenso ADA/EASD 2026 · meta publicada adaptada',
  sourceScope:'Consenso internacional ADA/EASD e sociedades colaboradoras, publicado em 22/09/2026, seção 2: objetivo de 0% de tempo abaixo de 70 mg/dL por CGM em adultos diabéticos hospitalizados não críticos; recomendação de nível E, opinião de especialistas.',
  localScope:'SAHMT: procedimentos com hipoglicemia perioperatória por total de procedimentos cirúrgicos, com limiar e janela documentados na ficha técnica.',
  adaptation:'Adaptação de tempo abaixo da faixa em CGM para procedimentos com evento e para uma população cirúrgica mais ampla. Zero é objetivo preventivo que exige revisar qualquer episódio, não juízo de culpa nem prova de evitabilidade; a ausência de aferição não demonstra ausência de hipoglicemia.'},
 QM09:{limit:.05,targetInclusive:false,referenceType:'PUBLISHED_TARGET',kind:'INSTITUTIONAL_ADAPTATION',shortLabel:'DAD · meta publicada adaptada',
  sourceScope:'DAD 2025: meta inferior a 5% de temperatura inferior a 36 °C ao fim de anestesias com duração superior a 2 horas, em pacientes com mais de 15 anos.',
  localScope:'SAHMT: procedimentos com hipotermia não intencional do intraoperatório até a alta anestésica, por total de procedimentos cirúrgicos; sem recortes declarados de idade ou duração.',
  adaptation:adaptedCriterion},
 QM10:{limit:.0003,targetInclusive:true,referenceType:'OBSERVED_REFERENCE',kind:'INSTITUTIONAL_ADAPTATION',shortLabel:'NAP7 · referência observada adotada como meta',
  sourceScope:'RCoA, NAP7, resumo de 2024: incidência observada publicada de 3 paradas cardíacas por 10.000 anestesias (0,03%); janela do primeiro contato com a equipe ou sign-in até 24 horas após a transferência de cuidados, ou alta hospitalar anterior.',
  localScope:'SAHMT: procedimentos com parada cardiorrespiratória do intraoperatório até a alta anestésica por total de procedimentos cirúrgicos.',
  adaptation:`${observedCriterion} A janela local é mais curta. Comparar risco e perfil dos pacientes e revisar cada parada; estar abaixo da meta não dispensa a revisão de eventos.`},
 QM11:{limit:.985,targetInclusive:true,referenceType:'OBSERVED_REFERENCE',kind:'INSTITUTIONAL_ADAPTATION',shortLabel:'RCoA · referência observada adotada como meta',
  sourceScope:'RCoA, Quality Improvement Compendium, 4ª edição, página 262: incidência estimada observada de cefaleia pós-punção dural de 0,14% a 1,5% após raquianestesia com agulhas atraumáticas finas, em contexto obstétrico; não é meta percentual publicada.',
  localScope:'SAHMT: um menos procedimentos com cefaleia pós-punção dural por total de raquianestesias, sem recorte declarado de agulha ou população.',
  adaptation:`${observedCriterion} Adota-se o complemento do extremo superior da faixa: 1 − 1,5% = 98,5% sem cefaleia. Definir seguimento após a alta; ausência de cefaleia registrada não prova eficácia causal do protocolo de prevenção.`},
 QM12:{limit:.95,targetInclusive:true,referenceType:'PUBLISHED_TARGET',kind:'INSTITUTIONAL_ADAPTATION',shortLabel:'Einstein · meta publicada adaptada',
  sourceScope:'Einstein, Dossiê de Valor 2025: pacientes cirúrgicos eletivos com avaliação pré-anestésica documentada por anestesista antes da cirurgia; referência de 95%, com resultado de 95% classificado como igual à referência.',
  localScope:'SAHMT: procedimentos eletivos com consulta pré-anestésica por eletivos elegíveis.',
  adaptation:'A consulta deve representar avaliação pré-anestésica documentada antes da cirurgia; a referência não exige consulta ambulatorial antecipada. Confirmar a equivalência entre pacientes e procedimentos elegíveis.'},
 QM13:{limit:1,targetInclusive:true,referenceType:'NORMATIVE_REQUIREMENT',kind:'UNIVERSAL_PROCESS_REQUIREMENT',shortLabel:'Recomendação internacional · adesão integral derivada',
  sourceScope:'NICE NG180, item 1.3.1: ferramenta validada complementando a avaliação clínica de adultos no planejamento cirúrgico.',
  localScope:'SAHMT: procedimentos com risco estratificado por procedimentos elegíveis para estratificação.',
  adaptation:'Pressupõe ferramenta validada, registro verificável e população elegível definida; a aplicação fora da população adulta requer protocolo institucional apropriado. O valor 100% deriva do cumprimento integral da recomendação, não de percentual estatístico publicado.'},
 QM14:{limit:.99,targetInclusive:true,referenceType:'PUBLISHED_TARGET',kind:'INSTITUTIONAL_ADAPTATION',shortLabel:'AIIMS Rishikesh · meta publicada adaptada',
  sourceScope:'AIIMS Rishikesh, estudo de 2024, Tabelas 1 e 2: benchmark de 1% de pacientes com pelo menos um evento adverso anestésico por pacientes anestesiados; a média observada de 0,5% é um valor separado.',
  localScope:'SAHMT: um menos procedimentos únicos com pelo menos um evento relacionado ao ato anestésico por total de procedimentos cirúrgicos.',
  adaptation:`${adaptedCriterion} O complemento do benchmark de 1% gera a meta de 99% sem eventos. Compatibilizar taxonomia, gravidade e janela; contar cada procedimento uma vez, mesmo com múltiplos eventos, e incentivar a notificação completa.`},
 QM15:{limit:0,targetInclusive:true,referenceType:'PUBLISHED_TARGET',kind:'INSTITUTIONAL_ADAPTATION',shortLabel:'AIIMS Rishikesh · meta publicada adaptada',
  sourceScope:'AIIMS Rishikesh, estudo de 2024, Tabela 2: benchmark explícito de 0% para mortalidade relacionada à anestesia, em coluna distinta do resultado observado também zero; não padroniza uma coorte de seguimento de 48 horas.',
  localScope:'SAHMT: óbitos associados à anestesia em até 48 horas por procedimentos da coorte elegível com acompanhamento de 48 horas.',
  adaptation:'Adaptação do benchmark de mortalidade associada à anestesia à janela local de 48 horas. Zero exige revisão de qualquer óbito, com avaliação de atribuição, gravidade e contexto; não presume culpa ou evitabilidade. Seguimento incompleto não pode ser interpretado como ausência de óbito.'},
 QM16:{limit:0,targetInclusive:true,referenceType:'PUBLISHED_TARGET',kind:'INSTITUTIONAL_ADAPTATION',shortLabel:'AIIMS Rishikesh · meta publicada adaptada',
  sourceScope:'AIIMS Rishikesh, estudo de 2024, Tabela 2: benchmark explícito de 0% para mortalidade relacionada à anestesia, em coluna distinta do resultado observado também zero; não padroniza uma coorte de seguimento de 30 dias.',
  localScope:'SAHMT: óbitos associados à anestesia em até 30 dias por procedimentos da coorte elegível com acompanhamento de 30 dias.',
  adaptation:'Adaptação do benchmark de mortalidade associada à anestesia à janela local de 30 dias. Zero exige revisão de qualquer óbito, com avaliação de atribuição, gravidade e contexto; não presume culpa ou evitabilidade. Mortalidade por todas as causas e ausência de seguimento não equivalem a este indicador.'},
 QM17:{limit:.90,targetInclusive:true,referenceType:'PUBLISHED_TARGET',kind:'INSTITUTIONAL_ADAPTATION',shortLabel:'Sírio-Libanês · meta publicada adaptada',
  sourceScope:'Sírio-Libanês: proporção de pacientes que receberam antibiótico profilático adequado nos 60 minutos antes da incisão cirúrgica, com meta publicada de 90%.',
  localScope:'SAHMT: procedimentos com profilaxia conforme por procedimentos elegíveis para profilaxia.',
  adaptation:'Adaptação ao protocolo completo, que deve definir indicação, fármaco, dose, horário, redose e exceções justificadas. A fonte avalia fármaco adequado e tempo; não é benchmark equivalente do pacote completo nem tolerância Qmentum. O horário aplicável deve considerar o fármaco conforme WHO e NICE.'},
 QM18:{limit:1,targetInclusive:true,referenceType:'NORMATIVE_REQUIREMENT',kind:'UNIVERSAL_PROCESS_REQUIREMENT',shortLabel:'Recomendação internacional · adesão integral derivada',
  sourceScope:'Accreditation Canada ROP 2021 e NICE NG180, item 1.4.8: checklist em cada procedimento, nas etapas previstas.',
  localScope:'SAHMT: procedimentos com protocolo conforme por elegíveis avaliados no protocolo de cirurgia segura.',
  adaptation:'Pressupõe execução conforme de todas as etapas aplicáveis, não apenas formulário preenchido; confirmar cobertura dos elegíveis e documentar exceções. Uma amostra auditada não demonstra cobertura universal. O valor 100% deriva do cumprimento integral da recomendação, não de percentual estatístico publicado.'}
};
const originLabels={
 PUBLISHED_TARGET:'Meta publicada adotada — adaptação institucional',
 OBSERVED_REFERENCE:'Referência observada adotada como meta — adaptação institucional',
 NORMATIVE_REQUIREMENT:'Adesão integral derivada de recomendação internacional'
};

export const QMENTUM_BENCHMARK_REVIEW_DATE='2026-12-07';
export const QMENTUM_ADOPTED_REFERENCE_VERSION='international-targets-2026-12-07';
export const QMENTUM_BENCHMARKS=Object.freeze(Object.fromEntries(entries.map(([id,sourceIds,criterion])=>{
 const adopted=adoptedTargets[id];
 return [id,Object.freeze({indicatorId:id,...adopted,
  adoptedOn:QMENTUM_BENCHMARK_REVIEW_DATE,referenceVersion:QMENTUM_ADOPTED_REFERENCE_VERSION,
  criterion:`${criterion} ${adopted.sourceScope} ${adopted.localScope} ${adopted.adaptation}`,
  sources:Object.freeze(sourceIds.map(key=>Object.freeze({...sources[key]})))
 })];
})));

/** All eighteen adopted references override historical definitions without changing them. */
export function benchmarkForIndicator(id) {
 const evidence=QMENTUM_BENCHMARKS[id],indicator=getIndicator(id);
 if(!evidence||!indicator)return null;
 return {...evidence,target:evidence.limit,direction:indicator.direction,origin:'ADOPTED_INTERNATIONAL_TARGET',originLabel:originLabels[evidence.referenceType]};
}
