// Compile active original VFX glow records into a small set of real dynamic
// lights. Input records are the GPU draw records already evaluated from raw
// emitter colour/alpha/size/lifetime curves; nothing here invents a key light.
// Emitted energy combines the live tint with the RGB brightness actually
// emitted by the VFX surface. Black texels are off; there is no artificial
// floor and no peak-normalised tint. The prepared canvas stores normalised
// chroma in RGB and folds brightness into alpha, so sampled emitted RGB is
// (RGB * alpha) exactly as the 3D shader premultiplies it for the HDR target.
// Positions convert from effect pixel space to the character's view-space
// coordinates (x right, y up, camera scale = pixels per unit).
const lum=c=>.2126*c[0]+.7152*c[1]+.0722*c[2]
// Manual art-direction gain/radius factor applied after raw VFX colour
// selection. The candidate colours themselves remain unchanged for inspection.
// Round 272 rebalanced gain after changing from peak-normalised tint to the
// texture's actual emitted mean: 24 keeps the Round 271 aggregate light-on/off
// contribution on the 120-frame sweep while preserving texture brightness.
export let VFX_LIGHT_GAIN=24,VFX_RADIUS_FACTOR=.8
// Multiplier for the VFX's own emitted RGB (not ambient). It also scales the
// matching real-light contribution so bright VFX remain self-consistent.
export let VFX_EMISSIVE_GAIN=1
export function getVfxEmissiveGain(){return VFX_EMISSIVE_GAIN}
export function setVfxEmissiveGain(v){if(Number.isFinite(v)&&v>=0)VFX_EMISSIVE_GAIN=v;return VFX_EMISSIVE_GAIN}
export let VFX_NATIVE_RECORD_DEPTH=true
export function setVfxLightTuning({gain,radiusFactor}={}){
 if(Number.isFinite(gain)&&gain>=0)VFX_LIGHT_GAIN=gain
 if(Number.isFinite(radiusFactor)&&radiusFactor>0)VFX_RADIUS_FACTOR=radiusFactor
 return {gain:VFX_LIGHT_GAIN,radiusFactor:VFX_RADIUS_FACTOR}
}
export function getVfxLightTuning(){return {gain:VFX_LIGHT_GAIN,radiusFactor:VFX_RADIUS_FACTOR}}
export function setVfxNativeDepthEnabled(v){VFX_NATIVE_RECORD_DEPTH=!!v;return VFX_NATIVE_RECORD_DEPTH}
export function getVfxNativeDepthEnabled(){return VFX_NATIVE_RECORD_DEPTH}

// Small immutable source summaries. Only local effect textures are read,
// never the WebGL framebuffer or the desktop. Full-sheet scrolling does
// not change the mean, so cache that common case without a per-UV cache.
const swatches=new WeakMap(),bounds=new WeakMap()
const unit=[1,1,1],identity=[1,0,0,0,1,0,0,0,1]
function swatch(source){
 if(!source?.width||!source?.height)return null
 let s=swatches.get(source)
 if(s)return s
 const w=Math.min(48,source.width),h=Math.min(48,source.height)
 const tile=document.createElement('canvas')
 tile.width=w;tile.height=h
 const ctx=tile.getContext('2d',{willReadFrequently:true})
 ctx.imageSmoothingQuality='high';ctx.drawImage(source,0,0,w,h)
 const data=ctx.getImageData(0,0,w,h).data
  let red=0,green=0,blue=0,brightness=0
  for(let k=0;k<data.length;k+=4){
   red+=data[k]*data[k+3];green+=data[k+1]*data[k+3];blue+=data[k+2]*data[k+3];brightness+=Math.max(data[k],data[k+1],data[k+2])*data[k+3]
  }
  const divisor=65025*w*h
  s={w,h,data,mean:[red/divisor,green/divisor,blue/divisor],brightness:brightness/divisor}
 swatches.set(source,s)
 return s
}
const at=(s,u,v)=>4*(Math.floor((u-Math.floor(u))*s.w)+Math.floor((v-Math.floor(v))*s.h)*s.w)
function emittedRGB(r,kind){
 const t=swatch(r.texture)
 if(!t)return unit
 const mask=swatch(r.mask),gradient=swatch(r.gradient||r.palette)
 const mesh=kind==='mesh',uv=r.uv,cell=r.uvCell,muv=r.maskUv||uv,mc=r.maskUvCell
 const du=mesh?cell?.[0]??1:uv?uv[2]-uv[0]:1
 const dv=mesh?cell?.[1]??1:uv?uv[3]-uv[1]:r.uvSpan??1
  if(!mask&&!gradient&&Math.abs(du)===1&&Math.abs(dv)===1)return [t.brightness,t.brightness,t.brightness]
 const u0=mesh?(cell?.[2]||0)+(r.uvOffset?.[0]||0):uv?.[0]??r.uvOffset?.[0]??0
 const v0=mesh?(cell?.[3]||0)+(r.uvOffset?.[1]||0):uv?.[1]??r.uvOffset?.[1]??0
 let red=0,green=0,blue=0
 // Area quadrature over one projected cell, including signed axes.
 // This estimates emitted color, not the exact occluded screen integral.
 for(let j=0;j<8;j++)for(let i=0;i<8;i++){
  const x=(i+.5)/8,y=(j+.5)/8,u=u0+x*du,v=v0+y*dv
  const ti=at(t,u,v),alpha=t.data[ti+3]
  if(!alpha)continue
  let a=alpha
  if(mask){
   const mu=mesh?(mc?.[2]||0)+x*(mc?.[0]??1):muv?muv[0]+x*(muv[2]-muv[0]):u
   const mv=mesh?(mc?.[3]||0)+y*(mc?.[1]??1):muv?muv[1]+y*(muv[3]-muv[1]):v
   a*=mask.data[at(mask,mu,mv)+3]/255
  }
  const d=gradient?gradient.data:t.data
  const k=gradient?at(gradient,mesh?u:alpha/255,mesh?r.gradientRow??.5:r.paletteRow||0):ti
   if(gradient){red+=d[k]*a;green+=d[k+1]*a;blue+=d[k+2]*a}
   else {const b=Math.max(d[k],d[k+1],d[k+2]);red+=b*a;green+=b*a;blue+=b*a}
 }
 return [red/(64*65025),green/(64*65025),blue/(64*65025)]
}

function meshExtent(r){
 const v=r.vertices
 if(!v?.length)return null
 let box=bounds.get(v)
 if(!box){
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity]
  let opacity=0
  for(let i=0;i<v.length;i+=6){
   for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],v[i+k]);hi[k]=Math.max(hi[k],v[i+k])}
   opacity+=v[i+5]
  }
  box={size:hi.map((v,k)=>v-lo[k]),center:hi.map((v,k)=>(v+lo[k])*.5),opacity:opacity*6/v.length}
  bounds.set(v,box)
 }
 const m=r.model||identity,sx=r.scale?.[0]??r.scale??1,sy=r.scale?.[1]??r.scale??1
 const a=box.size,c=box.center
 const x=r.x+(m[0]*c[0]+m[3]*c[1]+m[6]*c[2])*sx
 const y=r.y+(m[1]*c[0]+m[4]*c[1]+m[7]*c[2])*sy
 const w=(Math.abs(m[0])*a[0]+Math.abs(m[3])*a[1]+Math.abs(m[6])*a[2])*Math.abs(sx)
 const h=(Math.abs(m[1])*a[0]+Math.abs(m[4])*a[1]+Math.abs(m[7])*a[2])*Math.abs(sy)
 return {x,y,w,h,area:w*h*.65,opacity:box.opacity}
}
function ribbonExtent(r){
 const path=r.path
 if(!path||path.length<2)return null
 let area=0,x=0,y=0,length=0,red=0,green=0,blue=0,alpha=0
 for(let i=1;i<path.length;i++){
  const a=path[i-1],b=path[i],d=Math.hypot(b.x-a.x,b.y-a.y)
  const strip=d*(r.widths?(r.widths[i-1]+r.widths[i])*.5:r.width)
  if(!(strip>0))continue
  x+=(a.x+b.x)*.5*strip;y+=(a.y+b.y)*.5*strip;area+=strip;length+=d
  if(r.colors)for(let j=i-1;j<=i;j++){
   const c=r.colors[j]||r.color,f=c[3]*strip*.5
   red+=c[0]*f;green+=c[1]*f;blue+=c[2]*f;alpha+=f
  }
 }
 if(!area||r.colors&&!alpha)return null
 return {x:x/area,y:y/area,w:area/length,h:length,area,opacity:1,
  color:r.colors?[red/alpha,green/alpha,blue/alpha,alpha/area]:r.color}
}

// Rank by emitted energy and the distance to the live receiver joints.
// Distant projectiles and ground layers must not evict all nearby emitters.
function influence(x,y,z,radius,receivers){
 if(!receivers?.length)return 1
 let nearest=Infinity
 for(const p of receivers){
  const dx=p.x-x,dy=p.y-y,dz=p.z-z
  nearest=Math.min(nearest,dx*dx+dy*dy+dz*dz)
 }
 const reach=radius+.17
 // Beyond the receiver envelope even a huge remote flash cannot hit a
 // surface. Fade its priority before competing for the four slots.
 const outside=Math.max(0,Math.sqrt(nearest)-reach)/.14
 return 1/((1+Math.pow(nearest/(reach*reach),2)*3)*(1+outside*outside*outside*outside))
}
export function compileVfxLights(frame,camera,limit=4,receivers){
 const out=[]
 for(const [kind,records] of [['sprite',frame?.sprites],['ribbon',frame?.ribbons],['mesh',frame?.meshes]]){
  for(const r of records||[]){
   // RGB brightness is the light source, not blend mode. Normal/source-over
   // glows emit light too; only subtractive layers remove light and must stay
   // out of the emitter list. Black additive and normal texels still emit 0.
   if((r.blend||'add')==='subtract'||!r.texture)continue
   const q=kind==='mesh'?meshExtent(r):kind==='ribbon'?ribbonExtent(r):r
   if(!q)continue
   const c=q.color||r.color
   if(!c||!(c[3]>.004)||!c.every(Number.isFinite))continue
   const w=Math.abs(q.w),h=Math.abs(q.h),area=q.area??w*h,px=q.x,py=q.y
   if(!Number.isFinite(px+py+area)||area<4)continue
   const x=(px-camera.cx)/camera.scale,y=(camera.baseY-py)/camera.scale
   let z=.15,depthSource='default'
   if(Number.isFinite(r.viewZ)){z=r.viewZ;depthSource='world-view-z'}
   else if(Number.isFinite(r.lightZ)){z=r.lightZ;depthSource='mount-anchor'}
   else if(VFX_NATIVE_RECORD_DEPTH){
    if(Number.isFinite(r.z)){z=(r.lightDepthPx??r.z)/camera.scale;depthSource='native-record'}
    else if(kind==='sprite'){
     let best=Infinity
     for(const s of records){
      if(s.name!==r.name||!Number.isFinite(s.z))continue
      const sa=Math.abs(s.w*s.h),ratio=Math.max(sa/area,area/sa)
      if(ratio<best){best=ratio;z=s.z/camera.scale;depthSource='native-sibling-record'}
     }
    }
   }
   const mean=emittedRGB(r,kind),peak=Math.max(...mean)
   if(!(peak>0))continue
   // `mean` is the mean emitted RGB after the same premultiplication the 3D
   // shader performs. Bright RGB texels emit proportional light; black/dim
   // texels contribute little or nothing. `textureRGB` is a chroma diagnostic
   // only and is never substituted into the light colour (that would turn a
   // nearly black sheet into a full-bright light).
   const textureRGB=mean.map(v=>v/peak),vertexOpacity=q.opacity??1
   const color=mean.map((v,i)=>v*Math.max(0,c[i])*c[3]*vertexOpacity)
   const radius=Math.max(.12,Math.max(w,h)*VFX_RADIUS_FACTOR/camera.scale)
   const energy=lum(color)*area,score=energy*influence(x,y,z,radius,receivers)
   if(!(score>1e-4)||!Number.isFinite(score+radius+z))continue
   out.push({name:r.name||'',kind,x,y,z,depthSource,radius,color,sourceRGB:c.slice(0,3),textureMean:mean,texturePeak:peak,textureRGB,coverage:vertexOpacity,energy,score,area,life:r.life??null,u:r.u??null})
  }
 }
 out.sort((a,b)=>b.score-a.score)
 return out.slice(0,Math.max(0,Math.min(4,limit))).map(l=>({...l,color:l.color.map(c=>c*VFX_LIGHT_GAIN*VFX_EMISSIVE_GAIN),emissiveGain:VFX_EMISSIVE_GAIN}))
}
