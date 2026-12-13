import {assertOperationalContentAllowed} from './operational-folder-runtime.js';
const serviceDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'});
const validUid=value=>typeof value==='string'&&/^[^\s/]{1,128}$/.test(value);
const pending=()=>Object.assign(new Error('A pontuação de FG ainda está aguardando confirmação.'),{code:'FG_PERFORMANCE_PENDING'});
const supportedRules=new Set(['FG_DAILY_TEAM_ACKNOWLEDGEMENT_TRANSFER_V2','FG_DAILY_ACKNOWLEDGEMENT_V3']);
export async function loadFgPerformance({database,sdk,uid,subjectUid=uid,isCurrent=()=>true,directory=null,personalOnly=false}){
  if(!validUid(uid)||!validUid(subjectUid)||!isCurrent())throw pending();
  const {doc,collection,query,where,orderBy,limit,getDoc,getDocs}=sdk;
  const runtime=await getDoc(doc(database,'fgPerformanceRuntime','state'));
  if(!isCurrent()||!runtime.exists())throw pending();
  const state=runtime.data();
  if(state.status!=='ACTIVE'||state.projectId!=='sahmt-checklist-fg'||!supportedRules.has(state.rule)||!state.activatedAt)throw pending();
  const activatedAt=state.activatedAt.toDate?.()||new Date(state.activatedAt);
  if(!Number.isFinite(activatedAt.getTime()))throw pending();
  const team=directory??(personalOnly?await loadSelf():await loadDirectory());
  if(!isCurrent())throw pending();
  const member=team.find(p=>p.uid===subjectUid);
  if(!member)throw Object.assign(new Error('Profissional indisponível em FG.'),{code:'FG_PERFORMANCE_SUBJECT_UNAVAILABLE'});
  const day=serviceDay.format(new Date());
  const [summaryDoc,ledgerRows,ruleRows]=await Promise.all([
    getDoc(doc(database,'fgPerformanceSummaries',subjectUid)),
    getDocs(query(collection(database,'fgPerformanceLedger'),where('uid','==',subjectUid),orderBy('createdAt','desc'),limit(200))),
    getDocs(query(collection(database,'fgScoringPublic'),where('effectiveDay','<=',day),orderBy('effectiveDay','desc'),limit(1)))
  ]);
  if(!isCurrent())throw pending();
  const confirmed=summaryDoc.exists()?summaryDoc.data():{uid:subjectUid,points:0};
  if(confirmed.uid!==subjectUid||!Number.isSafeInteger(confirmed.points))throw pending();
  const ledger=ledgerRows.docs.map(document=>({...document.data(),id:document.id}));
  if(ledger.some(row=>row.uid!==subjectUid||row.sourceType!=='CHECKLIST'||row.sourceProjectId!=='sahmt-checklist-fg'||
    (row.rule==='FG_DAILY_ACKNOWLEDGEMENT_V4'
      ? !Number.isSafeInteger(row.ruleVersion)||row.ruleVersion<1||!Number.isInteger(row.delta)||!row.delta||Math.abs(row.delta)>1000
      : ![-1,1].includes(row.delta))))throw pending();
  return {summary:{...member,total:confirmed.points},team,ledger,effectiveFrom:activatedAt.toISOString(),rule:ruleRows.docs[0]?.data()??null};

  async function loadSelf(){
    const row=await getDoc(doc(database,'users',uid));
    const profile=row.exists()?row.data():null;
    if(profile?.uid!==uid||!profile.active||!profile.access)throw pending();
    return [{uid,displayName:profile.displayName||uid}];
  }
  async function loadDirectory(){
    const snapshot=await getDocs(query(collection(database,'users'),where('active','==',true),where('access','==',true),limit(401)));
    if(snapshot.docs.length>400)throw pending();
    return snapshot.docs.flatMap(doc=>{
      const p=doc.data();
      return p.uid===doc.id&&p.active===true&&p.access===true?[{uid:p.uid,displayName:p.displayName||p.uid}]:[];
    }).sort((a,b)=>a.displayName.localeCompare(b.displayName,'pt-BR'));
  }
}
export async function readFgPerformance({uid,subjectUid=uid,isCurrent=()=>true,directory=null,personalOnly=false,recover=false}){
  assertOperationalContentAllowed('operacao/checklist/desempenho');
  const [{getOperationalModuleDatabase},sdk]=await Promise.all([import('./operational-module-firebase.js'),import('firebase/firestore/lite')]);
  const database=await getOperationalModuleDatabase('FG',uid);
  let recoveryPending=false;
  if(recover&&isCurrent()){
    try{
      const {requestFgScoring}=await import('./fg-scoring-client.js');
      if(!isCurrent())throw pending();
      const result=await requestFgScoring(uid,'recover-scoring');
      recoveryPending=result.code!=='FG_SCORING_RECOVERY_COMPLETE'||result.data?.retry!==0||result.data?.more===true;
    }catch{recoveryPending=true;}
  }
  const snapshot=await loadFgPerformance({database,sdk,uid,subjectUid,isCurrent,directory,personalOnly});
  return {...snapshot,personalOnly,recoveryPending};
}
