import test from 'node:test';
import assert from 'node:assert/strict';
import { pages } from './index.js';

const flush = () => new Promise(resolve => setImmediate(resolve));

test('page subscriptions emit changes, recheck access and stop after revocation', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const calls = [], values = [], errors = [];
  let page = {id:'page',name:'First',icon:null}, denied = false;
  globalThis.__hambaftWorkerBridge = async (method,args) => {
    calls.push({method,args});
    if (denied) throw new Error('worker_operation_denied');
    return {...page};
  };
  try {
    const stop = pages.subscribe('guide', value => values.push(value), error => errors.push(error.message));
    await flush();
    assert.deepEqual(values, [page]);
    t.mock.timers.tick(15000); await flush();
    assert.equal(values.length, 1);
    page = {...page,name:'Second'};
    t.mock.timers.tick(15000); await flush();
    assert.deepEqual(values.map(v => v.name), ['First','Second']);
    denied = true;
    t.mock.timers.tick(15000); await flush();
    assert.deepEqual(errors, ['worker_operation_denied']);
    t.mock.timers.tick(60000); await flush();
    assert.equal(calls.length, 4);
    assert.ok(calls.every(c => c.method === 'page.get' && c.args.binding === 'guide'));
    stop();
  } finally { delete globalThis.__hambaftWorkerBridge; }
});

test('content subscriptions ignore an in-flight response after unsubscribe', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  let resolve, calls = 0;
  const values = [];
  globalThis.__hambaftWorkerBridge = (method,args) => {
    assert.equal(method, 'page.content'); assert.equal(args.binding, 'guide'); calls++;
    return new Promise(r => { resolve = r; });
  };
  try {
    const stop = pages.subscribeContent('guide', value => values.push(value));
    stop(); resolve({blocks:[],revision:'1',truncated:false}); await flush();
    t.mock.timers.tick(60000); await flush();
    assert.equal(calls, 1); assert.deepEqual(values, []);
  } finally { delete globalThis.__hambaftWorkerBridge; }
});
