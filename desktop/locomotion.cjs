'use strict'
// R22 screen-projected locomotion calibration. Earlier R20 used raw world Z
// velocity and an isotropic pixels/world-unit constant. That ignored the
// elevated perspective camera: ground motion is foreshortened in depth and
// rotates non-linearly versus facing Y. The actual stride constraint is in
// RENDERED pixels, so the foot trajectory must be projected by that camera.
// desktop/locomotion-projection.json holds the per-gait result measured from
// native skinned ankle trajectories at every 0.5 degree facing.
const PROJECTION=require('./locomotion-projection.json')
const TOE_CALIBRATION=require('./locomotion-toe-calibration.json')
const PX_PER_UNIT_1360 = 199.16
const ANCHOR_PHYSICAL_1360 = 1360
const GAITS = Object.freeze({
  // R24 empirical corridor trim: R23 frame trace showed a small systematic
  // overspeed of foot projection versus root (mean along-track residual
  // -1.6/-6.23/-29.57 px/s at 1360). Trim the rate only in the lateral
  // corridor where that paired measurement was taken. Other explicit target
  // directions retain the original calibrated rate.
  slow: Object.freeze({name:'slow', clip:'Run_Slow', loop:'Run_Slow', nominalDps:120, strideBased:true, corridorRateTrim:0.98945}),
  base: Object.freeze({name:'base', clip:'Run_Base', loop:'Run_Base', nominalDps:220, strideBased:true, corridorRateTrim:0.97785}),
  haste: Object.freeze({name:'haste', clip:'Run_Haste', loop:'Run_Haste', nominalDps:400, strideBased:true, corridorRateTrim:0.94416}),
  // Homeguard is the original staff-surf entrance/glide performance, not a
  // planted-foot walk cycle. Its two feet sweep together in an arc and there
  // is no stance foot to lock to the floor. Scaling this clip by8x (old
  // worldSpeed .462 workaround) made a 4.63s loop play in0.58s. Keep its
  // authored tempo and move at the requested glide speed instead.
  homeguard: Object.freeze({name:'homeguard', clip:'Run_Homeguard_IN', loop:'Run_Homeguard_Loop', nominalDps:600, strideBased:false, animationRate:1.0, motionMode:'staff-glide'})
})
const GAIT_ORDER=['slow','base','haste','homeguard']
// Hysteresis-free classification for a requested/current screen speed.
const SPEED_BOUNDS=Object.freeze({slow:[25,170],base:[170,310],haste:[310,520],homeguard:[520,1200]})
// R23 scope: the default on-screen walk corridor is lateral, with at most a
// small vertical rise/fall (|dy/dx| <= 0.18, about 10.2 degrees). This is a
// deliberately limited first production range while per-heading foot roll is
// still being measured; explicit Harness targets and calibration captures
// retain access to the complete 360-degree projected table.
const CORRIDOR_MAX_SLOPE=0.18
function pixelsPerUnitDIP(stageWidthDip=1088,scale=1,zoomPercent=100){
  // 199.16 physical px/unit on the 1360px stage; the supplied width is the
  // BrowserWindow DIP width, so DPI is already represented in that value.
  return PX_PER_UNIT_1360*(Number(stageWidthDip||1088)/ANCHOR_PHYSICAL_1360)*(Number(zoomPercent||100)/100)
}
function normalizedHeading(deg){const d=Number(deg);return Number.isFinite(d)?((d%360)+360)%360:0}
// Invert the camera's monotonic facing -> projected forward direction curve.
function facingForHeading(gait,headingDeg){
  const p=PROJECTION.gaits[gait];if(!p)throw new Error('Missing projected gait calibration: '+gait)
  const angles=p.unwrappedForwardAngleDeg,natural=p.naturalPxPerSec1360
  let target=normalizedHeading(headingDeg)
  while(target<angles[0])target+=360;while(target>angles[0]+360)target-=360
  target=Math.max(angles[0],Math.min(angles[angles.length-1],target))
  let lo=0,hi=angles.length-1
  while(lo+1<hi){const mid=(lo+hi)>>1;if(angles[mid]<=target)lo=mid;else hi=mid}
  const f=angles[hi]===angles[lo]?0:(target-angles[lo])/(angles[hi]-angles[lo])
  return {yawDeg:normalizedHeading(p.yawStartDeg+(lo+f)*p.yawStepDeg),naturalPx1360:natural[lo]+(natural[hi]-natural[lo])*f,forwardAngleDeg:target}
}
// Natural projected stride speed and the facing that makes her projected
// forward axis coincide with the requested screen path direction. A smaller
// browser stage has fewer visible pixels for the same character, so natural
// DIP/s scales with stage width; optical zoom scales it as well.
function projectedStride(gait,headingDeg=0,stageWidthDip=1088,zoomPercent=100){
  const f=facingForHeading(gait,headingDeg)
  const scale=Number(stageWidthDip||1088)/ANCHOR_PHYSICAL_1360*Number(zoomPercent||100)/100
  return {...f,naturalDps:f.naturalPx1360*scale}
}
// R27 toe-tip calibration. The raw client runs at playback rate 1. A planted
// toe stays fixed only when the root advances by the negative skinned toe
// displacement during contact. Native raw-rate samples hold world-space L_Toe
// and R_Toe dominated vertex trajectories. Reflect them by the final facing,
// project with the measured native1360 stage camera, and build a periodic root
// displacement whose derivative cancels each contact exactly.
const TOE_CONTACT={
  slow:{L:[0,20],R:[30,52]},
  base:{L:[0,20],R:[30,52]},
  haste:{L:[0,8],R:[34,43]}
}
const TOE_PROJ={cx:680,cy:680,cameraY:1.5,cameraZ:3.75,targetY:.95,focal:1/Math.tan(35*Math.PI/360),scale:.35,offset:442}
function toeProjectNative1360(w){
  const dy=w[1]-TOE_PROJ.cameraY,dz=w[2]-TOE_PROJ.cameraZ
  const fl=Math.hypot(TOE_PROJ.targetY-TOE_PROJ.cameraY,TOE_PROJ.cameraZ)
  const fy=(TOE_PROJ.targetY-TOE_PROJ.cameraY)/fl,fz=-TOE_PROJ.cameraZ/fl
  const fwd=dy*fy+dz*fz,v=dy*(TOE_PROJ.cameraZ/fl)+dz*((TOE_PROJ.targetY-TOE_PROJ.cameraY)/fl)
  return [(TOE_PROJ.cx+(w[0]/fwd)*TOE_PROJ.focal*TOE_PROJ.cx)*TOE_PROJ.scale+TOE_PROJ.offset,
          (TOE_PROJ.cy-(v/fwd)*TOE_PROJ.focal*TOE_PROJ.cy)*TOE_PROJ.scale+TOE_PROJ.offset]
}
function toeRotateYaw(w,yawDeg){
  const a=yawDeg*Math.PI/180,c=Math.cos(a),s=Math.sin(a)
  return [c*w[0]+s*w[2],w[1],-s*w[0]+c*w[2]]
}
function toeScreenSamples(gait,yawDeg){
  const src=TOE_CALIBRATION[gait],delta=yawDeg-src.sampleFacingYawDeg
  return {times:src.rows.map(r=>r.t),L:src.rows.map(r=>toeProjectNative1360(toeRotateYaw(r.L,delta))),R:src.rows.map(r=>toeProjectNative1360(toeRotateYaw(r.R,delta)))}
}
function toeAverageVelocityNative1360(gait,yawDeg){
  const s=toeScreenSamples(gait,yawDeg),span=TOE_CONTACT[gait],a=span.L,b=span.R
  const dl=s.times[a[1]]-s.times[a[0]],dr=s.times[b[1]]-s.times[b[0]]
  const vx=-((s.L[a[1]][0]-s.L[a[0]][0])+(s.R[b[1]][0]-s.R[b[0]][0]))/(dl+dr)
  const vy=-((s.L[a[1]][1]-s.L[a[0]][1])+(s.R[b[1]][1]-s.R[b[0]][1]))/(dl+dr)
  return {vx,vy,speed:Math.hypot(vx,vy),heading:normalizedHeading(Math.atan2(vx,vy)*180/Math.PI)}
}
// Build W(t), the root displacement in DIP within one original-rate clip.
// W is zero at phase0. During both contacts dW/dt exactly cancels dPtoe/dt.
// Two airborne intervals use cubic Hermite position with matching contact
// boundary velocities and fixed cycle endpoint S=V*period.
function toeRootCalibration(gait,headingDeg,stageWidthDip=1088,zoomPercent=100){
  if(!TOE_CALIBRATION[gait]||!TOE_CONTACT[gait])throw new Error('Missing toe calibration: '+gait)
  const target=normalizedHeading(headingDeg),left=Math.sin(target*Math.PI/180)<0
  let lo=left?-135:50,hi=left?-50:135,best=null
  for(let i=0;i<32;i++){
    const mid=(lo+hi)/2,v=toeAverageVelocityNative1360(gait,mid)
    let diff=v.heading-target;diff=((diff+540)%360)-180 // compare around the requested side
    if(left){if(v.heading<target)lo=mid;else hi=mid}else{if(v.heading<target)lo=mid;else hi=mid}
    best={yaw:mid,...v}
  }
  const yaw=(lo+hi)/2,samples=toeScreenSamples(gait,yaw),span=TOE_CONTACT[gait],n=samples.times.length,T=samples.times[n-1]
  const average=toeAverageVelocityNative1360(gait,yaw),scaleDip=Number(stageWidthDip||1088)/1360*Number(zoomPercent||100)/100
  const W=Array.from({length:n},()=>[0,0]),a0=span.L[0],a1=span.L[1],b0=span.R[0],b1=span.R[1],t0=samples.times[b0]-samples.times[a1],t1=T-samples.times[b1]
  // Straight average root velocity. C(t)=W(t)-V*t is only the small periodic
  // toe-contact correction; it smoothly returns toward zero while airborne.
  for(let i=a0;i<=a1;i++)W[i]=[-(samples.L[i][0]-samples.L[a0][0]),-(samples.L[i][1]-samples.L[a0][1])]
  const V=[average.vx,average.vy],S=[V[0]*T,V[1]*T]
  for(let i=b0;i<=b1;i++)W[i]=[V[0]*samples.times[b0]-(samples.R[i][0]-samples.R[b0][0]),V[1]*samples.times[b0]-(samples.R[i][1]-samples.R[b0][1])]
  const hermite=(A,B,vA,vB,duration,i,idx0,idx1)=>{
    const s=Math.max(0,Math.min(1,(samples.times[i]-samples.times[idx0])/duration))
    const s2=s*s,s3=s2*s,h00=2*s3-3*s2+1,h10=s3-2*s2+s,h01=-2*s3+3*s2,h11=s3-s2
    return [h00*A[0]+h10*duration*vA[0]+h01*B[0]+h11*duration*vB[0],h00*A[1]+h10*duration*vA[1]+h01*B[1]+h11*duration*vB[1]]
  }
  const deriv=(P,i,j)=>{const k=Math.max(0,Math.min(n-1,i)),d=samples.times[k+1]-samples.times[k];return [(P[k][0]-P[k+1][0])/d,(P[k][1]-P[k+1][1])/d]}
  const vA=deriv(samples.L,a1-1),vB=deriv(samples.R,b0),vR=deriv(samples.R,b1-1),vL=deriv(samples.L,0)
  const CendL=[W[a1][0]-V[0]*samples.times[a1],W[a1][1]-V[1]*samples.times[a1]],CstartR=[0,0]
  const CendR=[W[b1][0]-V[0]*samples.times[b1],W[b1][1]-V[1]*samples.times[b1]]
  // Airborne toe has no ground constraint. Ease the correction to its
  // endpoint with zero slope instead of extrapolating noisy endpoint foot
  // velocities (which caused larger and sometimes backward flight motion).
  const d1=[0,0],d2=[0,0],d3=[0,0],d4=[0,0]
  for(let i=a1+1;i<b0;i++){const c=hermite(CendL,CstartR,d1,d2,t0,i,a1,b0);W[i]=[V[0]*samples.times[i]+c[0],V[1]*samples.times[i]+c[1]]}
  W[n-1]=S
  for(let i=b1+1;i<n-1;i++){const c=hermite(CendR,[0,0],d3,d4,t1,i,b1,n-1);W[i]=[V[0]*samples.times[i]+c[0],V[1]*samples.times[i]+c[1]]}
  const vec=P=>[P[0]*scaleDip,P[1]*scaleDip]
  const points=W.map(vec)
  return {rate:1,period:T,times:samples.times,facingYawDeg:normalizedHeading(yaw),headingDeg:target,naturalPx1360:average.speed,naturalDps:average.speed*scaleDip,averageVelocityDip:vec(V),cycleDisplacementDip:vec(S),cycleDistanceDip:Math.hypot(...vec(S)),points,contacts:{L:[samples.times[a0],samples.times[a1]],R:[samples.times[b0],samples.times[b1]]},source:'toe-tip:most-forward skinned L_Toe/R_Toe vertex at original playback rate1'}
}
function toeRootPoint(profile,elapsedSeconds){
  const T=profile.period,t=Number(elapsedSeconds)||0,cycles=Math.floor(t/T),rem=t-cycles*T,times=profile.times
  let lo=0,hi=profile.points.length-1
  while(lo+1<hi){const mid=(lo+hi)>>1;if(times[mid]<=rem)lo=mid;else hi=mid}
  const a=profile.points[lo],b=profile.points[hi],f=(rem-times[lo])/Math.max(1e-9,times[hi]-times[lo]),x=cycles*profile.cycleDisplacementDip[0]+a[0]+(b[0]-a[0])*f,y=cycles*profile.cycleDisplacementDip[1]+a[1]+(b[1]-a[1])*f
  const hx=profile.cycleDisplacementDip[0],hy=profile.cycleDisplacementDip[1],hl=Math.hypot(hx,hy),ux=hl?hx/hl:0,uy=hl?hy/hl:0
  // x/y already include completed cycles (x=cycles*S+W(rem)).
  return {cycles,phase:rem,x,y,progress:x*ux+y*uy}
}
function chooseGait(speedDps,{headingDeg=0,stageWidthDip=1088,zoomPercent=100,gait=null}={}){
  const speed=Number(speedDps)
  if(!Number.isFinite(speed)||speed<=0)return null
  const name=Object.hasOwn(GAITS,gait||'')?gait:speed<170?'slow':speed<310?'base':speed<520?'haste':'homeguard'
  const g=GAITS[name]
  const strideBased=g.strideBased!==false
  // Glide has no planted stance. Use the base projection only to look toward
  // the path; its authored animation tempo stays constant (rate1).
  const direction=facingForHeading(strideBased?name:'base',headingDeg)
  const naturalDps=strideBased?direction.naturalPx1360*Number(stageWidthDip||1088)/ANCHOR_PHYSICAL_1360*Number(zoomPercent||100)/100:null
  const sin=Math.abs(Math.sin(headingDeg*Math.PI/180)),cos=Math.abs(Math.cos(headingDeg*Math.PI/180)),inCorridor=sin>1e-6&&cos/sin<=CORRIDOR_MAX_SLOPE+.0001
  if(strideBased&&inCorridor){
    // Final R27 mode: original client playback rate1, with root motion derived
    // from the actual authoring-rate planted toe trajectory rather than
    // slowing animation down to a nominal screen speed.
    const toe=toeRootCalibration(name,headingDeg,stageWidthDip,zoomPercent)
    return {...g,targetSpeedDps:toe.naturalDps,naturalDps:toe.naturalDps,rate:1,rateTrim:1,clipDps:toe.naturalDps,
      facingYawDeg:toe.facingYawDeg,projectedForwardAngleDeg:toe.headingDeg,projectedNaturalPx1360:toe.naturalPx1360,
      strideModel:'toe-tip-root-motion-v1',toeCalibration:toe,requestedNominalDps:speed}
  }
  const rateTrim=strideBased&&inCorridor?(g.corridorRateTrim??1):1
  const rate=strideBased?speed/naturalDps*rateTrim:g.animationRate
  return {...g,targetSpeedDps:speed,naturalDps,rate,rateTrim,clipDps:strideBased?naturalDps*rate:null,facingYawDeg:direction.yawDeg,projectedForwardAngleDeg:direction.forwardAngleDeg,projectedNaturalPx1360:direction.naturalPx1360,strideModel:'screen-projected-ankle-stance-v1'}
}
function yawForVector(dx,dy){
  // Screen right=+X => yaw90; screen down/toward camera=+Z => yaw0.
  const d=Math.atan2(Number(dx)||0,Number(dy)||0)*180/Math.PI
  return (d+360)%360
}
function clamp(value,min,max){return Math.max(min,Math.min(max,value))}
function anchorLimits(workArea,halfWidth,halfHeight,margin=12){
  return {left:workArea.x+margin+halfWidth,right:workArea.x+workArea.width-margin-halfWidth,
          top:workArea.y+margin+halfHeight,bottom:workArea.y+workArea.height-margin-halfHeight}
}
// The native character is vertically centred around its stage centre. Keep
// that visual centre (not the oversized transparent window rect) on-screen,
// so the window may legitimately extend past an edge while she walks there.
function pickWaypoint({current,workArea,halfWidth=150,halfHeight=230,random=Math.random,minDistance=160,maxDistance=700}){
  const lim=anchorLimits(workArea,halfWidth,halfHeight)
  const clampPoint=p=>({x:clamp(p.x,Math.min(lim.left,lim.right),Math.max(lim.left,lim.right)),y:clamp(p.y,Math.min(lim.top,lim.bottom),Math.max(lim.top,lim.bottom))})
  const start=clampPoint(current)
  for(let i=0;i<40;i++){
    // Lateral first: pick a horizontal direction, then a small vertical slope.
    // Both components are derived from the same point so clamping cannot turn
    // the default UI/autonomous route into an unintended diagonal/dive.
    const far=Math.min(maxDistance,Math.max(0,Math.hypot(Math.max(0,lim.right-lim.left),Math.max(0,lim.bottom-lim.top))))
    const dist=minDistance+(far-minDistance)*Math.sqrt(random())
    const direction=random()<.5?-1:1,slope=(random()*2-1)*CORRIDOR_MAX_SLOPE,dx=direction*dist/Math.sqrt(1+slope*slope),dy=dx*slope
    const p=clampPoint({x:start.x+dx,y:start.y+dy})
    const movedX=p.x-start.x,movedY=p.y-start.y
    if(Math.hypot(movedX,movedY)>=Math.min(minDistance,Math.max(0,far))&&Math.abs(movedX)>1e-6&&Math.abs(movedY/movedX)<=CORRIDOR_MAX_SLOPE+.0001)return {start,target:p,lim,clampedFromCurrent:{x:clamp(current.x,lim.left,lim.right),y:clamp(current.y,lim.top,lim.bottom)}}
  }
  // Deterministic fallback for tiny work areas.
  return {start,target:{x:lim.right>=lim.left?(start.x===lim.left?lim.right:lim.left):start.x,y:start.y},lim}
}
module.exports={GAITS,GAIT_ORDER,SPEED_BOUNDS,CORRIDOR_MAX_SLOPE,PX_PER_UNIT_1360,PROJECTION,TOE_CALIBRATION,TOE_CONTACT,toeProjectNative1360,toeScreenSamples,toeAverageVelocityNative1360,toeRootCalibration,toeRootPoint,pixelsPerUnitDIP,facingForHeading,projectedStride,chooseGait,yawForVector,anchorLimits,pickWaypoint}
