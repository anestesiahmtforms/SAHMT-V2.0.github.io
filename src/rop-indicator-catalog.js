// ROPS.xlsx, Planilha1, A1:B22. The order matches the institutional list.
export const ropIndicatorAreas=[
  {id:'cultura',title:'Cultura de segurança',items:[
    ['responsabilizacao-qualidade','Responsabilização pela qualidade'],
    ['gestao-incidentes','Gestão de incidentes sobre segurança do paciente'],
    ['relatorios-trimestrais','Relatórios trimestrais sobre a segurança do paciente'],
    ['divulgacao-incidentes','Divulgação de incidentes sobre a segurança do paciente']
  ]},
  {id:'comunicacao',title:'Comunicação',items:[
    ['identificacao-paciente','Identificação do paciente'],
    ['abreviacoes-perigosas','Lista de abreviações perigosas'],
    ['conciliacao-prioridade','Conciliação de medicamentos como prioridade estratégica'],
    ['conciliacao-internados','Conciliação medicamentosa nas transições de atendimento: Serviços de assistência aguda (pacientes internados)'],
    ['conciliacao-ambulatorio','Conciliação medicamentosa nas transições de atendimento: Serviços de atendimento ambulatorial'],
    ['cirurgia-segura','Lista de verificação para cirurgia segura'],
    ['transferencia-informacoes','Transferência de informações nas transições de atendimento']
  ]},
  {id:'medicamentos',title:'Uso de medicamentos',items:[
    ['eletrolitos-concentrados','Eletrólitos concentrados (controle de eletrólitos concentrados)'],
    ['alta-vigilancia','Medicamentos de alta vigilância'],
    ['bomba-de-infusao','Segurança no uso de bomba de infusão'],
    ['narcoticos','Segurança no uso de narcóticos']
  ]},
  {id:'forca-de-trabalho',title:'Vida profissional / Força de Trabalho',items:[
    ['manutencao-preventiva','Programa de manutenção preventiva'],
    ['capacitacao-seguranca','Segurança do paciente: capacitação e treinamento'],
    ['violencia-trabalho','Prevenção de violência no local de trabalho'],
    ['plano-seguranca','Plano de segurança do paciente']
  ]},
  {id:'controle-de-infeccao',title:'Controle de Infecção',items:[
    ['aderencia-higiene','Aderência à prática de higiene de mãos'],
    ['capacitacao-higiene','Higiene das mãos: capacitação e treinamento']
  ]},
  {id:'avaliacao-de-riscos',title:'Avaliação de riscos',items:[
    ['profilaxia-tev','Profilaxia para tromboembolia venosa (TEV)']
  ]}
];

export const ropIndicatorIds=ropIndicatorAreas.flatMap(area=>area.items.map(([id])=>id));

// Adoption concerns conformity of the applicable process, never incident rates.
// The existing identifiers, titles and area order above remain the persistence contract.
const ropHandbook='https://vitalitenb.ca/images/files/documents/medecins/2021_rop_handbook.pdf';
const ropSources={
 incidents:{title:'NHS England — Patient Safety Incident Response Framework',url:'https://www.england.nhs.uk/long-read/patient-safety-incident-response-framework/'},
 disclosure:{title:'AHRQ — CANDOR Disclosure Checklist, revisão de 2022',url:'https://www.ahrq.gov/patient-safety/settings/hospital/candor/modules/checklist5.html'},
 identification:{title:'OMS — Patient Identification, Patient Safety Solutions, 2007',url:'https://www.who.int/docs/default-source/patient-safety/patient-safety-solutions/ps-solution2-patient-identification.pdf'},
 abbreviations:{title:'ISMP Canada — Dangerous Abbreviations, atualização de 2025',url:'https://ismpcanada.ca/bulletin/dangerous-abbreviations/'},
 reconciliation:{title:'OMS — Medication Safety in Transitions of Care, 2019',url:'https://www.who.int/docs/default-source/patient-safety/who-uhc-sds-2019-9-eng.pdf'},
 surgery:{title:'OMS — Implementation Manual: Surgical Safety Checklist, 2009',url:'https://www.who.int/docs/default-source/patient-safety/9789241598590-eng.pdf'},
 handover:{title:'OMS — Communication During Patient Handovers, 2007',url:'https://cdn.who.int/media/docs/default-source/patient-safety/patient-safety-solutions/ps-solution3-communication-during-patient-handovers.pdf'},
 electrolytes:{title:'OMS — Control of Concentrated Electrolyte Solutions, 2007',url:'https://cdn.who.int/media/docs/default-source/integrated-health-services-%28ihs%29/psf/patient-safety-solutions/ps-solution5-control-concentrated-electrolyte-solutions.pdf'},
 medicines:{title:'ISMP — Targeted Medication Safety Best Practices for Hospitals, 2024–2025, práticas 8, 15 e 19',url:'https://www.ismp.org/system/files/resources/2024-02/ISMP_TargetedMedicationSafetyBestPractices_Hospitals_021524_MS5818%20%281%29.pdf'},
 pumps:{title:'FDA — Infusion Pump Risk Reduction Strategies for Facility Administrators and Managers',url:'https://www.fda.gov/medical-devices/infusion-pumps/infusion-pump-risk-reduction-strategies-facility-administrators-and-managers'},
 maintenance:{title:'MHRA — Managing Medical Devices, janeiro de 2021, seção 8',url:'https://assets.publishing.service.gov.uk/media/6089dc938fa8f51b91f3d82f/Managing_medical_devices.pdf#page=25'},
 safetyTraining:{title:'NHS England — Patient Safety Syllabus, perguntas e respostas, 2024',url:'https://www.hee.nhs.uk/sites/default/files/documents/NHS%20patient%20safety%20syllabus%20and%20training%20-%20Key%20FAQs%20Levels%201%20and%202_0.pdf#page=3'},
 violence:{title:'OSHA — Hospital-wide Hazards: Workplace Violence',url:'https://www.osha.gov/etools/hospitals/hospital-wide-hazards/workplace-violence'},
 plan:{title:'OMS — Global Patient Safety Action Plan 2021–2030',url:'https://www.who.int/teams/integrated-health-services/patient-safety/policy/global-patient-safety-action-plan'},
 hygiene:{title:'OMS — Hand Hygiene Technical Reference Manual, 2009, seções III.5–III.7',url:'https://cdn.who.int/media/docs/default-source/integrated-health-services-%28ihs%29/hand-hygiene/monitoring/9789241598606_eng.pdf#page=21'},
 hygieneTraining:{title:'OMS — Hand hygiene: formação e estratégia multimodal',url:'https://www.who.int/teams/integrated-health-services/infection-prevention-control/hand-hygiene'},
 vte:{title:'NICE NG89 — avaliação do risco de TEV, sangramento e profilaxia indicada',url:'https://www.nice.org.uk/guidance/ng89/chapter/recommendations'}
};
const ropEmptyBase='Sem unidades aplicáveis avaliadas no período, o resultado permanece sem base de cálculo; ausência de registro não equivale a 0% nem a 100%.';
const ropLegacyNote='Manter a unidade de auditoria e o escopo documentados; os registros anteriores conservam o significado de conformes sobre avaliados.';
const ropNormative='Meta de 100% derivada do cumprimento integral da prática aplicável; não é média de hospitais acreditados nem limite percentual publicado pela Qmentum. A proporção local não substitui a avaliação formal de acreditação.';
const ropDefinitions={
 'responsabilizacao-qualidade':{
  page:8,label:'Accreditation Canada · governança da qualidade',
  scope:'ROP 2021: responsabilização da governança, acompanhamento da qualidade e decisões documentadas.',
  numerator:'Requisitos aplicáveis de governança da qualidade auditados e atendidos com evidência.',
  denominator:'Total de requisitos aplicáveis de governança da qualidade avaliados no período.',
  note:'Usar checklist fixo de responsabilidades, análise de resultados e decisões. Requisitos periódicos entram quando devidos; a presença de pauta não comprova execução das decisões.'
 },
 'gestao-incidentes':{
  page:12,sourceIds:['incidents'],label:'NHS / Accreditation Canada · gestão de incidentes',
  scope:'O PSIRF orienta respostas proporcionais voltadas ao aprendizado e à melhoria da segurança.',
  numerator:'Etapas aplicáveis do processo de gestão de incidentes auditadas e cumpridas.',
  denominator:'Total de etapas aplicáveis de gestão de incidentes avaliadas e já devidas no período.',
  note:'Avaliar notificação, resposta, análise quando indicada e acompanhamento das ações conforme o protocolo. Resposta proporcional não exige investigação individual de todos os casos. Não mede incidência de eventos nem premia menor notificação.'
 },
 'relatorios-trimestrais':{
  page:14,label:'Accreditation Canada · relatórios de segurança',periodicity:'quarterly',
  scope:'ROP 2021: envio trimestral de informações de segurança à governança.',
  numerator:'Relatórios trimestrais devidos, entregues no prazo e conformes aos requisitos de conteúdo.',
  denominator:'Total de relatórios trimestrais aplicáveis e devidos no período.',
  note:'Lançar a obrigação na competência do vencimento definido no calendário, uma vez por relatório. Não incluir entregas futuras nem repetir o mesmo relatório nos três meses. Mês sem obrigação vencida: denominador zero e sem resultado.'
 },
 'divulgacao-incidentes':{
  page:10,sourceIds:['disclosure'],label:'AHRQ / Accreditation Canada · comunicação de incidentes',
  scope:'O CANDOR orienta comunicação inicial e seguimento com pacientes e familiares após dano assistencial.',
  numerator:'Casos elegíveis auditados com comunicação e seguimento conformes ao protocolo de divulgação.',
  denominator:'Total de casos auditados que exigiam divulgação segundo o protocolo aplicável.',
  note:'Documentar destinatários, comunicação, apoio e seguimento devidos. Divulgação significa comunicação às pessoas afetadas, com confidencialidade; não publicação de dados pessoais. Sem casos elegíveis, não declarar conformidade automática.'
 },
 'identificacao-paciente':{
  page:15,sourceIds:['identification'],label:'OMS / Accreditation Canada · identificação',
  scope:'A OMS recomenda conferir a identidade com pelo menos dois identificadores antes do cuidado.',
  numerator:'Oportunidades auditadas com verificação correta de pelo menos dois identificadores pessoais.',
  denominator:'Total de oportunidades elegíveis de identificação auditadas.',
  note:'Quarto ou leito não são identificadores pessoais. Registrar as regras para pacientes incapazes de informar a identidade e as exceções previstas no protocolo.'
 },
 'abreviacoes-perigosas':{
  page:16,sourceIds:['abbreviations'],label:'ISMP Canada · abreviaturas perigosas',
  scope:'A atualização ISMP Canada de 2025 orienta adotar ou adaptar a lista de abreviaturas a evitar.',
  numerator:'Registros de medicamentos auditados sem abreviaturas, símbolos ou designações de dose proibidos.',
  denominator:'Total de registros de medicamentos elegíveis auditados.',
  note:'Manter a lista institucional versionada e a unidade de registro constante. A taxa é de documentos conformes, não de número de abreviaturas encontradas.'
 },
 'conciliacao-prioridade':{
  page:20,sourceIds:['reconciliation'],label:'OMS / Accreditation Canada · governança da conciliação',
  scope:'A OMS orienta liderança, responsabilidades e processos estruturados para segurança medicamentosa nas transições.',
  numerator:'Requisitos de implantação e sustentação da conciliação medicamentosa auditados e atendidos.',
  denominator:'Total de requisitos organizacionais aplicáveis de conciliação avaliados e já devidos.',
  note:'Auditar política, responsabilidades, recursos, capacitação e monitoramento previstos. Este indicador avalia a organização do processo; não duplicar aqui a taxa de conciliações de pacientes.'
 },
 'conciliacao-internados':{
  page:22,sourceIds:['reconciliation'],label:'OMS / Accreditation Canada · conciliação de internados',
  scope:'A OMS descreve história medicamentosa, resolução de discrepâncias e comunicação nas transições.',
  numerator:'Transições de internação auditadas com conciliação medicamentosa completa e documentada.',
  denominator:'Total de transições elegíveis de pacientes internados auditadas.',
  note:'Definir admissão, transferência e alta elegíveis, prazo e responsáveis. Mudança terapêutica intencional e justificada não é falha de conciliação; discrepâncias sem esclarecimento são avaliadas pelo protocolo.'
 },
 'conciliacao-ambulatorio':{
  page:24,sourceIds:['reconciliation'],label:'OMS / Accreditation Canada · conciliação ambulatorial',
  scope:'ROP 2021: conciliação nas visitas ambulatoriais em que o manejo de medicamentos é central.',
  numerator:'Atendimentos ambulatoriais elegíveis auditados com conciliação medicamentosa conforme.',
  denominator:'Total de atendimentos ambulatoriais elegíveis para conciliação auditados.',
  note:'Incluir consultas em que a gestão medicamentosa seja componente relevante do cuidado. Definir necessidade de atualização, fontes de informação e comunicação; não presumir que qualquer consulta exige o mesmo escopo.'
 },
 'cirurgia-segura':{
  page:31,sourceIds:['surgery'],label:'OMS / Accreditation Canada · cirurgia segura',
  scope:'O checklist da OMS estrutura verificações antes da anestesia, antes da incisão e antes da saída da sala.',
  numerator:'Procedimentos auditados com todas as etapas aplicáveis do checklist executadas e registradas.',
  denominator:'Total de procedimentos cirúrgicos elegíveis auditados.',
  note:'Verificar execução e comunicação da equipe, não apenas formulário preenchido. Documentar itens não aplicáveis e o protocolo para urgências, sem convertê-los em omissões aceitas automaticamente.'
 },
 'transferencia-informacoes':{
  page:18,sourceIds:['handover'],label:'OMS / Accreditation Canada · transições do cuidado',
  scope:'A OMS recomenda padronizar a comunicação nas passagens de responsabilidade assistencial.',
  numerator:'Transições auditadas com todos os elementos essenciais comunicados conforme o protocolo.',
  denominator:'Total de transições de responsabilidade assistencial elegíveis auditadas.',
  note:'Definir conteúdo mínimo, profissional receptor e oportunidade de esclarecimento. SBAR é uma opção de estrutura, não a única ferramenta admitida pela referência.'
 },
 'eletrolitos-concentrados':{
  page:35,sourceIds:['electrolytes'],label:'OMS / Accreditation Canada · eletrólitos concentrados',
  scope:'A OMS recomenda controles de acesso, armazenamento e preparo de eletrólitos concentrados.',
  numerator:'Itens aplicáveis de controle de eletrólitos concentrados auditados e conformes.',
  denominator:'Total de itens aplicáveis de controle de eletrólitos concentrados avaliados.',
  note:'Usar checklist de apresentações, locais, rotulagem, diluição e exceções autorizadas. A auditoria mínima anual da ROP não exige doze auditorias fictícias; registrar somente verificações realizadas ou obrigações já devidas.'
 },
 'alta-vigilancia':{
  page:39,sourceIds:['medicines'],label:'ISMP / Accreditation Canada · alta vigilância',
  scope:'A prática 19 do ISMP 2024–2025 recomenda barreiras de segurança ao longo do uso de medicamentos de alto risco.',
  numerator:'Itens aplicáveis de segurança de medicamentos de alta vigilância auditados e conformes.',
  denominator:'Total de itens aplicáveis de segurança de medicamentos de alta vigilância avaliados.',
  note:'Definir lista, armazenamento, prescrição, preparo, administração e monitoramento. Dupla checagem independente é seletiva conforme o risco; não substitui outras barreiras nem é imposta a todos os medicamentos.'
 },
 'bomba-de-infusao':{
  page:42,sourceIds:['pumps','medicines'],label:'FDA / Accreditation Canada · bombas de infusão',
  scope:'A FDA recomenda treinamento, procedimentos, controle de problemas e monitoramento de segurança das bombas.',
  numerator:'Itens aplicáveis de segurança no uso de bombas de infusão auditados e conformes.',
  denominator:'Total de itens aplicáveis de segurança no uso de bombas de infusão avaliados.',
  note:'Verificar capacitação, instruções disponíveis, programação e controles aplicáveis ao equipamento. A meta ISMP superior a 95% para uso de DERS tem denominador específico e não foi transposta para a conformidade de toda esta ROP.'
 },
 'narcoticos':{
  page:44,sourceIds:['medicines'],label:'ISMP / Accreditation Canada · segurança de narcóticos',
  scope:'ROP 2021: auditoria de opioides de maior risco; ISMP: barreiras para o uso seguro de opioides.',
  numerator:'Itens aplicáveis de segurança de narcóticos auditados e conformes.',
  denominator:'Total de itens aplicáveis de segurança de narcóticos avaliados.',
  note:'Documentar apresentações disponíveis, armazenamento, acesso e exceções autorizadas. Auditar o programa ao menos anualmente conforme a ROP; meses sem auditoria ou obrigação devida permanecem sem base. Não mede consumo nem incidência de desvio.'
 },
 'manutencao-preventiva':{
  page:50,sourceIds:['maintenance'],label:'MHRA / Accreditation Canada · manutenção preventiva',
  scope:'A MHRA orienta planejamento, responsabilidade e documentação da manutenção dos dispositivos.',
  numerator:'Manutenções preventivas devidas concluídas no prazo, com comprovação e liberação do equipamento.',
  denominator:'Total de manutenções preventivas aplicáveis e devidas no período.',
  note:'Usar inventário e cronograma documentados conforme fabricante e risco. Não incluir manutenções futuras como falhas; uma inspeção informal não substitui manutenção programada.'
 },
 'capacitacao-seguranca':{
  page:48,sourceIds:['safetyTraining'],label:'NHS / Accreditation Canada · formação em segurança',periodicity:'annual',
  scope:'ROP 2021: educação anual em segurança; o currículo NHS abrange diferentes funções da equipe.',
  numerator:'Obrigações de capacitação em segurança do paciente devidas e cumpridas com evidência.',
  denominator:'Total de obrigações de capacitação aplicáveis e devidas para o público definido.',
  note:'Adotar matriz de público, conteúdo e prazo. A medição local acompanha a capacitação requerida e sua evidência; a ROP prevê oferta anual, não percentual estatístico de presença. Não considerar obrigações anuais futuras como descumpridas.'
 },
 'violencia-trabalho':{
  page:51,sourceIds:['violence'],label:'OSHA / Accreditation Canada · prevenção de violência',
  scope:'A OSHA orienta programa de prevenção com avaliação de riscos, treinamento, registros e apoio.',
  numerator:'Requisitos aplicáveis do programa de prevenção de violência auditados e cumpridos.',
  denominator:'Total de requisitos aplicáveis do programa de prevenção de violência avaliados e já devidos.',
  note:'Avaliar medidas de prevenção e resposta, incluindo canal de relato e proteção contra retaliação. A meta é conformidade do programa, não ausência de notificações de violência.'
 },
 'plano-seguranca':{
  page:49,sourceIds:['plan'],label:'OMS / Accreditation Canada · plano de segurança',periodicity:'annual',
  scope:'ROP 2021 e plano global da OMS orientam planejamento e implementação das ações de segurança.',
  numerator:'Entregas aplicáveis do plano de segurança devidas e concluídas com evidência.',
  denominator:'Total de entregas aplicáveis do plano de segurança devidas no período.',
  note:'O ciclo anual de acompanhamento é uma adaptação local; a ROP exige plano implantado, sem impor aqui uma revisão mensal. Fixar responsáveis e prazos, incluir aprovação e implementação devidas e excluir ações futuras. Não somar novamente a mesma entrega em meses sucessivos.'
 },
 'aderencia-higiene':{
  page:53,sourceIds:['hygiene'],label:'OMS / Accreditation Canada · higiene das mãos',
  scope:'A OMS mede adesão por ações realizadas sobre oportunidades observadas de higiene das mãos.',
  numerator:'Oportunidades observadas em que a higiene das mãos indicada foi realizada.',
  denominator:'Total de oportunidades elegíveis de higiene das mãos observadas.',
  note:'Contar a mesma oportunidade uma única vez quando coexistirem indicações. Definir observadores e amostragem; consumo de álcool não substitui diretamente este denominador. A meta de 100% expressa execução de toda oportunidade indicada, não média observada de hospitais.'
 },
 'capacitacao-higiene':{
  page:55,sourceIds:['hygieneTraining'],label:'OMS / Accreditation Canada · formação em higiene das mãos',
  scope:'A OMS recomenda formação de todos os profissionais sobre as indicações e a técnica de higiene das mãos.',
  numerator:'Obrigações de capacitação em higiene das mãos devidas e cumpridas com evidência.',
  denominator:'Total de obrigações de capacitação em higiene das mãos aplicáveis e devidas.',
  note:'Definir público elegível, conteúdo, admissão, atualização e prazo na matriz de treinamento. Conclusão do treinamento não comprova adesão na prática; as duas medidas permanecem distintas.'
 },
 'profilaxia-tev':{
  page:68,sourceIds:['vte'],label:'NICE / Accreditation Canada · prevenção de TEV',
  scope:'A NICE orienta avaliação dos riscos de TEV e sangramento e profilaxia conforme indicação clínica.',
  numerator:'Pacientes elegíveis auditados com avaliação e conduta profilática conformes ao protocolo aplicável.',
  denominator:'Total de pacientes elegíveis à avaliação e à conduta de prevenção de TEV auditados.',
  note:'Respeitar contraindicações e justificar a conduta; 100% de conformidade não significa anticoagular todos. O recorte ROP 2021 é de adultos a partir de 18 anos e exclui procedimentos de dia ou somente uma noite; NICE NG89 abrange pessoas a partir de 16 anos. Preservar o recorte da amostra e identificar qualquer ampliação local.'
 }
};

function ropIndicator(area,id,title){
 const specification=ropDefinitions[id];
 const sources=[...(specification.sourceIds||[]).map(key=>ropSources[key]),
  {title:`Accreditation Canada — Required Organizational Practices, edição pública de 2021, página ${specification.page}`,url:`${ropHandbook}#page=${specification.page}`}]
  .map(source=>Object.freeze({...source}));
 const localScope=`SAHMT: conformidade da prática auditada. Numerador: ${specification.numerator} Denominador: ${specification.denominator}`;
 const benchmark=Object.freeze({target:1,targetInclusive:true,origin:'ADOPTED_INTERNATIONAL_TARGET',
  originLabel:'Meta de adesão integral derivada de recomendação internacional',referenceType:'NORMATIVE_REQUIREMENT',
  referenceVersion:'rop-targets-2026-12-07',adoptedOn:'2026-12-07',
  shortLabel:`${specification.label} · adesão integral derivada`,sourceScope:specification.scope,localScope,
  adaptation:ropNormative,criterion:`${specification.scope} ${localScope} ${ropNormative}`,
  sources:Object.freeze(sources)});
 return Object.freeze({id,title,areaId:area.id,areaTitle:area.title,direction:'higher',
  periodicity:specification.periodicity||'monthly',pendingDefinition:false,benchmark,
  definition:Object.freeze({numerator:specification.numerator,denominator:specification.denominator,
   note:`${specification.note} ${ropEmptyBase} ${ropLegacyNote}`})});
}

export const ROP_INDICATORS=Object.freeze(ropIndicatorAreas.flatMap(area=>area.items.map(([id,title])=>ropIndicator(area,id,title))));
export const getRopIndicator=id=>ROP_INDICATORS.find(item=>item.id===id)||null;
