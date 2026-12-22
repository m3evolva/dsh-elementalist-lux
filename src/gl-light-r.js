// Light R (Final Spark) frame builder for the WebGL2 path.
// Every record below comes from Light's original r_cas / r_mis_beam / r_tar /
// r_avatar2 profiles. The portrait supplies only cast-space projection, scale
// and render state; no synthetic beam or replacement flare texture is used.
import {Matrix4,Quaternion,Vector3} from 'three'
import {system,color as effectColor,source} from './effects.js'
import {compileSystem,layoutBeam,skinMask,boxOffset} from './gl-compile.js'
import castBoxes from './r-cast-boxes.json' with {type:'json'}
import {layoutTrailRibbons} from './gl-trail-layout.js'

const clamp=x=>Math.max(0,Math.min(1,x))
// Raw KR/CN r_cas motes: birthVelocity[600,200,600], birthDrag[5,5,5],
// worldAcceleration constant[0,40,0]; analytic drag per UseCalculusForPhysics.
const lightRMotion=e=>{
 if(e.name==='motes')return {birthVelocity:[600,200,600],birthDrag:[5,5,5],worldAcceleration:[0,40,0],audit:'KR-CN-155'}
 if(e.name==='Stars_Disperse_long2')return {birthVelocity:[400,0,1],birthDrag:[3,3,3],addVelocity:true,constantVelocity:[5,1,-2000],audit:'KR-CN-155'}
 if(e.name==='Sparks')return {birthVelocity:[1200,50,-1200],birthDrag:null,audit:'KR-CN-155'}
 if(e.name==='Temp_GroundGlow1')return {birthVelocity:[0,0,-100],birthDrag:[0,0,5],audit:'KR-CN-155'}
 if(['End_Push1','End_Push','End_Push_runes'].includes(e.name))return {birthVelocity:[0,0,-300],birthDrag:[0,0,5],audit:'KR-CN-155'}
 return null
}
const lightRTarMotion=e=>e.name==='motes'?{birthVelocity:[340,20,0],birthDrag:[5,5,5],worldAcceleration:[0,40,0],audit:'KR-CN-155'}:e.name==='sparks2'?{birthVelocity:[-300,200,150],birthDrag:[6,6,6],audit:'KR-CN-155'}:e.name==='Temp_GroundGlow1'?{birthVelocity:[0,0,-100],birthDrag:[0,0,5],audit:'KR-CN-155'}:null
const lightRAvatarMotion=e=>e.name==='Shockwaves'?{birthVelocity:[30,30,30],birthDrag:null,audit:'KR-CN-155'}:null
const lightRChildMotion=e=>e.name==='Trail3'?{birthVelocity:[100,200,0],birthDrag:[3,3,3],audit:'KR-CN-155'}:null
const FIRE_DELAY=1

// Column-major 3x3 product a*b.
export function mulMat3(a,b){
 const o=new Float32Array(9)
 for(let c=0;c<3;c++)for(let r=0;r<3;r++)o[c*3+r]=a[r]*b[c*3]+a[3+r]*b[c*3+1]+a[6+r]*b[c*3+2]
 return o
}
// The client portrait represents the cast plane by its projected normal.
// Rotate that plane by the cast direction, then foreshorten along the normal
// by |nz|. This is the 3D-plane projection used by the companion's rig.
export function castPlaneMatrix(direction,compression){
 const c=Math.cos(direction),s=Math.sin(direction),k=Math.abs(compression)
 return new Float32Array([c*k,s*k,0,-s,c,0,0,0,1])
}

export function computeLightRCast({time,W,H,camera,weaponPos,weaponQuat,bodyPos,shrink,angry=false}){
 const normal=new Vector3(0,0,1)
 // During the weapon twirl the authored cast plane follows the spinning
 // shaft while it is edge-on to the portrait.
 if(time>.085&&time<.955){
  const spin=new Vector3(-1,0,0).applyQuaternion(weaponQuat)
  if(spin.z>.985)normal.copy(spin)
 }
 const camRot=new Matrix4().makeRotationX(-camera.pitch).multiply(new Matrix4().makeRotationY(camera.yaw))
 normal.transformDirection(camRot)
 let nx=normal.x,ny=-normal.y,nz=normal.z,dir=Math.atan2(ny,nx)
 const wp=weaponPos.clone().applyMatrix4(camRot),bp=bodyPos.clone().applyMatrix4(camRot)
 const x=camera.cx+wp.x*camera.scale,y=camera.baseY-wp.y*camera.scale
 const bodyX=camera.cx+bp.x*camera.scale,bodyY=camera.baseY-bp.y*camera.scale
 const unit=W/500,xl=x/unit,yl=y/unit
 let length=Math.max(0,(492-xl)/Math.max(.15,Math.cos(dir)))*unit,compression=Math.abs(nz)
 // Stable1.2.0 angry variant: fire straight out of the screen, keep the ring
 // plane unsquashed and use the level forward axis (dir=0).
 if(angry){nx=1;ny=0;nz=1;dir=0;compression=1;length=Math.max(0,492-xl)*unit}
 return {x,y,xl,yl,bodyX,bodyY,z:wp.z,bodyZ:bp.z,cameraScale:camera.scale,dir,length,endX:x+Math.cos(dir)*length,endY:y+Math.sin(dir)*length,nx,ny,nz,compression,shrink,unit,ringScale:camera.focus/3.12*2.86,enter:clamp((time-.064)/.082),angry:!!angry}
}

// Native skin-targeted emitter from r_avatar2 (Edges1, Light_Body). The
// character material pass consumes this state; it is kept separate from the
// billboard compiler because skin emitters run in the model's UV/normal space.
function rimEmitterState(e,time){
 if(!e?.texture)return null
 const life=e.life||1.8,u=(time-(e.delay||0))/life
 if(!(u>0&&u<1))return null
 const c=effectColor(e,u);if(!c||c[3]<.003)return null
 const tex=source(e.texture)?.tex;if(!tex)return null
 const off=e.offset||[0,0],scroll=e.scroll||[0,0],age=Math.max(0,time-(e.delay||0)),cols=Math.abs(Number(e.scale?.[0]||1)),rows=Math.abs(Number(e.scale?.[1]||cols)),frames=Math.max(1,Math.round(e.frames||1))
 if(frames>1&&cols>=1&&rows>=1&&Math.round(cols)===cols&&Math.round(rows)===rows&&cols*rows>1){
  const fps=Number(e.fps)||0;let frame=Math.floor((Number(e.first)||0)+(fps>0?fps*age:0))%frames;if(frame<0)frame+=frames
  const col=frame%cols,row=Math.floor(frame/cols)%rows,puv=[off[0]+scroll[0]*age,off[1]+scroll[1]*age],gu=((puv[0]%1)+1)%1,gv=((puv[1]%1)+1)%1
  let cu=(col+gu)/cols,cv=(row+gv)/rows,su=1/cols,sv=1/rows
  if(Number(e.scale?.[0])<0){cu+=su;su=-su}if(Number(e.scale?.[1])<0){cv+=sv;sv=-sv}
  return {name:e.name,texture:tex,...skinMask(e,age),color:[c[0],c[1],c[2]],strength:c[3],offset:[cu,cv],uvScale:[su,sv],frame,cols,rows,frames,u,life,blend:e.blend??0,targets:e.targets||[]}
 }
 return {name:e.name,texture:tex,...skinMask(e,age),color:[c[0],c[1],c[2]],strength:c[3],offset:[off[0]+scroll[0]*age,off[1]+scroll[1]*age],uvScale:[1/(e.scale?.[0]||1),1/(e.scale?.[1]||1)],u,life,blend:e.blend??0,targets:e.targets||[]}
}
export function lightRRimState(time,form='Light'){
 const skins=system(form,'r_avatar2').filter(e=>e.kind==='skin'&&e.texture)
 const e=skins.find(e=>e.targets?.some(t=>/Body$/i.test(t)))||skins.find(e=>/^Edges1$/i.test(e.name))||skins.find(e=>/^Edges/i.test(e.name))||skins.find(e=>!/TentLightning|gem_sparkle/i.test(e.name))||skins[0]
 return rimEmitterState(e,time)
}
// All simultaneously active skin emitters in their authored raw list order.
// The legacy lightRRimState above remains a single-layer diagnostic selector.
export function lightRRimLayers(time,form='Light'){
 const skins=system(form,'r_avatar2').filter(e=>e.kind==='skin'&&e.texture)
 return skins.map(s=>rimEmitterState(s,time)).filter(Boolean)
}

// Lay out the original Trail3 ribbon emitter on the cast axis. The profile
// has no baked world-space path (it is a child system), so the portrait uses
// the same projected beam axis as r_mis_beam: child lifetime starts at fire,
// the emitting head advances along the beam during the longest authored beam
// lifetime, and each particle leaves a multi-segment ribbon behind it.
export function layoutLightRTrails(trails,cast,childTime,beamLife=.6,segments=16){
 const scale=cast.ringScale*.86*cast.unit,fd=[Math.cos(cast.dir),Math.sin(cast.dir)],up=[Math.sin(cast.dir),-Math.cos(cast.dir)]
 const headAt=t=>Math.max(0,Math.min(1,t/beamLife))*cast.length
 return trails.map(tr=>{
  const age=tr.dt,birth=Math.max(0,childTime-age),vx=tr.velocity[0],vy=tr.velocity[1],path=[]
  for(let i=0;i<=segments;i++){
   const since=age*i/segments,along=headAt(birth)+vy*since*scale,across=vx*since*scale
   path.push({x:cast.x+fd[0]*along+up[0]*across,y:cast.y+fd[1]*along+up[1]*across})
  }
  return {kind:'ribbon',name:tr.name,texture:tr.texture,mask:tr.mask,path,width:tr.width*scale,color:tr.color,blend:tr.blend,uvOffset:[tr.uvOffset[0],tr.uvOffset[1]],uvSpan:1,age,life:tr.life,u:tr.u,viewZ:cast.z}
 }).filter(r=>r.width>.1)
}

// Position native Z_distort records. Beam-kind sources follow the same cast
// range and .255 cross factor as the authored visible beams; END_Ground_*
// sources sit at the authored beam endpoint. Displacement strength is a
// renderer calibration (the extracted data stores only the Z_distort mask).
export function layoutLightRDistortions(records,cast,time){
 return (records||[]).map(rec=>{
  if(rec.kind==='beam'){
   const c=rec.color.slice();c[3]*=cast.enter
   if(cast.angry){
    // The angry beam travels along the view axis: its heat-haze source is the
    // same front-facing circular cross-section at the cast origin, scaled by
    // the authored depth magnification, not a horizontal strip.
    const depth=clamp((time-FIRE_DELAY)/.23),mag=1/(1-.89*depth),d=Math.min(458*cast.unit,rec.width*.29*mag),u=rec.uvOffset||[0,0]
    return {...rec,x:cast.x,y:cast.y,w:d,h:d,rot:0,color:c,strength:.021,uv:[u[0],u[1],u[0]+1,u[1]+1]}
   }
   const q=layoutBeam(rec,{x:cast.x,y:cast.y,direction:cast.dir,length:cast.length,crossFactor:.255})
   q.color=q.color.slice();q.color[3]*=cast.enter
   return {...q,strength:.021}
  }
  const c=rec.color.slice(),u=rec.uvOffset||[0,0];c[3]*=cast.enter
  return {...rec,x:cast.angry?cast.x:cast.endX,y:cast.angry?cast.y:cast.endY,w:rec.width,h:rec.height,rot:cast.angry?0:(rec.rotation||0),color:c,strength:.012,uv:[u[0],u[1],u[0]+1,u[1]+1]}
 })
}

// Ground-projected Light R layers from r_mis_beam. The source coordinates are
// authored as a 2000-unit ground strip extending forward from the caster;
// the portrait compresses that strip onto the same cast-axis range used by
// the visible beam. Cross offset/width use the cast portrait's authored .255
// beam-width factor. Charge-stage WIDTH_Refraction_L/R are thin additive side
// rails; post-fire Burnt/Burnt1 are the normal-blend scorch trail.
export function layoutLightRGround(records,cast){
 const out=[],unit=cast.unit,cross=.255,fd=[Math.cos(cast.dir),Math.sin(cast.dir)],up=[Math.sin(cast.dir),-Math.cos(cast.dir)],rot=cast.dir-Math.PI/2
 for(const r of records||[]){
  if(!/^(WIDTH_Refraction_[LR]|Burnt1?)$/.test(r.name||''))continue
  const loc=r.loc||[0,0,0],along=cast.length,ox=(loc[0]||0)*unit*cross
  out.push({...r,kind:'groundCastAxis',x:cast.x+fd[0]*along*.5+up[0]*ox,y:cast.y+fd[1]*along*.5+up[1]*ox,w:Math.max(1.2,r.w*cross),h:along,rot,viewZ:cast.z,orientation3:null})
 }
 return out
}

// Only the two direction-oriented r_cas boxes with purely axial motion
// qualify. In the portrait's side view, map local -Z along the existing
// 2000-unit beam strip and X across it, with Y as elevation. This is a
// screen projection, not a reconstructed engine camera or spawn clock.
function projectCastBox(s,box,cast,casScale,color){
 const offset=boxOffset(s.motionRef,s.particle,box.shape.size)
 const motion=s.motionDisp,origin=box.position
 const alongScale=cast.length/2000,crossScale=.255*cast.unit
 const across=(origin[0]+offset[0]+motion[0])*crossScale
 const lift=(origin[1]+offset[1]+motion[1])*crossScale
 const along=-(origin[2]+offset[2]+motion[2])*alongScale
 const c=Math.cos(cast.dir),d=Math.sin(cast.dir)
  return {...s,color,boxOffset:offset,x:cast.x+c*along+d*across,y:cast.y+d*along-c*across-lift,
   w:s.w/casScale*crossScale,h:s.h/casScale*alongScale,rot:s.rot+cast.dir-Math.PI/2,viewZ:cast.z,orientation3:null}
}

// Build ordered, fully positioned draw records for one Light R frame.
// The order follows the original companion's draw order: cas meshes, cas
// sprites, avatar-attached layers, beam emitters, source flare, impact target.
export function buildLightRFrame({form='Light',time,cast,angry=false}){
 const meshes=[],sprites=[]
 const cas=system(form,'r_cas')
  const casRaw=compileSystem(cas,time,{x:cast.x,y:cast.y,z:cast.z,cameraScale:cast.cameraScale,scale:1,motionFor:lightRMotion})
 const plane=castPlaneMatrix(cast.dir,cast.compression)
 for(const m of casRaw.gpuMeshes){
  const shrink=m.name==='spire_center2'?Math.max(.12,cast.shrink):1
  const c=m.color.slice();c[3]*=cast.enter
   meshes.push({...m,model:mulMat3(plane,m.model),scale:m.width*cast.ringScale*shrink*cast.unit,color:c})
 }
   const casSprites=compileSystem(cas,time,{x:cast.x,y:cast.y,z:cast.z,cameraScale:cast.cameraScale,scale:cast.ringScale*.86*cast.unit,motionFor:lightRMotion})
 const casScale=cast.ringScale*.86*cast.unit,cracks=[],casOther=[]
 for(const s of casSprites.sprites){
  const c=[s.color[0],s.color[1],s.color[2],s.color[3]*cast.enter]
  const box=!angry&&s.motionRef&&castBoxes[s.motionRef]
  if(box&&box.name===s.name&&s.motionDisp){
   casOther.push(projectCastBox(s,box,cast,casScale,c))
  }else if(/^Cracks_(Alpha|Add)$/.test(s.name)){
   // Magma's authored ground-strip scorch follows the beam axis beneath it.
   // Legacy placed the strip from midpoint toward the impact rather than at
   // the weapon anchor; keep the GPU record as one oriented ground quad.
   cracks.push({...s,x:angry?cast.x:(cast.x+cast.endX)*.5,y:angry?cast.y:(cast.y+cast.endY)*.5+28*cast.unit,w:s.h/casScale*.84*cast.unit,h:Math.min(s.w/casScale*.3*cast.unit,angry?370*cast.unit:cast.length),rot:angry?0:cast.dir-Math.PI/2,color:c,viewZ:cast.z,orientation3:null})
  }else casOther.push({...s,color:c})
 }
 sprites.push(...cracks,...casOther)

 // Native rim/ground layers anchored at Spine3. compileSystem skips skin
 // targets; the skinned rim pass belongs to the character material stage.
  const avatar=compileSystem(system(form,'r_avatar2'),time,{x:cast.bodyX,y:cast.bodyY,z:cast.bodyZ,cameraScale:cast.cameraScale,scale:.48*cast.unit,motionFor:lightRAvatarMotion})
 sprites.push(...avatar.sprites)
 let avatarMeshes=0
 for(const m of avatar.gpuMeshes){meshes.push({...m,scale:[m.width*.48*cast.unit,(m.height<.1?m.width:m.height)*.48*cast.unit]});avatarMeshes++}
  const avatarRibbons=layoutTrailRibbons(avatar.trails,{x:cast.bodyX,y:cast.bodyY,z:cast.bodyZ},.48*cast.unit,10)

 const beamDefs=system(form,'r_mis_beam')
  const beamCompiled=compileSystem(beamDefs,time,{x:cast.x,y:cast.y,z:cast.z,cameraScale:cast.cameraScale,scale:cast.unit,uvTransforms:true})
 const axisDepth=angry?clamp((time-FIRE_DELAY)/.23):0,axisMagnification=1/(1-.89*axisDepth)
 const beamSprites=beamCompiled.beams.map(b=>{
  if(angry){
   const diameter=Math.min(458*cast.unit,b.width*.29*axisMagnification),c=b.color.slice();c[3]=clamp(c[3]*cast.enter*1.8)
   return {...b,kind:'beamAxis',axis:true,x:cast.x,y:cast.y,w:diameter,h:diameter,rot:0,color:c,uv:[0,0,1,1],axisDepth,axisMagnification}
  }
  const q=layoutBeam(b,{x:cast.x,y:cast.y,direction:cast.dir,length:cast.length,crossFactor:.255});q.color=q.color.slice();q.color[3]*=cast.enter;return q
 })
 sprites.push(...beamSprites)
 const ground=angry?[]:layoutLightRGround(beamCompiled.sprites,cast)
 sprites.push(...ground)
 let extraBeamSprites=0
 if(!angry)for(const s of beamCompiled.sprites){
   if(/^END_Beam_/i.test(s.name)||/^(WIDTH_Refraction_[LR]|Burnt1?)$/.test(s.name||''))continue
   sprites.push(s);extraBeamSprites++
 }
 const endStart=sprites.length

 // END_Beam_ / END_Beam_Core / END_Beam_ROTATING are authored as ground-kind
 // emitter records in the original profile but are drawn at the cast source.
 // Use their compiled authored colour/size curves; geometry and shrink gating
 // come from the source anchor rather than a synthetic glow.
 const endPower=clamp((1-cast.shrink)*1.45)
 for(const b of beamCompiled.sprites){
  if(!/^END_Beam_/i.test(b.name))continue
  const diameter=b.w*cast.ringScale
  const glow=b.name==='END_Beam_'
  const c=b.color.slice();c[3]=clamp(c[3]*endPower)
  sprites.push({...b,x:cast.x,y:cast.y,w:diameter,h:glow?diameter:b.h*cast.ringScale*.58,rot:b.name.endsWith('ROTATING')?b.rot:cast.dir,color:c,viewZ:cast.z,orientation3:null})
 }

 const hit=time-FIRE_DELAY-(angry?.18:0)
 let impact=0
 if(hit>=0){
   const tar=compileSystem(system(form,'r_tar'),hit,{x:angry?cast.x:cast.endX,y:angry?cast.y+72*cast.unit:cast.endY+35*cast.unit,z:cast.z,cameraScale:cast.cameraScale,scale:(angry?.72:.35)*cast.unit,motionFor:lightRTarMotion})
  sprites.push(...tar.sprites);impact=tar.sprites.length
 }
 const childTime=time-FIRE_DELAY
   const child=childTime>=0?compileSystem(system(form,'r_light_child'),childTime,{x:cast.x,y:cast.y,z:cast.z,cameraScale:cast.cameraScale,scale:cast.ringScale*.86*cast.unit,motionFor:lightRChildMotion}):{trails:[]}
 const ribbons=[...layoutLightRTrails(child.trails,cast,Math.max(0,childTime)),...avatarRibbons]
 const distortions=layoutLightRDistortions([...beamCompiled.distortions,...casRaw.distortions],cast,time)
 const rim=lightRRimState(time,form)
 return {meshes,sprites,ribbons,trails:[...avatar.trails,...child.trails],distortions,stats:{meshes:meshes.length,sprites:sprites.length,ribbons:ribbons.length,rawTrails:child.trails.length,childTime:Math.max(0,childTime),beams:beamSprites.length,axisBeams:angry?beamSprites.filter(b=>b.axis).length:0,ground:ground.length,sourceFlare:sprites.length-endStart-impact,extraBeamSprites,casMeshes:casRaw.gpuMeshes.length,casSprites:casSprites.sprites.length,avatar:avatar.sprites.length,avatarMeshes,avatarRibbons:avatarRibbons.length,rim:rim?1:0,impact,distortions:distortions.length,angry:!!angry,axisDepth:angry?axisDepth:0,axisMagnification:angry?axisMagnification:1}}
}
