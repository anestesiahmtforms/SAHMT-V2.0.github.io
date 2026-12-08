      match /fastingYears/{yearKey}/months/{period} {
        function canReadFasting() {
          return fcRecordsFolderOpen_('registros/qmentum') && qmentumUnits_3_qmUnit(unit);
        }
        function validFasting(d) {
          let monthPath = /databases/$(database)/documents/qmentumUnits/$(unit)/months/$(period);
          return yearKey.matches('^[0-9]{4}$') && period.matches('^' + yearKey + '-(0[1-9]|1[0-2])$') &&
            (!exists(monthPath) || get(monthPath).data.status == 'DRAFT') &&
            d.keys().hasOnly(['withinEightHours','assessed','version','updatedBy','updatedAt']) &&
            d.withinEightHours is int && d.assessed is int && d.withinEightHours >= 0 &&
            d.withinEightHours <= d.assessed && d.assessed <= 10000000 && d.version is int &&
            d.updatedBy == request.auth.uid && d.updatedAt == request.time;
        }
        function fastingHistoryMatches(d) {
          let path = /databases/$(database)/documents/qmentumUnits/$(unit)/fastingYears/$(yearKey)/months/$(period)/history/$(string(d.version));
          return !exists(path) && getAfter(path).data == d;
        }
        allow read: if canReadFasting();
        allow create: if canReadFasting() && validFasting(request.resource.data) &&
          request.resource.data.version == 1 && fastingHistoryMatches(request.resource.data);
        allow update: if canReadFasting() && validFasting(request.resource.data) &&
          request.resource.data.version == resource.data.version + 1 && fastingHistoryMatches(request.resource.data);
        match /history/{version} {
          allow get: if canReadFasting();
          allow create: if canReadFasting() && validFasting(request.resource.data) &&
            version == string(request.resource.data.version) &&
            getAfter(/databases/$(database)/documents/qmentumUnits/$(unit)/fastingYears/$(yearKey)/months/$(period)).data == request.resource.data;
        }
      }
