    // BEGIN ROP_INDICATORS_FC
    match /ropIndicatorRecords/{ropId}/periods/{period} {
      function canRecord() {
        return activeUser() && request.auth.token.aud == 'indicadores---sahmt' &&
          request.auth.token.iss == 'https://securetoken.google.com/indicadores---sahmt' &&
          fcRecordsFolderOpen_('registros') &&
          (profile().get('role','') == 'administrador_app' || profile().get('permissions',{}).get('admin',false) == true) &&
          ropId in ROP_INDICATOR_IDS && period.matches('^20[0-9]{2}-(0[1-9]|1[0-2])$');
      }
      function validRecord() {
        let d = request.resource.data;
        return d.keys().hasOnly(['evaluated','compliant','notes','version','updatedAt','updatedBy']) &&
          d.evaluated is int && d.evaluated >= 0 && d.evaluated <= 1000000 &&
          d.compliant is int && d.compliant >= 0 && d.compliant <= d.evaluated &&
          d.notes is string && d.notes.size() <= 2000 &&
          d.version is int && d.updatedAt == request.time && d.updatedBy == request.auth.uid;
      }
      allow get: if canRecord();
      allow list, delete: if false;
      allow create: if canRecord() && validRecord() && request.resource.data.version == 1;
      allow update: if canRecord() && validRecord() && request.resource.data.version == resource.data.version + 1;
    }
    // END ROP_INDICATORS_FC
