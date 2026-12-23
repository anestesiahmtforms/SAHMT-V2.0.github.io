    // BEGIN STRATEGIC_INDICATORS_FC
    match /strategicIndicatorRecords/{recordId} {
      function strategicReadable() {
        return activeUser() && request.auth.token.aud == 'indicadores---sahmt' &&
          request.auth.token.iss == 'https://securetoken.google.com/indicadores---sahmt' &&
          fcRecordsFolderOpen_('registros') && (profile().get('role','') == 'administrador_app' ||
          profile().get('permissions',{}).get('admin',false) == true);
      }
      function strategicWritable() {
        return strategicReadable();
      }
      function strategicNumber(value) {
        return (value is int || value is float) && value >= 0 && value <= STRATEGIC_COUNT_LIMIT;
      }
      function strategicInput(d) {
        let i = d.input;
        let overflow = d.indicatorId == 'strategic-ocupacao-das-agendas';
        return i is map && i.keys().hasOnly(['mode','numerator','denominator','percentage','notes']) &&
          i.notes is string && i.notes.size() <= 2000 &&
          ((i.mode == 'COUNTS' && i.percentage == null && strategicNumber(i.numerator) && strategicNumber(i.denominator) &&
            (overflow || (i.numerator is int && i.denominator is int && i.numerator <= i.denominator)) &&
            ((i.denominator == 0 && i.numerator == 0) ||
             (i.denominator > 0 && i.numerator / i.denominator <= STRATEGIC_PERCENTAGE_LIMIT / 100))) ||
           (i.mode == 'RATE' && i.numerator == null && i.denominator == null &&
            (i.percentage is int || i.percentage is float) && i.percentage >= 0 &&
            i.percentage <= (overflow ? STRATEGIC_PERCENTAGE_LIMIT : 100)));
      }
      function strategicRecord(d) {
        return d.keys().hasOnly(['schemaVersion','indicatorId','year','month','version','input','createdBy','createdAt','updatedBy','updatedAt']) &&
          d.schemaVersion == 1 && (d.indicatorId in STRATEGIC_EDITABLE_IDS ||
            (d.input.mode == 'RATE' && d.indicatorId in STRATEGIC_RATE_ONLY_IDS)) &&
          d.year is int && d.year >= 2000 && d.year <= 2099 && d.month is int && d.month >= 1 && d.month <= 12 &&
          recordId == string(d.year) + '-' + (d.month < 10 ? '0' : '') + string(d.month) + '_' + d.indicatorId &&
          d.version is int && d.version >= 1 && d.version <= 9007199254740991 && strategicInput(d) &&
          d.createdBy is string && d.createdAt is timestamp && d.updatedBy == request.auth.uid && d.updatedAt == request.time;
      }
      function strategicHistoryAfter(d) {
        let path = /databases/$(database)/documents/strategicIndicatorRecords/$(recordId)/history/$(string(d.version));
        return !exists(path) && getAfter(path).data == d;
      }
      allow get: if strategicReadable();
      allow list: if strategicReadable() && request.query.limit != null && request.query.limit <= 204;
      allow create: if strategicWritable() && strategicRecord(request.resource.data) && request.resource.data.version == 1 &&
        request.resource.data.createdBy == request.auth.uid && request.resource.data.createdAt == request.time &&
        strategicHistoryAfter(request.resource.data);
      allow update: if strategicWritable() && strategicRecord(request.resource.data) &&
        request.resource.data.version == resource.data.version + 1 &&
        request.resource.data.createdBy == resource.data.createdBy && request.resource.data.createdAt == resource.data.createdAt &&
        strategicHistoryAfter(request.resource.data);
      allow delete: if false;
      match /history/{version} {
        function strategicParentAfter() {
          let path = /databases/$(database)/documents/strategicIndicatorRecords/$(recordId);
          let d = request.resource.data;
          return version == string(d.version) && getAfter(path).data == d &&
            (!exists(path) || d.version == get(path).data.version + 1);
        }
        allow get: if strategicReadable();
        allow list: if strategicReadable() && request.query.limit != null && request.query.limit <= 100;
        allow create: if strategicWritable() && strategicRecord(request.resource.data) && strategicParentAfter();
        allow update, delete: if false;
      }
    }
    // END STRATEGIC_INDICATORS_FC
