    // BEGIN ROP_INDICATORS_FC
    match /ropIndicatorRecords/{ropId}/periods/{period} {
      function canAccessRop() {
        return activeUser() && request.auth.token.aud == 'indicadores---sahmt' &&
          request.auth.token.iss == 'https://securetoken.google.com/indicadores---sahmt' &&
          fcRecordsFolderOpen_('registros') &&
          (profile().get('role','') == 'administrador_app' || profile().get('permissions',{}).get('admin',false) == true) &&
          ropId in ROP_INDICATOR_IDS;
      }
      function canRecord() {
        return canAccessRop() && period.matches('^20[0-9]{2}-(0[1-9]|1[0-2])$');
      }
      function validLegacyData(d) {
        return d.keys().hasOnly(['evaluated','compliant','notes','version','updatedAt','updatedBy']) &&
          d.evaluated is int && d.evaluated >= 0 && d.evaluated <= 1000000 &&
          d.compliant is int && d.compliant >= 0 && d.compliant <= d.evaluated &&
          d.notes is string && d.notes.size() <= 2000 &&
          d.version is int && d.version >= 1 && d.version <= 9007199254740991 &&
          d.updatedAt is timestamp && d.updatedBy is string;
      }
      function validLegacyWrite(d) {
        return validLegacyData(d) && d.updatedAt == request.time && d.updatedBy == request.auth.uid;
      }
      function validRopInput(i) {
        return i is map && i.keys().hasOnly(['mode','numerator','denominator','percentage','notes']) &&
          i.notes is string && i.notes.size() <= 2000 &&
          ((i.mode == 'COUNTS' && i.percentage == null &&
            i.numerator is int && i.denominator is int && i.numerator >= 0 && i.denominator >= 0 &&
            i.numerator <= i.denominator && i.denominator <= 1000000) ||
           (i.mode == 'RATE' && i.numerator == null && i.denominator == null &&
            (i.percentage is int || i.percentage is float) && i.percentage >= 0 && i.percentage <= 100));
      }
      function validRopRecord(d) {
        return d.keys().hasOnly(['schemaVersion','input','evaluated','compliant','notes','version','updatedAt','updatedBy']) &&
          d.schemaVersion == 2 && validRopInput(d.input) &&
          d.evaluated == d.input.denominator && d.compliant == d.input.numerator && d.notes == d.input.notes &&
          d.version is int && d.version >= 1 && d.version <= 9007199254740991 &&
          d.updatedAt == request.time && d.updatedBy == request.auth.uid;
      }
      function ropHistoryAfter(d) {
        let path = /databases/$(database)/documents/ropIndicatorRecords/$(ropId)/periods/$(period)/history/$(string(d.version));
        return !exists(path) && getAfter(path).data == d;
      }
      function ropLegacyPreserved() {
        let path = /databases/$(database)/documents/ropIndicatorRecords/$(ropId)/periods/$(period)/history/$(string(resource.data.version));
        return resource.data.get('schemaVersion',0) == 2 ||
          (validLegacyData(resource.data) && getAfter(path).data == resource.data);
      }
      allow get: if canRecord();
      allow list: if canAccessRop() && request.query.limit != null && request.query.limit <= 12;
      allow delete: if false;
      // Old clients may update an unconverted legacy record. A v2 record cannot be downgraded.
      allow create: if canRecord() && request.resource.data.version == 1 &&
        (validLegacyWrite(request.resource.data) || (validRopRecord(request.resource.data) && ropHistoryAfter(request.resource.data)));
      allow update: if canRecord() && request.resource.data.version == resource.data.version + 1 &&
        ((resource.data.get('schemaVersion',0) == 0 && validLegacyWrite(request.resource.data)) ||
         (validRopRecord(request.resource.data) && ropHistoryAfter(request.resource.data) && ropLegacyPreserved()));
      match /history/{version} {
        function ropCurrentHistory() {
          let path = /databases/$(database)/documents/ropIndicatorRecords/$(ropId)/periods/$(period);
          let d = request.resource.data;
          return validRopRecord(d) && version == string(d.version) && getAfter(path).data == d &&
            (!exists(path) ? d.version == 1 : d.version == get(path).data.version + 1);
        }
        function ropLegacySnapshot() {
          let path = /databases/$(database)/documents/ropIndicatorRecords/$(ropId)/periods/$(period);
          let d = request.resource.data;
          return validLegacyData(d) && version == string(d.version) && get(path).data == d &&
            getAfter(path).data.schemaVersion == 2 && getAfter(path).data.version == d.version + 1;
        }
        allow get: if canRecord();
        allow list: if canRecord() && request.query.limit != null && request.query.limit <= 100;
        allow create: if canRecord() && (ropCurrentHistory() || ropLegacySnapshot());
        allow update, delete: if false;
      }
    }
    // END ROP_INDICATORS_FC
