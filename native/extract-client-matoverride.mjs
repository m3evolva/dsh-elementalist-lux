// Read-only KR/CN client extraction of raw MatOverride material-animation records.
// Writes only derived workspace assets: material-overrides.json + new atlas tile files.
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {createRequire} from 'node:module'
const library='file:///C:/Users/m3evo/Documents/ChatGPT/Elementalist%20Lux%20fan%20story/dev/league.mjs'
const textureLibrary='file:///C:/Users/m3evo/Documents/ChatGPT/Elementalist%20Lux%20fan%20story/dev/texture.mjs'
const {h64}=await createRequire(library)('xxhash-wasm')()
const root=path.dirname(fileURLToPath(import.meta.url)),atlasDir=path.join(root,'assets','vfx-atlas'),extraDir=path.join(root,'assets','client-extra')
const readJson=p=>JSON.parse(fs.readFileSync(p,'utf8'))
const sha=b=>createHash('sha256').update(b).digest('hex')
const clients={KR:['D:/Riot Games/League of Legends/Game/DATA/FINAL/Champions/Lux.wad.client','2607ea237ad1bc383510c794249e04c817830d6b8374dbc1177f2fcf993b73e2'],CN:['D:/WeGameApps/英雄联盟/Game/DATA/FINAL/Champions/Lux.wad.client','d470987a20d51a96e12af5387ddb1515265a8a039c773997398d71164a43a05a']}
const lib={}
for(const [region,[file,expected]] of Object.entries(clients)){
  process.env.LUX_WAD=file
  lib[region]=await import(library+'?matoverride-'+region)
  assert.equal(sha(lib[region].wad),expected,region+' WAD SHA256')
}
const {decode}=await import(textureLibrary+'?matoverride')
const id=s=>lib.KR.fnv(s).toString(16).padStart(8,'0')
const hex=n=>n.toString(16).padStart(8,'0')
// Parse only the public runtime header to map raw systems to final runtime fx/emitter indices.
const vfxBytes=fs.readFileSync(path.join(root,'assets','runtime','lux-vfx.bin'))
const u=(b,o)=>b.readUInt32LE(o),q=(b,o)=>Number(b.readBigUInt64LE(o))
const strAt=(b,off)=>b.toString('utf8',off,b.indexOf(0,off))
const vo=i=>q(vfxBytes,48+i*8)
const nativeFx={},nativeEmitterName=[]
for(let pi=0;pi<u(vfxBytes,8);pi++){
  const off=vo(0)+pi*28,form=strAt(vfxBytes,vo(9)+u(vfxBytes,off))
  const start=u(vfxBytes,off+4),n=u(vfxBytes,off+8)
  for(let i=start;i<start+n;i++){
    const p=vo(1)+i*12,name=strAt(vfxBytes,vo(9)+u(vfxBytes,p)),first=u(vfxBytes,p+4),count=u(vfxBytes,p+8)
    nativeFx[form+'/'+name]={form,name,index:i,first,count}
    for(let j=0;j<count;j++){const e=vo(2)+200*(first+j);nativeEmitterName[first+j]=strAt(vfxBytes,vo(9)+u(vfxBytes,e))}
  }
}
const atlasPath=path.join(atlasDir,'manifest.json')
const atlas=readJson(atlasPath)
const labels=new Map(Object.entries(atlas).map(([k,v])=>[v.name,k]))
let nextKey=Math.max(...Object.keys(atlas).map(k=>Number(k.slice(1))))+1
const textureByPath=new Map(),textureRows=[],mismatches=[]
function labelOf(p){return path.basename(p).replace(/^Lux_(?:Skin07_|Base_)/i,'').slice(0,-4)}
function texture(p){
  if(!p)return null
  if(textureByPath.has(p))return textureByPath.get(p)
  const a=lib.KR.entry(p),b=lib.CN.entry(p)
  if(!a||!b||!a.equals(b)){mismatches.push({path:p,reason:'raw texture missing or KR/CN differs'});throw new Error('MatOverride texture mismatch '+p)}
  const label=labelOf(p);let key=labels.get(label),created=false
  if(!key){key='t'+nextKey++;labels.set(label,key);created=true}
  const rgbaPath=path.join(atlasDir,key+'.rgba'),pngPath=path.join(atlasDir,key+'.png')
  if(created||!fs.existsSync(rgbaPath)||!fs.existsSync(pngPath)){
    const canvas=decode(a),w=canvas.width,h=canvas.height
    const raw=Buffer.from(canvas.getContext('2d').getImageData(0,0,w,h).data)
    assert.equal(raw.length,w*h*4,'decoded MatOverride texture size '+p)
    fs.writeFileSync(rgbaPath,raw);fs.writeFileSync(pngPath,canvas.toBuffer('image/png'))
    atlas[key]={rect:[0,0,w,h],name:label,file:key+'.png',rgbaFile:key+'.rgba',rgbaBytes:raw.length,rowPitch:w*4}
  }
  const row={path:p,label,key,createdNow:created,bytes:a.length,sha256:sha(a),rgbaSha256:sha(fs.readFileSync(rgbaPath))}
  textureRows.push(row);textureByPath.set(p,row);return row
}
const systems=[],records=[],rawBySystem={}
let rawOverrideEmitters=0,ignoredEmpty=0
for(const kr of lib.KR.systems){
  const h=hex(kr.id),cn=lib.CN.skin.entries.find(x=>hex(x.id)===h)
  assert(cn,'CN missing system '+h)
  const source=kr.e7638138,form=source.match(/Gear\/Lux(\w+)\//)?.[1]||'Light',name=kr.ecf1c6bc.replace(/^Lux_Skin07_/i,'').toLowerCase()
  const fx=nativeFx[form+'/'+name]
  assert(fx,'native fx missing '+form+'/'+name+' ('+source+')')
  const raw=kr['868eb76a']||[],rawCN=cn['868eb76a']||[]
  assert.equal(raw.length,rawCN.length,'emitter slots '+source)
  let j=0,systemRecords=0
  for(let slot=0;slot<raw.length;slot++){
    const e=raw[slot],ce=rawCN[slot]
    if(!e){assert(!ce);continue}
    const emitter=String(e['3d25b8ce']||''),runtimeIndex=fx.first+j++
    assert.equal(runtimeIndex,j+fx.first-1)
    assert.equal(emitter,String(ce['3d25b8ce']||''),'emitter name '+source+'/'+slot)
    assert.equal(nativeEmitterName[runtimeIndex],emitter,'runtime emitter mismatch '+source+'/'+emitter+' expected '+runtimeIndex)
    const a=e['332b2c86'],ca=ce['332b2c86']
    if(a&&ca){
      // The CN BIN serializes texture path strings as 64-bit FNV hashes; resolve them against KR's
      // path strings and assert that every hash is the exact lowercase-FNV of that path.
      const normalize=r=>Object.fromEntries(Object.entries(r).map(([k,val])=>{
        if(k==='$'||typeof val!=='string')return [k,val]
        if(/^[0-9a-f]{16}$/.test(val)){
          const pathMatch=Object.values(a).map(x=>x[k]).find(p=>typeof p==='string'&&! /^[0-9a-f]{16}$/.test(p))
          // Find the same record index's KR field below; handled after mapping by caller.
          return [k,val]
        }
        return [k,val]
      }))
      // Compare record-by-record so each CN hash is checked against its own KR path.
      assert.equal(a.length,ca.length,'MatOverride record count '+source+'/'+emitter)
      for(let ri=0;ri<a.length;ri++){
        const krRec=a[ri],cnRec=ca[ri],krNorm={...krRec}
        for(const k of ['a24d4513','18258575'])if(typeof krRec[k]==='string'&&/^[0-9a-f]{1,16}$/.test(cnRec[k]||'')){
          assert.equal(h64(krRec[k].toLowerCase()).toString(16),cnRec[k],'CN path hash '+krRec[k]);krNorm[k]=cnRec[k]
        }
        assert.deepEqual(krNorm,cnRec,'KR/CN MatOverride parity '+source+'/'+emitter+' record '+ri)
      }
    }else assert.equal(a??null,ca??null,'KR/CN MatOverride null parity '+source+'/'+emitter)
    if(!a)continue
    rawOverrideEmitters++;let recIndex=0
    for(const r of a){
      recIndex++
      const destPath=r.a24d4513||'',blendPath=r['18258575']||'',target=r['30edbb67']||''
      const valid=Boolean(destPath||blendPath)
      if(!valid){ignoredEmpty++;continue}
      const dest=texture(destPath||null),blend=texture(blendPath||null)
      const row={emitterIndex:runtimeIndex,form,system:name,rawSystem:kr.ecf1c6bc,rawPath:source,emitter,target,
        destTexture:dest?.key||'',blendTexture:blend?.key||'',directReplace:!blendPath,
        rawOrder:r['94e4e309']??null,rawStrength:r['768e1c18']??null,rawMode:r['54b3b593']??null,
        rawRecord:recIndex,source:'KR+CN '+source+'/868eb76a/'+slot+'/332b2c86/'+recIndex,status:'confirmed'}
      records.push(row);systemRecords++
    }
    // Retain a small raw parity digest for every emitter with overrides.
    rawBySystem[name+'/'+emitter]={form,system:name,rawSystem:kr.ecf1c6bc,emitterIndex:runtimeIndex,emitter,rawRecords:a.length,validRecords:systemRecords,raw:a}
  }
  if(systemRecords)systems.push({form,system:name,rawSystem:kr.ecf1c6bc,rawPath:source,fxIndex:fx.index,emitters:raw.filter(Boolean).length,records:systemRecords})
}
assert.equal(rawOverrideEmitters,71)
assert(records.length>0)
// Assign atlas tile indices in the exporter's order.
const ordered=Object.keys(atlas).sort((a,b)=>Number(a.slice(1))-Number(b.slice(1)))
const atlasIndex=new Map(ordered.map((k,i)=>[k,i]))
for(const r of records){r.destTile=r.destTexture?atlasIndex.get(r.destTexture):-1;r.blendTile=r.blendTexture?atlasIndex.get(r.blendTexture):-1;assert(r.destTile>=0)}
for(const t of textureRows){t.tile=atlasIndex.get(t.key)}
const sorted=Object.fromEntries(ordered.map(k=>[k,atlas[k]]))
fs.writeFileSync(atlasPath,JSON.stringify(sorted,null,2))
const out={schema:1,source:{extractor:'native/extract-client-matoverride.mjs',clients,skin:'DATA/Characters/Lux/Skins/Skin7.bin',rawSkinSha256:sha(lib.KR.entry('DATA/Characters/Lux/Skins/Skin7.bin')),rawSkinCnSha256:sha(lib.CN.entry('DATA/Characters/Lux/Skins/Skin7.bin'))},
  summary:{systems:systems.length,overrideEmitters:rawOverrideEmitters,records:records.length,ignoredEmptyRecords:ignoredEmpty,targeted:records.filter(r=>r.target).length,global:records.filter(r=>!r.target).length,directReplace:records.filter(r=>r.directReplace).length,transitionDestPlusBlend:records.filter(r=>!r.directReplace).length,uniqueTextures:textureRows.length,tilesNow:ordered.length},
  systems,records,textures:textureRows}
fs.writeFileSync(path.join(extraDir,'material-overrides.json'),JSON.stringify(out,null,2)+'\n')
const evidence={...out,records:undefined,rawBySystem:undefined,parity:'KR/CN raw MatOverride arrays deep-equal for all systems; all referenced raw texture bytes equal.',textureTileList:textureRows.map(t=>({key:t.key,tile:t.tile,label:t.label,path:t.path,sha256:t.sha256,createdNow:t.createdNow}))}
fs.mkdirSync(path.join(root,'evidence'),{recursive:true})
fs.writeFileSync(path.join(root,'evidence','client-matoverride-audit.json'),JSON.stringify(evidence,null,2)+'\n')
console.log(JSON.stringify({summary:out.summary,atlasTiles:ordered.length,newTextures:textureRows.filter(t=>t.createdNow).length,files:['native/assets/client-extra/material-overrides.json','native/assets/vfx-atlas/manifest.json']},null,2))
