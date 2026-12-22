const fs=require('node:fs'), {basename}=require('node:path')
// Poll new names without opening files. A new file is held pending until its
// size and mtime are unchanged for one full interval, so a direct copy or a
// file that first appears empty is previewed only after the writer settles.
const temporary=/\.(?:tmp|part|crdownload|download|lnk)$/i
const usable=d=>d.isFile()&&!d.name.startsWith('.')&&!d.name.startsWith('~')&&!temporary.test(d.name)&&d.name.toLowerCase()!=='desktop.ini'
function watchNames(folder,notify,fail,interval=2200,maxPending=30000){
 let known=null,busy=false,closed=false
 const pending=new Map()
 const stop=()=>{closed=true;clearInterval(timer)}
 const poll=async()=>{
  if(closed||busy)return
  busy=true
  try{
   const entries=await fs.promises.readdir(folder,{withFileTypes:true})
   if(closed)return
   const names=new Set(entries.filter(usable).map(e=>e.name))
   if(known===null){known=names;return}
   for(const name of pending.keys())if(!names.has(name))pending.delete(name)
   const ready=[],now=Date.now()
   for(const name of names){
    if(known.has(name)||closed)continue
    let st
    try{st=await fs.promises.stat(folder+'/'+name)}catch{continue}
    if(!st.isFile())continue
    const prior=pending.get(name)
    if((prior&&prior.size===st.size&&prior.mtimeMs===st.mtimeMs)||(prior&&now-prior.first>=maxPending)){
     pending.delete(name);known.add(name);ready.push({name,size:st.size,mtimeMs:st.mtimeMs})
    }else if(!prior)pending.set(name,{size:st.size,mtimeMs:st.mtimeMs,first:now})
    else{prior.size=st.size;prior.mtimeMs=st.mtimeMs}
   }
   if(ready.length&&!closed){
    // Readdir order is not an API guarantee. Use the newest stable file last;
    // count covers this settled batch, and only its last entry is previewed.
    ready.sort((a,b)=>a.mtimeMs-b.mtimeMs||a.name.localeCompare(b.name))
    const last=ready.at(-1)
    notify({file:basename(last.name).replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,'').slice(0,78),raw:last.name,count:ready.length,size:last.size,mtimeMs:last.mtimeMs})
   }
  }catch{if(!closed){stop();fail()}}
  finally{busy=false}
 }
 const timer=setInterval(poll,interval)
 poll()
 return {stop,poll}
}
module.exports={watchNames}
