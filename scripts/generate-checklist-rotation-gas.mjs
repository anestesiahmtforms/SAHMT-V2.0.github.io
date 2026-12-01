import {readFile, writeFile} from 'node:fs/promises';

const sourcePath = new URL('../src/checklist-rotation-core.js', import.meta.url);
const targetPaths = ['apps-script-v2', 'apps-script-fg'].map(directory =>
  new URL('../' + directory + '/ChecklistRotationCore.gs', import.meta.url));
const source = await readFile(sourcePath, 'utf8');
if (/^\s*import\s/m.test(source)) throw new Error('Shared rotation source must stay dependency-free.');
const generated = source.replace(/^export function /gm, 'function ');
if (process.argv.includes('--check')) {
  for (const target of targetPaths) {
    if ((await readFile(target, 'utf8')).replace(/\r\n/g, '\n') !== generated.replace(/\r\n/g, '\n')) {
      throw new Error('Generated rotation is stale in ' + target.pathname);
    }
  }
  process.stdout.write('CHECKLIST_ROTATION_GAS_MATCHED\n');
} else {
  await Promise.all(targetPaths.map(target => writeFile(target, generated, 'utf8')));
  process.stdout.write('CHECKLIST_ROTATION_GAS_GENERATED\n');
}
