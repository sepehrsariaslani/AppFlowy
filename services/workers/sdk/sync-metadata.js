// Row metadata uses the editor's emoji and file-cover representations.
const record=value=>value!==null && typeof value==='object' && !Array.isArray(value);
const emoji=new Intl.Segmenter('en',{granularity:'grapheme'});
const validEmoji=value=>typeof value==='string' && value.length>0 && value.length<=32 &&
  [...emoji.segment(value)].length===1 && /[\p{Extended_Pictographic}\p{Regional_Indicator}\u20e3]/u.test(value);
const httpsUrl=value=>{
  if (typeof value!=='string' || value.length>2048) return false;
  try {const url=new URL(value);return url.protocol==='https:' && !url.username && !url.password;} catch {return false;}
};

export function syncMetadata(input) {
  const result={};
  if (Object.hasOwn(input,'icon')) {
    const icon=input.icon;
    if (icon===null) result.icon=null;
    else {
      if (!record(icon)) throw new TypeError('invalid_sync_metadata');
      if (icon.type==='emoji' && Object.keys(icon).every(key=>['type','value'].includes(key)) && validEmoji(icon.value))
        result.icon={type:'emoji',value:icon.value};
      else if (icon.type==='image' && Object.keys(icon).every(key=>['type','url'].includes(key)) && httpsUrl(icon.url))
        result.icon={type:'image',url:icon.url};
      else if (icon.type==='icon' && Object.keys(icon).every(key=>['type','value','color'].includes(key)) &&
          typeof icon.value==='string' && /^[a-z_]+\/[a-z0-9-]+$/.test(icon.value) &&
          (icon.color===undefined || typeof icon.color==='string' && /^#[a-f0-9]{6}$/i.test(icon.color)))
        result.icon={type:'icon',value:icon.value,...(icon.color===undefined ? {} : {color:icon.color})};
      else throw new TypeError('invalid_sync_metadata');
    }
  }
  if (Object.hasOwn(input,'cover')) {
    const cover=input.cover;
    if (cover===null) result.cover=null;
    else {
      if (!record(cover) || Object.keys(cover).some(key=>!['type','url','position'].includes(key)) ||
          cover.type!=='image' || !httpsUrl(cover.url) ||
          cover.position!==undefined && (typeof cover.position!=='number' || !Number.isFinite(cover.position) ||
            cover.position<0 || cover.position>1)) throw new TypeError('invalid_sync_metadata');
      result.cover={type:'image',url:cover.url,...(cover.position===undefined ? {} : {position:cover.position})};
    }
  }
  return result;
}
