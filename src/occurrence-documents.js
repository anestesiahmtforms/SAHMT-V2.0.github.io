import {occurrenceTime} from './occurrence-time.js';
import {strFromU8,strToU8,unzipSync,zipSync} from 'fflate';
import {occurrenceProtocol,getOccurrenceForm,occurrenceOrderedInputFields} from './occurrence-schema.js';
import {normalizeOccurrencePreparationQuestions,normalizeOccurrenceOpenQuestions,
  OCCURRENCE_OPEN_PROMPTS,OCCURRENCE_OPEN_QUESTION_COUNT} from './occurrence-questionnaire.js';
import {formatDisplayDate} from './date-format.js';

export const OCCURRENCE_WORD_MAX_BYTES=700*1024;
export const WORD_TYPE='application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const xml=value=>String(value??'').replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,'')
  .replace(/[&<>]/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[char]));
const paragraph=(text,style='')=>'<w:p>'+(style?'<w:pPr><w:pStyle w:val="'+style+'"/></w:pPr>':'')+
  '<w:r>'+String(text??'').split(/\r?\n/).map(line=>'<w:t xml:space="preserve">'+xml(line)+'</w:t>').join('<w:br/>')+'</w:r></w:p>';
const w='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
const relationships=items=>'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+items+'</Relationships>';

export function occurrenceWord(title,sections) {
  const body=[paragraph(title,'Title'),...sections.flatMap(({heading,lines},index)=>[
    ...(index?['<w:p><w:r><w:br w:type="page"/></w:r></w:p>']:[]),
    paragraph(heading,'Heading1'),...lines.map(line=>paragraph(line))
  ])].join('');
  const styles='<w:styles xmlns:w="'+w+'"><w:docDefaults><w:rPrDefault><w:rPr>'+
    '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="24"/><w:lang w:val="pt-BR"/>'+
    '</w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/>'+
    '</w:pPr></w:pPrDefault></w:docDefaults>'+
    [['Title','Title',36],['Heading1','heading 1',30]].map(([id,name,size])=>
      '<w:style w:type="paragraph" w:styleId="'+id+'"><w:name w:val="'+name+'"/><w:pPr><w:keepNext/>'+
      (id==='Heading1'?'<w:outlineLvl w:val="0"/>':'')+'</w:pPr><w:rPr><w:b/><w:sz w:val="'+size+'"/></w:rPr></w:style>'
    ).join('')+'</w:styles>';
  return zipSync(Object.fromEntries(Object.entries({
    '[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'+
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'+
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'+
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>',
    '_rels/.rels':relationships('<Relationship Id="rId1" Type="'+rel+'officeDocument" Target="word/document.xml"/>'),
    'word/_rels/document.xml.rels':relationships('<Relationship Id="rId1" Type="'+rel+'styles" Target="styles.xml"/>'),
    'word/styles.xml':styles,
    'word/document.xml':'<w:document xmlns:w="'+w+'"><w:body>'+body+
      '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>'+
      '</w:body></w:document>'
  }).map(([path,content])=>[path,strToU8(content)])));
}

export function occurrenceReportSection(entry,context={}) {
  const form=getOccurrenceForm(entry.formId);
  const values={...entry.classification,...entry.details,...context,eventDate:entry.occurredOn,
    occurrence:entry.title,description:entry.description};
  const lines=[form.title,...(occurrenceTime(entry.createdAt)?['Registro — '+occurrenceTime(entry.createdAt)]:[]),...occurrenceOrderedInputFields(form).flatMap(({id,label})=>{
    const value=values[id];
    return typeof value==='string'&&value.trim()?[label+' — '+(id==='eventDate'?formatDisplayDate(value):value)]:[];
  })];
  if(entry.preparedDescription)lines.push('Análise pela equipe publicada',entry.preparedDescription);
  return {heading:occurrenceProtocol(entry),lines};
}

export function occurrenceResponseSection(entry,{questions,entries,legacy,responseMode}) {
  const open=responseMode==='open';
  const lines=[...(entry.preparedDescription?['Relato apresentado à equipe',entry.preparedDescription]:[]),
    'Respostas recebidas: '+(entries.length+legacy.length)];
  if(!open)questions.forEach(({prompt,options},index)=>{
    lines.push((index+1)+'. '+prompt,...options.map((option,n)=>
      option+' — '+entries.filter(item=>item.answers?.[index]===n+1).length+' voto(s)'));
  });
  for(const [index,item] of entries.entries()){
    lines.push('Resposta '+(index+1),...(occurrenceTime(item.submittedAt)?[occurrenceTime(item.submittedAt)]:[]),...questions.map(({prompt,options},n)=>{
      const answer=item.answers?.[n];
      return (n+1)+'. '+(open?prompt+'\n'+(answer||'Sem resposta'):options[answer-1]||'Sem resposta');
    }),...(item.comment?['Comentário — '+item.comment]:[]));
  }
  for(const item of legacy){
    if(occurrenceTime(item.updatedAt))lines.push(occurrenceTime(item.updatedAt));
    for(const value of Object.values(item.analysis??{}))if(typeof value==='string')lines.push(value);
  }
  return {heading:occurrenceProtocol(entry),lines};
}

export function occurrencePreparationTemplate(entry) {
  return {heading:'PROTOCOLO: '+occurrenceProtocol(entry),lines:[
    'RELATO', 'Substitua esta linha pelo relato formatado para a equipe.',
    ...OCCURRENCE_OPEN_PROMPTS.map(prompt=>'PERGUNTA ABERTA: '+prompt)
  ]};
}

export function occurrenceFinalTemplate(entry) {
  return {heading:'PROTOCOLO: '+occurrenceProtocol(entry),lines:[
    'ANÁLISE FINAL','Substitua esta linha pela análise final para a equipe.',
    'PLANO DE AÇÃO','Substitua esta linha pelo plano de ação único, em um só parágrafo.'
  ]};
}

function normalizedHeading(value) {
  return value.normalize('NFD').replace(/\p{M}/gu,'').toUpperCase();
}

export function readOccurrenceWordLines(bytes) {
  let entries=0;
  const parts=unzipSync(bytes,{filter(file){
    if(++entries>120||/vbaProject|^word\/embeddings\//i.test(file.name))
      throw Error('Use um documento Word simples, sem macros nem arquivos incorporados.');
    if(file.name!=='word/document.xml')return false;
    if(file.originalSize>1024*1024)throw Error('O texto do documento é muito extenso.');
    return true;
  }});
  if(!parts['word/document.xml'])throw Error('O arquivo precisa ser um documento Word (.docx).');
  const source=strFromU8(parts['word/document.xml']);
  if(/<!DOCTYPE|<!ENTITY/i.test(source))throw Error('O documento contém uma estrutura incompatível.');
  const tree=new DOMParser().parseFromString(source,'application/xml');
  const body=tree.getElementsByTagNameNS(w,'body')[0];
  if(!body||tree.querySelector('parsererror'))throw Error('Não foi possível ler o documento Word.');
  return [...body.getElementsByTagNameNS(w,'p')].flatMap(p=>{
    const value=[...p.getElementsByTagNameNS(w,'*')].map(node=>
      node.localName==='t'?node.textContent:node.localName==='br'?'\n':node.localName==='tab'?' ':'').join('');
    return value.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  });
}

export async function importOccurrenceWord(file,records,stage,options) {
  if(!file||!/\.docx$/i.test(file.name)||file.size<8||file.size>OCCURRENCE_WORD_MAX_BYTES)
    throw Error('Selecione um arquivo Word (.docx) de até 700 KB.');
  const lines=readOccurrenceWordLines(new Uint8Array(await file.arrayBuffer()));
  return parseOccurrenceWordLines(lines,records,stage,options);
}

export function parseOccurrenceWordLines(lines,records,stage,{requirePlan=false}={}) {
  const markers=lines.filter(line=>/^PROTOCOLO\s*:/i.test(line));
  if(markers.length!==1)throw Error('Use um arquivo por GRA, com uma única linha PROTOCOLO.');
  const protocol=markers[0].split(':').slice(1).join(':').trim().toUpperCase();
  const entry=records.find(record=>occurrenceProtocol(record)===protocol);
  if(!entry)throw Error('O protocolo '+protocol+' não pertence à pasta ou não está disponível nesta etapa.');
  const content=lines.slice(lines.indexOf(markers[0])+1);
  const narrative=[],questions=[],actions=[];
  let inActions=false,responseMode;
  for(const line of content){
    const heading=normalizedHeading(line);
    if(stage==='final'){
      if(/^(ACOES (PROPOSTAS|DE MELHORIA)|PLANO DE ACAO):?$/.test(heading)){inActions=true;continue;}
      if(/^ANALISE FINAL:?$/.test(heading))continue;
      (inActions?actions:narrative).push(inActions?line.replace(/^(?:[0-9]+[.)]|[-•])\s+/,''):line);
      continue;
    }
    if(/^(RELATO|PRE-ANALISE|ANALISE PELA EQUIPE):?$/.test(heading))continue;
    const marker=/^PERGUNTA( ABERTA)?(?:\s+\d+)?\s*:/i.exec(line);
    if(marker){
      const mode=marker[1]?'open':'choice';
      if(responseMode&&responseMode!==mode)throw Error('Use somente perguntas abertas ou somente perguntas com alternativas no mesmo arquivo.');
      responseMode=mode;
      questions.push({prompt:line.slice(line.indexOf(':')+1).trim(),options:[]});continue;
    }
    const option=/^([A-E])[.)]\s+(.+)$/i.exec(line);
    if(questions.length&&option){
      if(responseMode==='open')throw Error('Pergunta aberta recebe uma resposta em texto.');
      if(option[1].toUpperCase().charCodeAt(0)!==65+questions.at(-1).options.length)
        throw Error('Em cada pergunta, numere as alternativas com A), B), C) e assim por diante.');
      questions.at(-1).options.push(option[2]);continue;
    }
    if(questions.length)throw Error(responseMode==='open'?'Depois da primeira pergunta aberta, inclua somente as outras perguntas.':
      'Depois da primeira PERGUNTA, use somente perguntas e alternativas identificadas.');
    narrative.push(line);
  }
  const text=narrative.join('\n\n');
  if(!text||text.length>(stage==='final'?20000:5000)||narrative.some(line=>/^Substitua esta linha/i.test(line)))
    throw Error(stage==='final'?'Preencha o texto da análise final (até 20.000 caracteres).':'Preencha a análise pela equipe (até 5.000 caracteres).');
  if(actions.length>8||actions.some(action=>!action||action.length>500||/^Substitua esta linha/i.test(action)))
    throw Error('Inclua até oito ações de até 500 caracteres, uma por parágrafo.');
  if(stage==='final'&&requirePlan&&actions.length!==1)
    throw Error('Inclua um plano de ação único sob o título PLANO DE AÇÃO.');
  if(questions.some(question=>/^Digite a pergunta \d+$/i.test(question.prompt))||
    questions.some(question=>question.options.some(option=>/^(Primeira|Segunda|Terceira) alternativa$/i.test(option))))
    throw Error('Substitua as perguntas e as alternativas do modelo.');
  if(responseMode==='open'&&questions.length!==OCCURRENCE_OPEN_QUESTION_COUNT)
    throw Error('Inclua três perguntas abertas sobre a ocorrência, os impactos e a melhoria.');
  if(stage==='preparation'&&responseMode!=='open'&&questions.length!==(entry.formId==='F08'?4:5))
    throw Error(entry.formId==='F08'?'Inclua 4 perguntas conforme o modelo.':'Inclua 5 perguntas conforme o modelo.');
  const normalized=stage==='final'?[]:responseMode==='open'?normalizeOccurrenceOpenQuestions(questions):
    normalizeOccurrencePreparationQuestions(questions,entry.formId,{requireThreeImprovementOptions:true});
  const documentBytes=occurrenceWord(stage==='final'?'Análise final':'Análise pela equipe',[{heading:protocol,
    lines:[...narrative,...normalized.flatMap(({prompt,options},index)=>[
      (index+1)+'. '+prompt,...options.map((o,n)=>String.fromCharCode(65+n)+') '+o)
    ]),...(actions.length?[actions.length===1?'Plano de ação':'Ações propostas',...actions]:[])]}]);
  return {entry,text,questions:normalized,actions,documentBytes,...(responseMode==='open'?{responseMode}:{})};
}

export function downloadOccurrenceFile(data,name,type=WORD_TYPE) {
  const url=URL.createObjectURL(new Blob([data],{type}));
  const link=document.createElement('a');
  link.href=url;
  link.download=name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
}
