export const managementTaskPoints = {minimum: 2, maximum: 1000, step: 0.01};

export function managementTaskIsReviewable(task) {
  return task?.active === true && task.type === 'TASK' && task.contextType === 'MANAGEMENT_AREA' &&
    task.contextId === task.managementAreaId && task.status === 'COMPLETED' &&
    task.evidenceRequired === false && task.pointsEnabled === false && task.points === 0 &&
    task.scoringRuleId === '' && task.scoringRuleVersion === 0 &&
    Array.isArray(task.responsibleUids) && task.responsibleUids.length === 1;
}
