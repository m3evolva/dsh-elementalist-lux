// Read-only extraction of raw client spawnShape definitions for all 456 Skin7 systems.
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
function curveAny(raw){
  const cr=raw?.bc037de7; const times=cr?.['5d68eeb5'],values=cr?.['34474c3b']
  if(!Array.isArray(times)||!Array.isArray(values)||times.length===0||values.length===0)return null
  return {times:arr(times),values:arr(values)}
}
function tablesAny(raw){
  const tabs=raw?.bc037de7?.a7084719
  if(!Array.isArray(tabs))return []
  return tabs.map(t=>{
    const times=t?.['40c351da'],values=t?.['e44b7382']
    return Array.isArray(times)&&Array.isArray(values)&&times.length&&values.length?{times:arr(times),values:arr(values)}:null
  })
}
function convert(ss){
  const t=ss.$
  if(t==='ee39916f')return {type:'point',base:arr(value(ss.e5f268dd))||[0,0,0]}
  if(t==='3dbe415d')return {type:'sphere',flags:ss['9c677a2c']??0,radius:ss['0dba4cb3']??0}
  if(t==='12ab94a6')return {type:'cylinder',flags:ss['9c677a2c']??0,radius:ss['0dba4cb3']??0,height:ss['d5bdbb42']??0}
  if(t==='ba945ee1')return {type:'box',flags:ss['9c677a2c']??0,size:arr(ss['23a0d95c'])||[0,0,0]}
  if(t==='4f4e2ed7'){
    const v=ss.e5f268dd, c=curveAny(v)
    const out={type:'legacy',base:arr(value(v))||[0,0,0],times:c?c.times:null,values:c?c.values:null,tables:tablesAny(v)}
    out.angles=(ss['07f41838']||[]).map(a=>{
      if(!a||typeof a!=='object')return {base:1,times:null,values:null,tables:[]}
      const ac=curveAny(a)
      return {base:value(a)??1,times:ac?ac.times:null,values:ac?ac.values:null,tables:tablesAny(a)}
    })
    out.axes=Array.isArray(ss['d1789c65'])?ss['d1789c65'].map(arr):[]
    return out
  }
  return null
}
const shapes={}, stats={emitters:0,types:{},mapped:[]}
for(const s of systems){
  const sp=systemPath(s)||'',name=s.ecf1c6bc.replace(/^Lux_Skin07_/i,'').toLowerCase()
  const form=sp.match(/Gear\/Lux(\w+)\//)?.[1]||'Light'
  const defs=(s['868eb76a']||[]).filter(Boolean)
  defs.forEach((o,idx)=>{
    const ss=read(o,'spawnShape'); if(!ss||typeof ss!=='object'||!ss.$)return
    const sh=convert(ss); if(!sh)return
    shapes[form]??={};shapes[form][name]??={};shapes[form][name][String(idx)]={spawnShape:sh}
    stats.emitters++;stats.types[sh.type]=(stats.types[sh.type]||0)+1
  })
}
const persist=JSON.parse(fs.readFileSync(path.join(root,'src','persistent-probability-data.json'),'utf8'))
let compareCount=0, mismatches=[]
for(const [form,sysMap] of Object.entries(persist.forms))for(const [sysName,idxMap] of Object.entries(sysMap))for(const [idx,info] of Object.entries(idxMap)){
  if(!info.spawnShape)continue;compareCount++
  const raw=shapes[form]?.[sysName]?.[idx]?.spawnShape
  if(JSON.stringify(raw)!==JSON.stringify(info.spawnShape))mismatches.push({form,system:sysName,idx,json:info.spawnShape,raw})
}
const outDir=path.join(root,'native','assets','client-extra');fs.mkdirSync(outDir,{recursive:true})
const outPath=path.join(outDir,'spawn-shapes-all.json')
fs.writeFileSync(outPath,JSON.stringify({schema:1,source:{archive,archiveSha256:crypto.createHash('sha256').update(wad).digest('hex'),skin:'DATA/Characters/Lux/Skins/Skin7.bin',extractionScript:'native/extract-client-spawn-shapes.mjs'},stats:{emitters:stats.emitters,types:stats.types,persistentCompared:compareCount,persistentMismatches:mismatches.length},forms:shapes}))
console.log(JSON.stringify({out:outPath,bytes:fs.statSync(outPath).size,emitters:stats.emitters,types:stats.types,persistentCompared:compareCount,persistentMismatches:mismatches.slice(0,3)},null,2))
