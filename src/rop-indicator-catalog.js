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
