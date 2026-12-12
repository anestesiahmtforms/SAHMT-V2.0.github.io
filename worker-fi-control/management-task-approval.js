import {managementTaskIsReviewable, managementTaskPoints} from '../src/management-task-points.js';
import {folderReadable} from '../server/folder-read-policy.js';
import {fiScoringPolicy,recordActionCredit} from './action-credit.js';
import {fiError} from './store.js';

export const managementTaskCollections = ['activities', 'activityInteractions', 'managementAreas', 'users', 'runtimePolicy', 'evaluationRuntime'];
export const managementTaskActions = new Set(['managementTask.list', 'managementTask.approve']);
const reviews = 'functionalAnalysisActions';
const idValid = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);
const active = (profile, uid) => idValid(uid) && profile?.uid === uid && profile.active === true && profile.access === true;
const admin = profile => profile?.role === 'administrador_app' || profile?.permissions?.admin === true;
const stateId = activityId => 'management-task-fb-' + activityId;
const qualityArea = 'area-gestao-da-qualidade';
const taskFields = ['active', 'type', 'contextType', 'contextId', 'managementAreaId', 'status', 'evidenceRequired',
  'pointsEnabled', 'points', 'scoringRuleId', 'scoringRuleVersion', 'responsibleUids', 'title', 'completedAt'];

async function matchingProfile(store, uid, email) {
  const direct = await store.get('users', uid);
  if (active(direct, uid) && direct.email === email) return direct;
  const users = await store.list('users', [{field: 'email', op: 'EQUAL', value: email}], 3);
  return users.length === 1 && active(users[0], users[0].id) && users[0].email === email ? users[0] : null;
}

export function createManagementTaskApproval({fb, fk, people, now = Date.now}) {
  async function accessFor(actor) {
    const [profile, cutover, policy] = await Promise.all([
      matchingProfile(fb, actor.uid, actor.email), fb.get('evaluationRuntime', 'independentFbCutover'), fb.get('runtimePolicy', 'folders')
    ]);
    if (!profile || cutover?.status !== 'ACTIVE' || cutover.release !== 'fb-independent-20261022-v1') return null;
    return {profile, policy};
  }

  function canReview({profile, policy}, area, areaId) {
    if (area?.active !== true || !idValid(areaId)) return false;
    if (admin(profile)) return true;
    const permissions = profile.permissions;
    return (!policy || folderReadable(policy, 'gestao/' + areaId)) && (permissions?.managementManage === true ||
      (permissions?.qualityManage === true && areaId === qualityArea) ||
      (permissions?.managementRead === true && Array.isArray(area.managerUids) && area.managerUids.includes(profile.uid)));
  }

  async function mayList(access) {
    if (!access) return false;
    const {profile} = access;
    if (admin(profile) || profile.permissions?.managementManage === true) return true;
    if (profile.permissions?.qualityManage === true && canReview(access, await fb.get('managementAreas', qualityArea), qualityArea)) return true;
    if (profile.permissions?.managementRead !== true) return false;
    const areas = await fb.list('managementAreas', [{field: 'managerUids', op: 'ARRAY_CONTAINS', value: profile.uid}], 100);
    return areas.some(area => canReview(access, area, area.id));
  }

  async function list(actor, input) {
    if (Object.keys(input).some(key => key !== 'cursor')) throw fiError('FI_INPUT_INVALID', 400);
    const access = await accessFor(actor);
    if (!await mayList(access)) return {items: [], nextCursor: null};
    const limit = 12;
    const page = await fb.page('activities', {fields: taskFields, cursor: input.cursor ?? null,
      filter: {field: 'status', op: 'EQUAL', value: 'COMPLETED'}, limit});
    const candidates = page.filter(({data}) => managementTaskIsReviewable(data) && idValid(data.managementAreaId) &&
      idValid(data.responsibleUids[0]) && data.responsibleUids[0] !== access.profile.uid);
    const areaIds = [...new Set(candidates.map(({data}) => data.managementAreaId))];
    const areas = await fb.getMany(areaIds.map(id => ['managementAreas', id]), ['active', 'managerUids', 'name']);
    const byArea = new Map(areaIds.map((id, index) => [id, areas[index]]));
    const visible = candidates.filter(({data}) => canReview(access, byArea.get(data.managementAreaId), data.managementAreaId));
    const ids = visible.map(row => row.path.split('/').at(-1));
    const [states, profiles] = await Promise.all([
      fk.getMany(ids.map(id => [reviews, stateId(id)])),
      fb.getMany(visible.map(({data}) => ['users', data.responsibleUids[0]]), ['displayName', 'name'])
    ]);
    const items = visible.map(({data}, index) => ({activityId: ids[index], title: data.title,
      area: byArea.get(data.managementAreaId)?.name, completedAt: data.completedAt,
      responsibleName: profiles[index]?.displayName || profiles[index]?.name,
      points: states[index]?.points ?? null}));
    if(items.some(item=>item.points===null)){
      const policy=await fiScoringPolicy(fk,'fi-task-minimum',now());
      for(const item of items)if(item.points===null)item.minimumPoints=policy.minimumPoints;
    }
    return {items, nextCursor: page.length === limit ? page.at(-1).path : null};
  }

  async function approvalRecipient(actor, activityId) {
    const access = await accessFor(actor);
    if (!access) throw fiError('FI_FORBIDDEN', 403);
    const completionId = 'completion-' + activityId;
    const [task, completion] = await fb.getMany([['activities', activityId], ['activityInteractions', completionId]]);
    if (!task?.active || !idValid(task.managementAreaId) ||
        !canReview(access, await fb.get('managementAreas', task.managementAreaId), task.managementAreaId)) {
      throw fiError('FI_FORBIDDEN', 403);
    }
    const uid = task.responsibleUids?.[0];
    if (!managementTaskIsReviewable(task) || !idValid(uid) || !Number.isFinite(task.completedAt) ||
        completion?.id !== completionId || completion.activityId !== activityId || completion.uid !== uid ||
        completion.type !== 'COMPLETION' || completion.createdAt !== task.completedAt || completion.pointsGenerated !== 0 ||
        completion.pointsClaimed !== 0 || completion.pointsStatus !== 'NOT_APPLICABLE') {
      throw fiError('FI_TASK_NOT_REVIEWABLE', 409);
    }
    if (access.profile.uid === uid) throw fiError('FI_ACTION_SELF_REVIEW', 400);
    const responsible = await fb.get('users', uid);
    if (!active(responsible, uid) || typeof responsible.email !== 'string' || !responsible.email.includes('@')) {
      throw fiError('FI_ACTION_MEMBER_NOT_ELIGIBLE', 400);
    }
    const recipient = await matchingProfile(people, uid, responsible.email);
    if (!recipient) throw fiError('FI_ACTION_MEMBER_NOT_ELIGIBLE', 400);
    if (recipient.uid === actor.uid) throw fiError('FI_ACTION_SELF_REVIEW', 400);
    return recipient.uid;
  }

  async function approve(actor, input) {
    const {activityId, points} = input;
    const cents = Math.round(points * 100);
    const {maximum} = managementTaskPoints;
    if (!idValid(activityId) || Object.keys(input).length !== 2 || !Number.isFinite(points) ||
        cents <= 0 || cents > maximum * 100 || Math.abs(cents - points * 100) > 1e-6) {
      throw fiError('FI_INPUT_INVALID', 400);
    }
    const id = stateId(activityId);
    return fk.transaction(async tx => {
      const uid = await approvalRecipient(actor, activityId);
      const state = await tx.get(reviews, id);
      if (state) {
        if (state.points === points && state.responsibleUid === uid) return {points};
        throw fiError('FI_ACTION_CHANGED', 409);
      }
      const timestamp = now();
      const policy=await fiScoringPolicy(tx,'fi-task-minimum',timestamp);
      await recordActionCredit(tx, {policy, id, uid, cents, title: 'Conclusão de tarefa de Gestão', actorUid: actor.uid, timestamp});
      tx.create(reviews, id, {id, source: 'managementTasks', reference: activityId, responsibleUid: uid,
        approvedBy: actor.uid, approvedAt: timestamp, points, ...policy, version: 1});
      return {points};
    });
  }

  return {authorized: async actor => mayList(await accessFor(actor)), list, approve};
}
