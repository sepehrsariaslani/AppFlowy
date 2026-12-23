import test from 'node:test';
import assert from 'node:assert/strict';
import { deleteSkill, deleteSkillView, listSkills, saveSkillView, skillOptions } from './skill-library.js';
import { validateObject } from './security.js';

test('skill categories are bounded and preserved with legacy skill data',()=>{
  assert.equal(validateObject('skill',{name:'Skill'}).category,undefined);
  assert.equal(validateObject('skill',{name:'Skill',category:'  تحقیق  '}).category,'تحقیق');
  assert.throws(()=>validateObject('skill',{name:'Skill',category:'x'.repeat(81)}),{code:'invalid_text'});
});
test('invalid view settings, sort, pagination and versions fail before querying',async()=>{
  const pool={query:()=>{throw new Error('unexpected query');}};
  const p={workspace:'workspace',user:'user'};
  const valid={name:'View',layout:'table',sort:'name',direction:'asc',category:''};
  for (const patch of [{layout:'unknown'},{sort:'constructor'},{sort:['name']},{direction:'other'},{name:''},{category:'x'.repeat(81)}])
    await assert.rejects(saveSkillView(pool,p,{...valid,...patch}),{status:400});
  await assert.rejects(saveSkillView(pool,p,valid,'invalid'),{status:400});
  await assert.rejects(deleteSkillView(pool,p,'invalid',{version:0}),{status:400});
  await assert.rejects(deleteSkill(pool,p,'invalid',{version:0}),{status:400});
  await assert.rejects(listSkills(pool,p,{sort:'constructor'}),{status:400});
  await assert.rejects(listSkills(pool,p,{offset:'-1'}),{status:400});
  await assert.rejects(skillOptions(pool,p,'NaN'),{status:400});
});
