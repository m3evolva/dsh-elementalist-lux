// Read-only dual-client parity audit of raw Skin7 fields integrated into native supplemental packs.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {systems,systemPath,fnv,archive,wad} from 'file:///C:/Users/m3evo/Documents/ChatGPT/Elementalist%20Lux%20fan%20story/dev/league.mjs'
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const id=s=>fnv(s).toString(16).padStart(8,'0')
const canon=v=>{
  if(v===null||typeof v!=='object')return v
  if(Array.isArray(v))return v.map(canon)
  const o={};for(const k of Object.keys(v).sort())o[k]=canon(v[k]);return o
}
const sha=v=>crypto.createHash('sha256').update(JSON.stringify(canon(v))).digest('hex')
const raw=(o,n)=>o?.[id(n)]
const fields=[['particleLifetime','particleLifetime'],['birthScale0','birthScale0'],['birthColor','birthColor'],['birthRotation0','birthRotation0'],['birthRotationalVelocity0','birthRotationalVelocity0'],['birthUvScrollRate','birthUVScrollRate'],['rate','rate'],['birthUVOffset','birthUVOffset'],['uvScale','uvScale']]
const motionFields=['birthVelocity','birthDrag','worldAcceleration','birthAcceleration','velocity']
const counts={emitters:0,emitterPosition:0,spawnShape:0,orbital:0,attributeProbabilityEmitters:0,motionProbabilityEmitters:0,arbitraryTrail:0,arbitraryTrailWithMetadata:0}
const attrByField={},motionByField={}
const tuples={emitterPosition:[],spawnShape:[],orbital:[],trail:[],attributeProb:[],motionProb:[]}
for(const s of systems){
  const sp=systemPath(s)||'',name=s.ecf1c6bc.replace(/^Lux_Skin07_/i,'').toLowerCase(),form=sp.match(/Gear\/Lux(\w+)\//)?.[1]||'Light'
  const defs=(s['868eb76a']||[]).filter(Boolean)
  defs.forEach((o,idx)=>{
    counts.emitters++
    const ep=o['563d4a22']; if(ep!==undefined){counts.emitterPosition++;tuples.emitterPosition.push([form,name,idx,ep])}
    const ss=o['3bf0b4ed']; if(ss!==undefined){counts.spawnShape++;tuples.spawnShape.push([form,name,idx,ss])}
    const orb=o['51433ef4']; if(orb!==undefined){counts.orbital++;tuples.orbital.push([form,name,idx,orb])}
    let hasAttr=false
    for(const [outName,rawName] of fields){
      const obj=raw(o,rawName),tabs=obj?.bc037de7?.a7084719??obj?.a7084719
      if(!Array.isArray(tabs)||!tabs.some(t=>Array.isArray(t?.['40c351da'])&&t['40c351da'].length&&Array.isArray(t?.['e44b7382'])&&t['e44b7382'].length))continue
      hasAttr=true;attrByField[outName]=(attrByField[outName]||0)+1
      tuples.attributeProb.push([form,name,idx,outName,tabs])
    }
    if(hasAttr)counts.attributeProbabilityEmitters++
    let hasMotion=false
    for(const f of motionFields){
      const obj=raw(o,f),tabs=obj?.bc037de7?.a7084719??obj?.a7084719
      if(!Array.isArray(tabs)||!tabs.some(t=>Array.isArray(t?.['40c351da'])&&t['40c351da'].length&&Array.isArray(t?.['e44b7382'])&&t['e44b7382'].length))continue
      hasMotion=true;motionByField[f]=(motionByField[f]||0)+1;tuples.motionProb.push([form,name,idx,f,tabs])
    }
    if(hasMotion)counts.motionProbabilityEmitters++
    const prim=raw(o,'primitive'); if(prim?.$==='5705625a'||prim?.$==='287851b9'){counts.arbitraryTrail++;if(prim['5e661fd4']){counts.arbitraryTrailWithMetadata++;tuples.trail.push([form,name,idx,prim.$,'5e661fd4',prim['5e661fd4']])}}
  })
}
const out={schema:1,archive,archiveSha256:crypto.createHash('sha256').update(wad).digest('hex'),counts,attributeProbabilityByField:attrByField,motionProbabilityByField:motionByField,sha256:{emitterPosition:sha(tuples.emitterPosition),spawnShape:sha(tuples.spawnShape),orbital:sha(tuples.orbital),arbitraryTrailMetadata:sha(tuples.trail),attributeProbabilities:sha(tuples.attributeProb),motionProbabilities:sha(tuples.motionProb)}}
const args=process.argv.slice(2),outIdx=args.indexOf('--out');const outPath=outIdx>=0?args[outIdx+1]:path.join(root,'native','evidence','client-extra-parity.json')
fs.mkdirSync(path.dirname(outPath),{recursive:true});fs.writeFileSync(outPath,JSON.stringify(out,null,2)+'\n');console.log(JSON.stringify(out,null,2))
