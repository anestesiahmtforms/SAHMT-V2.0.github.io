import {phaseOneLink,anePhaseLink} from './phase-one-link.js';
import {deployment} from './deployment-context.js';
import {rememberModuleNavigation,rememberManagementReturn} from './module-navigation.js';
import {repairAppFiles,staleModuleFailure} from './app-repair.js';
const routes = new Set(['fi-control', 'fi-search', 'communications', 'home', 'schedule', 'events', 'labels', 'management-hub', 'functional', 'functional-evaluation', 'year-end-schedule', 'management', 'qmentum', 'qmentum-team', 'fg-performance', 'fc-performance', 'checklist', 'training', 'occurrences', 'people', 'community-cards', 'offline']);
export function registerModuleRoutes(paths) {
  if (deployment.target !== 'FA') return;
  for (const path of paths) {
    if (/^modulo\/[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(path)) routes.add(path);
  }
}
let navigationGeneration=0;
const canonicalRoute=route=>route==='events'?'schedule':['admin','app-updates-control'].includes(route)?'people':route;
export function isAppUpdateRequired(doc=globalThis.document) {
  return Boolean(doc?.querySelector?.('dialog[data-app-update-required][open]'));
}

export function currentRoute() {
  const path = location.hash.replace(/^#\/?/, '');
  // Preserve bookmarks to the former one-button menu.
  if(path==='management-hub/administrativeIndicators'&&routes.has('modulo/indicadores-pessoas'))return 'modulo/indicadores-pessoas';
  let route = path.startsWith('modulo/') ? path : path.split('/')[0] || 'home';
  if(path.startsWith('modulo/')&&path.includes('?required='))route=phaseOneLink(location.hash)?.route||route;
  if(path.startsWith('modulo/')&&path.includes('?ane='))route=anePhaseLink(location.hash)?.route||route;
  route=canonicalRoute(route);
  if (deployment.target === 'FB') return ['management','training','qmentum','fg-performance', 'fc-performance','people'].includes(route) ? route : 'management';
  return routes.has(route) ? route : 'home';
}

export async function navigate(route, {panel} = {}) {
  route=canonicalRoute(route);
  if (!routes.has(route)||isAppUpdateRequired()) return;
  const generation=++navigationGeneration,sourceHash=location.hash;
  const isCurrent=()=>generation===navigationGeneration&&location.hash===sourceHash&&!isAppUpdateRequired();
  const suffix = ['community-cards','management-hub'].includes(route)&&panel==='communication'?'/communication'
    : route === 'management-hub' && ['records', 'strategicIndicators', 'indicators', 'results', 'qualityIndicators', 'surveys', 'enquetes', 'consultations', 'institutional', 'general', 'tools', 'neuroaxis', 'frail', 'anestheticPorte', 'mallampati', 'vacations2027', 'managementGroups', 'peopleManagement'].includes(panel)
    ? '/' + panel : route === 'functional' && ['activities','dosimetry'].includes(panel) ? '/'+panel
    : route === 'functional-evaluation' && panel === 'pessoas' ? '/pessoas' : '';
  if (deployment.target === 'FB' && !['management','training'].includes(route)) {
    rememberModuleNavigation(deployment.faBase);
    location.assign(deployment.faBase + '#/' + route + suffix); return;
  }
  if (deployment.target === 'FA' && deployment.externalManagementEnabled && ['management','training'].includes(route)) {
    let ready=false;
    try{const {ensureManagementSession}=await import('./management-entry-session.js');if(!isCurrent())return;ready=await ensureManagementSession({isCurrent});}
    catch(error){if(isCurrent()&&staleModuleFailure(error)&&repairAppFiles({target:'FA',hash:'#/'+route,automatic:true}))return;}
    if(!isCurrent())return;
    if(!ready){
      rememberManagementReturn('#/'+route);location.hash='#/offline';return;
    }
    rememberModuleNavigation(deployment.fbBase);
    location.assign(deployment.fbBase + '#/' + route); return;
  }
  location.hash = `#/${route}${suffix}`;
}

export function shouldRenderHashChange(session) {
  // The authenticated restricted shell also has navigation controls. render()
  // keeps data/actions gated until the profile is confirmed; ignoring the hash
  // here leaves the old page visible after returning from the separate FB app.
  return ['signed-in', 'auth-limited'].includes(session?.status);
}
