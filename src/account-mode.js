import {governanceSessionReady} from './governance-access.js';

const modeEmail = 'wx2064@gmail.com';
const storageKey = 'sahmt.team-mode-uid';
const teamPermissions = Object.freeze(Object.fromEntries([
  'managementRead', 'scheduleRead', 'eventsRead', 'labelsRead', 'labelsWrite', 'checklistRead', 'checklistWrite',
  'checklistSign', 'trainingsRead', 'notificationsRead', 'occurrencesWrite'
].map(permission => [permission, true])));

export function effectiveModeProfile(profile, operationalModule = '') {
  if (!profile) return profile;
  const permissions = operationalModule
    ? Object.fromEntries(Object.keys(teamPermissions).filter(permission=>permission.startsWith(operationalModule)&&
      (profile.permissions?.[permission] ?? (profile.permissions?.admin === true || profile.role === 'administrador_app')) === true)
      .map(permission=>[permission,true]))
    : teamPermissions;
  // The FA baseline for ordinary effective members is the temporario role.
  // Keep identity and personal settings without inheriting any management grants.
  const {uid,email,displayName,name,sigla,phone,active,access,appUpdateRequest}=profile;
  return {uid,email,displayName,name,sigla,phone,active,access,appUpdateRequest,
    role:'temporario',memberCategories:['EFETIVO'],permissions};
}

// The owner may review examples in the projected team view, never in admin mode.
export function canPreviewAne(session) {
  return governanceSessionReady(session) && session.accountMode === 'team' &&
    session.user.email.trim().toLowerCase() === modeEmail && !session.offline && !session.validatingProfile;
}

function hasModeSelector(session) {
  return governanceSessionReady(session) && session.user.email.trim().toLowerCase() === modeEmail &&
    (session.profile.role === 'administrador_app' || session.profile.permissions?.admin === true);
}

// A tab may change mode while the Firebase user stays the same. Invalidate
// requests on each transition, including administrator -> team -> administrator.
let scope;
export const accountRequestScope=uid=>uid && scope?.uid===uid ? scope : undefined;
function bindScope(session) {
  const mode=session?.accountMode,uid=session?.user?.uid;
  if(scope?.uid===uid && scope?.mode===mode)return;
  const previous=scope;
  scope=mode&&uid?{uid,mode,controller:new AbortController()}:undefined;
  previous?.controller.abort();
}
export function createAccountMode() {
  let authenticated;
  let teamUid = '';
  try { teamUid = sessionStorage.getItem(storageKey) || ''; } catch {}

  function save(uid) {
    teamUid = uid;
    try {
      if (uid) sessionStorage.setItem(storageKey, uid);
      else sessionStorage.removeItem(storageKey);
    } catch {}
  }

  function project() {
    if (!hasModeSelector(authenticated)) return authenticated;
    if (authenticated.user.uid !== teamUid) return {...authenticated, accountMode: 'administrator'};
    return {...authenticated, accountMode: 'team', profile: effectiveModeProfile(authenticated.profile)};
  }

  function presentation() {
    const next=project();
    bindScope(next);
    return next;
  }

  return {
    update(next) {
      authenticated = next;
      if (teamUid && (next.status === 'signed-out' || (next.user?.uid && next.user.uid !== teamUid) ||
        (next.status === 'signed-in' && next.profile && !next.validatingProfile && !hasModeSelector(next)))) save('');
      return presentation();
    },
    select(mode) {
      if (!hasModeSelector(authenticated) || authenticated.offline || authenticated.validatingProfile ||
        !['administrator', 'team'].includes(mode) || mode === project().accountMode) return null;
      save(mode === 'team' ? authenticated.user.uid : '');
      return presentation();
    }
  };
}
