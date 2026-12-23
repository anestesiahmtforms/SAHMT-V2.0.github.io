// References adopted for SAHMT on 2026-12-07. Published goals, observed
// references and derived full-adherence goals remain explicitly distinct.
const sources={
 rop:{title:'Accreditation Canada — Required Organizational Practices, manual de 2021',url:'https://vitalitenb.ca/images/files/documents/medecins/2021_rop_handbook.pdf'},
 abbreviations:{title:'ISMP Canada — atualização de 2025 da lista de abreviaturas perigosas',url:'https://ismpcanada.ca/bulletin/dangerous-abbreviations/'},
 cpd:{title:'ANZCA — requisitos do programa de desenvolvimento profissional continuado',url:'https://libguides.anzca.edu.au/cpd'},
 education:{title:'DBTH NHS — Job Planning for Consultants and SAS Doctors, 2025, página 39',url:'https://www.dbth.nhs.uk/wp-content/uploads/2025/12/CORP-EMP-65-v.1-Job-Planning-for-Consultants-and-SAS-Doctors-1.pdf#page=39'},
 administration:{title:'DBTH NHS — Job Planning for Consultants and SAS Doctors, 2025, página 45',url:'https://www.dbth.nhs.uk/wp-content/uploads/2025/12/CORP-EMP-65-v.1-Job-Planning-for-Consultants-and-SAS-Doctors-1.pdf#page=45'},
 access:{title:'AAFP/FPM — A Dashboard for Problem-Solving Patient Access and Physician Staffing Issues, 2023',url:'https://www.aafp.org/fpm/2023/1100/access-staffing-dashboard'},
 communication:{title:'AHRQ — SOPS Hospital Survey 2.0, relatório de 2024, página 24',url:'https://www.ahrq.gov/sites/default/files/wysiwyg/sops/databases/hospital/2024-hospital-database-report-ptI.pdf#page=24'},
 finance:{title:'North Tees and Hartlepool NHS — regimento do Finance Committee, seções 4 e 6',url:'https://www.nth.nhs.uk/resources/finance-committee/'}
};
const labels={
 PUBLISHED_TARGET:'Meta publicada adotada — adaptação institucional',
 OBSERVED_REFERENCE:'Referência observada adotada como meta — adaptação institucional',
 NORMATIVE_REQUIREMENT:'Adesão integral derivada de recomendação internacional'
};
const descriptors={
 PUBLISHED_TARGET:'meta publicada adaptada',
 OBSERVED_REFERENCE:'referência observada adotada como meta',
 NORMATIVE_REQUIREMENT:'adesão integral derivada'
};
const emptyBase='Sem observações elegíveis, o resultado permanece sem base de cálculo; ausência de registro não equivale a zero.';
const normative='A meta de 100% foi derivada do cumprimento integral da prática. Não é média de hospitais acreditados nem tolerância percentual publicada pela Qmentum.';
const opportunityNote='Contar oportunidades profissional × reunião previstas e elegíveis; documentar afastamentos e exclusões antes da apuração. Acompanhar também a participação individual. '+emptyBase;
function adopted({id,title,target=1,direction='higher',referenceType='NORMATIVE_REQUIREMENT',sourceIds=['rop'],shortLabel,sourceScope,localScope,adaptation,numerator,denominator,note=emptyBase,periodicity='monthly',recommendedRange}){
 const benchmark={target,targetInclusive:true,origin:'ADOPTED_INTERNATIONAL_TARGET',originLabel:labels[referenceType],referenceType,
  referenceVersion:'strategic-targets-2026-12-07',adoptedOn:'2026-12-07',
  shortLabel:`${shortLabel} · ${descriptors[referenceType]}`,sourceScope,localScope,adaptation,
  criterion:`${sourceScope} ${localScope} ${adaptation}`,
  sources:Object.freeze(sourceIds.map(key=>Object.freeze({...sources[key]}))),
  ...(recommendedRange?{recommendedRange:Object.freeze({...recommendedRange})}:{})};
 return Object.freeze({id,title,direction,periodicity,pendingDefinition:false,
  benchmark:Object.freeze(benchmark),definition:Object.freeze({numerator,denominator,note})});
}
function pending(id,title){
 return Object.freeze({id,title,direction:null,periodicity:null,pendingDefinition:true,
  benchmark:Object.freeze({target:null,targetInclusive:true,origin:'PENDING_DEFINITION',originLabel:'Aguardando proposta do SAHMT',
   referenceType:'PENDING_DEFINITION',referenceVersion:'strategic-targets-2026-12-07',adoptedOn:null,
   shortLabel:'Meta aguardando proposta do SAHMT',criterion:'Meta e definição de cálculo aguardando a proposta do SAHMT, conforme solicitado.',sources:Object.freeze([])}),
  definition:Object.freeze({numerator:'A definir após a proposta do SAHMT.',denominator:'A definir após a proposta do SAHMT.',note:'Este indicador foi reservado para definição posterior pelo SAHMT. Nenhuma meta provisória foi atribuída.'})});
}

// Keep historical definitions separate from the current planning menu.
export const STRATEGIC_RECORD_DEFINITIONS=Object.freeze([
 adopted({id:'strategic-controle-de-narcoticos',title:'ANEST - % Adesão à ROP de Controle de Narcóticos',shortLabel:'Accreditation Canada · segurança de narcóticos',
  sourceScope:'O manual ROP 2021 orienta auditoria da disponibilidade de opioides e controle de apresentações de maior risco, com exceções justificadas e autorizadas.',
  localScope:'SAHMT: proporção de itens de controle de narcóticos auditados em conformidade com o protocolo aplicável.',
  adaptation:normative+' O checklist local deve explicitar os controles auditados; esta taxa não mede consumo de opioides ou incidência de desvio.',
  numerator:'Itens aplicáveis de controle de narcóticos auditados e conformes.',denominator:'Total de itens aplicáveis de controle de narcóticos auditados.'}),
 adopted({id:'strategic-abreviaturas-perigosas',title:'ANEST - % Adesão a ROP Abreviaturas Perigosas',sourceIds:['abbreviations','rop'],shortLabel:'ISMP Canada · abreviaturas perigosas',
  sourceScope:'A lista ISMP Canada de 2025 recomenda eliminar abreviaturas, símbolos e designações de dose com risco de erro na comunicação de medicamentos.',
  localScope:'SAHMT: proporção de registros auditados sem qualquer abreviatura proibida pela lista institucional.',
  adaptation:normative+' Compatibilizar a lista local com as recomendações e manter a mesma unidade de auditoria em todos os meses.',
  numerator:'Registros de medicamentos auditados sem abreviaturas proibidas.',denominator:'Total de registros de medicamentos elegíveis auditados.'}),
 adopted({id:'strategic-transferencia-de-informacao',title:'ANEST - Conformidade de auditoria: Protocolo de Transferência de Informação nas Transições do Cuidado',shortLabel:'Accreditation Canada · transições do cuidado',
  sourceScope:'O manual ROP 2021 requer informação relevante padronizada e comunicada nas transições do cuidado.',
  localScope:'SAHMT: transições auditadas com todos os elementos aplicáveis do protocolo documentados e comunicados.',
  adaptation:normative+' Definir previamente os elementos e as transições elegíveis; a presença de um formulário isolado não comprova comunicação efetiva.',
  numerator:'Transições auditadas conformes em todos os elementos aplicáveis.',denominator:'Total de transições do cuidado elegíveis auditadas.'}),
 adopted({id:'strategic-seguranca-cirurgica',title:'ANEST - Conformidade de auditoria: Protocolo de Segurança na Assistência Cirúrgica',shortLabel:'Accreditation Canada · cirurgia segura',
  sourceScope:'O manual ROP 2021 recomenda checklist de cirurgia segura em cada procedimento elegível, nas etapas pertinentes.',
  localScope:'SAHMT: procedimentos auditados com execução conforme de todas as etapas aplicáveis do protocolo.',
  adaptation:normative+' Confirmar a execução das etapas, a cobertura dos elegíveis e as exceções documentadas; não contar apenas formulários preenchidos.',
  numerator:'Procedimentos auditados com todas as etapas aplicáveis conformes.',denominator:'Total de procedimentos cirúrgicos elegíveis auditados.'}),
 adopted({id:'strategic-protocolo-de-identificacao',title:'ANEST - Conformidade de Auditoria: Protocolo de Identificação',shortLabel:'Accreditation Canada · identificação',
  sourceScope:'O manual ROP 2021 requer pelo menos dois identificadores pessoais para confirmar o destinatário do cuidado.',
  localScope:'SAHMT: oportunidades auditadas de identificação com verificação conforme do protocolo institucional.',
  adaptation:normative+' Usar identificadores pessoais; quarto e leito não substituem a identificação do paciente.',
  numerator:'Oportunidades auditadas com identificação conforme o protocolo.',denominator:'Total de oportunidades elegíveis de identificação auditadas.'}),
 adopted({id:'strategic-sbar-anestesico',title:'ANEST - % Adesão a ROP Transferência de Informação - SBAR Anestésico',shortLabel:'Accreditation Canada · transferência estruturada',
  sourceScope:'O manual ROP 2021 apresenta SBAR como ferramenta possível para padronizar transferências de informação.',
  localScope:'SAHMT: passagens anestésicas elegíveis auditadas com os quatro componentes SBAR completos e comunicados.',
  adaptation:normative+' A escolha de SBAR e a meta de uso integral são adaptações locais; a fonte não exige exclusivamente esse instrumento.',
  numerator:'Passagens anestésicas auditadas com SBAR completo e comunicado.',denominator:'Total de passagens anestésicas elegíveis auditadas.'}),
 adopted({id:'strategic-educacao-continuada',title:'ANEST - % Adesão ao Programa de Educação Continuada',sourceIds:['cpd'],shortLabel:'ANZCA · desenvolvimento profissional',periodicity:'annual',
  sourceScope:'O programa ANZCA prevê ao menos 50 horas anuais de CPD, distribuídas entre avaliação da prática, conhecimentos e atividades flexíveis, além dos componentes obrigatórios.',
  localScope:'SAHMT: profissionais elegíveis que concluíram o programa anual adotado, com evidência da carga e dos componentes exigidos.',
  adaptation:'Meta de 100% derivada da adesão integral ao programa, não percentual de presença em todas as aulas. A adaptação não equivale a certificação ANZCA.',
  numerator:'Profissionais elegíveis com conclusão comprovada do programa anual.',denominator:'Total de profissionais elegíveis ao programa no ano.',
  note:'Meta anual: pelo menos 25 horas de avaliação da prática (incluindo 5 de desempenho e 5 de resultados), 12,5 horas de conhecimentos e 12,5 horas adicionais, com os demais requisitos obrigatórios aplicáveis. Acompanhamento mensal não torna obrigações anuais futuras vencidas. '+emptyBase}),
 adopted({id:'strategic-reunioes-clinicas',title:'ANEST - % Participação da Equipe nas Reuniões Clínicas da Anestesiologia',target:.75,referenceType:'PUBLISHED_TARGET',sourceIds:['education'],shortLabel:'DBTH NHS · reuniões educacionais',
  sourceScope:'A política DBTH NHS de 2025 estabelece presença mínima de 75% nas reuniões educacionais para consultants e SAS doctors.',
  localScope:'SAHMT: presenças nas reuniões clínicas de anestesiologia em relação às oportunidades elegíveis previstas.',
  adaptation:'Aplicação da meta de um hospital britânico à equipe local, com oportunidades e afastamentos definidos; não é padrão universal de hospitais acreditados.',
  numerator:'Presenças comprovadas em reuniões clínicas educacionais.',denominator:'Total de oportunidades profissional × reunião clínica elegíveis.',note:opportunityNote}),
 adopted({id:'strategic-absenteismo-dos-clientes',title:'ANEST - Índice de Absenteísmo dos Clientes',target:.05,direction:'lower',referenceType:'PUBLISHED_TARGET',sourceIds:['access'],shortLabel:'AAFP/FPM · absenteísmo',
  sourceScope:'O painel de gestão ambulatorial publicado pela AAFP/FPM em 2023 propõe no-show de até 5%.',
  localScope:'SAHMT: consultas agendadas elegíveis em que o paciente não compareceu, sem cancelamento prévio.',
  adaptation:'Referência de gestão de atenção primária adaptada ao ambulatório pré-anestésico; não é resultado específico de hospitais Qmentum.',
  numerator:'Consultas elegíveis com ausência do paciente sem cancelamento prévio.',denominator:'Total de consultas agendadas elegíveis, comparecidas ou com falta.',
  note:'Excluir cancelamentos prévios e encaixes não agendados do denominador; aplicar o mesmo critério de cancelamento em todos os meses. '+emptyBase}),
 pending('strategic-encaixe-no-ambulatorio','ANEST - % Encaixe no Ambulatório'),
 pending('strategic-retorno-no-ambulatorio','ANEST - Taxa de Retorno no Ambulatório'),
 adopted({id:'strategic-ocupacao-das-agendas',title:'ANEST - Taxa de Ocupação das Agendas',target:.95,direction:'lower',referenceType:'PUBLISHED_TARGET',sourceIds:['access'],shortLabel:'AAFP/FPM · ocupação de agendas',recommendedRange:{min:.90,max:.95},
  sourceScope:'A AAFP/FPM propõe meta de ocupação de 95%, com faixa operacional ideal de 90% a 95% do tempo ofertado.',
  localScope:'SAHMT: tempo equivalente de consultas efetivamente realizadas em relação ao tempo de agenda disponibilizado.',
  adaptation:'A linha de 95% representa o limite superior da faixa, não um mínimo. Ocupação abaixo de 90% também requer avaliação de subutilização; menor ocupação não significa melhor desempenho.',
  numerator:'Minutos equivalentes de consultas realizadas, incluindo encaixes.',denominator:'Total de minutos de consulta disponibilizados na agenda.',
  note:'Faixa de referência: 90% a 95%. Ponderar consultas pela duração do horário oferecido, excluir faltas do numerador e usar vagas apenas quando tiverem duração igual. '+emptyBase}),
 adopted({id:'strategic-politica-de-comunicacao',title:'ANEST - % Percepção Positiva da Política de Comunicação',target:.77,referenceType:'OBSERVED_REFERENCE',sourceIds:['communication'],shortLabel:'AHRQ SOPS 2024 · abertura da comunicação',
  sourceScope:'O relatório hospitalar AHRQ SOPS 2.0 de 2024 apresenta média de 77% de respostas positivas em Communication Openness.',
  localScope:'SAHMT: respostas positivas aos itens definidos para avaliar a comunicação, em relação às respostas válidas.',
  adaptation:'Resultado observado adotado como meta. O instrumento original avalia abertura para falar sobre segurança; um questionário sobre política de comunicação ampla não é medida equivalente.',
  numerator:'Respostas positivas aos itens definidos da pesquisa de comunicação.',denominator:'Total de respostas válidas aos mesmos itens da pesquisa.',
  note:'Manter perguntas, escala e regras de respostas positivas constantes; excluir respostas ausentes ou não aplicáveis e inverter itens negativos quando previsto. '+emptyBase}),
 adopted({id:'strategic-reunioes-com-faturamento',title:'ANEST - Cumprimento do Cronograma de Reuniões com os Serviços de Faturamento',sourceIds:['finance'],shortLabel:'North Tees NHS · governança financeira',
  sourceScope:'O regimento do Finance Committee de North Tees e Hartlepool NHS prevê reuniões mensais e registro das deliberações em ata.',
  localScope:'SAHMT: execução documentada das reuniões com os serviços de faturamento previstas e já devidas no período.',
  adaptation:'Meta de 100% derivada do cumprimento do calendário. A adaptação de comissão financeira hospitalar para reuniões com faturamento não é benchmark percentual publicado.',
  numerator:'Reuniões previstas já realizadas e documentadas em ata.',denominator:'Total de reuniões previstas cujo prazo já venceu no período.',
  note:'Não incluir reuniões futuras como descumpridas nem contar encontros extras para compensar reuniões previstas não realizadas. '+emptyBase}),
 adopted({id:'strategic-eventos-da-anestesiologia',title:'ANEST - % Participação da Equipe nos Eventos da Anestesiologia',target:.75,referenceType:'PUBLISHED_TARGET',sourceIds:['education'],shortLabel:'DBTH NHS · plano de eventos educacionais',
  sourceScope:'A política DBTH NHS de 2025 inclui cursos e conferências nas atividades educacionais e estabelece presença mínima de 75% nas reuniões educacionais.',
  localScope:'SAHMT: presenças comprovadas nos eventos externos previstos no plano de educação, por oportunidades profissional × evento elegíveis.',
  adaptation:'Os 75% foram adaptados ao plano de eventos. A fonte não publica meta isolada para congressos nem percentual de médicos com participação em pelo menos um evento.',
  numerator:'Presenças comprovadas nos eventos externos previstos no plano.',denominator:'Total de oportunidades profissional × evento previstas e elegíveis.',note:opportunityNote.replaceAll('reunião','evento')}),
 adopted({id:'strategic-reunioes-administrativas',title:'ANEST - % Participação da Equipe nas Reuniões Administrativas da Anestesiologia',target:.75,referenceType:'PUBLISHED_TARGET',sourceIds:['administration'],shortLabel:'DBTH NHS · reuniões administrativas',
  sourceScope:'A política DBTH NHS de 2025 estabelece presença de 75% nas reuniões divisionais para o Lead Clinician.',
  localScope:'SAHMT: presenças nas reuniões administrativas em relação às oportunidades elegíveis programadas para a equipe.',
  adaptation:'O percentual publicado para liderança clínica foi estendido à equipe local; população e tipo de reunião diferem da fonte.',
  numerator:'Presenças comprovadas em reuniões administrativas.',denominator:'Total de oportunidades profissional × reunião administrativa elegíveis.',note:opportunityNote}),
 pending('strategic-faturamento','ANEST - % Faturamento')
]);

// Institutional numbering intentionally skips 2. Never reuse a measurement
// or its benchmark for a different activity (e.g. courses vs social events).
const planning=[
 [1,'reunioes-administrativas','Participação da equipe nas reuniões administrativas'],
 [3,'faturamento','Faturamento'],
 [4,'reunioes-clinicas','Participação da equipe nas reuniões clínicas'],
 [5,'educacao-continuada','Participação da equipe no programa de educação continuada'],
 [6,'eventos-sociais','Participação da equipe nos eventos sociais da anestesiologia'],
 [7,'politica-de-comunicacao','Efetividade da política de comunicação'],
 [8,'satisfacao-dos-clientes','Pesquisa de satisfação dos clientes da anestesiologia'],
 [9,'ocupacao-das-agendas','Taxa de ocupação das agendas da consulta pré-anestésica'],
 [10,'absenteismo-dos-clientes','Índice de absenteísmo dos clientes cirúrgicos na consulta pré-anestésica'],
 [11,'encaixe-no-ambulatorio','Encaixes no ambulatório'],
 [12,'retorno-no-ambulatorio','Taxa de retorno no ambulatório de consulta pré-anestésica'],
 [13,'auditoria-consulta-pre-anestesica','Conformidade da auditoria clínica do protocolo de consulta pré-anestésica'],
 [14,'recomendacoes-qmentum','Cumprimento das recomendações do projeto Qmentum']
];
export const STRATEGIC_INDICATORS=Object.freeze(planning.map(([number,key,name])=>{
 const id='strategic-'+key,title=number+' – '+name;
 const definition=STRATEGIC_RECORD_DEFINITIONS.find(item=>item.id===id);
 return Object.freeze({...definition||pending(id,title),number,title});
}));
export const getStrategicIndicator=id=>STRATEGIC_INDICATORS.find(item=>item.id===id)||null;
