import parse5 from 'parse5';
const stop=(code='CONFLICT')=>{throw Object.assign(Error(code),{code:'TRAINING_DRIVE_'+code,status:409});};
const check=(ok,code)=>{if(!ok)stop(code)};
const clean=s=>s.replace(/\s+/gu,' ').trim();
const kids=n=>n.childNodes||[];
const find=(n,name)=>n.tagName===name?[n]:kids(n).flatMap(x=>find(x,name));
const text=n=>n.nodeName==='#text'?n.value:n.tagName==='br'?'\n':kids(n).map(text).join('')+(/^(p|h[1-6]|li|div|tr)$/.test(n.tagName)?'\n':'');
const value=p=>(p.paragraph?.elements||[]).map(x=>x.textRun?.content||'').join('');
const cell=c=>c.content.map(value).join('').trim();
export function plan(doc,sections,bank){
 check(doc.revisionId&&doc.body?.content&&!Object.keys(doc.suggestedDocumentStyleChanges||{}).length);
 const parts=[[]],tables=[],ops=[];
 for(const p of doc.body.content){
  if(p.table){tables.push(p.table.tableRows.map(r=>r.tableCells));parts.push([])}
  else if(p.paragraph)parts.at(-1).push(p);
  else check(p.sectionBreak&&p.endIndex===1,'LAYOUT');
 }
 function replace(ps,s,lines){
  check(ps.length&&ps.every(p=>p.paragraph?.elements.every(x=>x.textRun&&!x.suggestedInsertionIds?.length&&!x.suggestedDeletionIds?.length)),'LAYOUT');
  if(clean(ps.map(value).join(''))===clean(s))return;
  const a=ps[0].startIndex,b=ps.at(-1).endIndex-1,requests=[];
  if(b>a)requests.push({deleteContentRange:{range:{startIndex:a,endIndex:b}}});
  if(s)requests.push({insertText:{location:{index:a},text:s}});
  let pos=a;
  for(const [str,namedStyleType] of lines||[]){
   const range={startIndex:pos,endIndex:pos+str.length};
   requests.push({updateParagraphStyle:{range,paragraphStyle:{namedStyleType},fields:'namedStyleType'}});
   pos+=str.length+1;
  }
  ops.push({a,requests});
 }
 if(bank){
  check(tables.length===bank.length*2,'LAYOUT');
  bank.forEach((q,i)=>{
   const a=tables[i*2],b=tables[i*2+1];
   check(a.length===4&&a.every(r=>r.length===2)&&cell(a[0][1])===q.id&&b.length===q.options.length+1&&b.every(r=>r.length===3),'LAYOUT');
   replace(a[1][1].content,q.stem);replace(a[3][1].content,String(q.points));
   q.options.forEach((o,j)=>{
    const row=b[j+1];check(cell(row[0])===o.id,'LAYOUT');
    replace(row[1].content,o.text);replace(row[2].content,o.id===q.correctOptionId?'RESPOSTA CORRETA':'');
   });
  });
 }else{
  const blocks=[[]];let buffer='';
  function flush(style='NORMAL_TEXT'){
   const line=clean(buffer);if(line)blocks.at(-1).push([line,style]);buffer='';
  }
  function walk(n){
   if(n.nodeName==='#text'){buffer+=n.value;return}
   if(n.tagName==='table'){
    flush();const table=tables[blocks.length-1],rows=find(n,'tr');
    check(table&&table.length>=rows.length&&table.slice(rows.length).every(r=>r.every(c=>!cell(c))),'LAYOUT');
    rows.forEach((r,i)=>{
     const cells=kids(r).filter(c=>['td','th'].includes(c.tagName));
     check(cells.length===table[i].length,'LAYOUT');
     cells.forEach((c,k)=>replace(table[i][k].content,text(c).trim()));
    });blocks.push([]);return;
   }
   const block=/^(p|h[1-6]|li|div|br|section|blockquote|hr)$/.test(n.tagName);
   if(block)flush();
   kids(n).forEach(walk);
   if(block)flush(/^h[1-6]$/.test(n.tagName)?'HEADING_'+n.tagName[1]:'NORMAL_TEXT');
  }
  for(const section of sections){walk(parse5.parseFragment(section.html));flush()}
  check(parts.length===blocks.length&&blocks.some(b=>b.length),'LAYOUT');
  blocks.forEach((lines,i)=>{
   const ps=parts[i],s=lines.map(l=>l[0]).join('\n');
   if(clean(ps.map(value).join(''))!==clean(s))replace(ps,s,lines);
  });
 }
 return ops.sort((x,y)=>y.a-x.a).flatMap(x=>x.requests);
}
export async function syncDrive({token,training:t,bank,sections,previous,guard,fetchImpl=fetch}){
 const source=t.source,ids=[source.documentId,source.questionDocumentId];
 check(ids.every(id=>typeof id==='string'&&/^[\w-]{15,150}$/.test(id))&&ids[0]!==ids[1]&&source.folderId,'LAYOUT');
 const images=s=>s.flatMap(x=>x.html.match(/<img\b[^>]*>/gi)||[]);
 check(JSON.stringify(images(sections))===JSON.stringify(images(previous)),'LAYOUT');
 async function api(url,body){
  const r=await fetchImpl(url,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(18000)});
  if(!r.ok)stop([401,403,404].includes(r.status)?'ACCESS':'CONFLICT');
  return r.json();
 }
 const inspect=async (id,i)=>{
  const file=await api('https://www.googleapis.com/drive/v3/files/'+id+'?fields=id,mimeType,parents,trashed,modifiedTime,permissions(id,type,role),owners(emailAddress),capabilities(canEdit)');
  check(file.mimeType==='application/vnd.google-apps.document'&&!file.trashed&&file.parents?.includes(source.folderId)&&file.capabilities?.canEdit&&file.owners?.[0]?.emailAddress==='anestesiahmtforms@gmail.com'&&file.permissions?.length&&file.permissions.every(p=>p.type==='user'),'ACCESS');
  const url='https://docs.googleapis.com/v1/documents/'+id;
  const d=await api(url+'?includeTabsContent=true');
  check(d.tabs?.length===1&&!d.tabs[0].childTabs?.length,'LAYOUT');
  const requests=plan({...d.tabs[0].documentTab,revisionId:d.revisionId},sections,i?bank:null);
  const acl=file.permissions.map(p=>p.id+':'+p.role).sort().join(',');
  return {url,requests,acl,modified:Date.parse(file.modifiedTime),revision:d.revisionId};
 };
 const pair=()=>Promise.all(ids.map(inspect));
 const before=await pair();
 if(t.audienceGroup==='RESTRICTED')check(before[0].acl===before[1].acl,'ACCESS');
 for(const f of before)if(f.requests.length)check(f.modified<=t.updatedAt&&(!t.driveVerifiedAt||f.modified<=t.driveVerifiedAt));
 await guard();
 for(const f of before)if(f.requests.length)await api(f.url+':batchUpdate',{requests:f.requests,writeControl:{requiredRevisionId:f.revision}});
 const after=await pair();
 check(after.every((f,i)=>!f.requests.length&&f.acl===before[i].acl));
 return {document:after[0].revision,questions:after[1].revision};
}
