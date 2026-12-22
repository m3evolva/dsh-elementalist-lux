// Light Q (Light Binding) frame builder for the WebGL2 renderer.
// Uses the original q_cas / q_mis / q_tar profiles and the authored portrait
// route: hand -> logical (432,240) from u=.19..57, impact at u=.57.
import {Matrix4} from 'three'
import {system} from './effects.js'
import {compileSystem} from './gl-compile.js'
import {layoutTrailRibbons} from './gl-trail-layout.js'

const Q_DURATION=1.4666666984558105,clamp=x=>Math.max(0,Math.min(1,x)),lerp=(a,b,k)=>a+(b-a)*k
function project(pos,camera){
  const cam=new Matrix4().makeRotationX(-camera.pitch).multiply(new Matrix4().makeRotationY(camera.yaw)),p=pos.clone().applyMatrix4(cam)
  return {x:camera.cx+p.x*camera.scale,y:camera.baseY-p.y*camera.scale,z:p.z}
 }
export function buildLightQFrame({form='Light',time,W,H,camera,handPos}){
 const unit=W/500,sprites=[],ribbons=[],meshes=[],hand=project(handPos,camera),targetX=432*unit,targetY=240*unit
 const u=time/Q_DURATION,start=.19,land=.57,v=clamp((u-start)/(land-start)),active=clamp((u-start+.06)*16)*clamp((land+.08-u)*12)
  const casDefs=system(form,'q_cas'),cas=compileSystem(casDefs,time,{x:hand.x,y:hand.y,z:hand.z,cameraScale:camera.scale,scale:.38*unit})
 sprites.push(...cas.sprites)
 let casMeshes=0
 for(const m of cas.gpuMeshes){meshes.push({...m,scale:[m.width*.38*unit,(m.height<.1?m.width:m.height)*.38*unit]});casMeshes++}

 const dx=targetX-hand.x,dy=targetY-hand.y,travelLogical=Math.hypot(dx,dy)/unit,travel=Math.min(140,travelLogical),dir=Math.atan2(dy,dx)
 const X=lerp(hand.x,targetX,v),Y=lerp(hand.y,targetY,v),age=Math.max(0,(u-start)*Q_DURATION),projScale=.46*unit
  const viewZ=lerp(hand.z,0,v)
  const proj=active>.0001?compileSystem(system(form,'q_mis'),age,{x:X,y:Y,z:viewZ,cameraScale:camera.scale,scale:projScale,heading:dir,travel:travel*unit}):{sprites:[],trails:[],gpuMeshes:[]}
  const projChild=active>.0001?compileSystem(system(form,'q_mis_child'),age,{x:X,y:Y,z:viewZ,cameraScale:camera.scale,scale:projScale,heading:dir,travel:travel*unit}):{sprites:[],trails:[],gpuMeshes:[]}
 const projectile=[...proj.sprites,...projChild.sprites].map(s=>({...s,color:[s.color[0],s.color[1],s.color[2],s.color[3]*active]}))
 sprites.push(...projectile)
 let projectileMeshes=0
 for(const m of [...proj.gpuMeshes,...projChild.gpuMeshes]){const c=m.color.slice();c[3]*=active;meshes.push({...m,scale:[m.width*projScale,(m.height<.1?m.width:m.height)*projScale],color:c});projectileMeshes++}
 const rawTrails=proj.trails.length+projChild.trails.length
  const orbRibbons=layoutTrailRibbons([...proj.trails,...projChild.trails],{x:X,y:Y,z:viewZ},projScale,10).map(r=>({...r,color:[r.color[0],r.color[1],r.color[2],r.color[3]*active]}))
 ribbons.push(...orbRibbons)
 const orb=active>.0001||(v>0&&v<1)?{x:X,y:Y,age,active,dir,v,travel,trails:orbRibbons.length}:null

 let target=0,targetMeshes=0,targetRibbons=0,targetTrails=[]
 const targetAge=(u-land)*Q_DURATION
 if(targetAge>=0){
  const tar=compileSystem(system(form,'q_tar'),targetAge,{x:targetX,y:targetY,cameraScale:camera.scale,scale:.44*unit})
  targetTrails=tar.trails
  target=tar.sprites.length;sprites.push(...tar.sprites)
  targetMeshes=tar.gpuMeshes.length
  for(const m of tar.gpuMeshes)meshes.push({...m,scale:m.width*.44*unit})
  targetRibbons=tar.trails.length
  if(targetRibbons)ribbons.push(...layoutTrailRibbons(tar.trails,{x:targetX,y:targetY,z:0},.44*unit,10))
 }
 return {meshes,sprites,ribbons,trails:[...proj.trails,...projChild.trails,...targetTrails],distortions:[],anchors:{hand,target:{x:targetX,y:targetY},orb},stats:{meshes:meshes.length,sprites:sprites.length,ribbons:ribbons.length,rawTrails:rawTrails+targetRibbons,cas:cas.sprites.length,casMeshes,projectile:projectile.length,projectileMeshes,orbRibbons:orbRibbons.length,target,targetMeshes,phase:u<start?'charge':u<land?'flight':'impact',progress:v,active}}
}
