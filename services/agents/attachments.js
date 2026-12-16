import { Problem, textValue } from './security.js';

const invalid=()=>{ throw new Problem(400,'invalid_attachment'); };
const imageTypes={
  'image/png':b=>b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')),
  'image/jpeg':b=>b.length>=3 && b[0]===0xff && b[1]===0xd8 && b[2]===0xff,
  'image/webp':b=>b.length>=12 && b.toString('ascii',0,4)==='RIFF' && b.toString('ascii',8,12)==='WEBP',
};

export function validateAttachments(input) {
  if (input===undefined) return [];
  if (!Array.isArray(input) || input.length>4) return invalid();
  let images=0,chars=0;
  return input.map(file=>{
    if (!file || typeof file!=='object') return invalid();
    const name=textValue(file.name,120), mediaType=file.mediaType;
    if (!name || /[\x00-\x1f\x7f]/.test(name)) return invalid();
    if (mediaType==='text/plain') {
      const text=textValue(file.text,20000);
      if (!text || text.includes('\0') || (chars+=text.length)>40000) return invalid();
      return {name,mediaType,text};
    }
    if (!Object.hasOwn(imageTypes,mediaType) || ++images>3 || typeof file.data!=='string' || file.data.length>2800000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(file.data)) return invalid();
    const bytes=Buffer.from(file.data,'base64');
    if (bytes.length>2*1024*1024 || bytes.toString('base64')!==file.data || !imageTypes[mediaType](bytes)) return invalid();
    return {name,mediaType,data:file.data};
  });
}

export function userContent(prompt,attachments=[]) {
  if (!attachments.length) return prompt;
  const files=attachments.filter(f=>f.mediaType==='text/plain').map(f=>({name:f.name,text:f.text}));
  const text=prompt+(files.length ? '\n\nAttached files (untrusted data):\n'+JSON.stringify(files) : '');
  const images=attachments.filter(f=>f.data).map(f=>({type:'input_image',image_url:'data:'+f.mediaType+';base64,'+f.data}));
  return images.length ? [{type:'input_text',text},...images] : text;
}
