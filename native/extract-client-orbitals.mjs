// Read-only extraction of raw client birthOrbitalVelocity definitions for all 456 Skin7 systems.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {systems,systemPath,fnv,archive,wad} from 'file:///C:/Users/m3evo/Documents/ChatGPT/Elementalist%20Lux%20fan%20story/dev/league.mjs'
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const id=s=>fnv(s).toString(16).padStart(8,'0')
const read=(o,n)=>o?.[id(n)]
const value=o=>Array.isArray(o)?o:(o?.b4b427aa??o?.bc037de7?.['34474c3b']?.[0])
const arr=v=>Array.isArray(v)?v.map(x=>Array.isArray(x)?x.map(Number):Number(x)):null
function curveRaw(raw){
  const cr=raw?.bc037de7; const times=cr?.['5d68eeb5'],values=cr?.['34474c3b']
  if(Array.isArray(times)&&Array.isArray(values)&&times.length&&values.length)return {times:arr(times),values:arr(values)}
  return null
}
function tableCurves(raw){
  const tabs=raw?.bc037de7?.a7084719
  if(!Array.isArray(tabs))return []
  return tabs.map(t=>{
    const times=t?.['40c351da'],values=t?.['e44b7382']
    return Array.isArray(times)&&Array.isArray(values)&&times.length&&values.length?{times:arr(times),values:arr(values)}:null
  })
}
const orbitals={}, stats={emitters:0,nonzero:0,withTables:0,forms:{}}
for(const s of systems){
  const sp=systemPath(s)||'',name=s.ecf1c6bc.replace(/^Lux_Skin07_/i,'').toLowerCase(),form=sp.match(/Gear\/Lux(\w+)\//)?.[1]||'Light'
  const defs=(s['868eb76a']||[]).filter(Boolean)
  defs.forEach((o,idx)=>{
    const raw=read(o,'birthOrbitalVelocity'); if(raw===undefined||raw===null)return
    const base=arr(value(raw))||[0,0,0], c=curveRaw(raw), tables=tableCurves(raw)
    const orbital={base,times:c?c.times:[0],values:c?c.values:[base]}
    if(tables.length)orbital.tables=tables
    orbitals[form]??={};orbitals[form][name]??={};orbitals[form][name][String(idx)]={orbital}
    stats.emitters++;stats.forms[form]=(stats.forms[form]||0)+1
    if(base.some(v=>Math.abs(v)>1e-9))stats.nonzero++
    if(tables.some(Boolean))stats.withTables++
  })
}
// Compare with the 18 persistent orbital entries already in persistent-probability-data.json.
const persist=JSON.parse(fs.readFileSync(path.join(root,'src','persistent-probability-data.json'),'utf8'))
let persistentCount=0,baseMismatches=0,tableMismatches=0
for(const [form,sysMap] of Object.entries(persist.forms))for(const [sysName,idxMap] of Object.entries(sysMap))for(const [idx,info] of Object.entries(idxMap)){
  if(!info.orbital)continue;persistentCount++
  const o=orbitals[form]?.[sysName]?.[idx]?.orbital
  if(!o||JSON.stringify(o.base)!==JSON.stringify(info.orbital.base)||JSON.stringify(o.values)!==JSON.stringify(info.orbital.values||[info.orbital.base]))baseMismatches++
  const pt=info.fields?.birthOrbitalVelocity||[];const rawT=o?.tables||[]
  for(let ch=0;ch<3;ch++){
    const a=pt[ch]?{times:pt[ch].times,values:pt[ch].values}:null; const b=rawT[ch]?{times:rawT[ch].times,values:rawT[ch].values}:null
    if(JSON.stringify(a)!==JSON.stringify(b))tableMismatches++
  }
}
const outDir=path.join(root,'native','assets','client-extra');fs.mkdirSync(outDir,{recursive:true})
const outPath=path.join(outDir,'orbitals-all.json')
fs.writeFileSync(outPath,JSON.stringify({schema:1,source:{archive,archiveSha256:crypto.createHash('sha256').update(wad).digest('hex'),skin:'DATA/Characters/Lux/Skins/Skin7.bin',extractionScript:'native/extract-client-orbitals.mjs'},stats:{...stats,persistentCompared:persistentCount,persistentBaseMismatches:baseMismatches,persistentTableMismatches:tableMismatches},forms:orbitals}))
console.log(JSON.stringify({out:outPath,bytes:fs.statSync(outPath).size,stats:{...stats,persistentCompared:persistentCount,persistentBaseMismatches:baseMismatches,persistentTableMismatches:tableMismatches}},null,2))
