// Persistent native mount effects (collar / staff auras) for the GPU preview.
// Ports the companion's cloud() phase/colour/size/spread rules while emitting
// real sprite records from the original profiles instead of touching Canvas2D.
import {Matrix4,Vector3,Euler,Quaternion} from 'three'
import {profiles,system,source,color,evaluate,meshes as rawMeshes} from './effects.js'
import {modelMatrix,boxOffset,skinMask,probabilityMultiplier,deterministicUnit,motionDisplacement,motionProbabilityFactors,vectorCurveAt} from './gl-compile.js'
import clientPalettes from './client-emitter-palettes.json' with {type:'json'}
import trailKindData from './trail-kind-data.json' with {type:'json'}

const TAU=Math.PI*2,clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),phase=x=>x-Math.floor(x)
const rand=x=>phase(Math.sin(x*34.63+7)*45378.251),unit=[1,1,1]
const isMote=e=>/mote|spark|leaf|leaves|dust|smoke|flick|flake|shockwave|droplets|butterfly|breath|streak|arc_flip/i.test(`${source(e?.texture)?.label||''} ${e?.name||''}`)
const PALETTE_SOURCE={flame:'flame-trail-gradient',darkform:'darkform-gradient',storm:'storm-trail-gradient',water:'water-trail-gradient'}
const PROB_SPRITE_FIELDS=['birthScale0','birthColor','birthRotation0','birthRotationalVelocity0','birthUvScrollRate','birthUVOffset']
const orbitalQ=new Quaternion(),orbitalV=new Vector3(),orbitalM=new Matrix4()
function mat3mul(a,b){const o=new Float32Array(9);for(let c=0;c<3;c++)for(let r=0;r<3;r++)o[c*3+r]=a[r]*b[c*3]+a[3+r]*b[c*3+1]+a[6+r]*b[c*3+2];return o}
// Raw birthOrbitalVelocity (radians/sec per axis): rotate the particle's local
// position and orientation around the emitter origin by rate*age. Raw tables
// are drawn per particle/channel per the VfxEmitterDefinitionData contract.
export function orbitalMotion(e,particle,dt,life,use=true){
 if(!use||!(dt>0))return null
 const ref=e.rawProbability?.ref,info=e.rawProbability?.orbital,tables=e.rawProbability?.fields?.birthOrbitalVelocity;if(!ref||!info||!tables)return null
 const base=info.values?.length>1?vectorCurveAt({times:info.times,values:info.values},dt/Math.max(1e-6,life)):(info.base||info.values?.[0]||[0,0,0])
 const factors=[0,1,2].map(ch=>tables[ch]?probabilityMultiplier(tables[ch],deterministicUnit(ref,'birthOrbitalVelocity',particle,ch)):1)
 const rates=[0,1,2].map(ch=>(base[ch]||0)*factors[ch]),angles=rates.map(r=>r*dt)
 orbitalQ.setFromEuler(new Euler(angles[0],angles[1],angles[2],'YXZ'))
 return {ref,factors,rates,angles,q:orbitalQ.clone(),info:{base}}
}
// Raw VfxShapeLegacy emitOffset: base/dynamics sampled on particle phase and
// per-channel probability tables (shared per-particle draws approximated by
// deterministicUnit(ref,'spawnShapeOffset',slot,channel)). Replaces e.location
// for legacy-shaped particles because prepared location already equals the raw
// shape base at phase 0. The sampled turn also rotates the analytic displacement.
export function spawnShapeOffset(e,particle,phase,use=true,useRotation=true){
 const s=use?e.rawProbability?.spawnShape:null;if(!s)return null
 if(s.type==='box'){
  // VfxShapeBox volume fill (flags bit 0x1): x/y within Size as half extents
  // and z uniform through the depth; this flag also disables random turns.
  if(!((s.flags||0)&1))return null
  const offset=boxOffset(e.rawProbability.ref,particle,s.size||[0,0,0])
  return {offset,rotatedOffset:offset,factors:[1,1,1],base:[0,0,0],angles:[],axes:[],quat:new Quaternion(),rotated:false,type:'box'}
 }
 if(s.type==='point'){
  const base=(s.base||e.location||[0,0,0]).slice(),offset=base.slice()
  return {offset,rotatedOffset:offset,factors:[1,1,1],base,angles:[],axes:[],quat:new Quaternion(),rotated:false,type:'point'}
 }
 if(s.type==='sphere'||s.type==='cylinder'){
  const flags=s.flags||0,ref=e.rawProbability.ref,R=s.radius||0,total=new Quaternion()
  let px=0,py=0
  if(s.type==='sphere'){
   px=(flags&1)?R*deterministicUnit(ref,'spawnShapeRadial',particle,0):R
   total.premultiply(new Quaternion().setFromAxisAngle(new Vector3(0,1,0),2*Math.PI*deterministicUnit(ref,'spawnShapeTurn',particle,0)))
   total.premultiply(new Quaternion().setFromAxisAngle(new Vector3(0,0,1),2*Math.PI*deterministicUnit(ref,'spawnShapeTurn',particle,1)))
  }else{
   px=(flags&1)?(2*deterministicUnit(ref,'spawnShapeRadial',particle,0)-1)*R:R
   py=deterministicUnit(ref,'spawnShapeHeight',particle,0)*(s.height||0)
   total.setFromAxisAngle(new Vector3(0,1,0),2*Math.PI*deterministicUnit(ref,'spawnShapeTurn',particle,0))
  }
  const offset=[px,py,0],q=new Vector3(px,py,0).applyQuaternion(total),rotatedOffset=[q.x,q.y,q.z]
  return {offset,rotatedOffset,factors:[1,1,1],base:[0,0,0],angles:[],axes:[],quat:total,rotated:true,type:s.type}
 }
 if(s.type!=='legacy')return null
 const u=Math.max(0,Math.min(1,phase||0)),base=s.values?.length>1?vectorCurveAt({times:s.times,values:s.values},u):(s.base||[0,0,0])
 const factors=[0,1,2].map(ch=>s.tables?.[ch]?probabilityMultiplier(s.tables[ch],deterministicUnit(e.rawProbability.ref,'spawnShapeOffset',particle,ch)):1)
 const offset=[0,1,2].map(ch=>(base[ch]||0)*factors[ch]),angleInfo=[]
 const sample=t=>{const vs=t?.values,ts=t?.times;if(!vs?.length)return 0;if(vs.length===1||!ts?.length)return vs[0];const x=u;if(x<=ts[0])return vs[0];for(let i=1;i<vs.length&&i<ts.length;i++)if(x<=ts[i]){const a=vs[i-1],b=vs[i],k=(x-ts[i-1])/Math.max(1e-9,ts[i]-ts[i-1]);return a+(b-a)*k}return vs[vs.length-1]}
 const total=new Quaternion()
 if(useRotation&&s.angles?.length)for(let k=0;k<s.angles.length;k++){
  const a=s.angles[k],table=a.tables?.[0],f=table?probabilityMultiplier(table,deterministicUnit(e.rawProbability.ref,'spawnShapeAngle',particle,k)):1,deg=sample(a)*f,axis=s.axes?.[k]||[0,1,0]
  angleInfo.push({deg,axis});const len=Math.hypot(axis[0]||0,axis[1]||0,axis[2]||0);if(len>1e-7&&Math.abs(deg)>1e-7){const turn=new Quaternion().setFromAxisAngle(new Vector3((axis[0]||0)/len,(axis[1]||0)/len,(axis[2]||0)/len),deg*Math.PI/180);total.premultiply(turn)}
 }
 const rotatedOffset=useRotation?[0,1,2].map((_,i)=>new Vector3(offset[0],offset[1],offset[2]).applyQuaternion(total)['xyz'[i]]):offset.slice()
 return {offset,rotatedOffset,factors,base:base.slice(),angles:angleInfo.map(a=>a.deg),axes:angleInfo.map(a=>a.axis),quat:total,rotated:useRotation&&angleInfo.length>0}
}

export function computeMountAnchors({form='Light',nodes,world,camera}){
 const anchors={},at=nodes.findIndex(n=>(n.name||'').toLowerCase()==='spine3'),cam=new Matrix4().makeRotationX(-camera.pitch).multiply(new Matrix4().makeRotationY(camera.yaw))
 for(const [,name] of profiles[form]?.mounts||[]){
  let i=nodes.findIndex(n=>(n.name||'').toLowerCase()===name.toLowerCase());if(i<0)i=at;if(i<0)continue
  const p=new Vector3().setFromMatrixPosition(world[i]).applyMatrix4(cam)
  anchors[name]={x:camera.cx+p.x*camera.scale,y:camera.baseY-p.y*camera.scale,z:p.z}
 }
 return anchors
}

function spriteRecord(e,label,cx,cy,w,h,rot,alpha,col,frameProgress,ageSec=0,life=3,uvOverride=null){
 const tex=source(e.texture);if(!tex?.tex||!(alpha>.004&&w>.25&&h>.25))return null
 const tile=e.frames>1||/flip|2x2|snow$|light_sparks|leaves_01|droplets|flame_flicks|butterfly/i.test(label),sc0=Number(e.scale?.[0]||1),sc1=Number(e.scale?.[1]||sc0)
 // Non-flipbook persistent sprites can still carry a fractional/signed
 // textureMult-like texDiv crop (Water staff waterA/B/C and BubbleConstant).
 const frac=!tile&&!!e.scale&&sc0!==0&&sc1!==0&&(Math.abs(sc0)*Math.abs(sc1)>1.0001||sc0<0||sc1<0)
 const cols=tile?Math.max(1,Math.round(sc0)):(frac?Math.abs(sc0):1),rows=tile?Math.max(1,Math.round(sc1)):(frac?Math.abs(sc1):1)
 const fps=Number(e.fps)||0
 let frame=0
 if(tile){const raw=cols*rows;let adv;if(e.frames>1)adv=fps>0&&ageSec>0?Math.floor((e.first||0)+fps*ageSec):(e.first||0);else adv=Math.floor(frameProgress*raw+(e.first||0));frame=((adv%raw)+raw)%raw}
 let du=1/cols,dv=1/rows,u0=(frame%cols)*du,v0=Math.floor(frame/cols)*dv
 if(frac){if(sc0<0){u0=du;du=-du}if(sc1<0){v0=dv;dv=-dv}}
 const uvOffset=uvOverride?.offset||e.offset,uvScroll=uvOverride?.scroll||e.scroll
 const uOff=(uvOffset?.[0]||0)+(uvScroll?.[0]||0)*ageSec,vOff=(uvOffset?.[1]||0)+(uvScroll?.[1]||0)*ageSec
 let maskUv
 if(e.mask){
  const mc=Number(e.scale2?.[0]||1),mr=Number(e.scale2?.[1]||mc),mo=e.offset2||[0,0],ms=e.scroll2||[0,0],moff=[mo[0]+ms[0]*ageSec,mo[1]+ms[1]*ageSec]
  if(mc>=1&&mr>=1&&Math.round(mc)===mc&&Math.round(mr)===mr){
   const mf=frame%(mc*mr),mcol=mf%mc,mrow=Math.floor(mf/mc),mgu=((moff[0]%1)+1)%1,mgv=((moff[1]%1)+1)%1,mcu=(mcol+mgu)/mc,mcv=(mrow+mgv)/mr
   maskUv=[mcu,mcv,mcu+1/mc,mcv+1/mr]
  }else{const mu=mc!==0?1/mc:1,mv=mr!==0?1/mr:1;maskUv=[moff[0],moff[1],moff[0]+mu,moff[1]+mv]}
 }
 const blend=e.blend===1||e.blend===5?'normal':e.blend===2?'subtract':'add'
 return {texture:tex.tex,mask:e.mask?source(e.mask)?.tex||null:null,maskUv,x:cx,y:cy,w,h,rot,color:[col[0],col[1],col[2],clamp(alpha,0,1)],blend,uv:[u0+uOff,v0+vOff,u0+du+uOff,v0+dv+vOff],frame,cols,rows,ageSec,name:e.name,rawLife:life,lifeDefaulted:e.life==null,kind:'persistent'}
}

// Integral over the particle-age fraction of an authored linear-key vector
// curve. Multiplying the result by particleLifetime gives the displacement
// contributed by the emitter's `velocity` dynamics.
function velocityDisplacement(curve,f){
 const out=[0,0,0];if(!Array.isArray(curve)||!Array.isArray(curve[0]))return out
 const [times,values]=curve,fmax=clamp(f,0,1);let at=0
 for(let i=1;i<times.length&&at<fmax;i++){
  const start=times[i-1],end=Math.min(fmax,times[i]),span=times[i]-start;if(span<=0||end<=start)continue
  const k=(end-start)/span,a=values[i-1],b=values[i],half=(end-start)*.5
  for(let j=0;j<3;j++)out[j]+=half*(a[j]+a[j]+(b[j]-a[j])*k)
  at=end
 }
 return out
}

function rawTrailColor(meta,u){
 const base=meta.birthColor||[1,1,1,1],c=evaluate(meta.color,u)
 return [clamp((c?.[0]??1)*base[0],0,1),clamp((c?.[1]??1)*base[1],0,1),clamp((c?.[2]??1)*base[2],0,1),clamp((c?.[3]??1)*base[3],0,1)]
}

// VfxPrimitiveArbitraryTrail (raw hash 0x5705625a) is one GPU ribbon through
// the emitter's live particles, newest head to oldest tail. Width follows each
// particle's projected local-X axis, not the path normal. Every path point
// carries its own authored colour, taper width, UV scroll, and the integrated
// birthVelocity/birthAcceleration/velocity motion. No fan sprite is synthesised.
function buildArbitraryTrailRibbon(meta,point,fxUnit,time,camRot,overall,seed){
 const tex=source(meta.textureKey)?.tex;if(!tex)return null
 const trail=meta.trail||{},tiling=trail.birthTilingSize||[0,0,0]
 if(meta.primitiveHash!=='5705625a'||meta.primitive!=='VfxPrimitiveArbitraryTrail'||trail.hash!=='00c2a390'||trail.mode!==1||tiling[0]>0)return null
 const life=Number(meta.particleLifetime)>0?Number(meta.particleLifetime):1,rate=Math.max(.05,Number(meta.rate)||1),count=Math.max(2,Math.min(12,Math.ceil(rate*life)))
 const birthScale=meta.birthScale0||[0,0,0],birthVelocity=meta.birthVelocity||[0,0,0],birthAcceleration=meta.birthAcceleration||[0,0,0],off=meta.spawnShape?.offset||[0,0,0]
 const rot=modelMatrix({angle:meta.birthRotation0||[0,0,0],spin:[0,0,0]},0)
 const localX=new Vector3(rot[0],rot[1],rot[2]).applyMatrix4(camRot),axisLen=Math.hypot(localX.x,localX.y)
 if(axisLen<1e-5)return null
 const axis={x:localX.x/axisLen,y:-localX.y/axisLen},birthScroll=meta.birthUvScrollRate||[0,0],emitterScroll=meta.emitterUvScrollRate||[0,0],uvOffset=meta.birthUVOffset||[0,0]
 const phase0=phase(time*rate/count+rand(seed)),ages=[]
 for(let j=0;j<count;j++)ages.push(phase(phase0+j/count)*life)
 ages.sort((a,b)=>a-b)
 const path=[],widths=[],axes=[],colors=[],uvPairs=[];let previous=null,arcLengthSourceUnits=0
 for(const age of ages){
  const u=clamp(age/life,0,1),disp=velocityDisplacement(meta.velocity,u),p=new Vector3(off[0],off[1],off[2])
  p.x+=birthVelocity[0]*age+.5*birthAcceleration[0]*age*age+disp[0]*life
  p.y+=birthVelocity[1]*age+.5*birthAcceleration[1]*age*age+disp[1]*life
  p.z+=birthVelocity[2]*age+.5*birthAcceleration[2]*age*age+disp[2]*life
  if(previous)arcLengthSourceUnits+=p.distanceTo(previous);previous=(previous||new Vector3()).copy(p)
  p.applyMatrix4(camRot)
  const color=rawTrailColor(meta,u),sc=evaluate(meta.scale0,u),width=2*Math.abs(birthScale[0]*(sc?.[0]??1))*fxUnit,uCoord=uvOffset[0]+age*birthScroll[0]+time*emitterScroll[0]
  path.push({x:point.x+p.x*fxUnit,y:point.y-p.y*fxUnit})
  widths.push(width);axes.push(axis);colors.push([color[0],color[1],color[2],clamp(color[3]*overall,0,1)]);uvPairs.push([uCoord,0,uCoord,1])
 }
 return {kind:'persistentTrailRibbon',source:'VfxPrimitiveArbitraryTrail',primitiveHash:meta.primitiveHash,name:meta.emitterName,texture:tex,mask:null,path,width:Math.max(1,...widths),widths,axes,color:colors[0],colors,uvPairs,uvOffset:[0,0],blend:meta.blendMode===1?'normal':'add',age:ages[0],life,u:clamp(ages[0]/life,0,1),rate,count,viewZ:point.z??0,trailMode:trail.mode,trailCutoff:trail.cutoff,trailTiling:tiling,arcLengthSourceUnits,emitterOffset:off,widthRule:'2*abs(birthScale0.x*scale0.x)*unitPx',uvRule:'u=emitterBirthOffset+age*birthUvScrollRate+time*emitterUvScrollRate;v=0..1 across local-X width'}
}

// Deterministic surrogate only. A skin particle draws a lifetime at each
// renewal. Cache sparse prefix sums and a forward cursor per definition so
// long sessions can advance past cycle 4095 and seeks replay the same draws.
const skinClocks=new WeakMap()
const CHECKPOINT=256
function skinCycle(e,table,life,elapsed){
 let state=skinClocks.get(e)
 if(!state||state.table!==table||state.life!==life){
  state={table,life,starts:[0],cycle:0,start:0}
  skinClocks.set(e,state)
 }
 const starts=state.starts
 let {cycle,start}=state
 const nextBlock=starts[Math.floor(cycle/CHECKPOINT)+1]
 if(elapsed<start||(nextBlock!==undefined&&elapsed>=nextBlock)){
  let lo=0,hi=starts.length
  while(lo+1<hi){const mid=Math.floor((lo+hi)/2);if(starts[mid]<=elapsed)lo=mid;else hi=mid}
  cycle=lo*CHECKPOINT;start=starts[lo]
 }
 for(;;){
  const factor=probabilityMultiplier(table,deterministicUnit(e.rawProbability.ref,'particleLifetime',cycle,0))
  const duration=Math.max(.05,life*factor),end=start+duration
  if(elapsed<end){
   state.cycle=cycle;state.start=start
   return {cycle,factor,duration,u:(elapsed-start)/duration}
  }
  start=end;cycle++
  if(cycle===starts.length*CHECKPOINT)starts.push(start)
 }
}

// Ambient outfit skin (VfxPrimitive skin target): indefinite static-colour
// layers use the authored birth colour; positive-life layers loop their raw
// colour curve on phase(time/life). Texture UV follows raw offset/scroll/time
// and authored flipbook grid. No scene light enters this unlit material pass.
function persistentSkinLayer(e,form,sysName,time,mountIndex=0,emitterIndex=0,probability=true,useEmission=true,useSkinUvScale=true){
 if(!e.texture)return null
 // Raw particleLifetime default is 3 seconds when the authored field is absent.
 const life=Number.isFinite(e.life)?e.life:3,rawProb=e.rawProbability,prob=probability?rawProb:null
 let u=0,cycle=0,lifeJ=life,lifeFactor=1,skinEmission=false
 const lifeTable=useEmission&&life>0?rawProb?.fields?.particleLifetime?.[0]:null
 if(life<0){if(Array.isArray(e.colors)&&Array.isArray(e.colors[0]))return null}
 else if(life>0&&lifeTable){
  if(!Number.isFinite(time))return null
  const sample=skinCycle(e,lifeTable,life,Math.max(0,time-(e.delay||0)))
  cycle=sample.cycle;lifeFactor=sample.factor;lifeJ=sample.duration;u=sample.u;skinEmission=true
 }else if(life>0){cycle=Math.max(0,Math.floor((time-(e.delay||0))/life));u=phase((time-(e.delay||0))/life)}
 const c=color(e,u),tex=source(e.texture)?.tex;if(!c||c[3]<.003||!tex)return null
 const pf={}
 const pv=(field,n)=>{if(!prob?.fields?.[field])return null;const tables=prob.fields[field],out=[];for(let ch=0;ch<n;ch++)out.push(probabilityMultiplier(tables[ch],deterministicUnit(prob.ref,field,cycle,ch)));pf[field]=out;return out}
 const fOffset=pv('birthUVOffset',2),fScroll=pv('birthUvScrollRate',2)
 const rawOff=e.offset||[0,0],rawScr=e.scroll||[0,0],off=[rawOff[0]*(fOffset?fOffset[0]:1),rawOff[1]*(fOffset?fOffset[1]:1)],scr=[rawScr[0]*(fScroll?fScroll[0]:1),rawScr[1]*(fScroll?fScroll[1]:1)],sc=Array.isArray(e.scale)?e.scale:[e.scale??1,e.scale??1],rawCols=Math.abs(Number(sc[0]||1)),rawRows=Math.abs(Number(sc[1]||rawCols)),frames=Math.max(1,Math.round(e.frames||1)),puv=[off[0]+scr[0]*time,off[1]+scr[1]*time]
 let uvOffset=puv,uvScale=[rawCols?1/rawCols:1,rawRows?1/rawRows:1],frame=null
 if(frames>1&&rawCols>=1&&rawRows>=1&&Math.round(rawCols)===rawCols&&Math.round(rawRows)===rawRows&&rawCols*rawRows>1){
  const fps=Number(e.fps)||0,age=life>0?u*lifeJ:time;let fr=Math.floor((Number(e.first)||0)+(fps>0?fps*age:0))%frames;if(fr<0)fr+=frames
  const col=fr%rawCols,row=Math.floor(fr/rawCols)%rawRows,gu=((puv[0]%1)+1)%1,gv=((puv[1]%1)+1)%1
  let cu=(col+gu)/rawCols,cv=(row+gv)/rawRows,su=1/rawCols,sv=1/rawRows
  if(Number(sc[0])<0){cu+=su;su=-su}if(Number(sc[1])<0){cv+=sv;sv=-sv}
  uvOffset=[cu,cv];uvScale=[su,sv];frame=fr
 }
 let uvInfo=null
 if(useSkinUvScale&&rawProb?.uvScaleInfo&&rawProb.fields?.uvScale){
  const info=rawProb.uvScaleInfo,tables=rawProb.fields.uvScale,base=info.values?.length>1?vectorCurveAt({times:info.times,values:info.values},u):(info.base||info.values?.[0]||[1,1]),step=Math.max(0,Math.floor(time*60))
  // uvScale is a life-sampled value: its probability table is redrawn per
  // 1/60s deterministic step (documented raw table behaviour: flickers).
  const fs=[0,1].map(ch=>tables[ch]?probabilityMultiplier(tables[ch],deterministicUnit(rawProb.ref,'uvScale',step,ch)):1),s=[0,1].map(ch=>(base[ch]??1)*fs[ch]),center=[.5,.5]
  uvOffset=[uvOffset[0]+center[0]*(1-s[0]),uvOffset[1]+center[1]*(1-s[1])];uvScale=[uvScale[0]*s[0],uvScale[1]*s[1]]
  uvInfo={ref:rawProb.ref,factors:fs,base,s,center,step}
 }
 const out={name:e.name,texture:tex,...skinMask(e,time),color:[c[0],c[1],c[2]],strength:c[3],offset:uvOffset,uvScale,blend:e.blend??0,targets:e.targets||[],u,life:lifeJ,lifeDefaulted:!Number.isFinite(e.life),frame,frames,looping:life>0,persistent:true,system:sysName,mountIndex,emitterIndex}
 if(prob&&Object.keys(pf).length){out.probabilityRef=prob.ref;out.probabilityParticle=cycle;out.probabilityFactors=pf}
 if(skinEmission){out.skinEmissionRef=rawProb.ref;out.emissionLifeFactor=lifeFactor;out.baseLife=life;out.emissionCycle=cycle;out.emissionLife=lifeJ}
 if(uvInfo){out.uvScaleRef=uvInfo.ref;out.uvScaleFactors=uvInfo.factors;out.uvScaleBase=uvInfo.base;out.uvScaleValues=uvInfo.s;out.uvTransformCenter=uvInfo.center;out.uvScaleStep=uvInfo.step}
 return out
}
export function buildPersistentFrame({form='Light',time,W,H,camera,anchors,showWeapon=true,action='',probability=true,useRawMotion=true,useEmissionTables=true,useOrbital=true,useMeshUvOffset=true,useSkinUvScale=true,useMeshEmission=true,useSpawnShape=true,useSpawnRotation=true}){
  const back=[],front=[],backMeshes=[],frontMeshes=[],backRibbons=[],frontRibbons=[],skinLayers=[],unitPx=camera.scale*.0081,unit=W/500
  let probabilityRecords=0,probabilityNonUnit=0,emissionRecords=0,emissionNonUnit=0,orbitalRecords=0,orbitalNonUnit=0,skinEmissionRecords=0,skinEmissionNonUnit=0,skinUvScaleRecords=0,skinUvScaleNonUnit=0,spawnShapeRecords=0,spawnShapeNonUnit=0
 const camRot=new Matrix4().makeRotationX(-camera.pitch).multiply(new Matrix4().makeRotationY(camera.yaw))
 let weapons=0,collars=0
 const mounts=profiles[form]?.mounts||[]
 for(let mi=0;mi<mounts.length;mi++){
  const [sysName,boneName]=mounts[mi],weapon=sysName.startsWith('i_weapon'),defs=system(form,sysName)
  if(weapon&&!showWeapon)continue
  const point=/layout|ground/i.test(boneName)?anchors?.Collar:anchors?.[boneName];if(!point)continue
  // Match stable1.2.0's play-only treatment of the ORIGINAL Idle4 staff emitters:
  // boost their own size and alpha curves; never draw a replacement orb/particle.
  const orb=weapon&&action==='play',fxUnit=unitPx*(orb?1.38:1)
  const overall=weapon?(orb?1.75:1):.76,out=weapon?front:back,meshOut=weapon?frontMeshes:backMeshes,ribbonOut=weapon?frontRibbons:backRibbons
  for(let i=0;i<defs.length;i++){
   const e=defs[i]
    if(e.kind==='skin'){const layer=persistentSkinLayer(e,form,sysName,time,mi,i,probability,useEmissionTables,useSkinUvScale);if(layer){skinLayers.push(layer);if(layer.probabilityFactors){probabilityRecords++;if(Object.values(layer.probabilityFactors).flat().some(v=>Math.abs(v-1)>1e-6))probabilityNonUnit++}if(layer.skinEmissionRef){skinEmissionRecords++;if(Math.abs(layer.emissionLifeFactor-1)>1e-6)skinEmissionNonUnit++}if(layer.uvScaleRef){skinUvScaleRecords++;if(layer.uvScaleFactors.some(v=>Math.abs(v-1)>1e-6))skinUvScaleNonUnit++}}continue}
    if(!e.texture)continue
    // Raw particleLifetime defaults to 3 seconds when the authored field is absent.
    const life=e.life??3
   const label=source(e.texture)?.label||''
   if(!e.model&&/empty|_tx_cm|distort|aura_self/i.test(label))continue
   if(e.kind==='mesh'&&e.model){
    const raw=rawMeshes[e.model],tex=source(e.texture)?.tex;if(!raw||!tex)continue
    const meshEmission=useEmissionTables&&useMeshEmission,baseRate=Math.max(.05,e.rate??1),baseCount=e.once||life<0?1:Math.min(10,Math.ceil(baseRate*life))
    const rateTable=meshEmission&&!e.once&&life>0?e.rawProbability?.fields?.rate?.[0]:null
    const rateFactor=rateTable?probabilityMultiplier(rateTable,deterministicUnit(e.rawProbability.ref,'rate',mi,0)):1
    const effectiveRate=baseRate*rateFactor,count=e.once||life<0?1:Math.min(10,Math.max(1,Math.ceil(effectiveRate*life)))
    for(let j=0;j<count;j++){
     const lifeTable=meshEmission&&!e.once&&life>0?e.rawProbability?.fields?.particleLifetime?.[0]:null
     const lifeFactor=lifeTable?probabilityMultiplier(lifeTable,deterministicUnit(e.rawProbability.ref,'particleLifetime',j,0)):1
     const lifeJ=life>0?Math.max(.05,life*lifeFactor):life
     const meshParticle=life>0?Math.max(0,Math.floor(Math.abs(time)*effectiveRate/count+i*.191))*count+j:0
     const age=life>0?phase(time*effectiveRate/count*(life/lifeJ)+i*.191+j/count):.5
     const prob=probability?e.rawProbability:null,pf={}
     const pv=(field,n)=>{if(!prob?.fields?.[field])return null;const tables=prob.fields[field],out=[];for(let ch=0;ch<n;ch++)out.push(probabilityMultiplier(tables[ch],deterministicUnit(prob.ref,field,meshParticle,ch)));pf[field]=out;return out}
     const fScale=pv('birthScale0',3),fColor=pv('birthColor',4),fAngle=pv('birthRotation0',3),fSpin=pv('birthRotationalVelocity0',3),fScroll=pv('birthUvScrollRate',2),fOffset=useMeshUvOffset?pv('birthUVOffset',2):null,uvBase=[(e.offset?.[0]||0)*(fOffset?fOffset[0]:1),(e.offset?.[1]||0)*(fOffset?fOffset[1]:1)]
     const col=color(e,age);if(!col)continue
     if(fColor)for(let ch=0;ch<4;ch++)col[ch]*=fColor[ch]
     const spawn=useSpawnShape?spawnShapeOffset(e,meshParticle,age,true,useSpawnRotation):null,sz=evaluate(e.sizes,age,unit),off=spawn?spawn.rotatedOffset:(e.location||[0,0,0]),w=Math.abs((e.size?.[0]??1)*(sz[0]??1)*(fScale?Math.abs(fScale[0]):1)),h=Math.abs((e.size?.[1]??e.size?.[0]??1)*(sz[1]??1)*(fScale?Math.abs(fScale[1]):1)),alpha=clamp(overall*col[3],0,1)
     if(alpha<=.003)continue
     const mask=e.mask?source(e.mask)?.tex||null:null
     // The raw Lux Skin07 wing descriptor references the original
     // Flame_trail_gradient.tex palette at row 6 (`8bd46035:[6,0,0]`). The Fire
     // plume texture is palette-mapped from the original client gradient at
     // init; these are original guide meshes, never the retired procedural fan.
     const plumeSource=source(e.texture),plumeTex=!e.wings?tex:form==='Fire'?(plumeSource?.warm||tex):form==='Dark'?(plumeSource?.darkWarm||tex):tex
     let uvCell=null,maskUvCell=null,meshFrame=null
     const meshBlend=e.blend===2?'subtract':e.blend===1||e.blend===5?'normal':'add'
     // Finite-life persistent meshes spin with their own particle age; immortal
     // mounts keep the continuous wall clock for looping ambient rotation.
     const meshAge=life>0?age*lifeJ:time,dt=age*Math.max(0,lifeJ);let rawMotion=useRawMotion&&e.motion&&(e.motion.birthVelocity||e.motion.birthVelocityDynamics)&&life>0?motionDisplacement(e.motion,meshParticle,time,dt,lifeJ):null;const rawMotionUnrot=rawMotion?rawMotion.slice():null
     if(rawMotion&&spawn?.rotated){orbitalV.set(rawMotion[0],rawMotion[1],rawMotion[2]).applyQuaternion(spawn.quat);rawMotion=[orbitalV.x,orbitalV.y,orbitalV.z]}
     if(e.scale){const c=Number(e.scale[0]||1),r=Number(e.scale[1]||c);if(c>0&&r>0){let cu=0,rv=0;if(e.frames>1&&Math.round(c)===c&&Math.round(r)===r&&c*r>1){const fps=Number(e.fps)||0,fr=fps>0&&meshAge>0?Math.floor((e.first||0)+fps*meshAge):(e.first||0);meshFrame=((fr%(c*r))+(c*r))%(c*r);cu=(meshFrame%c)/c;rv=Math.floor(meshFrame/c)/r}uvCell=[1/c,1/r,uvBase[0]+cu,uvBase[1]+rv]}}
     if(mask){const mc=Number(e.scale2?.[0]||1),mr=Number(e.scale2?.[1]||mc),mo=e.offset2||[0,0],ms=e.scroll2||[0,0];maskUvCell=[mc!==0?1/mc:1,mr!==0?1/mr:1,mo[0]+ms[0]*meshAge,mo[1]+ms[1]*meshAge]}
     const rawScroll=e.scroll||[0,0],mscroll=[rawScroll[0]*(fScroll?fScroll[0]:1),rawScroll[1]*(fScroll?fScroll[1]:1)]
     const rotE=(fAngle||fSpin)?{...e,angle:fAngle?(e.angle||[0,0,0]).map((v,ch)=>v*fAngle[ch]):e.angle,spin:fSpin?(e.spin||[0,0,0]).map((v,ch)=>v*fSpin[ch]):e.spin}:e
     const orbital=orbitalMotion(e,meshParticle,dt,lifeJ,useOrbital)
     let localX=off[0]+(rawMotion?rawMotion[0]:0),localY=off[1]+(rawMotion?rawMotion[1]:0),localZ=off[2]||0,model=modelMatrix(rotE,meshAge)
     if(orbital){orbitalV.set(localX,localY,localZ).applyQuaternion(orbital.q);localX=orbitalV.x;localY=orbitalV.y;localZ=orbitalV.z;orbitalM.makeRotationFromQuaternion(orbital.q);const a=orbitalM.elements;model=mat3mul([a[0],a[1],a[2],a[4],a[5],a[6],a[8],a[9],a[10]],model)}
     const rec={texture:plumeTex,mask,vertices:raw,x:point.x+localX*fxUnit,y:point.y-localY*fxUnit,viewZ:(point.z||0)+localZ*.0081,scale:[w*fxUnit,h*fxUnit],model,modelAge:meshAge,age,rawLife:lifeJ,meshFrame,name:e.name,modelName:e.model,color:[col[0],col[1],col[2],alpha],blend:meshBlend,uvOffset:[mscroll[0]*meshAge,mscroll[1]*meshAge],uvCell,maskUvCell,kind:e.wings?'persistentWingMesh':'persistentMesh',system:sysName,emitterIndex:i,mountIndex:mi,mountBone:boneName,particle:meshParticle,lightZ:Number.isFinite(point.z)?point.z:.15,localX,localY,localZ}
     if(rawMotion){rec.motionRef=e.motion.ref;rec.motionDisp=rawMotion.slice(0,3);rec.motionDispRaw=rawMotionUnrot.slice(0,3);rec.motionFactors=motionProbabilityFactors(e.motion,meshParticle)}
     if(orbital){rec.orbitalRef=orbital.ref;rec.orbitalAngles=orbital.angles;rec.orbitalFactors=orbital.factors;orbitalRecords++;if(orbital.factors.some(v=>Math.abs(v-1)>1e-6))orbitalNonUnit++}
     if(spawn){rec.spawnShapeRef=e.rawProbability.ref;rec.spawnShapeParticle=meshParticle;rec.spawnShapeBase=spawn.base;rec.spawnShapeOffset=spawn.offset;rec.spawnShapeRotatedOffset=spawn.rotatedOffset;rec.spawnShapeFactors=spawn.factors;rec.spawnShapeAngles=spawn.angles;rec.spawnShapeAxes=spawn.axes;rec.spawnShapeRotationApplied=spawn.rotated;spawnShapeRecords++;if(spawn.factors.some(v=>Math.abs(v-1)>1e-6))spawnShapeNonUnit++}
     if(prob&&Object.keys(pf).length){rec.probabilityRef=prob.ref;rec.probabilityParticle=meshParticle;rec.probabilityFactors=pf;probabilityRecords++;if(Object.values(pf).flat().some(v=>Math.abs(v-1)>1e-6))probabilityNonUnit++}
     if(rateTable||lifeTable){emissionRecords++;if(Math.abs(rateFactor-1)>1e-6||Math.abs(lifeFactor-1)>1e-6)emissionNonUnit++;rec.emissionRef=e.rawProbability.ref;rec.emissionSlot=j;rec.emissionRateFactor=rateFactor;rec.emissionRate=effectiveRate;rec.emissionBaseRate=baseRate;rec.emissionCount=count;rec.emissionBaseCount=baseCount;rec.emissionLifeFactor=lifeFactor;rec.emissionLife=lifeJ;rec.emissionBaseLife=life}
     meshOut.push(rec)
    }
    continue
   }
   if(e.model)continue
   // Persistent arbitrary trails use only the six client-audited trail records
   // (Fire/Dark i_wings); unsupported/missing trail records stay omitted.
   if(e.kind==='trail'){
    const meta=trailKindData.records?.[form]?.[sysName]?.[e.name]
    if(meta){const ribbon=buildArbitraryTrailRibbon(meta,point,fxUnit,time,camRot,overall,(mi+1)*19+i*331);if(ribbon){ribbon.lightZ=point.z;ribbonOut.push(ribbon)}}
    continue
   }
   const rate=Math.max(.05,e.rate??1),baseCount=e.once||life<0?1:Math.min(10,Math.ceil(rate*life))
   const rateTable=useEmissionTables&&!e.once&&life>0?e.rawProbability?.fields?.rate?.[0]:null
   const rateFactor=rateTable?probabilityMultiplier(rateTable,deterministicUnit(e.rawProbability.ref,'rate',mi,0)):1
   const effectiveRate=rate*rateFactor,count=e.once||life<0?1:Math.min(10,Math.max(1,Math.ceil(effectiveRate*life)))
   const offBase=e.location||[0,0,0],vel=e.velocity||[0,0,0],mote=isMote(e)
   for(let j=0;j<count;j++){
    const lifeTable=useEmissionTables&&!e.once&&life>0?e.rawProbability?.fields?.particleLifetime?.[0]:null
    const lifeFactor=lifeTable?probabilityMultiplier(lifeTable,deterministicUnit(e.rawProbability.ref,'particleLifetime',j,0)):1
    const lifeJ=life>0?Math.max(.05,life*lifeFactor):life
    const hash=(mi+1)*19+i*331+j*7,progress=phase(time*effectiveRate/count*(life/lifeJ)+rand((mi+1)+i)+j/count)
    const spawn=useSpawnShape?spawnShapeOffset(e,j,progress,true,useSpawnRotation):null,off=spawn?spawn.rotatedOffset:offBase
    const age=life<0?.5:progress,fade=life<0?1:Math.min(1,10*age,10*(1-age))
    const rad=rand(hash+7)*TAU,amp=.45+rand(hash+1)*.75,dt=age*Math.max(0,lifeJ)
    const col=color(e,age);if(!col)continue
    // Raw client attribute probability tables: draw repeatable per-particle,
    // per-channel multipliers for the sprite-level attributes whose prepared
    // meaning is unambiguous. Rate is sampled per emitter instance; lifetime
    // is sampled per particle slot and drives that slot's own loop clock.
    const prob=probability?e.rawProbability:null,pfactors={}
    const probVec=(field,n)=>{if(!prob?.fields?.[field])return null;const tables=prob.fields[field],out=[];for(let ch=0;ch<n;ch++)out.push(probabilityMultiplier(tables[ch],deterministicUnit(prob.ref,field,j,ch)));pfactors[field]=out;return out}
    const fScale=probVec('birthScale0',3),fColor=probVec('birthColor',4),fAngle=probVec('birthRotation0',2),fSpin=probVec('birthRotationalVelocity0',2),fScroll=probVec('birthUvScrollRate',2),fOffset=probVec('birthUVOffset',2)
    if(fColor)for(let ch=0;ch<4;ch++)col[ch]*=fColor[ch]
    const sz=evaluate(e.sizes,age,unit),[w0,h0]=e.size||[10,10]
    let rawMotion=useRawMotion&&e.motion&&life>0?motionDisplacement(e.motion,j,time,dt,lifeJ):null
    const rawMotionUnrot=rawMotion?rawMotion.slice():null
    if(rawMotion&&spawn?.rotated){orbitalV.set(rawMotion[0],rawMotion[1],rawMotion[2]).applyQuaternion(spawn.quat);rawMotion=[orbitalV.x,orbitalV.y,orbitalV.z]}
    const drift=mote?Math.min(23,dt*14):0,hasBirthVelocity=!!(e.motion?.birthVelocity||e.motion?.birthVelocityDynamics)
    const heurDx=off[0]*(mote?Math.cos(rad):1)+vel[0]*dt*Math.sin(rad)+Math.cos(rad)*drift,heurDy=off[1]+vel[1]*dt+drift*(.6+Math.sin(rad))
    // Birth-velocity emitters use the raw analytic trajectory exclusively. For
    // acceleration-only emitters keep the bounded spread seed and add raw
    // acceleration displacement, which closes the Fire/Storm/Water gaps without
    // pretending the spawn-shape heuristic is an engine emission primitive.
    let dx=rawMotion?(hasBirthVelocity?off[0]*(mote?Math.cos(rad):1)+rawMotion[0]:heurDx+rawMotion[0]):heurDx
    let dy=rawMotion?(hasBirthVelocity?off[1]+rawMotion[1]:heurDy+rawMotion[1]):heurDy
    const orbital=orbitalMotion(e,j,dt,lifeJ,useOrbital)
    let localZ=(off[2]||0)+(rawMotion?rawMotion[2]:0)
    if(orbital){orbitalV.set(dx,dy,localZ).applyQuaternion(orbital.q);dx=orbitalV.x;dy=orbitalV.y;localZ=orbitalV.z}
    const cx=point.x+clamp(dx,-65,65)*fxUnit,cy=point.y-clamp(dy,-65,65)*fxUnit
    const factor=fxUnit*(mote?amp:1),sx=Math.min(165,Math.max(mote?10:18,w0))*factor*Math.abs(sz[0]??1)*(fScale?Math.abs(fScale[0]):1),sy=Math.min(165,Math.max(mote?10:18,h0||w0))*factor*Math.abs(sz[1]??1)*(fScale?Math.abs(fScale[1]):1)
    const rot=(e.angle?.[0]||0)*(fAngle?fAngle[0]:1)*Math.PI/180+(e.spin?.[0]||0)*(fSpin?fSpin[0]:1)*dt*Math.PI/180+(orbital?orbital.angles[2]:0)+(mote?rad:0)
    const alpha=overall*col[3]*fade/Math.sqrt(count)
    const uvOverride=prob&&(fScroll||fOffset)?{offset:[(e.offset?.[0]||0)*(fOffset?fOffset[0]:1),(e.offset?.[1]||0)*(fOffset?fOffset[1]:1)],scroll:[(e.scroll?.[0]||0)*(fScroll?fScroll[0]:1),(e.scroll?.[1]||0)*(fScroll?fScroll[1]:1)]}:null
    const sp=spriteRecord(e,label,cx,cy,sx,sy,rot,alpha,col,progress,dt,lifeJ,uvOverride)
    if(sp){
     sp.system=sysName;sp.emitterIndex=i;sp.particle=j;sp.mountIndex=mi;sp.mountBone=boneName
      sp.lightZ=Number.isFinite(point.z)?point.z:.15
      sp.viewZ=(point.z||0)+localZ*.0081
      if(e.kind==='ground'){const rotE=(fAngle||fSpin)?{...e,angle:(e.angle||[0,0,0]).map((v,ch)=>v*(fAngle?.[ch]??1)),spin:(e.spin||[0,0,0]).map((k,ch)=>k*(fSpin?.[ch]??1))}:e;sp.orientation3=modelMatrix(rotE,dt)}
     sp.localX=dx;sp.localY=dy
     sp.u=progress;sp.life=lifeJ;sp.baseLife=life
     if(rawMotion){sp.motionRef=e.motion.ref;sp.motionDisp=rawMotion.slice(0,3);sp.motionDispRaw=rawMotionUnrot.slice(0,3);sp.motionFactors=motionProbabilityFactors(e.motion,j)}
     if(orbital){sp.orbitalRef=orbital.ref;sp.orbitalAngles=orbital.angles;sp.orbitalFactors=orbital.factors;orbitalRecords++;if(orbital.factors.some(v=>Math.abs(v-1)>1e-6))orbitalNonUnit++}
     if(spawn){sp.spawnShapeRef=e.rawProbability.ref;sp.spawnShapeParticle=j;sp.spawnShapeBase=spawn.base;sp.spawnShapeOffset=spawn.offset;sp.spawnShapeRotatedOffset=spawn.rotatedOffset;sp.spawnShapeFactors=spawn.factors;sp.spawnShapeAngles=spawn.angles;sp.spawnShapeAxes=spawn.axes;sp.spawnShapeRotationApplied=spawn.rotated;spawnShapeRecords++;if(spawn.factors.some(v=>Math.abs(v-1)>1e-6))spawnShapeNonUnit++}
     if(rateTable||lifeTable){
      emissionRecords++;if(Math.abs(rateFactor-1)>1e-6||Math.abs(lifeFactor-1)>1e-6)emissionNonUnit++
      sp.emissionRef=e.rawProbability.ref;sp.emissionRateFactor=rateFactor;sp.emissionRate=effectiveRate;sp.emissionBaseRate=rate;sp.emissionCount=count;sp.emissionBaseCount=baseCount;sp.emissionLifeFactor=lifeFactor;sp.emissionLife=lifeJ;sp.emissionBaseLife=life
     }
     if(prob){
      sp.probabilityRef=prob.ref;sp.probabilityFactors=pfactors
      const vals=Object.values(pfactors).flat();if(vals.some(v=>Math.abs(v-1)>1e-6))probabilityNonUnit++
      probabilityRecords++
     }
     // Original VfxPaletteDefinitionData referenced by the emitter: gradient
     // texture plus authored row. Normal sprites keep the non-palette path.
     const pal=clientPalettes.forms?.[form]?.[sysName]?.[e.name],pt=pal?source(PALETTE_SOURCE[pal.palette])?.tex:null
     if(pt){sp.palette=pt;sp.paletteRow=(pal.row+.5)/32}
     out.push(sp)
    }
   }
  }
  if(weapon)weapons++;else collars++
 }
  return {back,front,backMeshes,frontMeshes,backRibbons,frontRibbons,skinLayers,anchors,stats:{back:back.length,front:front.length,backMeshes:backMeshes.length,frontMeshes:frontMeshes.length,ribbons:backRibbons.length+frontRibbons.length,backRibbons:backRibbons.length,frontRibbons:frontRibbons.length,skinLayers:skinLayers.length,probabilityRecords,probabilityNonUnit,emissionRecords,emissionNonUnit,orbitalRecords,orbitalNonUnit,skinEmissionRecords,skinEmissionNonUnit,skinUvScaleRecords,skinUvScaleNonUnit,spawnShapeRecords,spawnShapeNonUnit,calls:back.length+front.length+backMeshes.length+frontMeshes.length+backRibbons.length+frontRibbons.length,weaponMounts:weapons,collarMounts:collars,unitPx}}
}
