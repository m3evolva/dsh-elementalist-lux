// One local atlas shared by the floating window, web overlay and portrait stage.
import data from './effect-data.json' with {type:'json'}
import motionData from './motion-data.json' with {type:'json'}
import persistentProbabilityData from './persistent-probability-data.json' with {type:'json'}
import wLayerData from './w-layers.js'
import {FLAME_TRAIL_GRADIENT,DARKFORM_GRADIENT,STORM_TRAIL_GRADIENT,WATER_TRAIL_GRADIENT} from './flame-trail-gradient.js'
export const {profiles,extras,wingMesh,meshes}=data
// Attach raw-audited constant motion sampled from the original client's
// ValueVector3 fields to the matching prepared emitters (form/system/index
// arrays align exactly with raw emitter lists). Dynamic curves are deliberately
// not attached until a full curve evaluator exists.
for(const [form,systems] of Object.entries(motionData.forms||{}))for(const [sys,list] of Object.entries(systems)){const defs=profiles[form]?.fx?.[sys];if(!defs)continue;for(let i=0;i<list.length;i++)if(list[i]&&defs[i])defs[i].motion=list[i]}
// Raw client attribute probability tables for persistent outfit emitters
// (rate/lifetime only captured; per-particle attributes wired in gl-persistent).
for(const [form,systems] of Object.entries(persistentProbabilityData.forms||{}))for(const [sys,entries] of Object.entries(systems)){const defs=profiles[form]?.fx?.[sys];if(!defs)continue;for(const [idx,info] of Object.entries(entries)){const e=defs[Number(idx)];if(e)e.rawProbability=info}}
const white=[1,1,1,1],zero=[0,0],one=[1,1]
const sources=new Map()
const wLayers=new Map()
let loading
export function initEffects(create,load){
 return loading??=(async()=>{
  const make=create||((w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h}))
  const image=load?await load(data.sheet):await createImageBitmap(new Blob([Uint8Array.from(atob(data.sheet),c=>c.charCodeAt(0))],{type:'image/png'}))
  const raw=make(image.width,image.height).getContext('2d',{willReadFrequently:true})
   raw.drawImage(image,0,0);image.close?.()
  for(const [name,[x,y,w,h,label]] of Object.entries(data.atlas)){
   const img=raw.getImageData(x,y,w,h),d=img.data
   // Premultiply before filtering. Turn black on additive sheets into clear
   // pixels so the native window also composites correctly on a light desktop.
   const values=new Float32Array(w*h*4)
   const orb=/q_core|q_molten/i.test(label)
   const soften=/trail|wisps|w_wave|sandstreaks|spikes|runes|airhelix/i.test(label)
   for(let i=0;i<d.length;i+=4){
    const a=d[i+3]/255,m=Math.max(d[i],d[i+1],d[i+2])
    values[i]=d[i]*a;values[i+1]=d[i+1]*a;values[i+2]=d[i+2]*a;values[i+3]=a
    if(m){d[i]=d[i]*255/m;d[i+1]=d[i+1]*255/m;d[i+2]=d[i+2]*255/m}
    if(orb){
     // The core maps wrap around a sphere in the client. Taper the projected
     // disc at its silhouette, keeping the unmodified samples for mesh use.
     const x=2*(i/4%w+.5)/w-1,y=2*(Math.floor(i/4/w)+.5)/h-1
     const q=Math.max(0,1-x*x-y*y)
     d[i+3]=m*a*Math.min(1,q*2.2)*Math.sqrt(q)
    }else if(soften){
     const xx=(i/4%w+.5)/w,yy=(Math.floor(i/4/w)+.5)/h
     d[i+3]=m*a*Math.min(1,xx*9,(1-xx)*9,yy*9,(1-yy)*9)
    }else d[i+3]=m*a
   }
   const tex=make(w,h)
   tex.getContext('2d').putImageData(img,0,0)
   sources.set(name,{w,h,label,tex,values})
  }
  // 512px renderings of the original Light W sprite layers (Z_Glow_Outer and
  // W_Shield_gradient). Same textures and alpha; only raster resolution is
  // increased so the enlarged shield is not stretched from its 128px sources.
  for(const [name,payload] of Object.entries(wLayerData)){
   const img=load?await load(payload):await createImageBitmap(new Blob([Uint8Array.from(atob(payload),c=>c.charCodeAt(0))],{type:'image/png'}))
   const w=img.width,h=img.height,tex=make(w,h);tex.getContext('2d').drawImage(img,0,0);img.close?.()
   wLayers.set(name,{tex,w,h,label:'native-w-'+name,diameter:name.startsWith('rainbow')?15.0922:undefined})
  }
  // Original client palette textures referenced by form descriptor fields
  // 8aa1ffc1.ffa711fb. Decode and keep the untouched PNG samples for palette
  // baking and later trail/ribbon work.
  const gradientSources={}
  for(const [key,label,payload] of [['flame-trail-gradient','Flame_trail_gradient',FLAME_TRAIL_GRADIENT],['darkform-gradient','darkform_gradient',DARKFORM_GRADIENT],['storm-trail-gradient','Storm_trail_gradient',STORM_TRAIL_GRADIENT],['water-trail-gradient','Water_trail_gradient',WATER_TRAIL_GRADIENT]]){
   const img=load?await load(payload):await createImageBitmap(new Blob([Uint8Array.from(atob(payload),c=>c.charCodeAt(0))],{type:'image/png'}))
   const w=img.width,h=img.height,tex=make(w,h);tex.getContext('2d').drawImage(img,0,0);img.close?.()
   sources.set(key,{tex,w,h,label});gradientSources[key]=tex
  }
  // Materialize original wing guide palettes into mesh textures. The raw
  // grayscale texture luminance selects gradient color; original alpha is
  // retained. Fire AreaDisc row6 (8bd46035:[6,0,0]); Dark AreaDisc row3.
  const plume=sources.get('t59')
  function bakePalette(gradient,row,property){
   const gt=gradientSources[gradient];if(!plume||!gt?.getContext)return
   const gd=gt.getContext('2d').getImageData(0,0,gt.width,gt.height).data,vals=plume.values,out=make(plume.w,plume.h),oi=out.getContext('2d').createImageData(plume.w,plume.h)
   for(let i=0;i<oi.data.length;i+=4){
    const a=vals[i+3];if(a<=0)continue
    const lum=Math.max(vals[i],vals[i+1],vals[i+2])/a/255,gx=Math.min(gt.width-1,Math.max(0,Math.floor(lum*(gt.width-1)))),gi=(row*gt.width+gx)*4
    oi.data[i]=gd[gi];oi.data[i+1]=gd[gi+1];oi.data[i+2]=gd[gi+2];oi.data[i+3]=Math.min(255,Math.round(a*255))
   }
   out.getContext('2d').putImageData(oi,0,0);plume[property]=out
  }
  bakePalette('flame-trail-gradient',6,'warm');bakePalette('darkform-gradient',3,'darkWarm')
 })()
}
export function source(key){return sources.get(key)}
export function sourceFor(canvas){for(const s of sources.values())if(s.tex===canvas)return s;return null}
export function wLayer(name){return wLayers.get(name)}
export function evaluate(curve,t,otherwise=white){
 if(!curve)return otherwise
 if(!Array.isArray(curve[0]))return curve
 const [times,values]=curve
 if(t<=times[0])return values[0]
 for(let i=1;i<times.length;i++)if(t<=times[i]){
  const k=(t-times[i-1])/(times[i]-times[i-1])
  return values[i-1].map((v,j)=>v+(values[i][j]-v)*k)
 }
 return values[values.length-1]
}
export function color(emitter,t){
 const base=emitter.birth||white
 return evaluate(emitter.colors,t).map((v,i)=>v*base[i])
}
export function system(form,key){
 const p=profiles[form],binding=p.bindings[key]
 if(binding)return profiles[binding[0]].fx[binding[1]]||[]
 return p.fx[key]||[]
}
function sampler(key,age,offset=zero,scroll=zero,scale=one){
 const map=source(key);if(!map)return null
 const {w,h,values}=map
 const x=age*scroll[0]+offset[0],y=age*scroll[1]+offset[1]
 return (u,v,rgb)=>{
  let s=u*scale[0]+x,t=v*scale[1]+y
  s=(s-Math.floor(s))*w-.5;t=(t-Math.floor(t))*h-.5
  const i=Math.floor(s),j=Math.floor(t),a=s-i,b=t-j
  const x0=(i+w)%w,y0=(j+h)%h,x1=(x0+1)%w,y1=(y0+1)%h
  const A=4*(y0*w+x0),B=4*(y0*w+x1),C=4*(y1*w+x0),D=4*(y1*w+x1)
  for(let k=0;k<3;k++)rgb[k]=(values[A+k]*(1-a)+values[B+k]*a)*(1-b)+(values[C+k]*(1-a)+values[D+k]*a)*b
 }
}
function layer(e,t,index,loop,eventAge){
 // Looping portraits use exact whole UV periods, including the drifting band.
 const life=e.life??(1/Math.max(.1,e.rate||1)),period=life>0?life:1
 const u=eventAge??((t/period+index*.397+.23)%1)
 const age=life<0||e.life==null?t:u*period
 const cols=color(e,life<0?.5:u)
 const primary=loop&&e.scroll?e.scroll.map(v=>v?Math.sign(v)/loop:0):e.scroll
 const secondary=loop&&e.scroll2?e.scroll2.map(v=>v?Math.sign(v)/loop:0):e.scroll2
 const map=sampler(e.texture,loop?t:age,e.offset,primary,e.scale)
 if(!map)return
 const mask=sampler(e.mask,loop?t:age,e.offset2,secondary,e.scale2)
 const noise=e.mask&&source(e.mask)?.label==='Snow'
 const strength=noise?.86:(e.texture&&source(e.texture)?.label==='light_Ring'?1.65:1.30)
 return {map,mask,r:cols[0],g:cols[1],b:cols[2],a:cols[3]*strength}
}
export function surfaceLayers(form,name,t,loop=0,wing=-1,act='',elapsed=0){
 const profile=profiles[form],layers=[]
 for(const [sys] of profile.mounts){
  if(sys.startsWith('i_weapon'))continue
  let side=0
  for(const e of profile.fx[sys]||[]){
   if(e.wings?side++!==wing:!e.targets?.includes(name))continue
   const l=layer(e,t,layers.length,loop);if(l)layers.push(l)
  }
 }
 // The avatar shell is driven by the spell clock. Restrict it to the
 // silhouette so a full-white texture cannot wash out the face.
 if(act==='castR'&&name?.endsWith('_Body')){
  for(const e of profile.fx.r_avatar2||[]){
   if(e.kind!=='skin')continue
   const u=(elapsed-(e.delay||0))/(e.life||1.8)
   if(u<=0||u>=1)continue
   const rim=layer(e,elapsed,0,0,u)
   if(rim){rim.edge=true;layers.push(rim)}
  }
 }
 if(!layers.length)return
 const rgb=[0,0,0],mask=[255,255,255],light=[0,0,0]
 return (u,v,rim=1)=>{
  let r=0,g=0,b=0
  for(let j=0;j<layers.length;j++){
   const l=layers[j];l.map(u,v,rgb)
   let gain=l.a*(l.edge?rim*.53:1)
   if(l.mask){l.mask(u,v,mask);gain*=(mask[0]+mask[1]+mask[2])/765}
   r+=rgb[0]*l.r*gain;g+=rgb[1]*l.g*gain;b+=rgb[2]*l.b*gain
  }
  light[0]=r;light[1]=g;light[2]=b
  return light
 }
}
