var FK_EVALUATION_GROUPS_ = ['team', 'substitute'];
var FK_EVALUATION_COORDINATOR_ = 'wx2064@gmail.com';
var FK_EVALUATION_QUESTIONS_ = 5;
var FK_EVALUATION_MAX_ANSWER_ = 4;
var FK_EVALUATION_MAX_POINTS_ = FK_EVALUATION_QUESTIONS_ * FK_EVALUATION_MAX_ANSWER_;
var FK_EVALUATION_REVIEWERS_ = 3;

function functionalEvaluation_(idToken, input) {
  var actor = authorizeFaUser_(idToken, 'evaluation');
  var operation = input && input.operation;
  if (!['ADMIN','PUBLISH','TASKS','RESULT','SUBMIT','SELF_REPORT','MEDIANS','AVERAGES','LEADERSHIP'].includes(operation)) throw Error('FK_EVALUATION_INPUT');
  var selfEligible = actor.affiliation === 'team';
  var canPublish = selfEligible && actor.administrator;
  if (['ADMIN','PUBLISH'].includes(operation) && !canPublish) throw Error('FK_AUTH_DENIED');
  if (operation === 'SUBMIT' && !selfEligible) throw Error('FK_AUTH_DENIED');

  var project = fkSetting_('fkProject');
  var root = 'projects/' + project + '/databases/(default)/documents/';
  var token = getFkSnapshotAccessToken_();
  assertFunctionalFolderEnabled_(actor, 'funcional/desempenho',token);
  var receiptKey;
  function read(paths) {
    var results = [];
    for (var start = 0; start < paths.length; start += 200) {
      var names = paths.slice(start, start + 200).map(function(path) { return root + path; });
      var documents = functionalDosimetryBatchGet_(names, token, 'FK_EVALUATION_UNAVAILABLE');
      results = results.concat(names.map(function(name) { return documents[name]; }));
    }
    return results;
  }
  function commit(writes) {
    var response = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/' + root.slice(0, -1) + ':commit', {
      method:'post', contentType:'application/json', headers:{Authorization:'Bearer ' + token},
      payload:JSON.stringify({writes:writes}), muteHttpExceptions:true
    });
    var status = response.getResponseCode();
    if (status === 200) return true;
    if (status === 409 || /ALREADY_EXISTS|FAILED_PRECONDITION|ABORTED/.test(response.getContentText())) return false;
    throw Error('FK_EVALUATION_UNAVAILABLE');
  }
  function write(path, fields, previous) {
    if (!previous) return createOnlyWrite_(root + path, fields);
    return {update:{name:root + path, fields:toFirestoreFields_(fields)}, currentDocument:{updateTime:previous.updateTime}};
  }
  function campaignPath(group) { return 'functionalEvaluationCampaigns/' + group; }
  function tallyPath(campaign, uid) { return 'functionalEvaluationTallies/' + campaign + '_' + uid; }
  function resultPath(group, uid) { return 'functionalEvaluationResults/' + group + '_' + uid; }
  function record(doc) { return doc ? doc.record : null; }
  function receiptPath(campaign, subject, kind, reviewerUid) {
    if (!receiptKey) receiptKey = PropertiesService.getScriptProperties().getProperty('FK_HMAC_SECRET');
    if (!receiptKey) throw Error('FK_CONFIG_UNAVAILABLE');
    var digest = Utilities.computeHmacSha256Signature(JSON.stringify(['functional-evaluation-v1', campaign, subject, kind, reviewerUid || actor.uid]), receiptKey);
    return 'functionalEvaluationReceipts/' + digest.map(function(byte) { return ('0' + (byte & 255).toString(16)).slice(-2); }).join('');
  }

  if (operation === 'RESULT') {
    var uid = input.subjectUid;
    if (typeof uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(uid) || (uid !== actor.uid && !canPublish))
      throw Error('FK_AUTH_DENIED');
    var affiliation = actor.affiliation;
    if (uid !== actor.uid) {
      var profile = readFaDocument_(idToken, 'users/' + uid);
      if (!profile || profile.uid !== uid || profile.active !== true || profile.access !== true) throw Error('FK_AUTH_DENIED');
      var email = normalizeEmail_(profile.email);
      affiliation = fkInstitutionalGroup_(readFaDocument_(idToken, 'userCategories/' + sha256Hex_(JSON.stringify(email))), uid, email);
    }
    var result = FK_EVALUATION_GROUPS_.includes(affiliation) ? record(read([resultPath(affiliation, uid)])[0]) : null;
    var average = result && result.group === affiliation ? fkEvaluationAverage_(result) : null;
    return {code:'FK_EVALUATION_RESULT', uid:uid, percentage:fkEvaluationPercentage_(average),
      median:result && result.group === affiliation && Number.isFinite(result.median) ? result.median : null};
  }

  var initial = read(['functionalEvaluationConfig/managers'].concat(operation === 'TASKS' ? FK_EVALUATION_GROUPS_.map(campaignPath) : []));
  var configuration = record(initial[0]);
  var managerUids = fkEvaluationManagerUids_(configuration);
  var managerSlot = selfEligible ? managerUids.indexOf(actor.uid) + 1 : 0;
  var coordinatorUid = configuration && configuration.coordinatorUid;
  var canReviewLeadership = managerSlot > 0 || canPublish && actor.uid === coordinatorUid;

  function leadership() {
    if (!canReviewLeadership) throw Error('FK_AUTH_DENIED');
    if (managerUids.length !== 3 || !/^[A-Za-z0-9_-]{1,128}$/.test(coordinatorUid || '') || managerUids.includes(coordinatorUid))
      throw Error('FK_EVALUATION_MANAGERS_NOT_CONFIGURED');
    var uids = managerUids.concat(coordinatorUid);
    return {uids:uids, id:sha256Hex_(JSON.stringify(['functional-leadership-v1',managerUids.slice().sort(),coordinatorUid])).slice(0,32)};
  }

  if (operation === 'LEADERSHIP') {
    var cycle = leadership();
    var eligibleUids = cycle.uids.filter(function(uid) { return uid !== actor.uid; });
    var receipts = read(eligibleUids.map(function(uid) { return receiptPath(cycle.id, uid, 'leadership'); }));
    var people = fkEvaluationLeadershipProfiles_(eligibleUids.filter(function(_, index) { return !receipts[index]; }), coordinatorUid);
    return {code:'FK_EVALUATION_LEADERSHIP', tasks:people.map(function(person) {
      return {subjectUid:person.uid, name:person.name, kind:'leadership', group:'leadership', campaign:cycle.id};
    })};
  }
  if (operation === 'SELF_REPORT' || operation === 'AVERAGES' || operation === 'MEDIANS') {
    if (!canPublish && !managerSlot) throw Error('FK_AUTH_DENIED');
    var selfReport = operation === 'SELF_REPORT';
    var group = selfReport && input.group === undefined ? 'team' : input.group;
    if (!FK_EVALUATION_GROUPS_.includes(group) || selfReport && group !== 'team') throw Error('FK_EVALUATION_INPUT');
    var campaign = record(read([campaignPath(group)])[0]);
    var members = campaign ? campaign.members : [];
    var scores = read(members.map(function(member) {
      return selfReport ? receiptPath(campaign.id, member.uid, 'self', member.uid) : tallyPath(campaign.id, member.uid);
    }));
    var legacyAverages = Object.create(null);
    if (operation === 'AVERAGES') {
      var legacyMembers = members.filter(function(_, index) {
        var tally = record(scores[index]);
        return tally && tally.complete === true && fkEvaluationAverage_(tally) === null;
      });
      read(legacyMembers.map(function(member) { return resultPath(group, member.uid); })).forEach(function(doc, index) {
        legacyAverages[legacyMembers[index].uid] = fkEvaluationAverage_(record(doc));
      });
    }
    return {code:'FK_EVALUATION_' + operation, group:group,
      members:members.map(function(member, index) {
        var score = record(scores[index]);
        var answers = score && score.answers;
        var valid = Array.isArray(answers) && answers.length === FK_EVALUATION_QUESTIONS_ &&
          answers.every(function(answer) { return Number.isInteger(answer) && answer >= 1 && answer <= FK_EVALUATION_MAX_ANSWER_; });
        if (selfReport) return {name:member.name,answers:valid ? answers : null};
        if (operation === 'MEDIANS') return {name:member.name,median:score && score.complete === true && Number.isFinite(score.median) ? score.median : null};
        var average = score && score.complete === true ? fkEvaluationAverage_(score) ?? legacyAverages[member.uid] ?? null : null;
        return {name:member.name,percentage:fkEvaluationPercentage_(average)};
      })};
  }
  if (operation === 'ADMIN' || operation === 'PUBLISH') {
    var roster = functionalEvaluationRoster_(idToken);
    var reviewers = managerUids.map(function(uid) {
      return roster.find(function(person) { return person.uid === uid && person.group === 'team'; });
    });
    var reviewersReady = reviewers.length === 3 && reviewers.every(Boolean);
    if (operation === 'ADMIN') {
      var campaigns = read(FK_EVALUATION_GROUPS_.map(campaignPath));
      var groups = campaigns.map(function(doc, index) {
        var group = FK_EVALUATION_GROUPS_[index], campaign = record(doc);
        var members = roster.filter(function(person) { return person.group === group; }).length;
        var tallies = campaign ? read(campaign.members.map(function(member) { return tallyPath(campaign.id, member.uid); })) : [];
        var completed = tallies.filter(function(tally) { return record(tally) && record(tally).complete === true; }).length;
        return {group:group, members:members, total:tallies.length, completed:completed};
      });
      return {code:'FK_EVALUATION_ADMIN', groups:groups, canPublish:true, canReadGroup:true, canReviewLeadership:canReviewLeadership,
        managerSlot:managerSlot, reviewers:reviewersReady ? reviewers.map(function(person) {
        return {uid:person.uid,name:person.name,email:person.email,manager:person.uid};
      }) : [], selfEligible:selfEligible, tasks:pendingAssignments(campaigns),
        previewMembers:roster.filter(function(person) { return FK_EVALUATION_GROUPS_.includes(person.group); })
          .map(function(person) { return {name:person.name,group:person.group}; })};
    }
    if (!reviewersReady) throw Error('FK_EVALUATION_MANAGERS_NOT_CONFIGURED');
    if (!FK_EVALUATION_GROUPS_.includes(input.group) || !Array.isArray(input.reviewers) ||
        input.reviewers.length !== 3 || input.reviewers.some(function(uid, index) { return uid !== managerUids[index]; }))
      throw Error('FK_EVALUATION_INPUT');
    var path = campaignPath(input.group), previous = read([path])[0], current = record(previous);
    if (current && !read(current.members.map(function(member) { return tallyPath(current.id, member.uid); }))
        .every(function(tally) { return record(tally) && record(tally).complete === true; }))
      throw Error('FK_EVALUATION_CONFLICT');
    var members = roster.filter(function(person) { return person.group === input.group; })
      .map(function(person) { return {uid:person.uid,name:person.name}; });
    if (!members.length) throw Error('FK_EVALUATION_INPUT');
    var campaignId = Utilities.getUuid().replace(/-/g, '').toLowerCase();
    if (!commit([write(path, {id:campaignId, group:input.group, members:members, reviewers:managerUids}, previous)]))
      throw Error('FK_EVALUATION_CONFLICT');
    return {code:'FK_EVALUATION_PUBLISHED'};
  }

  function assignments(campaign) {
    if (!campaign) return [];
    var tasks = managerSlot && campaign.reviewers.includes(actor.uid) ? campaign.members.map(function(person) {
      return {subjectUid:person.uid,name:person.name,kind:'manager',campaign:campaign.id,group:campaign.group};
    }) : [];
    var self = campaign.group === actor.affiliation && selfEligible &&
      campaign.members.find(function(person) { return person.uid === actor.uid; });
    if (self) tasks.push({subjectUid:self.uid,name:self.name,kind:'self',campaign:campaign.id,group:campaign.group});
    return tasks;
  }
  function pendingAssignments(campaigns) {
    var tasks = campaigns.flatMap(function(doc) {
      var campaign = record(doc);
      return assignments(campaign).map(function(task) {
        if (task.kind === 'manager') task.managerSlot = managerSlot || campaign.reviewers.indexOf(actor.uid) + 1;
        return task;
      });
    });
    var receipts = read(tasks.map(function(task) { return receiptPath(task.campaign, task.subjectUid, task.kind); }));
    return tasks.filter(function(_, index) { return !receipts[index]; });
  }
  if (operation === 'TASKS') {
    return {code:'FK_EVALUATION_TASKS', managerSlot:managerSlot, canPublish:canPublish, canReviewLeadership:canReviewLeadership,
      canReadGroup:canPublish || managerSlot > 0, selfEligible:selfEligible,
      tasks:selfEligible || managerSlot ? pendingAssignments(initial.slice(1)) : []};
  }

  if (!Array.isArray(input.answers) || input.answers.length !== FK_EVALUATION_QUESTIONS_ ||
      !input.answers.every(function(value) { return Number.isInteger(value) && value >= 1 && value <= FK_EVALUATION_MAX_ANSWER_; }))
    throw Error('FK_EVALUATION_INPUT');
  function saveQuestionnaire(receipt) {
    if (read([receipt])[0] || commit([createOnlyWrite_(root + receipt, {completed:true,answers:input.answers})]) || read([receipt])[0])
      return {code:'FK_EVALUATION_SAVED'};
    throw Error('FK_EVALUATION_CONFLICT');
  }
  if (input.group === 'leadership') {
    var cycle = leadership();
    if (input.kind !== 'leadership' || input.campaign !== cycle.id || input.subjectUid === actor.uid || !cycle.uids.includes(input.subjectUid) ||
        !fkEvaluationLeadershipProfiles_([input.subjectUid], coordinatorUid).length) throw Error('FK_AUTH_DENIED');
    return saveQuestionnaire(receiptPath(cycle.id, input.subjectUid, 'leadership'));
  }
  if (!FK_EVALUATION_GROUPS_.includes(input.group)) throw Error('FK_EVALUATION_INPUT');
  var active = record(read([campaignPath(input.group)])[0]);
  if (!active || active.id !== input.campaign) throw Error('FK_EVALUATION_CONFLICT');
  if (!assignments(active).some(function(task) { return task.subjectUid === input.subjectUid && task.kind === input.kind; }))
    throw Error('FK_AUTH_DENIED');
  var receipt = receiptPath(active.id, input.subjectUid, input.kind);
  if (input.kind === 'self') return saveQuestionnaire(receipt);
  var target = tallyPath(active.id, input.subjectUid);
  var ballot = input.answers.reduce(function(sum,score) { return sum + score; }, 0);
  for (var attempt = 0; attempt < 4; attempt++) {
    var docs = read([receipt, target, resultPath(input.group, input.subjectUid)]);
    if (docs[0]) return {code:'FK_EVALUATION_SAVED'};
    var tally = record(docs[1]);
    if (tally && tally.complete) throw Error('FK_EVALUATION_CONFLICT');
    var totals = tally && tally.totals;
    var count = !tally ? 0 : Array.isArray(totals) ? totals.length : tally.count;
    var sum = !tally ? 0 : Array.isArray(totals) ? totals.reduce(function(total, value) { return total + value; },0) : tally.sum;
    if (!Number.isInteger(count) || count < 0 || count >= FK_EVALUATION_REVIEWERS_ || !Number.isInteger(sum) ||
        sum < count * FK_EVALUATION_QUESTIONS_ || sum > count * FK_EVALUATION_MAX_POINTS_ ||
        Array.isArray(totals) && !totals.every(function(value) {
          return Number.isInteger(value) && value >= FK_EVALUATION_QUESTIONS_ && value <= FK_EVALUATION_MAX_POINTS_;
        }))
      throw Error('FK_EVALUATION_CONFLICT');
    count++;
    sum += ballot;
    var complete = count === FK_EVALUATION_REVIEWERS_;
    // Preserve the stored average per question. The report converts it to points on the 20-point scale.
    var average = complete ? sum / (FK_EVALUATION_REVIEWERS_ * FK_EVALUATION_QUESTIONS_) : null;
    var writes = [
      createOnlyWrite_(root + receipt, {completed:true}),
      write(target, complete ? {complete:true,average:average} : {count:count,sum:sum}, docs[1])
    ];
    if (complete) writes.push(write(resultPath(input.group, input.subjectUid), {group:input.group,average:average}, docs[2]));
    if (commit(writes)) return {code:'FK_EVALUATION_SAVED'};
  }
  throw Error('FK_EVALUATION_CONFLICT');
}

function fkEvaluationAverage_(record) {
  return record && Number.isFinite(record.average) && record.average >= 1 && record.average <= FK_EVALUATION_MAX_ANSWER_ ? record.average : null;
}

function fkEvaluationPercentage_(average) {
  if (average === null) return null;
  var averagePoints = average * FK_EVALUATION_QUESTIONS_;
  return averagePoints * (100 / FK_EVALUATION_MAX_POINTS_);
}

function fkEvaluationLeadershipProfiles_(uids, coordinatorUid) {
  if (!uids.length) return [];
  var reader = getFkSnapshotAccessToken_(fkSetting_('reader'));
  return readFaDocuments_(reader, uids.map(function(uid) { return 'users/' + uid; })).map(function(profile, index) {
    var uid = uids[index];
    var email = normalizeEmail_(profile && profile.email);
    if (!profile || profile.uid !== uid || profile.active !== true || profile.access !== true || !email ||
        fkIsSharedMailbox_(email) || uid === coordinatorUid && email !== FK_EVALUATION_COORDINATOR_) return null;
    return {uid:uid,name:String(profile.displayName || profile.name || profile.sigla || email).slice(0,180)};
  }).filter(Boolean);
}

function fkEvaluationManagerUids_(configuration) {
  var uids = configuration && configuration.schemaVersion === 1 && configuration.managerUids;
  return Array.isArray(uids) && uids.length === 3 && new Set(uids).size === 3 &&
    uids.every(function(uid) { return typeof uid === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(uid); }) ? uids : [];
}

function functionalEvaluationRoster_(idToken) {
  var records = fkReadFaRoster_(idToken, 'FK_EVALUATION');
  var assignments = Object.create(null);
  records[1].forEach(function(assignment) { assignments[assignment.id] = assignment; });
  return records[0].filter(function(profile) {
    return typeof profile.uid === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(profile.uid) && profile.id === profile.uid &&
      normalizeEmail_(profile.email) && profile.active === true && profile.access === true && !fkIsSharedMailbox_(normalizeEmail_(profile.email));
  }).map(function(profile) {
    var email = normalizeEmail_(profile.email);
    var name = String(profile.displayName || profile.name || profile.sigla || email).slice(0, 180);
    return {uid:profile.uid, name:name, email:email,
      group:fkInstitutionalGroup_(assignments[sha256Hex_(JSON.stringify(email))], profile.uid, email)};
  }).sort(function(left, right) { return left.name.localeCompare(right.name, 'pt-BR'); });
}
