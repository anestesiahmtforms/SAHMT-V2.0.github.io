import {existsSync, lstatSync, mkdirSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {readModules, validateId, validateTitle} from './lib/module-catalog.js';

const template = `// SAHMT_MODULE_DRAFT — substitua a tela e adicione o teste funcional antes de ativar.
// Para novos banners, siga o modelo .sahmt-banner de docs/novos-modulos.md.
// Em consultas, cadastros e importações com ano selecionável, use attachYearPicker(campo).
// A pasta da Home já recebe Ativar/Desativar. Para cada atividade filha, registre
// sua própria pasta e use activityButton(chave, botão) antes de inserir a linha.
export function mount(panel, {signal, isCurrent, request, activityButton, attachYearPicker}) {
  const message = panel.ownerDocument.createElement('p');
  message.textContent = 'Módulo em preparação.';
  panel.replaceChildren(message);
  // Passe {signal} a addEventListener. Use request apenas para ações autorizadas.
  // Após cada await, confirme isCurrent() antes de atualizar a tela.
  return () => panel.replaceChildren();
}
`;

export function createModule(root, id, title) {
  validateId(id);
  validateTitle(title);
  const parent = join(root, 'src/modules');
  const dir = join(parent, id);
  const testFile = join(root, 'tests/modules', id + '.test.js');
  if (existsSync(dir) || existsSync(testFile) || existsSync(join(root, 'src/module-adapters', id + '.js'))) {
    throw Error('O módulo, adaptador ou teste já existe. Escolha outro ID ou edite o existente.');
  }
  if (!existsSync(parent)) mkdirSync(parent, {recursive: true});
  if (!lstatSync(parent).isDirectory()) throw Error('Pasta de módulos inválida.');
  mkdirSync(dir);
  const item = {id, title, description: 'Módulo em preparação.', enabled: false,
    access: 'admin', placement: 'home', folder: null, actions: [], scoreRules: []};
  writeFileSync(join(dir, 'module.json'), JSON.stringify(item, null, 2) + '\n', {flag: 'wx'});
  writeFileSync(join(dir, 'index.js'), template, {flag: 'wx'});
  return dir;
}

function run(root, [command, id, ...words]) {
  if (command === 'new') {
    createModule(root, id, words.join(' '));
    console.log('Rascunho criado em src/modules/' + id + '. Leia AGENTS.md e docs/novos-modulos.md.');
    return;
  }
  if (command !== 'check') throw Error('Use npm run module:new -- identificador "Título" ou npm run modules:check');
  const modules = readModules(root);
  console.log('Módulos adicionais ativos:', modules.filter(m => m.enabled).length,
    '· Rascunhos:', modules.filter(m => !m.enabled).length);
  const tests = ['tests/module-catalog.test.js', 'tests/module-runtime.test.js',
    ...modules.map(m => 'tests/modules/' + m.id + '.test.js').filter(file => existsSync(join(root, file)))];
  const result = spawnSync(process.execPath, ['--test', ...tests], {cwd: root, stdio: 'inherit'});
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { run(fileURLToPath(new URL('../', import.meta.url)), process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
