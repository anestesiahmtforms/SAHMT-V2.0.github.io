export const safetyId='relatorios-trimestrais';
export const indicators=[
 [
  "Número de Incidentes Relacionados a Assistência da anestesiologia",
  "-"
 ],
 [
  "% Conformidade Auditoria Protocolo Identificação do Paciente (Semestral)",
  "90%"
 ],
 [
  "% Conformidade Protocolo de Transferência de Informação nas Transições do Cuidado (Semestral)",
  "90%"
 ],
 [
  "% Conformidade Protocolo Segurança na Prescrição, no Uso e na Administração de Medicamentos (Semestral)",
  "90%"
 ],
 [
  "% Conformidade Auditoria Protocolo Prevenção Queda (Semestral)",
  ""
 ],
 [
  "% Conformidade Auditoria Protocolo Prevenção LP (Semestral)",
  "90%"
 ],
 [
  "% Conformidade Auditoria Protocolo de Higiene de Mãos",
  "90%"
 ],
 [
  "% Conformidade Auditoria Protocolo de Prevenção de TEV",
  "75%"
 ],
 [
  "% Conformidade ROP Medicamento de Alto Risco",
  "80%"
 ],
 [
  "% Efetividade do Protocolo de Cirurgia Segura",
  "-"
 ],
 [
  "% Adesão ao Protocolo de Antibioticoprofilaxia cirúrgica",
  "95%"
 ],
 [
  "% Adesão ROP Controle de Narcóticos",
  ""
 ],
 [
  "% Adesão ROP Controle de Eletrólito Concentrado",
  ""
 ],
 [
  "% Adesão ROP Abreviaturas Perigosas",
  "95%"
 ],
 [
  "",
  ""
 ],
 [
  "",
  "-"
 ],
 [
  "",
  "-"
 ],
 [
  "",
  "-"
 ],
 [
  "",
  "-"
 ],
 [
  "",
  ""
 ]
];
export const months='Jan Fev Mar Abr Mai Jun Jul Ago Set Out Nov Dez'.split(' ');
export const headings=['Recomendação','Por quê?','Como','Validação','Status'];
export const notes=['Oportunidades de melhoria identificadas','Ações planejadas','Melhorias alcançadas','Parecer da Alta Direção'];
export const fields=Object.freeze(Object.fromEntries([
 ['followup',2000],['carry',420],['basis',12],['manual',400],
 ...months.flatMap((_,i)=>[['p'+i,80],['r'+i,80]]),
 ...indicators.flatMap((_,i)=>['name','goal','a','b','c'].map(k=>[k+i,k==='name'?300:70])),
 ...notes.map((_,i)=>['note'+i,4000]),
 ...Array.from({length:15},(_,i)=>['rec'+i,900])
]));
export function validSafety(data){
 return !!data&&typeof data==='object'&&!Array.isArray(data)&&Object.keys(data).length===Object.keys(fields).length&&
 Object.entries(fields).every(([k,max])=>typeof data[k]==='string'&&data[k].length<=max&&!data[k].includes('\0'));
}

export function safetyCsv(item,d){
  const quarter=months.slice(3*item.q-3,3*item.q);
  const rows=[['Relatório trimestral de segurança',item.label],['Cronograma anual do NSP',...months],
   ['Planejada',...months.map((_,i)=>d['p'+i])],['Realizada',...months.map((_,i)=>d['r'+i])],
   ['Acompanhamento do trimestre anterior',d.carry,d.followup],
   ['Incidentes · critério',d.basis==='registration'?'Mês do registro':'Mês do evento'],['Indicador','Meta',...quarter.map(m=>m+' '+item.year)],...indicators.map((_,i)=>['name','goal','a','b','c'].map(k=>d[k+i])),
   ...notes.slice(0,3).map((title,i)=>[title,d['note'+i]]),['Recomendações para a Alta Direção'],headings,
   ...[0,1,2].map(i=>headings.map((_,j)=>d['rec'+(5*i+j)])),[notes[3],d.note3]];
  return rows.map(row=>row.map(v=>'"'+(/^\s*[=+@-]/.test(v)&&v!=='-'?"'":'')+v.replaceAll('"','""')+'"').join(';')).join('\r\n');
}
