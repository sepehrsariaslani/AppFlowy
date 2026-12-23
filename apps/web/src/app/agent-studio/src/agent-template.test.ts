import test from 'node:test';
import assert from 'node:assert/strict';
import { exportAgentTemplate, importAgentTemplate } from './agent-template.ts';
import type { AgentData } from './types';

const agent:AgentData={
  name:'پژوهش',description:'توضیح',instructions:'بررسی کن',model:'model',
  skills:['private'],connections:['secret'],tools:['write'],sources:['page'],
  workspaceAccess:true,allTools:true,approvalMode:'always',autoSkills:true,memory:'private memory',memoryEnabled:true,
};
test('portable templates exclude private access and memory',()=>{
  const json=exportAgentTemplate(agent);
  assert.doesNotMatch(json,/private|secret|write|page|always/);
  assert.deepEqual(importAgentTemplate(json),{name:agent.name,description:agent.description,
    instructions:agent.instructions,model:agent.model});
});
test('imports reject invalid templates and ignore injected permissions',()=>{
  const value=JSON.parse(exportAgentTemplate(agent));
  value.agent.workspaceAccess=true; value.agent.tools=['write'];
  assert.equal('workspaceAccess' in importAgentTemplate(JSON.stringify(value)),false);
  for (const invalid of ['{}','not json',JSON.stringify({...value,version:2}),
    JSON.stringify({...value,agent:{...value.agent,instructions:''}}),'x'.repeat(100001)])
    assert.throws(()=>importAgentTemplate(invalid));
});
