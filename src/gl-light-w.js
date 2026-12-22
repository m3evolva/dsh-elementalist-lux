// Light W (Prismatic Barrier) frame builder for the WebGL2 renderer.
// Shield layers use the original w_tar_shield curves and the supplied
// high-resolution native W layer canvases; the outward/return orb uses the
// original w_mis / w_mis_return / w_mis_child profiles and Trail4 ribbons.
import {Matrix4,Vector3} from 'three'
import {system,wLayer} from './effects.js'
import {compileSystem} from './gl-compile.js'
import {layoutTrailRibbons} from './gl-trail-layout.js'

const W_DURATION=2.3333332538604736,clamp=x=>Math.max(0,Math.min(1,x))
function project(pos,camera){
 const cam=new Matrix4().makeRotationX(-camera.pitch).multiply(new Matrix4().makeRotationY(camera.yaw))
 const p=pos.clone().applyMatrix4(cam)
  return {x:camera.cx+p.x*camera.scale,y:camera.baseY-p.y*camera.scale,z:p.z}
}
export function buildLightWFrame({form='Light',time,W,H,camera,bodyPos}){
  const unit=W/500,sprites=[],ribbons=[],meshes=[],body=project(bodyPos,camera)
 // Fixed portrait shield centre used by the original companion runtime.
 const shieldX=250*unit,shieldY=294*unit,shieldScale=(form==='Light'?200*1.43/100:1.43)*unit
 const nativeW=form==='Light'?(e=>e.name==='Glow1'||e.name==='Glow'?wLayer('glow'):e.name==='Bubble1'?wLayer('bubble'):null):null
 const shieldDefs=system(form,'w_tar_shield')
  const shield=compileSystem(shieldDefs,time,{x:shieldX,y:shieldY,z:body.z+.55,cameraScale:camera.scale,scale:shieldScale,textureFor:nativeW})
 sprites.push(...shield.sprites)
 for(const m of shield.gpuMeshes)meshes.push({...m,scale:[m.width*shieldScale,(m.height<.1?m.width:m.height)*shieldScale]})
 const shieldDistortions=(shield.distortions||[]).map(d=>{const p=d.uvOffset||[0,0];return {...d,x:shieldX,y:shieldY,w:d.width,h:d.height,rot:d.rotation||0,strength:.010,uv:[p[0],p[1],p[0]+1,p[1]+1]}})

  const duration=W_DURATION,u=time/duration,v=clamp((u-.16)/.66)
 let orb=null,parentCount=0,childCount=0,rawTrails=0,rawTrailRecords=[]
 if(v>0&&v<1){
  const d=1-Math.abs(2*v-1),X=body.x+(440*unit-body.x)*d,Y=body.y+(195*unit-body.y)*d
   const age=Math.abs(v-(v<.5?0:.5))*duration*.66,key=v<.5?'w_mis':'w_mis_return',viewZ=body.z+.22+(.55-body.z-.22)*d
   const parent=compileSystem(system(form,key),age,{x:X,y:Y,z:viewZ,cameraScale:camera.scale,scale:.42*unit,travel:105*d})
  parentCount=parent.sprites.length;sprites.push(...parent.sprites)
   const child=compileSystem(system(form,'w_mis_child'),age,{x:X,y:Y,z:viewZ,cameraScale:camera.scale,scale:.41*unit})
  childCount=child.sprites.length;sprites.push(...child.sprites)
  rawTrails=child.trails.length;rawTrailRecords=child.trails
   const tr=layoutTrailRibbons(child.trails,{x:X,y:Y,z:viewZ},.41*unit,8)
  ribbons.push(...tr)
  orb={x:X,y:Y,age,key,d,trails:tr.length}
 }
 const orbTrails=ribbons.length
 return {meshes,sprites,ribbons,trails:rawTrailRecords,distortions:shieldDistortions,anchors:{body,shield:{x:shieldX,y:shieldY},orb},stats:{meshes:meshes.length,sprites:sprites.length,ribbons:orbTrails,rawTrails,shield:shield.sprites.length,shieldMeshes:shield.gpuMeshes.length,shieldDistortions:shieldDistortions.length,projectile:parentCount,child:childCount,orbTrails}}
}
