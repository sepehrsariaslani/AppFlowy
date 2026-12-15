import { Problem } from './security.js';
import { makeGmailReply } from './gmail-reply.js';
import { randomUUID } from 'node:crypto';

const base='https://gmail.googleapis.com/gmail/v1/users/me';
const validId=value=>typeof value==='string' && /^[a-zA-Z0-9_-]{1,200}$/.test(value);
const bad=()=>{ throw new Problem(400,'invalid_arguments'); };
const header=(payload,name)=>payload?.headers?.find(h=>h.name?.toLowerCase()===name)?.value ?? '';
const decode=data=>Buffer.from(data ?? '', 'base64url').toString('utf8');

export function summarizeMessage(m) {
  return {id:m.id,threadId:m.threadId,labels:m.labelIds ?? [],date:Number(m.internalDate ?? 0),
    from:header(m.payload,'from'),to:header(m.payload,'to'),cc:header(m.payload,'cc'),bcc:header(m.payload,'bcc'),subject:header(m.payload,'subject'),snippet:m.snippet ?? ''};
}
export function readMessage(m) {
  const plain=[], html=[], attachments=[];
  const visit=part=>{
    if (!part) return;
    if (part.filename && (part.body?.attachmentId || part.body?.data)) {
      attachments.push({name:part.filename,id:part.body.attachmentId ?? null,size:part.body.size ?? 0,data:part.body.data ?? null});
    } else if (part.mimeType==='text/plain' && part.body?.data) plain.push(decode(part.body.data));
    else if (part.mimeType==='text/html' && part.body?.data) html.push(decode(part.body.data));
    for (const child of part.parts ?? []) visit(child);
  };
  visit(m.payload);
  return {...summarizeMessage(m),replyTo:header(m.payload,'reply-to'),body:plain.join('\n'),hasHtml:html.length>0,
    editable:m.payload?.mimeType==='text/plain' && !attachments.length,html:plain.length ? '' : html.join('\n').slice(0,1000000),attachments};
}
export function composeMessage(to,subject,body,allowEmpty=false,{cc='',bcc='',files=[]}={}) {
  const recipients=value=>typeof value==='string' && value.length<=3000 && !/[\x00-\x1f\x7f]/.test(value) && (value==='' || value.split(',').length<=50 &&
    value.split(',').every(v=>v.trim().length<=254 && /^[^\s@<>(),;:\x00-\x1f\x7f]+@[^\s@<>(),;:\x00-\x1f\x7f]+$/.test(v.trim())));
  if (!recipients(to) || (!allowEmpty && !to && !cc && !bcc) || !recipients(cc) || !recipients(bcc) ||
      typeof subject!=='string' || subject.length>500 || /[\x00-\x1f\x7f]/.test(subject) || typeof body!=='string' || body.length>20000) bad();
  if (!Array.isArray(files) || files.length>10) bad();
  let total=0;
  for (const f of files) {
    if (!f || typeof f.name!=='string' || !f.name || f.name.length>200 || /[\x00-\x1f\x7f]/.test(f.name) ||
        typeof f.data!=='string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(f.data) || f.data.length%4!==0) bad();
    total+=Buffer.byteLength(f.data,'base64');
    if (total>10*1024*1024) bad();
  }
  const chunks=[]; let chunk='';
  for (const c of subject) {
    if (Buffer.byteLength(chunk+c)>30) { chunks.push(chunk); chunk=''; }
    chunk+=c;
  }
  if (chunk) chunks.push(chunk);
  const encoded=chunks.map(c=>'=?UTF-8?B?'+Buffer.from(c).toString('base64')+'?=').join('\r\n ');
  const lines=s=>s.match(/.{1,76}/g)?.join('\r\n') ?? '';
  const headers=[...(to ? ['To: '+to] : []),...(cc ? ['Cc: '+cc] : []),...(bcc ? ['Bcc: '+bcc] : []),'Subject: '+encoded,'MIME-Version: 1.0'];
  const content=['Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',lines(Buffer.from(body).toString('base64'))];
  let raw;
  if (!files.length) raw=[...headers,...content].join('\r\n');
  else {
    const boundary='mail_'+randomUUID();
    const parts=[...content];
    for (const f of files) {
      const name=encodeURIComponent(f.name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
      parts.push('--'+boundary,'Content-Type: application/octet-stream',"Content-Disposition: attachment; filename*=UTF-8''"+name,
        'Content-Transfer-Encoding: base64','',lines(f.data));
    }
    raw=[...headers,'Content-Type: multipart/mixed; boundary="'+boundary+'"','', '--'+boundary,...parts,'--'+boundary+'--',''].join('\r\n');
  }
  return Buffer.from(raw).toString('base64url');
}

export function makeMailbox({oauth,fetchImpl=fetch}) {
  async function handle(p,connection,action,input={}) {
    const {provider,token}=await oauth.credentials(p,connection);
    if (provider!=='google-mail') throw new Problem(403,'tool_denied');
    const request=async(path,method='GET',data)=>{
      let r;
      try { r=await fetchImpl(base+path,{method,redirect:'error',signal:AbortSignal.timeout(20000),
        headers:{authorization:'Bearer '+token,accept:'application/json',...(data ? {'content-type':'application/json'} : {})},
        ...(data ? {body:JSON.stringify(data)} : {})}); }
      catch { throw new Problem(502,'integration_failed'); }
      if (!r.ok) throw new Problem(r.status===401 ? 401 : r.status===403 ? 403 : 502,r.status===401 ? 'provider_reconnect' : 'integration_failed');
      return r.status===204 ? {} : await r.json();
    };
    if (action==='list') {
      const {query='in:inbox',page=''}=input;
      if (typeof query!=='string' || query.length>1000 || typeof page!=='string' || page.length>2000) bad();
      const q=new URLSearchParams({maxResults:'30',q:query});
      if (/\bin:(?:trash|spam|anywhere)\b/i.test(query)) q.set('includeSpamTrash','true');
      if (page) q.set('pageToken',page);
      const list=await request('/messages?'+q);
      const ids=(list.messages ?? []).map(m=>m.id).filter(validId).slice(0,30);
      const messages=[];
      for (let i=0;i<ids.length;i+=6) {
        const batch=await Promise.all(ids.slice(i,i+6).map(id=>request('/messages/'+id+'?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject')));
        messages.push(...batch.map(summarizeMessage));
      }
      return {messages,nextPage:list.nextPageToken ?? ''};
    }
    if (action==='draft-list') {
      const {query='',page=''}=input;
      if (typeof query!=='string' || query.length>1000 || typeof page!=='string' || page.length>2000) bad();
      const q=new URLSearchParams({maxResults:'30',q:query});
      if (page) q.set('pageToken',page);
      const list=await request('/drafts?'+q), drafts=(list.drafts ?? []).filter(d=>validId(d.id)).slice(0,30), messages=[];
      for (let i=0;i<drafts.length;i+=6) {
        const batch=await Promise.all(drafts.slice(i,i+6).map(d=>request('/drafts/'+d.id+'?format=metadata')));
        for (const draft of batch) if (draft.message) messages.push({...summarizeMessage(draft.message),draftId:draft.id});
      }
      return {messages,nextPage:list.nextPageToken ?? ''};
    }
    if (action==='draft-read') {
      if (!validId(input.id)) bad();
      const draft=await request('/drafts/'+input.id+'?format=full');
      return readMessage(draft.message);
    }
    if (action==='send-draft') {
      if (!validId(input.id)) bad();
      return await request('/drafts/send','POST',{id:input.id});
    }
    if (action==='labels') return await request('/labels');
    if (action==='create-label') {
      if (typeof input.name!=='string' || !input.name.trim() || input.name.length>200 || /[\x00-\x1f\x7f]/.test(input.name)) bad();
      return await request('/labels','POST',{name:input.name.trim(),labelListVisibility:'labelShow',messageListVisibility:'show'});
    }
    if (action==='thread') {
      if (!validId(input.id)) bad();
      const thread=await request('/threads/'+input.id+'?format=full');
      return {id:thread.id,messages:(thread.messages ?? []).map(readMessage)};
    }
    if (action==='message') {
      if (!validId(input.id)) bad();
      return readMessage(await request('/messages/'+input.id+'?format=full'));
    }
    if (action==='attachment') {
      if (!validId(input.id) || !validId(input.attachment)) bad();
      return await request('/messages/'+input.id+'/attachments/'+input.attachment);
    }
    if (action==='modify') {
      if (!validId(input.id) || !['read','unread','archive','inbox','label','unlabel','trash','restore','spam','not-spam','star','unstar','important','not-important'].includes(input.operation)) bad();
      if (input.operation==='trash' || input.operation==='restore') return await request('/messages/'+input.id+'/'+(input.operation==='trash' ? 'trash' : 'untrash'),'POST',{});
      const changes={read:[[],['UNREAD']],unread:[['UNREAD'],[]],archive:[[],['INBOX']],inbox:[['INBOX'],[]],
        spam:[['SPAM'],['INBOX']], 'not-spam':[['INBOX'],['SPAM']],star:[['STARRED'],[]],unstar:[[],['STARRED']],
        important:[['IMPORTANT'],[]],'not-important':[[],['IMPORTANT']]};
      if (['label','unlabel'].includes(input.operation)) {
        if (!validId(input.label)) bad();
        changes[input.operation]=input.operation==='label' ? [[input.label],[]] : [[],[input.label]];
      }
      const [addLabelIds,removeLabelIds]=changes[input.operation];
      return await request('/messages/'+input.id+'/modify','POST',{addLabelIds,removeLabelIds});
    }
    if (action==='send' || action==='draft') {
      let options=input;
      if (input.forwardId !== undefined) {
        if (!validId(input.forwardId)) bad();
        const source=await request('/messages/'+input.forwardId+'?format=full');
        const attachments=readMessage(source).attachments;
        if (attachments.length+(input.files?.length ?? 0)>10 || attachments.reduce((n,a)=>n+a.size,0)>10*1024*1024) bad();
        const files=[...(input.files ?? [])];
        for (const attachment of attachments) {
          const data=attachment.data ?? (attachment.id ? (await request('/messages/'+input.forwardId+'/attachments/'+attachment.id)).data : '');
          if (!data) throw new Problem(502,'integration_failed');
          files.push({name:attachment.name,data:Buffer.from(data,'base64url').toString('base64')});
        }
        options={...input,files};
      }
      const raw=composeMessage(input.to,input.subject,input.body,action==='draft',options);
      if (input.draftId !== undefined) {
        if (!validId(input.draftId)) bad();
        // Updating a draft replaces its MIME content. Preserve attachments by
        // refusing edits to drafts that contain them.
        const draft=await request('/drafts/'+input.draftId+'?format=full');
        const content=readMessage(draft.message);
        if (!content.editable) throw new Problem(400,'unsupported_file');
        return action==='send' ? await request('/drafts/send','POST',{id:input.draftId,message:{raw}})
          : await request('/drafts/'+input.draftId,'PUT',{message:{raw}});
      }
      return action==='send' ? await request('/messages/send','POST',{raw}) : await request('/drafts','POST',{message:{raw}});
    }
    if (action==='reply') {
      if (!validId(input.id)) bad();
      const original=await request('/messages/'+input.id+'?format=metadata&metadataHeaders=Message-ID&metadataHeaders=References&metadataHeaders=Subject');
      const reply=makeGmailReply(original,input.to,input.body);
      if (input.cc || input.bcc || input.files?.length) {
        const composed=Buffer.from(composeMessage(input.to,'',input.body,false,input),'base64url').toString('utf8');
        const originalRaw=Buffer.from(reply.raw,'base64url').toString('utf8');
        const head=originalRaw.slice(0,originalRaw.indexOf('Content-Type:'));
        const content=composed.slice(composed.indexOf('Content-Type:'));
        reply.raw=Buffer.from(head+(input.cc ? 'Cc: '+input.cc+'\r\n' : '')+(input.bcc ? 'Bcc: '+input.bcc+'\r\n' : '')+content).toString('base64url');
      }
      return await request('/messages/send','POST',reply);
    }
    throw new Problem(404,'not_found');
  }
  return {handle};
}
