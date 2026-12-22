// Read-only audit of skin7.bin systems omitted from the historical 380-system profile set.
// Run from any directory; client archives are only read through the existing adapter.
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {entry,skin,systems,fnv} from 'file:///C:/Users/m3evo/Documents/ChatGPT/Elementalist%20Lux%20fan%20story/dev/league.mjs'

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
const atlasManifest=JSON.parse(fs.readFileSync(path.join(root,'native','assets','vfx-atlas','manifest.json'),'utf8'))
const existingLabels=new Map(Object.entries(atlasManifest).map(([k,v])=>[v.name,k]))
const meshManifest=JSON.parse(fs.readFileSync(path.join(root,'native','assets','vfx-meshes','manifest.json'),'utf8'))
const existingMeshes=new Set(Object.keys(meshManifest.meshes))
const textures=new Map(), texturePaths=new Map(), modelPaths=new Map(), meshes={}
function labelOf(file){return file.split('/').pop().replace(/^Lux_(?:Skin07_|Base_)/i,'').slice(0,-4)}
function token(p){
  if(!p||!p.toLowerCase().endsWith('.tex'))return
  if(!textures.has(p)){
    const label=labelOf(p)
    textures.set(p,existingLabels.get(label)||('x'+texturePaths.size))
    texturePaths.set(p,label)
  }
  return textures.get(p)
}
function model(p){
  if(!p?.toLowerCase().endsWith('.scb'))return
  const key=p.split('/').at(-1).replace(/^Lux_(Skin07|Base)_/i,'').replace(/\.scb$/i,'')
  if(meshes[key]||existingMeshes.has(key))return key
  modelPaths.set(key,p)
  const b=entry(p)
  if(!b||b.toString('ascii',0,8)!=='r3d2Mesh')return
  const n=b.readUInt32LE(140),m=b.readUInt32LE(144),legacy=Boolean(b.readUInt32LE(148)&1),stride=legacy?12:(b.length-192-m*100)/n
  const row=192+n*stride-(legacy&&b.readUInt32LE(148)===1?4:0)
  if(stride!==12&&stride!==16)return
  const faces=[]
  for(let f=0;f<m;f++)for(let k=0;k<3;k++){
    const r=row+f*100,i=b.readUInt32LE(r+4*k),at=180+i*12
    if(i>=n)throw Error('bad mesh index '+p)
    faces.push(b.readFloatLE(at),b.readFloatLE(at+4),b.readFloatLE(at+8),b.readFloatLE(r+76+4*k),b.readFloatLE(r+88+4*k),stride===12?1:b[180+n*12+i*4+3]/255)
  }
  meshes[key]=faces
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
const newTextures=[...texturePaths.entries()].filter(([p,l])=>!existingLabels.has(l)).map(([p,l])=>({path:p,label:l}))
const reusedTextures=[...texturePaths.entries()].filter(([p,l])=>existingLabels.has(l)).map(([p,l])=>({path:p,label:l,key:existingLabels.get(l)}))
const report={archive:'skin7.bin',rawSystems:systems.length,omittedSystems:summary.length,emitters:summary.reduce((a,s)=>a+s.emitters,0),
  kinds,forms,summary,newTextures,reusedTextures,newMeshes:[...modelPaths.keys()],extra}
const out=path.join(root,'native','evidence','extra-systems-audit.json')
fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify(report,null,2))
console.log(JSON.stringify({omittedSystems:report.omittedSystems,emitters:report.emitters,kinds,newTextures:newTextures.length,reusedTextures:reusedTextures.length,newMeshes:report.newMeshes,out},null,2))
