import test from 'node:test';
import assert from 'node:assert/strict';
import { workerFrameDocument, validWorkerCall } from '../../../apps/web/src/components/workers/worker-frame.ts';

test('iframe escapes script terminators and forbids direct connections',()=>{
  const html=workerFrameDocument('const x="</ScRiPt><script>";');
  assert.match(html,/connect-src 'none'/);
  assert.ok(html.includes('<\\/script'));
  assert.ok(!html.includes('</ScRiPt><script>'));
});
test('only bounded database calls cross the frame bridge',()=>{
  assert.equal(validWorkerCall({type:'call',id:1,method:'database.query',args:{binding:'source'}}),true);
  assert.equal(validWorkerCall({type:'call',id:1,method:'secret.get',args:{}}),false);
  assert.equal(validWorkerCall({type:'call',id:1,method:'database.query',args:{x:'x'.repeat(70000)}}),false);
  assert.equal(validWorkerCall({type:'call',id:NaN,method:'database.query',args:{}}),false);
});
