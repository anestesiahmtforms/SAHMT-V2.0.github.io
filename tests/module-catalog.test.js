import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createModule} from '../scripts/modules.mjs';
import {readModules, catalogSource} from '../scripts/lib/module-catalog.js';

function prepare(t) {
  const root=mkdtempSync(join(tmpdir(),'sahmt-catalog-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const id='biblioteca', dir=createModule(root,id,'Biblioteca');
  const manifest=join(dir,'module.json'), file=join(dir,'index.js');
  const change=fields=>writeFileSync(manifest,JSON.stringify({...JSON.parse(readFileSync(manifest)),...fields}));
  return {root,dir,file,change,id};
}

test('Codex cria rascunho privado, sem código publicado, sem sobrescrever outros módulos',t=>{
  const {root,id}=prepare(t);
  for (const value of ['../escape','A','nul','x/novo','a--a',id]) assert.throws(()=>createModule(root,value,'Teste'));
  const items=readModules(root);
  assert.equal(items[0].enabled,false);
  assert.equal(items[0].access,'admin');
  assert.doesNotMatch(catalogSource(items,'FA'),/biblioteca/);
});

test('ativação exige pasta registrada, implementação, teste e carregamento separado da FB',t=>{
  const {root,file,change,id}=prepare(t);
  change({enabled:true,folder:'inexistente'});
  assert.throws(()=>readModules(root),/pasta/);
  change({folder:'consultas'});
  assert.throws(()=>readModules(root),/modelo/);
  writeFileSync(file,'export function mount(panel){panel.textContent="Teste"}');
  assert.throws(()=>readModules(root),/teste/);
  mkdirSync(join(root,'tests/modules'),{recursive:true});
  writeFileSync(join(root,'tests/modules/'+id+'.test.js'),"import test from 'node:test';test('leitura',()=>{});");
  assert.match(catalogSource(readModules(root),'FA'),/import\('\/src\/modules\/biblioteca\/index.js'\)/);
  assert.doesNotMatch(catalogSource(readModules(root),'FB'),/biblioteca/);
  change({actions:['save'],scoreRules:['regra-inexistente']});
  assert.throws(()=>readModules(root),/Central/);
  change({scoreRules:['fi-quiz-bonus']});
  assert.throws(()=>readModules(root),/revisão/);
});

test('o catálogo rejeita consultas diretas, relógios, scripts remotos e edição local de pontos',t=>{
  const {root,dir}=prepare(t);
  for(const code of ['onSnapshot(ref)',"window['fetch'](url)",'setInterval(update,1000)','saveScoreRule()',
    "import x from 'firebase/firestore'","import('https://example.org/x.js')",'panel.innerHTML = value']) {
    writeFileSync(join(dir,'helper.js'),code);
    assert.throws(()=>readModules(root));
  }
});
