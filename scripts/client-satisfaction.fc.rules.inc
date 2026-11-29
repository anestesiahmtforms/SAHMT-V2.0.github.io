    // BEGIN CLIENT_SATISFACTION_FC
    match /clientSatisfactionReports/{reportId} {
      function available() {
        return reportId == 'sahmt-2026-01' && activeUser() &&
          request.auth.token.aud == 'indicadores---sahmt' &&
          request.auth.token.iss == 'https://securetoken.google.com/indicadores---sahmt' &&
          fcRecordsFolderOpen_('registros');
      }
      function administrator() {
        return profile().get('role','') == 'administrador_app' ||
          profile().get('permissions',{}).get('admin',false) == true;
      }
      function validReport() {
        let d = request.resource.data;
        return d.keys().hasOnly(['result','analysis','proposal','action','version','proposalVersion','actionVersion','updatedAt','updatedBy']) &&
          d.result == resource.data.result &&
          d.analysis is string && d.analysis.size() <= 4000 &&
          d.proposal is string && d.proposal.size() > 0 && d.proposal.size() <= 4000 &&
          d.action is string && d.action.size() <= 4000 &&
          d.updatedAt == request.time && d.updatedBy == request.auth.uid &&
          d.version == resource.data.version + 1 &&
          d.proposalVersion == resource.data.proposalVersion + (d.proposal == resource.data.proposal ? 0 : 1) &&
          d.actionVersion == resource.data.actionVersion + (d.action == resource.data.action ? 0 : 1);
      }
      allow get: if available();
      allow update: if available() && administrator() && validReport();
      allow list, create, delete: if false;

      match /feedback/{uid} {
        function validFeedback(old) {
          let d = request.resource.data;
          let changed = d.diff(old).affectedKeys();
          let report = get(/databases/$(database)/documents/clientSatisfactionReports/$(reportId)).data;
          return changed.size() > 0 &&
            changed.hasOnly(['proposalVersion','proposalAt','actionVersion','actionAt','suggestion','suggestionVersion','suggestedAt']) &&
            (!changed.hasAny(['proposalVersion','proposalAt']) ||
              (d.proposalAt == request.time && d.proposalVersion == report.proposalVersion &&
               report.proposal.size() > 0 && d.proposalVersion != old.get('proposalVersion',0))) &&
            (!changed.hasAny(['actionVersion','actionAt']) ||
              (d.actionAt == request.time && d.actionVersion == report.actionVersion &&
               report.action.size() > 0 && d.actionVersion != old.get('actionVersion',0))) &&
            (!changed.hasAny(['suggestion','suggestionVersion','suggestedAt']) ||
              (d.suggestion is string && d.suggestion.size() > 0 && d.suggestion.size() <= 2000 &&
               d.suggestionVersion == report.proposalVersion && d.suggestedAt == request.time));
        }
        allow get: if available() && (uid == request.auth.uid || administrator());
        allow list: if available() && administrator() && request.query.limit != null && request.query.limit <= 15;
        allow create: if available() && uid == request.auth.uid && validFeedback({});
        allow update: if available() && uid == request.auth.uid && validFeedback(resource.data);
        allow delete: if false;
      }
    }
    // END CLIENT_SATISFACTION_FC
