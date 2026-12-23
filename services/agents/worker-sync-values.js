import { Problem } from './security.js';

const invalid=()=>{throw new Problem(400,'invalid_worker');};
const denied=()=>{throw new Problem(403,'worker_denied');};
const email=value=>typeof value==='string' && value.length<=320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const uuid=value=>typeof value==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

// Resolve only people visible and selectable in the current workspace.
export async function resolveSyncPeople(records,cloud,token,base) {
  const values=records.flatMap(row=>Object.values(row.cells).filter(value=>value && typeof value==='object' &&
    !Array.isArray(value) && value.type==='people'));
  if (!values.length) return records;
  for (const value of values) {
    if (Object.keys(value).some(key=>!['type','emails'].includes(key)) || !Array.isArray(value.emails) ||
        value.emails.length>100 || value.emails.some(item=>!email(item)) ||
        new Set(value.emails.map(item=>item.toLowerCase())).size!==value.emails.length) invalid();
  }
  const directory=await cloud(base+'/mentionable-person',token);
  if (!Array.isArray(directory?.persons)) denied();
  const byEmail=new Map();
  for (const person of directory.persons) {
    if (!person || typeof person!=='object') continue;
    const id=person.person_id ?? person.uuid;
    if (person.invited!==false || !email(person.email) || !uuid(id)) continue;
    const key=person.email.toLowerCase();
    byEmail.set(key,byEmail.has(key) ? null : id);
  }
  return records.map(row=>({...row,cells:Object.fromEntries(Object.entries(row.cells).map(([field,value])=>{
    if (!value || typeof value!=='object' || Array.isArray(value) || value.type!=='people') return [field,value];
    const ids=value.emails.map(item=>byEmail.get(item.toLowerCase()));
    if (ids.some(id=>!id)) denied();
    return [field,ids];
  }))}));
}
