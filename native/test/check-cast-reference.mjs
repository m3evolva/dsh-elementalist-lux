// Compare projected native geometry with the three pure functions from the supplied
// portrait reference. No graphics API or JavaScript renderer is started.
import fs from 'node:fs'
import path from 'node:path'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import {runInNewContext} from 'node:vm'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
process.chdir(fileURLToPath(new URL('../../',import.meta.url)))
const base=process.argv.includes('--probe')?'native/build/probe/':'native/evidence/runtime/'
const {Matrix4,Vector3,Quaternion,REVISION}=createRequire('file:///C:/Users/m3evo/Documents/ChatGPT/Elementalist%20Lux%20fan%20story/dev/league.mjs')('three')
const hashes={}
function load(file){
  const b=fs.readFileSync(file)
  hashes[file]=createHash('sha256').update(b).digest('hex')
  return b.toString().replaceAll('\r','')
}
const ref=load('src/gl-light-r.js'),compile=load('src/gl-compile.js'),view=load('src/gl-character-view.js')
const samples=JSON.parse(load(base+'cast-samples.json'))
const ctx={Matrix4,Vector3,Quaternion}
for(const [text,name] of [[ref,'castPlaneMatrix'],[ref,'computeLightRCast'],[compile,'layoutBeam']]){
  const start=text.indexOf('export function '+name+'('),end=text.indexOf('\n}',start)
  assert(start>=0&&end>start)
  runInNewContext(text.slice(start+7,end+2),ctx)
}
function line(text,token){const l=text.split('\n').find(l=>l.trim().startsWith(token));assert(l,token);return l}
const camera=runInNewContext([line(ref,'const clamp='),line(view,'const ease='),line(view,'let facingYaw='),
 '(time,W,H)=>{', "const clip='Spell4',angry=false",line(view,'let yaw=facingYaw'),line(view,"if(clip==='Spell4')"),
 line(view,'const S=W/3.12'), 'return {yaw,pitch,focus,baseY,cx,scale:S}}'].join(';\n'),ctx)
const errors={},emitters=new Set()
let draws=0
const compare=(name,x,y)=>{const error=Math.max(...x.map((v,i)=>Math.abs(v-y[i])));assert(Number.isFinite(error));errors[name]=Math.max(errors[name]||0,error)}
for(const s of samples){
  const {time,W,H}=s,weapon=new Matrix4().set(...s.weapon),weaponPos=new Vector3(),weaponQuat=new Quaternion(),scale=new Vector3()
  weapon.decompose(weaponPos,weaponQuat,scale)
  const c=ctx.computeLightRCast({time,W,H,camera:camera(time,W,H),weaponPos,weaponQuat,bodyPos:new Vector3(...s.body),shrink:Math.abs(scale.y)})
  const p=ctx.castPlaneMatrix(c.dir,c.compression)
  compare('coefficients',[s.dir,s.compression,s.ringScale,s.enter],[c.dir,c.compression,c.ringScale,c.enter])
  compare('weaponPx',s.origin,[c.x,c.y]);compare('bodyPx',s.bodyXY,[c.bodyX,c.bodyY])
  compare('endPx',s.end,[c.endX,c.endY])
  for(const [axis,i] of [[s.planeX,0],[s.planeY,3]])compare('planePx',axis,[c.x+p[i]*100*c.unit,c.y+p[i+1]*100*c.unit])
  for(const [index,width,...values] of s.beams){
    const b=ctx.layoutBeam({width},{x:c.x,y:c.y,direction:c.dir,length:c.length})
    emitters.add(index);draws++;compare('beamCenterAndSizePx',values,[b.x,b.y,b.w,b.h])
  }
}
const result={status:'approximate',description:'Projection and layout given native joint transforms and widths. Does not verify game camera, triggers, pixel appearance or PRNG.',hashes,
  three:REVISION,samples:samples.length,spins:samples.filter(x=>x.spin).length,emitters:emitters.size,draws,maxAbsoluteErrors:errors,
  passed:emitters.size===115&&errors.coefficients<.0001&&Object.values(errors).every(x=>x<.002)}
fs.writeFileSync(path.join(base,'cast-reference.json'),JSON.stringify(result,null,2)+'\n')
console.log(result)
assert(result.passed)

