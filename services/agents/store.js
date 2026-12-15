import { randomUUID } from 'node:crypto';
import { Problem, requireId, validateObject } from './security.js';

export class Store {
  constructor(pool) { this.pool = pool; }
  async activeChatgpt(p) {
    const row=(await this.pool.query(`SELECT o.id FROM hambaft_agents.objects o
      LEFT JOIN hambaft_agents.chatgpt_active a ON a.workspace_id=o.workspace_id AND a.owner_id=o.owner_id
      WHERE o.workspace_id=$1 AND o.owner_id=$2 AND o.kind='connection' AND o.data->>'provider'='chatgpt'
      ORDER BY (o.id=a.connection_id) DESC NULLS LAST,o.updated_at DESC LIMIT 1`,[p.workspace,p.user])).rows[0];
    return row?.id ?? null;
  }
  async selectChatgpt(p,id) {
    const connection=await this.get(p,'connection',id);
    if (connection.data.provider!=='chatgpt') throw new Problem(400,'invalid_connection');
    await this.pool.query(`INSERT INTO hambaft_agents.chatgpt_active(workspace_id,owner_id,connection_id)
      VALUES($1,$2,$3) ON CONFLICT(workspace_id,owner_id) DO UPDATE SET connection_id=excluded.connection_id`,
      [p.workspace,p.user,id]);
  }
  async list(p, kind) {
    return (await this.pool.query('SELECT id,version,data,created_at,updated_at FROM hambaft_agents.objects WHERE workspace_id=$1 AND owner_id=$2 AND kind=$3 ORDER BY updated_at DESC LIMIT 200', [p.workspace,p.user,kind])).rows;
  }
  async get(p, kind, id) {
    requireId(id);
    const row = (await this.pool.query('SELECT id,version,data,created_at,updated_at FROM hambaft_agents.objects WHERE workspace_id=$1 AND owner_id=$2 AND kind=$3 AND id=$4', [p.workspace,p.user,kind,id])).rows[0];
    if (!row) throw new Problem(404,'not_found');
    return row;
  }
  async save(p, kind, input, id, version) {
    const data = validateObject(kind,input);
    if (!id) {
      return (await this.pool.query('INSERT INTO hambaft_agents.objects(id,workspace_id,owner_id,kind,data) VALUES($1,$2,$3,$4,$5) RETURNING id,version,data,created_at,updated_at', [randomUUID(),p.workspace,p.user,kind,data])).rows[0];
    }
    requireId(id);
    const row = (await this.pool.query('UPDATE hambaft_agents.objects SET data=$1,version=version+1,updated_at=now() WHERE id=$2 AND workspace_id=$3 AND owner_id=$4 AND kind=$5 AND version=$6 RETURNING id,version,data,created_at,updated_at', [data,id,p.workspace,p.user,kind,version])).rows[0];
    if (!row) throw new Problem(409,'version_conflict');
    return row;
  }
  async remove(p, kind, id) {
    requireId(id);
    const result = await this.pool.query('DELETE FROM hambaft_agents.objects WHERE id=$1 AND workspace_id=$2 AND owner_id=$3 AND kind=$4', [id,p.workspace,p.user,kind]);
    if (!result.rowCount) throw new Problem(404,'not_found');
  }
  async createRun(p, { chatId, agentId, prompt, model, effort, triggerId, occurrence }) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      if (triggerId) {
        const inserted = await client.query('INSERT INTO hambaft_agents.firings VALUES($1,$2) ON CONFLICT DO NOTHING', [triggerId,occurrence]);
        if (!inserted.rowCount) { await client.query('ROLLBACK'); return null; }
      }
      const id = randomUUID();
      const data = { principal: p, prompt, model, ...(effort ? { effort } : {}), history: [], steps: 0, triggerId: triggerId ?? null };
      await client.query("INSERT INTO hambaft_agents.runs(id,workspace_id,owner_id,chat_id,agent_id,status,data) VALUES($1,$2,$3,$4,$5,'queued',$6)", [id,p.workspace,p.user,chatId,agentId ?? null,data]);
      await client.query('INSERT INTO hambaft_agents.events(run_id,data) VALUES($1,$2)', [id,{type:'user',text:prompt}]);
      await client.query('COMMIT');
      return {id,status:'queued'};
    } catch (e) {
      await client.query('ROLLBACK');
      if (e.code === '23505') throw new Problem(409,'chat_busy');
      throw e;
    } finally { client.release(); }
  }
  async run(p,id) {
    requireId(id);
    const r = (await this.pool.query('SELECT * FROM hambaft_agents.runs WHERE id=$1 AND workspace_id=$2 AND owner_id=$3',[id,p.workspace,p.user])).rows[0];
    if (!r) throw new Problem(404,'not_found');
    return r;
  }
  async runs(p,chatId) {
    if (chatId) requireId(chatId);
    return (await this.pool.query("SELECT id,chat_id,agent_id,status,created_at,updated_at,data->>'prompt' AS prompt FROM hambaft_agents.runs WHERE workspace_id=$1 AND owner_id=$2 AND ($3::uuid IS NULL OR chat_id=$3) ORDER BY created_at DESC LIMIT 200",[p.workspace,p.user,chatId ?? null])).rows;
  }
  async events(p,id,after) {
    await this.run(p,id);
    if (!/^\d{1,18}$/.test(String(after))) throw new Problem(400,'invalid_cursor');
    return (await this.pool.query('SELECT seq,data FROM hambaft_agents.events WHERE run_id=$1 AND seq>$2 ORDER BY seq LIMIT 500',[id,after])).rows;
  }
  async event(id,data) { await this.pool.query('INSERT INTO hambaft_agents.events(run_id,data) VALUES($1,$2)',[id,data]); }
  async transition(id,from,to,data) {
    return (await this.pool.query("UPDATE hambaft_agents.runs SET status=$1,data=$2,updated_at=now(),lease_until=CASE WHEN $1='running' THEN now()+interval '10 minutes' ELSE NULL END WHERE id=$3 AND status=ANY($4::text[]) RETURNING id",[to,data,id,from])).rowCount > 0;
  }
  async claim() {
    // A lost worker may have made an external change. Never replay it automatically.
    await this.pool.query("UPDATE hambaft_agents.runs SET status='uncertain',updated_at=now() WHERE status='running' AND lease_until<now()");
    return (await this.pool.query("UPDATE hambaft_agents.runs SET status='running',lease_until=now()+interval '10 minutes',updated_at=now() WHERE id=(SELECT id FROM hambaft_agents.runs WHERE status='queued' ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *")).rows[0];
  }
  async active(id) {
    return (await this.pool.query("SELECT 1 FROM hambaft_agents.runs WHERE id=$1 AND status='running'",[id])).rowCount > 0;
  }
  async requestCount(p) {
    return Number((await this.pool.query("SELECT count(*) AS n FROM hambaft_agents.events e JOIN hambaft_agents.runs r ON r.id=e.run_id WHERE r.workspace_id=$1 AND r.owner_id=$2 AND e.data->>'type'='request' AND e.created_at>=date_trunc('day',now() AT TIME ZONE 'Asia/Tehran') AT TIME ZONE 'Asia/Tehran'",[p.workspace,p.user])).rows[0].n);
  }
  async oauthPut(stateHash,data) {
    await this.pool.query("DELETE FROM hambaft_agents.oauth WHERE expires_at<now()");
    await this.pool.query("INSERT INTO hambaft_agents.oauth VALUES($1,$2,now()+interval '10 minutes')",[stateHash,JSON.stringify(data)]);
  }
  async oauthTake(stateHash) {
    return (await this.pool.query('DELETE FROM hambaft_agents.oauth WHERE state_hash=$1 AND expires_at>now() RETURNING data',[stateHash])).rows[0]?.data;
  }
}
