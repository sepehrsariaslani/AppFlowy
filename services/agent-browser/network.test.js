import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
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

test('tries another pinned address only before TLS completes',async()=>{
  const resolve=async()=>[{address:'8.8.8.8',family:4},{address:'1.1.1.1',family:4}];
  const attempts=[];
  const request=(_url,options,respond)=>{
    const req=new EventEmitter(), socket=new EventEmitter();
    req.end=()=>queueMicrotask(()=>{
      req.emit('socket',socket);
      options.lookup('',{},(_error,address)=>attempts.push(address));
      if (attempts.length===1) req.emit('error',Object.assign(new Error('unreachable'),{code:'ETIMEDOUT'}));
      else {
        socket.emit('secureConnect');
        const res=new EventEmitter(); res.statusCode=200; res.headers={}; respond(res);
        res.emit('data',Buffer.from('ok')); res.emit('end');
      }
    });
    return req;
  };
  const input={url:'https://example.com/',method:'POST'};
  assert.equal((await requestPublic(input,['https://example.com'],{resolve,request})).status,200);
  assert.deepEqual(attempts,['8.8.8.8','1.1.1.1']);
  let count=0;
  await assert.rejects(requestPublic(input,['https://example.com'],{resolve,request:()=>{
    count++; const req=new EventEmitter(), socket=new EventEmitter();
    req.end=()=>queueMicrotask(()=>{ req.emit('socket',socket); socket.emit('secureConnect');
      req.emit('error',Object.assign(new Error('reset'),{code:'ECONNRESET'})); });
    return req;
  }}),/reset/);
  assert.equal(count,1);
});
