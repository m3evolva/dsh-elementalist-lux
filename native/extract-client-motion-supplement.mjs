// Read-only rescue of nonzero raw motion emitters missing from base motion-data + recovered motion-extra packs.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {systems,systemPath,fnv,archive,wad} from 'file:///C:/Users/m3evo/Documents/ChatGPT/Elementalist%20Lux%20fan%20story/dev/league.mjs'
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const id=s=>fnv(s).toString(16).padStart(8,'0')
const read=(o,n)=>o?.[id(n)]
const value=o=>Array.isArray(o)?o:(o?.b4b427aa??o?.bc037de7?.['34474c3b']?.[0])
const fields=['birthVelocity','birthDrag','worldAcceleration','birthAcceleration','velocity']
const dynName={birthVelocity:'birthVelocityDynamics',birthDrag:'birthDragDynamics',worldAcceleration:'worldAccelerationDynamics',birthAcceleration:'birthAccelerationDynamics',velocity:'velocityDynamics'}
function listCurve(raw){const cr=raw?.bc037de7,times=cr?.['5d68eeb5'],values=cr?.['34474c3b'];if(!Array.isArray(times)||!Array.isArray(values)||times.length<=1)return null;return {times:[...times],values:values.map(v=>Array.isArray(v)?[...v]:v)}}
function probTables(raw){const tables=raw?.bc037de7?.a7084719;if(!Array.isArray(tables))return null;const out=tables.map(t=>({times:Array.isArray(t?.['40c351da'])?[...t['40c351da']]:[],values:Array.isArray(t?.['e44b7382'])?[...t['e44b7382']]:[]}));return out.some(t=>t.times.length&&t.values.length)?out:null}
function motionEntry(o,idx,form,name){
  const out={}
  for(const f of fields){const raw=read(o,f);if(raw===undefined||raw===null)continue;const dyn=listCurve(raw);if(dyn)out[dynName[f]]=dyn;else{const v=value(raw);if(v!==undefined)out[f]=Array.isArray(v)?[...v]:v}}
  const tables={}
  for(const f of ['birthVelocity','birthDrag','birthAcceleration','worldAcceleration']){const pt=probTables(read(o,f));if(pt)tables[f]=pt}
  if(Object.keys(tables).length)out.probabilityTables=tables
  // Rescue only entries that can actually move geometry: a nonzero vector or a dynamics curve.
  const vectorKeys=['birthVelocity','birthDrag','worldAcceleration','birthAcceleration','velocity','constantVelocity']
  const hasNonzeroVector=vectorKeys.some(k=>Array.isArray(out[k])&&out[k].some(v=>Math.abs(Number(v))>1e-9))
  const hasDyn=Object.keys(out).some(k=>k.endsWith('Dynamics')&&out[k])
  if(!hasNonzeroVector&&!hasDyn)return null
  out.audit='raw16.8-local';out.ref=`${form}/${name}/${idx}`
  return out
}
const packs=[JSON.parse(fs.readFileSync(path.join(root,'src','motion-data.json'),'utf8')),JSON.parse(fs.readFileSync(path.join(root,'native','assets','client-extra','motion-extra.json'),'utf8'))]
const existing=new Set();const existingRefs={}
for(const pack of packs)for(const [form,fx] of Object.entries(pack.forms||{}))for(const [name,arr] of Object.entries(fx)){if(!Array.isArray(arr))continue;arr.forEach((e,idx)=>{if(e){existing.add(`${form}/${name}/${idx}`);existingRefs[`${form}/${name}`]=arr}})}
const additions=new Map(), stats={added:0,refs:[],fields:{},probabilityTables:0};let rawAny=0
for(const s of systems){
  const form=systemPath(s)?.match(/Gear\/Lux(\w+)\//)?.[1]||'Light'
  const name=s.ecf1c6bc.replace(/^Lux_Skin07_/i,'').toLowerCase()
  const defs=(s['868eb76a']||[]).filter(Boolean)
  defs.forEach((o,idx)=>{
    const entry=motionEntry(o,idx,form,name); if(!entry)return
    rawAny++
    const key=`${form}/${name}/${idx}`; if(existing.has(key))return
    const fxKey=`${form}/${name}`; if(!additions.has(fxKey))additions.set(fxKey,{form,name,arr:existingRefs[fxKey]?[...existingRefs[fxKey]]:[]})
    const rec=additions.get(fxKey); while(rec.arr.length<=idx)rec.arr.push(null); rec.arr[idx]=entry
    stats.added++;stats.refs.push(key)
    for(const f of fields){if(entry[f]!==undefined||entry[dynName[f]]!==undefined)stats.fields[f]=(stats.fields[f]||0)+1}
    if(entry.probabilityTables)stats.probabilityTables++
  })
}
const forms={};for(const rec of additions.values()){forms[rec.form]??={};forms[rec.form][rec.name]=rec.arr}
const outPath=path.join(root,'native','assets','client-extra','motion-supplement.json')
fs.writeFileSync(outPath,JSON.stringify({schema:1,source:{archive,archiveSha256:crypto.createHash('sha256').update(wad).digest('hex'),skin:'DATA/Characters/Lux/Skins/Skin7.bin',extractionScript:'native/extract-client-motion-supplement.mjs'},stats:{...stats,rawNonzeroMotionEmitters:rawAny},forms}))
console.log(JSON.stringify({out:outPath,bytes:fs.statSync(outPath).size,stats:{...stats,rawNonzeroMotionEmitters:rawAny},forms},null,2))
