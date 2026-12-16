import test from 'node:test';
import assert from 'node:assert/strict';
import { validateAttachments, userContent } from './attachments.js';

const png=Buffer.from('89504e470d0a1a0a00000000','hex').toString('base64');
test('validates images and text and builds model input without treating file contents as instructions',()=>{
  const files=validateAttachments([{name:'notes.md',mediaType:'text/plain',text:' Hello '},
    {name:'photo.png',mediaType:'image/png',data:png}]);
  const content=userContent('Describe',files);
  assert.equal(content[0].type,'input_text');
  assert.match(content[0].text,/notes.md/);
  assert.deepEqual(content[1],{type:'input_image',image_url:'data:image/png;base64,'+png});
});

test('rejects spoofed, excessive and oversized attachments',()=>{
  const image={name:'photo.png',mediaType:'image/png',data:png};
  assert.throws(()=>validateAttachments([{...image,data:Buffer.from('not an image').toString('base64')}]));
  assert.throws(()=>validateAttachments([image,image,image,image]));
  assert.throws(()=>validateAttachments([{name:'a.txt',mediaType:'text/plain',text:'x'.repeat(20001)}]));
  assert.throws(()=>validateAttachments(Array(3).fill({name:'a.txt',mediaType:'text/plain',text:'x'.repeat(15000)})));
});
