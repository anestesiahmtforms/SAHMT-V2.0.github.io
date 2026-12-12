import {readFile,writeFile} from 'node:fs/promises';
import {restrictPreviewAccountWrites} from './lib/activity-preview-firestore-rules.js';
const block=`
    // CLIMATE_FREE_V1: submissions are validated only on the server.
    function surveyFolderOpen_(folder) {
      let path = /databases/$(database)/documents/runtimePolicy/folders;
      let policy = exists(path) ? get(path).data : {'schemaVersion': 1, 'revision': 1, 'disabled': []};
      return (memberCategoryActive_() && (get(/databases/$(database)/documents/users/$(request.auth.uid)).data.get('role', '') == 'administrador_app' || get(/databases/$(database)/documents/users/$(request.auth.uid)).data.get('permissions', {}).get('admin', false) == true)) || (policy.schemaVersion == 1 && policy.revision is int && policy.revision >= 1 &&
        policy.disabled is list && !policy.disabled.hasAny(['consultas', 'consultas/pesquisas', folder]));
    }
    function climateReader() { return request.auth != null && request.auth.token.get('climateReportReader', false) == true; }
    match /climateResponses/{id} { allow read, write: if false; }
    match /climateComments/{id} { allow read, write: if false; }
    match /climateCycles/{id} { allow read, write: if false; }
    match /climateReports/{id} { allow read: if surveyFolderOpen_('consultas/pesquisas/clima') && climateReader(); allow write: if false; }
    match /climateActionReports/{id} { allow read: if surveyFolderOpen_('consultas/pesquisas/clima') && climateReader(); allow write: if false; }
    match /surveyParticipation/{id} { allow read, write: if false; }
    match /epidemiologicalCycles/{id} { allow read, write: if false; }
    match /epidemiologicalResponses/{id} { allow read, write: if false; }
    match /epidemiologicalComments/{id} { allow read, write: if false; }
    match /epidemiologicalReports/{id} { allow read, write: if false; }
    // END_CLIMATE_FREE_V1

    // STRESS_SURVEY_V1
    match /stressResponses/{id} { allow read, write: if false; }
    match /stressCycles/{id} { allow read, write: if false; }
    match /stressReports/{id} { allow read: if surveyFolderOpen_('consultas/pesquisas/estresse') && climateReader(); allow write: if false; }
    // END_STRESS_SURVEY_V1
`;
const baseline=await readFile(new URL('../firestore.fe.base.rules',import.meta.url),'utf8');
const anchor='    match /{document=**}';
if(!baseline.includes(anchor)||baseline.includes('CLIMATE_FREE_V1'))throw Error('REVIEW_FE_BASELINE');
const composed=restrictPreviewAccountWrites(baseline.replace(anchor,()=>block+'\n'+anchor));
await writeFile(new URL('../firestore.climate.rules',import.meta.url),composed.replaceAll('\r\n','\n'));
