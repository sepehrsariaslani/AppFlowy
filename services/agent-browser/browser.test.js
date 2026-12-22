import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const executable=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
test('browser separates manual session state from agent snapshots', {skip:!executable,timeout:60000},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'hambaft-browser-test-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const shell=join(dir,'chromium_headless_shell-1194','chrome-linux');
  await mkdir(shell,{recursive:true}); await symlink(executable,join(shell,'headless_shell'));
  function launch() {
    const child=spawn(process.execPath,[new URL('./browser.js',import.meta.url).pathname],
      {env:{...process.env,PLAYWRIGHT_BROWSERS_PATH:dir},stdio:['pipe','pipe','pipe']});
    t.after(()=>{ if (child.exitCode===null) child.kill('SIGKILL'); });
    const waiting=[];
    const send=value=>child.stdin.write(JSON.stringify(value)+'\n');
    createInterface({input:child.stdout}).on('line',line=>{
      const msg=JSON.parse(line);
      if (msg.type==='request') {
        const html='<html><body><h1>Account</h1><input type="password"><button>Continue</button><p>private-cookie-value manual-secret</p></body></html>';
        send({type:'network',id:msg.id,result:{status:200,headers:{'content-type':'text/html','set-cookie':'session=private-cookie-value; Path=/; Secure; HttpOnly'},
          body:Buffer.from(html).toString('base64')}});
      } else {
        const next=waiting.shift();
        if (next) msg.type==='failure' ? next.reject(new Error('browser_failed')) : next.resolve(msg);
      }
    });
    child.stderr.resume();
    child.on('exit',()=>{ for (const w of waiting.splice(0)) w.reject(new Error('browser_exited')); });
    return {call:value=>new Promise((resolve,reject)=>{waiting.push({resolve,reject});send(value);}),stop:()=>new Promise(resolve=>{ if (child.exitCode!==null) return resolve(); child.once('exit',resolve); child.stdin.end(); })};
  }
  const login=launch();
  await login.call({type:'init',mode:'login',site:'https://example.com',origins:['https://example.com']});
  assert.match((await login.call({type:'frame',id:1})).result.frame,/^data:image\/png;base64,/);
  await login.call({type:'input',id:6,typeOf:'text',text:'manual-secret'});
  const state=(await login.call({type:'state',id:2})).result;
  assert.equal(state.cookies[0].value,'private-cookie-value');
  assert.deepEqual(state.redactions,['manual-secret']);
  await login.stop();
  const agent=launch();
  await agent.call({type:'init',mode:'agent',site:'https://example.com',origins:['https://example.com'],state});
  const result=(await agent.call({type:'action',id:3,action:'read',target:'',text:''})).result;
  assert.match(result.text,/Account/);
  assert.ok(!JSON.stringify(result).includes('private-cookie-value'));
  assert.ok(!JSON.stringify(result).includes('manual-secret'));
  assert.ok(!result.targets.some(x=>x.label.toLowerCase().includes('password')));
  await assert.rejects(agent.call({type:'state',id:4}));
  await assert.rejects(agent.call({type:'frame',id:5}));
  await agent.stop();
});
