// Animated albedo on the original Light face UVs. Coordinates are in the
// game's 256-square atlas. All texture motion is projected through the mesh.
import {createCanvas} from '@napi-rs/canvas'
const sat=n=>Math.min(1,Math.max(0,n))
export function makeMaterial(bitmap){
 const density=8,sz=256*density
 const surface=createCanvas(sz,sz),ctx=surface.getContext('2d')
 ctx.imageSmoothingQuality='high';ctx.drawImage(bitmap,0,0,sz,sz)
 const tex=ctx.getImageData(0,0,sz,sz)
 const area=createCanvas(64*density,56*density),c=area.getContext('2d')
 const base=ctx.getImageData(13*density,8*density,area.width,area.height)
 const move=(x,y)=>c.moveTo(x,y),curve=(...p)=>c.bezierCurveTo(...p),path=()=>c.beginPath()
 const fill=k=>{c.fillStyle=k;c.fill()},stroke=(k,w)=>{c.lineWidth=w;c.strokeStyle=k;c.stroke()}
 function oval(x,y,w,h,col){path();c.ellipse(x,y,w,h,0,0,2*Math.PI);fill(col)}
 function grad(y,h,...colors){const g=c.createLinearGradient(0,y,0,y+h);colors.forEach((k,i)=>g.addColorStop(i/(colors.length-1),k));return g}
 function wash(x,y,w,h,rgb){
  c.save();c.translate(x,y);c.scale(w,h)
  const g=c.createRadialGradient(0,0,.14,0,0,1)
  g.addColorStop(0,rgb);g.addColorStop(1,rgb.slice(0,7)+'00')
  oval(0,0,1,1,g);c.restore()
 }
 return function texture(o){
  c.putImageData(base,0,0)
  c.save();c.scale(density,density);c.translate(44.5-13,-8);c.lineJoin='round';c.lineCap='round'
  const {x=0,y=0,op=1,lid=0,wink=0,joy=0,brow=0,anger=0,sad=0,asym=0,smile=.14,open=0,round=0,blush=0,tear=0,lit=0}=o
  for(const s of [-1,1]){
   c.save();c.scale(s,1);c.translate(12.15,27.7)
   const winked=s>0?wink:0
   const a=sat((1-Math.max(lid,winked))*op/1.32)*1.32
   const j=joy+.75*winked
   // Cover only the original static eyelid, eye and brow islands.
   wash(0,-2.3,13,12,'#ecbc9cff')
   path();move(-7,-7);curve(-5,-13,8,-15,14,-6);curve(13,-1,11,4,7,4.6);curve(3,6,-3,6,-6.5,4);curve(-9,-1,-7,-3,-7,-7)
   fill(grad(-11,17,'#d8a58a','#e7b599','#eeb993','#ffdec0'))
   wash(3,-9.6,9,4,"#e8b494c2");wash(8,-2,7.3,10,'#ab5d65b0');wash(-2,3,9,5,'#ffe7c9c4');wash(-1,-5.4,9,4,'#fff2d369')
   wash(1,7.4,10.4,6.5,'#f15c69'+Math.round(38+blush*145).toString(16).padStart(2,'0'))
   const bi=-7.24-2.6*brow+3.58*anger-2.7*sad-1.9*s*asym,bo=-7.9-1.3*brow-1.1*anger+2.55*sad-1.1*s*asym
   path();move(-7.7,bi-.8);curve(-4,bi-1.3,1,bo-4.5,8.9,bo+.55);curve(3,bo-1.6,-1.8,bi-1.3,-5.9,bi+.55);curve(-6.7,bi+.89,-7.3,bi+.37,-7.7,bi-.8)
   fill(grad(bo-1.3,3.7,'#50233c','#935045','#6b3445'))
   const ey=2.22-1.28*j+.55*sad,top=ey-5.6*a-3.5*j*(1-a),bottom=ey+1.15*a-3.5*j*(1-a)
   const inner=1.12+anger*1.25+.54*(1-a),outer=-.46+sad*1.9+1.95*(1-a)
   const upper=()=>{move(-6.45,inner);curve(-3.9,top+anger*1.4-sad*2,2.2,top-1.45+1.4*sad,6.4,outer)}
   const lower=()=>{curve(3.9,bottom+.3,-1.8,bottom+.87,-6.45,inner)}
   wash(1,top+1,9,5.9,'#8839628e')
   path();move(-6.4,inner-.6);curve(-3,top-4,4,top-2.5,7.2,outer-.85);stroke('#85384692',.43)
   if(a>.07){
    c.save();path();upper();lower();c.closePath()
    fill(grad(top,Math.max(1,bottom-top),'#978198','#f8eff0','#fffdf3'));c.clip()
    const ix=-.43+2.55*x*s,iy=-.12+y*2.25
    const rr=3.81-.56*anger
    oval(ix,iy,rr,rr*1.1,grad(iy-3.6,7.2,'#130d35','#17285c','#236bc2','#85faff'))
    path();c.ellipse(ix,iy,rr,rr*1.1,0,0,2*Math.PI);stroke('#1c1c45',.53)
    oval(ix,iy-.18,1.9,2.3,'#141532')
    if(lit)wash(ix,iy,6,6,'#96fdff'+Math.floor(lit*255).toString(16).padStart(2,'0'))
    oval(ix-1.38*s,iy-1,1.03,1.1,'#fff');oval(ix+1.8*s,iy+1.4,.48,.52,'#eaffff')
    c.restore()
    path();move(6.4,outer);lower();stroke('#984852',.37)
    path();move(6.3,outer);curve(5,1.2,4.7,bottom,3.2,bottom-.12);stroke('#47203d',.55)
   }
   path();upper()
   curve(7.15,outer,8.4,outer-1.35,9.3,outer-2.75)
   curve(9.1,outer-.95,8.16,outer+.5,6.23,outer+1.65)
   curve(3.75,top-1.3+sad*.6,0,top-1.58,-2.6,top+.25)
   curve(-4.2,top+1.1,-5.3,inner-1.2,-6.45,inner)
   fill('#311632')
   path();upper();stroke('#29132a',.82)
   for(let f=0;f<3;f++){
     const X=5.5-f*1.05,Y=outer-(.62+f*.51)*a
     path();move(X-1.45,Y);curve(X-.4,Y-.35,X+.45,Y-.7,X+1.5-f*.3,Y-2.25+f*.3);curve(X+1.1,Y-.88,X+.77,Y-.08,X+.2,Y+.65);fill('#32142f')
   }
   if(tear>.03){
    c.save();c.globalAlpha=sat(tear*3);const ty=3+tear*9
    wash(3.7,3.17,3.5,1.05,'#bce7ffda');oval(4.25,ty,1.04,1.42,'#6da5d1a1');oval(4.05,ty-.22,.56,.63,'#e7ffffed')
    path();move(4.4,3.23);curve(4,6,4.63,8,4.25,ty);stroke('#defcff9a',.49);c.restore()
   }
   c.restore()
  }
  // Lip line, cupid's bow, parted mouth and teeth.
  c.translate(0,51.14)
  wash(0,.1,11,6.5,'#fbd1b4ff');oval(0,-.37,7.8,3.5,'#ffdbbdb9')
  wash(0,2.15,6.95,2.45,'#b46559a1')
  const w=6.55+smile*1.23-3.03*round,h=open*(2.9+round*1.64)
  const edge=-.42-3.22*smile,mid=.23+.39*smile
  path();move(-w,edge);curve(-w*.54,edge+.02,-2,-2.46-h*.25,0,-1.36-h*.31);curve(2,-2.46-h*.25,w*.54,edge+.02,w,edge)
  curve(w*.43,.52+h*1.25,1.3,1.65+h*.89,0,1.65+h*.89)
  curve(-1.3,1.65+h*.89,-w*.43,.52+h*1.25,-w,edge)
  fill(grad(-1,3.1+h*.85,'#af3547','#c54153','#ef7073','#ab4553'))
  path();move(-w,edge);curve(-w*.47,mid-.4-h*.35,w*.47,mid-.4-h*.35,w,edge);curve(w*.56,mid+.33+h*1.24,-w*.56,mid+.33+h*1.24,-w,edge)
  fill(grad(-.7,h+1.2,'#4b1429','#70213c','#c25165'));stroke('#722133',.3)
  if(open>.15&&round<.55){
   path();move(-w*.72,edge*.63+mid*.38);curve(-w*.29,mid-h*.36,w*.29,mid-h*.36,w*.72,edge*.63+mid*.38)
   curve(w*.39,mid+h*.14,-w*.39,mid+h*.14,-w*.72,edge*.63+mid*.38);fill('#fff9f1')
  }
  oval(-.61,1.08+h*.88,1.4,.26,'#ffccc4b9')
  c.restore()
  const patch=c.getImageData(0,0,area.width,area.height).data
  for(let j=0;j<area.height;j++)tex.data.set(patch.subarray(j*area.width*4,(j+1)*area.width*4),((j+8*density)*sz+13*density)*4)
  return tex
 }
}
