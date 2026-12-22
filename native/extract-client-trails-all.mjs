// Read-only client extraction of audited VfxPrimitiveArbitraryTrail metadata for every Skin7 system.
// Existing base six i_wings records and the 17 recovered-system records stay authoritative; all remaining mode-1 trails are added.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {systems,systemPath,fnv,archive,wad} from 'file:///C:/Users/m3evo/Documents/ChatGPT/Elementalist%20Lux%20fan%20story/dev/league.mjs'
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const id=s=>fnv(s).toString(16).padStart(8,'0')
const read=(o,n)=>o?.[id(n)]
const value=o=>Array.isArray(o)?o:(o?.b4b427aa??o?.bc037de7?.['34474c3b']?.[0])
function curveSpec(raw){
  const cr=raw?.bc037de7
  const times=cr?.['5d68eeb5'],values=cr?.['34474c3b']
  if(!Array.isArray(times)||!Array.isArray(values)||times.length<=1)return null
  return [times.map(Number),values.map(v=>Array.isArray(v)?v.map(Number):Number(v))]
}
const base=JSON.parse(fs.readFileSync(path.join(root,'src','trail-kind-data.json'),'utf8'))
const existingExtraPath=path.join(root,'native','assets','client-extra','trail-kind-extra.json')
const existingExtra=fs.existsSync(existingExtraPath)?JSON.parse(fs.readFileSync(existingExtraPath,'utf8')):{records:{}}
const existing=new Set()
for(const src of [base.records||{},existingExtra.records||{}])for(const [form,sysMap] of Object.entries(src))for(const [sysName,emitters] of Object.entries(sysMap))for(const emitterName of Object.keys(emitters))existing.add(`${form}/${sysName}/${emitterName}`)
const records={}, summary=[]
let scanned=0, mode1=0, skippedExisting=0, skippedMode=0, inferredMode=0
for(const s of systems){
  const sp=systemPath(s)||'',name=s.ecf1c6bc.replace(/^Lux_Skin07_/i,'').toLowerCase()
  const form=sp.match(/Gear\/Lux(\w+)\//)?.[1]||'Light'
  for(const o of (s['868eb76a']||[]).filter(Boolean)){
    const prim=read(o,'primitive')
    if(!prim || (prim.$!=='5705625a' && !(prim.$==='287851b9' && prim['5e661fd4']?.$==='00c2a390')))continue
    scanned++
    const mt=prim['5e661fd4']||{}
    const modeMissing=mt['ac59cf4b']===undefined
    const trail={hash:mt.$||null,mode:modeMissing?1:mt['ac59cf4b'],cutoff:mt['ee88201d']??mt['6b62f120']??0,maxAddedPerFrame:mt['27abb06d']??0,smoothingMode:mt['6b16b5e6']??0,birthTilingSize:value(mt['1a9daeb4'])||[0,0,0]}
    if(trail.hash!=='00c2a390'||trail.mode!==1){skippedMode++;continue}
    mode1++; if(modeMissing)inferredMode++
    const emitterName=read(o,'emitterName'),texPath=read(o,'texture'),ss=read(o,'spawnShape')
    const key=`${form}/${name}/${emitterName}`
    if(existing.has(key)){skippedExisting++;continue}
    const rec={
      emitterName,system:name,emitterHash:null,texturePath:texPath||null,primitive:prim.$==='5705625a'?'VfxPrimitiveArbitraryTrail':'ClientTrailPrimitive287851b9',primitiveHash:prim.$,
      trail,
      birthVelocity:value(read(o,'birthVelocity'))||[0,0,0], birthAcceleration:value(read(o,'birthAcceleration'))||[0,0,0],
      velocity:curveSpec(read(o,'velocity')),
      birthRotation0:value(read(o,'birthRotation0'))||[0,0,0], birthScale0:value(read(o,'birthScale0'))||[1,1,0],
      scale0:curveSpec(read(o,'scale0')), birthColor:value(read(o,'birthColor'))||[1,1,1,1], color:curveSpec(read(o,'color')),
      rate:value(read(o,'rate'))??1, particleLifetime:value(read(o,'particleLifetime'))??1, blendMode:read(o,'blendMode')??4,
      spawnShape:ss&&ss.e5f268dd!==undefined?{hash:ss.$||null,offset:value(ss.e5f268dd)||[0,0,0]}:null,
      birthUvScrollRate:value(read(o,'birthUVScrollRate'))||[0,0],
      emitterUvScrollRate:value(read(o,'emitterUVScrollRate'))||[0,0],
      birthUVOffset:value(read(o,'birthUVOffset'))||[0,0]
    }
    if(modeMissing)rec.modeInferred=true
    records[form]??={};records[form][name]??={};records[form][name][emitterName]=rec
    summary.push({form,system:name,emitter:emitterName,trailMode:trail.mode,cutoff:trail.cutoff})
  }
}
const outDir=path.join(root,'native','assets','client-extra');fs.mkdirSync(outDir,{recursive:true})
const out=path.join(outDir,'trail-kind-all.json')
const stats={scannedArbitraryTrails:scanned,mode1:mode1,inferredMissingModeAsMode1:inferredMode,skippedExisting:skippedExisting,skippedMode:skippedMode,added:summary.length,totalRecordsAfterMerge:existing.size+summary.length}
fs.writeFileSync(out,JSON.stringify({schema:1,source:{archive,archiveSha256:crypto.createHash('sha256').update(wad).digest('hex'),skin:'DATA/Characters/Lux/Skins/Skin7.bin',extractionScript:'native/extract-client-trails-all.mjs'},stats,records,summary}))
console.log(JSON.stringify({out,bytes:fs.statSync(out).size,stats,byForm:Object.fromEntries(Object.entries(records).map(([f,x])=>[f,Object.values(x).reduce((a,y)=>a+Object.keys(y).length,0)]))},null,2))
