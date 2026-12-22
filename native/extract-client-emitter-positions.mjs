// Read-only extraction of raw client emitterPosition (563d4a22) for all 456 Skin7 systems.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {systems,systemPath,fnv,archive,wad} from 'file:///C:/Users/m3evo/Documents/ChatGPT/Elementalist%20Lux%20fan%20story/dev/league.mjs'
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const id=s=>fnv(s).toString(16).padStart(8,'0')
const read=(o,n)=>o?.[id(n)]
const value=o=>Array.isArray(o)?o:(o?.b4b427aa??o?.bc037de7?.['34474c3b']?.[0])
const num3=v=>[Number(v?.[0]??0),Number(v?.[1]??0),Number(v?.[2]??0)]
const positions={}, stats={emitters:0,nonzero:0,forms:{},byShape:{},additiveBaseSamples:[]}
for(const s of systems){
  const sp=systemPath(s)||'',name=s.ecf1c6bc.replace(/^Lux_Skin07_/i,'').toLowerCase(),form=sp.match(/Gear\/Lux(\w+)\//)?.[1]||'Light'
  const defs=(s['868eb76a']||[]).filter(Boolean)
  defs.forEach((o,idx)=>{
    const raw=read(o,'emitterPosition'); if(raw===undefined||raw===null)return
    const emitterPosition=num3(value(raw)); positions[form]??={};positions[form][name]??={};positions[form][name][String(idx)]={emitterPosition}
    stats.emitters++; if(emitterPosition.some(v=>Math.abs(v)>1e-9))stats.nonzero++
    stats.forms[form]=(stats.forms[form]||0)+1
    const sh=read(o,'spawnShape'),type={ee39916f:'point','3dbe415d':'sphere','12ab94a6':'cylinder',ba945ee1:'box','4f4e2ed7':'legacy'}[sh?.$]||'none'
    stats.byShape[type]=stats.byShape[type]||{total:0,nonzero:0}; stats.byShape[type].total++; if(emitterPosition.some(v=>Math.abs(v)>1e-9))stats.byShape[type].nonzero++
    const shapeBase=sh?.e5f268dd!==undefined?num3(value(sh.e5f268dd)):null
    if(shapeBase&&emitterPosition.some(v=>Math.abs(v)>1e-9)&&stats.additiveBaseSamples.length<8)stats.additiveBaseSamples.push({form,system:name,idx,emitter:read(o,'emitterName'),shapeBase,emitterPosition})
  })
}
// Cross-check the two fallback r-cast-boxes positions recovered earlier for Water/r_cas smoke3/smoke2.
const fallback=JSON.parse(fs.readFileSync(path.join(root,'src','r-cast-boxes.json'),'utf8'))
let castBoxesChecked=0, castBoxesMismatches=[]
for(const [key,info] of Object.entries(fallback)){
  const [form,sys,idx]=key.split('/'); const got=positions[form]?.[sys]?.[idx]?.emitterPosition
  castBoxesChecked++; if(JSON.stringify(got)!==JSON.stringify(info.position))castBoxesMismatches.push({key,expected:info.position,got})
}
const outDir=path.join(root,'native','assets','client-extra');fs.mkdirSync(outDir,{recursive:true})
const outPath=path.join(outDir,'emitter-positions-all.json')
fs.writeFileSync(outPath,JSON.stringify({schema:1,source:{archive,archiveSha256:crypto.createHash('sha256').update(wad).digest('hex'),skin:'DATA/Characters/Lux/Skins/Skin7.bin',extractionScript:'native/extract-client-emitter-positions.mjs'},stats:{...stats,castBoxesChecked,castBoxesMismatches:castBoxesMismatches.length},forms:positions}))
console.log(JSON.stringify({out:outPath,bytes:fs.statSync(outPath).size,stats:{...stats,castBoxesChecked,castBoxesMismatches:castBoxesMismatches.length}},null,2))
