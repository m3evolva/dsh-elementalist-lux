// Authored trail packet -> ribbon point path. This module is geometry-only:
// it never uploads or draws anything. The renderer consumes its result through
// gl-vfx-3d.js, which unprojects the path to world space and depth-tests it.
// Pulling this small pure function out of the legacy 2D ribbon module keeps
// production from importing any of the retired screen-space batches.
export function layoutTrailRibbons(trails,origin,scale,segments=8){
 return (trails||[]).filter(t=>t.width>.1).map(tr=>{
  const dt=tr.dt??tr.age,lx=tr.location?.[0]||0,ly=tr.location?.[1]||0,vx=tr.velocity?.[0]||0,vy=tr.velocity?.[1]||0
  const sx=origin.x+lx*scale,sy=origin.y-ly*scale,ex=origin.x+(lx+dt*vx)*scale,ey=origin.y-(ly+dt*vy)*scale,path=[]
  for(let i=0;i<=segments;i++){const k=i/segments;path.push({x:sx+(ex-sx)*k,y:sy+(ey-sy)*k})}
  return {kind:'ribbon',name:tr.name,emitter:tr.emitter,texture:tr.texture,mask:tr.mask,path,width:tr.width,color:tr.color,blend:tr.blend,uvOffset:[tr.uvOffset?.[0]||0,tr.uvOffset?.[1]||0],uvSpan:1,age:tr.age,life:tr.life,u:tr.u,viewZ:origin.z??tr.viewZ??0,motionVelocity:tr.motionVelocity||null,length:Math.hypot(ex-sx,ey-sy)}
 })
}
