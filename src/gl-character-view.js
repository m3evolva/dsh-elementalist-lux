// Standalone GPU character preview. Existing compact-GLB accessors feed real
// skin attributes; animation channels drive the floating-point bone palette.
import {Matrix4,Quaternion,Vector3,Euler} from 'three'
import {unpack} from './model-meta.js'
import {createCharacterProgram,createCharacterMesh,createBonePalette,setCharacterLighting} from './gl-character.js'
import {initEffects,profiles,source,system} from './effects.js'
import {compileSystem} from './gl-compile.js'
import {environmentLight} from './gl-environment.js'
import {compileVfxLights,setVfxLightTuning,getVfxLightTuning,setVfxNativeDepthEnabled,getVfxNativeDepthEnabled} from './gl-vfx-lights.js'
import {createVfx3DBatch} from './gl-vfx-3d.js'
import {createHdrTarget} from './gl-hdr-target.js'
import {createDistortionField} from './gl-distortion.js'
import {computeLightRCast,buildLightRFrame,lightRRimState,lightRRimLayers} from './gl-light-r.js'
import {buildLightWFrame} from './gl-light-w.js'
import {buildLightQFrame} from './gl-light-q.js'
import {buildLightEFrame} from './gl-light-e.js'
import {computeMountAnchors,buildPersistentFrame} from './gl-persistent.js'
import {PROCEDURAL_ACTIONS,PROCEDURAL_ACTION_LENGTHS,proceduralRoutine} from './gl-procedural-actions.js'
import {expressionBasis} from './procedural-expressions.js'
export async function mountCharacterPreview(canvas,arrayBuffer,image,form='Light',options={}){
 const gl=canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:true,preserveDrawingBuffer:true,powerPreference:options.powerPreference||'default'});if(!gl)throw Error('WebGL2 unavailable')
 const {g,get}=unpack(arrayBuffer),skin=g.skins[0],nodes=g.nodes,N=nodes.length
 // Mutable rest pose. Full transforms are reset before every clip sample.
 const T=new Float32Array(N*3),R=new Float32Array(N*4),S=new Float32Array(N*3),SS=new Float32Array(N*3)
 nodes.forEach((n,i)=>{T.set(n.translation||[0,0,0],i*3);R.set(n.rotation||[0,0,0,1],i*4);S.set(n.scale||[1,1,1],i*3)})
 const clips=new Map();for(const a of g.animations||[]){clips.set(a.name||('clip'+clips.size),a.channels.map(c=>{const s=a.samplers[c.sampler],v={label:c.target.path,node:c.target.node,path:{rotation:'q',translation:'p',scale:'s'}[c.target.path],time:get(s.input),values:get(s.output),interp:s.interpolation||'LINEAR'};return v}).filter(v=>v.path))}
 // Khada model.json clip names for the same original Skin7 animation channels.
 const VIEWER_CLIP_ALIASES={transform_Start_Water:'lux_skin07_transform_water.anm',transform_Start_Air:'lux_skin07_transform_air.anm',lux_skin07_transform_nature:'lux_skin07_transform_nature.anm',transform_Start_Fire:'lux_skin07_transform_fire.anm',transform_Start_Dark:'lux_skin07_transform_dark.anm',transform_Start_Ice:'lux_skin07_transform_ice.anm',transform_Start_Storm:'lux_skin07_transform_storm.anm',transform_Start_Magma:'lux_skin07_transform_magma.anm',transform_Start_Mystic:'Lux_Skin07_Transform_Mystic.anm',Recall_Base:'lux_skin07_recall_beginningALL.anm',Recall_Exit:'lux_skin07_recall_exit_light.anm',Recall_Exit_Ice:'lux_skin07_recall_exit_frost.anm',Recall_Winddown_Ice:'lux_skin07_recall_winddown_frost.anm'};for(const [alias,raw] of Object.entries(VIEWER_CLIP_ALIASES)){const ch=clips.get(raw);if(ch&&!clips.has(alias))clips.set(alias,ch)}
 const danceIntroChannels=clips.get('Dance_Intro');if(!danceIntroChannels)throw Error('Full GLB is missing original Dance_Intro');const danceIntroDuration=Math.max(...danceIntroChannels.map(c=>c.time[c.time.length-1]||0));
 let ghostFrame=null,danceState=null,ghostTexture=null,ghostTextureSource=null,ghostEnabled=true,lastGhost={active:false,actors:0}
 const world=Array.from({length:N},()=>new Matrix4()),worldQ=Array.from({length:N},()=>new Quaternion()),local=new Matrix4(),localQ=new Quaternion(),pos=new Vector3(),quat=new Quaternion(),quatB=new Quaternion(),scale=new Vector3(),inv=get(skin.inverseBindMatrices),palette=createBonePalette(gl,skin.joints.length),mats=new Float32Array(skin.joints.length*16),weapon=nodes.findIndex(n=>n.name==='Weapon'),wu=nodes.findIndex(n=>n.name==='Buffbone_Glb_Weapon_Upper'),wl=nodes.findIndex(n=>n.name==='Buffbone_Glb_Weapon_Lower')
 // Compact GLB inverse binds never change during a view's lifetime.
 const inverseBinds=skin.joints.map((_,k)=>new Matrix4().fromArray(inv,k*16))
 function updatePalette(){
  for(let k=0;k<skin.joints.length;k++){
   local.multiplyMatrices(world[skin.joints[k]],inverseBinds[k])
   mats.set(local.elements,k*16)
  }
  palette.update(mats)
 }
let staffIntact=true,staffMetrics={},lastGrip=null,lastGrips=[],lastAction=null,expressionsEnabled=true,vfxLightsEnabled=true,persistentProbabilityEnabled=true,persistentMotionEnabled=true,persistentEmissionEnabled=true,persistentOrbitalEnabled=true,persistentMeshUvOffsetEnabled=true,persistentSkinUvScaleEnabled=true,persistentMeshEmissionEnabled=true,persistentSpawnShapeEnabled=true,persistentSpawnRotationEnabled=true
 const ordered=[],parents=new Int32Array(N).fill(-1),seen=new Uint8Array(N);const visit=(i,p)=>{if(seen[i])return;seen[i]=1;ordered.push([i,p]);parents[i]=p;for(const c of nodes[i].children||[])visit(c,i)};visit(1,null);for(const r of g.scenes?.[0]?.nodes||[])visit(r,null);for(let i=0;i<N;i++)if(!seen[i])visit(i,null)
  function sampleClip(name,time,action='',clock=time){
   // Reset every TRS channel, including weapon roots that are not children of the body root.
   for(let i=0;i<N;i++){const n=nodes[i];T.set(n.translation||[0,0,0],i*3);R.set(n.rotation||[0,0,0,1],i*4);S.set(n.scale||[1,1,1],i*3)}
   let channels=clips.get(name),sampleTime=time,danceLoop=null,loopDuration=0,waveMotions=null,waveTime=0,waveK=0,proceduralMotions=null,proceduralTime=0,proceduralActivity=null,overlayMotions=null
   ghostFrame=null;danceState=null;lastGrip=null;lastGrips=[];lastAction=null
   if(name==='Dance'){
    if(time<danceIntroDuration){channels=clips.get('Dance_Intro');sampleTime=time}
    else{loopDuration=clipDuration('Dance_Loop');danceLoop=(time-danceIntroDuration)%loopDuration;channels=clips.get('Dance_Loop');sampleTime=danceLoop}
   }
   if(!channels)throw Error('Unknown animation clip '+name)
   for(const c of channels){const a=c.time,v=c.values,n=c.path==='q'?4:3;let l=0,h=a.length-1;if(a.length===1)l=h=0;else while(h>l+1){const m=(l+h)>>1;if(a[m]>sampleTime)h=m;else l=m}
    const lo=l*n,hi=h*n,k=h===l?0:Math.max(0,Math.min(1,(sampleTime-a[l])/(a[h]-a[l]))),dst=c.path==='q'?R:c.path==='p'?T:S,base=c.node*n*3
    if(c.path==='q'){quat.fromArray(v,lo);quatB.fromArray(v,hi);quat.slerp(quatB,k);R.set([quat.x,quat.y,quat.z,quat.w],c.node*4)}
    else{const out=c.path==='p'?T:S,off=c.node*3;for(let j=0;j<3;j++)out[off+j]=c.interp==='STEP'?v[lo+j]:v[lo+j]+(v[hi+j]-v[lo+j])*k}
   }
   if(action==='bow'){
    // Stable1.2.0 companion-authored bow: a GPU pose overlay on the original
    // Idle1 sample, not a claim of a client bow animation. Eases to zero at ends.
    const dur=2.9,t=Math.max(0,Number(clock)||0),u=Math.max(0,Math.min(1,t/dur)),env=ease(t/.45)*ease((dur-t)/.45),k=Math.sin(Math.PI*u)**2
    const ax=new Vector3(1,0,0),az=new Vector3(0,0,1)
    const move=(bone,axis,angle)=>{if(!angle)return;const i=nodes.findIndex(n=>n.name===bone);if(i<0)return;let q=overlayMotions?.get(i);if(!q){q=new Quaternion();if(!overlayMotions)overlayMotions=new Map();overlayMotions.set(i,q)}q.premultiply(new Quaternion().setFromAxisAngle(axis,angle))}
    move('Spine1',ax,.46*k);move('Neck',ax,.17*k);move('Head',az,-.08*k);move('Weapon',ax,.32*k);const wi=nodes.findIndex(n=>n.name==='Weapon');if(wi>=0)T[wi*3+1]-=.16*k
   }
   if(action==='trace'){
    // Stable1.2.0 companion-authored tracing gesture on original Idle1.
    const dur=4.1,t=Math.max(0,Number(clock)||0),u=Math.max(0,Math.min(1,t/dur)),env=ease(t/.45)*ease((dur-t)/.45),a=2*Math.PI*u
    const ax=new Vector3(1,0,0),ay=new Vector3(0,1,0),az=new Vector3(0,0,1)
    const move=(bone,axis,angle)=>{if(!angle)return;const i=nodes.findIndex(n=>n.name===bone);if(i<0)return;let q=overlayMotions?.get(i);if(!q){q=new Quaternion();if(!overlayMotions)overlayMotions=new Map();overlayMotions.set(i,q)}q.premultiply(new Quaternion().setFromAxisAngle(axis,angle))}
    move('L_Shoulder',az,env*(1.49+.33*Math.cos(a)));move('L_Shoulder',ax,-.63*env);move('L_Elbow',ax,(.68+.34*Math.sin(a))*env);move('L_Hand',az,env*.42*Math.cos(a));move('Head',ay,env*(.28+.15*Math.sin(a)));move('Head',ax,-.20*env)
   }
   if(action==='listen'){
    // Stable1.2.0 companion-authored attentive listening gesture on Idle1.
    const dur=3.8,t=Math.max(0,Number(clock)||0),u=Math.max(0,Math.min(1,t/dur)),env=ease(t/.45)*ease((dur-t)/.45)
    const ax=new Vector3(1,0,0),az=new Vector3(0,0,1)
    const move=(bone,axis,angle)=>{if(!angle)return;const i=nodes.findIndex(n=>n.name===bone);if(i<0)return;let q=overlayMotions?.get(i);if(!q){q=new Quaternion();if(!overlayMotions)overlayMotions=new Map();overlayMotions.set(i,q)}q.premultiply(new Quaternion().setFromAxisAngle(axis,angle))}
    move('Neck',az,.23*env);move('Head',ax,.13*env*Math.sin(2*Math.PI*u*2.5));move('Spine2',ax,.1*env)
   }
   if(action==='spin'){
    // Stable1.2.0 companion-authored staff lift/orbit gesture on original Idle1.
    const dur=3.5,t=Math.max(0,Number(clock)||0),u=Math.max(0,Math.min(1,t/dur)),env=ease(t/.45)*ease((dur-t)/.45)
    const ax=new Vector3(1,0,0),ay=new Vector3(0,1,0),az=new Vector3(0,0,1)
    const move=(bone,axis,angle)=>{if(!angle)return;const i=nodes.findIndex(n=>n.name===bone);if(i<0)return;let q=overlayMotions?.get(i);if(!q){q=new Quaternion();if(!overlayMotions)overlayMotions=new Map();overlayMotions.set(i,q)}q.premultiply(new Quaternion().setFromAxisAngle(axis,angle))}
    const wi=nodes.findIndex(n=>n.name==='Weapon');if(wi>=0){T[wi*3+1]+=env*(.48+.09*Math.sin(2*Math.PI*u));T[wi*3+2]+=.55*env}
    move('Weapon',az,2*Math.PI*ease((u-.09)/.82));move('Head',ax,-.23*env);move('R_Elbow',ax,-.31*env);move('Spine1',ay,.13*env)
   }
   if(action==='wave'){
    // Complete stable1.2.0 companion-authored Wave routine. Torso motions are
    // accumulated in model space, then converted to local joint space against
    // the live parent world orientation (the stable rig's move() rule).
    waveTime=Math.max(0,Number(clock)||0);waveK=ease(waveTime/.58)*ease((4.2-waveTime)/.58)
    const k=waveK,ax=new Vector3(1,0,0),ay=new Vector3(0,1,0),az=new Vector3(0,0,1)
    waveMotions=new Map()
    const add=(bone,axis,angle)=>{if(!angle)return;const i=nodes.findIndex(n=>n.name===bone);if(i<0)return;let q=waveMotions.get(i);if(!q){q=new Quaternion();waveMotions.set(i,q)}q.premultiply(new Quaternion().setFromAxisAngle(axis,angle))}
    add('Spine1',ax,.078*k);add('Spine2',ax,.078*k*.68);add('Spine1',ay,-.16*k);add('Spine3',az,.089*k*Math.sin(2*waveTime))
   }
   if(PROCEDURAL_ACTIONS.has(action)&&action!=='wave'){
    // Keep the original thought and sleep gestures on the live hierarchy.
    proceduralTime=Math.max(0,Number(clock)||0)
    const dur=PROCEDURAL_ACTION_LENGTHS[action],t=action==='rest'?proceduralTime:proceduralTime%dur
    proceduralMotions=new Map()
    const add=(bone,axis,angle)=>{if(!angle)return;const i=nodes.findIndex(n=>n.name===bone);if(i<0)return;let q=proceduralMotions.get(i);if(!q){q=new Quaternion();proceduralMotions.set(i,q)}q.premultiply(new Quaternion().setFromAxisAngle(axis,angle))}
    const weaponAdapter=weapon>=0?{p:new Vector3().fromArray(T,weapon*3),q:new Quaternion().fromArray(R,weapon*4),s:new Vector3().fromArray(S,weapon*3)}:null
    proceduralActivity=proceduralRoutine(action,t,proceduralTime,weaponAdapter,add)
    if(weaponAdapter&&weapon>=0){weaponAdapter.p.toArray(T,weapon*3);weaponAdapter.q.toArray(R,weapon*4);weaponAdapter.s.toArray(S,weapon*3)}
    lastAction=proceduralActivity
   }
   if(name==='Idle1'&&(action===''||action==='idle'||PROCEDURAL_ACTIONS.has(action)||action==='bow'||action==='trace'||action==='listen'||action==='spin')&&idleSwayEnabled){
    const it=Math.max(0,Number(clock)||0),ik=1-Math.max(proceduralActivity?.k||0,waveK||0)
    const axx=new Vector3(1,0,0),ayy=new Vector3(0,1,0),azz=new Vector3(0,0,1)
    const idleMotions=proceduralMotions||waveMotions||(proceduralMotions=new Map())
    const move=(bone,axis,angle)=>{if(!angle)return;const bi=nodes.findIndex(n=>n.name===bone);if(bi<0)return;let q=idleMotions.get(bi);if(!q){q=new Quaternion();idleMotions.set(bi,q)}q.premultiply(new Quaternion().setFromAxisAngle(axis,angle))}
    const breath=Math.sin(it*2.36)*.011
    move('Spine3',axx,breath);move('Head',ayy,idleGaze.x*.37*ik);move('Head',axx,idleGaze.y*.22*ik-breath);move('Neck',azz,.035*Math.sin(it*1.25))
   }
   if(overlayMotions){const merged=proceduralMotions||waveMotions||(proceduralMotions=new Map());for(const [i,q] of overlayMotions){const ex=merged.get(i);if(ex)ex.premultiply(q);else merged.set(i,q)}}
   for(const [i,parent] of ordered){
    pos.fromArray(T,i*3);quat.fromArray(R,i*4);scale.fromArray(S,i*3)
    const motion=waveMotions?.get(i)||proceduralMotions?.get(i)
    if(motion){
     if(parent===null)quatB.copy(motion).multiply(quat)
     else quatB.copy(worldQ[parent]).invert().multiply(motion).multiply(worldQ[parent]).multiply(quat)
     quat.copy(quatB);R.set([quat.x,quat.y,quat.z,quat.w],i*4)
    }
    local.compose(pos,quat,scale);localQ.copy(quat)
    if(parent===null){world[i].copy(local);worldQ[i].copy(localQ)}else{world[i].multiplyMatrices(world[parent],local);worldQ[i].copy(worldQ[parent]).multiply(localQ)}
   }
   if(action==='wave'&&waveK>0){
    // Stable1.2.0 interact(): first aim the head at the authored attention
    // quaternion, then solve the left arm to the wave target. No CPU raster,
    // mask or prop is involved; only GPU-bound local joint transforms change.
    const t=waveTime,k=waveK,id=name=>nodes.findIndex(n=>n.name===name)
    const updateNode=i=>{const p=parents[i];pos.fromArray(T,i*3);quat.fromArray(R,i*4);scale.fromArray(S,i*3);local.compose(pos,quat,scale);localQ.copy(quat);if(p<0){world[i].copy(local);worldQ[i].copy(localQ)}else{world[i].multiplyMatrices(world[p],local);worldQ[i].copy(worldQ[p]).multiply(localQ)}}
    const worldPos=i=>new Vector3().setFromMatrixPosition(world[i])
    const head=id('Head'),neck=id('Neck'),chest=id('Spine3'),shoulder=id('L_Shoulder'),fore=id('L_Elbow'),hand=id('L_Hand')
    if(head>=0&&neck>=0){
     const breathe=Math.sin(t*1.88)
     const attention=new Quaternion().setFromEuler(new Euler(k*(.081*Math.sin(3.5*t)+.036*breathe),-.073*k,k*(.16+.041*breathe),'YXZ')).multiply(new Quaternion().setFromAxisAngle(new Vector3(0,1,0),Math.PI))
     const look=quat.copy(worldQ[head]).slerp(attention,k)
     quatB.copy(worldQ[neck]).invert().multiply(look)
     R.set([quatB.x,quatB.y,quatB.z,quatB.w],head*4);updateNode(head)
    }
    if(shoulder>=0&&fore>=0&&hand>=0&&chest>=0){
     const applyDelta=(i,turn)=>{const p=parents[i];quat.fromArray(R,i*4);if(p>=0)quatB.copy(worldQ[p]).invert().multiply(turn).multiply(worldQ[p]).multiply(quat);else quatB.copy(turn).multiply(quat);R.set([quatB.x,quatB.y,quatB.z,quatB.w],i*4);updateNode(i)}
     const aim=(i,axis,dir)=>{const old=axis.clone().normalize().applyQuaternion(worldQ[i]);applyDelta(i,new Quaternion().setFromUnitVectors(old,dir.clone().normalize()))}
     const A=worldPos(shoulder),B=worldPos(fore),C=worldPos(hand),center=worldPos(chest),axis=new Vector3(1,0,0)
     const fingers=new Vector3(.53*Math.sin(6.25*t),.94,.31),tip=fingers.clone().normalize()
     const goal=center.clone().add(new Vector3(.329+.065*Math.sin(6.25*t),.148+.049*Math.sin(t*3),.103))
     const p=goal.clone().addScaledVector(tip,-.068),axisHand=axis.clone().applyQuaternion(worldQ[hand]).lerp(tip,k)
     const span=p.lerp(C,1-k).clone().sub(A),a=A.distanceTo(B),b=B.distanceTo(C),d=Math.max(.05,Math.min(a+b-.001,span.length()))
     span.normalize();const along=(a*a-b*b+d*d)/(2*d),bend=Math.sqrt(Math.max(0,a*a-along*along)),pole=new Vector3(.87,-1,-.24)
     pole.addScaledVector(span,-pole.dot(span)).normalize()
     const elbow=B.clone().sub(A);elbow.addScaledVector(span,-elbow.dot(span))
     const off=elbow.lerp(pole,k).normalize().multiplyScalar(bend).addScaledVector(span,along)
     const elbowAxis=new Vector3().fromArray(T,fore*3),handAxis=new Vector3().fromArray(T,hand*3)
     aim(shoulder,elbowAxis,off);updateNode(fore)
     aim(fore,handAxis,span.clone().multiplyScalar(d).sub(off));updateNode(hand)
     aim(hand,axis,axisHand)
     const actual=worldPos(hand).addScaledVector(axis.clone().applyQuaternion(worldQ[hand]),.068)
     lastGrip={side:1,weight:k,goal:goal.toArray(),actual:actual.toArray(),error:goal.distanceTo(actual)}
    }
    for(const [i] of ordered)updateNode(i)
   }
   if(proceduralActivity&&proceduralActivity.k>0){
    // Head attention and two-bone arm IK for thought and sleep.
    const a=proceduralActivity,k=a.k,t=a.t,id=name=>nodes.findIndex(n=>n.name===name)
    const updateNode=i=>{const p=parents[i];pos.fromArray(T,i*3);quat.fromArray(R,i*4);scale.fromArray(S,i*3);local.compose(pos,quat,scale);localQ.copy(quat);if(p<0){world[i].copy(local);worldQ[i].copy(localQ)}else{world[i].multiplyMatrices(world[p],local);worldQ[i].copy(worldQ[p]).multiply(localQ)}}
    const worldPos=i=>new Vector3().setFromMatrixPosition(world[i])
    const neck=id('Neck'),head=id('Head'),chest=id('Spine3')
    if(head>=0&&neck>=0){
     const look=quat.copy(worldQ[head]).slerp(a.attention,k)
     quatB.copy(worldQ[neck]).invert().multiply(look)
     R.set([quatB.x,quatB.y,quatB.z,quatB.w],head*4);updateNode(head)
    }
    const grips=[]
    const applyDelta=(i,turn)=>{const p=parents[i];quat.fromArray(R,i*4);if(p>=0)quatB.copy(worldQ[p]).invert().multiply(turn).multiply(worldQ[p]).multiply(quat);else quatB.copy(turn).multiply(quat);R.set([quatB.x,quatB.y,quatB.z,quatB.w],i*4);updateNode(i)}
    const aim=(i,axis,dir)=>{const old=axis.clone().normalize().applyQuaternion(worldQ[i]);applyDelta(i,new Quaternion().setFromUnitVectors(old,dir.clone().normalize()))}
    const grip=(s,goal,fingers,power,spread=.04)=>{
     const side=s>0?'L_':'R_',upper=id(side+'Shoulder'),fore=id(side+'Elbow'),hand=id(side+'Hand')
     const A=worldPos(upper),B=worldPos(fore),C=worldPos(hand),axis=new Vector3(s,0,0),tip=fingers.clone().normalize()
     const p=goal.clone().addScaledVector(tip,-.068),axisHand=axis.clone().applyQuaternion(worldQ[hand]).lerp(tip,power)
     const span=p.lerp(C,1-power).clone().sub(A),aa=A.distanceTo(B),bb=B.distanceTo(C),d=Math.max(.05,Math.min(aa+bb-.001,span.length()))
     span.normalize();const along=(aa*aa-bb*bb+d*d)/(2*d),bend=Math.sqrt(Math.max(0,aa*aa-along*along)),pole=new Vector3(s*(.37+spread),-1,-.24)
     pole.addScaledVector(span,-pole.dot(span)).normalize()
     const elbow=B.clone().sub(A);elbow.addScaledVector(span,-elbow.dot(span))
     const off=elbow.lerp(pole,power).normalize().multiplyScalar(bend).addScaledVector(span,along)
     const elbowAxis=new Vector3().fromArray(T,fore*3),handAxis=new Vector3().fromArray(T,hand*3)
     aim(upper,elbowAxis,off);updateNode(fore)
     aim(fore,handAxis,span.clone().multiplyScalar(d).sub(off));updateNode(hand)
     aim(hand,axis,axisHand)
     const actual=worldPos(hand).addScaledVector(axis.clone().applyQuaternion(worldQ[hand]),.068)
     grips.push({side,weight:power,goal:goal.toArray(),actual:actual.toArray(),error:goal.distanceTo(actual)})
    }
    if(a.thought){
     const wave=a.action==='wave',ponder=a.action==='ponder'
     const lift=wave?.049*Math.sin(t*3):.016*a.breathe
     const near=wave?worldPos(chest).add(new Vector3(.329+.065*Math.sin(6.25*t),.148+lift,.103)):ponder?worldPos(head).add(new Vector3(.049,-.091,.10)):worldPos(chest).add(new Vector3(.006,-.039+lift,.153))
     const fingers=wave?new Vector3(.53*Math.sin(t*6.25),.94,.31):ponder?new Vector3(-.47,.78,.38):new Vector3(-.92,.22,.31)
     grip(1,near,fingers,a.thought,wave?.5:.1)
    }
    if(a.nap){
     // Stack her hands beside the cheek so the head rests on the lower arm.
     const cheek=worldPos(head).add(new Vector3(-.108,.035,.055))
     grip(-1,cheek,new Vector3(-.11,.89,.39),a.nap,.45)
     grip(1,cheek.clone().add(new Vector3(.021,-.094,.051)),new Vector3(-.83,.47,.23),a.nap,.13)
    }
    for(const [i] of ordered)updateNode(i)
    lastGrips=grips;lastGrip=grips[0]??null
   }
   if(weapon>=0&&wu>=0&&wl>=0){const a=new Vector3().setFromMatrixPosition(world[wu]),b=new Vector3().setFromMatrixPosition(world[wl]);staffMetrics={separation:a.distanceTo(b),weaponY:T[weapon*3+1],weaponSX:S[weapon*3]};staffIntact=staffMetrics.separation>=.09&&staffMetrics.weaponY>=-.1&&Math.abs(staffMetrics.weaponSX)>=.04}
   updatePalette()
   if(danceLoop!==null){
    danceState={loopTime:danceLoop,loopDuration}
    const a=Math.max(0,Math.min(1,(danceLoop-.04)/.34)),b=Math.max(0,Math.min(1,(loopDuration-danceLoop)/.55)),rise=Math.max(0,Math.min(1,(danceLoop-.06)/.88))
    const alpha=.72*a*a*(3-2*a)*b*b*(3-2*b)
    if(alpha>.004)ghostFrame={alpha,rise,loopTime:danceLoop,loopDuration}
   }
  }
 // Rest bind pose is the initial palette (also useful while no clip is chosen).
 for(const [i,parent] of ordered){pos.fromArray(T,i*3);quat.fromArray(R,i*4);scale.fromArray(S,i*3);local.compose(pos,quat,scale);localQ.copy(quat);if(parent===null){world[i].copy(local);worldQ[i].copy(localQ)}else{world[i].multiplyMatrices(world[parent],local);worldQ[i].copy(worldQ[parent]).multiply(localQ)}}
 updatePalette()
 const base=image?.data||image;if(!base)throw Error('GLB image not decoded');const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,base)
   const materialNames=g.meshes[0].primitives.map(pr=>g.materials[pr.material]?.name||'')
   const headJoint=skin.joints.findIndex(j=>nodes[j].name==='Head'),headInv=headJoint>=0?inverseBinds[headJoint]:null,bodyExpression={count:0,vertices:0}
   const p=createCharacterProgram(gl),meshes=g.meshes[0].primitives.map((pr,pi)=>{const a=pr.attributes,j=get(a.JOINTS_0),positions=get(a.POSITION);let expression=null;if(headInv&&materialNames[pi].endsWith('_Body')){expression=expressionBasis(positions,headInv);bodyExpression.count++;bodyExpression.vertices+=expression.closed.length/3}return createCharacterMesh(gl,{positions,uvs:get(a.TEXCOORD_0),joints:j instanceof Float32Array?j:Float32Array.from(j),weights:Float32Array.from(get(a.WEIGHTS_0)),normals:get(a.NORMAL),indices:get(pr.indices),expression})});setCharacterLighting(gl,p)
 const outputW=canvas.width,outputH=canvas.height,renderScale=Math.max(.33,Math.min(1,Number(options.renderScale)||1)),W=Math.round(outputW*renderScale),H=Math.round(outputH*renderScale),viewLoc=gl.getUniformLocation(p,'uViewProj'),vp=new Matrix4()
  const viewRotLoc=gl.getUniformLocation(p,'uViewRot')
  const exprClosedLoc=gl.getUniformLocation(p,'uExprClosed'),exprMouthLoc=gl.getUniformLocation(p,'uExprMouth'),exprSmileLoc=gl.getUniformLocation(p,'uExprSmile')
 const ease=x=>{const q=Math.max(0,Math.min(1,x));return q*q*(3-2*q)}
 let facingYaw=.38
 // Port of the legacy portrait camera evaluated per clip/time. Returns real
 // pixel-equivalent orthographic projection in clip space for 650x650.
   function setCamera(clip,time,action='',turn=0,clock=time,angry=false){
   let yaw=facingYaw,pitch=-.13,roll=0,rise=0,focus=1,lean=0
  if(action==='run'&&turn)yaw+=(Math.sign(turn)*1.39-yaw)*Math.abs(turn)
  else if(action==='drag')yaw+=.56
  if(action==='run')facingYaw=yaw
  if(action==='flourish'||action==='dance')focus-=.14*ease(Math.max(time,0)/.45)*ease((duration(action==='flourish'?'Idle4':'Dance')-time)/.45)
   if(action==='spin')rise+=.12*ease(Math.max(time,0)/.45)*ease((3.5-time)/.45)
   if(action==='wave'){const t=Math.max(0,Number(clock)||0),k=ease(t/.58)*ease((4.2-t)/.58);yaw=.38-.29*k;pitch=-.13;focus=1+.085*k;rise=.012*k*Math.sin(t*1.88)}
   if(PROCEDURAL_ACTIONS.has(action)&&lastAction){yaw=lastAction.yaw;pitch=lastAction.pitch;roll=lastAction.roll;rise=lastAction.rise;focus=lastAction.focus}
   if(clip==='Spell4'){const dur=3.3,turn=ease(time/.19)*ease((dur-time)/.65);yaw+=((angry?0:1.14)-yaw)*turn;pitch+=((angry?0:.13)-pitch)*turn;focus+=((angry?.94:.74)-focus)*turn;lean+=((angry?.02:-.91)-lean)*turn;rise+=((angry?.05:.27)-rise)*turn}
  const S=W/3.12*focus,baseY=H*.923-rise*S,cx=W*.5+lean*S
   const cam=new Matrix4().makeRotationX(-pitch).multiply(new Matrix4().makeRotationY(yaw));if(roll){const pivot=1.04;cam.premultiply(new Matrix4().makeTranslation(0,-pivot,0)).premultiply(new Matrix4().makeRotationZ(roll)).premultiply(new Matrix4().makeTranslation(0,pivot,0))}vp.copy(cam)
  const P=new Matrix4();P.elements[0]=2*S/W;P.elements[5]=2*S/H;P.elements[10]=-0.25;P.elements[12]=2*cx/W-1;P.elements[13]=1-2*baseY/H
   vp.premultiply(P);gl.useProgram(p);gl.uniformMatrix4fv(viewLoc,false,new Float32Array(vp.elements));const e=cam.elements,viewRot=[e[0],e[1],e[2],e[4],e[5],e[6],e[8],e[9],e[10]];gl.uniformMatrix3fv(viewRotLoc,false,new Float32Array(viewRot));const next={yaw,pitch,rise,focus,lean,roll,scale:S,baseY,cx,viewRot,view:cam};vfx3d.setView(vp,next);return next
 }
  gl.useProgram(p);gl.uniformMatrix4fv(viewLoc,false,new Float32Array(vp.elements));gl.uniform1i(gl.getUniformLocation(p,'uAlbedo'),0);gl.uniform1i(gl.getUniformLocation(p,'uBones'),1);gl.uniform1i(gl.getUniformLocation(p,'uRimTex'),2);gl.uniform4f(gl.getUniformLocation(p,'uTint'),1,1,1,1);gl.uniform1f(gl.getUniformLocation(p,'uAlphaCutoff'),0);gl.uniform1f(gl.getUniformLocation(p,'uRimStrength'),0);gl.uniform4f(gl.getUniformLocation(p,'uRimColor'),0,0,0,1);gl.uniform2f(gl.getUniformLocation(p,'uRimOffset'),0,0);gl.uniform2f(gl.getUniformLocation(p,'uRimScale'),1,1)
   const rimStrengthLoc=gl.getUniformLocation(p,'uRimStrength'),rimColorLoc=gl.getUniformLocation(p,'uRimColor'),rimOffsetLoc=gl.getUniformLocation(p,'uRimOffset'),rimScaleLoc=gl.getUniformLocation(p,'uRimScale')
   const rimBlendLoc=gl.getUniformLocation(p,'uRimBlend'),rimMaskLoc=gl.getUniformLocation(p,'uRimMask');gl.uniform1f(rimBlendLoc,0);gl.uniform1i(rimMaskLoc,0)
   const rimCountLoc=gl.getUniformLocation(p,'uRimExtraCount'),rimExtraLocs=['A','B','C','D'].map(s=>({tex:gl.getUniformLocation(p,'uRimTex'+s),color:gl.getUniformLocation(p,'uRimColor'+s),offset:gl.getUniformLocation(p,'uRimOffset'+s),scale:gl.getUniformLocation(p,'uRimScale'+s),blend:gl.getUniformLocation(p,'uRimBlend'+s)}));rimExtraLocs.forEach((l,i)=>gl.uniform1i(l.tex,4+i));gl.uniform1i(rimCountLoc,0)
 // WebGL2 guarantees at least 16 fragment texture units. Units 8..12
 // carry the five optional textureMult layers independently of base UVs.
 const maskedLoc=gl.getUniformLocation(p,'uRimMasked')
 const maskCellLocs=['','A','B','C','D'].map((suffix,i)=>{
  gl.uniform1i(gl.getUniformLocation(p,'uRimMaskTex'+suffix),8+i)
  return gl.getUniformLocation(p,'uRimMaskCell'+suffix)
 })
 const ghostMixLoc=gl.getUniformLocation(p,'uGhostMix'),ghostShiftLoc=gl.getUniformLocation(p,'uGhostShift'),ghostAlphaLoc=gl.getUniformLocation(p,'uGhostAlpha'),ghostClipLoc=gl.getUniformLocation(p,'uGhostClip'),groundYLoc=gl.getUniformLocation(p,'uGroundY'),ghostRectLoc=gl.getUniformLocation(p,'uGhostRect'),ghostResLoc=gl.getUniformLocation(p,'uResolution'),ghostTexLoc=gl.getUniformLocation(p,'uGhostTex')
 gl.uniform1i(ghostTexLoc,3);gl.uniform1f(ghostMixLoc,0);gl.uniform2f(ghostShiftLoc,0,0);gl.uniform1f(ghostAlphaLoc,0);gl.uniform1f(ghostClipLoc,0);gl.uniform1f(groundYLoc,0);gl.uniform2f(ghostResLoc,W,H);gl.uniform4f(ghostRectLoc,0,0,W,H)
 gl.enable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
  await initEffects();let rimTexture=null;const rimSample=lightRRimState(.5)
  if(rimSample){rimTexture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,rimTexture);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,rimSample.texture)}
  const rimTextures=new Map();if(rimSample)rimTextures.set(rimSample.texture,{tex:rimTexture,id:0})
  for(const rf of ['Light','Magma','Dark','Nature','Fire','Mystic','Storm','Water','Ice','Air']){const rs=lightRRimState(.5,rf);if(!rs||!rs.texture||rimTextures.has(rs.texture))continue;const rt=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,rt);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,rs.texture);rimTextures.set(rs.texture,{tex:rt,id:rimTextures.size})}
  const ensureRimTexture=src=>{let e=rimTextures.get(src);if(e)return e;const rt=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,rt);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src);e={tex:rt,id:rimTextures.size};rimTextures.set(src,e);return e}
 let environment=environmentLight(null)
 const receiverBones=['Spine1','Spine3','Head','R_Hand','L_Hand','L_Knee','R_Knee','L_Foot','R_Foot'].map(name=>nodes.findIndex(n=>n.name===name)).filter(i=>i>=0)
 const receivers=receiverBones.map(()=>new Vector3())
 function updateReceivers(){
  const m=camera.viewRot
  for(let i=0;i<receiverBones.length;i++){
   const e=world[receiverBones[i]].elements,x=e[12],y=e[13],z=e[14]
   receivers[i].set(m[0]*x+m[3]*y+m[6]*z,m[1]*x+m[4]*y+m[7]*z,m[2]*x+m[5]*y+m[8]*z)
  }
 }
  const vfx3d=createVfx3DBatch(gl),batch=vfx3d.quads,meshBatch=vfx3d.meshes,ribbonBatch=vfx3d.ribbons,hdr=createHdrTarget(gl,W,H),distortion=createDistortionField(gl,W,H);let fxCalls=0,lastFx={time:0,calls:0},lastFrame=null,lastNativeFrame=null,lastRim=null,lastRimLayers=null,lastRimPrimitiveMasks=null,lastVfxLightState=null,VFX_AMBIENT=[.7,.7,.7],lastPersistent=null,lastPersistentFrame=null,persistentEnabled=true,lastDistortion={enabled:false,records:0,draws:0}
  function buildNativeSpellFrame(clip,time,angry=false){
  let frame=null,cast=null
  if(clip==='Dance'&&danceState){
   const stage=camera.scale*.01,defs=system(form,'dance_avatar').filter(e=>e.kind!=='skin'&&e.texture)
    const sum=compileSystem(defs,danceState.loopTime,{x:camera.cx,y:camera.baseY,cameraScale:camera.scale,scale:stage}),sprites=[...sum.sprites]
   let nativeGround=sum.sprites.length,childSprites=0
   if(form==='Light'){
     const burst=compileSystem(system(form,'dance_burst'),danceState.loopTime,{x:camera.cx,y:camera.baseY,cameraScale:camera.scale,scale:stage});sprites.push(...burst.sprites);nativeGround+=burst.sprites.length
     for(const side of [-1,1]){const child=compileSystem(system(form,'dance_burstchild'),danceState.loopTime,{x:camera.cx+side*70*stage,y:camera.baseY+5*stage,cameraScale:camera.scale,scale:stage});sprites.push(...child.sprites);childSprites+=child.sprites.length}
   }
   frame={meshes:[],sprites,ribbons:[],distortions:[],stats:{meshes:0,sprites:sprites.length,ribbons:0,nativeGround,childSprites,loopTime:danceState.loopTime,stage}}
  }else if(clip==='Spell4'&&time>=.064){
   // The cast anchor, plane normal, ring scale, beam range and body anchor all
   // come from the live GPU skeleton / action camera through the original
   // companion projection. Every draw record is supplied by gl-light-r.js.
   const weaponPos=new Vector3().setFromMatrixPosition(world[weapon]),bodyIndex=nodes.findIndex(n=>n.name==='Spine3'),bodyPos=new Vector3().setFromMatrixPosition(world[bodyIndex])
   cast=computeLightRCast({time,W,H,camera,weaponPos,weaponQuat:worldQ[weapon],bodyPos,shrink:Math.abs(S[weapon*3+1]),angry})
   frame=buildLightRFrame({form,time,cast,angry})
  }else if(clip==='Spell3'){
   const handIndex=nodes.findIndex(n=>n.name==='L_Hand'),handPos=new Vector3().setFromMatrixPosition(world[handIndex])
   frame=buildLightEFrame({form,time,W,H,camera,handPos})
  }else if(clip==='Spell1'){
   const handIndex=nodes.findIndex(n=>n.name==='L_Hand'),handPos=new Vector3().setFromMatrixPosition(world[handIndex])
   frame=buildLightQFrame({form,time,W,H,camera,handPos})
  }else if(clip==='Spell2'){
   const bodyIndex=nodes.findIndex(n=>n.name==='Spine3'),bodyPos=new Vector3().setFromMatrixPosition(world[bodyIndex])
   frame=buildLightWFrame({form,time,W,H,camera,bodyPos})
  }
  return frame?{frame,cast}:null
 }
  function drawNativeSpellFrame(built,clip,time){
  if(!built){lastFx={time,calls:0};lastFrame=null;lastNativeFrame=null;return}
  const {frame,cast}=built
  lastFrame=frame;lastNativeFrame=frame
  // All three passes are world-space 3D geometry sharing the scene camera and
  // HDR depth buffer. The former screen-space axial projection/adopt path is
  // gone; axis-tagged raw quads go through the same 3D quad batch as others.
  meshBatch.draw(frame.meshes,W,H);batch.draw(frame.sprites,W,H);ribbonBatch.draw(frame.ribbons,W,H)
  const calls=frame.meshes.length+frame.sprites.length+frame.ribbons.length
  fxCalls+=calls
    lastFx={time,calls,spell:{Spell1:'Q',Spell2:'W',Spell3:'E',Spell4:'R',Dance:'Dance'}[clip],compiler:frame.stats,mesh:meshBatch.stats,sprite:batch.stats,ribbon:ribbonBatch.stats,axisProjected:0}
  if(cast)lastFx.cast={x:cast.x,y:cast.y,dir:cast.dir,length:cast.length,endX:cast.endX,endY:cast.endY,compression:cast.compression,ringScale:cast.ringScale,shrink:cast.shrink,unit:cast.unit,angry:!!cast.angry}
  if(frame.anchors)lastFx.anchors=frame.anchors
 }
  function drawNativeSpells(clip,time,angry=false){drawNativeSpellFrame(buildNativeSpellFrame(clip,time,angry),clip,time)}
 const staff=g.meshes[0].primitives.map(pr=>/Staff/.test(g.materials[pr.material].name));let camera=setCamera('Idle1',0)
 const clipDuration=name=>{let d=0;for(const c of clips.get(name)||[])d=Math.max(d,c.time[c.time.length-1]||0);return d||1}
 const duration=name=>name==='Dance'?danceIntroDuration+clipDuration('Dance_Loop'):clipDuration(name);let playing=null
 function ensureGhostTexture(){
  const defs=profiles[form]?.fx?.dance_avatar||[],e=defs.find(e=>e.kind==='skin'&&/inner/i.test(e.name)&&e.texture),src=source(e?.texture)?.tex
  if(!src)return null
  if(ghostTexture&&ghostTextureSource===src)return ghostTexture
  if(ghostTexture)gl.deleteTexture(ghostTexture)
  ghostTexture=gl.createTexture();ghostTextureSource=src;gl.bindTexture(gl.TEXTURE_2D,ghostTexture)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src)
  return ghostTexture
 }
 function ghostBounds(){
  let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity
  // Joint origins must be measured after world * inverseBind: the compact GLB
  // has a large unit-conversion root scale which the skin matrices cancel.
  // A few compact GLB staff sockets retain detached 1/100-scale transforms;
  // they never weight body vertices, so exclude those outliers explicitly.
  for(let k=0;k<skin.joints.length;k++){const tx=mats[k*16+12],ty=mats[k*16+13],tz=mats[k*16+14];if(Math.abs(tx)>5||Math.abs(ty)>5||Math.abs(tz)>5)continue;pos.set(tx,ty,tz).applyMatrix4(vp);const x=(pos.x*.5+.5)*W,y=(pos.y*.5+.5)*H;if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y}
  const pad=.12*camera.scale;return {x0:minX-pad,y0:minY-pad,width:maxX-minX+pad*2,height:maxY-minY+pad*2}
 }
 function drawGhosts(){
  lastGhost={active:false,actors:0}
  if(!ghostFrame||!ghostEnabled)return
  const gtex=ensureGhostTexture();if(!gtex)return
  const b=ghostBounds(),bodyDraws=meshes.reduce((n,m,i)=>n+(!staff[i]?1:0),0);if(!(b.width>0&&b.height>0)||!bodyDraws)return
  gl.useProgram(p);gl.disable(gl.DEPTH_TEST);gl.depthMask(false);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
  gl.uniform1f(rimStrengthLoc,0);gl.uniform1f(ghostMixLoc,1);gl.uniform1f(ghostClipLoc,1);gl.uniform1f(groundYLoc,H-camera.baseY);gl.uniform2f(ghostResLoc,W,H);gl.uniform1f(ghostAlphaLoc,ghostFrame.alpha)
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,palette.tex);gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,gtex);gl.activeTexture(gl.TEXTURE0)
  const rects=[]
  for(const side of [-1,1]){
   const dx=side*.7*camera.scale,lift=(1-ghostFrame.rise)*(b.height+6),px=dx,py=-lift
   gl.uniform2f(ghostShiftLoc,2*px/W,2*py/H);gl.uniform4f(ghostRectLoc,b.x0+px,b.y0+py,b.width,b.height)
   for(let i=0;i<meshes.length;i++)if(!staff[i])meshes[i].draw()
   rects.push({side,x:b.x0+px,y:b.y0+py,width:b.width,height:b.height,shiftX:px,shiftY:py})
  }
  gl.uniform1f(ghostMixLoc,0);gl.uniform2f(ghostShiftLoc,0,0);gl.uniform1f(ghostClipLoc,0);gl.uniform1f(ghostAlphaLoc,0);gl.depthMask(true);gl.enable(gl.DEPTH_TEST)
  lastGhost={active:true,actors:rects.length,alpha:ghostFrame.alpha,rise:ghostFrame.rise,loopTime:ghostFrame.loopTime,loopDuration:ghostFrame.loopDuration,bodyDraws,actorsPerGhost:bodyDraws,totalDraws:rects.length*bodyDraws,gradient:{width:ghostTextureSource.width,height:ghostTextureSource.height},groundY:H-camera.baseY,rects}
 }
  function renderScene(clip,time,withFx,useRim=true,useDistort=true,usePersistent=true,clock=time,action='',angry=false){
  hdr.bindForRender();gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
  const vfxLightKey=form+'|'+clip+'|'+action+'|'+(withFx?'fx':'plain')
  // Build the current native VFX frame before any character lighting is bound.
  // This removes the former one-frame native-light delay without changing the
  // draw order: the same built frame is drawn behind the character's FX pass.
  const nativeBuilt=withFx?buildNativeSpellFrame(clip,time,angry):null
  if(withFx&&vfxLightsEnabled)updateReceivers()
  const currentNativeLights=withFx&&vfxLightsEnabled&&nativeBuilt?compileVfxLights(nativeBuilt.frame,camera,4,receivers):[]
  lastVfxLightState=withFx&&currentNativeLights.length?{key:vfxLightKey,nativeLights:currentNativeLights,lights:currentNativeLights}:null
  gl.useProgram(p);gl.uniform1f(exprClosedLoc,expressionsEnabled?lastAction?.closed||0:0);gl.uniform1f(exprMouthLoc,expressionsEnabled?Math.max(lastAction?.mouthOpen||0,speechMouth):0);gl.uniform1f(exprSmileLoc,expressionsEnabled?lastAction?.smile||0:0)
  let currentVfxLights=[]
  let persistent=null,persistentBack=0,persistentFront=0,persistentBackMeshes=0,persistentFrontMeshes=0,persistentBackRibbons=0,persistentFrontRibbons=0,persistentBackRibbonStats=null,persistentFrontRibbonStats=null
  lastPersistent=null;lastPersistentFrame=null
  // All thirteen authored pastimes now stow the staff through their real GPU
  // Weapon transform; the live intact metric alone controls visibility.
  const showWeapon=staffIntact,staffStowed=!showWeapon
  if(withFx&&persistentEnabled&&usePersistent){
   const anchors=computeMountAnchors({form,nodes,world,camera})
  persistent=buildPersistentFrame({form,time:clock,W,H,camera,anchors,showWeapon,action,probability:persistentProbabilityEnabled,useRawMotion:persistentMotionEnabled,useEmissionTables:persistentEmissionEnabled,useOrbital:persistentOrbitalEnabled,useMeshUvOffset:persistentMeshUvOffsetEnabled,useSkinUvScale:persistentSkinUvScaleEnabled,useMeshEmission:persistentMeshEmissionEnabled,useSpawnShape:persistentSpawnShapeEnabled,useSpawnRotation:persistentSpawnRotationEnabled})
   lastPersistentFrame=persistent
   persistentBack=batch.draw(persistent.back,W,H)
   persistentBackMeshes=meshBatch.draw(persistent.backMeshes,W,H)
   persistentBackRibbons=ribbonBatch.draw(persistent.backRibbons||[],W,H)
   persistentBackRibbonStats={...ribbonBatch.stats}
   gl.depthMask(true);gl.enable(gl.DEPTH_TEST);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
   // Keep the character depth pass independent of sprite VAO/program state:
   // collar layers are background colour only, never depth occluders.
   gl.clear(gl.DEPTH_BUFFER_BIT)
   lastPersistent={...persistent.stats,backDrawn:persistentBack,frontDrawn:0,backMeshDrawn:persistentBackMeshes,frontMeshDrawn:0,backRibbonDrawn:persistentBackRibbons,frontRibbonDrawn:0,backRibbonStats:persistentBackRibbonStats,frontRibbonStats:null}
  }
  if(withFx&&persistent){currentVfxLights=vfxLightsEnabled?compileVfxLights({sprites:[...(persistent.back||[]),...(persistent.front||[])],ribbons:[...(persistent.backRibbons||[]),...(persistent.frontRibbons||[])],meshes:[...(persistent.backMeshes||[]),...(persistent.frontMeshes||[])]},camera,4,receivers):[];if(currentVfxLights.length){lastVfxLightState={key:vfxLightKey,nativeLights:currentNativeLights,lights:[...currentVfxLights,...currentNativeLights].sort((a,b)=>b.score-a.score).slice(0,4)}}}
  // No character draws precede the merge. Upload the final list once,
  // including an explicit empty list after fx is switched off.
  const lighting={ambient:VFX_AMBIENT,lights:lastVfxLightState?.lights||[],environment,exposure:withFx?.72:1}
  setCharacterLighting(gl,p,lighting)
  drawGhosts()
  gl.useProgram(p);gl.enable(gl.DEPTH_TEST);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
   const roleOf=n=>String(n||'').split('_').pop().toLowerCase()
   const ambientLayers=(persistent?.skinLayers||[]).filter(l=>{const t=l.targets||[];return !t.length||materialNames.some(m=>t.some(x=>x===m||roleOf(x)===roleOf(m)))})
   const castLayers=clip==='Spell4'?lightRRimLayers(time,form):[]
   const rimLayers=withFx&&useRim?[...ambientLayers,...castLayers].slice(0,5):[],rim=withFx&&useRim&&clip==='Spell4'?lightRRimState(time,form):null
   const rimEntries=rimLayers.slice(0,5).map(l=>({layer:l,entry:ensureRimTexture(l.texture)})),rimEntry=rimEntries[0]?.entry||null,slot0=rimEntries[0]?.layer,legacyEntry=rim?ensureRimTexture(rim.texture):null
   lastRim=rim?{name:rim.name,strength:rim.strength,color:rim.color,offset:rim.offset,uvScale:rim.uvScale,u:rim.u,blend:rim.blend,textureId:legacyEntry?.id??-1}:null
   lastRimLayers=rimEntries.map(({layer:l,entry})=>({name:l.name,persistent:!!l.persistent,looping:!!l.looping,life:l.life??null,lifeDefaulted:!!l.lifeDefaulted,frames:l.frames??null,system:l.system||null,strength:l.strength,color:l.color,offset:l.offset,uvScale:l.uvScale,maskUvCell:l.maskUvCell??null,u:l.u,frame:l.frame??null,blend:l.blend,textureId:entry.id,targets:l.targets||[]}))
   if(slot0&&rimEntry){gl.uniform1f(rimStrengthLoc,slot0.strength);gl.uniform4f(rimColorLoc,slot0.color[0],slot0.color[1],slot0.color[2],slot0.strength);gl.uniform2f(rimOffsetLoc,slot0.offset[0],slot0.offset[1]);gl.uniform2f(rimScaleLoc,slot0.uvScale[0],slot0.uvScale[1]);gl.uniform1f(rimBlendLoc,slot0.blend);gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,rimEntry.tex);gl.activeTexture(gl.TEXTURE0)}else gl.uniform1f(rimStrengthLoc,0)
   const extraRims=rimEntry?rimEntries.slice(1):[];gl.uniform1i(rimCountLoc,extraRims.length)
   for(let i=0;i<extraRims.length;i++){const {layer:l,entry}=extraRims[i],u=rimExtraLocs[i];gl.uniform4f(u.color,l.color[0],l.color[1],l.color[2],l.strength);gl.uniform2f(u.offset,l.offset[0],l.offset[1]);gl.uniform2f(u.scale,l.uvScale[0],l.uvScale[1]);gl.uniform1f(u.blend,l.blend);gl.activeTexture(gl.TEXTURE4+i);gl.bindTexture(gl.TEXTURE_2D,entry.tex)}gl.activeTexture(gl.TEXTURE0)
  let masked=0
  for(let i=0;i<rimEntries.length;i++){
   const {mask,maskUvCell}=rimEntries[i].layer
   if(!mask)continue
   masked|=1<<i
   gl.activeTexture(gl.TEXTURE0+8+i)
   gl.bindTexture(gl.TEXTURE_2D,ensureRimTexture(mask).tex)
   gl.uniform4f(maskCellLocs[i],...maskUvCell)
  }
  gl.uniform1i(maskedLoc,masked)
  gl.activeTexture(gl.TEXTURE0)
  gl.bindTexture(gl.TEXTURE_2D,tex);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,palette.tex)
  const targetsFor=rimEntries.map(({layer})=>{const t=layer.targets||[];return t.length?t:null}),role=n=>String(n||'').split('_').pop().toLowerCase(),maskForMat=mat=>{let mask=0;for(let j=0;j<targetsFor.length;j++){const t=targetsFor[j];if(!t||t.some(x=>x===mat||role(x)===role(mat)))mask|=1<<j}return mask};lastRimPrimitiveMasks=meshes.map((_,i)=>{const mask=maskForMat(materialNames[i]);return {material:materialNames[i],mask,layers:rimEntries.filter((_,j)=>mask&(1<<j)).map(({layer})=>layer.name)}});for(let i=0;i<meshes.length;i++)if(!staff[i]||showWeapon){gl.uniform1i(rimMaskLoc,lastRimPrimitiveMasks[i].mask);meshes[i].draw()}
   gl.useProgram(p)
  let fieldTex=null
  if(withFx){
   if(persistent){persistentFrontMeshes=meshBatch.draw(persistent.frontMeshes,W,H);persistentFront=batch.draw(persistent.front,W,H);persistentFrontRibbons=ribbonBatch.draw(persistent.frontRibbons||[],W,H);persistentFrontRibbonStats={...ribbonBatch.stats};gl.depthMask(true);gl.enable(gl.DEPTH_TEST);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);lastPersistent.frontDrawn=persistentFront;lastPersistent.backMeshDrawn=persistentBackMeshes;lastPersistent.frontMeshDrawn=persistentFrontMeshes;lastPersistent.backRibbonDrawn=persistentBackRibbons;lastPersistent.frontRibbonDrawn=persistentFrontRibbons;lastPersistent.backRibbonStats=persistentBackRibbonStats;lastPersistent.frontRibbonStats=persistentFrontRibbonStats;lastPersistent.calls=persistentBack+persistentFront+persistentBackMeshes+persistentFrontMeshes+persistentBackRibbons+persistentFrontRibbons}
    drawNativeSpellFrame(nativeBuilt,clip,time)
   const sources=lastFrame?.distortions?.length||0
   if(useDistort&&sources>0){const draws=distortion.render(lastFrame.distortions,time);lastDistortion={enabled:draws>0,...distortion.stats,format:distortion.format};if(lastDistortion.enabled)fieldTex=distortion.texture}
   else lastDistortion={enabled:false,records:sources,draws:0,format:distortion.format}
   fxCalls+=persistentBack+persistentFront+persistentBackMeshes+persistentFrontMeshes+persistentBackRibbons+persistentFrontRibbons
   const spellCalls=lastFx.calls||0
    lastFx={...lastFx,rim:lastRim,rimLayers:lastRimLayers,rimPrimitiveMasks:lastRimPrimitiveMasks,vfxLights:lastVfxLightState?.lights||[],distortion:lastDistortion,persistent:lastPersistent,spellCalls,persistentCalls:persistentBack+persistentFront+persistentBackMeshes+persistentFrontMeshes+persistentBackRibbons+persistentFrontRibbons,calls:spellCalls+persistentBack+persistentFront+persistentBackMeshes+persistentFrontMeshes+persistentBackRibbons+persistentFrontRibbons,staffStowed,nativeEmitterBoost:action==='play'&&clip==='Idle4'&&withFx&&persistentEnabled&&usePersistent&&persistent&&showWeapon?{mode:'original-i_weapon',size:1.38,alpha:1.75}:null}
  }else {lastVfxLightState=null;lastDistortion={enabled:false,records:0,draws:0,format:distortion.format};lastFx={time:clock,calls:0,nativeEmitterBoost:null,staffStowed,vfxLights:[]}}
  hdr.resolve(lighting.exposure,fieldTex)
 }
   function draw(){renderScene('',0,false,false,false,false,0)}
   function sampleDistortionField(){const a=distortion.read();let nonzero=0,maxAbs=0,sumAbs=0;for(let i=0;i<a.length;i+=4){const m=Math.max(Math.abs(a[i]),Math.abs(a[i+1]));if(m>.000001){nonzero++;sumAbs+=m;if(m>maxAbs)maxAbs=m}}return {w:W,h:H,nonzero,maxAbs,sumAbs,format:distortion.format}}
  let idleGaze={x:0,y:0},idleSwayEnabled=true,speechMouth=0
  draw();return {gl,meshes,palette,hdr,distortion,clips:[...clips.keys()],duration,get width(){return W},get height(){return H},get outputWidth(){return outputW},get outputHeight(){return outputH},get upscaling(){return W!==outputW||H!==outputH},get pose(){return mats.slice()},get staffIntact(){return staffIntact},get staffMetrics(){return staffMetrics},get camera(){return camera},get fxCalls(){return fxCalls},get lastFx(){return lastFx},get lastFrame(){return lastFrame},get lastRim(){return lastRim},get lastPersistent(){return lastPersistent},get lastPersistentFrame(){return lastPersistentFrame},get lastDistortion(){return lastDistortion},get lastGhost(){return lastGhost},get lastGrip(){return lastGrip},get lastGrips(){return lastGrips},get lastAction(){return lastAction},get vfxLightsEnabled(){return vfxLightsEnabled},setVfxLightsEnabled(v){vfxLightsEnabled=!!v},setIdleGaze(x,y){idleGaze={x:Number(x)||0,y:Number(y)||0};return {...idleGaze}},getIdleGaze(){return {...idleGaze}},setIdleSwayEnabled(v){idleSwayEnabled=!!v},getIdleSwayEnabled(){return idleSwayEnabled},setSpeechMouth(v){speechMouth=Math.max(0,Math.min(.86,Number(v)||0));return speechMouth},getSpeechMouth(){return speechMouth},get localPose(){return {names:nodes.map(n=>n.name),quat:R.slice(),trans:T.slice()}},get worldPose(){return {names:nodes.map(n=>n.name),quat:worldQ.map(q=>[q.x,q.y,q.z,q.w])}},get vfxLightTuning(){return getVfxLightTuning()},setVfxLightTuning(v){return setVfxLightTuning(v)},get vfxNativeDepthEnabled(){return getVfxNativeDepthEnabled()},setVfxNativeDepthEnabled(v){return setVfxNativeDepthEnabled(v)},setEnvironmentLight(v){environment=environmentLight(v)},getEnvironmentLight(){return {...environment,key:environment.key.slice(),color:environment.color.slice(),rgb:environment.rgb.slice()}},get vfxAmbient(){return VFX_AMBIENT.slice()},setVfxAmbient(v){if(Array.isArray(v)&&v.length>=3&&v.slice(0,3).every(Number.isFinite))VFX_AMBIENT=[v[0],v[1],v[2]];return VFX_AMBIENT.slice()},get persistentProbabilityEnabled(){return persistentProbabilityEnabled},setPersistentProbabilityEnabled(v){persistentProbabilityEnabled=!!v},get persistentMotionEnabled(){return persistentMotionEnabled},setPersistentMotionEnabled(v){persistentMotionEnabled=!!v},get persistentEmissionEnabled(){return persistentEmissionEnabled},setPersistentEmissionEnabled(v){persistentEmissionEnabled=!!v},get persistentOrbitalEnabled(){return persistentOrbitalEnabled},setPersistentOrbitalEnabled(v){persistentOrbitalEnabled=!!v},get persistentMeshUvOffsetEnabled(){return persistentMeshUvOffsetEnabled},setPersistentMeshUvOffsetEnabled(v){persistentMeshUvOffsetEnabled=!!v},get persistentSkinUvScaleEnabled(){return persistentSkinUvScaleEnabled},setPersistentSkinUvScaleEnabled(v){persistentSkinUvScaleEnabled=!!v},get persistentMeshEmissionEnabled(){return persistentMeshEmissionEnabled},setPersistentMeshEmissionEnabled(v){persistentMeshEmissionEnabled=!!v},get persistentSpawnShapeEnabled(){return persistentSpawnShapeEnabled},setPersistentSpawnShapeEnabled(v){persistentSpawnShapeEnabled=!!v},get persistentSpawnRotationEnabled(){return persistentSpawnRotationEnabled},setPersistentSpawnRotationEnabled(v){persistentSpawnRotationEnabled=!!v},get expressionsEnabled(){return expressionsEnabled},setExpressionsEnabled(v){expressionsEnabled=!!v},get expression(){return lastAction?{closed:lastAction.closed||0,mouth:Math.max(lastAction.mouthOpen||0,speechMouth),smile:lastAction.smile||0}:{closed:0,mouth:speechMouth,smile:0}},get bodyExpression(){return bodyExpression},boneWorld(name){const i=nodes.findIndex(n=>n.name===name);if(i<0)return null;const p=new Vector3().setFromMatrixPosition(world[i]);return {position:p.toArray(),quaternion:[worldQ[i].x,worldQ[i].y,worldQ[i].z,worldQ[i].w]}},get ghostEnabled(){return ghostEnabled},setGhostsEnabled(v){ghostEnabled=!!v},get spriteStats(){return batch.stats},get meshStats(){return meshBatch.stats},get ribbonStats(){return ribbonBatch.stats},get persistentEnabled(){return persistentEnabled},setPersistentEnabled(v){persistentEnabled=!!v},sampleDistortionField,resetFxCounter(){fxCalls=0},setPose(name,t){sampleClip(name,t);camera=setCamera(name,t);return mats},renderFrame(name,t,fx=false,useRim=true,useDistort=true,usePersistent=true,clock=t,action='',turn=0,angry=false){sampleClip(name,t,action,clock);camera=setCamera(name,t,action,turn,clock,angry);renderScene(name,t,fx,useRim,useDistort,usePersistent,clock,action,angry)},play(name,{loop=true,onFrame,fx=false}={}){const stop=play(name,loop,onFrame,fx);return stop},draw,destroy(){if(playing)playing();vfx3d.destroy();distortion.destroy();hdr.destroy();for(const m of meshes)m.destroy();palette.destroy();gl.deleteTexture(tex);gl.deleteProgram(p);for(const entry of rimTextures.values())gl.deleteTexture(entry.tex);rimTextures.clear();if(ghostTexture)gl.deleteTexture(ghostTexture)}}
  function play(name,loop,onFrame,withFx=false){if(playing){playing();playing=null}const total=duration(name),start=performance.now();let stopped=false;const tick=now=>{if(stopped)return;const clock=(now-start)/1000;let t=clock;if(t>=total){if(!loop){t=total;stopped=true}else t%=total}sampleClip(name,t);camera=setCamera(name,t);renderScene(name,t,withFx,true,true,true,clock);onFrame?.({clip:name,t,duration:total,clock});if(!stopped)requestAnimationFrame(tick)};requestAnimationFrame(tick);const stop=()=>{stopped=true;if(playing===stop)playing=null};playing=stop;return stop}
}
