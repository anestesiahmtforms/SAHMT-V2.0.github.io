import {graHasMonths,graPathOpen} from './gra-folders.js';
import {requestFcPerformance} from './fc-performance-demand.js';
import {Bytes, FieldPath, collection, doc, documentId, getDocFromServer, getDocsFromServer, limit, orderBy, query, runTransaction, serverTimestamp, startAfter, where} from 'firebase/firestore';
import {FIREBASE_PROJECTS} from './firebase-projects.js';
import {OCCURRENCE_CATALOG_SPECS, OCCURRENCE_ETHICAL_REVIEW_LIMIT, OCCURRENCE_PRIVATE_FIELDS,
  OCCURRENCE_REGISTRATION_POINTS, getOccurrenceForm, occurrenceActionFollowupFields, occurrenceAppProtocol,
  occurrenceHospitalNumber, occurrenceProtocol, readOccurrenceAnalysis, validateOccurrenceValues, withOccurrencePatientFields} from './occurrence-schema.js';
import {isValidDateKey} from './schedule-date.js';
import {occurrenceScoreTheme,occurrenceSettlementDay,occurrenceWindowEnd} from './occurrence-score-window.js';
import {OCCURRENCE_COMMENT_LIMIT,OCCURRENCE_QUESTION_COUNT,OCCURRENCE_SAFETY_MAX_QUESTIONS,OCCURRENCE_OPTION_LIMIT,
  OCCURRENCE_OPEN_QUESTION_COUNT,normalizeOccurrenceOpenQuestions,normalizeOccurrencePreparationQuestions,
  normalizeOccurrenceQuestions} from './occurrence-questionnaire.js';

const REPORTS = 'occurrenceReports';
const AUDIT = 'occurrenceAudit';
const SCORE_CLAIMS = 'occurrenceScoreClaims';
const CATALOGS = 'occurrenceCatalogs';
const FOLLOWUPS = 'occurrenceFollowups';
const CARDS = 'occurrenceAnalysisCards';
const QUESTIONNAIRE_RESPONSES = 'ethicalPollResponses';
const GRANTS = new Map([
  ['hospital','occurrenceHospitalGrants'],
  ['gra','occurrenceGraGrants'],
  ['descriptions','occurrenceDescriptionGrants']
]);
const SOURCE_PROJECT = FIREBASE_PROJECTS.FC.projectId;
const MAX_RECORD_BYTES = 500000;
const TRANSIENT_FIRESTORE_CODES = new Set(['unavailable','deadline-exceeded','network-request-failed','resource-exhausted']);
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value)
  && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const boundedText = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max;
const jsonBytes = value => new TextEncoder().encode(JSON.stringify(value)).length;
const validUid = value => boundedText(value,128) && !value.includes('/');
const fcAdministrator = profile => profile?.role === 'administrador_app' || profile?.permissions?.admin === true;
const followupId = id => /^[A-Fa-f0-9-]{36}$|^gr-[1-9]\d{0,11}$/.test(id || '');

function occurrenceRedactor(identifiers) {
  const confidential = identifiers.filter(text => boundedText(text,5000))
    .map(text => text.trim()).sort((a,b) => b.length - a.length);
  const identity = confidential.map(value => value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|');
  const pattern = identity ? new RegExp(`(^|[^\\p{L}\\p{N}])(?:${identity})(?![\\p{L}\\p{N}])`,'giu') : null;
  return text => typeof text !== 'string' || !pattern ? text :
    text.replace(pattern,(_match,before) => before+'…');
}

function safeAppNarrative(report, redact) {
  const safeFields = values => Object.fromEntries(Object.entries(values)
    .filter(([key]) => !OCCURRENCE_PRIVATE_FIELDS.includes(key))
    .map(([key,value]) => [key,key==='eventClassification'?value:redact(value)]));
  return {title:redact(report.occurrence),description:redact(report.description),
    classification:safeFields(report.classification),details:safeFields(report.details)};
}

function preparationAdditions(form,values,redact=text=>text) {
  return Object.fromEntries(occurrenceActionFollowupFields(form).flatMap(field=>{
    const value=values?.[field.id];
    if(!boundedText(value,field.maxLength??300))return [];
    if(field.fixedValue)return value===field.fixedValue?[[field.id,value]]:[];
    if(field.options)return field.options.includes(value)?[[field.id,value]]:[];
    return [[field.id,redact(value.trim())]];
  }));
}

function analysisClinicalFields(values,redact=text=>text) {
  return Object.fromEntries(Object.entries({age:40,sex:12,diagnosisOrTreatment:3000}).flatMap(([key,max])=>{
    const value=values?.[key];
    return boundedText(value,max)?[[key,redact(value.trim())]]:[];
  }));
}

export function validateOccurrenceCatalogDocument(value) {
  if (!plain(value) || value.schemaVersion !== 1 || !plain(value.catalogs)) throw new Error('OCCURRENCE_CATALOG_INVALID');
  const keys = Object.keys(value.catalogs).sort();
  if (keys.join('\n') !== Object.keys(OCCURRENCE_CATALOG_SPECS).sort().join('\n')) throw new Error('OCCURRENCE_CATALOG_INVALID');
  const catalogs = {};
  for (const [key, specification] of Object.entries(OCCURRENCE_CATALOG_SPECS)) {
    const options = value.catalogs[key];
    if (!Array.isArray(options) || options.length !== specification.count || new Set(options).size !== options.length
      || options.some(option => !boundedText(option, 600))) throw new Error('OCCURRENCE_CATALOG_INVALID');
    catalogs[key] = Object.freeze(options.map(option => option.trim()));
  }
  return Object.freeze({schemaVersion:1, catalogs:Object.freeze(catalogs)});
}

export function createOccurrenceRepository({graRequest,graFolders,db, auth, firestore = {}, idGenerator = () => crypto.randomUUID(), isCurrent = () => true,
  notifyScore = options => import('./occurrence-scoring-delivery.js').then(module=>module.notifyConfiguredOccurrenceScore(options))} = {}) {
  const api = {
    collection: firestore.collection || collection,
    doc: firestore.doc || doc,
    getDocFromServer: firestore.getDocFromServer || getDocFromServer,
    getDocsFromServer: firestore.getDocsFromServer || getDocsFromServer,
    limit: firestore.limit || limit,
    orderBy: firestore.orderBy || orderBy,
    query: firestore.query || query,
    runTransaction: firestore.runTransaction || runTransaction,
    serverTimestamp: firestore.serverTimestamp || serverTimestamp,
    where: firestore.where || where,
    documentId: firestore.documentId || documentId,
    startAfter: firestore.startAfter || startAfter
  };
  let catalogCache = null;
  const sendScore = (id, uid) => {
    void Promise.resolve().then(() => notifyScore({id,uid,auth,isCurrent})).catch(() => {});
  };

  function saveParticipationClaim(transaction, id, uid, stage) {
    const claimId = stage+'-'+id+'_'+uid;
    transaction.set(api.doc(db,SCORE_CLAIMS,claimId),{
      schemaVersion:1,id:claimId,source:stage==='analysis'?'ANALISE_OCORRENCIA':'CIENCIA_OCORRENCIA',
      sourceId:id,uid,points:1,status:'PENDING_VALIDATION',createdAt:api.serverTimestamp()
    });
  }

  // Share only concurrent profile reads. Every caller rechecks its own permission.
  const profileReads=new WeakMap();
  const requirePermission = async (uid, claimName) => {
    if (db?.app?.options?.projectId !== SOURCE_PROJECT || !auth || !boundedText(uid, 128) || typeof isCurrent !== 'function' || !isCurrent()) throw new Error('OCCURRENCE_SESSION_INVALID');
    const user = auth.currentUser;
    if (!user || user.uid !== uid) throw new Error('OCCURRENCE_SESSION_INVALID');
    let snapshot;
    try {
      let read=profileReads.get(user);
      if(!read){
        read=Promise.resolve(api.getDocFromServer(api.doc(db,'users',uid))).finally(()=>profileReads.delete(user));
        profileReads.set(user,read);
      }
      snapshot=await read;
    }
    catch (error) {
      if (error?.code === 'permission-denied') throw new Error('OCCURRENCE_PERMISSION_DENIED');
      throw new Error('OCCURRENCE_AUTHORIZATION_UNAVAILABLE');
    }
    if (!isCurrent() || auth.currentUser !== user) throw new Error('OCCURRENCE_SESSION_CHANGED');
    const profile=snapshot?.exists?.()?snapshot.data():null;
    const permission={sahmtOccurrencesRead:'occurrencesRead',sahmtOccurrencesAuditRead:'occurrencesAuditRead'}[claimName];
    if (!plain(profile) || profile.uid !== uid || profile.active !== true || profile.access !== true
      || (permission && profile.permissions?.[permission] !== true)) {
      throw new Error('OCCURRENCE_PERMISSION_DENIED');
    }
    return {user,profile};
  };

  const loadCatalog = async ({uid} = {}) => {
    await requirePermission(uid, 'sahmtOccurrencesCatalogRead');
    if (catalogCache?.uid === uid) return catalogCache.value;
    let snapshot;
    try { snapshot = await api.getDocFromServer(api.doc(db, CATALOGS, 'current')); }
    catch (error) {
      if(error?.code==='permission-denied')throw new Error('OCCURRENCE_CATALOG_PERMISSION_DENIED');
      if(TRANSIENT_FIRESTORE_CODES.has(error?.code))throw new Error('OCCURRENCE_CATALOG_READ_UNAVAILABLE');
      throw new Error('OCCURRENCE_CATALOG_UNAVAILABLE');
    }
    if (!snapshot?.exists?.()) throw new Error('OCCURRENCE_CATALOG_UNAVAILABLE');
    const value = validateOccurrenceCatalogDocument(snapshot.data());
    if (!isCurrent()) throw new Error('OCCURRENCE_SESSION_CHANGED');
    catalogCache = {uid, value};
    void requestFcPerformance({auth,uid,isCurrent,access:'occurrences',passive:true});
    return value;
  };

  const save = async ({uid, displayName, anonymous = false, formId, values, recordId, catalogs} = {}) => {
    const {user} = await requirePermission(uid, 'sahmtOccurrencesWrite');
    if (!/^[A-Fa-f0-9-]{36}$/.test(recordId || '') || typeof anonymous !== 'boolean') throw new Error('OCCURRENCE_INPUT_INVALID');
    const form = getOccurrenceForm(formId);
    if (!form) throw new Error('OCCURRENCE_FORM_INVALID');
    const resolvedCatalogs = catalogs || (await loadCatalog({uid})).catalogs;
    const validation = validateOccurrenceValues(formId, values, resolvedCatalogs);
    if (!validation.valid) throw new Error('OCCURRENCE_FORM_INVALID');
    if (!anonymous && !boundedText(displayName, 120)) throw new Error('OCCURRENCE_AUTHOR_INVALID');
    if (!isCurrent() || auth.currentUser !== user) throw new Error('OCCURRENCE_SESSION_CHANGED');

    const commonIds = new Set(['eventDate','occurrence','description']);
    const classificationIds = new Set(form.classification.map(item => item.id));
    const classification = Object.fromEntries([...classificationIds].filter(key => values[key] !== undefined).map(key => [key, values[key].trim()]));
    const formFields = [...form.classification, ...form.fields];
    const details = Object.fromEntries(withOccurrencePatientFields(formFields).map(item => item.id)
      .filter(key => !commonIds.has(key) && !classificationIds.has(key) && values[key] !== undefined)
      .map(key => [key, values[key].trim()]));
    if (form.actionFollowup) {
      details.actionFollowup = Object.fromEntries(occurrenceActionFollowupFields(form)
        .map(item => [item.id, item.fixedValue ?? values[item.id].trim()]));
    }
    const theme=anonymous?null:occurrenceScoreTheme(formId,values.scoreTheme);
    const report = Object.freeze({schemaVersion:1,id:recordId,formId,formTitle:form.title,
      occurredOn:form.noGeneralInformation ? null : values.eventDate.trim(),
      occurrence:form.noGeneralInformation ? null : values.occurrence.trim(),
      description:form.noGeneralInformation ? null : values.description.trim(),
      classification,details,anonymous,authorLabel:anonymous ? 'Anônimo' : displayName.trim(),
      createdAt:api.serverTimestamp()});
    const audit = Object.freeze({schemaVersion:1,reportId:recordId,uid,formId,anonymous,createdAt:api.serverTimestamp()});
    const scoreClaim = Object.freeze({schemaVersion:1,id:recordId,source:'REGISTRO_OCORRENCIA',sourceId:recordId,originProjectId:SOURCE_PROJECT,
      uid,formId,points:OCCURRENCE_REGISTRATION_POINTS,status:'PENDING_VALIDATION',createdAt:api.serverTimestamp()});
    if (jsonBytes({...report,createdAt:'timestamp'}) > MAX_RECORD_BYTES) throw new Error('OCCURRENCE_RECORD_TOO_LARGE');

    const reportRef = api.doc(db, REPORTS, recordId);
    const auditRef = api.doc(db, AUDIT, recordId);
    const scoreRef = api.doc(db, SCORE_CLAIMS, recordId);
    const policyRef=api.doc(db,'occurrenceRuntime','thematicScoring');
    const sequenceRef = api.doc(db, 'occurrenceSequences', 'app');
    const followupRef = api.doc(db,FOLLOWUPS,recordId);
    const redact = occurrenceRedactor([displayName,user.email,values.attendance,values.patientOrAttendance,values.prescriptionNumber]);
    const safe = safeAppNarrative(report,redact);
    const preparation = preparationAdditions(form,details.actionFollowup,redact);
    try {
      const result = await api.runTransaction(db, async transaction => {
        const [priorAudit, priorScore] = await Promise.all([
          transaction.get(auditRef), transaction.get(scoreRef)
        ]);
        if (priorAudit.exists() || priorScore.exists()) {
          const priorCard=await transaction.get(cardRef(recordId));
          const ownClaim=priorScore.data()?.uid===uid&&priorScore.data()?.sourceId===recordId;
          const status=priorAudit.data()?.pointsStatus;
          const monthly=status==='MONTHLY_REGISTRATION';
          const pooled=['POOL_PENDING','POOL_ALREADY_REGISTERED','WINDOW_ALREADY_SCORED'].includes(status);
          if (priorCard.exists() && priorAudit.data()?.uid===uid && priorAudit.data()?.anonymous===anonymous &&
            priorCard.data()?.formId===formId && (ownClaim||!priorScore.exists()&&(anonymous||monthly||pooled))) {
            const {sequence,categorySequence}=priorCard.data();
            const pointsStatus=ownClaim?priorScore.data().status:monthly||pooled?status:'NOT_APPLICABLE';
            return {status:'already-saved',sequence,categorySequence,pointsStatus};
          }
          throw new Error('OCCURRENCE_RECONCILIATION_REQUIRED');
        }
        const [counter,policy]=await Promise.all([transaction.get(sequenceRef),theme?transaction.get(policyRef):null]);
        const monthly=!anonymous&&policy?.data()?.monthlyRegistration===true;
        const pooled=!monthly&&policy?.data()?.enabled===true;
        let poolId,join,start,themeRef,memberRef;
        const now=Date.now();
        if(pooled){
          themeRef=api.doc(db,'occurrenceScoreThemes',theme);
          memberRef=api.doc(db,'occurrenceScoreThemes',theme,'people',uid);
          const [themeRow,member]=await Promise.all([transaction.get(themeRef),transaction.get(memberRef)]);
          const window=themeRow.data();
          start=!window||occurrenceWindowEnd(window.startedAt.toMillis())<=now;
          poolId=start?recordId:window.poolId;
          join=member.data()?.poolId!==poolId;
        }
        const credit=!anonymous&&!monthly&&!pooled;
        const pointsStatus=anonymous?'NOT_APPLICABLE':monthly?'MONTHLY_REGISTRATION':credit?'PENDING_VALIDATION':join?'POOL_PENDING':'POOL_ALREADY_REGISTERED';
        const previous=counter.data();
        const sequence = counter.exists() ? previous.last + 1 : 1;
        if (!occurrenceAppProtocol(sequence)) throw new Error('OCCURRENCE_RECONCILIATION_REQUIRED');
        const categoryLast=previous?.categoryLast;
        if(categoryLast!==undefined&&!plain(categoryLast))throw new Error('OCCURRENCE_RECONCILIATION_REQUIRED');
        const categorySequence=categoryLast && (categoryLast[formId] ?? 0) + 1;
        if(categoryLast && (!Number.isSafeInteger(categorySequence)||categorySequence<1))
          throw new Error('OCCURRENCE_RECONCILIATION_REQUIRED');
        const numbers=categoryLast?{sequence,categorySequence}:{sequence};
        if (!isCurrent() || auth.currentUser !== user) throw new Error('OCCURRENCE_SESSION_CHANGED');
        transaction.set(sequenceRef, {last:sequence,reportId:recordId,
          ...(categoryLast?{categoryLast:{...categoryLast,[formId]:categorySequence}}:{})});
        transaction.set(reportRef,{...report,...numbers,...(pooled?{scoreTheme:theme,scorePoolId:poolId}:{}),
          pointsClaimed:credit?OCCURRENCE_REGISTRATION_POINTS:0,pointsStatus});
        transaction.set(followupRef,{schemaVersion:1,id:recordId,origin:'app',formId,...numbers,
          occurredOn:report.occurredOn,...safe,createdAt:api.serverTimestamp()});
        transaction.set(api.doc(db,CARDS,recordId),{id:recordId,origin:'app',formId,...numbers,
          analysisStarted:false,responsesClosedAt:false,analysisClosed:false,preparedDescription:''});
        if(Object.keys(preparation).length) {
          transaction.set(api.doc(db,FOLLOWUPS,recordId,'preparationContext','current'),{
            fields:preparation,clinical:analysisClinicalFields(details,redact),
            attendance:details.attendance??classification.patientOrAttendance
          });
        }
        transaction.set(auditRef,monthly||pooled?{...audit,pointsStatus}:audit);
        if(credit)transaction.set(scoreRef,scoreClaim);
        if(join){
          const poolRef=api.doc(db,'occurrenceThemePools',poolId);
          transaction.set(memberRef,{poolId,reportId:recordId});
          if(start){
            transaction.set(themeRef,{poolId,startedAt:api.serverTimestamp()});
            transaction.set(poolRef,{theme,startedAt:api.serverTimestamp(),settleAt:new Date(occurrenceSettlementDay(now)),
              reporters:{[uid]:recordId}});
          }else{
            transaction.update(poolRef,new FieldPath('reporters',uid),recordId);
          }
        }
        return {status:'saved',...numbers,pointsStatus};
      });
      if (!isCurrent() || auth.currentUser !== user) throw new Error('OCCURRENCE_SESSION_CHANGED');
      if(result.pointsStatus==='PENDING_VALIDATION')sendScore(recordId,uid);
      const protocol=occurrenceAppProtocol(result.sequence,formId,result.categorySequence);
      return Object.freeze({status:result.status,id:recordId,protocol,pointsStatus:result.pointsStatus});
    } catch (error) {
      if (['OCCURRENCE_SESSION_CHANGED','OCCURRENCE_RECONCILIATION_REQUIRED'].includes(error?.message)) throw error;
      if (error?.code === 'permission-denied') throw new Error('OCCURRENCE_PERMISSION_DENIED');
      if (TRANSIENT_FIRESTORE_CODES.has(error?.code)) throw new Error('OCCURRENCE_TRANSIENT_WRITE_FAILED');
      throw new Error('OCCURRENCE_SAVE_FAILED');
    }
  };

  const list = async ({uid, pageSize = 30} = {}) => {
    await requirePermission(uid, 'sahmtOccurrencesRead');
    if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50) throw new Error('OCCURRENCE_QUERY_INVALID');
    try {
      const result = await api.getDocsFromServer(api.query(api.collection(db, REPORTS), api.orderBy('createdAt','desc'), api.limit(pageSize)));
      if (!isCurrent()) throw new Error('OCCURRENCE_SESSION_CHANGED');
      return result.docs.map(snapshot => Object.freeze({id:snapshot.id,...snapshot.data()}));
    } catch (error) {
      if (error?.message === 'OCCURRENCE_SESSION_CHANGED') throw error;
      throw new Error('OCCURRENCE_READ_FAILED');
    }
  };

  const listAudit = async ({uid, pageSize = 30} = {}) => {
    await requirePermission(uid, 'sahmtOccurrencesAuditRead');
    if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50) throw new Error('OCCURRENCE_QUERY_INVALID');
    try {
      const result = await api.getDocsFromServer(api.query(api.collection(db, AUDIT), api.orderBy('createdAt','desc'), api.limit(pageSize)));
      if (!isCurrent()) throw new Error('OCCURRENCE_SESSION_CHANGED');
      return result.docs.map(snapshot => {
        const data=snapshot.data();
        return Object.freeze({id:snapshot.id,reportId:data.reportId,formId:data.formId,anonymous:data.anonymous,createdAt:data.createdAt});
      });
    } catch (error) {
      if (error?.message === 'OCCURRENCE_SESSION_CHANGED') throw error;
      throw new Error('OCCURRENCE_READ_FAILED');
    }
  };

  const hasGrant = async (uid,kind) => {
    const {profile} = await requirePermission(uid);
    if (fcAdministrator(profile)) return true;
    const grant = await api.getDocFromServer(api.doc(db,GRANTS.get(kind),uid));
    return grant.exists() && grant.data().enabled === true;
  };
  const hospitalAccess = ({uid} = {}) => hasGrant(uid,'hospital');
  const graAccess=({uid})=>hasGrant(uid,'gra');
  const descriptionAccess = async ({uid,id} = {}) => id&&!id.startsWith('gr-')
    ? graAccess({uid}) : hasGrant(uid,'descriptions');
  const cardRef = id => api.doc(db,CARDS,id);
  const isApp = id => !id.startsWith('gr-');
  const readOccurrenceFollowup = async ({uid,id,includeOriginal=false} = {}) => {
    if(!followupId(id)||!await descriptionAccess({uid,id}))throw new Error('OCCURRENCE_PERMISSION_DENIED');
    const [row,report]=await Promise.all([
      api.getDocFromServer(api.doc(db,FOLLOWUPS,id)),
      includeOriginal?api.getDocFromServer(api.doc(db,REPORTS,id)):null
    ]);
    if(!isCurrent()||auth.currentUser?.uid!==uid)throw new Error('OCCURRENCE_SESSION_CHANGED');
    return {entry:row.data(),original:report?.data()};
  };
  const readAnalysisAttendance = async ({uid,id} = {}) => {
    if(!followupId(id)||id.startsWith('gr-'))return null;
    const user=auth.currentUser;
    if(!await descriptionAccess({uid,id}))return null;
    const context=await api.getDocFromServer(api.doc(db,FOLLOWUPS,id,'preparationContext','current'));
    if(!isCurrent()||auth.currentUser!==user)throw new Error('OCCURRENCE_SESSION_CHANGED');
    const attendance=context.exists()?context.data().attendance:null;
    if(boundedText(attendance,180))return attendance;
    let original;
    try {original=await api.getDocFromServer(api.doc(db,REPORTS,id));}
    catch(error){if(error?.code==='permission-denied')return null;throw error;}
    if(!isCurrent()||auth.currentUser!==user)throw new Error('OCCURRENCE_SESSION_CHANGED');
    if(!original.exists())return null;
    const {classification,details}=original.data();
    return details?.attendance??classification?.patientOrAttendance??null;
  };
  const readPreparationContext = async ({uid,id,formId,includeClinical=false} = {}) => {
    const form=getOccurrenceForm(formId);
    if(!form?.actionFollowup||!followupId(id)||id.startsWith('gr-'))return {};
    const user=auth.currentUser;
    if(!await descriptionAccess({uid,id}))throw new Error('OCCURRENCE_PERMISSION_DENIED');
    const row=await api.getDocFromServer(api.doc(db,FOLLOWUPS,id,'preparationContext','current'));
    if(!isCurrent()||auth.currentUser!==user)throw new Error('OCCURRENCE_SESSION_CHANGED');
    const stored=row.exists()?row.data():null;
    const prepared=preparationAdditions(form,stored?.fields);
    if(stored&&(!includeClinical||stored.clinical))return {
      ...prepared,...(includeClinical?analysisClinicalFields(stored.clinical):{})
    };
    let original;
    try {original=await api.getDocFromServer(api.doc(db,REPORTS,id));}
    catch(error){if(error?.code==='permission-denied')return prepared;throw error;}
    if(!isCurrent()||auth.currentUser!==user)throw new Error('OCCURRENCE_SESSION_CHANGED');
    if(!original.exists())return prepared;
    const report=original.data();
    if(report.formId!==formId)return prepared;
    const redact=occurrenceRedactor([report.authorLabel,report.classification?.patientOrAttendance,report.details?.attendance,
      report.details?.prescriptionNumber]);
    return {...(stored?prepared:preparationAdditions(form,report.details?.actionFollowup,redact)),
      ...(includeClinical?analysisClinicalFields(report.details,redact):{})};
  };
  const ethicalReviewRef = id => {
    if (!followupId(id)) throw new Error('OCCURRENCE_INPUT_INVALID');
    return api.doc(db,FOLLOWUPS,id,'ethicalReview','current');
  };
  const readEthicalText = async (uid,ref) => {
    const {user} = await requirePermission(uid);
    const row = await api.getDocFromServer(ref);
    if (!isCurrent() || auth.currentUser !== user) throw new Error('OCCURRENCE_SESSION_CHANGED');
    return row.exists() ? row.data().text : '';
  };
  function resultActions(actions){
    if(!Array.isArray(actions)||actions.length>8||actions.some(action=>!boundedText(action,500)))throw Error('OCCURRENCE_ACTIONS_INVALID');
    return actions.map(action=>action.trim());
  }
  const sameActions=(left,right)=>left.length===right.length&&left.every((action,index)=>action===right[index]);
  function writePublishedActions(tx,id,entry,actions,dueDate){
    if(!actions.length)return;
    if(!entry)throw Error('OCCURRENCE_RESULT_MISSING');
    const collection=entry.origin==='hospital'?'occurrencePublishedHospitalActions':'occurrencePublishedActions';
    tx.set(api.doc(db,collection,id),{id,formId:entry.formId,
      ...(entry.origin==='hospital'?{hospitalNumber:entry.hospitalNumber}:{sequence:entry.sequence}),
      ...(entry.categorySequence?{categorySequence:entry.categorySequence}:{}),actions,
      ...(dueDate?{dueDate}:{}),publishedAt:api.serverTimestamp()});
  }
  const saveEthicalText = async ({uid,ref,text,expectedText,allowEmpty=false,completedRecord,dueDate,expectedDueDate,
    actions,expectedActions,actionReportId}) => {
    if (typeof text !== 'string' || text.trim().length > OCCURRENCE_ETHICAL_REVIEW_LIMIT ||
      (!allowEmpty&&!text.trim()) || typeof expectedText !== 'string') throw new Error('OCCURRENCE_INPUT_INVALID');
    for(const date of [dueDate,expectedDueDate]) {
      if(date!==undefined&&date!==''&&(typeof date!=='string'||!isValidDateKey(date))) {
        throw new Error('OCCURRENCE_ANALYSIS_DATE_INVALID');
      }
    }
    const {user} = await requirePermission(uid);
    const next = text.trim();
    const requestedActions=actions===undefined?undefined:resultActions(actions);
    await api.runTransaction(db,async tx => {
      const row = await tx.get(ref);
      const parent=actionReportId&&!row.exists()&&requestedActions?.length?await tx.get(completedRecord):null;
      if (!isCurrent() || auth.currentUser !== user) throw new Error('OCCURRENCE_SESSION_CHANGED');
      const previous = row.exists() ? row.data() : {};
      const previousDate = previous.dueDate??'';
      const nextDate = dueDate??previousDate;
      const previousActions=previous.actions??[],nextActions=requestedActions??previousActions;
      if ((previous.text??'')===next&&previousDate===nextDate&&sameActions(previousActions,nextActions)) return;
      if ((previous.text??'')!==expectedText||(expectedDueDate!==undefined&&previousDate!==expectedDueDate)||
        (expectedActions&&!sameActions(previousActions,expectedActions))||
        (actionReportId&&row.exists()&&!sameActions(previousActions,nextActions))) {
        throw new Error('OCCURRENCE_ETHICAL_REVIEW_CHANGED');
      }
      tx.set(ref,{text:next,updatedAt:api.serverTimestamp(),...(nextDate?{dueDate:nextDate}:{}),
        ...(nextActions.length?{actions:nextActions}:{})});
      if(parent)writePublishedActions(tx,actionReportId,parent.data(),nextActions,nextDate);
      if (completedRecord) tx.update(completedRecord,{analysisClosed:true});
    });
    return next;
  };
  const readEthicalReview = ({uid,id} = {}) => readEthicalText(uid,ethicalReviewRef(id));
  const saveEthicalReview = ({uid,id,text,expectedText} = {}) =>
    saveEthicalText({uid,ref:ethicalReviewRef(id),text,expectedText,allowEmpty:true});
  const analysisRef = (id,collection,document='current') => {
    if (!followupId(id)) throw new Error('OCCURRENCE_INPUT_INVALID');
    return api.doc(db,FOLLOWUPS,id,collection,document);
  };
  const readOccurrenceQuestionnaire = async ({uid,id} = {}) => {
    const {user} = await requirePermission(uid);
    const row = await api.getDocFromServer(analysisRef(id,'analysisQuestionnaire'));
    if (!isCurrent() || auth.currentUser !== user) throw new Error('OCCURRENCE_SESSION_CHANGED');
    if(!row.exists())return null;
    const {questions,publishedAt,revision=0,canRevise,lockedAt,responsesUntil,responseMode}=row.data();
    const open=responseMode==='open';
    return {questions:open?normalizeOccurrenceOpenQuestions(questions):normalizeOccurrenceQuestions(questions),
      ...(publishedAt?{publishedAt}:{}),revision,canReviseQuestions:canRevise===true&&!lockedAt,...(open?{responseMode}:{}),
      ...(responsesUntil?{responsesUntil:responsesUntil.toMillis(),hasDocument:true}:{})};
  };
  function wordDocument(bytes) {
    if (!(bytes instanceof Uint8Array)||bytes.length<8||bytes.length>716800||
      bytes[0]!==80||bytes[1]!==75||bytes[2]!==3||bytes[3]!==4)throw Error('OCCURRENCE_DOCUMENT_INVALID');
    return {content:Bytes.fromUint8Array(bytes),publishedAt:api.serverTimestamp()};
  }
  const publishOccurrenceQuestionnaire = async ({uid,id,description,questions,documentBytes,responsesUntil,responseMode} = {}) => {
    if(!boundedText(description,5000))throw new Error('OCCURRENCE_INPUT_INVALID');
    const open=responseMode==='open';
    const next=open?normalizeOccurrenceOpenQuestions(questions):normalizeOccurrenceQuestions(questions);
    const document=documentBytes?wordDocument(documentBytes):null;
    if(open&&!document)throw new Error('OCCURRENCE_DOCUMENT_INVALID');
    if(document&&(!isApp(id)||!Number.isSafeInteger(responsesUntil)||responsesUntil<=Date.now()))
      throw Error('OCCURRENCE_DEADLINE_INVALID');
    if (!await descriptionAccess({uid,id})) throw new Error('OCCURRENCE_PERMISSION_DENIED');
    const ref=analysisRef(id,'analysisQuestionnaire'),record=api.doc(db,FOLLOWUPS,id);
    await api.runTransaction(db,async tx => {
      const row=await tx.get(ref);
      if (!isCurrent() || auth.currentUser?.uid !== uid) throw new Error('OCCURRENCE_SESSION_CHANGED');
      if (row.exists()) throw new Error('OCCURRENCE_QUESTIONNAIRE_PUBLISHED');
      tx.set(ref,{questions:next,publishedAt:api.serverTimestamp(),canRevise:!document,...(open?{responseMode}:{}),
        ...(document?{responsesUntil:new Date(responsesUntil)}:{})});
      if(document)tx.set(analysisRef(id,'graDocuments','preparation'),document);
      tx.update(record,{analysisStarted:true,preparedDescription:description.trim()});
      if(isApp(id))tx.update(cardRef(id),{analysisStarted:true,preparedDescription:description.trim()});
    });
    return next;
  };
  const readGraDocument=async({uid,id,stage})=>{
    if(!followupId(id)||!isApp(id)||!['preparation','final'].includes(stage))throw Error('OCCURRENCE_INPUT_INVALID');
    const {user}=await requirePermission(uid);
    const snapshot=await api.getDocFromServer(analysisRef(id,'graDocuments',stage));
    if(!isCurrent()||auth.currentUser!==user)throw Error('OCCURRENCE_SESSION_CHANGED');
    const content=snapshot.data()?.content;
    if(!content)throw Error('OCCURRENCE_DOCUMENT_MISSING');
    return content.toUint8Array();
  };
  const updateOccurrenceInteraction = async ({uid,id,description,expectedDescription,questions,expectedRevision} = {}) => {
    if(!boundedText(description,5000))throw new Error('OCCURRENCE_INPUT_INVALID');
    if(!await descriptionAccess({uid,id}))throw new Error('OCCURRENCE_PERMISSION_DENIED');
    const ref=analysisRef(id,'analysisQuestionnaire'),record=api.doc(db,FOLLOWUPS,id);
    return api.runTransaction(db,async tx=>{
      const [config,parent]=await Promise.all([tx.get(ref),tx.get(record)]);
      if(!isCurrent()||auth.currentUser?.uid!==uid)throw new Error('OCCURRENCE_SESSION_CHANGED');
      const current=config.data(),entry=parent.data(),revision=current?.revision??0;
      if(!current||current.responsesUntil||!entry?.analysisStarted||entry.responsesClosedAt||entry.analysisClosed)
        throw new Error('OCCURRENCE_RESPONSES_UNAVAILABLE');
      if((entry.preparedDescription??entry.description??'')!==expectedDescription||revision!==expectedRevision) {
        throw new Error('OCCURRENCE_INTERACTION_CHANGED');
      }
      const next=questions?normalizeOccurrencePreparationQuestions(questions,entry.formId):current.questions;
      const changed=JSON.stringify(next)!==JSON.stringify(current.questions);
      if(changed) {
        if(current.canRevise!==true||current.lockedAt)throw new Error('OCCURRENCE_QUESTIONS_LOCKED');
        tx.update(ref,{questions:next,revision:revision+1});
      }
      if(entry.preparedDescription!==description.trim()){
        tx.update(record,{preparedDescription:description.trim()});
        if(isApp(id))tx.update(cardRef(id),{preparedDescription:description.trim()});
      }
      return {questions:next,revision:revision+Number(changed),canReviseQuestions:current.canRevise===true&&!current.lockedAt};
    });
  };
  const closeOccurrenceResponses = async ({uid,id} = {}) => {
    if(!followupId(id)||!await descriptionAccess({uid,id}))throw new Error('OCCURRENCE_PERMISSION_DENIED');
    const ref=api.doc(db,FOLLOWUPS,id);
    await api.runTransaction(db,async tx=>{
      const [snapshot,questionnaire]=await Promise.all([tx.get(ref),tx.get(analysisRef(id,'analysisQuestionnaire'))]);
      if(!isCurrent()||auth.currentUser?.uid!==uid)throw new Error('OCCURRENCE_SESSION_CHANGED');
      const record=snapshot.data();
      if(record?.responsesClosedAt)return;
      if(questionnaire.data()?.responsesUntil?.toMillis()>Date.now())throw Error('OCCURRENCE_DEADLINE_PENDING');
      if(record?.analysisStarted!==true||record.analysisClosed===true)throw new Error('OCCURRENCE_RESPONSES_UNAVAILABLE');
      tx.update(ref,{responsesClosedAt:api.serverTimestamp()});
      if(isApp(id))tx.update(cardRef(id),{responsesClosedAt:true});
    });
  };
  const readOccurrenceResult = async ({uid,id} = {}) => {
    const {user} = await requirePermission(uid);
    const snapshot=await api.getDocFromServer(analysisRef(id,'ethicalPollResult'));
    if (!isCurrent()||auth.currentUser!==user) throw new Error('OCCURRENCE_SESSION_CHANGED');
    const row=snapshot.data();
    return row ? {text:row.text,updatedAt:row.updatedAt,...(row.hasDocument?{hasDocument:true}:{}),
      ...(row.actions?.length?{actions:row.actions}:{}),
      ...(row.dueDate?{dueDate:row.dueDate}:{})} : null;
  };
  const publishGraFinal=async({uid,id,documentBytes,text,actions=[],dueDate=''})=>{
    if(!followupId(id)||!isApp(id)||!await graAccess({uid}))throw Error('OCCURRENCE_PERMISSION_DENIED');
    if(!boundedText(text,20000)||!Array.isArray(actions)||actions.length>8||
      actions.some(action=>!boundedText(action,500))||(dueDate&&!isValidDateKey(dueDate)))throw Error('OCCURRENCE_INPUT_INVALID');
    const file=wordDocument(documentBytes),record=api.doc(db,FOLLOWUPS,id);
    await api.runTransaction(db,async tx=>{
      const [parent,questionnaire]=await Promise.all([tx.get(record),tx.get(analysisRef(id,'analysisQuestionnaire'))]);
      const entry=parent.data();
      if(!isCurrent()||auth.currentUser?.uid!==uid)throw Error('OCCURRENCE_SESSION_CHANGED');
      if(!entry?.responsesClosedAt||entry.analysisClosed)throw Error('OCCURRENCE_RESPONSES_UNAVAILABLE');
      const plannedActions=resultActions(actions);
      if(questionnaire.data()?.responseMode==='open'&&plannedActions.length!==1)
        throw Error('OCCURRENCE_ACTION_REQUIRED');
      tx.set(analysisRef(id,'graDocuments','final'),file);
      tx.set(analysisRef(id,'ethicalPollResult'),{text:text.trim(),hasDocument:true,updatedAt:api.serverTimestamp(),
        ...(plannedActions.length?{actions:plannedActions}:{}),
        ...(dueDate?{dueDate}:{})});
      writePublishedActions(tx,id,entry,plannedActions,dueDate);
      tx.update(record,{analysisClosed:true});
      tx.update(cardRef(id),{analysisClosed:true,resultAt:api.serverTimestamp()});
    });
  };
  const hasRegistrationException = async ({uid,id})=>{
    await requirePermission(uid);
    if(!followupId(id)||!isApp(id))return false;
    const exception=await api.getDocFromServer(api.doc(db,'occurrenceRegistrationExceptions',id));
    return isCurrent()&&auth.currentUser?.uid===uid&&exception.exists();
  };
  const readRegistrationReview = async ({uid,id})=>{
    await requirePermission(uid);
    if(!followupId(id)||!isApp(id))throw Error('OCCURRENCE_INPUT_INVALID');
    const review=await api.getDocFromServer(api.doc(db,'occurrenceRegistrationReviews',id));
    if(!isCurrent()||auth.currentUser?.uid!==uid)throw Error('OCCURRENCE_SESSION_CHANGED');
    return review.data()??null;
  };
  const reviewRegistration = async ({uid,id,status,reason=''})=>{
    if(!followupId(id)||!isApp(id)||!await graAccess({uid}))throw Error('OCCURRENCE_PERMISSION_DENIED');
    reason=reason.trim();
    if(!['APPROVED','ANNULLED'].includes(status)||status==='ANNULLED'&&!boundedText(reason,500)||
      status==='ANNULLED'&&reason.length<5||status==='APPROVED'&&reason)throw Error('OCCURRENCE_INPUT_INVALID');
    const ref=api.doc(db,'occurrenceRegistrationReviews',id);
    await api.runTransaction(db,async tx=>{
      const prior=(await tx.get(ref)).data();
      if(!isCurrent()||auth.currentUser?.uid!==uid)throw Error('OCCURRENCE_SESSION_CHANGED');
      if(prior?.status===status)return;
      if(prior?.status==='ANNULLED')throw Error('OCCURRENCE_REVIEW_CHANGED');
      tx.set(ref,{id,status,reason,reviewerUid:uid,updatedAt:api.serverTimestamp(),
        ...(prior?{previousApproval:{reviewerUid:prior.reviewerUid,updatedAt:prior.updatedAt}}:{})});
    });
  };
  const listGraActions=async({uid,after}={})=>{
    const {user}=await requirePermission(uid);
    const page=await api.getDocsFromServer(api.query(api.collection(db,'occurrencePublishedActions'),
      api.orderBy('publishedAt','desc'),api.limit(30),...(after?[api.startAfter(after)]:[])));
    if(!isCurrent()||auth.currentUser!==user)throw Error('OCCURRENCE_SESSION_CHANGED');
    return {entries:page.docs.map(doc=>doc.data()),next:page.docs.length===30?page.docs.at(-1):null};
  };
  const readOccurrenceResultDraft = async ({uid,id} = {}) => {
    const {user}=await requirePermission(uid);
    const row=await api.getDocFromServer(analysisRef(id,'analysisResultDraft'));
    if(!isCurrent()||auth.currentUser!==user)throw new Error('OCCURRENCE_SESSION_CHANGED');
    return row.data()??null;
  };
  const saveOccurrenceResultDraft=({uid,id,text,dueDate='',expectedText,expectedDueDate,actions,expectedActions}={})=>
    saveEthicalText({uid,ref:analysisRef(id,'analysisResultDraft'),text,dueDate,expectedText,expectedDueDate,actions,expectedActions});
  const releaseOccurrenceResult = async ({uid,id,expectedText,expectedDueDate,expectedActions=[]} = {}) => {
    if(!followupId(id)||!isApp(id)||!await descriptionAccess({uid,id}))throw new Error('OCCURRENCE_PERMISSION_DENIED');
    const record=api.doc(db,FOLLOWUPS,id),draft=analysisRef(id,'analysisResultDraft'),result=analysisRef(id,'ethicalPollResult');
    await api.runTransaction(db,async tx=>{
      const [parent,row]=await Promise.all([tx.get(record),tx.get(draft)]);
      if(!isCurrent()||auth.currentUser?.uid!==uid)throw new Error('OCCURRENCE_SESSION_CHANGED');
      const saved=row.data();
      if(!saved||saved.text!==expectedText||(saved.dueDate??'')!==expectedDueDate||!sameActions(saved.actions??[],expectedActions))
        throw new Error('OCCURRENCE_RESULT_CHANGED');
      if(!parent.data()?.responsesClosedAt)throw new Error('OCCURRENCE_RESPONSES_UNAVAILABLE');
      if(parent.data().analysisClosed===true)return;
      tx.set(result,{...saved,updatedAt:api.serverTimestamp()});
      writePublishedActions(tx,id,parent.data(),saved.actions??[],saved.dueDate);
      tx.update(record,{analysisClosed:true});
      tx.update(cardRef(id),{analysisClosed:true,resultAt:api.serverTimestamp()});
    });
  };
  const readOccurrenceAcknowledgement = async ({uid,id,resultAt,includeTime=false} = {}) => {
    const {user}=await requirePermission(uid);
    const snapshot=await api.getDocFromServer(analysisRef(id,'analysisAcknowledgements',uid));
    if (!isCurrent()||auth.currentUser!==user) throw new Error('OCCURRENCE_SESSION_CHANGED');
    return snapshot.data()?.resultAt?.isEqual(resultAt)===true ? (includeTime ? snapshot.data().acknowledgedAt??true : true) : false;
  };
  const acknowledgeOccurrence = async ({uid,id,resultAt} = {}) => {
    const {user}=await requirePermission(uid);
    const result=analysisRef(id,'ethicalPollResult'),receipt=analysisRef(id,'analysisAcknowledgements',uid);
    await api.runTransaction(db,async tx=>{
      const resultRow=await tx.get(result),receiptRow=await tx.get(receipt);
      if (!isCurrent()||auth.currentUser!==user) throw new Error('OCCURRENCE_SESSION_CHANGED');
      if(!resultRow.data()?.updatedAt?.isEqual(resultAt))throw new Error('OCCURRENCE_RESULT_CHANGED');
      if(receiptRow.data()?.resultAt?.isEqual(resultAt))return;
      tx.set(receipt,{resultAt,acknowledgedAt:api.serverTimestamp()});
      if(!receiptRow.exists())saveParticipationClaim(tx,id,uid,'ack');
    });
    sendScore('ack-'+id+'_'+uid,uid);
  };
  const finalizeOccurrence = async ({uid,id,resultAt} = {}) => {
    if (!await descriptionAccess({uid,id})) throw new Error('OCCURRENCE_PERMISSION_DENIED');
    const result=analysisRef(id,'ethicalPollResult'),record=api.doc(db,FOLLOWUPS,id);
    await api.runTransaction(db,async tx=>{
      const parent=await tx.get(record),published=await tx.get(result);
      if (!isCurrent()||auth.currentUser?.uid!==uid) throw new Error('OCCURRENCE_SESSION_CHANGED');
      if(!published.data()?.updatedAt?.isEqual(resultAt))throw new Error('OCCURRENCE_RESULT_CHANGED');
      if(parent.data()?.eventClosed!==true)tx.update(record,{eventClosed:true});
    });
  };
  const saveOccurrenceResult = ({uid,id,text,expectedText,dueDate,expectedDueDate,actions} = {}) =>
    saveEthicalText({uid,ref:analysisRef(id,'ethicalPollResult'),text,expectedText,dueDate,expectedDueDate,
      completedRecord:api.doc(db,FOLLOWUPS,id),actions,actionReportId:isApp(id)?undefined:id});
  const saveDescription = async ({uid,id,description,expectedDescription} = {}) => {
    if (!followupId(id) || !boundedText(description,5000) ||
      (expectedDescription !== null && typeof expectedDescription !== 'string')) throw new Error('OCCURRENCE_INPUT_INVALID');
    if (!await descriptionAccess({uid,id})) throw new Error('OCCURRENCE_PERMISSION_DENIED');
    const next = description.trim(),ref=api.doc(db,FOLLOWUPS,id);
    await api.runTransaction(db,async tx => {
      const snapshot = await tx.get(ref);
      if (!isCurrent() || auth.currentUser?.uid !== uid) throw new Error('OCCURRENCE_SESSION_CHANGED');
      if (!snapshot.exists()) throw new Error('OCCURRENCE_RECORD_NOT_FOUND');
      const previous = snapshot.data().preparedDescription ?? snapshot.data().description ?? null;
      if (previous === next) return;
      if (previous !== expectedDescription) throw new Error('OCCURRENCE_DESCRIPTION_CHANGED');
      tx.update(ref,{preparedDescription:next});
      if(isApp(id))tx.update(cardRef(id),{preparedDescription:next});
    });
    return next;
  };
  const listFollowups = async ({uid,formId,origin,after,includeAcknowledgements=true} = {}) => {
    const {user} = await requirePermission(uid);
    if(graRequest&&!includeAcknowledgements&&!after){
      const policy=graFolders?await graFolders.load():await graRequest('folders',{});
      if(!(origin==='hospital'?graPathOpen(policy,'hospital'):graHasMonths(policy)))return {entries:[],next:null};
    }
    if ((origin!==undefined&&!['app','hospital'].includes(origin)) || (formId !== undefined && !getOccurrenceForm(formId))) throw new Error('OCCURRENCE_INPUT_INVALID');
    const pageSize = 30;
    const criteria = [api.orderBy(api.documentId()),api.limit(pageSize)];
    if (formId !== undefined) criteria.unshift(api.where('formId','==',formId));
    if (origin === 'hospital') criteria.unshift(api.where('origin','==',origin));
    if (after) criteria.push(api.startAfter(after));
    const page = await api.getDocsFromServer(api.query(api.collection(db,origin==='hospital'?FOLLOWUPS:CARDS),...criteria));
    if (!isCurrent() || auth.currentUser !== user) throw new Error('OCCURRENCE_SESSION_CHANGED');
    let entries=page.docs.map(doc=>doc.data());
    if(graRequest){
      const ids=entries.map(e=>e.id);
      if(ids.length){
        const {items,periods=[],visible=[]}=await graRequest('status',{ids,origin,includePeriods:includeAcknowledgements});
        const allowed=new Set(visible);
        entries=entries.filter(e=>allowed.has(e.id));
        for(const e of entries){
          if(includeAcknowledgements)e.registrationPeriod=periods.find(p=>p.id===e.id)?.period||'';
          const gra=items.find(g=>g.ids.includes(e.id));
          if(gra)Object.assign(e,{gra,analysisStarted:true,responsesClosedAt:gra.closedAt,
            analysisClosed:!!gra.releasedAt,responded:gra.responded,acknowledged:!!gra.ackAt,
            acknowledgedAt:gra.ackAt,resultAt:gra.releasedAt,title:gra.protocols.join(' · ')});
        }
      }
    }
    if(origin!=='hospital'&&includeAcknowledgements){
      await Promise.all(entries.filter(entry=>!entry.gra&&entry.resultAt).map(async entry=>{
        try{
          const receipt=await api.getDocFromServer(analysisRef(entry.id,'analysisAcknowledgements',uid));
          entry.acknowledged=receipt.data()?.resultAt?.isEqual(entry.resultAt)===true;
          if(entry.acknowledged)entry.acknowledgedAt=receipt.data().acknowledgedAt;
        }catch{/* Sem confirmação, a ciência permanece pendente. */}
      }));
    }
    if(!isCurrent()||auth.currentUser!==user)throw new Error('OCCURRENCE_SESSION_CHANGED');
    return {entries,next:page.docs.length===pageSize?page.docs.at(-1):null};
  };
  const readOccurrenceResponse = async ({uid,id,includeTime=false} = {}) => {
    const {user} = await requirePermission(uid);
    const row = await api.getDocFromServer(analysisRef(id,QUESTIONNAIRE_RESPONSES,uid));
    if (!isCurrent() || auth.currentUser !== user) throw new Error('OCCURRENCE_SESSION_CHANGED');
    return row.exists() ? (includeTime ? row.data().submittedAt??true : true) : false;
  };
  const submitOccurrenceResponse = async ({uid,id,answers,comment='',questionnaireRevision=0} = {}) => {
    if(!Array.isArray(answers))throw new Error('OCCURRENCE_INPUT_INVALID');
    const open=answers.length===OCCURRENCE_OPEN_QUESTION_COUNT&&answers.every(answer=>boundedText(answer,OCCURRENCE_COMMENT_LIMIT));
    const choices=answers.length>=OCCURRENCE_QUESTION_COUNT&&answers.length<=OCCURRENCE_SAFETY_MAX_QUESTIONS&&
      answers.every(answer=>Number.isInteger(answer)&&answer>=1&&answer<=OCCURRENCE_OPTION_LIMIT);
    if ((!open&&!choices) ||
      !Number.isSafeInteger(questionnaireRevision)||questionnaireRevision<0||
      typeof comment !== 'string' || comment.length>OCCURRENCE_COMMENT_LIMIT) throw new Error('OCCURRENCE_INPUT_INVALID');
    const {user} = await requirePermission(uid);
    const ref=analysisRef(id,QUESTIONNAIRE_RESPONSES,uid),configRef=analysisRef(id,'analysisQuestionnaire');
    const status = await api.runTransaction(db,async tx => {
      const row=await tx.get(ref);
      if(!isCurrent()||auth.currentUser!==user) throw new Error('OCCURRENCE_SESSION_CHANGED');
      if(row.exists()) return 'already-submitted';
      const config=(await tx.get(configRef)).data();
      if(!isCurrent()||auth.currentUser!==user)throw new Error('OCCURRENCE_SESSION_CHANGED');
      if(config&&(config.revision??0)!==questionnaireRevision)throw new Error('OCCURRENCE_INTERACTION_CHANGED');
      if(config?.responsesUntil?.toMillis()<=Date.now())throw new Error('OCCURRENCE_DEADLINE_PASSED');
      if(open!==(config?.responseMode==='open'))throw new Error('OCCURRENCE_INPUT_INVALID');
      if(config?.canRevise===true&&!config.lockedAt)tx.update(configRef,{lockedAt:api.serverTimestamp()});
      tx.set(ref,{answers:open?answers.map(answer=>answer.trim()):[...answers],comment,submittedAt:api.serverTimestamp(),
        ...(questionnaireRevision?{questionnaireRevision}:{})});
      saveParticipationClaim(tx,id,uid,'analysis');
      return 'submitted';
    });
    sendScore('analysis-'+id+'_'+uid,uid);
    return status;
  };
  const listOccurrenceResponses = async ({uid,id,after} = {}) => {
    if(!followupId(id)||!await descriptionAccess({uid,id})) throw new Error('OCCURRENCE_PERMISSION_DENIED');
    const pageSize=30;
    const criteria=[api.orderBy(api.documentId()),api.limit(pageSize)];
    if(after)criteria.push(api.startAfter(after));
    const page=await api.getDocsFromServer(api.query(api.collection(db,FOLLOWUPS,id,QUESTIONNAIRE_RESPONSES),...criteria));
    if(!isCurrent()||auth.currentUser?.uid!==uid) throw new Error('OCCURRENCE_SESSION_CHANGED');
    return {entries:page.docs.map(row=>row.data()),next:page.docs.length===pageSize?page.docs.at(-1):null};
  };
  const readAnalysis = async ({uid,id} = {}) => {
    await requirePermission(uid);
    if (!followupId(id)) throw new Error('OCCURRENCE_INPUT_INVALID');
    const row = await api.getDocFromServer(api.doc(db,FOLLOWUPS,id,'analyses',uid));
    return row.exists() ? row.data().analysis : null;
  };
  const saveAnalysis = async ({uid,id,values} = {}) => {
    await requirePermission(uid);
    if (!followupId(id)) throw new Error('OCCURRENCE_INPUT_INVALID');
    const analysis = readOccurrenceAnalysis(values);
    if (!analysis) return false;
    await api.runTransaction(db,async tx => {
      tx.set(api.doc(db,FOLLOWUPS,id,'analyses',uid),{analysis,updatedAt:api.serverTimestamp()});
    });
    return true;
  };
  const listAnalyses = async ({uid,id,after} = {}) => {
    if (!followupId(id) || !await descriptionAccess({uid,id})) throw new Error('OCCURRENCE_PERMISSION_DENIED');
    const pageSize = 30;
    const criteria = [api.orderBy(api.documentId()),api.limit(pageSize)];
    if (after) criteria.push(api.startAfter(after));
    const page = await api.getDocsFromServer(api.query(api.collection(db,FOLLOWUPS,id,'analyses'),...criteria));
    if (!isCurrent() || auth.currentUser?.uid !== uid) throw new Error('OCCURRENCE_SESSION_CHANGED');
    return {entries:page.docs.map(doc => doc.data()),next:page.docs.length === pageSize ? page.docs.at(-1) : null};
  };
  const saveHospital = async ({uid,formId,number,occurredOn,title,description} = {}) => {
    if (!await hospitalAccess({uid})) throw new Error('OCCURRENCE_PERMISSION_DENIED');
    const hospitalNumber = occurrenceHospitalNumber(number);
    if (!hospitalNumber || !getOccurrenceForm(formId) || !isValidDateKey(occurredOn)
      || !boundedText(title,180) || !boundedText(description,5000)) throw new Error('OCCURRENCE_INPUT_INVALID');
    const id = 'gr-'+hospitalNumber;
    const entry = {schemaVersion:1,id,origin:'hospital',formId,hospitalNumber,occurredOn,title:title.trim(),
      description:description.trim(),classification:{},details:{},createdAt:api.serverTimestamp()};
    await api.runTransaction(db,async transaction => {
      const ref = api.doc(db,FOLLOWUPS,id);
      const prior = await transaction.get(ref);
      if (prior.exists()) {
        if (['formId','occurredOn','title','description'].some(key => prior.data()[key] !== entry[key])) {
          throw new Error('OCCURRENCE_HOSPITAL_DUPLICATE');
        }
        return;
      }
      transaction.set(ref,entry);
      transaction.set(api.doc(db,'occurrenceHospitalAudit',id),{uid,createdAt:api.serverTimestamp()});
    });
    return occurrenceProtocol(entry);
  };
  const getGrant = async ({uid,subjectUid,kind} = {}) => {
    const {profile} = await requirePermission(uid);
    const target = GRANTS.get(kind);
    if (!target || !fcAdministrator(profile) || !validUid(subjectUid)) throw new Error('OCCURRENCE_PERMISSION_DENIED');
    const value = await api.getDocFromServer(api.doc(db,target,subjectUid));
    return value.exists() && value.data().enabled === true;
  };
  const saveGrant = async ({uid,subjectUid,kind,enabled} = {}) => {
    const {profile} = await requirePermission(uid);
    const target = GRANTS.get(kind);
    if (!target || !fcAdministrator(profile) || !validUid(subjectUid) || typeof enabled !== 'boolean') {
      throw new Error('OCCURRENCE_PERMISSION_DENIED');
    }
    await api.runTransaction(db,async tx => {
      tx.set(api.doc(db,target,subjectUid),{enabled,updatedBy:uid,updatedAt:api.serverTimestamp()});
    });
  };

  return Object.freeze({loadCatalog,save,list,listAudit,listFollowups,readAnalysis,saveAnalysis,listAnalyses,
    hospitalAccess,saveHospital,descriptionAccess,graAccess,hasRegistrationException,readRegistrationReview,reviewRegistration,readGraDocument,publishGraFinal,listGraActions,readOccurrenceFollowup,readPreparationContext,readAnalysisAttendance,saveDescription,readEthicalReview,saveEthicalReview,
    readOccurrenceResultDraft,saveOccurrenceResultDraft,releaseOccurrenceResult,
    readOccurrenceQuestionnaire,publishOccurrenceQuestionnaire,updateOccurrenceInteraction,readOccurrenceResponse,submitOccurrenceResponse,listOccurrenceResponses,readOccurrenceResult,saveOccurrenceResult,readOccurrenceAcknowledgement,acknowledgeOccurrence,finalizeOccurrence,closeOccurrenceResponses,getGrant,saveGrant,
    clear:()=>{catalogCache=null;}});
}
