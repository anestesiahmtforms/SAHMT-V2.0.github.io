import {
 resolveTeamBallots, tallyTeamBallots, teamScoreDeltas, validateTeamActionRecord, validateTeamBallot
} from './qmentum-team-analysis.js';

const validVersion = (current, payload) => {
 if (payload.version !== current.version) throw Error('QMENTUM_VERSION_CONFLICT');
};
const inPhase = (current, phase) => {
 if (current.phase !== phase) throw Error('QMENTUM_TEAM_PHASE_INVALID');
};
const requireRole = allowed => {
 if (!allowed) throw Error('QMENTUM_PERMISSION_DENIED');
};
const countsFor = state => tallyTeamBallots(state.analysis, Object.values(state.ballots));
const resultFor = state => ({choices:state.choices, action:state.action, meta:state.meta,
 analysis:state.analysis.analysis, effectiveness:state.analysis.effectiveness});

export function startTeamAnalysis({analysis, meta, roster, uid, now}) {
 return {
  version:1, phase:'VOTING', analysis, meta, ballots:{}, acknowledgements:[],
  votingRoster:roster, acknowledgementRoster:[], openedAt:now, openedBy:uid
 };
}

export function applyTeamOperation({current, uid, admin, manager, command, payload, roster, now}) {
 const state = {...current};
 let scores = [];
 if (!state.phase) throw Error('QMENTUM_TEAM_PHASE_INVALID');
 if (command !== 'VOTE' && command !== 'ACK') validVersion(state, payload);
 switch (command) {
  case 'VOTE':
   inPhase(state,'VOTING');
   requireRole(state.votingRoster.includes(uid));
   if (Object.hasOwn(state.ballots, uid)) throw Error('QMENTUM_TEAM_ALREADY_SUBMITTED');
   state.ballots = {...state.ballots, [uid]:validateTeamBallot(state.analysis, payload.ballot)};
   break;
  case 'CLOSE_VOTE':
   requireRole(admin);
   inPhase(state,'VOTING');
   state.phase = 'TALLY';
   break;
  case 'REOPEN_VOTE':
   requireRole(admin);
   inPhase(state,'TALLY');
   state.phase = 'VOTING';
   break;
  case 'CONFIRM_TALLY': {
   requireRole(admin);
   inPhase(state,'TALLY');
   const outcome = resolveTeamBallots(state.analysis, countsFor(state), payload.corrections);
   if (outcome.pending.length) throw Error('QMENTUM_TEAM_RESOLUTION_REQUIRED');
   state.choices = outcome.choices;
   state.action = validateTeamActionRecord(payload.action,{actionRequired:!!outcome.choices.action});
   state.phase = 'ACTION_PENDING';
   state.votingClosedAt = now;
   scores = teamScoreDeltas(state.votingRoster, Object.keys(state.ballots)).map(delta=>({...delta, stage:'team'}));
   break;
  }
  case 'OPEN_ACK':
   requireRole(admin || manager);
   inPhase(state,'ACTION_PENDING');
   state.action = validateTeamActionRecord(payload.action,{actionRequired:!!state.choices.action, completion:true});
   state.phase = 'ACK_OPEN';
   state.acknowledgementRoster = roster;
   state.ackOpenedAt = now;
   break;
  case 'ACK':
   inPhase(state,'ACK_OPEN');
   requireRole(state.acknowledgementRoster.includes(uid));
   if (state.acknowledgements.includes(uid)) throw Error('QMENTUM_TEAM_ALREADY_SUBMITTED');
   state.acknowledgements = [...state.acknowledgements, uid];
   break;
  case 'CLOSE_ACK':
   requireRole(admin || manager);
   inPhase(state,'ACK_OPEN');
   state.phase = 'CLOSED';
   state.ackClosedAt = now;
   scores = teamScoreDeltas(state.acknowledgementRoster, state.acknowledgements).map(delta=>({...delta, stage:'ack'}));
   break;
  default:
   throw Error('QMENTUM_INPUT_INVALID');
 }
 // A member submission never invalidates an administrator’s form.
 if (command !== 'VOTE' && command !== 'ACK') state.version++;
 return {state,scores};
}

export function projectTeamState(state) {
 const publicView = {version:state.version, phase:state.phase, meta:state.meta, analysis:state.analysis};
 if (['ACK_OPEN','CLOSED'].includes(state.phase)) publicView.result = resultFor(state);
 const management = state.phase === 'TALLY' ? {counts:countsFor(state)}
  : state.phase === 'ACTION_PENDING' ? {result:resultFor(state)} : {};
 return {publicView,management};
}
