import {collection, doc, getDocFromServer, getDocsFromServer, limit, orderBy, query,
  serverTimestamp, setDoc, startAfter} from 'firebase/firestore';
import {getIndicatorsAuth,getIndicatorsFirestore,waitForIndicatorsSession} from './fc-module-firebase.js';

const reportId='sahmt-2026-01';
const pageSize=15;

export async function openClientSatisfactionRepository({uid,isCurrent,administrator}) {
  if(!await waitForIndicatorsSession({isCurrent}))throw Error('FC_SESSION_REQUIRED');
  const auth=getIndicatorsAuth(),db=getIndicatorsFirestore();
  const ensure=()=>{
    if(!isCurrent()||auth.currentUser?.uid!==uid)throw Error('FC_SESSION_CHANGED');
  };
  ensure();
  const root=doc(db,'clientSatisfactionReports',reportId);
  const responses=collection(root,'feedback');
  const own=doc(responses,uid);
  async function write(ref,fields) {
    ensure();
    await setDoc(ref,fields,{merge:true});
    ensure();
  }
  return {
    async load() {
      ensure();
      const [report,feedback]=await Promise.all([getDocFromServer(root),getDocFromServer(own)]);
      ensure();
      if(!report.exists())throw Error('SATISFACTION_REPORT_MISSING');
      return {report:report.data(),feedback:feedback.data()??{},administrator};
    },
    acknowledge(section,version) {
      if(!['proposal','action'].includes(section))throw Error('SATISFACTION_SECTION_INVALID');
      return write(own,{[section+'Version']:version,[section+'At']:serverTimestamp()});
    },
    suggest(suggestion,version) {
      return write(own,{suggestion,suggestionVersion:version,suggestedAt:serverTimestamp()});
    },
    async save(fields,previous) {
      if(!administrator)throw Error('SATISFACTION_ADMIN_REQUIRED');
      const next={...fields,version:previous.version+1,
        proposalVersion:previous.proposalVersion+Number(fields.proposal!==previous.proposal),
        actionVersion:previous.actionVersion+Number(fields.action!==previous.action)};
      await write(root,{...next,updatedBy:uid,updatedAt:serverTimestamp()});
      return {...previous,...next};
    },
    async suggestions(after) {
      ensure();
      if(!administrator)throw Error('SATISFACTION_ADMIN_REQUIRED');
      const page=await getDocsFromServer(query(responses,orderBy('suggestedAt','desc'),
        ...(after?[startAfter(after)]:[]),limit(pageSize)));
      ensure();
      return {rows:page.docs.map(row=>row.data()),cursor:page.size===pageSize?page.docs.at(-1):null};
    }
  };
}
