// CPU-side authoring-curve compiler for the WebGL2 renderer. Emits draw
// records, not pixels: sprite records stay independent instanced quads and
// projected SCB meshes become real triangle buffers for the GPU.
import {source,meshes,color,evaluate} from './effects.js'
const TAU=Math.PI*2,clamp=x=>Math.max(0,Math.min(1,x)),phase=x=>x-Math.floor(x)
const meshBuffers=new WeakMap()
function meshBuffer(a){let v=meshBuffers.get(a);if(!v){v=new Float32Array(a);meshBuffers.set(a,v)}return v}
function angleColor(c){return [clamp(c[0]),clamp(c[1]),clamp(c[2]),clamp(c[3])]}
// Sample an authored piecewise-linear vector curve, held at both endpoints.
export function vectorCurveAt(curve,f){
 const ts=curve?.times,vs=curve?.values;if(!ts?.length||!vs?.length)return null
 const x=clamp(f),v0=vs[0]||[0,0,0];if(x<=ts[0])return v0
 for(let i=1;i<vs.length&&i<ts.length;i++){if(x<=ts[i]){const t0=ts[i-1],t1=ts[i],a=vs[i-1]||v0,b=vs[i]||a,k=(x-t0)/Math.max(1e-9,t1-t0);return [a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k,a[2]+(b[2]-a[2])*k]}}
 return vs[vs.length-1]||v0
}
// Raw Birth* curves are sampled on emitter phase at the particle's spawn time.
function birthVelocityAt(motion,age,dt,life){
 if(motion?.birthVelocityDynamics&&life>0)return vectorCurveAt(motion.birthVelocityDynamics,phase((age-dt)/life))
 return motion?.birthVelocity
}
function birthVectorAt(motion,name,age,dt,life){
 const dyn=motion?.[name+'Dynamics'];if(dyn&&life>0)return vectorCurveAt(dyn,phase((age-dt)/life))
 return motion?.[name]
}
// Raw probability table: a per-channel multiplier looked up by a uniform
// random draw in 0..1. GPU records use a deterministic unit draw keyed by
// emitter ref, field, particle slot and channel so renders remain repeatable.
export function probabilityMultiplier(table,r){
 const ts=table?.times,vs=table?.values;if(!ts?.length||!vs?.length)return 1
 const x=clamp(r);if(x<=ts[0])return vs[0];for(let i=1;i<ts.length;i++){if(x<=ts[i]){const k=(x-ts[i-1])/Math.max(1e-9,ts[i]-ts[i-1]);return vs[i-1]+(vs[i]-vs[i-1])*k}}return vs[vs.length-1]
}
export function deterministicUnit(ref,field,particle,channel){
 let h=2166136261>>>0;const s=`${ref}|${field}|${particle}|${channel}`;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}h^=h>>>13;h=Math.imul(h,1274126177);return ((h^h>>>16)>>>0)/4294967296
}
// VfxShapeBox, flags bit 0: sample the existing per-axis slot draws.
export function boxOffset(ref,particle,size){
 return [0,1,2].map(ch=>(2*deterministicUnit(ref,'spawnShapeBox',particle,ch)-1)*(size[ch]||0))
}
function birthTableVector(vec,motion,name,particle){
 const tables=motion?.probabilityTables?.[name];if(!vec||!tables)return vec
 return vec.map((v,a)=>v*probabilityMultiplier(tables[a],deterministicUnit(motion.ref,name,particle,a)))
}
// Render-record audit: actual per-channel factors drawn for this particle.
export function motionProbabilityFactors(motion,particle){
 const out={};if(!motion?.probabilityTables)return out
 for(const name of ['birthVelocity','birthDrag','birthAcceleration','worldAcceleration']){const tables=motion.probabilityTables[name];if(tables)out[name]=[0,1,2].map(a=>probabilityMultiplier(tables[a],deterministicUnit(motion.ref,name,particle,a)))}
 return out
}
// Manual Light R mappings retain their audited numeric constants while also
// gaining the generated raw table/ref metadata for the same emitter.
function resolvedMotion(e,motionFor){
 const manual=motionFor?motionFor(e):null,generated=e.motion||null;if(!manual)return generated;if(!generated)return manual
 return {...manual,ref:manual.ref||generated.ref,audit:manual.audit||generated.audit,probabilityTables:manual.probabilityTables||generated.probabilityTables}
}
// Raw ValueVector3 velocity dynamics: a piecewise-linear vector curve sampled
// on particle age fraction. Its extra velocity is integrated to displacement.
export function velocityCurveDisplacement(curve,dt,life){
 const ts=curve?.times,vs=curve?.values;if(!ts?.length||!vs?.length||!(dt>0)||!(life>0))return [0,0,0]
 const f=Math.min(1,dt/life),out=[0,0,0],len=ts.length,scale=life
 if(f<=ts[0]){const v=vs[0]||[];return [(v[0]||0)*f*scale,(v[1]||0)*f*scale,(v[2]||0)*f*scale]}
 for(let i=0;i<len-1;i++){const t0=ts[i],t1=ts[i+1];if(t0>=f)break;if(t1<=t0)continue;const a=vs[i]||[],b=vs[i+1]||a,end=Math.min(f,t1),w=end-t0,k=w/(t1-t0);for(let c=0;c<3;c++)out[c]+=(a[c]+(b[c]-a[c])*k*.5)*w}
 const last=ts[len-1];if(f>last){const v=vs[len-1]||[];for(let c=0;c<3;c++)out[c]+=(v[c]||0)*(f-last)}
 return out.map(v=>v*scale)
}
// Raw IntegratedValueVector3 worldAcceleration dynamics. The client samples
// the integrated acceleration on particle age fraction; displacement uses the
// normalized second integral (constant rate c reproduces the existing c*dt^2).
export function worldAccelerationCurveDisplacement(curve,dt,life){
 const ts=curve?.times,vs=curve?.values;if(!ts?.length||!vs?.length||!(dt>0)||!(life>0))return [0,0,0]
 const f=Math.min(1,dt/life),out=[0,0,0],a0=ts[0]
 if(f<=a0){const v=vs[0]||[];return [(v[0]||0)*f*f*life*life,(v[1]||0)*f*f*life*life,(v[2]||0)*f*f*life*life]}
 const add=(v0,v1,t0,t1,end)=>{const d=end-t0;if(d<=0)return;const inv=t1>t0?1/(t1-t0):0;for(let c=0;c<3;c++){const b=((v1[c]||0)-(v0[c]||0))*inv;out[c]+=2*((v0[c]||0)*(f*d-(end*end-t0*t0)/2)+b*((f-t0)*d*d/2-d*d*d/3))}}
 if(a0>0)add(vs[0]||[],vs[0]||[],0,a0,Math.min(f,a0))
 for(let i=0;i<ts.length-1;i++){const t0=ts[i],t1=ts[i+1];if(t0>=f)break;if(t1<=t0)continue;add(vs[i]||[],vs[i+1]||vs[i],t0,t1,Math.min(f,t1))}
 const last=ts[ts.length-1];if(f>last)add(vs[vs.length-1]||[],vs[vs.length-1]||[],last,last,f)
 return out.map(v=>v*life*life)
}
// Analytic raw motion displacement for one particle slot (birthVelocity /
// birthDrag / birthAcceleration, worldAcceleration and velocityDynamics).
// Uses the same raw probability-table draws as native compileSystem records.
export function motionDisplacement(motion,particle,age,dt,life){
 if(!motion||!(dt>0)||!(life>0))return [0,0,0]
 const out=[0,0,0],mb=birthTableVector(birthVelocityAt(motion,age,dt,life),motion,'birthVelocity',particle),md=birthTableVector(birthVectorAt(motion,'birthDrag',age,dt,life),motion,'birthDrag',particle),ma=birthTableVector(birthVectorAt(motion,'birthAcceleration',age,dt,life),motion,'birthAcceleration',particle),mwa=motion.worldAccelerationDynamics?worldAccelerationCurveDisplacement(motion.worldAccelerationDynamics,dt,life):null
 for(let a=0;a<3;a++){
  const bv=mb?.[a]||0,bd=md?.[a]||0,ba=ma?.[a]||0,ef=Math.exp(-bd*dt)
  let add=bd>0?(bv/bd)*(1-ef)+(ba/bd)*(dt-(1-ef)/bd):bv*dt+.5*ba*dt*dt
  add+=(mwa?mwa[a]:(motion.worldAcceleration?.[a]||0)*dt*dt)*(motion.probabilityTables?.worldAcceleration?probabilityMultiplier(motion.probabilityTables.worldAcceleration[a],deterministicUnit(motion.ref,'worldAcceleration',particle,a)):1)
  out[a]=add
 }
 if(motion.velocityDynamics){const vd=velocityCurveDisplacement(motion.velocityDynamics,dt,life);out[0]+=vd[0];out[1]+=vd[1];out[2]+=vd[2]}
 return out
}
// textureMult has its own signed texDivMult, birth offset and scroll.
// Skin overlays use the same [scale, offset] packing as particle meshes.
export function skinMask(e,age){
 const mask=e.mask&&source(e.mask)?.tex
 if(!mask)return null
 const [x,y]=e.scale2||[],[u,v]=e.offset2||[0,0],[du,dv]=e.scroll2||[0,0]
 return {mask,maskUvCell:[x?1/x:1,y?1/y:1,u+du*age,v+dv*age]}
}
// Compile one authored native system at scene time `t`. U/V are the record's
// own normalized lifetime; colours and sizes are never brightened by an
// arbitrary display gain. Particle count is bounded for interactive GPUs but
// remains proportional to authored rate×life.
export function compileSystem(defs,t,{x=0,y=0,z=0,cameraScale=0,scale=1,aspect=1,heading=0,travel=0,area=1,textureFor=null,uvTransforms=true,flipbooks=true,motionFor=null}={}){
 const depthUnit=cameraScale>0?scale/cameraScale:.01
 const sprites=[],gpuMeshes=[],beams=[],distortions=[],trails=[]
 for(let i=0;i<defs.length;i++){
  const e=defs[i];if(!e.texture||e.kind==='skin')continue
  let age=t-(e.delay||0);if(age<0)continue
  // Raw particleLifetime defaults to 3 seconds when omitted; explicit
  // non-positive lifetimes keep the existing bounded/until heuristics.
  const life=e.life>0?e.life:e.life==null?3:e.once?2.33:1;if(e.once&&age>=life)continue;if(!e.once&&e.until>0&&t>=e.until+life)continue
  const u=life===Infinity?0:phase(age/life),col=color(e,u)
  // A continuous emitter (rate>1) may have zero global-phase colour while
  // younger particles are still visible; only reject single-particle records
  // here and let each particle's own phase check below decide.
  if((e.once||life===Infinity)&&(!col||col[3]<.003))continue
  const sz=evaluate(e.sizes,u,[1,1,1]),w0=Math.abs((e.size?.[0]??1)*(sz[0]??1)),h0=Math.abs((e.size?.[1]??e.size?.[0]??1)*(sz[1]??1))
   const tex=e.texture,baseTex=(textureFor&&textureFor(e))||source(tex);if(!baseTex)continue
   const mask=e.mask?source(e.mask)?.tex||null:null
   const scr=e.scroll||[0,0],off=e.offset||[0,0]
   const uv=[off[0]+scr[0]*age,off[1]+scr[1]*age]
   // texDiv/texDivMult are flipbook cell counts (columns, rows): a primitive's
   // 0..1 UV maps into a cell of 1/columns × 1/rows texture space. Fractional
   // counts such as Light R's base [1,.5] repeat the braided core twice, while
   // its mask texDivMult [1,2] maps into one half-height cell. VfxTextureMult
   // keeps its own offset/scroll transform instead of sharing the base UV.
   const div=uvTransforms?(e.scale||[1,1]):[1,1],du=div[0]?1/div[0]:1,dv=div[1]?1/div[1]:1,uvRect=[uv[0],uv[1],uv[0]+du,uv[1]+dv]
   // textureMult always owns its offset/scroll/cell grid independently of the
   // base emitter layer. Only missing/zero axes fall back to a full span. A negative divisor flips that axis.
   const moff=e.offset2||[0,0],mscr=e.scroll2||[0,0],mdiv=e.scale2||[1,1],muv=[moff[0]+mscr[0]*age,moff[1]+mscr[1]*age],xdiv=Number(mdiv[0]),ydiv=Number(mdiv[1]),mu=Number.isFinite(xdiv)&&xdiv!==0?1/xdiv:1,mv=Number.isFinite(ydiv)&&ydiv!==0?1/ydiv:1
   const maskUvRect=[muv[0],muv[1],muv[0]+mu,muv[1]+mv]
   // Our shaders always emit premultiplied colour. With that input, raw
   // PremultipliedAlpha (5) uses the same ONE / ONE_MINUS_SRC_ALPHA equation
   // as raw Alpha (1), so both map to the batch's normal state.
   const blend=e.blend===1||e.blend===5?'normal':e.blend===2?'subtract':'add'
   // Native Z_distort emitters are refraction sources, not grey additive or
   // source-over cards. Keep their authored state for the distortion target;
   // never present them as visible smoke while that channel is absent.
   if(/distort|heatbeam/i.test(`${e.name||''} ${baseTex.label||''}`)){
    const dc=Math.min(256,e.once||life===Infinity?1:Math.max(1,Math.ceil((e.rate||1)*life)))
    for(let j=0;j<dc;j++){
     const step=dc===1?u:phase(u+j/dc),dt=life===Infinity?age:step*life
     if(dt>age+.001||(!e.once&&e.until>0&&t-dt>e.until))continue
     const c=dc>1?color(e,step):col;if(!c||c[3]<.003)continue
     const S=dc>1?evaluate(e.sizes,step,[1,1,1]):sz,dw=Math.abs((e.size?.[0]??1)*(S[0]??1))*scale,dh=Math.abs((e.size?.[1]??e.size?.[0]??1)*(S[1]??1))*scale
     distortions.push({kind:e.kind||'sprite',name:e.name,emitter:i,texture:baseTex.tex,width:dw,height:dh,color:angleColor([c[0],c[1],c[2],c[3]]),blend,uvOffset:[off[0]+scr[0]*dt,off[1]+scr[1]*dt],scroll:scr,age,life,u:step,dt,rate:e.rate||1,rotation:((e.angle?.[0]||0)+(e.spin?.[0]||0)*dt)*Math.PI/180})
    }
    continue
   }
  if(e.model&&meshes[e.model]){
   const ring=/Ring|Indicator|Cracks|Swirls|Absorb|Cylinder/i.test(e.model),diam=meshes[e.model].reduce((m,a,j)=>{if(ring){if(j%6===0||j%6===2)m=Math.max(m,Math.abs(a))}else if(j%6===0||j%6===1)m=Math.max(m,Math.abs(a));return m},0)*2
   const count=Math.min(256,e.once||life===Infinity?1:Math.max(1,Math.ceil((e.rate||1)*life))),base=e.location||[0,0,0],vel=e.velocity||[0,0,0]
   for(let j=0;j<count;j++){
    const step=count===1?u:phase(u+j/count),dt=life===Infinity?age:step*life
    if(dt>age+.001||(!e.once&&e.until>0&&t-dt>e.until))continue
    const cc=count===1?col:color(e,step);if(!cc||cc[3]<.003)continue
    const S=count===1?sz:evaluate(e.sizes,step,[1,1,1]),wj=Math.abs((e.size?.[0]??1)*(S[0]??1)),hj=Math.abs((e.size?.[1]??e.size?.[0]??1)*(S[1]??1))
    const mmotion=resolvedMotion(e,motionFor),mbv=mmotion&&!mmotion.addVelocity?0:dt,mcv=mmotion?.constantVelocity
    let mmx=base[0]+mbv*(mcv?.[0]??vel[0]),mmy=base[1]+mbv*(mcv?.[1]??vel[1]),mmz=(base[2]||0)+mbv*(mcv?.[2]??vel[2]??0)
    if(mmotion){const mbirth=birthTableVector(birthVelocityAt(mmotion,age,dt,life),mmotion,'birthVelocity',j),mdrag=birthTableVector(birthVectorAt(mmotion,'birthDrag',age,dt,life),mmotion,'birthDrag',j),maccel=birthTableVector(birthVectorAt(mmotion,'birthAcceleration',age,dt,life),mmotion,'birthAcceleration',j),mwa=mmotion.worldAccelerationDynamics?worldAccelerationCurveDisplacement(mmotion.worldAccelerationDynamics,dt,life):null;for(let a=0;a<3;a++){const bv=mbirth?.[a]||0,bd=mdrag?.[a]||0,ba=maccel?.[a]||0,ef=Math.exp(-bd*dt),add=(bd>0?(bv/bd)*(1-ef)+(ba/bd)*(dt-(1-ef)/bd):bv*dt+.5*ba*dt*dt)+((mwa?mwa[a]:(mmotion.worldAcceleration?.[a]||0)*dt*dt)*(mmotion.probabilityTables?.worldAcceleration?probabilityMultiplier(mmotion.probabilityTables.worldAcceleration[a],deterministicUnit(mmotion.ref,'worldAcceleration',j,a)):1));if(a===0)mmx+=add;else if(a===1)mmy+=add;else mmz+=add}}
    if(mmotion?.velocityDynamics){const vd=velocityCurveDisplacement(mmotion.velocityDynamics,dt,life);mmx+=vd[0];mmy+=vd[1];mmz+=vd[2]}
    const ang=count>1?(j*2.399963229728653+i*.71):0,sx=mmx*scale,sy=mmy*scale,dx=sx*Math.cos(ang)+sy*Math.sin(ang),dy=-sy*Math.cos(ang)+sx*Math.sin(ang)
    const particleAge=count>1?dt:age,uvPart=[off[0]+scr[0]*particleAge,off[1]+scr[1]*particleAge]
    // Even a single-frame SCB can crop, repeat or reverse an axis.
    // Offset/scroll is already in uvPart and must only be applied once.
    let uvCell=du!==1||dv!==1?[du,dv,0,0]:null,meshFlipbook=null
    const mcols=Math.abs(Number(e.scale?.[0]||1)),mrows=Math.abs(Number(e.scale?.[1]||mcols)),mframes=Math.max(1,Math.round(e.frames||1)),mflipU=Number(e.scale?.[0])<0,mflipV=Number(e.scale?.[1])<0
    if(flipbooks&&mframes>1&&mcols>=1&&mrows>=1&&Math.round(mcols)===mcols&&Math.round(mrows)===mrows&&mcols*mrows>1){
     const fps=Number(e.fps)||0;let frame=Math.floor((Number(e.first)||0)+(fps>0?fps*particleAge:0))%mframes;if(frame<0)frame+=mframes
     const col=frame%mcols,row=Math.floor(frame/mcols)%mrows,su=1/mcols,sv=1/mrows
     uvCell=[mflipU?-su:su,mflipV?-sv:sv,mflipU?(col+1)*su:col*su,mflipV?(row+1)*sv:row*sv];meshFlipbook={cols:mcols,rows:mrows,frame,frames:mframes}
    }
    const mmuv=[moff[0]+mscr[0]*particleAge,moff[1]+mscr[1]*particleAge]
    gpuMeshes.push({texture:baseTex.tex,vertices:meshBuffer(meshes[e.model]),x:x+dx,y:y+dy,z:mmz,viewZ:z+mmz*depthUnit,lightDepthPx:mmz*scale,scale,model:modelMatrix(e,particleAge),name:e.name,emitter:i,size:e.size?.[0]??1,width:wj,height:hj,diam,modelName:e.model,blend,mask,uvOffset:uvPart,motionDisp:mmotion?[mmx-base[0],mmy-base[1],mmz-(base[2]||0)]:null,motionKind:mmotion?(mmotion.birthDrag?'drag':'linear'):null,motionRef:mmotion?.ref||null,motionAudit:mmotion?.audit||null,probabilityFactors:mmotion?motionProbabilityFactors(mmotion,j):null,uvCell,maskUvCell:mask?[mu,mv,mmuv[0],mmuv[1]]:null,flipbook:meshFlipbook,particle:j,age:particleAge,emitterAge:age,life,u:step,color:angleColor([cc[0],cc[1],cc[2],cc[3]])})
   }
   continue
  }
  if(e.kind==='beam'){
   // Keep beams as lengthwise quads rather than pretending their singular Y
   // authoring value is a screen-space sprite height. The cast geometry stage
   // supplies origin/direction/range and converts cross-width with the client
   // portrait's .255 beam-width factor.
   beams.push({kind:'beam',name:e.name,texture:baseTex.tex,mask,width:w0*scale,thickness:h0*scale,color:angleColor([col[0],col[1],col[2],col[3]]),blend,uvOffset:uv,scroll:scr,uv:uvTransforms?uvRect:undefined,maskUv:uvTransforms?maskUvRect:undefined,age,life,u,rate:e.rate||1,viewZ:z,rotation:((e.angle?.[0]||0)+(e.spin?.[0]||0)*age)*Math.PI/180})
   continue
  }
  const count=Math.min(256,e.once||life===Infinity?1:Math.max(1,Math.ceil((e.rate||1)*life)))
  // Some extracted trail records lost their `kind` tag (e.g. Light W's
  // Trail4) while retaining the Trail* name, Q_trail texture and velocity.
  // Normalize those back to the ribbon pipeline instead of emitting 1px-tall
  // sprite cards.
  const isTrail=e.kind==='trail'||/^(Trail\d*|Ribbon_Center\d*)$/i.test(e.name||''),isGround=e.kind==='ground',base=e.location||[0,0,0],vel=e.velocity||[0,0,0]
  for(let j=0;j<count;j++){
   const step=count===1?u:phase(u+j/count),dt=life===Infinity?age:step*life
   if(dt>age+.001||(!e.once&&e.until>0&&t-dt>e.until))continue
   const ageUV=count>1?dt:age
   const c=count>1?color(e,step):col;if(!c||c[3]<.003)continue
   const S=count>1?evaluate(e.sizes,step,[1,1,1]):sz,w=Math.abs((e.size?.[0]??1)*(S[0]??1))*scale,h=Math.abs((e.size?.[1]??e.size?.[0]??1)*(S[1]??1))*scale
   let rot=((e.angle?.[0]||0)+(e.spin?.[0]||0)*ageUV)*Math.PI/180
    if(isTrail){
     const motion=resolvedMotion(e,motionFor),cvs=motion?.constantVelocity,tv=cvs?(motion.addVelocity?[vel[0]+(cvs[0]||0),vel[1]+(cvs[1]||0),(vel[2]||0)+(cvs[2]||0)]:[cvs[0]||0,cvs[1]||0,cvs[2]||0]):(motion&&!motion.addVelocity?[0,0,0]:[vel[0],vel[1],vel[2]||0])
      if(motion&&dt>0){const tbirth=birthTableVector(birthVelocityAt(motion,age,dt,life),motion,'birthVelocity',j),tdrag=birthTableVector(birthVectorAt(motion,'birthDrag',age,dt,life),motion,'birthDrag',j),taccel=birthTableVector(birthVectorAt(motion,'birthAcceleration',age,dt,life),motion,'birthAcceleration',j),twa=motion.worldAccelerationDynamics?worldAccelerationCurveDisplacement(motion.worldAccelerationDynamics,dt,life):null;for(let a=0;a<3;a++){const bv=tbirth?.[a]||0,bd=tdrag?.[a]||0,ba=taccel?.[a]||0,ef=Math.exp(-bd*dt),disp=bd>0?(bv/bd)*(1-ef)+(ba/bd)*(dt-(1-ef)/bd):bv*dt+.5*ba*dt*dt;tv[a]=(tv[a]||0)+disp/dt+((twa?twa[a]/dt:(motion.worldAcceleration?.[a]||0)*dt)*(motion.probabilityTables?.worldAcceleration?probabilityMultiplier(motion.probabilityTables.worldAcceleration[a],deterministicUnit(motion.ref,'worldAcceleration',j,a)):1))}}
     if(motion?.velocityDynamics&&dt>0){const vd=velocityCurveDisplacement(motion.velocityDynamics,dt,life);for(let a=0;a<3;a++)tv[a]+=vd[a]/dt}
     trails.push({kind:'trail',name:e.name,emitter:i,texture:baseTex.tex,mask,width:w,height:h,location:[base[0],base[1],base[2]||0],velocity:tv,motionVelocity:motion?tv:null,color:angleColor(c),blend,uvOffset:[off[0]+scr[0]*ageUV,off[1]+scr[1]*ageUV],scroll:scr,age,life,u:step,step,dt,rate:e.rate||1,viewZ:z+(base[2]||0)*depthUnit,motionRef:motion?.ref||null,motionAudit:motion?.audit||null,probabilityFactors:motion?motionProbabilityFactors(motion,j):null});continue}
   // Radial/location rotation follows the native emitter space. Depth z is
   // intentionally listed on the record for the next vertex-shader stage.
    const motion=resolvedMotion(e,motionFor)
   const baseVel=motion&&!motion.addVelocity?0:dt
   const cvx=motion?.constantVelocity?.[0]??vel[0],cvy=motion?.constantVelocity?.[1]??vel[1]
   let mx=(base[0]+baseVel*cvx),my=(base[1]+baseVel*cvy)
   let mz=(base[2]||0)+baseVel*(motion?.constantVelocity?.[2]??vel[2]??0)
    if(motion){const sbirth=birthTableVector(birthVelocityAt(motion,age,dt,life),motion,'birthVelocity',j),sdrag=birthTableVector(birthVectorAt(motion,'birthDrag',age,dt,life),motion,'birthDrag',j),saccel=birthTableVector(birthVectorAt(motion,'birthAcceleration',age,dt,life),motion,'birthAcceleration',j),swa=motion.worldAccelerationDynamics?worldAccelerationCurveDisplacement(motion.worldAccelerationDynamics,dt,life):null;for(let a=0;a<3;a++){const bv=sbirth?.[a]||0,bd=sdrag?.[a]||0,ba=saccel?.[a]||0,ef=Math.exp(-bd*dt),add=(bd>0?(bv/bd)*(1-ef)+(ba/bd)*(dt-(1-ef)/bd):bv*dt+.5*ba*dt*dt)+((swa?swa[a]:(motion.worldAcceleration?.[a]||0)*dt*dt)*(motion.probabilityTables?.worldAcceleration?probabilityMultiplier(motion.probabilityTables.worldAcceleration[a],deterministicUnit(motion.ref,'worldAcceleration',j,a)):1));if(a===0)mx+=add;else if(a===1)my+=add;else mz+=add}}
   if(motion?.velocityDynamics){const vd=velocityCurveDisplacement(motion.velocityDynamics,dt,life);mx+=vd[0];my+=vd[1];mz+=vd[2]}
   const ang=count>1?(j*2.399963229728653+i*.71):0,sx=mx*scale,sy=my*scale
   const dx=sx*Math.cos(ang)+sy*Math.sin(ang),dy=-sy*Math.cos(ang)+sx*Math.sin(ang)
   let W=w,H=h*aspect;if(isGround&&H<1.5)H=W
    // birthUvScrollRate is per particle age, not the global emitter clock.
    const puv=[off[0]+scr[0]*ageUV,off[1]+scr[1]*ageUV],pmuv=[moff[0]+mscr[0]*ageUV,moff[1]+mscr[1]*ageUV],puvRect=[puv[0],puv[1],puv[0]+du,puv[1]+dv],pmaskRect=[pmuv[0],pmuv[1],pmuv[0]+mu,pmuv[1]+mv]
    let spriteUv=uvTransforms?puvRect:[puv[0],puv[1],puv[0]+1,puv[1]+1],spriteMaskUv=mask?pmaskRect:undefined,flipbook=null,maskFlipbook=null
    const rawCols=Math.abs(Number(e.scale?.[0]||1)),rawRows=Math.abs(Number(e.scale?.[1]||rawCols)),flipU=Number(e.scale?.[0])<0,flipV=Number(e.scale?.[1])<0,countFrames=Math.max(1,Math.round(e.frames))
    if(flipbooks&&e.frames>1&&rawCols>=1&&rawRows>=1&&Math.round(rawCols)===rawCols&&Math.round(rawRows)===rawRows&&rawCols*rawRows>1){
     // texDiv is the flipbook grid (columns, rows). Raw engines advance the
     // cell by frameRate×particleAge from startFrame; zero/absent rate keeps a
     // fixed cell instead of exposing the whole sprite sheet in one quad.
     const cols=rawCols,rows=rawRows,fps=Number(e.fps)||0
     let frame=Math.floor((Number(e.first)||0)+(fps>0?fps*(count>1?dt:age):0))%countFrames;if(frame<0)frame+=countFrames
     const col=frame%cols,row=Math.floor(frame/cols)%rows,gu=((puv[0]%1)+1)%1,gv=((puv[1]%1)+1)%1
     let cu=(col+gu)/cols,cv=(row+gv)/rows,su=1/cols,sv=1/rows
     if(flipU){cu+=su;su=-su}if(flipV){cv+=sv;sv=-sv}
     spriteUv=[cu,cv,cu+su,cv+sv]
     flipbook={cols,rows,frame,frames:countFrames}
     if(mask&&e.scale2){
      const mc=Number(e.scale2[0]),mr=Number(e.scale2[1])
      if(mc>=1&&mr>=1&&Math.round(mc)===mc&&Math.round(mr)===mr){
       // textureMult shares the base frame number but has its own grid and
       // scroll/offset; cells wrap modulo its own grid size.
       const mf=frame%(mc*mr),mcol=mf%mc,mrow=Math.floor(mf/mc),mo=e.offset2||[0,0],ms=e.scroll2||[0,0],mu=mo[0]+ms[0]*(count>1?dt:age),mv=mo[1]+ms[1]*(count>1?dt:age),mgu=((mu%1)+1)%1,mgv=((mv%1)+1)%1,mcu=(mcol+mgu)/mc,mcv=(mrow+mgv)/mr
       spriteMaskUv=[mcu,mcv,mcu+1/mc,mcv+1/mr];maskFlipbook={cols:mc,rows:mr,frame:mf}
      }
     }
    }
    sprites.push({texture:baseTex.tex,mask,x:x+dx,y:y+dy,w:W,h:H,rot,color:angleColor(c),blend,uv:spriteUv,maskUv:spriteMaskUv,z:mz*scale,viewZ:z+mz*depthUnit,orientation3:isGround?modelMatrix(e,ageUV):null,name:e.name,emitter:i,kind:e.kind||'sprite',particle:j,age,emitterAge:age,life,u:step,particleAge:ageUV,loc:[base[0],base[1],base[2]||0],motionDisp:motion?[mx-base[0],my-base[1],mz-(base[2]||0)]:null,motionKind:motion?(motion.birthDrag?'drag':'linear'):null,motionRef:motion?.ref||null,motionAudit:motion?.audit||null,probabilityFactors:motion?motionProbabilityFactors(motion,j):null,flipbook,maskFlipbook})
  }
 }
 return {sprites,gpuMeshes,beams,distortions,trails}
}
// Convert one compiled native beam into the lengthwise HDR quad consumed by
// createSpriteBatch. `origin` is the cast centre, `direction` is the projected
// normal angle and `length` is the end point distance in the same pixel space.
export function layoutBeam(beam,{x=0,y=0,direction=0,length=0,crossFactor=.255}={}){
 const len=Math.max(0,length),u=beam.uvOffset||[0,0]
 return {...beam,kind:'beamQuad',x:x+Math.cos(direction)*len*.5,y:y+Math.sin(direction)*len*.5,w:Math.max(0,beam.width*crossFactor),h:len,rot:direction-Math.PI/2,uv:beam.uv||[u[0],u[1],u[0]+1,u[1]+1],maskUv:beam.maskUv}
}
export function modelMatrix(e,age=0){
 const a=e.angle||[0,0,0],s=e.spin||[0,0,0],rx=(a[0]+s[0]*age)*Math.PI/180,ry=(a[1]+s[1]*age)*Math.PI/180,rz=(a[2]+s[2]*age)*Math.PI/180
 const cx=Math.cos(rx),sx=Math.sin(rx),cy=Math.cos(ry),sy=Math.sin(ry),cz=Math.cos(rz),sz=Math.sin(rz)
 // Rx * Ry * Rz column-major for WebGL.
 return new Float32Array([cy*cz,sx*sy*cz+cx*sz,-cx*sy*cz+sx*sz, -cy*sz,-sx*sy*sz+cx*cz,cx*sy*sz+sx*cz, sy,-sx*cy,cx*cy])
}
