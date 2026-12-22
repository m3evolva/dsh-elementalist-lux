// Light E (Singularity) frame builder for the WebGL2 renderer.
// Flight and detonation follow the original companion route while every
// sprite, mesh, ribbon and Z_distort record comes from Light's native profiles.
import {Matrix4} from 'three'
import {system} from './effects.js'
import {compileSystem} from './gl-compile.js'
import {layoutTrailRibbons} from './gl-trail-layout.js'

const E_DURATION=2.299999952316284,clamp=x=>Math.max(0,Math.min(1,x)),lerp=(a,b,k)=>a+(b-a)*k
function project(pos,camera){
  const cam=new Matrix4().makeRotationX(-camera.pitch).multiply(new Matrix4().makeRotationY(camera.yaw)),p=pos.clone().applyMatrix4(cam)
  return {x:camera.cx+p.x*camera.scale,y:camera.baseY-p.y*camera.scale,z:p.z}
}
function meshScale(m,s){return [m.width*s,(m.height<.1?m.width:m.height)*s]}
function layoutDist(records,x,y,strength){
 return (records||[]).map(d=>{const u=d.uvOffset||[0,0];return {...d,x,y,w:d.width,h:d.height,rot:d.rotation||0,strength,uv:[u[0],u[1],u[0]+1,u[1]+1]}})
}
export function buildLightEFrame({form='Light',time,W,H,camera,handPos}){
 const unit=W/500,sprites=[],ribbons=[],meshes=[],distortions=[]
 const hand=project(handPos,camera),targetX=383*unit,targetY=224*unit
 const u=time/E_DURATION,start=.19,land=.46,v=clamp((u-start)/(land-start)),active=clamp((u-start+.06)*16)*clamp((land+.08-u)*12)
 const dx=targetX-hand.x,dy=targetY-hand.y,travelLogical=Math.hypot(dx,dy)/unit,travel=Math.min(140,travelLogical),dir=Math.atan2(dy,dx)
  const X=lerp(hand.x,targetX,v),Y=lerp(hand.y,targetY,v),flightZ=lerp(hand.z,0,v),projScale=.46*unit,flightAge=Math.max(0,(u-start)*E_DURATION)
 let orb=null,flightSprites=0,flightMeshes=0,flightRibbons=0,rawTrails=0,flightDistortions=0,rawTrailRecords=[]
 if(active>.0001){
   const mis=compileSystem(system(form,'e_mis'),flightAge,{x:X,y:Y,z:flightZ,cameraScale:camera.scale,scale:projScale,heading:dir,travel:travel*unit})
   const child=compileSystem(system(form,'e_mis_child'),flightAge,{x:X,y:Y,z:flightZ,cameraScale:camera.scale,scale:projScale,heading:dir,travel:travel*unit})
  const scaled=[];for(const s of [...mis.sprites,...child.sprites])scaled.push({...s,color:[s.color[0],s.color[1],s.color[2],s.color[3]*active]})
  sprites.push(...scaled);flightSprites=scaled.length
  for(const m of [...(mis.gpuMeshes||[]),...(child.gpuMeshes||[])]){
   const c=m.color.slice();c[3]*=active
   meshes.push({...m,scale:meshScale(m,projScale),color:c});flightMeshes++
  }
  const fDist=layoutDist([...mis.distortions,...child.distortions],X,Y,.010)
  for(const d of fDist)d.color=[d.color[0],d.color[1],d.color[2],d.color[3]*active]
  distortions.push(...fDist);flightDistortions=fDist.length
   const fRib=layoutTrailRibbons([...mis.trails,...child.trails],{x:X,y:Y,z:flightZ},projScale,10).map(r=>({...r,color:[r.color[0],r.color[1],r.color[2],r.color[3]*active]}))
  rawTrails=mis.trails.length+child.trails.length;rawTrailRecords.push(...mis.trails,...child.trails);ribbons.push(...fRib);flightRibbons=fRib.length
  orb={x:X,y:Y,age:flightAge,active,dir,v,travel,sprites:flightSprites,meshes:flightMeshes,ribbons:flightRibbons}
 }
 let target=0,targetMeshes=0,targetRibbons=0,targetDistortions=0
 const targetAge=(u-land)*E_DURATION
 if(targetAge>=0){
   const green=compileSystem(system(form,'e_tar_aoe_green'),targetAge,{x:targetX,y:targetY,cameraScale:camera.scale,scale:.33*unit,flipbooks:true})
  target=green.sprites.length;sprites.push(...green.sprites)
   for(const m of green.gpuMeshes){meshes.push({...m,scale:meshScale(m,.33*unit)});targetMeshes++}
  rawTrailRecords.push(...green.trails);if(green.trails.length){const r=layoutTrailRibbons(green.trails,{x:targetX,y:targetY},.33*unit,10);ribbons.push(...r);targetRibbons+=r.length}
  const gd=layoutDist(green.distortions,targetX,targetY,.011);distortions.push(...gd);targetDistortions+=gd.length
 }
 let nova=0,novaDistortions=0,novaMeshes=0
 const novaAge=(u-.74)*E_DURATION
 if(novaAge>=0){
   const n=compileSystem(system(form,'e_tar_nova'),novaAge,{x:targetX,y:targetY,cameraScale:camera.scale,scale:.35*unit})
  nova=n.sprites.length;sprites.push(...n.sprites)
   for(const m of n.gpuMeshes){meshes.push({...m,scale:meshScale(m,.35*unit)});novaMeshes++}
  const nd=layoutDist(n.distortions,targetX,targetY,.013);distortions.push(...nd);novaDistortions+=nd.length
 }
 const phase=u<start?'charge':u<land?'flight':u<.74?'impact':'nova'
 return {meshes,sprites,ribbons,trails:rawTrailRecords,distortions,anchors:{hand,target:{x:targetX,y:targetY},orb},stats:{meshes:meshes.length,sprites:sprites.length,ribbons:ribbons.length,rawTrails,flightSprites,flightMeshes,flightRibbons,flightDistortions,target,targetMeshes,targetRibbons,targetDistortions,nova,novaMeshes,novaDistortions,phase,progress:v,active,distortions:distortions.length}}
}
