import { randomUUID } from 'node:crypto';
import { Problem, hash, random, requireId, uuid } from './security.js';
import { PUBLICATION_PAGE_SIZE, publicationCursor, publicationPage } from './worker-publication-page.js';

const denied = () => { throw new Problem(403,'worker_denied'); };
const invalid = () => { throw new Problem(400,'invalid_worker'); };
const tokenPattern = /^hbf_ci_[A-Za-z0-9_-]{43}$/;

// A publishing credential delegates one live user's project-management access.
// It never grants access to the general worker API or to project source.
export function makeWorkerPublishCredentials({pool,auth,policy,sharing,projects}) {
  async function requireManager(p,id,db=pool,lock=false) {
    const project=await sharing.projectAccess(p,id,db,lock);
    if (!project.can_manage) denied();
    return project;
  }

  async function list(p,id,input={}) {
    await requireManager(p,id);
    const before=publicationCursor(input.before,2147483647n);
    const credentials=(await pool.query(`SELECT id,name,user_id,created_at,expires_at,revoked_at
      FROM hambaft_workers.project_publish_credentials WHERE workspace_id=$1 AND project_id=$2
      ORDER BY (revoked_at IS NULL AND expires_at>now()) DESC,created_at DESC LIMIT 100`,[p.workspace,id])).rows;
    const rows=(await pool.query(`SELECT credential_id,actor_id,channel,version,digest,created_at,action,restored_from_version
      FROM hambaft_workers.project_publish_events WHERE workspace_id=$1 AND project_id=$2
      AND ($3::integer IS NULL OR version<$3::integer)
      ORDER BY version DESC LIMIT ${PUBLICATION_PAGE_SIZE+1}`,[p.workspace,id,before])).rows;
    return {credentials,...publicationPage(rows,'version')};
  }

  async function create(p,id,input) {
    requireId(id);
    if (input.confirm!==true || typeof input.name!=='string' || !input.name.trim() || input.name.trim().length>80 ||
        /[\u0000-\u001f\u007f]/.test(input.name) || !Number.isSafeInteger(input.days) || input.days<1 || input.days>30)
      invalid();
    await policy.requireEnabled(p);
    await auth.workspace(p);
    const credentialId=randomUUID(), token='hbf_ci_'+random(), client=await pool.connect();
    try {
      await client.query('BEGIN');
      await requireManager(p,id,client,true);
      const active=(await client.query(`SELECT count(*)::integer AS count FROM hambaft_workers.project_publish_credentials
        WHERE workspace_id=$1 AND project_id=$2 AND revoked_at IS NULL AND expires_at>now()`,[p.workspace,id])).rows[0].count;
      if (active>=50) throw new Problem(409,'worker_conflict');
      const result=(await client.query(`INSERT INTO hambaft_workers.project_publish_credentials
        (id,workspace_id,project_id,user_id,session_id,role,audience,name,token_hash,expires_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,now()+$10::integer*interval '1 day')
        RETURNING id,name,user_id,created_at,expires_at,revoked_at`,
      [credentialId,p.workspace,id,p.user,p.session,p.role ?? 'authenticated',p.audience ?? 'authenticated',
        input.name.trim(),hash(token),input.days])).rows[0];
      await client.query('COMMIT');
      return {credential:result,token};
    } catch (error) {
      await client.query('ROLLBACK'); throw error;
    } finally { client.release(); }
  }

  async function revoke(p,id,credentialId,input) {
    requireId(credentialId);
    if (input.confirm!==true) invalid();
    const client=await pool.connect();
    try {
      await client.query('BEGIN');
      await requireManager(p,id,client,true);
      const result=await client.query(`UPDATE hambaft_workers.project_publish_credentials SET revoked_at=coalesce(revoked_at,now())
        WHERE id=$1 AND workspace_id=$2 AND project_id=$3 RETURNING id`,[credentialId,p.workspace,id]);
      if (!result.rowCount) denied();
      await client.query('COMMIT');
      return {revoked:true};
    } catch (error) {
      await client.query('ROLLBACK'); throw error;
    } finally { client.release(); }
  }

  async function publish(workspace,id,bearer,input) {
    requireId(workspace); requireId(id);
    if (typeof bearer!=='string' || !tokenPattern.test(bearer)) denied();
    if (!input || Object.keys(input).some(key=>!['manifest','files','expectedVersion','idempotencyKey'].includes(key)) ||
        !uuid(input.idempotencyKey) || !Number.isSafeInteger(input.expectedVersion) || input.expectedVersion<1) invalid();
    const tokenHash=hash(bearer);
    const find=async(db,lock=false)=>(await db.query(`SELECT id,user_id,session_id,role,audience
      FROM hambaft_workers.project_publish_credentials WHERE token_hash=$1 AND workspace_id=$2 AND project_id=$3
      AND revoked_at IS NULL AND expires_at>now()`+(lock ? ' FOR SHARE' : ''),[tokenHash,workspace,id])).rows[0];
    const credential=await find(pool);
    if (!credential) denied();
    const p={workspace,user:credential.user_id,session:credential.session_id,role:credential.role,audience:credential.audience};
    async function authorize(client) {
      await policy.requireEnabled(p,client);
      // Match the lock order used by credential revocation and project management.
      await requireManager(p,id,client,true);
      const current=await find(client,true);
      if (!current || current.id!==credential.id) denied();
    }
    await auth.workspace(p);
    await policy.requireEnabled(p);
    await requireManager(p,id);
    return projects.publish(p,input,id,{
      credentialId:credential.id,
      revalidate:()=>auth.workspace(p),
      authorize,
    });
  }

  return {list,create,revoke,publish};
}
