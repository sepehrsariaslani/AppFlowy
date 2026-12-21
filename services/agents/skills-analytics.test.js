import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSkillsAnalytics, reportRange } from './skills-analytics.js';
import { Problem } from './security.js';

const principal = { workspace:'12345678-1234-4234-8234-123456789abc', user:'user-id' };

test('validates a bounded inclusive report range and defaults to the last 30 days', () => {
  assert.deepEqual(reportRange(undefined,undefined,new Date('2026-12-21T12:00:00Z')),
    { from:'2026-11-22', to:'2026-12-21' });
  assert.deepEqual(reportRange('2026-12-01','2026-12-21'),{ from:'2026-12-01', to:'2026-12-21' });
  for (const [from,to] of [['2026-02-30','2026-03-01'],['2026-12-02','2026-12-01'],['2025-12-20','2026-12-21']])
    assert.throws(() => reportRange(from,to), error => error instanceof Problem && error.code === 'invalid_date_range');
});

test('returns workspace-scoped skill usage only to the workspace owner', async () => {
  const calls=[];
  const pool={ query:async(sql,params)=>{
    calls.push({sql,params});
    return { rows:[{kind:'custom',skill_id:'skill-id',version:'2',uses:3,completed:2,failed:1,last_used_at:'2026-12-21T10:00:00.000Z'}] };
  } };
  const auth={
    token:async()=> 'scoped-token',
    cloud:async(path,token)=>{
      assert.equal(path,'/api/workspace?include_role=true');
      assert.equal(token,'scoped-token');
      return [{workspace_id:principal.workspace,role:'Owner'}];
    },
  };
  const analytics=makeSkillsAnalytics({pool,auth});
  const report=await analytics.report(principal,{from:'2026-12-01',to:'2026-12-21'});

  assert.equal(calls.length,1);
  assert.deepEqual(calls[0].params,[principal.workspace,'2026-12-01','2026-12-21']);
  assert.equal(calls[0].sql.includes('workspace_id=$1'),true);
  assert.deepEqual(report.range,{from:'2026-12-01',to:'2026-12-21'});
  assert.deepEqual(report.totals,{skills:1,uses:3,completed:2,failed:1});
  assert.deepEqual(report.skills,[{kind:'custom',id:'skill-id',version:'2',uses:3,completed:2,failed:1,
    lastUsedAt:'2026-12-21T10:00:00.000Z'}]);

  auth.cloud=async()=>[{workspace_id:principal.workspace,role:'Member'}];
  await assert.rejects(analytics.report(principal,{}),error=>error instanceof Problem && error.status===403);
  assert.equal(calls.length,1);
});
