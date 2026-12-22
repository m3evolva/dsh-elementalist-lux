// Read-only client extraction of the 76 Skin7 systems omitted by the historical selected-prefix filter.
// Writes derived native assets only into the 1.2.2 workspace; never writes to the game client.
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {entry,skin,systems,fnv,archive,wad} from 'file:///C:/Users/m3evo/Documents/ChatGPT/Elementalist%20Lux%20fan%20story/dev/league.mjs'
import {decode} from 'file:///C:/Users/m3evo/Documents/ChatGPT/Elementalist%20Lux%20fan%20story/dev/texture.mjs'

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const id=s=>fnv(s).toString(16).padStart(8,'0')
const read=(o,name)=>o?.[id(name)]
const value=o=>o?.b4b427aa??o?.bc037de7?.['34474c3b']?.[0]
function curve(o){const a=o?.bc037de7;return a?.['5d68eeb5']?.length>1?[a['5d68eeb5'],a['34474c3b']]:value(o)}
const materials={}
const slots=skin.entries.filter(e=>e.$==='27dd6361').map(e=>e['639b0013'])
for(const gear of slots){
  const gfx=gear['45ff5904']
  if(!gfx?.d6a00df6)continue
  const skn=entry(gfx.d6a00df6)
  if(!skn||skn.toString('ascii',0,4)!=='r3d2')continue
  const n=skn.readUInt32LE(8)
  for(let i=0;i<n;i++){
    const p=12+80*i,name=skn.toString('ascii',p,p+64).split('\0')[0]
    materials[id(name)]=name
  }
}
const atlasDir=path.join(root,'native','assets','vfx-atlas')
const atlasManifestPath=path.join(atlasDir,'manifest.json')
const atlasManifest=JSON.parse(fs.readFileSync(atlasManifestPath,'utf8'))
const existingLabels=new Map(Object.entries(atlasManifest).map(([k,v])=>[v.name,k]))
const meshManifest=JSON.parse(fs.readFileSync(path.join(root,'native','assets','vfx-meshes','manifest.json'),'utf8'))
const existingMeshes=new Set(Object.keys(meshManifest.meshes))
let nextKey=Math.max(...Object.keys(atlasManifest).map(k=>Number(k.replace(/^t/,''))))+1
const textures=new Map(), texturePaths=new Map(), newTexturePaths=[]
function labelOf(file){return file.split('/').pop().replace(/^Lux_(?:Skin07_|Base_)/i,'').slice(0,-4)}
function token(p){
  if(!p||!p.toLowerCase().endsWith('.tex'))return
  if(!textures.has(p)){
    const label=labelOf(p)
    let key=existingLabels.get(label)
    if(!key){key='t'+nextKey++;existingLabels.set(label,key);newTexturePaths.push({path:p,label,key})}
    textures.set(p,key);texturePaths.set(p,{path:p,label,key})
  }
  return textures.get(p)
}
function model(p){
  if(!p?.toLowerCase().endsWith('.scb'))return
  const key=p.split('/').at(-1).replace(/^Lux_(Skin07|Base)_/i,'').replace(/\.scb$/i,'')
  if(!existingMeshes.has(key))throw Error('new client mesh not present in native vfx-meshes manifest: '+key+' ('+p+')')
  return key
}
function emitter(o){
  const prim=read(o,'primitive'),mesh=prim?.['0d89732d'],mul=read(o,'textureMult')
  const targets=mesh?.db63db58?.map(h=>materials[h]).filter(Boolean)
  const sprite=read(o,'texture'),kind=({a4aea2a5:'skin','68753673':'beam','5705625a':'trail','4beb81fd':'ground','8594e839':'mesh'})[prim?.$]
  const info={name:read(o,'emitterName'),kind,targets,model:model(mesh?.d467e8c0),texture:token(sprite),mask:token(read(mul,'textureMult')),blend:read(o,'blendMode'),
    size:value(read(o,'birthScale0')),sizes:curve(read(o,'scale0')),velocity:value(read(o,'birthVelocity')),
    angle:value(read(o,'birthRotation0')),spin:value(read(o,'birthRotationalVelocity0')),location:value(o['3bf0b4ed']?.e5f268dd)??o['3bf0b4ed']?.e5f268dd,
    birth:value(read(o,'birthColor')),colors:curve(read(o,'color')),rate:value(read(o,'rate')),life:value(read(o,'particleLifetime')),once:read(o,'isSingleParticle'),
    offset:value(read(o,'birthUVOffset')),scroll:value(read(o,'birthUVScrollRate')),scale:read(o,'texDiv'),
    scroll2:value(read(mul,'birthUVScrollRateMult')),scale2:mul?.['164b5733'],offset2:value(read(mul,'birthUVOffsetMult')),
    frames:read(o,'numFrames'),fps:read(o,'frameRate'),first:read(o,'startFrame'),delay:read(o,'timeBeforeFirstEmission'),until:read(o,'lifetime'),
    wings:mesh?.d467e8c0?.endsWith('_I_Wings.scb')||undefined}
  if(info.kind==='skin'&&!info.targets?.length&&sprite?.endsWith('Magma_Lines.tex'))info.targets=['Magma_Lines']
  if(!Array.isArray(info.location))delete info.location
  return info
}
const extra={}, forms={}, kinds={}, summary=[]
for(const e of systems){
  const form=e.e7638138.match(/Gear\/Lux(\w+)\//)?.[1]||'Light'
  const name=e.ecf1c6bc.replace(/^Lux_Skin07_/i,'').toLowerCase()
  const selected=/^(i_|q_|w_|e_|r_|ba_|transform_|dance_|taunt_|joke_|mote_|p_)/.test(name)
  if(selected)continue
  const defs=(e['868eb76a']||[]).filter(Boolean).map(emitter)
  extra[form]??={}; extra[form][name]=defs
  forms[form]=[...(forms[form]||[]),name]
  for(const d of defs)kinds[d.kind||'sprite']=(kinds[d.kind||'sprite']||0)+1
  summary.push({form,name,path:e.e7638138,emitters:defs.length})
}
const textureExport=[]
for(const t of newTexturePaths){
  const b=entry(t.path)
  if(!b)throw Error('missing client texture '+t.path)
  const canvas=decode(b),w=canvas.width,h=canvas.height
  const raw=Buffer.from(canvas.getContext('2d').getImageData(0,0,w,h).data)
  if(raw.length!==w*h*4)throw Error('decoded texture size mismatch '+t.path)
  fs.writeFileSync(path.join(atlasDir,t.key+'.rgba'),raw)
  fs.writeFileSync(path.join(atlasDir,t.key+'.png'),canvas.toBuffer('image/png'))
  atlasManifest[t.key]={rect:[0,0,w,h],name:t.label,file:t.key+'.png',rgbaFile:t.key+'.rgba',rgbaBytes:raw.length,rowPitch:w*4}
  textureExport.push({key:t.key,label:t.label,path:t.path,width:w,height:h,sha256:createHash('sha256').update(raw).digest('hex')})
}
const sortedManifest=Object.fromEntries(Object.entries(atlasManifest).sort((a,b)=>Number(a[0].replace(/^t/,''))-Number(b[0].replace(/^t/,''))))
fs.writeFileSync(atlasManifestPath,JSON.stringify(sortedManifest,null,2))
const outDir=path.join(root,'native','assets','client-extra');fs.mkdirSync(outDir,{recursive:true})
const wadHash=createHash('sha256').update(wad).digest('hex')
const payload={schema:1,source:{archive,archiveSha256:wadHash,skin:'DATA/Characters/Lux/Skins/Skin7.bin',extractionScript:'native/extract-client-extras.mjs'},filter:'complement of /^(i_|q_|w_|e_|r_|ba_|transform_|dance_|taunt_|joke_|mote_|p_)/',
  parts:slots.length,systems:systems.length,omittedSystems:summary.length,emitters:summary.reduce((a,s)=>a+s.emitters,0),kinds,forms,summary,
  newTextures:textureExport,reusedTexturePaths:[...texturePaths.values()].filter(t=>!newTexturePaths.some(n=>n.path===t.path)).map(t=>({path:t.path,label:t.label,key:t.key})),
  extra}
fs.writeFileSync(path.join(outDir,'extra-systems.json'),JSON.stringify(payload))
const auditOut=path.join(root,'native','evidence','extra-systems-audit.json');fs.writeFileSync(auditOut,JSON.stringify({...payload,extra:undefined},null,2))
console.log(JSON.stringify({omittedSystems:payload.omittedSystems,emitters:payload.emitters,kinds,newTextures:textureExport.length,totalAtlasTiles:Object.keys(sortedManifest).length,files:[path.join(outDir,'extra-systems.json'),atlasManifestPath]},null,2))
