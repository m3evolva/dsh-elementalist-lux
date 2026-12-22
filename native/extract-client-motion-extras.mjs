// Read-only client extraction of raw motion fields for the 76 Skin7 systems omitted by the old prefix filter.
// Reconstructs the same motion-entry shape as src/motion-data.json, but for the recovered systems only.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {systems,systemPath,fnv,archive,wad} from 'file:///C:/Users/m3evo/Documents/ChatGPT/Elementalist%20Lux%20fan%20story/dev/league.mjs'
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const id=s=>fnv(s).toString(16).padStart(8,'0')
const read=(o,n)=>o?.[id(n)]
const value=o=>o?.b4b427aa??o?.bc037de7?.['34474c3b']?.[0]
const fields=['birthVelocity','birthDrag','worldAcceleration','birthAcceleration','velocity']
const dynName={birthVelocity:'birthVelocityDynamics',birthDrag:'birthDragDynamics',worldAcceleration:'worldAccelerationDynamics',birthAcceleration:'birthAccelerationDynamics',velocity:'velocityDynamics'}
function listCurve(raw){
  const cr=raw?.bc037de7
  const times=cr?.['5d68eeb5'],values=cr?.['34474c3b']
  if(!Array.isArray(times)||!Array.isArray(values)||times.length<=1)return null
  return {times:[...times],values:values.map(v=>Array.isArray(v)?[...v]:v)}
}
function probTables(raw){
  const tables=raw?.bc037de7?.a7084719
  if(!Array.isArray(tables))return null
  const out=tables.map(t=>({
    times:Array.isArray(t?.['40c351da'])?[...t['40c351da']]:[],
    values:Array.isArray(t?.['e44b7382'])?[...t['e44b7382']]:[]
  }))
  return out.some(t=>t.times.length&&t.values.length)?out:null
}
const extra={}
const stats={motions:0,fields:{},dynamic:{},probabilityTables:0,refs:[]}
for(const s of systems){
  const form=s.e7638138.match(/Gear\/Lux(\w+)\//)?.[1]||'Light'
  const name=s.ecf1c6bc.replace(/^Lux_Skin07_/i,'').toLowerCase()
  if(/^(i_|q_|w_|e_|r_|ba_|transform_|dance_|taunt_|joke_|mote_|p_)/.test(name))continue
  const defs=(s['868eb76a']||[]).filter(Boolean)
  const arr=defs.map((o,idx)=>{
    const out={}
    for(const f of fields){
      const raw=read(o,f); if(raw===undefined||raw===null)continue
      const dyn=listCurve(raw)
      if(dyn){out[dynName[f]]=dyn;stats.dynamic[f]=(stats.dynamic[f]||0)+1}
      else{const v=value(raw); if(v!==undefined)out[f]=Array.isArray(v)?[...v]:v}
      stats.fields[f]=(stats.fields[f]||0)+1
    }
    const tables={}
    for(const f of ['birthVelocity','birthDrag','birthAcceleration','worldAcceleration']){
      const pt=probTables(read(o,f)); if(pt)tables[f]=pt
    }
    if(Object.keys(tables).length){out.probabilityTables=tables;stats.probabilityTables++}
    if(!Object.keys(out).length)return null
    out.audit='raw16.8-local';out.ref=`${form}/${name}/${idx}`
    stats.motions++; if(stats.refs.length<20)stats.refs.push(out.ref)
    return out
  })
  if(arr.some(Boolean)){extra[form]??={};extra[form][name]=arr}
}
const outDir=path.join(root,'native','assets','client-extra');fs.mkdirSync(outDir,{recursive:true})
const outPath=path.join(outDir,'motion-extra.json')
const payload={schema:1,source:{archive,archiveSha256:crypto.createHash('sha256').update(wad).digest('hex'),skin:'DATA/Characters/Lux/Skins/Skin7.bin',extractionScript:'native/extract-client-motion-extras.mjs'},stats,forms:extra}
fs.writeFileSync(outPath,JSON.stringify(payload))
console.log(JSON.stringify({out:outPath,bytes:fs.statSync(outPath).size,motions:stats.motions,fields:stats.fields,dynamic:stats.dynamic,probabilityTables:stats.probabilityTables,forms:Object.fromEntries(Object.entries(extra).map(([f,x])=>[f,Object.keys(x).length]))},null,2))
