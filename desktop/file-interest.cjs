'use strict'
// R29 read-only desktop novelty watcher helpers. Only the user's Desktop (or
// an explicit test fixture directory) is inspected. Files are opened read-only
// with a byte cap; nothing is executed, modified, uploaded or attached to chat.
const fs=require('node:fs'),path=require('node:path')
const TEXT_EXT=Object.freeze(new Set(['.txt','.md','.markdown','.rst','.json','.jsonl','.ndjson','.csv','.tsv','.log','.xml','.yaml','.yml','.toml','.ini','.cfg','.conf','.js','.mjs','.cjs','.jsx','.ts','.tsx','.css','.scss','.html','.htm','.svg','.py','.ps1','.bat','.cmd','.sh','.java','.cs','.c','.cpp','.h','.hpp','.rs','.go','.sql','.vue','.svelte','.gitignore']))
const BINARY_LABEL=Object.freeze({'.pdf':'PDF 文档','.doc':'Word 文档','.docx':'Word 文档','.xls':'Excel 表格','.xlsx':'Excel 表格','.ppt':'演示文稿','.pptx':'演示文稿','.png':'PNG 图片','.jpg':'JPEG 图片','.jpeg':'JPEG 图片','.webp':'WebP 图片','.gif':'GIF 图片','.zip':'压缩包','.7z':'压缩包','.rar':'压缩包','.mp3':'音频','.wav':'音频','.mp4':'视频','.mkv':'视频','.exe':'可执行程序'})
function isCandidateName(name){
  const s=String(name||'');if(!s||s==='.'||s==='..')return false
  if(s.startsWith('.')||s.startsWith('~$'))return false
  if(/^(?:desktop\.ini|thumbs\.db)$/i.test(s))return false
  if(/\.(?:tmp|temp|part|crdownload|download|partial)$/i.test(s))return false
  return true
}
function snapshotDesktop(dir){
  const map=new Map();let names=[]
  try{names=fs.readdirSync(dir,{withFileTypes:true})}catch{return map}
  for(const ent of names){
    if(!ent.isFile())continue;const name=ent.name;if(!isCandidateName(name))continue
    try{const st=fs.statSync(path.join(dir,name));if(!st.isFile())continue;map.set(name,{name,path:path.join(dir,name),size:st.size,mtimeMs:st.mtimeMs,signature:st.size+':'+Math.round(st.mtimeMs)})}catch{}
  }
  return map
}
function detectNewFiles(previous,current){const out=[];for(const [name,info] of current)if(!previous.has(name))out.push(info);return out}
function signatureChanged(a,b){return !a||!b||a.signature!==b.signature}
function cleanText(text){return String(text).replace(/^\ufeff/,'').replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]+/g,' ').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim()}
function readFileForUnderstanding(file,{maxBytes=65536,maxChars=12000}={}){
  const name=path.basename(String(file||file?.name||'file')),ext=path.extname(name).toLowerCase();let st
  try{st=fs.statSync(file);if(!st.isFile())return {ok:false,name,extension:ext,bytes:0,kind:'not-file',error:'not a regular file'}}catch(err){return {ok:false,name,extension:ext,bytes:0,kind:'unreadable',error:String(err.message||err)}}
  if(st.size===0)return {ok:false,name,extension:ext,bytes:0,kind:'empty',reason:'file is empty'}
  const take=Math.min(st.size,maxBytes),buf=Buffer.alloc(take);let fd
  try{fd=fs.openSync(file,'r');fs.readSync(fd,buf,0,take,0)}catch(err){return {ok:false,name,extension:ext,bytes:st.size,kind:'unreadable',error:String(err.message||err)}}finally{if(fd!==undefined)try{fs.closeSync(fd)}catch{}}
  let text='',encoding='utf8',binary=false
  if(buf.length>=2&&buf[0]===0xff&&buf[1]===0xfe){encoding='utf16le';text=buf.subarray(2).toString('utf16le')}
  else if(buf.length>=2&&buf[0]===0xfe&&buf[1]===0xff){encoding='utf16be';const sw=Buffer.from(buf.subarray(2));for(let i=0;i+1<sw.length;i+=2){const t=sw[i];sw[i]=sw[i+1];sw[i+1]=t}text=sw.toString('utf16le')}
  else{
    const sample=buf.subarray(0,Math.min(buf.length,4096));let nul=0,ctrl=0
    for(const b of sample){if(b===0)nul++;else if(b<9||(b>13&&b<32))ctrl++}
    const printableRatio=1-(nul+ctrl)/Math.max(1,sample.length)
    if(nul>2||ctrl>sample.length*.12||printableRatio<.72)binary=true
    if(!binary){text=buf.toString('utf8');if(text.includes('\ufffd')){const repl=(text.match(/\ufffd/g)||[]).length;if(repl>Math.max(4,text.length*.015))binary=true}}
  }
  if(binary&&TEXT_EXT.has(ext)===false)return {ok:false,name,extension:ext,bytes:st.size,bytesRead:take,kind:'binary',binaryLabel:BINARY_LABEL[ext]||'二进制文件',truncated:st.size>take}
  if(binary)return {ok:false,name,extension:ext,bytes:st.size,bytesRead:take,kind:'binary',binaryLabel:'无法按文本解码的文件',truncated:st.size>take}
  text=cleanText(text)
  if(!text)return {ok:false,name,extension:ext,bytes:st.size,bytesRead:take,kind:'empty',reason:'no readable text after decoding'}
  const truncated=st.size>take||text.length>maxChars
  return {ok:true,name,extension:ext,bytes:st.size,bytesRead:take,kind:'text',encoding,text:text.slice(0,maxChars),truncated}
}
function fileKindLabel(ext){return TEXT_EXT.has(ext)?(ext?ext.slice(1).toUpperCase()+' 文本':'文本'):'文件'}
function fallbackSummary(name,info={},reason='unavailable'){
  const title=String(name||'新文件').replace(/[\u0000-\u001f]+/g,' ').slice(0,80),label=info.binaryLabel||fileKindLabel(String(info.extension||path.extname(title).toLowerCase()))
  if(info.ok){const first=String(info.text||'').split('\n').map(x=>x.trim()).find(Boolean)||'';return `我发现桌面上多了一份《${title}》，像是一份${label}${first?`，开头写着“${first.slice(0,42)}”`:'，我还在试着理解它'}。`}
  if(info.kind==='binary')return `我发现桌面上多了一份《${title}》，像是${label}；我试着读了，可它的内容不是普通文字，我暂时还不能理解里面写了什么。`
  if(info.kind==='empty')return `我发现桌面上多了一份《${title}》，可它现在还是空的，我会留意的。`
  return `我发现桌面上多了一份《${title}》，暂时没能读到它的内容，等它准备好我再看。`
}
module.exports={TEXT_EXT,BINARY_LABEL,isCandidateName,snapshotDesktop,detectNewFiles,signatureChanged,readFileForUnderstanding,fallbackSummary}
