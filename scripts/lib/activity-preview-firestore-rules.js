const previewUids = ["dpQQwbRSRwUY9pQCTDgjQhGRO5g2","z5PsXmGoWUR6kgcUasZ6gEV6LZs1"];
const previewEmails = ['sahmtbh@gmail.com','wx2901@gmail.com'];
const guard = 'mayWriteLiveActivities_';
const documentRoot = /match\s+\/databases\/\{\w+\}\/documents\s*\{/g;
const rule = /\ballow\s+((?:(?:read|get|list|write|create|update|delete)\s*,\s*)*(?:read|get|list|write|create|update|delete))\s*:\s*if\b([^;]*);/g;
const writeMethods = new Set(['write','create','update','delete']);
const ignore = /\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|'(?:\\[\s\S]|[^'\\])*'|"(?:\\[\s\S]|[^"\\])*"/g;
const strings = values => '[' + values.map(value=>"'"+value+"'").join(', ') + ']';

// A matching Google identity can use the underlying rule for its own role.
// Never accept a reserved email on a different UID, or the reverse.
const legacy = "return request.auth == null || (!(request.auth.uid in "+strings(previewUids)+") &&\n"+
  "        !(request.auth.token.get('email', '') in "+strings(previewEmails)+"));";
const current = legacy.slice(0,-1)+" ||\n"+
  "        (request.auth.token.email_verified == true && request.auth.token.firebase.sign_in_provider == 'google.com' && (\n"+
  previewUids.map((uid,i)=>"          (request.auth.uid == '"+uid+"' && request.auth.token.email == '"+previewEmails[i]+"')").join(" ||\n")+"\n"+
  "        ));";

export function restoreParticipantWrites(source) {
  const nl=source.includes('\r\n')?'\r\n':'\n';
  const old=legacy.replaceAll('\n',nl),next=current.replaceAll('\n',nl);
  if(!source.includes('function '+guard+'(')||source.includes(next))return source;
  if(source.split(old).length!==2)throw Error('Unrecognized activity identity guard');
  return source.replace(old,next);
}

export function restrictPreviewAccountWrites(source) {
  source=restoreParticipantWrites(source);
  const masked = source.replace(ignore,part=>part.replace(/[^\r\n]/g,' '));
  const edits = [];
  const nl = source.includes('\r\n') ? '\r\n' : '\n';
  for(const match of masked.matchAll(rule)){
    const [whole,methods,condition]=match;
    const verbs=methods.split(',').map(value=>value.trim());
    const writes=verbs.filter(value=>writeMethods.has(value));
    if(!writes.length||condition.trim()==='false'||condition.trimStart().startsWith(guard+'()'))continue;
    const reads=verbs.filter(value=>!writeMethods.has(value));
    const first=match.index, end=first+whole.length;
    const expression=source.slice(end-1-condition.length,end-1).trim();
    const writeRule='allow '+writes.join(', ')+': if '+guard+'() && ('+expression+');';
    const replacement=reads.length?'allow '+reads.join(', ')+': if '+expression+';'+nl+writeRule:writeRule;
    edits.push({first,end,replacement});
  }
  if(!edits.length)return source;
  if(!masked.includes('function '+guard+'(')){
    const roots=[...masked.matchAll(documentRoot)];
    if(roots.length!==1)throw Error('Firestore document root is ambiguous');
    const first=roots[0].index+roots[0][0].length;
    const replacement=nl+'    function '+guard+'() {'+nl+
      '      '+current.replaceAll('\n',nl)+nl+
      '    }'+nl;
    edits.push({first,end:first,replacement});
  }
  return edits.sort((left,right)=>right.first-left.first).reduce((result,{first,end,replacement})=>
    result.slice(0,first)+replacement+result.slice(end),source);
}
