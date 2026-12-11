import {readFile, writeFile} from 'node:fs/promises';
import {addMemberCategoryRules} from './lib/member-category-rules.js';
import {OCCURRENCE_EVENT_CLASSIFICATIONS,OCCURRENCE_FORMS,OCCURRENCE_PRIVATE_FIELDS} from '../src/occurrence-schema.js';
import {OCCURRENCE_SHARED_SCORE_THEMES} from '../src/occurrence-score-window.js';
import {OCCURRENCE_COMMENT_LIMIT,OCCURRENCE_QUESTION_COUNT,OCCURRENCE_SAFETY_MIN_QUESTIONS,OCCURRENCE_SAFETY_MAX_QUESTIONS,
  OCCURRENCE_IMPROVEMENT_OPTION_LIMIT,OCCURRENCE_OPTION_LIMIT,OCCURRENCE_PROMPT_LIMIT,
  OCCURRENCE_OPTION_TEXT_LIMIT} from '../src/occurrence-questionnaire.js';

const source=(await readFile('firestore.occurrences.rules','utf8')).replaceAll('\r\n','\n');
const replacements=[
  ['// FC occurrence records use project-specific claims issued after FA authorization.','// FC occurrence and QMENTUM modules use FC Google Authentication and local user permissions.'],
  [`    function signedFromFa() {
      return database == '(default)' && request.auth != null &&
        request.auth.token.firebase is map &&
        request.auth.token.firebase.sign_in_provider == 'custom' &&
        request.auth.token.sahmtFaSourceProjectId == 'sahmt-17a16';
    }
    function canCatalog() { return signedFromFa() && request.auth.token.sahmtOccurrencesCatalogRead == true; }
    function canWrite() { return signedFromFa() && request.auth.token.sahmtOccurrencesWrite == true; }
    function canRead() { return signedFromFa() && request.auth.token.sahmtOccurrencesRead == true; }
    function canAudit() { return signedFromFa() && request.auth.token.sahmtOccurrencesAuditRead == true; }`,
   `    function signedIn() { return database == '(default)' && request.auth != null && request.auth.token.firebase is map && request.auth.token.firebase.sign_in_provider == 'google.com'; }
    function profilePath(uid) { return /databases/$(database)/documents/users/$(uid); }
    function hasProfile() { return signedIn() && exists(profilePath(request.auth.uid)); }
    function profile() { return get(profilePath(request.auth.uid)).data; }
    function activeUser() { return hasProfile() && profile().uid == request.auth.uid && profile().active == true && profile().access == true; }
    function profileCan(permission) { return activeUser() && profile().permissions is map && profile().permissions.keys().hasAny([permission]) && profile().permissions[permission] == true; }
    function signedFromFc() { return activeUser(); }
    function canCatalog() { return canWrite(); }
    function canWrite() { return activeUser(); }
    function canRead() { return profileCan('occurrencesRead'); }
    function canAudit() { return profileCan('occurrencesAuditRead'); }`],
  ["data.keys().hasOnly(['schemaVersion','id','source','sourceId','uid','formId','points','status','createdAt']) &&",
   "data.keys().hasOnly(['schemaVersion','id','source','sourceId','originProjectId','uid','formId','points','status','createdAt']) &&"],
  ['data.sourceId == reportId && data.uid == request.auth.uid &&',
   "data.sourceId == reportId && data.uid == request.auth.uid &&\n        data.get('originProjectId', 'indicadores---sahmt') == 'indicadores---sahmt' &&"],
  [`    // Preserve the existing bounded read probe used by the indicators pilot.
    match /indicators/{indicatorId} {
      allow list: if database == '(default)' && request.auth != null &&
        request.auth.token.firebase is map &&
        request.auth.token.firebase.sign_in_provider == 'custom' &&
        request.query.limit != null && request.query.limit <= 1;
      allow get, create, update, delete: if false;
    }`,
   `    // Preserve the existing bounded indicators probe for signed-in FC users.
    match /indicators/{indicatorId} {
      allow list: if activeUser() && request.query.limit != null && request.query.limit <= 1;
      allow get, create, update, delete: if false;
    }`]
];
let output=source;
for(const [before,after] of replacements){if(!output.includes(before))throw Error('FC_RULE_SOURCE_DRIFT');output=output.replace(before,after);}
const marker='    match /occurrenceCatalogs/current {';
if(!output.includes(marker))throw Error('FC_RULES_USER_MARKER_MISSING');
output=output.replace(marker,`    match /users/{uid} {
      allow get: if signedIn() && request.auth.uid == uid;
      allow list, create, update, delete: if false;
    }
${marker}`);
const legacy='    function signedFromFc() { return activeUser(); }\n';
if(!output.includes(legacy))throw Error('FC_RULES_IDENTITY_HELPER_MISSING');
output=output.replace(legacy,'');
const folderRules = `
    function fcRecordsFolderOpen_(folder) {
      let path = /databases/$(database)/documents/runtimePolicy/folders;
      let policy = exists(path) ? get(path).data : {'schemaVersion': 1, 'revision': 1, 'disabled': []};
      return (activeUser() && profile().get('uid', '') == request.auth.uid && (profile().get('role', '') == 'administrador_app' || profile().get('permissions', {}).get('admin', false) == true)) || (policy.schemaVersion == 1 && policy.revision is int && policy.revision >= 1 &&
        policy.disabled is list && !policy.disabled.hasAny(['registros', folder]));
    }
`;
const begin=output.indexOf(marker);
const end=output.indexOf('    match /indicators/',begin);
if(begin<0||end<0)throw Error('FC_RECORDS_RULE_SCOPE_MISSING');
const occurrenceRules=output.slice(begin,end).replace('validReport(reportId, request.resource.data) && pairedAfter(reportId);',
  "validReport(reportId, request.resource.data) && pairedAfter(reportId) &&\n        (request.resource.data.keys().hasAny(['sequence']) ? validOccurrenceNumber(reportId,request.resource.data) : validLegacyOccurrenceNumber(request.resource.data));")
  .replace('allow get: if canReadReport(reportId);','allow get: if occurrenceAdministrator();')
  .replace('allow list: if canRead() && request.query.limit != null && request.query.limit <= 50;',
    'allow list: if occurrenceAdministrator() && request.query.limit != null && request.query.limit <= 50;')
  .replace(/(allow [a-z, ]+: if )(?!false\s*;)([^;]+);/g,
  (_,prefix,condition)=>prefix+"fcRecordsFolderOpen_('registros/ocorrencias') && ("+condition+");");
output=output.slice(0,begin)+folderRules+occurrenceRules+output.slice(end);
output=output.replace(/    function canRead(?:Report\(id\)|\(\)) \{[^}]+\}\n/g,'');
output=output.replace("'anonymous','authorLabel','pointsClaimed','pointsStatus','createdAt']) &&",
  "'anonymous','authorLabel','pointsClaimed','pointsStatus','createdAt','sequence','categorySequence','scoreTheme','scorePoolId']) &&");
output=output.replace("data.keys().hasOnly(['schemaVersion','reportId','uid','formId','anonymous','createdAt'])",
  "data.keys().hasOnly(['schemaVersion','reportId','uid','formId','anonymous','createdAt','pointsStatus'])");
output=output.replace("data.pointsClaimed == 2 && data.pointsStatus == 'PENDING_VALIDATION'",
    "(data.anonymous ? data.pointsClaimed == 0 && data.pointsStatus == 'NOT_APPLICABLE' && !data.keys().hasAny(['scoreTheme']) :\n"+
    "          (data.pointsClaimed == 3 && data.pointsStatus == 'PENDING_VALIDATION') ||\n"+
    "          (data.pointsClaimed == 0 && data.pointsStatus in ['POOL_PENDING','POOL_ALREADY_REGISTERED','MONTHLY_REGISTRATION']))")
  .replace('data.points == 2 && data.status','data.points == 3 && data.status')
  .replace('      let claim = getAfter(scorePath(reportId)).data;\n','')
  .replace('        claim.id == reportId && claim.sourceId == reportId',`        (report.anonymous ? !existsAfter(scorePath(reportId)) : pairedOccurrenceRegistration(reportId, report, audit));
    }
    function pairedScoreAfter(reportId, report) {
      let claim = getAfter(scorePath(reportId)).data;
      return claim.id == reportId && claim.sourceId == reportId`)
  .replace('claim.points == 2 && claim.status','claim.points == report.pointsClaimed && claim.status')
  .replace('data.details.keys().size() <= 20 &&',
    `data.details.keys().size() <= (data.details.keys().hasAny(['eventClassification']) ? 21 : 20) &&
        (data.details.get('eventClassification','') in ${JSON.stringify(OCCURRENCE_EVENT_CLASSIFICATIONS)} ||
          (!data.keys().hasAny(['sequence']) && !data.details.keys().hasAny(['eventClassification']))) &&`);
const commonKeys=new Set(['eventDate','occurrence','description',...OCCURRENCE_PRIVATE_FIELDS]);
function followupFields(fields,name){
  const keys=fields.map(field=>field.id).filter(key=>!commonKeys.has(key));
  if(!keys.length)return `${name}.size() == 0`;
  return [`${name}.keys().hasOnly(${JSON.stringify(keys)})`,
    ...keys.filter(key=>key!=='eventClassification').map(key=>`${name}.get('${key}','') is string`)].join(' &&\n          ');
}
const formFields=OCCURRENCE_FORMS.map(form=>`formId == '${form.id}' ? (${followupFields(form.fields,'fields')} &&
          ${followupFields(form.classification,'classification')}) :`).join('\n        ')+' false';
const indexes=Array.from({length:OCCURRENCE_SAFETY_MAX_QUESTIONS},(_,index)=>index);
const optionalIndex=(list,index,check)=>index<OCCURRENCE_QUESTION_COUNT?check:`(${list}.size() <= ${index} || (${check}))`;
const optionChecks=Array.from({length:OCCURRENCE_OPTION_LIMIT},(_,index)=>{
  const check=`occurrenceText(options[${index}],${OCCURRENCE_OPTION_TEXT_LIMIT})`;
  return index<2?check:`(options.size() <= ${index} || ${check})`;
}).join(' &&\n        ');
const followupRules=(await readFile('scripts/occurrence-followup.fc.rules.inc','utf8'))
  .replace('OCCURRENCE_SHARED_SCORE_THEMES',JSON.stringify(Object.keys(OCCURRENCE_SHARED_SCORE_THEMES)))
  .replace('OCCURRENCE_FOLLOWUP_FORM_FIELDS',formFields)
  .replaceAll('OCCURRENCE_QUESTION_COUNT',OCCURRENCE_QUESTION_COUNT)
  .replace('OCCURRENCE_SAFETY_MIN_QUESTIONS',OCCURRENCE_SAFETY_MIN_QUESTIONS)
  .replaceAll('OCCURRENCE_SAFETY_MAX_QUESTIONS',OCCURRENCE_SAFETY_MAX_QUESTIONS)
  .replace('OCCURRENCE_IMPROVEMENT_OPTION_LIMIT',OCCURRENCE_IMPROVEMENT_OPTION_LIMIT)
  .replaceAll('OCCURRENCE_OPTION_LIMIT',OCCURRENCE_OPTION_LIMIT)
  .replaceAll('OCCURRENCE_PROMPT_LIMIT',OCCURRENCE_PROMPT_LIMIT)
  .replace('OCCURRENCE_COMMENT_LIMIT',OCCURRENCE_COMMENT_LIMIT)
  .replace('OCCURRENCE_OPTION_CHECKS',optionChecks)
  .replace('OCCURRENCE_QUESTION_CHECKS',indexes.slice(0,OCCURRENCE_QUESTION_COUNT)
    .map(index=>`validOccurrenceQuestion(questions[${index}])`).join(' &&\n        '))
  .replace('OCCURRENCE_SAFETY_QUESTION_CHECKS',indexes.map(index=>
    optionalIndex('questions',index,`validSafetyQuestion(questions[${index}])`)).join(' &&\n        '))
  .replace('OCCURRENCE_ANSWER_CHECKS',indexes.map(index=>optionalIndex('answers',index,
    `answers[${index}] is int && answers[${index}] >= 1 && answers[${index}] <= questions[${index}].options.size()`)).join(' &&\n        '));
output=output.replace(marker,()=>followupRules+'\n'+marker);
await writeFile('firestore.fc.base.rules',addMemberCategoryRules(output));
console.log('FC_MODULE_RULE_BASE_PREPARED');
