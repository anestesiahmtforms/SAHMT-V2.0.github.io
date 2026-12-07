var FK_EVALUATION_GROUPS_ = ['team', 'substitute'];

function functionalEvaluation_(idToken, input) {
  var actor = authorizeFaUser_(idToken, 'evaluation');
  assertFunctionalFolderEnabled_(actor, 'funcional/desempenho');
  var operation = input && input.operation;
  if (!['ADMIN','PUBLISH','TASKS','RESULT','SUBMIT'].includes(operation)) throw Error('FK_EVALUATION_INPUT');
  if (['ADMIN','PUBLISH'].includes(operation) && !actor.administrator) throw Error('FK_AUTH_DENIED');

  var project = fkSetting_('fkProject');
  var root = 'projects/' + project + '/databases/(default)/documents/';
  var token = getFkSnapshotAccessToken_();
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
  function receiptPath(campaign, subject, kind) {
    var key = PropertiesService.getScriptProperties().getProperty('FK_HMAC_SECRET');
    if (!key) throw Error('FK_CONFIG_UNAVAILABLE');
    var digest = Utilities.computeHmacSha256Signature(JSON.stringify(['functional-evaluation-v1', campaign, subject, kind, actor.uid]), key);
    return 'functionalEvaluationReceipts/' + digest.map(function(byte) { return ('0' + (byte & 255).toString(16)).slice(-2); }).join('');
  }

  if (operation === 'RESULT') {
    var uid = input.subjectUid;
    if (typeof uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(uid) || (uid !== actor.uid && !actor.administrator))
      throw Error('FK_AUTH_DENIED');
    var affiliation = actor.affiliation;
    if (uid !== actor.uid) {
      var profile = readFaDocument_(idToken, 'users/' + uid);
      if (!profile || profile.uid !== uid || profile.active !== true || profile.access !== true) throw Error('FK_AUTH_DENIED');
      var email = normalizeEmail_(profile.email);
      affiliation = fkInstitutionalGroup_(readFaDocument_(idToken, 'userCategories/' + sha256Hex_(JSON.stringify(email))), uid, email);
    }
    var result = FK_EVALUATION_GROUPS_.includes(affiliation) ? record(read([resultPath(affiliation, uid)])[0]) : null;
    return {code:'FK_EVALUATION_RESULT', uid:uid, average:result && result.group === affiliation ? result.average : null};
  }

  if (operation === 'ADMIN' || operation === 'PUBLISH') {
    var roster = functionalEvaluationRoster_(idToken);
    var reviewers = roster.filter(function(person) { return person.manager; });
    if (operation === 'ADMIN') {
      var groups = read(FK_EVALUATION_GROUPS_.map(campaignPath)).map(function(doc, index) {
        var group = FK_EVALUATION_GROUPS_[index], campaign = record(doc);
        var members = roster.filter(function(person) { return person.group === group; }).length;
        var tallies = campaign ? read(campaign.members.map(function(member) { return tallyPath(campaign.id, member.uid); })) : [];
        var completed = tallies.filter(function(tally) { return record(tally) && record(tally).complete === true; }).length;
        return {group:group, members:members, total:tallies.length, completed:completed};
      });
      return {code:'FK_EVALUATION_ADMIN', groups:groups, reviewers:reviewers.map(function(person) {
        return {uid:person.uid,name:person.name,email:person.email,manager:person.manager};
      })};
    }
    if (!FK_EVALUATION_GROUPS_.includes(input.group) || !Array.isArray(input.reviewers) || input.reviewers.length !== 3)
      throw Error('FK_EVALUATION_INPUT');
    var selected = input.reviewers.map(function(uid) { return reviewers.find(function(person) { return person.uid === uid; }); });
    if (selected.some(function(person) { return !person; }) || new Set(selected.map(function(person) { return person.manager; })).size !== 3)
      throw Error('FK_EVALUATION_INPUT');
    var path = campaignPath(input.group), previous = read([path])[0], current = record(previous);
    if (current && !read(current.members.map(function(member) { return tallyPath(current.id, member.uid); }))
        .every(function(tally) { return record(tally) && record(tally).complete === true; }))
      throw Error('FK_EVALUATION_CONFLICT');
    var members = roster.filter(function(person) { return person.group === input.group; })
      .map(function(person) { return {uid:person.uid,name:person.name}; });
    if (!members.length) throw Error('FK_EVALUATION_INPUT');
    var campaignId = Utilities.getUuid().replace(/-/g, '').toLowerCase();
    if (!commit([write(path, {id:campaignId, group:input.group, members:members, reviewers:input.reviewers}, previous)]))
      throw Error('FK_EVALUATION_CONFLICT');
    return {code:'FK_EVALUATION_PUBLISHED'};
  }

  function assignments(campaign) {
    if (!campaign) return [];
    var tasks = campaign.reviewers.includes(actor.uid) ? campaign.members.map(function(person) {
      return {subjectUid:person.uid,name:person.name,kind:'manager',campaign:campaign.id,group:campaign.group};
    }) : [];
    var self = campaign.group === 'team' && actor.affiliation === 'team' &&
      campaign.members.find(function(person) { return person.uid === actor.uid; });
    if (self) tasks.push({subjectUid:self.uid,name:self.name,kind:'self',campaign:campaign.id,group:campaign.group});
    return tasks;
  }
  if (operation === 'TASKS') {
    var tasks = read(FK_EVALUATION_GROUPS_.map(campaignPath)).flatMap(function(doc) { return assignments(record(doc)); });
    var receipts = read(tasks.map(function(task) { return receiptPath(task.campaign, task.subjectUid, task.kind); }));
    return {code:'FK_EVALUATION_TASKS', tasks:tasks.filter(function(_, index) { return !receipts[index]; })};
  }

  if (!FK_EVALUATION_GROUPS_.includes(input.group) || !Array.isArray(input.answers) || input.answers.length !== 5 ||
      !input.answers.every(function(value) { return Number.isInteger(value) && value >= 1 && value <= 4; }))
    throw Error('FK_EVALUATION_INPUT');
  var active = record(read([campaignPath(input.group)])[0]);
  if (!active || active.id !== input.campaign) throw Error('FK_EVALUATION_CONFLICT');
  if (!assignments(active).some(function(task) { return task.subjectUid === input.subjectUid && task.kind === input.kind; }))
    throw Error('FK_AUTH_DENIED');
  var receipt = receiptPath(active.id, input.subjectUid, input.kind);
  if (input.kind === 'self') {
    if (read([receipt])[0] || commit([createOnlyWrite_(root + receipt, {completed:true,answers:input.answers})]) || read([receipt])[0])
      return {code:'FK_EVALUATION_SAVED'};
    throw Error('FK_EVALUATION_CONFLICT');
  }
  var target = tallyPath(active.id, input.subjectUid);
  var expected = 3;
  for (var attempt = 0; attempt < 4; attempt++) {
    var docs = read([receipt, target, resultPath(input.group, input.subjectUid)]);
    if (docs[0]) return {code:'FK_EVALUATION_SAVED'};
    var tally = record(docs[1]) || {count:0, sum:0};
    if (tally.complete || tally.count >= expected) throw Error('FK_EVALUATION_CONFLICT');
    var count = tally.count + 1;
    var sum = tally.sum + input.answers.reduce(function(total, score) { return total + score; }, 0);
    var complete = count === expected;
    var writes = [
      createOnlyWrite_(root + receipt, {completed:true}),
      write(target, complete ? {complete:true} : {count:count, sum:sum}, docs[1])
    ];
    if (complete) writes.push(write(resultPath(input.group, input.subjectUid), {group:input.group, average:sum / (5 * expected)}, docs[2]));
    if (commit(writes)) return {code:'FK_EVALUATION_SAVED'};
  }
  throw Error('FK_EVALUATION_CONFLICT');
}

function functionalEvaluationRoster_(idToken) {
  var records = fkReadFaRoster_(idToken, 'FK_EVALUATION');
  var property = PropertiesService.getScriptProperties().getProperty('FK_EVALUATION_MANAGER_EMAILS');
  var managerEmails;
  try { managerEmails = JSON.parse(property || '[]'); } catch (_) { throw Error('FK_EVALUATION_UNAVAILABLE'); }
  var adminEmail = fkSetting_('adminEmail');
  if (!Array.isArray(managerEmails) || managerEmails.length !== 3 ||
      managerEmails.some(function(email) { return typeof email !== 'string' || normalizeEmail_(email) !== email ||
        !/^[^\s@]+@[^\s@]+$/.test(email) || email === adminEmail; }) || new Set(managerEmails).size !== 3)
    throw Error('FK_EVALUATION_MANAGERS_NOT_CONFIGURED');
  var assignments = Object.create(null);
  records[1].forEach(function(assignment) { assignments[assignment.id] = assignment; });
  return records[0].filter(function(profile) {
    return typeof profile.uid === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(profile.uid) && profile.id === profile.uid &&
      normalizeEmail_(profile.email) && profile.active === true && profile.access === true && !fkIsSharedMailbox_(normalizeEmail_(profile.email));
  }).map(function(profile) {
    var email = normalizeEmail_(profile.email);
    var name = String(profile.displayName || profile.name || profile.sigla || email).slice(0, 180);
    var manager = email === adminEmail && (profile.role === 'administrador_app' || (profile.permissions || {}).admin === true)
      || managerEmails.includes(email) ? email : null;
    return {uid:profile.uid, name:name, email:email, manager:manager,
      group:fkInstitutionalGroup_(assignments[sha256Hex_(JSON.stringify(email))], profile.uid, email)};
  }).sort(function(left, right) { return left.name.localeCompare(right.name, 'pt-BR'); });
}
