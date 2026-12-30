import {existsSync, lstatSync, readFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
import {parseAst} from 'vite';
import {operationalFolders} from '../../src/operational-folders.js';
import {scoringSections} from '../../src/scoring-sections.js';

// Privileged adapters are registered in code review, never selected by a URL
// or by editing a module manifest alone. No new service is enabled initially.
const indicatorWorkflow={access: 'members', placement: 'indicators',
    actions: ["satisfaction.open","satisfaction.answer","satisfaction.question","satisfaction.people","satisfaction.ack","satisfaction.comment","satisfaction.manager","satisfaction.add","satisfaction.finish","satisfaction.schedule","satisfaction.release","satisfaction.score","satisfaction.consolidate","satisfaction.approve","satisfaction.evaluate", "satisfaction.closePhase", "satisfaction.retryAnalysis", "satisfaction.groupGrade", "satisfaction.saveImprovements", "satisfaction.finalize"],
    scoreRules: ["satisfaction-result-ack","satisfaction-actions-ack","satisfaction-interaction-minimum","fi-action-minimum"]};
const reviewedAdapters = new Map([
  ['satisfacao-cliente', {...indicatorWorkflow,actions:['satisfaction.collection',...indicatorWorkflow.actions],folder:'indicadores/satisfacao-cliente'}],
  ['indicadores-pessoas', {...indicatorWorkflow,actions:[...indicatorWorkflow.actions,'satisfaction.phaseStatus','satisfaction.quarter.list','satisfaction.quarter.inspect','satisfaction.quarter.draft','satisfaction.quarter.toggle','satisfaction.quarter.assign','satisfaction.quarter.safety'],folder:'indicadores/gestao-pessoas'}],
  ['quiz-de-conhecimentos', {folder: 'gestao/area-coordenacao-clinica', access: 'members', placement: 'clinical',
    actions: ['quiz.bank', 'quiz.import', 'quiz.toggle', 'quiz.sync', 'quiz.schedule', 'quiz.stop'], scoreRules: ['fi-quiz-bonus']}]
]);
const centralRules = new Set(scoringSections.flatMap(section => section.items.map(([id]) => id)));
const fields = ['id', 'title', 'description', 'enabled', 'access', 'folder', 'actions', 'scoreRules', 'placement'];
const forbidden = new Set([
  'setInterval', 'setTimeout', 'requestIdleCallback', 'requestAnimationFrame', 'onSnapshot',
  'fetch', 'XMLHttpRequest', 'EventSource', 'WebSocket', 'sendBeacon', 'Worker', 'SharedWorker',
  'localStorage', 'sessionStorage', 'indexedDB', 'caches', 'firebase', 'getFirestore',
  'getDoc', 'getDocs', 'setDoc', 'addDoc', 'updateDoc', 'deleteDoc', 'eval', 'Function',
  'scoreRules', 'saveScoreRule', 'awardPoints', 'innerHTML', 'outerHTML', 'insertAdjacentHTML'
]);

function check(ok, message) {
  if (!ok) throw Error(message);
}
export function validateId(id) {
  check(typeof id === 'string' && id.length <= 48 && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id)
    && !/^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/.test(id), 'ID inválido. Use letras minúsculas, números e hífens.');
}
export function validateTitle(title) {
  check(typeof title === 'string' && title.trim() === title && title.length >= 2 && title.length <= 70
    && !/[<>\x00-\x1f]/.test(title), 'Título inválido.');
}

function validateManifest(item, id) {
  check(item && item.id === id && fields.every(key => Object.hasOwn(item, key))
    && Object.keys(item).length === fields.length, id + ' — campos inválidos em module.json.');
  validateTitle(item.title);
  check(typeof item.description === 'string' && item.description.trim() && item.description.length <= 150
    && !/[<>\x00-\x1f]/.test(item.description), id + ' — descrição inválida.');
  check(item.placement === 'home' || (item.placement === 'indicators' && reviewedAdapters.get(id)?.placement === 'indicators' && item.actions?.length && item.scoreRules?.length) || (item.placement === 'clinical' && id === 'quiz-de-conhecimentos'
    && item.actions?.length && item.scoreRules?.length), id + ' — local de entrada inválido.');
  check(typeof item.enabled === 'boolean' && ['admin', 'members'].includes(item.access), id + ' — acesso inválido.');
  check((!item.enabled && item.folder === null) || (typeof item.folder === 'string'
    && Object.hasOwn(operationalFolders, item.folder)), id + ' — pasta ausente ou desconhecida.');
  for (const list of [item.actions, item.scoreRules]) {
    check(Array.isArray(list) && list.every(value => typeof value === 'string' && /^[a-zA-Z][a-zA-Z0-9.-]*$/.test(value))
      && list.length === new Set(list).size, id + ' — lista inválida ou repetida.');
  }
  check(item.scoreRules.every(key => centralRules.has(key)), id + ' — regra ausente na Central.');
  check(!item.scoreRules.length || item.actions.length, id + ' — pontuação exige integração no servidor.');
}

// Detect common mistakes in authored UI, including helper files. This lint
// complements, and cannot replace, authentication and the server ACL.
function validateSource(path, source) {
  const ast = parseAst(source);
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    check(node.type !== 'ImportExpression', path + ' — importação dinâmica fora do catálogo.');
    if (node.source && ['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration'].includes(node.type)) {
      const sharedIndicator=path==='indicadores-pessoas/index.js' && node.type==='ImportDeclaration' &&
        node.source.value==='../satisfacao-cliente/index.js' && node.specifiers.length===1 &&
        node.specifiers[0].imported?.name==='mountIndicator';
      check(sharedIndicator || /^\.\/[a-z][a-z0-9-]*\.js$/.test(node.source.value), path + ' — use apenas arquivos locais ou o adaptador.');
    }
    const name = node.type === 'Identifier' ? node.name : node.type === 'Literal' ? node.value : null;
    check(!forbidden.has(name), path + ' — chamada ou propriedade não permitida: ' + name);
    for (const child of Object.values(node)) visit(child);
  }
  visit(ast);
  if (path.endsWith('index.js')) {
    check(ast.body.some(node => node.type === 'ExportNamedDeclaration' && node.declaration?.type === 'FunctionDeclaration'
      && node.declaration.id.name === 'mount'), path + ' — exporte a função mount.');
  }
}

export function readModules(root, adapters = reviewedAdapters) {
  const directory = join(root, 'src/modules');
  if (!existsSync(directory)) return [];
  check(lstatSync(directory).isDirectory(), 'Pasta de módulos inválida.');
  return readdirSync(directory).sort().map(id => {
    validateId(id);
    const dir = join(directory, id);
    check(lstatSync(dir).isDirectory(), id + ' — diretório inválido.');
    const files = readdirSync(dir);
    check(files.includes('module.json') && files.includes('index.js'), id + ' — estrutura incompleta.');
    for (const file of files) {
      check((file === 'module.json' || /^[a-z][a-z0-9-]*\.js$/.test(file))
        && lstatSync(join(dir, file)).isFile(), id + ' — arquivo inválido: ' + file);
    }
    const item = JSON.parse(readFileSync(join(dir, 'module.json'), 'utf8'));
    validateManifest(item, id);
    for (const file of files.filter(name => name.endsWith('.js'))) {
      const source = readFileSync(join(dir, file), 'utf8');
      validateSource(id + '/' + file, source);
      check(!item.enabled || !source.includes('SAHMT_MODULE_DRAFT'), id + ' — substitua o modelo antes de ativar.');
    }
    const test = join(root, 'tests/modules', id + '.test.js');
    check(!item.enabled || (existsSync(test) && lstatSync(test).isFile() && readFileSync(test, 'utf8').trim()),
      id + ' — falta o teste funcional.');
    if (item.enabled && item.actions.length) {
      const spec = adapters.get(id);
      check(spec && spec.placement === item.placement && spec.folder === item.folder && spec.access === item.access &&
        ['actions', 'scoreRules'].every(key => item[key].length === spec[key].length && item[key].every(v => spec[key].includes(v))),
        id + ' — integração ou pontuação sem revisão.');
      const path = join(root, 'src/module-adapters', id + '.js');
      check(existsSync(path) && lstatSync(path).isFile(), id + ' — adaptador ausente.');
    }
    return item;
  });
}

export function catalogSource(items, target) {
  const active = items.filter(item => target === 'FA' && item.enabled);
  const views = active.map(({id, title, description, folder, access, placement, actions}) => {
    const metadata = JSON.stringify({id, title, description, folder, access, placement, actions, enabled: true});
    const adapter = actions.length ? ", adapter: () => import('/src/module-adapters/" + id + ".js')" : '';
    return '  {...' + metadata + ", load: () => import('/src/modules/" + id + "/index.js')" + adapter + '}';
  });
  return 'export const quizEnabled = ' + items.some(item => item.enabled && item.placement === 'clinical') +
    ';\nexport const registeredModules = [\n' + views.join(',\n') + '\n];';
}

export function moduleCatalog(target) {
  let root;
  return {
    name: 'sahmt-modules',
    configResolved(config) { root = config.root; },
    transform(_, id) {
      if (id.replaceAll('\\', '/') === root.replaceAll('\\', '/') + '/src/module-registry.js') {
        return {code: catalogSource(readModules(root), target), map: null};
      }
    }
  };
}
