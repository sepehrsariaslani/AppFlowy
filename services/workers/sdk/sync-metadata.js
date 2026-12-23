// Row metadata uses the editor's emoji and file-cover representations.
const record=value=>value!==null && typeof value==='object' && !Array.isArray(value);
const emoji=new Intl.Segmenter('en',{granularity:'grapheme'});
const validEmoji=value=>typeof value==='string' && value.length>0 && value.length<=32 &&
  [...emoji.segment(value)].length===1 && /[\p{Extended_Pictographic}\p{Regional_Indicator}\u20e3]/u.test(value);

export function syncMetadata(input) {
  const result={};
  if (Object.hasOwn(input,'icon')) {
    const icon=input.icon;
    if (icon!==null && (!record(icon) || Object.keys(icon).some(key=>!['type','value'].includes(key)) ||
        icon.type!=='emoji' || !validEmoji(icon.value))) throw new TypeError('invalid_sync_metadata');
    result.icon=icon===null ? null : {type:'emoji',value:icon.value};
  }
  if (Object.hasOwn(input,'cover')) {
    const cover=input.cover;
    if (cover===null) result.cover=null;
    else {
      if (!record(cover) || Object.keys(cover).some(key=>!['type','url','position'].includes(key)) ||
          cover.type!=='image' || typeof cover.url!=='string' || cover.url.length>2048 ||
          cover.position!==undefined && (typeof cover.position!=='number' || !Number.isFinite(cover.position) ||
            cover.position<0 || cover.position>1)) throw new TypeError('invalid_sync_metadata');
      let url;
      try {url=new URL(cover.url);} catch {throw new TypeError('invalid_sync_metadata');}
      if (url.protocol!=='https:' || url.username || url.password) throw new TypeError('invalid_sync_metadata');
      result.cover={type:'image',url:cover.url,...(cover.position===undefined ? {} : {position:cover.position})};
    }
  }
  return result;
}
