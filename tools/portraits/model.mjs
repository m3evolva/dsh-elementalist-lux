// Portrait-only skinning pipeline. It uses Light_Body & Light_Collar, their
// original UVs and bind transforms. No video, sprite or screenshot inputs.
import {Matrix4,Vector3,Euler} from 'three'
import {createCanvas,loadImage} from '@napi-rs/canvas'
import {initEffects,surfaceLayers} from '../../src/effects.js'
import {raster} from '../../src/raster.js'
import {unpack} from '../../src/rig.js'
import {makeMaterial} from './face.mjs'
import fs from 'node:fs'
const sat=x=>Math.min(1,Math.max(0,x))
export async function model(W,H,file){
 const buf=fs.readFileSync(file||new URL('../../models/Light.glb',import.meta.url))
 const {g,get,image}=unpack(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.length))
 await initEffects(createCanvas,data=>loadImage(Buffer.from(data,'base64')))
 const mat=makeMaterial(await loadImage(Buffer.from(image)))
 const canvas=createCanvas(W,H),ctx=canvas.getContext('2d')
 const glow=createCanvas(W,H),bright=ctx.createImageData(W,H)
 const im=ctx.createImageData(W,H),px=new Uint32Array(im.data.buffer),depth=new Float32Array(W*H)
 const skin=g.skins[0],inv=get(skin.inverseBindMatrices)
 const joints=skin.joints.map((j,i)=>({name:g.nodes[j].name,m:new Matrix4(),p:new Vector3().setFromMatrixPosition(new Matrix4().fromArray(inv,i*16).invert())}))
 const mesh=g.meshes[0].primitives.filter(m=>['Light_Body','Light_Collar'].includes(g.materials[m.material].name)).map(m=>{
   const a=m.attributes,p=get(a.POSITION)
   return {p,n:get(a.NORMAL),uv:get(a.TEXCOORD_0),j:get(a.JOINTS_0),w:get(a.WEIGHTS_0),idx:get(m.indices),v:new Float32Array(p.length*2),blend:true,name:g.materials[m.material].name,gold:g.materials[m.material].name==='Light_Collar'}
 })
 if(mesh.length!==2)throw Error('Light geometry missing')
 function about(name,x,y,z){
   const p=joints.find(j=>j.name===name).p
   return new Matrix4().makeTranslation(p.x,p.y,p.z).multiply(new Matrix4().makeRotationFromEuler(new Euler(x,y,z,'YXZ'))).multiply(new Matrix4().makeTranslation(-p.x,-p.y,-p.z))
 }
 return (o,t=0)=>{
   const phase=t*Math.PI*2,sway=Math.sin(phase),{turn=.16,pitch=0,tilt=0,chest=.08,breathe=.005*sway,halo=0,lean=0}=o
   const chestYaw=chest*.54; const spine=about('Spine3',.025+.015*Math.cos(phase),chestYaw,.014*sway+lean*.72)
   const collar=spine.clone().multiply(about('Collar',.059+.033*sway,halo*.38,-.022*Math.sin(phase+.3)+.026*Math.sign(chest)))
   const neck=spine.clone().multiply(about('Neck',pitch*.32,turn*.25,tilt*.28))
   const head=neck.clone().multiply(about('Head',pitch*.68,turn*.75-chestYaw,tilt*.72))
   const camera=new Matrix4().makeTranslation(.336*chestYaw+.126*halo,breathe-1.666,0)
   for(const j of joints){
     const n=j.name
     let m=spine
     if(n==='Head'||n==='Head_Symbol'||n.includes('Hair'))m=head
     if(n==='Neck')m=neck
     if(n==='Collar')m=collar
     if(/_Shoulder|_Elbow|_Hand/.test(n)){
       const side=n[0]
       m=spine.clone().multiply(about(side+'_Shoulder',0,0,side==='L'?-.58:.58))
     }
     j.m.multiplyMatrices(camera,m)
   }
   const tex=mat(o)
   px.fill(0);depth.fill(-1e6)
   const sc=W/(o.width||.821),focal=.53
   const tips=[]
   for(const {p,n,uv,j,w,idx,v,gold} of mesh){
     for(let i=0,k=0,off=0;i<p.length;i+=3,k+=4,off+=6){
       const X=p[i],Y=p[i+1],Z=p[i+2],A=n[i],B=n[i+1],C=n[i+2]
       let x=0,y=0,z=0,nx=0,ny=0,nz=0
       for(let l=k;l<k+4;l++){
         const weight=w[l];if(!weight)continue
         const a=joints[j[l]].m.elements
         x+=weight*(a[0]*X+a[4]*Y+a[8]*Z+a[12]);y+=weight*(a[1]*X+a[5]*Y+a[9]*Z+a[13]);z+=weight*(a[2]*X+a[6]*Y+a[10]*Z+a[14])
         nx+=weight*(a[0]*A+a[4]*B+a[8]*C);ny+=weight*(a[1]*A+a[5]*B+a[9]*C);nz+=weight*(a[2]*A+a[6]*B+a[10]*C)
       }
       const f=sc*focal/(focal-z)
       v[off]=W*.5+f*x;v[off+1]=H*.5-f*y;v[off+2]=z
       v[off+3]=uv[k/2]*tex.width-.5;v[off+4]=uv[k/2+1]*tex.height-.5
       const len=1/Math.sqrt(nx*nx+ny*ny+nz*nz+1e-8),direct=(-.52*nx+.75*ny+.30*nz)*len
       const fresnel=(1-Math.abs(nz)*len)**2, key=Math.max(0,(nx*(-.34+.3*sway)+.46*ny+.82*nz)*len)
       v[off+5]=(gold?.874:.957)+(gold?.264:.128)*direct+.18*fresnel+(gold?.515:.075)*Math.pow(key,18)
       if(gold&&(Math.abs(X)>.361||Y>1.95||Math.abs(X)>.22&&Y>1.817)){
         if(!tips.some(p=>Math.hypot(p[0]-v[off]/W,p[1]-v[off+1]/H)<.04))tips.push([v[off]/W,v[off+1]/H])
       }
     }
   }
   for(const m of mesh){
     m.vertices=m.v
     m.shade=m.gold?surfaceLayers('Light',m.name,t*4,4):null
   }
   bright.data.fill(0)
   raster(mesh,tex,W,H,depth,px,true,bright.data)
   glow.getContext('2d').putImageData(bright,0,0)
   function at(X,Y,Z,m=head){
     const p=new Vector3(X,Y,Z).applyMatrix4(m).applyMatrix4(camera),f=sc*focal/(focal-p.z)
     return [.5+f*p.x/W,.5-f*p.y/H]
   }
   ctx.putImageData(im,0,0)
   return {canvas,glow,tips,gem:at(0,1.78,.136),charm:at(0,1.495,.101,spine),eye:at(.032,1.676,.097)}
 }
}
