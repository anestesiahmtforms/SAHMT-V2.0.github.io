    function occurrenceCounterPath() {
      return /databases/$(database)/documents/occurrenceSequences/app;
    }
    function occurrenceFollowupPath(id) {
      return /databases/$(database)/documents/occurrenceFollowups/$(id);
    }
    function occurrenceResultPath(id) {
      return /databases/$(database)/documents/occurrenceFollowups/$(id)/ethicalPollResult/current;
    }
    function occurrenceHospitalAuditPath(id) {
      return /databases/$(database)/documents/occurrenceHospitalAudit/$(id);
    }
    function occurrenceGrantPath(uid) {
      return /databases/$(database)/documents/occurrenceHospitalGrants/$(uid);
    }
    function occurrenceAdminProfile(data) {
      let permissions = data.get('permissions',{});
      return data.get('role','') == 'administrador_app' ||
        (permissions is map && permissions.get('admin',false) == true);
    }
    function occurrenceAdministrator() {
      return activeUser() && occurrenceAdminProfile(profile());
    }
    function canManageGra() {
      let grant = /databases/$(database)/documents/occurrenceGraGrants/$(request.auth.uid);
      return activeUser() && (occurrenceAdminProfile(profile()) || get(grant).data.enabled == true);
    }
    function canRegisterHospitalOccurrence() {
      return occurrenceAdministrator() || (activeUser() && exists(occurrenceGrantPath(request.auth.uid)) &&
        get(occurrenceGrantPath(request.auth.uid)).data.enabled == true);
    }
    function canEditOccurrenceDescription() {
      let grant = /databases/$(database)/documents/occurrenceDescriptionGrants/$(request.auth.uid);
      let permissions = profile().get('permissions',{});
      return activeUser() && (profile().get('role','') == 'administrador_app' ||
        (permissions is map && permissions.get('admin',false) == true) ||
        (exists(grant) && get(grant).data.enabled == true));
    }
    function canManageOccurrence(id) {
      return id.matches('^gr-[1-9][0-9]{0,11}$') ? canEditOccurrenceDescription() : canManageGra();
    }
    function occurrenceCardPath(id) {
      return /databases/$(database)/documents/occurrenceAnalysisCards/$(id);
    }
    function occurrenceResultDraftPath(id) {
      return /databases/$(database)/documents/occurrenceFollowups/$(id)/analysisResultDraft/current;
    }
    function validOccurrenceCard(id, card, entry) {
      let opened = entry.get('analysisStarted',false);
      let published = entry.get('analysisClosed',false);
      return entry.origin == 'app' && card.id == id && card.origin == 'app' &&
        card.formId == entry.formId && card.sequence == entry.sequence &&
        card.get('categorySequence',null) == entry.get('categorySequence',null) &&
        card.analysisStarted == opened && card.analysisClosed == published &&
        card.responsesClosedAt == (entry.get('responsesClosedAt',null) != null) &&
        card.preparedDescription == (opened ? entry.get('preparedDescription','') : '') &&
        card.keys().hasOnly(['id','origin','formId','sequence','categorySequence','analysisStarted','responsesClosedAt','analysisClosed','preparedDescription','resultAt']) &&
        (published ? card.resultAt == getAfter(occurrenceResultPath(id)).data.updatedAt :
          !card.keys().hasAny(['resultAt']));
    }
    function occurrenceCardMatches(id, entry) {
      return entry.origin == 'hospital' || validOccurrenceCard(id,getAfter(occurrenceCardPath(id)).data,entry);
    }
    // Preserve the parent folder's existing rules for registrations and historical reads.
    // A separate pause applies to both SAHMT and NSP analyses.
    function occurrenceAnalysisOpen() {
      let path = /databases/$(database)/documents/runtimePolicy/folders;
      return !exists(path) || !get(path).data.disabled.hasAny(['registros/ocorrencias/analises']) || occurrenceAdministrator();
    }
    match /occurrenceAnalysisCards/{id} {
      // The author can retry a saved registration without opening the analysis list.
      allow get: if activeUser() && (occurrenceAnalysisOpen() || (fcRecordsFolderOpen_('registros/ocorrencias') && get(auditPath(id)).data.uid == request.auth.uid));
      allow list: if occurrenceAnalysisOpen() && activeUser() && request.query.limit != null && request.query.limit <= 30;
      allow create: if canWrite() && getAfter(occurrenceFollowupPath(id)).data.createdAt == request.time &&
        validOccurrenceCard(id,request.resource.data,getAfter(occurrenceFollowupPath(id)).data);
      allow update: if occurrenceAnalysisOpen() && canManageGra() &&
        validOccurrenceCard(id,request.resource.data,getAfter(occurrenceFollowupPath(id)).data);
      allow delete: if false;
    }
    function validOccurrenceNumber(id, data) {
      let counter = getAfter(occurrenceCounterPath()).data;
      let entry = getAfter(occurrenceFollowupPath(id)).data;
      return data.sequence is int && data.sequence > 0 && counter.last == data.sequence && counter.reportId == id &&
        entry.id == id && entry.origin == 'app' && entry.sequence == data.sequence && entry.createdAt == request.time &&
        entry.get('categorySequence',null) == data.get('categorySequence',null);
    }
    function validLegacyOccurrenceNumber(data) {
      let counter = occurrenceCounterPath();
      return !data.keys().hasAny(['sequence','categorySequence']) &&
        (!existsAfter(counter) || !getAfter(counter).data.keys().hasAny(['categoryLast']));
    }
    function validOccurrenceCategoryAdvance(data, previous, report) {
      let categories = previous.get('categoryLast',null);
      return categories == null
        ? !data.keys().hasAny(['categoryLast']) && !report.keys().hasAny(['categorySequence'])
        : data.categoryLast is map &&
          data.categoryLast.diff(categories).affectedKeys().hasOnly([report.formId]) &&
          report.categorySequence is int && report.categorySequence > 0 &&
          report.categorySequence == categories.get(report.formId,0) + 1 &&
          data.categoryLast.get(report.formId,0) == report.categorySequence;
    }
    function validOccurrenceCounter(data, next, previous) {
      let report = getAfter(reportPath(data.reportId)).data;
      return data.keys().hasOnly(['last','reportId','categoryLast']) && data.last is int && data.last == next &&
        data.reportId is string && data.reportId.matches('^[A-Fa-f0-9-]{36}$') &&
        !exists(reportPath(data.reportId)) && report.createdAt == request.time && report.sequence == data.last &&
        validOccurrenceCategoryAdvance(data,previous,report);
    }
    match /occurrenceSequences/app {
      allow get: if canWrite() && fcRecordsFolderOpen_('registros/ocorrencias');
      allow create: if canWrite() && fcRecordsFolderOpen_('registros/ocorrencias') && validOccurrenceCounter(request.resource.data,1,{});
      allow update: if canWrite() && fcRecordsFolderOpen_('registros/ocorrencias') && validOccurrenceCounter(request.resource.data,resource.data.last+1,resource.data);
      allow list, delete: if false;
    }
    function occurrenceThemePolicyActive() {
      let path = /databases/$(database)/documents/occurrenceRuntime/thematicScoring;
      return exists(path) && get(path).data.enabled == true;
    }
    function occurrenceThemePath(theme) {
      return /databases/$(database)/documents/occurrenceScoreThemes/$(theme);
    }
    function occurrenceThemePoolPath(poolId) {
      return /databases/$(database)/documents/occurrenceThemePools/$(poolId);
    }
    function occurrenceThemeMemberPath(theme,uid) {
      return /databases/$(database)/documents/occurrenceScoreThemes/$(theme)/people/$(uid);
    }
    function occurrenceSettlementDay(startedAt) {
      let offset = duration.value(3,'h');
      let local = startedAt - offset;
      let third = local.month() + 3;
      let month = (third - 1) % 12 + 1;
      let year = local.year() + (third > 12 ? 1 : 0);
      let nextMonth = month % 12 + 1;
      let nextYear = year + (nextMonth == 1 ? 1 : 0);
      let lastDay = (timestamp.date(nextYear,nextMonth,1) - duration.value(1,'d')).day();
      return timestamp.date(year,month,local.day() < lastDay ? local.day() : lastDay) + offset;
    }
    function occurrenceThemeOpen(startedAt) {
      return request.time < occurrenceSettlementDay(startedAt) + (startedAt - duration.value(3,'h')).time();
    }
    function pairedOccurrenceRegistration(id,report,audit) {
      return occurrenceThemePolicyActive() && report.pointsStatus != 'MONTHLY_REGISTRATION' ?
        pairedPooledOccurrence(id,report,audit) :
        report.pointsStatus == 'MONTHLY_REGISTRATION' ? pairedMonthlyOccurrence(id,report,audit) :
        !report.keys().hasAny(['scoreTheme','scorePoolId']) && report.pointsClaimed == 3 && pairedScoreAfter(id,report);
    }
    function pairedMonthlyOccurrence(id,report,audit) {
      let policy = /databases/$(database)/documents/occurrenceRuntime/thematicScoring;
      return exists(policy) && get(policy).data.get('monthlyRegistration', false) == true &&
        audit.pointsStatus == 'MONTHLY_REGISTRATION' && report.pointsClaimed == 0 &&
        !report.keys().hasAny(['scoreTheme','scorePoolId']) && !existsAfter(scorePath(id));
    }
    function pairedPooledOccurrence(id,report,audit) {
      let theme = report.scoreTheme;
      let window = getAfter(occurrenceThemePath(theme)).data;
      let member = getAfter(occurrenceThemeMemberPath(theme,request.auth.uid)).data;
      return (theme == report.formId || theme in OCCURRENCE_SHARED_SCORE_THEMES) &&
        report.pointsClaimed == 0 && audit.pointsStatus == report.pointsStatus && !existsAfter(scorePath(id)) &&
        report.scorePoolId == window.poolId && member.poolId == window.poolId &&
        (window.startedAt == request.time || occurrenceThemeOpen(window.startedAt)) &&
        (report.pointsStatus == 'POOL_PENDING' ? member.reportId == id : member.reportId != id);
    }
    function validOccurrencePoolReporter(theme,poolId,id) {
      let report = getAfter(reportPath(id)).data;
      return report.createdAt == request.time && report.pointsStatus == 'POOL_PENDING' &&
        report.scoreTheme == theme && report.scorePoolId == poolId && getAfter(auditPath(id)).data.uid == request.auth.uid;
    }
    function validOccurrenceThemePointer(theme,data) {
      return data.keys().hasOnly(['startedAt','poolId']) && data.startedAt == request.time &&
        validOccurrencePoolReporter(theme,data.poolId,data.poolId) &&
        getAfter(occurrenceThemePoolPath(data.poolId)).data.startedAt == request.time;
    }
    match /occurrenceRuntime/thematicScoring {
      allow get: if activeUser();
    }
    match /occurrenceScoreWindows/{uid}/themes/{theme} {
      allow read, write: if false;
    }
    match /occurrenceScoreThemes/{theme} {
      allow get: if activeUser();
      allow create: if canWrite() && validOccurrenceThemePointer(theme,request.resource.data);
      allow update: if canWrite() && !occurrenceThemeOpen(resource.data.startedAt) &&
        validOccurrenceThemePointer(theme,request.resource.data);
      match /people/{uid} {
        allow get: if activeUser() && request.auth.uid == uid;
        allow create, update: if canWrite() && request.auth.uid == uid &&
          request.resource.data.keys().hasOnly(['poolId','reportId']) &&
          (resource == null || request.resource.data.poolId != resource.data.poolId) &&
          validOccurrencePoolReporter(theme,request.resource.data.poolId,request.resource.data.reportId) &&
          getAfter(occurrenceThemePoolPath(request.resource.data.poolId)).data.reporters[uid] == request.resource.data.reportId;
      }
    }
    match /occurrenceThemePools/{poolId} {
      allow create: if canWrite() && request.resource.data.keys().hasOnly(['theme','startedAt','settleAt','reporters']) &&
        request.resource.data.startedAt == request.time &&
        request.resource.data.settleAt == occurrenceSettlementDay(request.time) &&
        request.resource.data.reporters.keys().hasOnly([request.auth.uid]) &&
        validOccurrencePoolReporter(request.resource.data.theme,poolId,request.resource.data.reporters[request.auth.uid]);
      allow update: if canWrite() && occurrenceThemeOpen(resource.data.startedAt) &&
        request.resource.data.diff(resource.data).affectedKeys().hasOnly(['reporters']) &&
        request.resource.data.reporters.diff(resource.data.reporters).addedKeys().hasOnly([request.auth.uid]) &&
        request.resource.data.reporters.diff(resource.data.reporters).removedKeys().size() == 0 &&
        request.resource.data.reporters.diff(resource.data.reporters).changedKeys().size() == 0 &&
        validOccurrencePoolReporter(resource.data.theme,poolId,request.resource.data.reporters[request.auth.uid]);
    }
    function occurrenceRegistrationExceptionPath(id) {
      return /databases/$(database)/documents/occurrenceRegistrationExceptions/$(id);
    }
    match /occurrenceRegistrationExceptions/{id} {
      allow get: if canManageGra() && fcRecordsFolderOpen_('registros/ocorrencias');
      allow list, create, update, delete: if false;
    }
    function validOccurrenceRegistrationReview(id,data) {
      let report = get(occurrenceFollowupPath(id)).data;
      let audit = get(auditPath(id)).data;
      return data.keys().hasOnly(['id','status','reason','reviewerUid','updatedAt','previousApproval']) &&
        data.keys().hasAll(['id','status','reason','reviewerUid','updatedAt']) &&
        data.id == id && report.id == id && report.origin == 'app' &&
        audit.reportId == id && audit.anonymous == false &&
        (report.createdAt >= timestamp.date(2026,12,1) + duration.value(3,'h') ||
          exists(occurrenceRegistrationExceptionPath(id)) && get(occurrenceRegistrationExceptionPath(id)).data.uid == audit.uid) &&
        data.reviewerUid == request.auth.uid && data.updatedAt == request.time &&
        data.reason is string && data.reason.size() <= 500 &&
        (data.status == 'APPROVED' && data.reason == '' ||
          data.status == 'ANNULLED' && data.reason.size() >= 5 && data.reason.matches('(?s).*\\S.*'));
    }
    match /occurrenceRegistrationReviews/{id} {
      allow get: if canManageGra() && fcRecordsFolderOpen_('registros/ocorrencias');
      allow create: if canManageGra() && fcRecordsFolderOpen_('registros/ocorrencias') &&
        validOccurrenceRegistrationReview(id,request.resource.data) &&
        !request.resource.data.keys().hasAny(['previousApproval']);
      allow update: if canManageGra() && fcRecordsFolderOpen_('registros/ocorrencias') &&
        resource.data.status == 'APPROVED' && request.resource.data.status == 'ANNULLED' &&
        validOccurrenceRegistrationReview(id,request.resource.data) &&
        request.resource.data.previousApproval == {
          'reviewerUid':resource.data.reviewerUid,'updatedAt':resource.data.updatedAt
        };
      allow list, delete: if false;
    }
    function occurrenceText(value,max) {
      return value is string && value.size() <= max && value.matches('(?s).*\\S.*');
    }
    function validOccurrenceAppFields(data) {
      let fields = data.details;
      let classification = data.classification;
      let formId = data.formId;
      return OCCURRENCE_FOLLOWUP_FORM_FIELDS;
    }
    function validOccurrenceFollowup(id,data) {
      return data.keys().hasAll(['schemaVersion','id','origin','formId','occurredOn','title','description','classification','details','createdAt']) &&
        data.keys().hasOnly(['schemaVersion','id','origin','formId','occurredOn','title','description','classification','details','createdAt','sequence','categorySequence','hospitalNumber']) &&
        data.schemaVersion == 1 && data.id == id &&
        data.formId in ['F01','F02','F03','F04','F05','F06','F07','F08','F09','F10'] &&
        data.classification is map && data.details is map &&
        (data.origin == 'hospital' ? data.classification.size() == 0 && data.details.size() == 0 : validOccurrenceAppFields(data)) &&
        data.createdAt == request.time &&
        (data.origin == 'app' && data.formId == 'F10' ?
          data.occurredOn == null && data.title == null && data.description == null :
          data.occurredOn is string && data.occurredOn.matches('^\\d{4}-\\d{2}-\\d{2}$') &&
          occurrenceText(data.title,180) && occurrenceText(data.description,5000));
    }
    function validAppOccurrenceFollowup(id,data) {
      let report = getAfter(reportPath(id)).data;
      return data.origin == 'app' && !data.keys().hasAny(['hospitalNumber']) &&
        report.createdAt == request.time && report.sequence == data.sequence && report.formId == data.formId &&
        report.get('categorySequence',null) == data.get('categorySequence',null) &&
        report.details.eventClassification == data.details.eventClassification &&
        report.occurredOn == data.occurredOn && getAfter(auditPath(id)).data.uid == request.auth.uid;
    }
    function validHospitalOccurrenceFollowup(id,data) {
      return data.origin == 'hospital' && !data.keys().hasAny(['sequence','categorySequence']) &&
        data.hospitalNumber is string && data.hospitalNumber.matches('^[1-9][0-9]{0,11}$') &&
        id == 'gr-' + data.hospitalNumber &&
        getAfter(occurrenceHospitalAuditPath(id)).data.createdAt == request.time;
    }
    function validOccurrenceAnalysis(data) {
      let analysis = data.analysis;
      return data.keys().hasOnly(['analysis','updatedAt']) && data.updatedAt == request.time &&
        analysis is map && analysis.keys().hasOnly(['problem','cause','review','correction','plan']) &&
        occurrenceText(analysis.problem,3000) && occurrenceText(analysis.cause,3000) &&
        occurrenceText(analysis.review,3000) && occurrenceText(analysis.correction,3000) && occurrenceText(analysis.plan,3000);
    }
    match /occurrenceFollowups/{id} {
      allow get: if occurrenceAnalysisOpen() && activeUser() && (id.matches('^gr-[1-9][0-9]{0,11}$') || canManageGra());
      allow list: if occurrenceAnalysisOpen() && activeUser() && (resource.data.origin == 'hospital' || canManageGra()) &&
        request.query.limit != null && request.query.limit <= 30;
      allow create: if fcRecordsFolderOpen_('registros/ocorrencias') && validOccurrenceFollowup(id,request.resource.data) &&
        occurrenceCardMatches(id,request.resource.data) &&
        ((request.resource.data.origin == 'app' && canWrite() && validAppOccurrenceFollowup(id,request.resource.data)) ||
          (request.resource.data.origin == 'hospital' && occurrenceAnalysisOpen() && canRegisterHospitalOccurrence() && validHospitalOccurrenceFollowup(id,request.resource.data)));
      allow update: if occurrenceAnalysisOpen() && canManageOccurrence(id) && occurrenceCardMatches(id,request.resource.data) && (
        (resource.data.get('analysisStarted',false) && !resource.data.get('analysisClosed',false) &&
          request.resource.data.diff(resource.data).affectedKeys().hasOnly(['preparedDescription']) &&
          !exists(graDocumentPath(id,'preparation')) &&
          resource.data.get('responsesClosedAt',null) == null && occurrenceText(request.resource.data.preparedDescription,5000)) ||
        (request.resource.data.diff(resource.data).affectedKeys().hasOnly(['analysisStarted','preparedDescription']) &&
          !resource.data.get('analysisStarted',false) && request.resource.data.analysisStarted == true &&
          !resource.data.get('analysisClosed',false) && occurrenceText(request.resource.data.preparedDescription,5000) &&
          getAfter(occurrenceQuestionnairePath(id)).data.publishedAt == request.time) ||
        (request.resource.data.diff(resource.data).affectedKeys().hasOnly(['responsesClosedAt']) &&
          resource.data.get('analysisStarted',false) && !resource.data.get('analysisClosed',false) &&
          resource.data.get('responsesClosedAt',null) == null && request.resource.data.responsesClosedAt == request.time &&
          occurrenceResponseDeadlinePassed(id)) ||
        (request.resource.data.diff(resource.data).affectedKeys().hasOnly(['analysisClosed']) &&
          request.resource.data.analysisClosed == true &&
          !resource.data.get('eventClosed',false) && getAfter(occurrenceResultPath(id)).data.updatedAt == request.time) ||
        (request.resource.data.diff(resource.data).affectedKeys().hasOnly(['eventClosed']) &&
          request.resource.data.eventClosed == true && resource.data.get('analysisClosed',false) &&
          exists(occurrenceResultPath(id)))
      );
      allow delete: if false;
      match /preparationContext/current {
        allow get: if occurrenceAnalysisOpen() && canManageOccurrence(id);
        allow create: if canWrite() && !exists(reportPath(id)) &&
          getAfter(occurrenceFollowupPath(id)).data.origin == 'app' &&
          getAfter(auditPath(id)).data.uid == request.auth.uid &&
          request.resource.data.keys().hasOnly(['fields','clinical','attendance']) &&
          request.resource.data.fields is map &&
          request.resource.data.fields.size() > 0 &&
          request.resource.data.fields.keys().hasOnly(['immediateAction','chartDisclosure','analysisParticipants','patientFactors','taskFactors',
            'individualFactors','teamFactors','workEnvironmentFactors','informationTechnologyFactors']) &&
          request.resource.data.fields.diff(getAfter(reportPath(id)).data.details.actionFollowup).affectedKeys().hasOnly(['immediateAction']) &&
          request.resource.data.fields.get('analysisParticipants','Serviço de Anestesiologia') == 'Serviço de Anestesiologia' &&
          validOccurrenceAnalysisClinical(request.resource.data.get('clinical',{})) &&
          (!request.resource.data.keys().hasAny(['attendance']) ||
            validOccurrenceAnalysisAttendance(id,request.resource.data.attendance)) &&
          (!request.resource.data.fields.keys().hasAny(['immediateAction']) ||
            (getAfter(reportPath(id)).data.formId == 'F02' && occurrenceText(request.resource.data.fields.immediateAction,3000)));
        allow list, update, delete: if false;
      }
      match /analyses/{uid} {
        allow get: if occurrenceAnalysisOpen() && activeUser() && (request.auth.uid == uid || occurrenceAdministrator());
        allow list: if occurrenceAnalysisOpen() && canManageOccurrence(id) && request.query.limit != null && request.query.limit <= 30;
        allow create, update: if occurrenceAnalysisOpen() && activeUser() && request.auth.uid == uid && fcRecordsFolderOpen_('registros/ocorrencias') &&
          get(occurrenceFollowupPath(id)).data.origin == 'hospital' &&
          get(occurrenceFollowupPath(id)).data.get('responsesClosedAt',null) == null &&
          !get(occurrenceFollowupPath(id)).data.get('analysisClosed',false) &&
          get(occurrenceFollowupPath(id)).data.formId != 'F08' && !exists(occurrenceQuestionnairePath(id)) && validOccurrenceAnalysis(request.resource.data);
        allow delete: if false;
      }
      match /ethicalReview/current {
        allow get: if occurrenceAnalysisOpen() && canManageOccurrence(id) && get(occurrenceFollowupPath(id)).data.formId == 'F08';
        allow create, update: if occurrenceAnalysisOpen() && canManageOccurrence(id) && get(occurrenceFollowupPath(id)).data.formId == 'F08' &&
          request.resource.data.keys().hasOnly(['text','updatedAt']) &&
          request.resource.data.text is string && request.resource.data.text.size() <= 20000 &&
          request.resource.data.updatedAt == request.time;
        allow delete: if false;
      }
      match /analysisQuestionnaire/current {
        allow get: if occurrenceAnalysisOpen() && activeUser() && (canManageOccurrence(id) ||
          get(occurrenceFollowupPath(id)).data.get('analysisStarted',false) ||
          get(occurrenceFollowupPath(id)).data.origin == 'hospital');
        allow create: if occurrenceAnalysisOpen() && canManageOccurrence(id) && exists(occurrenceFollowupPath(id)) &&
          !get(occurrenceFollowupPath(id)).data.get('analysisClosed',false) &&
          getAfter(occurrenceFollowupPath(id)).data.get('analysisStarted',false) && validOccurrenceQuestionnaire(id,request.resource.data);
        allow update: if occurrenceAnalysisOpen() && resource.data.get('canRevise',false) && resource.data.get('lockedAt',null) == null &&
          (validOccurrenceQuestionLock(id) ||
            (request.resource.data.diff(resource.data).affectedKeys().hasOnly(['questions','revision']) &&
              canManageOccurrence(id) && get(occurrenceFollowupPath(id)).data.get('analysisStarted',false) &&
              !getAfter(occurrenceFollowupPath(id)).data.get('analysisClosed',false) &&
              getAfter(occurrenceFollowupPath(id)).data.get('responsesClosedAt',null) == null &&
              request.resource.data.revision == resource.data.get('revision',0)+1 &&
              validOccurrenceQuestionItems(id,request.resource.data.questions)));
        allow delete: if false;
      }
      match /ethicalPollResponses/{uid} {
        allow get: if occurrenceAnalysisOpen() && activeUser() && request.auth.uid == uid && exists(occurrenceFollowupPath(id));
        allow list: if occurrenceAnalysisOpen() && canManageOccurrence(id) && occurrenceResponseDeadlinePassed(id) &&
          request.query.limit != null && request.query.limit <= 30;
        allow create: if occurrenceAnalysisOpen() && activeUser() && request.auth.uid == uid && fcRecordsFolderOpen_('registros/ocorrencias') &&
          exists(occurrenceFollowupPath(id)) && !getAfter(occurrenceFollowupPath(id)).data.get('analysisClosed',false) &&
          (id.matches('^gr-[1-9][0-9]{0,11}$') || getAfter(occurrenceFollowupPath(id)).data.get('analysisStarted',false)) &&
          getAfter(occurrenceFollowupPath(id)).data.get('responsesClosedAt',null) == null && validOccurrenceResponse(id,request.resource.data);
        allow update, delete: if false;
      }
      match /ethicalPollResult/current {
        allow get: if occurrenceAnalysisOpen() && activeUser() && (canManageOccurrence(id) ||
          get(occurrenceFollowupPath(id)).data.get('analysisClosed',false));
        allow create, update: if occurrenceAnalysisOpen() && canManageOccurrence(id) && exists(occurrenceFollowupPath(id)) &&
          (get(occurrenceFollowupPath(id)).data.get('analysisClosed',false) ||
            get(occurrenceFollowupPath(id)).data.get('responsesClosedAt',null) is timestamp) &&
          !get(occurrenceFollowupPath(id)).data.get('eventClosed',false) &&
          getAfter(occurrenceFollowupPath(id)).data.analysisClosed == true &&
          ((id.matches('^gr-[1-9][0-9]{0,11}$') && !request.resource.data.get('hasDocument',false)) ||
            (!get(occurrenceFollowupPath(id)).data.get('analysisClosed',false) &&
              (request.resource.data.get('hasDocument',false) ? !exists(occurrenceResultPath(id)) &&
                getAfter(graDocumentPath(id,'final')).data.publishedAt == request.time :
                request.resource.data.diff(get(occurrenceResultDraftPath(id)).data).affectedKeys().hasOnly(['updatedAt'])))) &&
          validOccurrenceResultText(request.resource.data) &&
          validOpenGraFinal(id,request.resource.data) &&
          (resource == null ? (request.resource.data.get('actions',[]).size() == 0 ||
            getAfter(occurrencePublishedActionPath(id)).data.actions == request.resource.data.actions) :
            request.resource.data.get('actions',[]) == resource.data.get('actions',[]));
        allow delete: if false;
      }
      match /analysisResultDraft/current {
        allow get: if occurrenceAnalysisOpen() && canManageGra();
        allow create, update: if occurrenceAnalysisOpen() && canManageGra() && !request.resource.data.keys().hasAny(['hasDocument']) &&
          get(occurrenceFollowupPath(id)).data.origin == 'app' &&
          get(occurrenceFollowupPath(id)).data.get('responsesClosedAt',null) is timestamp &&
          !get(occurrenceFollowupPath(id)).data.get('analysisClosed',false) && validOccurrenceResultText(request.resource.data);
        allow delete: if false;
      }
      match /analysisAcknowledgements/{uid} {
        allow get: if occurrenceAnalysisOpen() && activeUser() && request.auth.uid == uid && exists(occurrenceFollowupPath(id));
        allow create, update: if occurrenceAnalysisOpen() && activeUser() && request.auth.uid == uid &&
          get(occurrenceFollowupPath(id)).data.get('analysisClosed',false) &&
          request.resource.data.keys().hasOnly(['resultAt','acknowledgedAt']) &&
          request.resource.data.resultAt == get(occurrenceResultPath(id)).data.updatedAt &&
          request.resource.data.acknowledgedAt == request.time &&
          (resource == null || resource.data.resultAt != request.resource.data.resultAt);
        allow list, delete: if false;
      }
      match /graDocuments/{stage} {
        allow get: if occurrenceAnalysisOpen() && activeUser() && fcRecordsFolderOpen_('registros/ocorrencias') &&
          ((stage == 'preparation' && get(occurrenceFollowupPath(id)).data.get('analysisStarted',false)) ||
           (stage == 'final' && get(occurrenceFollowupPath(id)).data.get('analysisClosed',false)));
        allow create: if occurrenceAnalysisOpen() && canManageGra() &&
          getAfter(occurrenceFollowupPath(id)).data.origin == 'app' &&
          validGraDocument(request.resource.data) &&
          ((stage == 'preparation' && getAfter(occurrenceQuestionnairePath(id)).data.publishedAt == request.time &&
            getAfter(occurrenceQuestionnairePath(id)).data.responsesUntil is timestamp) ||
           (stage == 'final' && getAfter(occurrenceResultPath(id)).data.updatedAt == request.time &&
            getAfter(occurrenceResultPath(id)).data.hasDocument == true));
        allow list, update, delete: if false;
      }
    }
    function graDocumentPath(id,stage) {
      return /databases/$(database)/documents/occurrenceFollowups/$(id)/graDocuments/$(stage);
    }
    function validGraDocument(data) {
      return data.keys().hasOnly(['content','publishedAt']) && data.publishedAt == request.time &&
        data.content is bytes && data.content.size() >= 8 && data.content.size() <= 716800;
    }
    function occurrenceResponseDeadlinePassed(id) {
      let path = occurrenceQuestionnairePath(id);
      return !exists(path) || request.time >= get(path).data.get('responsesUntil',request.time);
    }
    function validOpenGraFinal(id,data) {
      let path = occurrenceQuestionnairePath(id);
      return id.matches('^gr-[1-9][0-9]{0,11}$') || !exists(path) ||
        get(path).data.get('responseMode','choice') != 'open' ||
        (data.get('hasDocument',false) && data.get('actions',[]).size() == 1);
    }
    function validOccurrenceResultText(data) {
      let date = data.get('dueDate','2000-01-01');
      let actions = data.get('actions',[]);
      return data.keys().hasOnly(['text','updatedAt','dueDate','hasDocument','actions']) && data.get('hasDocument',false) is bool && date is string &&
        actions is list && (actions.size() == 0 || validPublishedOccurrenceActions(actions)) &&
        date.matches('^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$') &&
        occurrenceText(data.text,20000) && data.updatedAt == request.time;
    }
    function newOccurrenceScoreEvidence(id, subcollection, timeField) {
      let event = /databases/$(database)/documents/occurrenceFollowups/$(id)/$(subcollection)/$(request.auth.uid);
      return !exists(event) && getAfter(event).data[timeField] == request.time;
    }
    function validParticipationScore(claimId, data) {
      return data.keys().hasOnly(['schemaVersion','id','source','sourceId','uid','points','status','createdAt']) &&
        data.schemaVersion == 1 && data.id == claimId && data.uid == request.auth.uid &&
        data.sourceId is string && data.sourceId.matches('^([A-Fa-f0-9-]{36}|gr-[1-9][0-9]{0,11})$') &&
        data.points == 1 && data.status == 'PENDING_VALIDATION' && data.createdAt == request.time &&
        ((data.source == 'ANALISE_OCORRENCIA' && claimId == 'analysis-'+data.sourceId+'_'+request.auth.uid &&
          newOccurrenceScoreEvidence(data.sourceId,'ethicalPollResponses','submittedAt')) ||
         (data.source == 'CIENCIA_OCORRENCIA' && claimId == 'ack-'+data.sourceId+'_'+request.auth.uid &&
          newOccurrenceScoreEvidence(data.sourceId,'analysisAcknowledgements','acknowledgedAt')));
    }
    match /occurrenceScoreClaims/{claimId} {
      allow get: if activeUser() && resource.data.uid == request.auth.uid &&
        resource.data.source in ['ANALISE_OCORRENCIA','CIENCIA_OCORRENCIA'];
      allow create: if occurrenceAnalysisOpen() && activeUser() && validParticipationScore(claimId,request.resource.data);
    }
    function occurrenceQuestionnairePath(id) {
      return /databases/$(database)/documents/occurrenceFollowups/$(id)/analysisQuestionnaire/current;
    }
    function validOccurrenceQuestion(question) {
      let options = question.options;
      return question is map && question.keys().hasOnly(['prompt','options']) &&
        occurrenceText(question.prompt,OCCURRENCE_PROMPT_LIMIT) &&
        options is list && options.size() >= 2 && options.size() <= OCCURRENCE_OPTION_LIMIT &&
        OCCURRENCE_OPTION_CHECKS;
    }
    function validOccurrenceAnalysisClinical(clinical) {
      return clinical is map && clinical.keys().hasOnly(['age','sex','diagnosisOrTreatment']) &&
        occurrenceText(clinical.get('age','—'),40) &&
        occurrenceText(clinical.get('sex','—'),12) &&
        occurrenceText(clinical.get('diagnosisOrTreatment','—'),3000);
    }
    function validOccurrenceAnalysisAttendance(id,attendance) {
      let report = getAfter(reportPath(id)).data;
      return occurrenceText(attendance,180) &&
        attendance == report.details.get('attendance',report.classification.get('patientOrAttendance',''));
    }
    function validSafetyQuestion(question) {
      let options = question.options;
      // Keep the question shape and answer bounds within the ten-question evaluation budget.
      // The app also normalizes each option's text on publication and on read.
      return question.keys().hasOnly(['prompt','options']) &&
        question.prompt is string &&
        options is list && options.size() >= 2 && options.size() <= OCCURRENCE_OPTION_LIMIT;
    }
    function validOccurrenceQuestionnaire(id,data) {
      let deadline = data.get('responsesUntil',request.time);
      return data.publishedAt == request.time &&
        (deadline == request.time
          ? data.keys().hasOnly(['questions','publishedAt','canRevise']) && data.get('canRevise',false) is bool &&
            validOccurrenceQuestionItems(id,data.questions)
          : data.keys().hasOnly(['questions','publishedAt','canRevise','responsesUntil','responseMode']) &&
            data.get('canRevise',false) == false && deadline is timestamp && deadline > request.time &&
            getAfter(graDocumentPath(id,'preparation')).data.publishedAt == request.time &&
            (data.get('responseMode','choice') == 'open' ? validGraOpenQuestions(data.questions) :
              data.get('responseMode','choice') == 'choice' && validGraWordQuestions(id,data.questions)));
    }
    function validGraOpenQuestion(question) {
      return question.keys().hasOnly(['prompt','options']) && question.options == [] &&
        occurrenceText(question.prompt,500);
    }
    function validGraOpenQuestions(questions) {
      return questions is list && questions.size() == 3 &&
        validGraOpenQuestion(questions[0]) && validGraOpenQuestion(questions[1]) && validGraOpenQuestion(questions[2]);
    }
    function validGraWordQuestions(id,questions) {
      let ethical = getAfter(occurrenceFollowupPath(id)).data.formId == 'F08';
      return questions is list && questions.size() == (ethical ? 4 : 5) &&
        validSafetyQuestion(questions[0]) && validSafetyQuestion(questions[1]) &&
        validSafetyQuestion(questions[2]) && validSafetyQuestion(questions[3]) &&
        (ethical || (validSafetyQuestion(questions[4]) && questions[4].options.size() == 3));
    }
    function validOccurrenceQuestionItems(id,questions) {
      let ethical = getAfter(occurrenceFollowupPath(id)).data.formId == 'F08';
      return questions is list &&
        (ethical ? (questions.size() == OCCURRENCE_QUESTION_COUNT && OCCURRENCE_QUESTION_CHECKS) :
          validSafetyQuestionnaire(questions));
    }
    function validOccurrenceQuestionLock(id) {
      let response = /databases/$(database)/documents/occurrenceFollowups/$(id)/ethicalPollResponses/$(request.auth.uid);
      return request.resource.data.diff(resource.data).affectedKeys().hasOnly(['lockedAt']) &&
        activeUser() && request.resource.data.lockedAt == request.time &&
        !exists(response) && getAfter(response).data.submittedAt == request.time;
    }
    function validSafetyQuestionnaire(questions) {
      return questions.size() >= OCCURRENCE_SAFETY_MIN_QUESTIONS && questions.size() <= OCCURRENCE_SAFETY_MAX_QUESTIONS &&
        OCCURRENCE_SAFETY_QUESTION_CHECKS &&
        questions[questions.size()-1].options.size() <= OCCURRENCE_IMPROVEMENT_OPTION_LIMIT;
    }
    function validOccurrenceResponse(id,data) {
      let answers = data.answers;
      let questionnaire = getAfter(occurrenceQuestionnairePath(id)).data;
      let questions = questionnaire.questions;
      return data.keys().hasOnly(['answers','comment','submittedAt','questionnaireRevision']) &&
        request.time < questionnaire.get('responsesUntil',request.time + duration.value(1,'s')) &&
        (!questionnaire.get('canRevise',false) || questionnaire.get('lockedAt',null) is timestamp) &&
        data.get('questionnaireRevision',0) == questionnaire.get('revision',0) &&
        answers is list && answers.size() == questions.size() &&
        (questionnaire.get('responseMode','choice') == 'open'
          ? answers.size() == 3 && occurrenceText(answers[0],2000) && occurrenceText(answers[1],2000) &&
            occurrenceText(answers[2],2000)
          : answers.size() >= OCCURRENCE_QUESTION_COUNT && answers.size() <= OCCURRENCE_SAFETY_MAX_QUESTIONS &&
            OCCURRENCE_ANSWER_CHECKS) &&
        data.comment is string && data.comment.size() <= OCCURRENCE_COMMENT_LIMIT &&
        data.submittedAt == request.time;
    }
    match /occurrenceHospitalAudit/{id} {
      allow get: if canAudit() || occurrenceAdministrator();
      allow create: if occurrenceAnalysisOpen() && fcRecordsFolderOpen_('registros/ocorrencias') && canRegisterHospitalOccurrence() &&
        request.resource.data.keys().hasOnly(['uid','createdAt']) && request.resource.data.uid == request.auth.uid &&
        request.resource.data.createdAt == request.time && getAfter(occurrenceFollowupPath(id)).data.createdAt == request.time &&
        getAfter(occurrenceFollowupPath(id)).data.origin == 'hospital';
      allow list, update, delete: if false;
    }
    match /occurrenceHospitalGrants/{uid} {
      allow get: if activeUser() && (request.auth.uid == uid || occurrenceAdministrator());
      allow create, update: if occurrenceAdministrator() && request.resource.data.keys().hasOnly(['enabled','updatedAt','updatedBy']) &&
        request.resource.data.enabled is bool && request.resource.data.updatedAt == request.time && request.resource.data.updatedBy == request.auth.uid;
      allow list, delete: if false;
    }
    match /occurrenceDescriptionGrants/{uid} {
      allow get: if activeUser() && (request.auth.uid == uid || occurrenceAdministrator());
      allow create, update: if occurrenceAdministrator() && request.resource.data.keys().hasOnly(['enabled','updatedAt','updatedBy']) &&
        request.resource.data.enabled is bool && request.resource.data.updatedAt == request.time && request.resource.data.updatedBy == request.auth.uid;
      allow list, delete: if false;
    }
    match /occurrenceGraGrants/{uid} {
      allow get: if activeUser() && (request.auth.uid == uid || occurrenceAdministrator());
      allow create, update: if occurrenceAdministrator() && request.resource.data.keys().hasOnly(['enabled','updatedAt','updatedBy']) &&
        request.resource.data.enabled is bool && request.resource.data.updatedAt == request.time && request.resource.data.updatedBy == request.auth.uid;
      allow list, delete: if false;
    }
    function validPublishedOccurrenceActions(actions) {
      return actions is list && actions.size() >= 1 && actions.size() <= 8 &&
        occurrenceText(actions[0],500) &&
        (actions.size() <= 1 || occurrenceText(actions[1],500)) &&
        (actions.size() <= 2 || occurrenceText(actions[2],500)) &&
        (actions.size() <= 3 || occurrenceText(actions[3],500)) &&
        (actions.size() <= 4 || occurrenceText(actions[4],500)) &&
        (actions.size() <= 5 || occurrenceText(actions[5],500)) &&
        (actions.size() <= 6 || occurrenceText(actions[6],500)) &&
        (actions.size() <= 7 || occurrenceText(actions[7],500));
    }
    function occurrencePublishedActionPath(id) {
      return id.matches('^gr-[1-9][0-9]{0,11}$') ?
        /databases/$(database)/documents/occurrencePublishedHospitalActions/$(id) :
        /databases/$(database)/documents/occurrencePublishedActions/$(id);
    }
    function validOccurrenceActionPublication(id,data) {
      let hospital = id.matches('^gr-[1-9][0-9]{0,11}$');
      let entry = hospital ? getAfter(occurrenceFollowupPath(id)).data : getAfter(occurrenceCardPath(id)).data;
      let result = getAfter(occurrenceResultPath(id)).data;
      return data.keys().hasOnly(['id','formId','sequence','hospitalNumber','categorySequence','actions','dueDate','publishedAt']) &&
        data.id == id && data.formId == entry.formId && entry.analysisClosed &&
        (hospital ? data.hospitalNumber == entry.hospitalNumber && !data.keys().hasAny(['sequence','categorySequence']) :
          data.sequence == entry.sequence && !data.keys().hasAny(['hospitalNumber']) && entry.resultAt == request.time &&
          data.get('categorySequence',null) == entry.get('categorySequence',null)) &&
        result.updatedAt == request.time && data.publishedAt == request.time &&
        data.get('dueDate',null) == result.get('dueDate',null) &&
        (result.get('hasDocument',false) || data.actions == result.get('actions',[])) && validPublishedOccurrenceActions(data.actions);
    }
    match /occurrencePublishedActions/{id} {
      allow get: if occurrenceAnalysisOpen() && canManageGra() && fcRecordsFolderOpen_('registros/ocorrencias');
      allow list: if occurrenceAnalysisOpen() && canManageGra() && fcRecordsFolderOpen_('registros/ocorrencias') &&
        request.query.limit != null && request.query.limit <= 30;
      allow create: if occurrenceAnalysisOpen() && !id.matches('^gr-[1-9][0-9]{0,11}$') && canManageGra() && fcRecordsFolderOpen_('registros/ocorrencias') &&
        validOccurrenceActionPublication(id,request.resource.data);
      allow update, delete: if false;
    }
    match /occurrencePublishedHospitalActions/{id} {
      allow create: if occurrenceAnalysisOpen() && id.matches('^gr-[1-9][0-9]{0,11}$') && canEditOccurrenceDescription() && fcRecordsFolderOpen_('registros/ocorrencias') &&
        validOccurrenceActionPublication(id,request.resource.data);
      allow read, update, delete: if false;
    }

