import test from 'node:test';
import assert from 'node:assert/strict';
import * as documents from '../src/occurrence-documents.js';

const entry={id:'gra-fixture',origin:'app',formId:'F08',sequence:7,categorySequence:1,preparedDescription:'Relato publicado.'};
const protocol='PROTOCOLO: GRA2 001';
const prompts=['Como você entende a ocorrência?','Quais impactos você identifica?','Que melhoria você propõe?'];
const openLines=[protocol,'RELATO','Relato revisto.',...prompts.map(prompt=>'PERGUNTA ABERTA: '+prompt)];

test('Word de análise da equipe aceita três perguntas abertas e mantém a ligação com a GRA',()=>{
 const result=documents.parseOccurrenceWordLines(openLines,[entry],'preparation');
 assert.equal(result.entry,entry);
 assert.equal(result.responseMode,'open');
 assert.deepEqual(result.questions,prompts.map(prompt=>({prompt,options:[]})));
 assert.equal(result.text,'Relato revisto.');
 assert.ok(result.documentBytes.length>8);
 assert.throws(()=>documents.parseOccurrenceWordLines(openLines.slice(0,-1),[entry],'preparation'),/três/);
 assert.throws(()=>documents.parseOccurrenceWordLines([...openLines,'A) Texto'],[entry],'preparation'),/aberta/i);
});

test('o Word reúne todas as respostas abertas por participante, com o contexto da ocorrência',()=>{
 const section=documents.occurrenceResponseSection(entry,{
  questions:prompts.map(prompt=>({prompt,options:[]})),responseMode:'open',legacy:[],
  entries:[{answers:['Entendimento A','Impacto A','Melhoria A']},{answers:['Entendimento B','Impacto B','Melhoria B']}]
 });
 const output=section.lines.join('\n');
 assert.equal(section.heading,'GRA2 001');
 assert.match(output,/Relato publicado\./);
 assert.match(output,/Resposta 1[\s\S]*Entendimento A[\s\S]*Impacto A[\s\S]*Melhoria A[\s\S]*Resposta 2[\s\S]*Melhoria B/);
 assert.doesNotMatch(output,/voto\(s\)|Sem resposta/);
});

test('a análise final subjetiva exige um plano único que segue para a Central',()=>{
 const lines=[protocol,'ANÁLISE FINAL','Síntese sintética.','PLANO DE AÇÃO','Revisar a orientação da equipe.'];
 const result=documents.parseOccurrenceWordLines(lines,[entry],'final',{requirePlan:true});
 assert.equal(result.text,'Síntese sintética.');
 assert.deepEqual(result.actions,['Revisar a orientação da equipe.']);
 assert.throws(()=>documents.parseOccurrenceWordLines(lines.slice(0,3),[entry],'final',{requirePlan:true}),/plano de ação/i);
 assert.throws(()=>documents.parseOccurrenceWordLines([...lines,'Outra ação.'],[entry],'final',{requirePlan:true}),/único/i);
});
