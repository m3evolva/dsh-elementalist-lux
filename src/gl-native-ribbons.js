// RETIRED 2D SCREEN-SPACE RIBBON BATCH (Round 275). Not imported by production;
// only the pure layoutTrailRibbons helper was copied to gl-trail-layout.js.
// WebGL2 ribbon batch for native trail emitters. Each record is a real
// multi-segment strip with source texture/mask, authored UV scroll, colour
// and blend state; no Canvas2D texture readback is involved.
const VS=`#version 300 es
layout(location=0)in vec2 aPos;layout(location=1)in vec2 aUv;layout(location=2)in vec4 aColor;
uniform vec2 uRes;out vec2 vUv;out vec4 vColor;
void main(){vUv=aUv;vColor=aColor;gl_Position=vec4(aPos.x/uRes.x*2.-1.,1.-aPos.y/uRes.y*2.,0.,1.);}`
const FS=`#version 300 es
precision highp float;uniform sampler2D uTex;uniform sampler2D uMask;uniform float uUseMask;in vec2 vUv;in vec4 vColor;out vec4 o;
void main(){vec4 t=texture(uTex,vUv);float m=uUseMask>.5?texture(uMask,vUv).a:1.;float a=t.a*vColor.a*m;o=vec4(t.rgb*vColor.rgb*a,a);}`
function compile(gl,type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s}
function program(gl){const p=gl.createProgram();gl.attachShader(p,compile(gl,gl.VERTEX_SHADER,VS));gl.attachShader(p,compile(gl,gl.FRAGMENT_SHADER,FS));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));return p}
function upload(gl,c){const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,c);return t}
export function createRibbonBatch(gl){
 const p=program(gl),vao=gl.createVertexArray(),buf=gl.createBuffer(),texs=new WeakMap(),owned=new Set(),stride=8
 gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buf);for(const [i,n,o] of [[0,2,0],[1,2,2],[2,4,4]]){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,stride*4,o*4)}gl.bindVertexArray(null)
 const blank=upload(gl,Object.assign(document.createElement('canvas'),{width:1,height:1}));owned.add(blank)
 const texture=c=>{if(c===blank)return blank;let t=texs.get(c);if(!t){t=upload(gl,c);texs.set(c,t);owned.add(t)}return t}
 const uRes=gl.getUniformLocation(p,'uRes'),uTex=gl.getUniformLocation(p,'uTex'),uMask=gl.getUniformLocation(p,'uMask'),uUseMask=gl.getUniformLocation(p,'uUseMask')
 const state={lastStats:{records:0,segments:0,draws:0,masks:0,normal:0,add:0,subtract:0}}
 function draw(items,W,H){
  const list=items||[],g=[];let last=null,lastMask=null,lastBlend=null,draws=0,masks=0,normal=0,add=0,subtract=0,segments=0
  if(!list.length){state.lastStats={records:0,segments:0,draws:0,masks:0,normal:0,add:0,subtract:0};return 0}
  gl.useProgram(p);gl.uniform2f(uRes,W,H);gl.uniform1i(uTex,0);gl.uniform1i(uMask,1);gl.enable(gl.BLEND);gl.disable(gl.DEPTH_TEST);gl.depthMask(false);gl.bindVertexArray(vao);gl.activeTexture(gl.TEXTURE0)
  const flush=()=>{if(!g.length)return;if(lastBlend==='normal')gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);else if(lastBlend==='subtract')gl.blendFunc(gl.ZERO,gl.ONE_MINUS_SRC_COLOR);else gl.blendFunc(gl.ONE,gl.ONE);gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(g),gl.DYNAMIC_DRAW);gl.drawArrays(gl.TRIANGLES,0,g.length/stride);g.length=0;draws++}
  for(const q of list){
   const pts=q.path||[],n=pts.length;if(n<2||!q.width||!q.texture)continue
   const baseColor=q.color||[1,1,1,1],colors=q.colors||null
   if(colors?colors.every(c=>!c||c[3]<=.001):baseColor[3]<=.001)continue
   const mask=q.mask||null,blend=q.blend==='normal'?'normal':q.blend==='subtract'?'subtract':'add'
   if(last!==q.texture||lastMask!==mask||lastBlend!==blend){
    flush();last=q.texture;lastMask=mask;lastBlend=blend
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture(last))
    gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,mask?texture(mask):blank)
    gl.uniform1f(uUseMask,mask?1:0);if(mask)masks++;if(blend==='normal')normal++;else if(blend==='subtract')subtract++;else add++
   }
   const off=q.uvOffset||[0,0],span=q.uvSpan??1,pts2=[]
   for(let i=0;i<n;i++){
    const a=pts[Math.max(0,i-1)],b=pts[Math.min(n-1,i+1)],dx=b.x-a.x,dy=b.y-a.y,l=Math.hypot(dx,dy)||1
    const axis=q.axes?.[i],nx=axis?axis.x:-dy/l,ny=axis?axis.y:dx/l,w=(q.widths?.[i]??q.width)*.5,x=pts[i].x,y=pts[i].y
    let u0=off[0],v0=(q.uvStart??0)+span*i/(n-1)+off[1],u1=off[0]+1,v1=v0
    if(q.uvPairs?.[i])[u0,v0,u1,v1]=q.uvPairs[i]
    pts2.push({lx:x+nx*w,ly:y+ny*w,rx:x-nx*w,ry:y-ny*w,u0,v0,u1,v1,c:colors?.[i]||baseColor})
   }
   const put=(x,y,u,v,c)=>g.push(x,y,u,v,c[0],c[1],c[2],c[3])
   for(let i=0;i<n-1;i++){
    const a=pts2[i],b=pts2[i+1]
    put(a.lx,a.ly,a.u0,a.v0,a.c);put(a.rx,a.ry,a.u1,a.v1,a.c);put(b.lx,b.ly,b.u0,b.v0,b.c)
    put(a.rx,a.ry,a.u1,a.v1,a.c);put(b.rx,b.ry,b.u1,b.v1,b.c);put(b.lx,b.ly,b.u0,b.v0,b.c);segments++
   }
  }
  flush();gl.depthMask(true);gl.activeTexture(gl.TEXTURE0);state.lastStats={records:list.length,segments,draws,masks,normal,add,subtract};return list.length
 }
 return {draw,get stats(){return state.lastStats},destroy(){gl.deleteVertexArray(vao);gl.deleteBuffer(buf);gl.deleteProgram(p);for(const t of owned)gl.deleteTexture(t)}}
}
// Turn compiled native trail particles into short multi-segment ribbons that
// follow each particle's authored velocity from its emission position. Used
// for visible child trails (for example Light W's Trail4) where the parent
// supplies the moving emitter origin in pixel space.
export function layoutTrailRibbons(trails,origin,scale,segments=8){
 return (trails||[]).filter(t=>t.width>.1).map(tr=>{
  const dt=tr.dt??tr.age,lx=tr.location?.[0]||0,ly=tr.location?.[1]||0,vx=tr.velocity?.[0]||0,vy=tr.velocity?.[1]||0
  const sx=origin.x+lx*scale,sy=origin.y-ly*scale,ex=origin.x+(lx+dt*vx)*scale,ey=origin.y-(ly+dt*vy)*scale,path=[]
  for(let i=0;i<=segments;i++){const k=i/segments;path.push({x:sx+(ex-sx)*k,y:sy+(ey-sy)*k})}
  return {kind:'ribbon',name:tr.name,emitter:tr.emitter,texture:tr.texture,mask:tr.mask,path,width:tr.width,color:tr.color,blend:tr.blend,uvOffset:[tr.uvOffset?.[0]||0,tr.uvOffset?.[1]||0],uvSpan:1,age:tr.age,life:tr.life,u:tr.u,viewZ:origin.z??tr.viewZ??0,motionVelocity:tr.motionVelocity||null,length:Math.hypot(ex-sx,ey-sy)}
 })
}
