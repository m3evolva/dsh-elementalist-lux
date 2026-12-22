// Read-only extraction of raw client probability tables for non-persistent effect attributes.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {systems,systemPath,fnv,archive,wad} from 'file:///C:/Users/m3evo/Documents/ChatGPT/Elementalist%20Lux%20fan%20story/dev/league.mjs'
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const id=s=>fnv(s).toString(16).padStart(8,'0')
const read=(o,n)=>o?.[id(n)]
const FIELDS=[['particleLifetime','particleLifetime',1],['birthScale0','birthScale0',3],['birthColor','birthColor',4],['birthRotation0','birthRotation0',3],['birthRotationalVelocity0','birthRotationalVelocity0',3],['birthUvScrollRate','birthUVScrollRate',2],['rate','rate',1],['birthUVOffset','birthUVOffset',2],['uvScale','uvScale',2]]
const arr=v=>Array.isArray(v)?v.map(x=>Array.isArray(x)?x.map(Number):Number(x)):null
function tablesAny(raw){
  const tabs=raw?.bc037de7?.a7084719??raw?.a7084719
  if(!Array.isArray(tabs))return []
  return tabs.map(t=>{
    const times=t?.['40c351da'],values=t?.['e44b7382']
    return Array.isArray(times)&&Array.isArray(values)&&times.length&&values.length?{times:arr(times),values:arr(values)}:null
  })
}
const entries={},stats={emitters:0,withFields:0,fieldCounts:{},formCounts:{}}
for(const s of systems){
  const sp=systemPath(s)||'',name=s.ecf1c6bc.replace(/^Lux_Skin07_/i,'').toLowerCase(),form=sp.match(/Gear\/Lux(\w+)\//)?.[1]||'Light'
  const defs=(s['868eb76a']||[]).filter(Boolean)
  defs.forEach((o,idx)=>{
    const fields={}
    for(const [field,rawName,n] of FIELDS){
      const tabs=tablesAny(read(o,rawName)); if(!tabs.some(Boolean))continue
      fields[field]=Array.from({length:n},(_,ch)=>tabs[ch]?{times:tabs[ch].times,values:tabs[ch].values}:null)
      stats.fieldCounts[field]=(stats.fieldCounts[field]||0)+1
    }
    if(!Object.keys(fields).length)return
    entries[form]??={};entries[form][name]??={};entries[form][name][String(idx)]={fields}
    stats.emitters++;stats.withFields++;stats.formCounts[form]=(stats.formCounts[form]||0)+1
  })
}
// Validate overlap with the persistent-probability-data records (110 processed entries).
const persist=JSON.parse(fs.readFileSync(path.join(root,'src','persistent-probability-data.json'),'utf8'))
let compared=0,comparedFields=0,mismatches=[]
for(const [form,sysMap] of Object.entries(persist.forms))for(const [sysName,idxMap] of Object.entries(sysMap))for(const [idx,info] of Object.entries(idxMap)){
  compared++
  for(const [field,,n] of FIELDS){
    const exp=info.fields?.[field], got=entries[form]?.[sysName]?.[idx]?.fields?.[field]
    if(!exp&&!got)continue
    comparedFields++
    if(JSON.stringify(exp||null)!==JSON.stringify(got||null))mismatches.push({form,system:sysName,idx,field,exp:exp||null,got:got||null})
  }
}
const outDir=path.join(root,'native','assets','client-extra');fs.mkdirSync(outDir,{recursive:true})
const outPath=path.join(outDir,'probabilities-all.json')
fs.writeFileSync(outPath,JSON.stringify({schema:1,source:{archive,archiveSha256:crypto.createHash('sha256').update(wad).digest('hex'),skin:'DATA/Characters/Lux/Skins/Skin7.bin',extractionScript:'native/extract-client-probabilities.mjs'},stats:{...stats,persistentCompared:compared,persistentFieldsCompared:comparedFields,persistentMismatches:mismatches.length},forms:entries}))
console.log(JSON.stringify({out:outPath,bytes:fs.statSync(outPath).size,stats:{...stats,persistentCompared:compared,persistentFieldsCompared:comparedFields,persistentMismatches:mismatches.length},sampleMismatches:mismatches.slice(0,2).map(m=>({...m,exp:m.exp&&m.exp.map(x=>x&&x.times),got:m.got&&m.got.map(x=>x&&x.times)}))},null,2))
