// Local, read-only first look at a newly arrived file.
// It reads a bounded prefix (or text inside OOXML) so Lux can recognise the
// real format and say something about the content. Nothing is uploaded,
// modified, executed, or moved. Opening the file is a separate, explicit click.
const fs=require('node:fs')
const path=require('node:path')
const zlib=require('node:zlib')
const PREFIX=262144
const OOXML_MAX=40*1024*1024
const XML_MAX=6*1024*1024
const TEXT={txt:'text',text:'text',log:'text',ini:'text',cfg:'text',conf:'text',yaml:'text',yml:'text',toml:'text',properties:'text',rst:'text',srt:'text',md:'markdown',markdown:'markdown',mdx:'markdown',json:'json',jsonc:'json',csv:'csv',tsv:'csv',html:'html',htm:'html',xml:'xml',css:'code',scss:'code',less:'code',js:'code',mjs:'code',cjs:'code',jsx:'code',ts:'code',tsx:'code',py:'code',java:'code',c:'code',h:'code',cc:'code',cpp:'code',hpp:'code',cs:'code',go:'code',rs:'code',rb:'code',php:'code',swift:'code',kt:'code',kts:'code',lua:'code',r:'code',m:'code',sql:'code',sh:'code',zsh:'code',vue:'code',svelte:'code'}
const BIN={pdf:'pdf',doc:'word',docx:'word',docm:'executable',dotx:'word',dotm:'executable',odt:'word',rtf:'word',xls:'excel',xlsx:'excel',xlsm:'executable',xlsb:'executable',xltm:'executable',ods:'excel',csv:'csv',tsv:'csv',ppt:'powerpoint',pptx:'powerpoint',pptm:'executable',potx:'powerpoint',potm:'executable',odp:'powerpoint',png:'image',jpg:'image',jpeg:'image',gif:'image',webp:'image',bmp:'image',tif:'image',tiff:'image',ico:'image',avif:'image',heic:'image',heif:'image',svg:'image',mp3:'audio',wav:'audio',ogg:'audio',flac:'audio',m4a:'audio',aac:'audio',wma:'audio',opus:'audio',mp4:'video',mkv:'video',mov:'video',avi:'video',webm:'video',wmv:'video',flv:'video',zip:'archive',rar:'archive','7z':'archive',tar:'archive',gz:'archive',bz2:'archive',xz:'archive',iso:'archive',exe:'executable',msi:'executable',msp:'executable',mst:'executable',com:'executable',scr:'executable',pif:'executable',dll:'executable',sys:'executable',cpl:'executable',msc:'executable',bat:'executable',cmd:'executable',ps1:'executable',psm1:'executable',psd1:'executable',vbs:'executable',vbe:'executable',wsf:'executable',wsh:'executable',jse:'executable',hta:'executable',reg:'executable',url:'executable',scf:'executable',lnk:'executable',jar:'executable',pyw:'executable',vxd:'executable'}
const KIND_ZH={pdf:'PDF 文档',word:'Word 文档',excel:'Excel 工作簿',powerpoint:'PowerPoint 演示文稿',text:'纯文本',markdown:'Markdown 笔记',json:'JSON 数据',csv:'CSV 表格',html:'HTML 网页',xml:'XML 文档',code:'源代码',image:'图片',audio:'音频',video:'视频',archive:'压缩包',executable:'可执行文件',unknown:'未知文件',empty:'空文件'}
const KIND_EN={pdf:'a PDF document',word:'a Word document',excel:'an Excel workbook',powerpoint:'a PowerPoint presentation',text:'plain text',markdown:'a Markdown note',json:'JSON data',csv:'a CSV table',html:'an HTML page',xml:'an XML document',code:'source code',image:'an image',audio:'audio',video:'a video',archive:'an archive',executable:'an executable',unknown:'an unknown type',empty:'an empty file'}
const OPENABLE=new Set(['pdf','word','excel','powerpoint','text','markdown','json','csv','html','xml','code','image','audio','video','archive'])
// Windows decides how to launch a file from its suffix, not from our sniffed
// type. Opening is therefore an explicit allow-list of inert documents/media,
// independent of the format shown in the preview. Scripts or active formats
// may still be read locally and described, but are never handed to ShellExecute.
const OPENABLE_EXT=new Set(['txt','text','log','ini','cfg','conf','yaml','yml','toml','properties','rst','srt','md','markdown','mdx','json','jsonc','csv','tsv','xml','pdf','doc','docx','dotx','odt','rtf','xls','xlsx','ods','ppt','pptx','odp','png','jpg','jpeg','gif','webp','bmp','tif','tiff','ico','avif','heic','heif','mp3','wav','ogg','flac','m4a','aac','wma','opus','mp4','mkv','mov','avi','webm','wmv','flv','zip','rar','7z','tar','gz','bz2','xz'])
function ext(name){return path.extname(name).slice(1).toLowerCase()}
function clean(s,max=180){
 return String(s||'').replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069\u200e\u200f]/g,' ').replace(/[ \t]+/g,' ').replace(/\n\s*\n+/g,'\n').trim().slice(0,max)
}
function flatten(s,max=100){return clean(s,max*2).replace(/\s+/g,' ').replace(/^["'“”‘’「」《》\s]+|["'“”‘’「」《》\s]+$/g,'').slice(0,max)}
function decodeEntities(s){
 return s.replace(/&#x([0-9a-f]+);/gi,(_,h)=>{try{return String.fromCodePoint(parseInt(h,16))}catch{return ''}})
  .replace(/&#(\d+);/g,(_,d)=>{try{return String.fromCodePoint(+d)}catch{return ''}})
  .replace(/&nbsp;/g,' ').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&')
}
function textFromXml(xml){return decodeEntities(String(xml).replace(/<w:tab\b[^>]*\/>/g,' ').replace(/<w:br\b[^>]*\/>/g,'\n').replace(/<\/w:p>/g,'\n').replace(/<\/(?:a:p|text:p|row|si)>/g,'\n').replace(/<[^>]+>/g,' ')).replace(/[ \t]+/g,' ').replace(/\s*\n\s*/g,'\n').trim()}
function sniff(b){
 if(b.length>=5&&b.subarray(0,5).toString('latin1')==='%PDF-')return 'pdf'
 if(b.length>=24&&b.subarray(0,8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]))&&b.subarray(12,16).toString('latin1')==='IHDR')return 'image:png'
 if(b.length>=3&&b[0]===0xff&&b[1]===0xd8&&b[2]===0xff)return 'image:jpeg'
 if(b.length>=6&&/^GIF8[79]a$/.test(b.subarray(0,6).toString('latin1')))return 'image:gif'
 if(b.length>=12&&b.subarray(0,4).toString('latin1')==='RIFF'){
  const tag=b.subarray(8,12).toString('latin1');if(tag==='WEBP')return 'image:webp';if(tag==='WAVE')return 'audio:wav';if(tag==='AVI ')return 'video:avi'
 }
 if(b.length>=34&&b[0]===0x42&&b[1]===0x4d&&b.readUInt32LE(6)===0&&[12,40,52,56,108,124].includes(b.readUInt32LE(14))){
  const dib=b.readUInt32LE(14),w=dib===12?b.readUInt16LE(18):b.readInt32LE(18),h=dib===12?b.readUInt16LE(20):b.readInt32LE(22),bpp=dib===12?b.readUInt16LE(24):b.readUInt16LE(28),off=b.readUInt32LE(10)
  if(w>0&&h!==0&&Math.abs(h)<=100000&&w<=100000&&[1,4,8,16,24,32].includes(bpp)&&off>=14+dib&&off<b.length)return 'image:bmp'
 }
 if(b.length>=4&&b.subarray(0,4).toString('latin1')==='OggS')return 'audio:ogg'
 if(b.length>=10&&b.subarray(0,3).toString('latin1')==='ID3'&&b[3]>=2&&b[3]<=4&&b[4]!==0xff&&(b[6]|b[7]|b[8]|b[9])<0x80)return 'audio:mp3'
 if(b.length>=4&&b.subarray(0,4).toString('latin1')==='fLaC')return 'audio:flac'
 if(b.length>=12&&b.subarray(4,8).toString('latin1')==='ftyp'&&b.readUInt32BE(0)>=16){
  const brand=b.subarray(8,12).toString('latin1');if(['M4A ','M4B ','F4A '].includes(brand))return 'audio:m4a';if(['avif','avis'].includes(brand))return 'image:avif';if(['heic','heix','hevc','hevx','mif1','msf1'].includes(brand))return 'image:heic';if(brand==='qt  ')return 'video:mov';return 'video:mp4'
 }
 if(b.length>=4&&b[0]===0x50&&b[1]===0x4b&&(b[2]===3||b[2]===5||b[2]===7)&&(b[3]===4||b[3]===6||b[3]===8))return 'zip'
 if(b.length>=6&&b[0]===0x37&&b[1]===0x7a&&b[2]===0xbc&&b[3]===0xaf)return 'archive:7z'
 if(b.length>=4&&b.subarray(0,4).toString('latin1')==='Rar!')return 'archive:rar'
 if(b.length>=3&&b[0]===0x1f&&b[1]===0x8b&&b[2]===0x08)return 'archive:gzip'
 if(b.length>=2&&b[0]===0x4d&&b[1]===0x5a)return 'executable:pe'
 if(b.length>=4&&b[0]===0x7f&&b[1]===0x45&&b[2]===0x4c&&b[3]===0x46)return 'executable:elf'
 if(b.length>=8&&b[0]===0xd0&&b[1]===0xcf&&b[2]===0x11&&b[3]===0xe0)return 'ole'
 return ''
}
function looksBinary(buf){
 const b=Buffer.from(buf);if(b.length>=2&&((b[0]===0xff&&b[1]===0xfe)||(b[0]===0xfe&&b[1]===0xff)))return false
 if(b.includes(0))return true
 let ctrl=0;const n=Math.min(b.length,8192)
 for(let i=0;i<n;i++){const x=b[i];if(x<9||(x>13&&x<32&&x!==27))ctrl++}
 return n>0&&ctrl/n>.06
}
function decodeText(buf){
 let b=Buffer.from(buf)
 if(b.length>=2&&b[0]===0xff&&b[1]===0xfe)return new TextDecoder('utf-16le').decode(b.subarray(2))
 if(b.length>=2&&b[0]===0xfe&&b[1]===0xff){const c=Buffer.from(b.subarray(2));for(let i=0;i+1<c.length;i+=2){const t=c[i];c[i]=c[i+1];c[i+1]=t}return new TextDecoder('utf-16be').decode(c)}
 if(b.length>=3&&b[0]===0xef&&b[1]===0xbb&&b[2]===0xbf)b=b.subarray(3)
 try{return new TextDecoder('utf-8',{fatal:true}).decode(b)}catch{}
 try{return new TextDecoder('gb18030',{fatal:false}).decode(b)}catch{return b.toString('utf8')}
}
function zipEntries(buf){
 let eocd=-1;for(let i=buf.length-22;i>=Math.max(0,buf.length-65557);i--){if(buf[i]===0x50&&buf[i+1]===0x4b&&buf[i+2]===5&&buf[i+3]===6){eocd=i;break}}
 if(eocd<0)return []
 const count=buf.readUInt16LE(eocd+10);let p=buf.readUInt32LE(eocd+16);const list=[]
 for(let n=0;n<count&&p+46<=buf.length;n++){
  if(buf.readUInt32LE(p)!==0x02014b50)break
  const method=buf.readUInt16LE(p+10),cs=buf.readUInt32LE(p+20),us=buf.readUInt32LE(p+24),nl=buf.readUInt16LE(p+28),el=buf.readUInt16LE(p+30),cl=buf.readUInt16LE(p+32),off=buf.readUInt32LE(p+42)
  if(p+46+nl+el+cl>buf.length)break
  list.push({name:buf.subarray(p+46,p+46+nl).toString('utf8'),method,cs,us,off});p+=46+nl+el+cl
 }
 return list
}
function unzip(buf,e){
 // Never trust the sizes in the archive directory: a tiny deflate stream can
 // expand to many gigabytes. Bound the actual output and require it to match
 // the declared entry size. Only small XML parts are ever inflated.
 if(!e||e.cs>OOXML_MAX||e.us>XML_MAX||e.off+30>buf.length)return null
 if(buf.readUInt32LE(e.off)!==0x04034b50)return null
 const start=e.off+30+buf.readUInt16LE(e.off+26)+buf.readUInt16LE(e.off+28)
 if(start<0||start+e.cs>buf.length)return null
 const data=buf.subarray(start,start+e.cs)
 try{
  if(e.method===0)return data.length===e.us?Buffer.from(data):null
  if(e.method===8){const out=zlib.inflateRawSync(data,{maxOutputLength:e.us});return out.length===e.us?out:null}
  return null
 }catch{return null}
}
function jpegSize(b){try{let i=2;while(i+9<b.length){if(b[i]!==0xff){i++;continue}const m=b[i+1];if(m>=0xc0&&m<=0xcf&&m!==0xc4&&m!==0xc8&&m!==0xcc)return {width:b.readUInt16BE(i+7),height:b.readUInt16BE(i+5)};const l=b.readUInt16BE(i+2);if(l<2)break;i+=2+l}}catch{}return null}
function imageSize(kind,b){
 const valid=o=>o&&Number.isFinite(o.width)&&Number.isFinite(o.height)&&o.width>0&&o.height>0&&o.width<=100000&&o.height<=100000
 try{let found=null
  if(kind==='png'&&b.length>=24)found={width:b.readUInt32BE(16),height:b.readUInt32BE(20)}
  else if(kind==='gif'&&b.length>=10)found={width:b.readUInt16LE(6),height:b.readUInt16LE(8)}
  else if(kind==='bmp'&&b.length>=26)found={width:Math.abs(b.readInt32LE(18)),height:Math.abs(b.readInt32LE(22))}
  else if(kind==='jpeg')found=jpegSize(b)
  return valid(found)?found:null
 }catch{}return null
}
function countTextLines(text){if(!text)return 0;return text.replace(/\r\n?/g,'\n').replace(/\n$/,'').split('\n').length}
// Small RFC-4180-aware scanner sufficient for the preview counts. It handles
// quoted separators, doubled quotes and newlines inside quoted fields.
function csvRecords(text,sep){
 const rows=[];let row=[],cell='',quoted=false
 for(let i=0;i<text.length;i++){
  const ch=text[i]
  if(quoted){if(ch==='"'){if(text[i+1]==='"'){cell+='"';i++}else quoted=false}else cell+=ch}
  else if(ch==='"'&&cell==='')quoted=true
  else if(ch===sep){row.push(cell);cell=''}
  else if(ch==='\n'){row.push(cell);rows.push(row);row=[];cell=''}
  else if(ch!=='\r')cell+=ch
 }
 if(cell!==''||row.length){row.push(cell);rows.push(row)}
 return rows.filter(r=>r.some(c=>c.trim()))
}
function fromExt(name){const e=ext(name);if(BIN[e]==='executable')return {type:'executable',format:e};if(TEXT[e])return {type:TEXT[e],format:e};if(BIN[e])return {type:BIN[e],format:BIN[e]};return null}
async function probe(file){
 const name=path.basename(String(file));const stat=await fs.promises.stat(file)
 const info={type:'unknown',ext:ext(name),size:stat.size,openable:false}
 if(!stat.isFile()){info.type='unknown';return info}
 if(stat.size===0){info.type='empty';info.openable=false;return info}
 const fh=await fs.promises.open(file,'r')
 let buf
 try{buf=Buffer.alloc(Math.min(stat.size,PREFIX));const {bytesRead}=await fh.read(buf,0,buf.length,0);buf=buf.subarray(0,bytesRead)}finally{await fh.close()}
 const hinted=fromExt(name)||{type:'unknown'}
 // A dangerous suffix is always a hard deny, whatever bytes the file has.
 if(hinted.type==='executable'){info.type='executable';info.format=hinted.format||ext(name);return info}
 let kind=sniff(buf);let actual=''
 if(kind==='zip'){
  if(stat.size<=OOXML_MAX){try{
   const full=await fs.promises.readFile(file),names=new Set(zipEntries(full).map(e=>e.name))
   if(hinted.type!=='archive'&&names.has('word/document.xml'))actual='word'
   else if(hinted.type!=='archive'&&names.has('xl/workbook.xml'))actual='excel'
   else if(hinted.type!=='archive'&&names.has('ppt/presentation.xml')&&[...names].some(n=>/^ppt\/slides\/slide\d+\.xml$/.test(n)))actual='powerpoint'
  }catch{}}
  // Do not guess an Office format from the suffix of an arbitrary ZIP.
  kind='archive'
 }
 if(kind==='ole'){
  actual=['word','excel','powerpoint'].includes(hinted.type)?hinted.type:'archive';kind='archive'
 }
 if(kind.startsWith('image:')||kind.startsWith('audio:')||kind.startsWith('video:')){const [type,format]=kind.split(':');info.type=type;info.format=format;actual=type;const dim=type==='image'?imageSize(format,buf):null;if(dim&&dim.width>0&&dim.height>0){info.width=dim.width;info.height=dim.height}}
 else if(kind==='pdf'){info.type='pdf';info.format='pdf';actual='pdf';try{const raw=stat.size<=OOXML_MAX?(await fs.promises.readFile(file)).toString('latin1'):buf.toString('latin1');const pages=(raw.match(/\/Type\s*\/Page\b/g)||[]).length;if(pages)info.pages=pages}catch{}}
 else if(kind==='archive'){
  if(['word','excel','powerpoint'].includes(actual)){info.type=actual;info.format=ext(name)||actual}
   else {info.type='archive';info.format='zip';actual='archive'}
 }
 else if(kind.startsWith('executable:')){info.type='executable';info.format=ext(name)||'exe';actual='executable';info.openable=false;return info}
 else if(!looksBinary(buf)){
  const textual=hinted.type&&['text','markdown','json','csv','html','xml','code'].includes(hinted.type)?hinted:null
  actual=textual?textual.type:'text';info.type=actual;info.format=textual?.format||'txt'
  const decoded=decodeText(buf);const text=decoded.replace(/^\ufeff/,'');info.partial=stat.size>PREFIX;info.lines=countTextLines(text)
  let preview=''
  if(ext(name)==='svg'&&/^\s*(?:<\?xml[^>]*>\s*(?:<!--[\s\S]*?-->\s*)*)?<svg\b/i.test(text)){
   info.type='image';info.format='svg';actual='image';preview=flatten(text.replace(/<[^>]+>/g,' '),100)
  }
  else if(actual==='json'){try{const v=JSON.parse(text.replace(/^\s*\/\/.*$/mg,''));if(Array.isArray(v)){info.items=v.length;preview=flatten(v.slice(0,3).map(x=>typeof x==='object'?JSON.stringify(x):String(x)).join(' · '))}else if(v&&typeof v==='object'){const keys=Object.keys(v);info.keys=keys.slice(0,8).map(k=>flatten(k,24));info.keyCount=keys.length;preview=flatten(info.keys.slice(0,6).join('、'))}else preview=flatten(String(v))}catch{preview=flatten(text)}}
  else if(actual==='csv'){const sep=info.format==='tsv'?'\t':(/^.+(,).+$/m.test(text.split('\n')[0])?',':';');const records=csvRecords(text,sep);info.rows=records.length;const columns=records[0]?records[0].map(x=>x.trim()):[];info.columns=columns.length;preview=flatten(columns.filter(Boolean).slice(0,8).join(' · '))}
  else if(actual==='html'){const stripped=text.replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]+>/g,' ');const t=text.match(/<title[^>]*>([\s\S]*?)<\/title>/i);if(t)info.title=flatten(decodeEntities(t[1]),80);preview=flatten(info.title||decodeEntities(stripped),100);if(!info.title&&preview)preview=preview}
  else if(actual==='xml'||actual==='code'){preview=flatten(text,100)}
  else if(actual==='markdown'){const t=text.match(/^\s{0,3}#{1,6}\s+(.+)$/m)||text.match(/^\s{0,3}(?:[-*+]|>\s*)\s+(.+)$/m);if(t)info.heading=flatten(t[1],80);preview=flatten(info.heading||text.replace(/^\s{0,3}#{1,6}\s+/gm,''),100)}
  else preview=flatten(text,100)
  info.preview=preview
 }else{info.type=hinted.type!=='unknown'?hinted.type:'unknown';if(info.type==='archive')info.format=hinted.format||ext(name);else info.type='unknown'}
 // Rich previews for OOXML documents (still local and read-only).
 if(['word','excel','powerpoint'].includes(info.type)&&stat.size<=OOXML_MAX&&(sniff(buf)==='zip')){
  try{
   const full=await fs.promises.readFile(file),entries=zipEntries(full);const find=n=>entries.find(e=>e.name===n)
   if(info.type==='word'){const xml=unzip(full,find('word/document.xml'));if(xml){const text=textFromXml(xml.toString('utf8'));info.lines=text.split('\n').filter(Boolean).length;info.preview=flatten(text,110);if(!info.preview)info.preview=''}}
   if(info.type==='excel'){const wb=unzip(full,find('xl/workbook.xml'));let sheets=[];if(wb){const raw=wb.toString('utf8');for(const m of raw.matchAll(/<sheet\b[^>]*\bname="([^"]+)"[^>]*>/g))sheets.push(flatten(decodeEntities(m[1]),40))}info.sheets=sheets.slice(0,12);info.sheetCount=sheets.length;const ss=unzip(full,find('xl/sharedStrings.xml'));if(ss){const texts=[...ss.toString('utf8').matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(m=>decodeEntities(m[1])).filter(Boolean);info.preview=flatten(texts.slice(0,8).join(' · '),100)}}
   if(info.type==='powerpoint'){
    let slides=[]
    const pres=unzip(full,find('ppt/presentation.xml')),rels=unzip(full,find('ppt/_rels/presentation.xml.rels'))
    if(pres&&rels){
     const targets=new Map()
     for(const tag of rels.toString('utf8').matchAll(/<Relationship\b[^>]*>/g)){const id=tag[0].match(/\bId="([^"]+)"/),target=tag[0].match(/\bTarget="([^"]+)"/);if(id&&target)targets.set(id[1],target[1])}
     for(const tag of pres.toString('utf8').matchAll(/<p:sldId\b[^>]*>/g)){const rid=tag[0].match(/\br:id="([^"]+)"/);if(!rid)continue;const target=targets.get(rid[1]);if(!target)continue;const name=('ppt/'+target.replace(/^\/?ppt\//,'').replace(/^\.\.\//,'')).replace(/\/\.\//g,'/');const entry=find(name);if(entry&&!slides.includes(entry))slides.push(entry)}
    }
    if(!slides.length)slides=entries.filter(e=>/^ppt\/slides\/slide\d+\.xml$/.test(e.name)).sort((a,b)=>parseInt(a.name.match(/\d+/)[0],10)-parseInt(b.name.match(/\d+/)[0],10))
    info.slides=slides.length;const first=unzip(full,slides[0]);if(first){const texts=[...first.toString('utf8').matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g)].map(m=>decodeEntities(m[1])).filter(Boolean);info.preview=flatten(texts.join(' '),110)}
   }
  }catch{}
 }
 info.type=info.type||'unknown';info.openable=OPENABLE.has(info.type)&&OPENABLE_EXT.has(ext(name))
 info.actual=actual||info.type
 const h=fromExt(name);info.mismatch=Boolean(h&&actual&&h.type!==actual&&!(h.type==='archive'&&actual==='archive'))
 return info
}
module.exports={probe,KIND_ZH,KIND_EN}
