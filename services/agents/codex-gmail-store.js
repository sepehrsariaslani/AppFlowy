import { promises as fs, constants } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomBytes } from 'node:crypto';
import { vault, Problem } from './security.js';

const context='codex-gmail-accounts-v1';
const missing=e=>e?.code==='ENOENT';
export function gmailHome() {
  return process.env.CODEX_GMAIL_HOME || path.join(os.homedir(),'.config','codex-gmail');
}
export function makeGmailStore(home=gmailHome()) {
  const file=path.join(home,'accounts.enc'), keyFile=path.join(home,'vault.key'), lockFile=path.join(home,'accounts.lock');
  const owner=typeof process.getuid==='function' ? process.getuid() : null;
  async function check(stat,directory=false) {
    if ((directory ? !stat.isDirectory() : !stat.isFile()) || (owner!==null && stat.uid!==owner) || (stat.mode & 0o077)!==0)
      throw new Problem(403,'insecure_storage_permissions');
  }
  async function directory() {
    await fs.mkdir(home,{recursive:true,mode:0o700});
    await check(await fs.lstat(home),true);
  }
  async function readPrivate(name) {
    const f=await fs.open(name,constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try { await check(await f.stat()); return await f.readFile(); } finally { await f.close(); }
  }
  async function key(create=false) {
    await directory();
    try { const k=await readPrivate(keyFile); if (k.length!==32) throw new Problem(500,'invalid_vault_key'); return k; }
    catch(e) { if (!missing(e) || !create) throw e; }
    try { await fs.writeFile(keyFile,randomBytes(32),{flag:'wx',mode:0o600}); }
    catch(e) { if (e.code!=='EEXIST') throw e; }
    const k=await readPrivate(keyFile); if (k.length!==32) throw new Problem(500,'invalid_vault_key'); return k;
  }
  async function read() {
    await directory();
    let data;
    try { data=await readPrivate(file); } catch(e) { if (missing(e)) return []; throw e; }
    const box=vault((await key()).toString('base64'));
    const accounts=box.open(data.toString('utf8'),context);
    if (!Array.isArray(accounts)) throw new Problem(500,'invalid_account_store');
    return accounts;
  }
  async function locked(fn) {
    await directory();
    const deadline=Date.now()+15000;
    let handle;
    while (!handle) {
      try { handle=await fs.open(lockFile,'wx',0o600); }
      catch(e) {
        if (e.code!=='EEXIST') throw e;
        // Never break a lock owned by a live process.
        try {
          const stat=await fs.lstat(lockFile), raw=(await readPrivate(lockFile)).toString(), pid=Number(raw);
          if (pid>0) {
            try { process.kill(pid,0); } catch(err) { if (err.code==='ESRCH') await fs.unlink(lockFile).catch(()=>{}); }
          } else if (Date.now()-stat.mtimeMs>120000) await fs.unlink(lockFile).catch(()=>{});
        } catch(err) { if (!missing(err)) throw err; }
        if (Date.now()>deadline) throw new Problem(409,'account_store_busy');
        await new Promise(resolve=>setTimeout(resolve,80));
      }
    }
    try { await handle.writeFile(String(process.pid)); await handle.close(); return await fn(); }
    finally { await handle.close().catch(()=>{}); await fs.unlink(lockFile).catch(()=>{}); }
  }
  async function write(accounts) {
    const box=vault((await key(true)).toString('base64'));
    const temp=file+'.'+randomBytes(12).toString('hex');
    try { await fs.writeFile(temp,box.seal(accounts,context),{flag:'wx',mode:0o600}); await fs.rename(temp,file); }
    finally { await fs.unlink(temp).catch(()=>{}); }
  }
  async function client() {
    await directory();
    let parsed;
    try { parsed=JSON.parse((await readPrivate(path.join(home,'client.json'))).toString()); }
    catch(e) { if (missing(e)) throw new Problem(503,'google_client_file_missing'); throw e; }
    const c=parsed.installed;
    if (!c?.client_id || !c?.client_secret || typeof c.client_id!=='string' || typeof c.client_secret!=='string') throw new Problem(400,'invalid_google_client');
    return {id:c.client_id,secret:c.client_secret};
  }
  async function installClient(source) {
    await directory();
    const raw=await fs.readFile(source), parsed=JSON.parse(raw.toString()), c=parsed.installed;
    if (!c?.client_id || !c?.client_secret || typeof c.client_id!=='string' || typeof c.client_secret!=='string') throw new Problem(400,'invalid_google_client');
    // Refuse to replace an existing client because its refresh tokens belong to it.
    await fs.writeFile(path.join(home,'client.json'),JSON.stringify({installed:{client_id:c.client_id,client_secret:c.client_secret}}),{flag:'wx',mode:0o600});
  }
  return {read,locked,write,client,installClient,home};
}
