import {doc, getDocFromServer} from 'firebase/firestore';
import {db} from './firebase.js';
import {assignedInstitutionalGroup} from './institutional-group.js';

const ADMIN_EMAIL = 'wx2064@gmail.com';
const MANAGER_EMAIL = 'marcio.henrique82@gmail.com';
const normalizeEmail = value => String(value || '').trim().toLowerCase();
const sessionEligibility = new WeakMap();

// Download code only. No database work until a participant selects a group.
export function prepareRankingEntry(){
  return Promise.all([import('./functional-ui.js'),import('./communication-client.js'),
    import('./fi-control-client.js'),import('./functional-contribution-scores.js'),import('./firebase-auth.js')])
    .then(([ui,communication,,,firebase])=>group=>ui.startDirectRanking(group,firebase.auth,communication.createCommunicationClient))
    .catch(()=>null);
}

/** Auth coordination uses the same FA eligibility check as the module menu. */
export function functionalSessionEligible(user) {
  if(!user?.uid)return Promise.resolve(false);
  const prior=sessionEligibility.get(user);
  if(prior&&Date.now()-prior.at<60000)return prior.promise;
  const promise=(async()=>{
    const snapshot=await getDocFromServer(doc(db,'users',user.uid)).catch(error=>{
      if(['unavailable','deadline-exceeded'].includes(error?.code?.replace(/^firestore\//,''))){
        throw Object.assign(new Error('AUTH_ELIGIBILITY_UNAVAILABLE'),{code:'AUTH_ELIGIBILITY_UNAVAILABLE'});
      }
      throw error;
    });
    const access=await getFunctionalAccess({status:'signed-in',user,profile:snapshot.exists()?snapshot.data():null});
    if(access.allowed)return true;
    if(access.code!=='TEAM_ASSIGNMENT_UNAVAILABLE')return false;
    throw Object.assign(new Error('AUTH_ELIGIBILITY_UNAVAILABLE'),{code:'AUTH_ELIGIBILITY_UNAVAILABLE'});
  })();
  const entry={at:Date.now(),promise};sessionEligibility.set(user,entry);
  promise.catch(()=>{if(sessionEligibility.get(user)===entry)sessionEligibility.delete(user);});
  return promise;
}

async function ownCategoryAssignment(user) {
  const email = normalizeEmail(user?.email);
  if (!db || !user?.uid || user.emailVerified !== true || !email) return null;
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(email)));
  const id = [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, '0')).join('');
  const snapshot = await getDocFromServer(doc(db, 'userCategories', id));
  if (!snapshot.exists()) return null;
  const row = snapshot.data();
  if (row.schemaVersion !== 1 || row.identityStatus !== 'LINKED' || row.uid !== user.uid
    || normalizeEmail(row.email) !== email || !Array.isArray(row.memberCategories)) return null;
  return row;
}

export async function readOwnInstitutionalGroup(user) {
  const assignment = await ownCategoryAssignment(user);
  return assignedInstitutionalGroup(assignment, user);
}

export async function isEffectiveTeamMember(user) {
  return await readOwnInstitutionalGroup(user) === 'team';
}

export async function listFunctionalTeam() {
  const {listMemberCategoryAssignments, listUserProfiles} = await import('./data.js');
  const [assignments, profiles] = await Promise.all([listMemberCategoryAssignments(), listUserProfiles()]);
  const byUid = new Map(profiles.filter(profile => profile.uid === profile.id && profile.active === true && profile.access === true)
    .map(profile => [profile.uid, profile]));
  const members = new Map();
  for (const assignment of assignments) {
    const profile = byUid.get(assignment.uid);
    const group=assignedInstitutionalGroup(assignment,profile);
    if (group) {
      members.set(profile.uid, {uid: profile.uid, group, name: profile.displayName?.trim() || profile.sigla?.trim() || 'Nome não cadastrado'});
    }
  }
  return [...members.values()];
}

/** Checks the FA roster category before showing or opening the individual FK module. */
export async function getFunctionalAccess(session) {
  const user = session?.user, profile = session?.profile;
  if (session?.status !== 'signed-in' || !user?.uid || profile?.uid !== user.uid
    || profile?.active !== true || profile?.access !== true) return Object.freeze({allowed: false, code: 'PROFILE_INACTIVE'});
  const email = normalizeEmail(user.email);
  if (session.accountMode !== 'team' && user.emailVerified === true && normalizeEmail(profile.email) === ADMIN_EMAIL && email === ADMIN_EMAIL)
    return Object.freeze({allowed: true, group: 'ADMINISTRADOR', admin: (profile.role === 'administrador_app' || profile.permissions?.admin === true)});
  if (user.emailVerified === true && normalizeEmail(profile.email) === MANAGER_EMAIL && email === MANAGER_EMAIL
    && profile.role === 'gestor')
    return Object.freeze({allowed: true, group: 'GESTOR', admin: false});
  try {
    const assignment = await ownCategoryAssignment(user);
    const affiliation=assignedInstitutionalGroup(assignment, {uid:user.uid,email});
    if (affiliation === 'team')
      return Object.freeze({allowed: true, group: 'EQUIPE', admin: false});
    if (affiliation === 'resident'||affiliation === 'substitute')
      return Object.freeze({allowed:true,group:affiliation,admin:false,rankingOnly:true});
    return Object.freeze({allowed: false, code: assignment ? 'GROUP_NOT_ALLOWED' : 'TEAM_ASSIGNMENT_MISSING'});
  } catch {
    return Object.freeze({allowed: false, code: 'TEAM_ASSIGNMENT_UNAVAILABLE'});
  }
}
