import {deployment} from './deployment-context.js';
import {FIREBASE_PROJECTS, normalizeFirebaseWebConfig, resolveFirebaseProjectApp} from './firebase-projects.js';
import {OPERATIONAL_MODULE_TARGETS, createOperationalModuleExchange} from './operational-module-broker.js';
import {createOperationalModuleSession} from './operational-module-session.js';
import {bindOperationalSessionRoute,synchronizeOperationalSessionRoute,operationalSessionConsumer} from './operational-session-route.js';
import {currentRoute as appRoute} from './router.js';
import {assertOperationalContentAllowed} from './operational-folder-runtime.js';

const env = import.meta.env || {};
const instances = new Map();
const currentRoute=()=>operationalSessionConsumer(appRoute(),globalThis.location?.hash);
const assertStationReadable=station=>{
  if(station==='FG')assertOperationalContentAllowed('operacao/checklist');
  if(station==='FH')assertOperationalContentAllowed('operacao/etiquetas');
};
// Only the deployment configuration can choose these destinations.
export const operationalModuleEnabled = station => deployment.target === 'FA' &&
  (station === 'FJ' ? env.VITE_FJ_SCHEDULE_ENABLED === 'true' : station === 'FH' ? env.VITE_FH_LABELS_ENABLED === 'true' : station === 'FG' && env.VITE_FG_CHECKLIST_ENABLED === 'true');

async function getInstance(station) {
  assertStationReadable(station);
  if (!operationalModuleEnabled(station)) throw Object.assign(new Error('MODULE_DISABLED'), {code: 'MODULE_DISABLED'});
  if (!instances.has(station)) {
    const pending = (async () => {
      const [apps, authSdk, {auth: faAuth}, {appCheckReady}] = await Promise.all([
        import('firebase/app'), import('firebase/auth'), import('./firebase-auth.js'), import('./firebase-app.js')
      ]);
      if (!faAuth || faAuth.app.options.projectId !== FIREBASE_PROJECTS.FA.projectId) throw new Error('MODULE_SOURCE_CONFIG_INVALID');
      const target = OPERATIONAL_MODULE_TARGETS[station];
      const config = normalizeFirebaseWebConfig(target.config, station);
      const app = resolveFirebaseProjectApp({target: station, enabled: true, config,
        getApps: apps.getApps, initializeApp: apps.initializeApp});
      let auth;
      try {auth = authSdk.initializeAuth(app, {persistence: authSdk.inMemoryPersistence});}
      catch (error) {
        if (error.code !== 'auth/already-initialized') throw error;
        auth = authSdk.getAuth(app); await authSdk.setPersistence(auth, authSdk.inMemoryPersistence);
      }
      const exchange = createOperationalModuleExchange({station, getAppCheckToken: async () => {
        const appCheck = await appCheckReady; if (!appCheck) return null;
        const {getToken} = await import('firebase/app-check');
        return (await getToken(appCheck)).token;
      }});
      const session = createOperationalModuleSession({station, faAuth, targetAuth: auth,
        subscribeSource: listener => authSdk.onAuthStateChanged(faAuth, listener),
        exchange, signIn: authSdk.signInWithCustomToken, signOut: authSdk.signOut});
      const stopRoute = bindOperationalSessionRoute({station, session, readRoute:currentRoute,
        subscribe:listener=>{window.addEventListener('hashchange',listener);return()=>window.removeEventListener('hashchange',listener);}});
      return {app, auth, faAuth, session, stopRoute};
    })();
    instances.set(station, pending);
    pending.catch(() => {if (instances.get(station) === pending) instances.delete(station);});
  }
  return instances.get(station);
}

function assertOperationalSessionRoute(station,instance,permissionPanel=false) {
  // A click on FH permissions is the only FH operation available from Pessoas.
  if(permissionPanel){
    if(station!=='FH'||currentRoute()!=='people')throw Object.assign(new Error('MODULE_SESSION_INACTIVE'),{code:'MODULE_SESSION_INACTIVE'});
    void instance.session.setActive(true);
    return;
  }
  if(!synchronizeOperationalSessionRoute({station,session:instance.session,readRoute:currentRoute}))
    throw Object.assign(new Error('MODULE_SESSION_INACTIVE'),{code:'MODULE_SESSION_INACTIVE'});
}

/** Failure to enter a migrated module never falls back to the FA database. */
export async function getOperationalModuleDatabase(station, uid, {realtime = false, permissionPanel = false, onLabelReport, onFjListener} = {}) {
  const instance = await getInstance(station);
  if(permissionPanel&&realtime)throw new Error('MODULE_SESSION_INACTIVE');
  assertOperationalSessionRoute(station,instance,permissionPanel);
  const expectedUid = uid || instance.faAuth.currentUser?.uid;
  await instance.session.ensure(expectedUid, {
    recoverFj: station === 'FJ' && ['schedule','events','absence-score-review'].includes(currentRoute())
  });
  const sdk = realtime ? await import('firebase/firestore') : await import('firebase/firestore/lite');
  assertOperationalSessionRoute(station,instance,permissionPanel);
  assertStationReadable(station);
  if (!instance.session.isActive() || instance.faAuth.currentUser?.uid !== expectedUid || instance.auth.currentUser?.uid !== expectedUid)
    throw Object.assign(new Error('MODULE_SOURCE_SESSION_CHANGED'), {code: 'MODULE_SOURCE_SESSION_CHANGED'});
  const database=sdk.getFirestore(instance.app);
  const subscribe=station==='FH'?onLabelReport:station==='FJ'?onFjListener:null;
  if(realtime&&subscribe)subscribe(instance.session.retainLiveRead(expectedUid));
  return database;
}

// Checklist rotation shares the FJ session for the lifetime of its snapshots.
export async function watchFjSchedule(uid, fallback, subscribe) {
  if(!operationalModuleEnabled('FJ'))return subscribe(fallback);
  let release;
  const db=await getOperationalModuleDatabase('FJ',uid,{realtime:true,onFjListener:stop=>{release=stop;}});
  try{
    const stop=subscribe(db);
    return ()=>{try{stop();}finally{release();}};
  }catch(error){release();throw error;}
}

export async function getOperationalModuleIdToken(station, uid) {
  const instance = await getInstance(station);
  assertOperationalSessionRoute(station,instance);
  const expectedUid = uid || instance.faAuth.currentUser?.uid;
  const user = await instance.session.ensure(expectedUid, {
    recoverFj: station === 'FJ' && ['schedule','events','absence-score-review'].includes(currentRoute())
  });
  const token = await user.getIdToken();
  assertOperationalSessionRoute(station,instance);
  assertStationReadable(station);
  if (!instance.session.isActive() || instance.faAuth.currentUser?.uid !== expectedUid || instance.auth.currentUser !== user)
    throw Object.assign(new Error('MODULE_SOURCE_SESSION_CHANGED'), {code: 'MODULE_SOURCE_SESSION_CHANGED'});
  return token;
}

/** Verify a temporary operational session without opening a module or reading its data. */
export async function checkOperationalModuleAccess(station, uid, isCurrent) {
  if (!operationalModuleEnabled(station)) return 'disabled';
  let instance;
  try {
    instance=await getInstance(station);
    if (!isCurrent() || instance.faAuth.currentUser?.uid!==uid) return 'pending';
    await instance.session.setActive(true);
    const user=await instance.session.ensure(uid);
    return isCurrent()&&instance.auth.currentUser===user&&user.uid===uid?'ready':'pending';
  } catch(error) {
    if(!isCurrent())return 'pending';
    if (error?.notEntitled) return 'excluded';
    if (error?.code==='FOLDER_DISABLED') return 'disabled';
    return 'pending';
  } finally {
    if(instance)synchronizeOperationalSessionRoute({station,session:instance.session,readRoute:currentRoute});
  }
}

export async function disposeOperationalModuleSessions() {
  const current = [...instances.values()]; instances.clear();
  await Promise.allSettled(current.map(async pending => {const instance=await pending;instance.stopRoute();await instance.session.dispose();}));
}
