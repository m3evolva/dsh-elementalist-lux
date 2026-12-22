// World-space 3D VFX batches. Production no longer draws screen-projected
// sprites/meshes/ribbons: every pass below shares the scene camera's
// view-projection and the HDR target's depth buffer.
// The raw client uses structured-buffer instances and depth-tested soft
// particles; this module is the WebGL2 3D core that replaces the old 2D
// projected batches. Its quad pass is GPU-instanced; mesh/ribbon passes use
// world-space vertices and the same camera/depth state.
import {Matrix4,Matrix3,Vector3} from 'three'
import {VFX_EMISSIVE_GAIN} from './gl-vfx-lights.js'

function makeProgram(gl,vs,fs){
 const sh=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s}
 const p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,vs));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,fs));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));return p
}
function uploadTexture(gl,c){
 const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,c);return t
}
const blendOf=v=>v==='normal'?'normal':v==='subtract'?'subtract':'add'
function useBlend(gl,b){if(b==='normal')gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);else if(b==='subtract')gl.blendFunc(gl.ZERO,gl.ONE_MINUS_SRC_COLOR);else gl.blendFunc(gl.ONE,gl.ONE)}
// Hard per-fragment depth clipping made the character visibly cut through
// intersecting glow surfaces ("穿模"). Without the client's soft-particle
// depth fade, the safe state is the stable companion's ordering: keep the
// world-space projection but do not let the VFX pass clip the model depth.
function use3DState(gl){gl.enable(gl.BLEND);gl.disable(gl.DEPTH_TEST);gl.depthMask(false)}

// -------------------------------------------------------------------------
// Camera-aware unprojection helpers. "viewZ" is camera-space depth (world
// units, positive toward the portrait camera because the projection uses
// z_ndc=-.25*z_view). Records without a viewZ fall back to their old z value
// converted from pixels to world units; records from the raw compiler carry
// the anchor view depth explicitly.
// -------------------------------------------------------------------------
export function createVfx3DBatch(gl){
 let view=null,inv=new Matrix4(),invRot=new Matrix3()
 const tmpV=new Vector3(),tmpW=new Vector3()
 function setView(vp,camera){
  if(!vp||!camera)return
  view={vp:new Float32Array(vp.elements||vp),camera};inv.copy(camera.view||new Matrix4()).invert();invRot.setFromMatrix4(inv)
 }
 function depthOf(r){
  const c=view.camera
  if(Number.isFinite(r?.viewZ))return r.viewZ
  if(Number.isFinite(r?.z))return r.z/Math.max(1e-5,c.scale)
  return 0
 }
 function unproject(px,py,zView,out){
  const c=view.camera
  tmpV.set((px-c.cx)/c.scale,(c.baseY-py)/c.scale,zView)
  return (out||new Vector3()).copy(tmpV).applyMatrix4(inv)
 }
 function dir3(x,y,z,out){return (out||new Vector3()).set(x,y,z).applyMatrix3(invRot)}
 function rot3(m,x,y,z){return [m[0]*x+m[3]*y+m[6]*z,m[1]*x+m[4]*y+m[7]*z,m[2]*x+m[5]*y+m[8]*z]}
 const texCache=c=>{let t=texs.get(c);if(!t){t=uploadTexture(gl,c);texs.set(c,t);owned.add(t)}return t}
 const texs=new WeakMap(),owned=new Set()

 // -----------------------------------------------------------------------
 // Camera/receiver-facing 3D quads, GPU-instanced. Each instance supplies
 // its world center and world-space right/down half-axes, so arbitrary raw
 // Euler-rotated quads and billboards go through the same 3D vertex path.
 // -----------------------------------------------------------------------
 const QVS=`#version 300 es
 precision highp float;
 layout(location=0) in vec2 aCorner;
 layout(location=1) in vec3 aCenter;
 layout(location=2) in vec3 aRight;
 layout(location=3) in vec3 aDown;
 layout(location=4) in vec4 aColor;
 layout(location=5) in vec4 aUvRect;
 layout(location=6) in vec4 aMaskRect;
 uniform mat4 uViewProj;uniform float uEmissiveGain;
 out vec2 vUv;out vec2 vMaskUv;out vec4 vColor;
 void main(){
  vec3 world=aCenter+aRight*aCorner.x+aDown*aCorner.y;
  gl_Position=uViewProj*vec4(world,1.);
  vec2 t=aCorner*.5+.5;
  vUv=mix(aUvRect.xy,aUvRect.zw,t);
  vMaskUv=mix(aMaskRect.xy,aMaskRect.zw,t);
  vColor=aColor;
 }`
 const QFS=`#version 300 es
 precision highp float;
 uniform float uEmissiveGain;uniform sampler2D uTex;uniform sampler2D uMask;uniform float uUseMask;uniform sampler2D uPalette;uniform float uUsePalette;uniform float uPaletteRow;
 in vec2 vUv;in vec2 vMaskUv;in vec4 vColor;out vec4 o;
 void main(){vec4 t=texture(uTex,vUv);float m=uUseMask>.5?texture(uMask,vMaskUv).a:1.;float a=t.a*vColor.a*m;vec3 rgb;if(uUsePalette>.5)rgb=texture(uPalette,vec2(clamp(t.a,0.,1.),uPaletteRow)).rgb*vColor.rgb;else{rgb=vColor.rgb*max(t.r,max(t.g,t.b));}o=vec4(rgb*(a*uEmissiveGain),clamp(a*uEmissiveGain,0.,1.));}`
 const qp=makeProgram(gl,QVS,QFS),qLoc={view:gl.getUniformLocation(qp,'uViewProj'),gain:gl.getUniformLocation(qp,'uEmissiveGain'),tex:gl.getUniformLocation(qp,'uTex'),mask:gl.getUniformLocation(qp,'uMask'),useMask:gl.getUniformLocation(qp,'uUseMask'),palette:gl.getUniformLocation(qp,'uPalette'),usePalette:gl.getUniformLocation(qp,'uUsePalette'),row:gl.getUniformLocation(qp,'uPaletteRow')}
 const qVao=gl.createVertexArray(),qBase=gl.createBuffer(),qInst=gl.createBuffer()
 gl.bindVertexArray(qVao);gl.bindBuffer(gl.ARRAY_BUFFER,qBase);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,-1,1,1,-1,1]),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0)
 gl.bindBuffer(gl.ARRAY_BUFFER,qInst);const QSTRIDE=21*4
 for(const [i,n,off] of [[1,3,0],[2,3,3],[3,3,6],[4,4,9],[5,4,13],[6,4,17]]){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,QSTRIDE,off*4);gl.vertexAttribDivisor(i,1)}
 gl.bindVertexArray(null)
 let qData=new Float32Array(256*21),qStats={records:0,draws:0,flushes:0,masks:0,normal:0,add:0,subtract:0,paletted:0}
 const qBlank=uploadTexture(gl,Object.assign(document.createElement('canvas'),{width:1,height:1}));owned.add(qBlank)
 function qFlush(state,count){
  if(!count)return
  gl.useProgram(qp);gl.uniformMatrix4fv(qLoc.view,false,view.vp);gl.uniform1f(qLoc.gain,VFX_EMISSIVE_GAIN);gl.uniform1i(qLoc.tex,0);gl.uniform1i(qLoc.mask,1);gl.uniform1i(qLoc.palette,2);gl.uniform1f(qLoc.useMask,state.mask?1:0);gl.uniform1f(qLoc.usePalette,state.palette?1:0);gl.uniform1f(qLoc.row,state.row)
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texCache(state.texture));gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,state.mask?texCache(state.mask):qBlank);gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,state.palette?texCache(state.palette):qBlank)
  useBlend(gl,state.blend);gl.bindVertexArray(qVao);gl.bindBuffer(gl.ARRAY_BUFFER,qInst);gl.bufferData(gl.ARRAY_BUFFER,qData.subarray(0,count*21),gl.DYNAMIC_DRAW);gl.drawArraysInstanced(gl.TRIANGLES,0,6,count);qStats.draws++;gl.bindVertexArray(null);gl.activeTexture(gl.TEXTURE0)
 }
 const right=new Vector3(),down=new Vector3(),center=new Vector3(),quads={setView,get stats(){return qStats},draw(list){
  if(!view)return 0
  qStats={records:0,draws:0,flushes:0,masks:0,normal:0,add:0,subtract:0,paletted:0}
  const previousDepthFunc=gl.getParameter(gl.DEPTH_FUNC)
  use3DState(gl);let count=0,state=null,kept=0
  const newState=()=>({texture:null,mask:null,blend:null,palette:null,row:0})
  const equals=(s,q)=>s.texture===q.texture&&s.mask===q.mask&&s.blend===q.blend&&s.palette===q.palette&&s.row===q.row
  const flush=()=>{if(count&&state){qFlush(state,count);qStats.records+=count;count=0}}
  for(const q of list||[]){
   const c=q.color||[1,1,1,1];if(c[3]<=.001||!q.texture)continue
   const b=blendOf(q.blend),palette=q.palette||null,row=q.paletteRow||0,st={texture:q.texture,mask:q.mask||null,blend:b,palette,row}
   if(!state||!equals(state,st)){flush();state=st;if(!state.initialized){state.initialized=true;if(b==='normal')qStats.normal++;else if(b==='subtract')qStats.subtract++;else qStats.add++;if(state.mask)qStats.masks++;if(palette)qStats.paletted++;qStats.flushes++}}
   const z=depthOf(q),rot=q.rot||0,zv=view.camera.scale,ww=q.w/zv,hh=q.h/zv
   center.copy(unproject(q.x||0,q.y||0,z,center))
   if(q.orientation3){
    const m=q.orientation3,rw=ww*.5,dw=-hh*.5
    const rx=rot3(m,rw,0,0),dy=rot3(m,0,dw,0)
    right.set(rx[0],rx[1],rx[2]);down.set(dy[0],dy[1],dy[2])
   }else{
    const co=Math.cos(rot),si=Math.sin(rot)
    dir3(co,-si,0,right).multiplyScalar(ww*.5)
    dir3(-si,-co,0,down).multiplyScalar(hh*.5)
   }
   if(count>=qData.length/21)qData=new Float32Array(qData.length*2)
   let o=count*21;qData[o++]=center.x;qData[o++]=center.y;qData[o++]=center.z;qData[o++]=right.x;qData[o++]=right.y;qData[o++]=right.z;qData[o++]=down.x;qData[o++]=down.y;qData[o++]=down.z
   qData[o++]=c[0];qData[o++]=c[1];qData[o++]=c[2];qData[o++]=c[3]
   const uv=q.uv||[0,0,1,1],mu=q.maskUv||uv
   qData[o++]=uv[0];qData[o++]=uv[1];qData[o++]=uv[2];qData[o++]=uv[3];qData[o++]=mu[0];qData[o++]=mu[1];qData[o++]=mu[2];qData[o++]=mu[3]
   count++;kept++
  }
  flush();qStats.records=kept;gl.depthMask(true);gl.depthFunc(previousDepthFunc);gl.activeTexture(gl.TEXTURE0);return kept
 },destroy(){gl.deleteVertexArray(qVao);gl.deleteBuffer(qBase);gl.deleteBuffer(qInst);gl.deleteProgram(qp)}}

 // ---------------------------------------------------------------------------
 // Real 3D mesh geometry: raw xyz/uv/alpha tuples transformed by the world
 // anchor, 3x3 particle rotation and per-axis scale, then projected by the
 // same scene view-projection as the character. No screen-space preprojection.
 // ---------------------------------------------------------------------------
 const MVS=`#version 300 es
 precision highp float;layout(location=0) in vec3 aP;layout(location=1) in vec2 aUv;layout(location=2) in float aA;uniform mat4 uViewProj;uniform float uEmissiveGain;uniform vec3 uCenter,uScale;uniform mat3 uM;uniform vec4 uCell,uMaskCell;out vec2 vUv;out vec2 vMaskUv;out float vA;
 void main(){vec3 world=uCenter+uM*(aP*uScale);gl_Position=uViewProj*vec4(world,1.);vUv=aUv*uCell.xy+uCell.zw;vMaskUv=aUv*uMaskCell.xy+uMaskCell.zw;vA=aA;}`
 const MFS=`#version 300 es
 precision highp float;uniform float uEmissiveGain;uniform sampler2D uTex;uniform sampler2D uMask;uniform float uUseMask;uniform sampler2D uGradient;uniform float uUseGradient;uniform float uGradientRow;uniform vec4 uColor;uniform vec2 uUv;in vec2 vUv;in vec2 vMaskUv;in float vA;out vec4 o;
 void main(){vec2 uv=vUv+uUv;vec4 t=texture(uTex,uv);float m=uUseMask>.5?texture(uMask,vMaskUv).a:1.;float a=t.a*vA*uColor.a*m;vec3 rgb;if(uUseGradient>.5)rgb=texture(uGradient,vec2(fract(uv.x),uGradientRow)).rgb*uColor.rgb;else rgb=uColor.rgb*max(t.r,max(t.g,t.b));o=vec4(rgb*(a*uEmissiveGain),clamp(a*uEmissiveGain,0.,1.));}`
 const mp=makeProgram(gl,MVS,MFS),mLoc={view:gl.getUniformLocation(mp,'uViewProj'),gain:gl.getUniformLocation(mp,'uEmissiveGain'),center:gl.getUniformLocation(mp,'uCenter'),scale:gl.getUniformLocation(mp,'uScale'),model:gl.getUniformLocation(mp,'uM'),uv:gl.getUniformLocation(mp,'uUv'),cell:gl.getUniformLocation(mp,'uCell'),maskCell:gl.getUniformLocation(mp,'uMaskCell'),color:gl.getUniformLocation(mp,'uColor'),tex:gl.getUniformLocation(mp,'uTex'),mask:gl.getUniformLocation(mp,'uMask'),useMask:gl.getUniformLocation(mp,'uUseMask'),gradient:gl.getUniformLocation(mp,'uGradient'),useGradient:gl.getUniformLocation(mp,'uUseGradient'),row:gl.getUniformLocation(mp,'uGradientRow')}
 const mGeom=new Map(),mOne=new Float32Array([1,0,0,0,1,0,0,0,1]);let mStats={records:0,add:0,normal:0,subtract:0,masks:0,gradient:0}
 function mBind(vertices){let c=mGeom.get(vertices);if(c)return c;const vao=gl.createVertexArray(),buf=gl.createBuffer();gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,vertices instanceof Float32Array?vertices:Float32Array.from(vertices),gl.STATIC_DRAW);for(const [i,n,o] of [[0,3,0],[1,2,3],[2,1,5]]){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,24,o*4)}gl.bindVertexArray(null);c={vao,buf};mGeom.set(vertices,c);return c}
 const meshes={setView,get stats(){return mStats},draw(items){
  if(!view)return 0
  const previousDepthFunc=gl.getParameter(gl.DEPTH_FUNC)
  use3DState(gl);gl.useProgram(mp);gl.uniformMatrix4fv(mLoc.view,false,view.vp);gl.uniform1f(mLoc.gain,VFX_EMISSIVE_GAIN);gl.uniform1i(mLoc.tex,0);gl.uniform1i(mLoc.mask,1);gl.uniform1i(mLoc.gradient,2);gl.uniform2f(mLoc.uv,0,0);gl.uniform4f(mLoc.cell,1,1,0,0);gl.uniform4f(mLoc.maskCell,1,1,0,0);gl.uniform1f(mLoc.useMask,0);gl.uniform1f(mLoc.useGradient,0);gl.activeTexture(gl.TEXTURE0)
  let n=0,normal=0,add=0,subtract=0,masks=0,gradient=0
  for(const m of items||[]){
   if(!m||!m.vertices?.length||!m.texture)continue
   const b=blendOf(m.blend);useBlend(gl,b);if(b==='normal')normal++;else if(b==='subtract')subtract++;else add++
   const g=mBind(m.vertices);gl.bindVertexArray(g.vao);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texCache(m.texture))
   if(m.mask){gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,texCache(m.mask));gl.uniform1f(mLoc.useMask,1);masks++;gl.activeTexture(gl.TEXTURE0)}else gl.uniform1f(mLoc.useMask,0)
   if(m.gradient){gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,texCache(m.gradient));gl.uniform1f(mLoc.row,m.gradientRow??.5);gl.uniform1f(mLoc.useGradient,1);gradient++;gl.activeTexture(gl.TEXTURE0)}else gl.uniform1f(mLoc.useGradient,0)
   center.copy(unproject(m.x||0,m.y||0,depthOf(m),center));gl.uniform3f(mLoc.center,center.x,center.y,center.z);gl.uniformMatrix3fv(mLoc.model,false,m.model||mOne)
   const ms=Array.isArray(m.scale)?m.scale:[m.scale??1,m.scale??1,m.scale??1],cs=1/view.camera.scale;gl.uniform3f(mLoc.scale,ms[0]*cs,ms[1]*cs,(ms[2]??ms[1])*cs)
   const uv=m.uvOffset||[0,0],cell=m.uvCell||[1,1,0,0],mc=m.maskUvCell||[1,1,0,0],c=m.color||[1,1,1,1]
   gl.uniform2f(mLoc.uv,uv[0],uv[1]);gl.uniform4f(mLoc.cell,cell[0],cell[1],cell[2],cell[3]);gl.uniform4f(mLoc.maskCell,mc[0],mc[1],mc[2],mc[3]);gl.uniform4f(mLoc.color,c[0],c[1],c[2],c[3]);gl.drawArrays(gl.TRIANGLES,0,m.vertices.length/6);n++
  }
  gl.bindVertexArray(null);gl.activeTexture(gl.TEXTURE0);gl.depthMask(true);gl.depthFunc(previousDepthFunc);mStats={records:n,add,normal,subtract,masks,gradient};return n
 },destroy(){for(const g of mGeom.values()){gl.deleteVertexArray(g.vao);gl.deleteBuffer(g.buf)}mGeom.clear();gl.deleteProgram(mp)}}

 // ---------------------------------------------------------------------------
 // Depth-tested 3D ribbon strips. Path points are unprojected to world at the
 // record view depth; width offsets follow the authored screen axis in the
 // view plane. Camera-facing ribbon orientation is the existing authored
 // trail approximation, but vertices and depth now live in the 3D scene.
 // ---------------------------------------------------------------------------
 const RVS=`#version 300 es
 precision highp float;layout(location=0) in vec3 aPos;layout(location=1) in vec2 aUv;layout(location=2) in vec4 aColor;uniform mat4 uViewProj;out vec2 vUv;out vec4 vColor;void main(){vUv=aUv;vColor=aColor;gl_Position=uViewProj*vec4(aPos,1.);}`
 const RFS=`#version 300 es
 precision highp float;uniform sampler2D uTex;uniform sampler2D uMask;uniform float uUseMask;uniform float uEmissiveGain;in vec2 vUv;in vec4 vColor;out vec4 o;void main(){vec4 t=texture(uTex,vUv);float m=uUseMask>.5?texture(uMask,vUv).a:1.;float a=t.a*vColor.a*m;o=vec4(vColor.rgb*max(t.r,max(t.g,t.b))*(a*uEmissiveGain),clamp(a*uEmissiveGain,0.,1.));}`
 const rp=makeProgram(gl,RVS,RFS),rLoc={view:gl.getUniformLocation(rp,'uViewProj'),gain:gl.getUniformLocation(rp,'uEmissiveGain'),tex:gl.getUniformLocation(rp,'uTex'),mask:gl.getUniformLocation(rp,'uMask'),useMask:gl.getUniformLocation(rp,'uUseMask')}
 const rVao=gl.createVertexArray(),rBuf=gl.createBuffer();gl.bindVertexArray(rVao);gl.bindBuffer(gl.ARRAY_BUFFER,rBuf);for(const [i,n,o] of [[0,3,0],[1,2,3],[2,4,5]]){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,9*4,o*4)}gl.bindVertexArray(null)
 let rStats={records:0,segments:0,draws:0,masks:0,normal:0,add:0,subtract:0}
 const ribbons={setView,get stats(){return rStats},draw(items){
  if(!view)return 0
  const previousDepthFunc=gl.getParameter(gl.DEPTH_FUNC)
  const vertexData=[]
  use3DState(gl);gl.useProgram(rp);gl.uniformMatrix4fv(rLoc.view,false,view.vp);gl.uniform1f(rLoc.gain,VFX_EMISSIVE_GAIN);gl.uniform1i(rLoc.tex,0);gl.uniform1i(rLoc.mask,1);gl.activeTexture(gl.TEXTURE0)
  let count=0,state=null,kept=0,segments=0,masks=0,normal=0,add=0,subtract=0,draws=0
  const flush=()=>{if(!count)return;gl.useProgram(rp);gl.uniformMatrix4fv(rLoc.view,false,view.vp);gl.uniform1f(rLoc.gain,VFX_EMISSIVE_GAIN);gl.bindVertexArray(rVao);gl.bindBuffer(gl.ARRAY_BUFFER,rBuf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertexData),gl.DYNAMIC_DRAW);gl.drawArrays(gl.TRIANGLES,0,count);gl.bindVertexArray(null);draws++;count=0;vertexData.length=0}
  for(const q of items||[]){
   const pts=q.path||[],n=pts.length;if(n<2||!q.width||!q.texture)continue
   const col=q.color||[1,1,1,1],cols=q.colors||null;if(cols?cols.every(c=>!c||c[3]<=.001):col[3]<=.001)continue
   const b=blendOf(q.blend),mask=q.mask||null
   if(!state||state.texture!==q.texture||state.mask!==mask||state.blend!==b){flush();state={texture:q.texture,mask,blend:b};gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texCache(q.texture));gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,mask?texCache(mask):qBlank);gl.uniform1f(rLoc.useMask,mask?1:0);useBlend(gl,b);if(mask)masks++;if(b==='normal')normal++;else if(b==='subtract')subtract++;else add++}
   const off=q.uvOffset||[0,0],span=q.uvSpan??1,z=depthOf(q),S=view.camera.scale,lp=[],rp=[],uvp=[]
   for(let i=0;i<n;i++){
    const a=pts[Math.max(0,i-1)],b=pts[Math.min(n-1,i+1)],dx=b.x-a.x,dy=b.y-a.y,l=Math.hypot(dx,dy)||1,axis=q.axes?.[i],nx=axis?axis.x:-dy/l,ny=axis?axis.y:dx/l,w=(q.widths?.[i]??q.width)*.5,x=pts[i].x,y=pts[i].y
    let u0=off[0],v0=(q.uvStart??0)+span*i/(n-1)+off[1],u1=off[0]+1,v1=v0;if(q.uvPairs?.[i])[u0,v0,u1,v1]=q.uvPairs[i]
    center.copy(unproject(x+nx*w,y+ny*w,z,center));lp.push([center.x,center.y,center.z]);center.copy(unproject(x-nx*w,y-ny*w,z,center));rp.push([center.x,center.y,center.z]);uvp.push([u0,v0,u1,v1])
   }
   const put=(v,u,vv,c)=>{vertexData.push(v[0],v[1],v[2],u,vv,c[0],c[1],c[2],c[3]);count++}
   for(let i=0;i<n-1;i++){
    const c0=cols?.[i]||col,c1=cols?.[i+1]||col,u0=uvp[i],u1=uvp[i+1],L0=lp[i],R0=rp[i],L1=lp[i+1],R1=rp[i+1]
    put(L0,u0[0],u0[1],c0);put(R0,u0[2],u0[3],c0);put(L1,u1[0],u1[1],c1)
    put(R0,u0[2],u0[3],c0);put(R1,u1[2],u1[3],c1);put(L1,u1[0],u1[1],c1);segments++
   }
   kept++
  }
  flush();gl.depthMask(true);gl.depthFunc(previousDepthFunc);gl.activeTexture(gl.TEXTURE0);rStats={records:kept,segments,draws,masks,normal,add,subtract};return kept
 },destroy(){gl.deleteVertexArray(rVao);gl.deleteBuffer(rBuf);gl.deleteProgram(rp)}}

 const all=[quads,meshes,ribbons]
 return {setView,quads,meshes,ribbons,destroy(){for(const b of all)b.destroy();for(const t of owned)gl.deleteTexture(t);owned.clear()}}
}
