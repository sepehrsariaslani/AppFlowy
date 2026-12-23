import { Problem, requireId, uuid } from './security.js';

const invalid=()=>{throw new Problem(400,'invalid_worker');};
const denied=()=>{throw new Problem(403,'worker_denied');};
const record=value=>value!==null && typeof value==='object' && !Array.isArray(value);
export function externalWorkerUrl(value,origins=[]) {
  if (typeof value!=='string' || value.length>2048) return {status:'error',error:{code:'invalid_url'}};
  let url;
  try {url=new URL(value);} catch {return {status:'error',error:{code:'invalid_url'}};}
  if (url.protocol!=='https:' || url.username || url.password || url.href.length>2048)
    return {status:'error',error:{code:'invalid_url'}};
  if (!origins.includes(url.origin)) return {status:'error',error:{code:'grant_required'}};
  return {type:'external',url:url.href};
}
function profile(value,id,includeEmail) {
  const text=v=>typeof v==='string' && v.length ? v.slice(0,320) : null;
  let avatarUrl=null;
  try {
    const url=new URL(value.avatar_url ?? value.custom_image_url ?? value.metadata?.icon_url ?? value.avatar);
    if (url.protocol==='https:' && !url.username && !url.password && url.href.length<=2048) avatarUrl=url.href;
  } catch { /* No public avatar. */ }
  return {id,name:text(value.name),avatarUrl,...(includeEmail ? {email:text(value.email)} : {})};
}
export async function workerUsers(p,access,cloud,manifest,method,args) {
  const grant=manifest.users;
  if (!grant || !['viewer','workspace'].includes(grant.scope)) denied();
  if (!record(args) || args.includeEmail!==undefined && typeof args.includeEmail!=='boolean') invalid();
  const email=args.includeEmail===true;
  if (email && grant.email!==true) denied();
  if (method==='user.get') {
    if (Object.keys(args).some(key=>!['userId','includeEmail'].includes(key))) invalid();
    const id=args.userId==='current' ? p.user : requireId(args.userId);
    if (id===p.user) {
      const current=await cloud('/api/user/profile',await access(p));
      if (current?.uuid!==p.user) denied();
      return profile(current,id,email);
    }
    if (grant.scope!=='workspace') denied();
  } else if (method==='user.list') {
    if (grant.scope!=='workspace') denied();
    if (Object.keys(args).some(key=>!['limit','cursor','includeEmail'].includes(key)) ||
        args.limit!==undefined && (!Number.isSafeInteger(args.limit) || args.limit<1 || args.limit>100)) invalid();
  } else denied();
  let after='';
  if (method==='user.list' && args.cursor!==undefined) {
    if (typeof args.cursor!=='string' || args.cursor.length>100) invalid();
    after=Buffer.from(args.cursor,'base64url').toString('utf8');
    if (!uuid(after) || Buffer.from(after).toString('base64url')!==args.cursor) invalid();
  }
  const directory=await cloud('/api/workspace/'+p.workspace+'/mentionable-person',await access(p));
  if (!Array.isArray(directory?.persons)) denied();
  const people=new Map();
  for (const person of directory.persons) {
    const id=person?.person_id ?? person?.uuid;
    if (!person || person.invited!==false || !uuid(id)) continue;
    if (people.has(id)) denied();
    people.set(id,person);
  }
  if (method==='user.get') {
    const person=people.get(args.userId);
    if (!person) denied();
    return profile(person,args.userId,email);
  }
  const ids=[...people.keys()].sort().filter(id=>id>after), limit=args.limit ?? 100;
  const page=ids.slice(0,limit), hasMore=ids.length>limit;
  return {users:page.map(id=>profile(people.get(id),id,email)),hasMore,
    nextCursor:hasMore ? Buffer.from(page.at(-1)).toString('base64url') : null};
}
