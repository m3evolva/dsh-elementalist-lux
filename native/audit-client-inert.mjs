// Read-only check of raw client definitions for emitters the native compiler classifies as source-inert.
// Run with LUX_WAD pointing at a KR or CN Lux.wad.client; writes only the requested workspace output JSON.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {entry,skin,systems,systemPath,fnv,archive,wad} from 'file:///C:/Users/m3evo/Documents/ChatGPT/Elementalist%20Lux%20fan%20story/dev/league.mjs'
const id=s=>fnv(s).toString(16).padStart(8,'0')
const read=(o,n)=>o?.[id(n)]
const value=o=>o?.b4b427aa??o?.bc037de7?.['34474c3b']?.[0]
const outArg=process.argv.indexOf('--out'); const outPath=outArg>=0?process.argv[outArg+1]:null
if(!outPath)throw Error('usage: node audit-client-inert.mjs --out <json>')
const missingTexture=[], birthAlphaZero=[], bothMissing=[], extras=[]
for(const s of systems){
  const sp=systemPath(s)||''
  const name=s.ecf1c6bc.replace(/^Lux_Skin07_/i,'').toLowerCase()
  const form=sp.match(/Gear\/Lux(\w+)\//)?.[1]||'Light'
  const selected=/^(i_|q_|w_|e_|r_|ba_|transform_|dance_|taunt_|joke_|mote_|p_)/.test(name)
  const defs=(s['868eb76a']||[]).filter(Boolean)
  if(!selected)extras.push({form,name,path:sp,emitters:defs.length})
  for(const o of defs){
    const en=read(o,'emitterName'), tex=read(o,'texture'), birth=value(read(o,'birthColor'))
    const prim=read(o,'primitive')
    const base={form,fx:name,emitter:en,rawClientSystemPath:sp,primitive:prim?.$||null}
    if(!tex)missingTexture.push({...base,rawTextureProperty:null,rawTextureFields:Object.keys(o).filter(k=>/texture|tex|mask/i.test(k)),rawKeys:Object.keys(o)})
    if(Array.isArray(birth)&&birth.length>3&&birth[3]===0)birthAlphaZero.push({...base,rawBirthColor:birth,rawBirthColorField:value(read(o,'birthColor'))})
    if(!tex&&Array.isArray(birth)&&birth.length>3&&birth[3]===0)bothMissing.push({...base,rawBirthColor:birth})
  }
}
const report={schema:1,kind:'lux-native-client-inert-resource-audit',archive,archiveSha256:crypto.createHash('sha256').update(wad).digest('hex'),skinEntries:skin.entries.length,rawSystems:systems.length,rawEmitters:systems.reduce((a,s)=>a+((s['868eb76a']||[]).filter(Boolean).length),0),extraSystems:extras.length,extraEmitters:extras.reduce((a,s)=>a+s.emitters,0),rawMissingTextureCount:missingTexture.length,rawBirthAlphaZeroCount:birthAlphaZero.length,rawBothCount:bothMissing.length,missingTexture,birthAlphaZero,extras:extras.map(e=>`${e.form}/${e.name}`),note:'Raw client fields inspected read-only; missingTexture entries have no texture property in this archive. birthAlphaZero entries have authored birthColor alpha 0 in the raw property graph.'}
fs.writeFileSync(outPath,JSON.stringify(report,null,2))
console.log(JSON.stringify({archive:report.archive,sha256:report.archiveSha256,rawSystems:report.rawSystems,rawEmitters:report.rawEmitters,extraSystems:report.extraSystems,extraEmitters:report.extraEmitters,rawMissingTextureCount:report.rawMissingTextureCount,rawBirthAlphaZeroCount:report.rawBirthAlphaZeroCount,out:outPath},null,2))
