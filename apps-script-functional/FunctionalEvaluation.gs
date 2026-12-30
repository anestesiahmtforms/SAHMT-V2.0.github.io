var FK_EVALUATION_GROUPS_ = ['team', 'substitute'];
var FK_EVALUATION_COORDINATOR_ = 'wx2064@gmail.com';
var FK_EVALUATION_REPORT_MANAGER_EMAILS_ = ['marcio.henrique82@gmail.com', 'adrianonevesdealmeida1966@gmail.com', 'bovino3.lf@gmail.com'];
var FK_EVALUATION_QUESTIONS_ = 5;
var FK_EVALUATION_MAX_ANSWER_ = 4;
var FK_EVALUATION_MAX_POINTS_ = FK_EVALUATION_QUESTIONS_ * FK_EVALUATION_MAX_ANSWER_;
var FK_EVALUATION_REVIEWERS_ = 3;
// Common denominator for the mean of one to five observed answers.
var FK_EVALUATION_SCORE_UNITS_ = 60;
var FK_EVALUATION_FIRST_YEAR_ = 2026;

function functionalEvaluation_(idToken, input) {
  var actor = authorizeFaUser_(idToken, 'evaluation');
  var operation = input && input.operation;
  if (!['ADMIN','PUBLISH','TASKS','RESULT','SUBMIT','SELF_REPORT','MEDIANS','AVERAGES','LEADERSHIP',
    'CONVOCATION_CATALOG','CONVOCATION_ELIGIBILITY','CONVOCATION_STATUS'].includes(operation)) throw Error('FK_EVALUATION_INPUT');
  var currentYear = Number(Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy'));
  var year = input.year === undefined ? currentYear : input.year;
  if (!Number.isInteger(year) || year < FK_EVALUATION_FIRST_YEAR_ || year > currentYear) throw Error('FK_EVALUATION_INPUT');
  var participantOnly = operation === 'TASKS' && input.participantOnly === true;
  var selfEligible = actor.affiliation === 'team';
  var canPublish = selfEligible && actor.administrator && !participantOnly;
  if (['ADMIN','PUBLISH','CONVOCATION_CATALOG','CONVOCATION_ELIGIBILITY'].includes(operation) && !canPublish) throw Error('FK_AUTH_DENIED');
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
  function yearSuffix(period) { return period === FK_EVALUATION_FIRST_YEAR_ ? '' : '_' + period; }
  function campaignPath(group, period) { return 'functionalEvaluationCampaigns/' + group + yearSuffix(period); }
  function currentCampaignPath(group) { return campaignPath(group,currentYear); }
  function tallyPath(campaign, uid) { return 'functionalEvaluationTallies/' + campaign + '_' + uid; }
  function resultPath(group, uid) { return 'functionalEvaluationResults/' + group + '_' + uid + yearSuffix(year); }
  function record(doc) { return doc ? doc.record : null; }
  var scoringPolicy;
  function evaluationActive(uid) {
    if (!scoringPolicy) scoringPolicy = fkScoredPolicy_(token);
    return fkParticipation_(uid, scoringPolicy).evaluationInactive !== true;
  }
  function campaignMembers(campaign) {
    return campaign ? campaign.members.filter(function(person){ return year < currentYear || evaluationActive(person.uid); }) : [];
  }
  function receiptPath(campaign, subject, kind, reviewerUid) {
    if (!receiptKey) receiptKey = PropertiesService.getScriptProperties().getProperty('FK_HMAC_SECRET');
    if (!receiptKey) throw Error('FK_CONFIG_UNAVAILABLE');
    var digest = Utilities.computeHmacSha256Signature(JSON.stringify(['functional-evaluation-v1', campaign, subject, kind, reviewerUid || actor.uid]), receiptKey);
    return 'functionalEvaluationReceipts/' + digest.map(function(byte) { return ('0' + (byte & 255).toString(16)).slice(-2); }).join('');
  }

  if (operation.indexOf('CONVOCATION_') === 0) {
    var campaignDoc = record(read([currentCampaignPath('team')])[0]);
    var currentCampaign = campaignDoc && campaignDoc.group === 'team' &&
      /^[a-f0-9]{32}$/.test(campaignDoc.id) && Array.isArray(campaignDoc.members) ? campaignDoc : null;
    var code = 'FK_EVALUATION_' + operation;
    if (operation === 'CONVOCATION_CATALOG') {
      return {code:code,items:currentCampaign ? [{kind:'SURVEY',id:'functional-self-evaluation',
        title:'Autoavaliação do Desempenho Funcional',cycle:currentCampaign.id}] : []};
    }
    if (typeof input.campaign !== 'string' || !/^[a-f0-9]{32}$/.test(input.campaign)) throw Error('FK_EVALUATION_INPUT');
    if (operation === 'CONVOCATION_STATUS') {
      if (!selfEligible) throw Error('FK_AUTH_DENIED');
      var receiptDoc = read([receiptPath(input.campaign,actor.uid,'self')])[0];
      if (record(receiptDoc)?.completed === true) {
        var completedAt = Date.parse(receiptDoc.updateTime);
        if (!Number.isSafeInteger(completedAt) || completedAt <= 0) throw Error('FK_EVALUATION_UNAVAILABLE');
        return {code:code,completed:true,completedAt:completedAt};
      }
      var activeTeam = selfCampaign(input.campaign,currentCampaign);
      var available = campaignMembers(activeTeam).some(function(person) { return person.uid === actor.uid; });
      return available ? {code:code,completed:false} : {code:code,completed:false,unavailable:true,reason:'ACTIVITY_UNAVAILABLE'};
    }
    if (currentCampaign?.id !== input.campaign) throw Error('FK_EVALUATION_CONFLICT');
    if (!Array.isArray(input.recipients) || !input.recipients.length || input.recipients.length > 8 ||
        new Set(input.recipients.map(function(person) { return person?.uid; })).size !== input.recipients.length ||
        input.recipients.some(function(person) {
          return !person || typeof person.uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(person.uid) ||
            typeof person.email !== 'string' || !/^[^\s@]+@[^\s@]+$/.test(person.email) || person.email.length > 254;
        })) throw Error('FK_EVALUATION_INPUT');
    var availableMembers = new Set(campaignMembers(currentCampaign).map(function(member) { return member.uid; }));
    var candidates = input.recipients.filter(function(person) {
      return availableMembers.has(person.uid);
    });
    var paths = candidates.flatMap(function(person) {
      return ['users/' + person.uid,'userCategories/' + sha256Hex_(JSON.stringify(normalizeEmail_(person.email)))];
    });
    var documents = paths.length ? readFaDocuments_(idToken,paths) : [];
    var eligibleUids = candidates.filter(function(person,index) {
      var profile = documents[index * 2], email = normalizeEmail_(person.email);
      return profile && profile.uid === person.uid && normalizeEmail_(profile.email) === email &&
        profile.active === true && profile.access === true && !fkIsSharedMailbox_(email) &&
        fkInstitutionalGroup_(documents[index * 2 + 1],person.uid,email) === 'team';
    }).map(function(person) { return person.uid; });
    return {code:code,eligibleUids:eligibleUids,excluded:input.recipients.filter(function(person) {
      return !eligibleUids.includes(person.uid);
    }).map(function(person) { return {uid:person.uid,reason:'SOURCE_MEMBER_UNAVAILABLE'}; })};
  }

  function selfCampaign(id, activeTeam) {
    if (activeTeam?.id === id) return Object.assign({year:currentYear},activeTeam);
    var pastPaths = [];
    for (var period = currentYear - 1; period >= FK_EVALUATION_FIRST_YEAR_; period--) pastPaths.push(campaignPath('team',period));
    var campaigns = read(pastPaths).map(record);
    var index = campaigns.findIndex(function(campaign) { return campaign?.id === id; });
    if (index !== -1) return Object.assign({year:currentYear - 1 - index},campaigns[index]);
  }

  var initial = read(['functionalEvaluationConfig/managers'].concat(operation === 'TASKS' ? FK_EVALUATION_GROUPS_.map(currentCampaignPath) : []));
  var configuration = record(initial[0]);
  var managerUids = fkEvaluationManagerUids_(configuration);
  var managerSlot = selfEligible && !participantOnly ? managerUids.indexOf(actor.uid) + 1 : 0;
  var coordinatorUid = configuration && configuration.coordinatorUid;
  var canReviewLeadership = managerSlot > 0 || canPublish && actor.uid === coordinatorUid;
  var individualRetired = configuration?.individualManagerEvaluationsRetired === true;
  function participates(member){
    if(!evaluationActive(member.uid))return false;
    if(!individualRetired)return true;
    if(!scoringPolicy)scoringPolicy=fkScoredPolicy_(token);
    return !fkParticipation_(member.uid,scoringPolicy).disabled;
  }
  var leadershipReady = managerUids.length === FK_EVALUATION_REVIEWERS_ && /^[A-Za-z0-9_-]{1,128}$/.test(coordinatorUid || '') && !managerUids.includes(coordinatorUid);

  if (operation === 'SUBMIT' && (!evaluationActive(actor.uid) || !evaluationActive(input.subjectUid))) throw Error('FK_AUTH_DENIED');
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
    if (individualRetired && leadershipReady && FK_EVALUATION_GROUPS_.includes(affiliation)) {
      var primary = leadershipScores(year,[{uid:uid,group:affiliation}],managerUids)[0];
      if (primary.total !== null)
        return {code:'FK_EVALUATION_RESULT', uid:uid, percentage:primary.total, median:null};
    }
    var result = FK_EVALUATION_GROUPS_.includes(affiliation) ? record(read([resultPath(affiliation, uid)])[0]) : null;
    var average = result && result.group === affiliation ? fkEvaluationAverage_(result) : null;
    return {code:'FK_EVALUATION_RESULT', uid:uid, percentage:fkEvaluationPercentage_(average),
      median:result && result.group === affiliation && Number.isFinite(result.median) ? result.median : null};
  }

  function leadershipCampaign(period) {
    if (!leadershipReady) throw Error('FK_EVALUATION_MANAGERS_NOT_CONFIGURED');
    var identity = ['functional-leadership-v1',managerUids.slice().sort(),coordinatorUid];
    if (period !== FK_EVALUATION_FIRST_YEAR_) identity.push(period);
    return sha256Hex_(JSON.stringify(identity)).slice(0,32);
  }

  function leadershipRoster(reader) {
    var eligible = functionalEvaluationRoster_(reader).filter(function(person) {
      return evaluationActive(person.uid) && FK_EVALUATION_GROUPS_.includes(person.group) &&
        (person.uid !== coordinatorUid || person.email === FK_EVALUATION_COORDINATOR_);
    });
    return FK_EVALUATION_GROUPS_.flatMap(function(group) {
      return eligible.filter(function(person) { return person.group === group; });
    });
  }

  function leadershipAverages(period) {
    var reader = getFkSnapshotAccessToken_(fkSetting_('reader'));
    var reviewers = readFaDocuments_(reader, managerUids.map(function(uid) { return 'users/' + uid; }));
    var orderedUids = FK_EVALUATION_REPORT_MANAGER_EMAILS_.map(function(email) {
      var index = reviewers.findIndex(function(profile, i) {
        return profile && profile.uid === managerUids[i] && normalizeEmail_(profile.email) === email;
      });
      if (index < 0) throw Error('FK_EVALUATION_MANAGERS_NOT_CONFIGURED');
      return managerUids[index];
    });
    return leadershipScores(period,leadershipRoster(reader),orderedUids);
  }

  function leadershipScores(period, members, orderedUids) {
    var campaign = leadershipCampaign(period);
    var paths = members.flatMap(function(person) {
      return orderedUids.filter(function(uid) { return uid !== person.uid; }).map(function(uid) {
        return receiptPath(campaign, person.uid, 'leadership', uid);
      });
    });
    var scores = read(paths), index = 0;
    return members.map(function(person) {
      var ownSlot = orderedUids.indexOf(person.uid);
      var percentages = orderedUids.map(function(uid) {
        if (uid === person.uid) return null;
        return fkLeadershipReceiptPercentage_(record(scores[index++]));
      });
      var submitted = percentages.filter(function(value) { return value !== null; });
      var required = orderedUids.length - (ownSlot >= 0 ? 1 : 0);
      var total = submitted.length === required ? submitted.reduce(function(sum, value) { return sum + value; }, 0) / required : null;
      return {name:person.name, subjectGroup:person.group, percentages:percentages, ownSlot:ownSlot, total:total};
    });
  }

  if (operation === 'LEADERSHIP') {
    if (!canReviewLeadership) throw Error('FK_AUTH_DENIED');
    var campaign = leadershipCampaign(currentYear);
    var people = leadershipRoster(getFkSnapshotAccessToken_(fkSetting_('reader'))).filter(function(person) { return person.uid !== actor.uid; });
    var receipts = read(people.map(function(person) { return receiptPath(campaign,person.uid,'leadership'); }));
    return {code:'FK_EVALUATION_LEADERSHIP', tasks:people.filter(function(_,index) { return !receipts[index]; }).map(function(person) {
      return {subjectUid:person.uid, name:person.name, subjectGroup:person.group, kind:'leadership', group:'leadership', campaign:campaign};
    })};
  }
  if (operation === 'SELF_REPORT' || operation === 'AVERAGES' || operation === 'MEDIANS') {
    var selfReport = operation === 'SELF_REPORT';
    var ownReport = selfReport && input.own === true;
    if (ownReport ? !selfEligible : !canPublish && !managerSlot) throw Error('FK_AUTH_DENIED');
    var group = selfReport && input.group === undefined ? 'team' : input.group;
    if (!FK_EVALUATION_GROUPS_.includes(group) || selfReport && group !== 'team') throw Error('FK_EVALUATION_INPUT');
    var campaign = record(read([campaignPath(group,year)])[0]);
    var members = campaignMembers(campaign);
    if (selfReport && !ownReport) members = members.filter(participates);
    if (ownReport) members = members.filter(function(member) { return member.uid === actor.uid; });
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
    var historical = members.map(function(member, index) {
        var score = record(scores[index]);
        var answers = score && score.answers;
        var valid = Array.isArray(answers) && answers.length === FK_EVALUATION_QUESTIONS_ &&
          answers.every(function(answer) { return Number.isInteger(answer) && answer >= 1 && answer <= FK_EVALUATION_MAX_ANSWER_; });
        if (selfReport) return {name:member.name,answers:valid ? answers : null,
          ...(valid && score.questionnaireVersion === 2 ? {questionnaireVersion:2} : {})};
        if (operation === 'MEDIANS') return {name:member.name,median:score && score.complete === true && Number.isFinite(score.median) ? score.median : null};
        var average = score && score.complete === true ? fkEvaluationAverage_(score) ?? legacyAverages[member.uid] ?? null : null;
        return {name:member.name,percentage:fkEvaluationPercentage_(average)};
      });
    var coordinatorReport = canPublish && actor.uid === coordinatorUid;
    if (operation === 'AVERAGES' && individualRetired && leadershipReady && managerSlot && !coordinatorReport) {
      var people = leadershipRoster(getFkSnapshotAccessToken_(fkSetting_('reader'))).filter(function(person) { return person.group === group; });
      var pastScores = Object.create(null);
      members.forEach(function(member,index) { pastScores[member.uid] = historical[index].percentage; });
      var totals = leadershipScores(year,people,managerUids);
      historical = totals.map(function(row,index) {
        return {name:row.name,percentage:row.total ?? pastScores[people[index].uid] ?? null};
      });
    }
    return {code:'FK_EVALUATION_' + operation, group:group,
      ...(operation === 'AVERAGES' && group === 'team' && coordinatorReport && leadershipReady
        ? {leadershipMembers:leadershipAverages(year)} : {}), members:historical};
  }
  if (operation === 'ADMIN' || operation === 'PUBLISH') {
    var roster = functionalEvaluationRoster_(idToken);
    var reviewers = managerUids.map(function(uid) {
      return roster.find(function(person) { return person.uid === uid && person.group === 'team'; });
    });
    var reviewersReady = reviewers.length === 3 && reviewers.every(Boolean);
    var availableGroups = individualRetired ? ['team'] : FK_EVALUATION_GROUPS_;
    function roundProgress(campaign) {
      var participants = campaignMembers(campaign).filter(participates);
      var entries = read(participants.map(function(member) {
        return individualRetired ? receiptPath(campaign.id,member.uid,'self',member.uid) : tallyPath(campaign.id,member.uid);
      }));
      var completed = entries.filter(function(entry) {
        return individualRetired ? record(entry)?.completed === true : record(entry)?.complete === true;
      }).length;
      return {total:participants.length,completed:completed};
    }
    if (operation === 'ADMIN') {
      var campaigns = read(availableGroups.map(currentCampaignPath));
      var groups = campaigns.map(function(doc, index) {
        var group = availableGroups[index], campaign = record(doc);
        var members = roster.filter(function(person) { return person.group === group && participates(person); }).length;
        return {group:group, members:members, ...roundProgress(campaign)};
      });
      return {code:'FK_EVALUATION_ADMIN', groups:groups, canPublish:true, canReadGroup:true, canReviewLeadership:canReviewLeadership,
        ...(individualRetired ? {autoEvaluationOnly:true} : {}),
        managerSlot:managerSlot, reviewers:reviewersReady ? reviewers.map(function(person) {
        return {uid:person.uid,name:person.name,email:person.email,manager:person.uid};
      }) : [], selfEligible:selfEligible, tasks:pendingAssignments(campaigns),
        previewMembers:roster.filter(function(person) { return FK_EVALUATION_GROUPS_.includes(person.group) && participates(person); })
          .map(function(person) { return {name:person.name,group:person.group}; })};
    }
    if (!reviewersReady) throw Error('FK_EVALUATION_MANAGERS_NOT_CONFIGURED');
    if (!availableGroups.includes(input.group) || !Array.isArray(input.reviewers) ||
        input.reviewers.length !== 3 || input.reviewers.some(function(uid, index) { return uid !== managerUids[index]; }))
      throw Error('FK_EVALUATION_INPUT');
    var path = currentCampaignPath(input.group), previous = read([path])[0], current = record(previous);
    var progress = roundProgress(current);
    if (progress.total !== progress.completed) throw Error('FK_EVALUATION_CONFLICT');
    var members = roster.filter(function(person) { return person.group === input.group && participates(person); })
      .map(function(person) { return {uid:person.uid,name:person.name}; });
    if (!members.length) throw Error('FK_EVALUATION_INPUT');
    var campaignId = Utilities.getUuid().replace(/-/g, '').toLowerCase();
    if (!commit([write(path, {id:campaignId, group:input.group, members:members, reviewers:managerUids}, previous)]))
      throw Error('FK_EVALUATION_CONFLICT');
    return {code:'FK_EVALUATION_PUBLISHED'};
  }

  function assignments(campaign) {
    if (!campaign) return [];
    var people = campaignMembers(campaign);
    var tasks = !individualRetired && managerSlot && campaign.reviewers.includes(actor.uid) ? people.map(function(person) {
      return {subjectUid:person.uid,name:person.name,kind:'manager',campaign:campaign.id,group:campaign.group};
    }) : [];
    var self = campaign.group === actor.affiliation && selfEligible &&
      people.find(function(person) { return person.uid === actor.uid; });
    if (self && participates(self)) tasks.push({subjectUid:self.uid,name:self.name,kind:'self',campaign:campaign.id,group:campaign.group});
    return tasks;
  }
  function pendingAssignments(campaigns, onlySelf) {
    var tasks = campaigns.flatMap(function(doc) {
      var campaign = record(doc);
      return assignments(campaign).filter(function(task) { return !onlySelf || task.kind === 'self'; }).map(function(task) {
        if (task.kind === 'manager') task.managerSlot = managerSlot || campaign.reviewers.indexOf(actor.uid) + 1;
        return task;
      });
    });
    var receipts = read(tasks.map(function(task) { return receiptPath(task.campaign, task.subjectUid, task.kind); }));
    return tasks.filter(function(_, index) { return !receipts[index]; });
  }
  if (operation === 'TASKS') {
    var required = input.campaign && selfEligible ? selfCampaign(input.campaign,record(initial[1])) : null;
    var tasks = input.campaign ? (required ? pendingAssignments([{record:required}],true) : []) :
      selfEligible ? pendingAssignments(initial.slice(1)) : [];
    return {code:'FK_EVALUATION_TASKS', year:currentYear, firstYear:FK_EVALUATION_FIRST_YEAR_, ...(required ? {campaignYear:required.year} : {}),
      managerSlot:managerSlot, canPublish:canPublish, canReviewLeadership:canReviewLeadership,
      canReadGroup:canPublish || managerSlot > 0, selfEligible:selfEligible, tasks:tasks};
  }

  var revised = input.questionnaireVersion === 2;
  var minimum = revised && input.kind !== 'self' ? 0 : 1;
  if (input.questionnaireVersion !== undefined && !revised || !Array.isArray(input.answers) ||
      input.answers.length !== FK_EVALUATION_QUESTIONS_ ||
      !input.answers.every(function(value) { return Number.isInteger(value) && value >= minimum && value <= FK_EVALUATION_MAX_ANSWER_; }))
    throw Error('FK_EVALUATION_INPUT');
  var observed = input.answers.filter(function(value) { return value > 0; });
  if (!observed.length) throw Error('FK_EVALUATION_INPUT');
  function saveQuestionnaire(receipt) {
    var fields = {completed:true,answers:input.answers};
    if (revised) fields.questionnaireVersion = 2;
    if (read([receipt])[0] || commit([createOnlyWrite_(root + receipt, fields)]) || read([receipt])[0])
      return {code:'FK_EVALUATION_SAVED'};
    throw Error('FK_EVALUATION_CONFLICT');
  }
  if (input.group === 'leadership') {
    if (!canReviewLeadership) throw Error('FK_AUTH_DENIED');
    var campaign = leadershipCampaign(currentYear);
    if (input.kind !== 'leadership' || input.campaign !== campaign || input.subjectUid === actor.uid ||
        !/^[A-Za-z0-9_-]{1,128}$/.test(input.subjectUid || '') ||
        !evaluationActive(input.subjectUid) || !fkCanReceiveLeadershipEvaluation_(input.subjectUid, coordinatorUid)) throw Error('FK_AUTH_DENIED');
    return saveQuestionnaire(receiptPath(campaign, input.subjectUid, 'leadership'));
  }
  if (!FK_EVALUATION_GROUPS_.includes(input.group)) throw Error('FK_EVALUATION_INPUT');
  var active = record(read([currentCampaignPath(input.group)])[0]);
  if (input.kind === 'self' && input.group === 'team') active = selfCampaign(input.campaign,active);
  if (!active || active.id !== input.campaign) throw Error('FK_EVALUATION_CONFLICT');
  if (!assignments(active).some(function(task) { return task.subjectUid === input.subjectUid && task.kind === input.kind; }))
    throw Error('FK_AUTH_DENIED');
  var receipt = receiptPath(active.id, input.subjectUid, input.kind);
  if (input.kind === 'self') return saveQuestionnaire(receipt);
  var target = tallyPath(active.id, input.subjectUid);
  var ballot = observed.reduce(function(sum,score) { return sum + score; }, 0) *
    (FK_EVALUATION_SCORE_UNITS_ / observed.length);
  for (var attempt = 0; attempt < 4; attempt++) {
    var docs = read([receipt, target, resultPath(input.group, input.subjectUid)]);
    if (docs[0]) return {code:'FK_EVALUATION_SAVED'};
    var tally = record(docs[1]);
    if (tally && tally.complete) throw Error('FK_EVALUATION_CONFLICT');
    var totals = tally && tally.totals;
    var count = !tally ? 0 : Array.isArray(totals) ? totals.length : tally.count;
    var legacySum = Array.isArray(totals) ? totals.reduce(function(total, value) { return total + value; },0) : tally?.sum;
    var sumUnits = !tally ? 0 : tally.sumUnits ?? (legacySum * (FK_EVALUATION_SCORE_UNITS_ / FK_EVALUATION_QUESTIONS_));
    if (!Number.isInteger(count) || count < 0 || count >= FK_EVALUATION_REVIEWERS_ || !Number.isInteger(sumUnits) ||
        sumUnits < count * FK_EVALUATION_SCORE_UNITS_ || sumUnits > count * FK_EVALUATION_SCORE_UNITS_ * FK_EVALUATION_MAX_ANSWER_ ||
        Array.isArray(totals) && !totals.every(function(value) {
          return Number.isInteger(value) && value >= FK_EVALUATION_QUESTIONS_ && value <= FK_EVALUATION_MAX_POINTS_;
        }))
      throw Error('FK_EVALUATION_CONFLICT');
    count++;
    sumUnits += ballot;
    var complete = count === FK_EVALUATION_REVIEWERS_;
    // Preserve the stored average per question. The report converts it to points on the 20-point scale.
    var average = complete ? sumUnits / (FK_EVALUATION_REVIEWERS_ * FK_EVALUATION_SCORE_UNITS_) : null;
    var writes = [
      createOnlyWrite_(root + receipt, {completed:true}),
      write(target, complete ? {complete:true,average:average} : {count:count,sumUnits:sumUnits}, docs[1])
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

function fkLeadershipReceiptPercentage_(receipt) {
  if (receipt?.completed === true && receipt.scoreSource === 'individual-2026' && Number.isInteger(receipt.scoreUnits) &&
      receipt.scoreUnits >= FK_EVALUATION_SCORE_UNITS_ && receipt.scoreUnits <= FK_EVALUATION_SCORE_UNITS_ * FK_EVALUATION_MAX_ANSWER_)
    return fkEvaluationPercentage_(receipt.scoreUnits / FK_EVALUATION_SCORE_UNITS_);
  var answers = receipt && receipt.answers;
  var minimum = receipt?.questionnaireVersion === 2 ? 0 : 1;
  if (receipt?.completed !== true || !Array.isArray(answers) || answers.length !== FK_EVALUATION_QUESTIONS_ ||
      !answers.every(function(answer) { return Number.isInteger(answer) && answer >= minimum && answer <= FK_EVALUATION_MAX_ANSWER_; })) return null;
  var observed = answers.filter(function(answer) { return answer > 0; });
  return observed.length ? fkEvaluationPercentage_(observed.reduce(function(sum, answer) { return sum + answer; }, 0) / observed.length) : null;
}

function fkCanReceiveLeadershipEvaluation_(uid, coordinatorUid) {
  var reader = getFkSnapshotAccessToken_(fkSetting_('reader'));
  var profile = readFaDocument_(reader, 'users/' + uid);
  var email = normalizeEmail_(profile && profile.email);
  if (!profile || profile.uid !== uid || profile.active !== true || profile.access !== true || !email ||
      fkIsSharedMailbox_(email) || uid === coordinatorUid && email !== FK_EVALUATION_COORDINATOR_) return false;
  var category = readFaDocument_(reader, 'userCategories/' + sha256Hex_(JSON.stringify(email)));
  return FK_EVALUATION_GROUPS_.includes(fkInstitutionalGroup_(category,uid,email));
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
