function milliseconds(value) {
  const time=value?.toMillis?.() ?? (value instanceof Date ? value.getTime() : Date.parse(value || ''));
  return Number.isFinite(time) ? time : Number.MAX_SAFE_INTEGER;
}

/** Presentation only. Existing server validation remains responsible for points. */
export function checklistConferenceDisplay({day,uid,ownSigla,signatures=[],request=null}={}) {
  const shared=request?.id===day&&request.day===day&&request.recordKind==='ACKNOWLEDGEMENT'&&request.declaration===true&&request.signerUid&&request.signerName;
  const saved=signatures.filter(item=>item.date===day&&item.declaration===true&&
    (!shared||item.signerUid===request.signerUid)&&
    typeof item.signerUid==='string'&&item.signerUid&&typeof item.signerName==='string'&&item.signerName.trim())
    .sort((a,b)=>milliseconds(a.acknowledgedAt||a.signedAt)-milliseconds(b.acknowledgedAt||b.signedAt)||String(a.id).localeCompare(String(b.id)))[0];
  if(saved)return {signerName:saved.signerName.trim(),kind:saved.responsibleUid
    ? saved.signerUid===saved.responsibleUid?'scheduled':'alternate':'recorded',validated:true};
  if(request?.day!==day||!request.signerUid||(request.id!==day&&request.signerUid!==uid)||request.recordKind!=='ACKNOWLEDGEMENT'||
    request.declaration!==true||typeof request.signerName!=='string'||!request.signerName.trim())return null;
  const sigla=String(request.signerSigla||(request.signerUid===uid?ownSigla:'')||'').trim().toUpperCase();
  const known=/^(?:[A-Z]{2}|L2)$/.test(sigla)&&/^(?:[A-Z]{2}|L2)$/.test(request.rotationSigla||'');
  return {signerName:request.signerName.trim(),kind:known?(sigla===request.rotationSigla?'scheduled':'alternate'):'recorded',validated:request.status==='VALIDATED',
    ...(request.status==='PENDING_VALIDATION'?{pending:true,canRetry:request.signerUid===uid}:
      ['REJECTED','STALE','NEEDS_REVIEW'].includes(request.status)?{underReview:true}:{})};
}

