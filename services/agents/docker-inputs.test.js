import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('the agent image copies every transitive local agent module',async()=>{
  const dockerfile=await readFile(new URL('./Dockerfile',import.meta.url),'utf8');
  const copied=new Set(Array.from(dockerfile.matchAll(/services\/agents\/([\w.-]+\.js)/g),m=>m[1]));
  const seen=new Set(), pending=['server.js','migrate.js'];
  while (pending.length) {
    const name=pending.pop();
    if (seen.has(name)) continue;
    seen.add(name);
    assert.ok(copied.has(name),name+' must be copied into the agent image');
    const source=await readFile(new URL('./'+name,import.meta.url),'utf8');
    for (const match of source.matchAll(/(?:from\s*|import\s*\(?\s*)['"]\.\/([\w.-]+\.js)['"]/g)) pending.push(match[1]);
  }
  assert.match(dockerfile,/COPY services\/workers\/sdk\/contract\.js/);
  assert.match(dockerfile,/COPY services\/workers\/sdk\/tool-schema\.js/);
});
