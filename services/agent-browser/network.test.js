import test from 'node:test';
import assert from 'node:assert/strict';
import { originOf, publicAddress, requestPublic, resolvePublic } from './network.js';

test('only public addresses and explicit HTTPS origins are allowed',async()=>{
  for (const address of ['127.0.0.1','10.0.0.1','169.254.169.254','192.168.1.1','::1','::ffff:127.0.0.1','fc00::1','0.0.0.0'])
    assert.equal(publicAddress(address),false,address);
  assert.equal(publicAddress('8.8.8.8'),true);
  assert.equal((await resolvePublic('example.com',async()=>[
    {address:'2606:4700:4700::1111',family:6},{address:'8.8.8.8',family:4}
  ])).address,'8.8.8.8');
  assert.equal(originOf('https://example.com/a'),'https://example.com');
  await assert.rejects(resolvePublic('example.com',async()=>[{address:'8.8.8.8',family:4},{address:'127.0.0.1',family:4}]));
  await assert.rejects(requestPublic({url:'https://other.example/a',method:'GET'},['https://example.com']));
  await assert.rejects(requestPublic({url:'https://example.com/a',method:'CONNECT'},['https://example.com']));
});
