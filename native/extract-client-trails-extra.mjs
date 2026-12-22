// Read-only client extraction of audited VfxPrimitiveArbitraryTrail metadata for the 76 recovered systems.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {systems,systemPath,fnv,archive,wad} from 'file:///C:/Users/m3evo/Documents/ChatGPT/Elementalist%20Lux%20fan%20story/dev/league.mjs'
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const id=s=>fnv(s).toString(16).padStart(8,'0')
const read=(o,n)=>o?.[id(n)]
const value=o=>o?.b4b427aa??o?.bc037de7?.['34474c3b']?.[0]
function curveSpec(raw){
  const cr=raw?.bc037de7
  const times=cr?.['5d68eeb5'],values=cr?.['34474c3b']
  if(!Array.isArray(times)||!Array.isArray(values)||times.length<=1)return null
  return [times.map(Number),values.map(v=>Array.isArray(v)?v.map(Number):Number(v))]
}
const records={}, summary=[]
for(const s of systems){
  const sp=systemPath(s)||'',name=s.ecf1c6bc.replace(/^Lux_Skin07_/i,'').toLowerCase()
  if(/^(i_|q_|w_|e_|r_|ba_|transform_|dance_|taunt_|joke_|mote_|p_)/.test(name))continue
  const form=sp.match(/Gear\/Lux(\w+)\//)?.[1]||'Light'
  for(const o of (s['868eb76a']||[]).filter(Boolean)){
    const prim=read(o,'primitive'); if(prim?.$!=='5705625a')continue
    const mt=prim['5e661fd4']||{}
    const trail={hash:mt.$||null,mode:mt['ac59cf4b']??0,cutoff:mt['ee88201d']??mt['6b62f120']??0,maxAddedPerFrame:mt['27abb06d']??0,smoothingMode:mt['6b16b5e6']??0,birthTilingSize:value(mt['1a9daeb4'])||[0,0,0]}
    if(trail.hash!=='00c2a390'||trail.mode!==1)continue
    const emitterName=read(o,'emitterName'),texPath=read(o,'texture'),ss=read(o,'spawnShape')
    const rec={
      emitterName,system:name,emitterHash:null,texturePath:texPath||null,primitive:'VfxPrimitiveArbitraryTrail',primitiveHash:prim.$,
      trail,
      birthVelocity:value(read(o,'birthVelocity'))||[0,0,0], birthAcceleration:value(read(o,'birthAcceleration'))||[0,0,0],
      velocity:curveSpec(read(o,'velocity')),
      birthRotation0:value(read(o,'birthRotation0'))||[0,0,0], birthScale0:value(read(o,'birthScale0'))||[1,1,0],
      scale0:curveSpec(read(o,'scale0')), birthColor:value(read(o,'birthColor'))||[1,1,1,1], color:curveSpec(read(o,'color')),
      rate:value(read(o,'rate'))??1, particleLifetime:value(read(o,'particleLifetime'))??1, blendMode:read(o,'blendMode')??4,
      spawnShape:ss&&ss.e5f268dd!==undefined?{hash:ss.$||null,offset:value(ss.e5f268dd)||[0,0,0]}:null,
      birthUvScrollRate:value(read(o,'birthUVScrollRate'))||[0,0],
      emitterUvScrollRate:value(read(o,'emitterUvScrollRate'))||[0,0],
      birthUVOffset:value(read(o,'birthUVOffset'))||[0,0]
    }
    records[form]??={};records[form][name]??={};records[form][name][emitterName]=rec
    summary.push({form,system:name,emitter:emitterName,trailMode:trail.mode,cutoff:trail.cutoff})
  }
}
const outDir=path.join(root,'native','assets','client-extra');fs.mkdirSync(outDir,{recursive:true})
const out=path.join(outDir,'trail-kind-extra.json')
fs.writeFileSync(out,JSON.stringify({schema:1,source:{archive,archiveSha256:crypto.createHash('sha256').update(wad).digest('hex'),skin:'DATA/Characters/Lux/Skins/Skin7.bin',extractionScript:'native/extract-client-trails-extra.mjs'},records,summary}))
console.log(JSON.stringify({out,bytes:fs.statSync(out).size,records:summary.length,byForm:Object.fromEntries(Object.entries(records).map(([f,x])=>[f,Object.values(x).reduce((a,y)=>a+Object.keys(y).length,0)]))},null,2))
