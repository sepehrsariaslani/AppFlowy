import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { workflowInput, workflowOrder, workflowPrevious, workflowPrompt } from './agent-workflow-policy.js';

function fixture() {
  const [start,agent,condition,yes,no,output]=Array.from({length:6},randomUUID);
  const node=(id,kind,extra={})=>({id,kind,x:0,y:0,label:'',...extra});
  const edge=(from,to,port='next')=>({from,to,port});
  return {start,agent,condition,yes,no,output,data:{name:'Branch',interval:15,scheduleInput:'Task',nodes:[
    node(start,'start'),node(agent,'agent',{agentId:randomUUID(),prompt:'{previous}'}),
    node(condition,'condition',{contains:'yes'}),node(yes,'output'),node(no,'output'),node(output,'output')],edges:[
    edge(start,agent),edge(agent,condition),edge(condition,yes,'yes'),edge(condition,no,'no'),edge(agent,output)]}};
}
test('validates branches, normalizes ids and orders dependencies',()=>{
  const f=fixture(), graph=workflowInput(f.data);
  assert.equal(graph.interval,15);
  const order=workflowOrder(graph).map(n=>n.id);
  assert.ok(order.indexOf(f.start)<order.indexOf(f.agent));
  assert.ok(order.indexOf(f.condition)<order.indexOf(f.yes));
  const upper=structuredClone(f.data);
  upper.nodes[0].id=upper.nodes[0].id.toUpperCase();
  assert.equal(workflowInput(upper).nodes[0].id,f.start);
});
test('rejects cycles, missing branches, duplicate edges, and unconfigured schedules',()=>{
  const f=fixture();
  for (const change of [
    d=>d.edges.push({from:f.agent,to:f.agent,port:'next'}),
    d=>{d.nodes.find(n=>n.id===f.output).kind='agent';d.nodes.find(n=>n.id===f.output).agentId=randomUUID();
      d.nodes.find(n=>n.id===f.output).prompt='x';d.edges.push({from:f.output,to:f.agent,port:'next'});},
    d=>d.edges.splice(2,1), d=>d.edges.push(d.edges[0]), d=>{d.scheduleInput='';},
    d=>{d.nodes[0].x=-1;},
  ]) {
    const data=structuredClone(f.data);change(data);
    assert.throws(()=>workflowInput(data));
  }
});
test('joins only active paths and waits for unfinished parents',()=>{
  const edges=[{from:'a',to:'c',port:'yes'},{from:'b',to:'c',port:'next'}];
  assert.equal(workflowPrevious('c',edges,{a:{status:'done',port:'no',value:'ignored'}}),null);
  assert.deepEqual(workflowPrevious('c',edges,{a:{status:'done',port:'no'},b:{status:'done',value:'result'}}),
    {active:true,value:'result'});
  assert.deepEqual(workflowPrevious('c',edges,{a:{status:'done',port:'no'},b:{status:'skipped'}}),{active:false,value:''});
});
test('expands templates without interpreting replacement text and rejects oversized prompts',()=>{
  assert.equal(workflowPrompt('{input} / {previous}','$&','{input}'),'$& / {input}');
  assert.throws(()=>workflowPrompt('{previous}','','x'.repeat(12001)),{code:'workflow_prompt_limit'});
});
