// RETIRED 2D SCREEN-SPACE BATCH (Round 275). Not imported by production or by
// the GPU harness; retained only for historical A/B/Bash regression comparison.
// Production uses gl-vfx-3d.js (world-space, depth-tested).
// GPU sprite/beam batch for native VFX. Every record carries its blend state;
// the batch flushes on texture, mask or blend changes so draw order is kept.
const VS=`#version 300 es
layout(location=0)in vec2 aPos;layout(location=1)in vec2 aUv;layout(location=2)in vec4 aColor;layout(location=3)in vec2 aMaskUv;
uniform vec2 uRes;out vec2 vUv;out vec2 vMaskUv;out vec4 vColor;void main(){vUv=aUv;vMaskUv=aMaskUv;vColor=aColor;gl_Position=vec4(aPos.x/uRes.x*2.-1.,1.-aPos.y/uRes.y*2.,0.,1.);}`
const FS=`#version 300 es
precision highp float;uniform sampler2D uTex;uniform sampler2D uMask;uniform float uUseMask;uniform sampler2D uPalette;uniform float uUsePalette;uniform float uPaletteRow;in vec2 vUv;in vec2 vMaskUv;in vec4 vColor;out vec4 o;
void main(){vec4 t=texture(uTex,vUv);float m=uUseMask>.5?texture(uMask,vMaskUv).a:1.;float a=t.a*vColor.a*m;vec3 rgb=t.rgb;if(uUsePalette>.5)rgb=texture(uPalette,vec2(clamp(t.a,0.,1.),uPaletteRow)).rgb;o=vec4(rgb*vColor.rgb*a,a);}`
function makeProgram(gl,vs,fs){
 const sh=(t,s)=>{const q=gl.createShader(t);gl.shaderSource(q,s);gl.compileShader(q);if(!gl.getShaderParameter(q,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(q));return q}
 const p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,vs));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,fs));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));return p
}
function uploadTexture(gl,c){
 const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,c);return t
}
export function createSpriteBatch(gl){
  const p=makeProgram(gl,VS,FS),vao=gl.createVertexArray(),buf=gl.createBuffer(),texs=new WeakMap(),owned=new Set(),stride=10
  gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buf);for(const [i,n,o] of [[0,2,0],[1,2,2],[3,2,4],[2,4,6]]){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,stride*4,o*4)}gl.bindVertexArray(null)
 const blank=uploadTexture(gl,Object.assign(document.createElement('canvas'),{width:1,height:1}));owned.add(blank)
 const texture=c=>{if(c===blank)return blank;let t=texs.get(c);if(!t){t=uploadTexture(gl,c);texs.set(c,t);owned.add(t)}return t}
  const uRes=gl.getUniformLocation(p,'uRes'),uTex=gl.getUniformLocation(p,'uTex'),uMask=gl.getUniformLocation(p,'uMask'),uUseMask=gl.getUniformLocation(p,'uUseMask'),uPalette=gl.getUniformLocation(p,'uPalette'),uUsePalette=gl.getUniformLocation(p,'uUsePalette'),uPaletteRow=gl.getUniformLocation(p,'uPaletteRow')
  const api={lastStats:{records:0,draws:0,flushes:0,masks:0,normal:0,add:0,subtract:0}}
 function draw(sprites,W,H){
   const list=sprites||[];if(!list.length){api.lastStats={records:0,draws:0,flushes:0,masks:0,normal:0,add:0,subtract:0};return 0}
   const g=[];let batches=0,masks=0,fAdd=0,fNormal=0,fSubtract=0,drawn=0,last=null,lastMask=null,lastBlend=null,lastPalette=null,lastPaletteRow=0,paletted=0
  gl.useProgram(p);gl.uniform2f(uRes,W,H);gl.uniform1i(uTex,0);gl.uniform1i(uMask,1);gl.uniform1i(uPalette,2);gl.uniform1f(uUsePalette,0);gl.uniform1f(uPaletteRow,0);gl.enable(gl.BLEND);gl.disable(gl.DEPTH_TEST);gl.depthMask(false);gl.bindVertexArray(vao);gl.activeTexture(gl.TEXTURE0)
  const flush=()=>{
   if(!g.length)return
    if(lastBlend==='normal')gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);else if(lastBlend==='subtract')gl.blendFunc(gl.ZERO,gl.ONE_MINUS_SRC_COLOR);else gl.blendFunc(gl.ONE,gl.ONE)
   gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(g),gl.DYNAMIC_DRAW);gl.drawArrays(gl.TRIANGLES,0,g.length/stride);g.length=0;batches++;drawn++
  }
  for(const q of list){
   const c=q.color||[1,1,1,1];if(c[3]<=.001||!q.texture)continue
   const mask=q.mask||null,blend=q.blend==='normal'?'normal':q.blend==='subtract'?'subtract':'add',u=q.uv||[0,0,1,1],mu=q.maskUv||u,palette=q.palette||null,row=q.paletteRow||0
   if(last!==q.texture||lastMask!==mask||lastBlend!==blend||lastPalette!==palette||lastPaletteRow!==row){
    flush();last=q.texture;lastMask=mask;lastBlend=blend;lastPalette=palette;lastPaletteRow=row
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture(last))
    gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,mask?texture(mask):blank)
    gl.uniform1f(uUseMask,mask?1:0);if(mask)masks++;if(blend==='normal')fNormal++;else if(blend==='subtract')fSubtract++;else fAdd++
    gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,palette?texture(palette):blank);gl.uniform1f(uUsePalette,palette?1:0);gl.uniform1f(uPaletteRow,row);if(palette)paletted++
   }
   const co=Math.cos(q.rot||0),si=Math.sin(q.rot||0),x=q.x||0,y=q.y||0,hw=q.w*.5,hh=q.h*.5
   const v=(lx,ly,u0,v0,mu0,mv0)=>{const px=x+lx*co-ly*si,py=y+lx*si+ly*co;g.push(px,py,u0,v0,mu0,mv0,c[0],c[1],c[2],c[3])}
   v(-hw,-hh,u[0],u[1],mu[0],mu[1]);v(hw,-hh,u[2],u[1],mu[2],mu[1]);v(-hw,hh,u[0],u[3],mu[0],mu[3]);v(hw,-hh,u[2],u[1],mu[2],mu[1]);v(hw,hh,u[2],u[3],mu[2],mu[3]);v(-hw,hh,u[0],u[3],mu[0],mu[3])
  }
   flush();gl.depthMask(true);gl.activeTexture(gl.TEXTURE0);api.lastStats={records:list.length,draws:drawn,flushes:batches,masks,normal:fNormal,add:fAdd,subtract:fSubtract,paletted};return list.length
 }
  return {draw,adopt(c,glTexture){texs.set(c,glTexture)},get stats(){return api.lastStats},destroy(){gl.deleteVertexArray(vao);gl.deleteBuffer(buf);gl.deleteProgram(p);for(const t of owned)gl.deleteTexture(t)}}
}
// Real native mesh batch (R_Ring / R_Runes_Ring etc). Attributes are the
// extracted six-float layout xyz,uv,vertexAlpha. One model matrix per draw
// keeps the authored triangle topology for HDR rasterization.
const MVS=`#version 300 es
layout(location=0)in vec3 aP;layout(location=1)in vec2 aUv;layout(location=2)in float aA;uniform vec2 uRes,uC,uS;uniform mat3 uM;uniform vec4 uCell,uMaskCell;out vec2 vUv;out vec2 vMaskUv;out float vA;
void main(){vec3 p=uM*aP;vec2 q=uC+p.xy*uS;vUv=aUv*uCell.xy+uCell.zw;vMaskUv=aUv*uMaskCell.xy+uMaskCell.zw;vA=aA;gl_Position=vec4(q.x/uRes.x*2.-1.,1.-q.y/uRes.y*2.,0.,1.);}`
const MFS=`#version 300 es
precision highp float;uniform sampler2D uTex;uniform sampler2D uMask;uniform float uUseMask;uniform sampler2D uGradient;uniform float uUseGradient;uniform float uGradientRow;uniform vec4 uColor;uniform vec2 uUv;in vec2 vUv;in vec2 vMaskUv;in float vA;out vec4 o;
void main(){vec2 uv=vUv+uUv;vec4 t=texture(uTex,uv);float m=uUseMask>.5?texture(uMask,vMaskUv).a:1.;float a=t.a*vA*uColor.a*m;vec3 rgb=t.rgb;if(uUseGradient>.5){rgb=texture(uGradient,vec2(fract(uv.x),uGradientRow)).rgb;}o=vec4(rgb*uColor.rgb*a,a);}`
export function createMeshBatch(gl){
 const p=makeProgram(gl,MVS,MFS),texs=new WeakMap(),owned=new Set()
 // Only immutable SCB position/UV/alpha arrays reach this batch. Movement,
 // cells, scroll, tint and masks are per-draw uniforms. Keep GL objects
 // local to this batch/context and release them on a form switch.
 const geometry=new Map()
 function bindGeometry(vertices){
  const cached=geometry.get(vertices)
  if(cached){gl.bindVertexArray(cached.vao);return}
  const vao=gl.createVertexArray(),buf=gl.createBuffer()
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER,buf)
  gl.bufferData(gl.ARRAY_BUFFER,vertices instanceof Float32Array?vertices:Float32Array.from(vertices),gl.STATIC_DRAW)
  for(const [i,n,o] of [[0,3,0],[1,2,3],[2,1,5]]){
   gl.enableVertexAttribArray(i)
   gl.vertexAttribPointer(i,n,gl.FLOAT,false,24,o*4)
  }
  geometry.set(vertices,{vao,buf})
 }
 const texture=c=>{let t=texs.get(c);if(!t){t=uploadTexture(gl,c);texs.set(c,t);owned.add(t)}return t}
  const uRes=gl.getUniformLocation(p,'uRes'),uC=gl.getUniformLocation(p,'uC'),uS=gl.getUniformLocation(p,'uS'),uM=gl.getUniformLocation(p,'uM'),uUv=gl.getUniformLocation(p,'uUv'),uCell=gl.getUniformLocation(p,'uCell'),uMaskCell=gl.getUniformLocation(p,'uMaskCell'),uColor=gl.getUniformLocation(p,'uColor'),uTex=gl.getUniformLocation(p,'uTex'),uMask=gl.getUniformLocation(p,'uMask'),uUseMask=gl.getUniformLocation(p,'uUseMask'),uGradient=gl.getUniformLocation(p,'uGradient'),uUseGradient=gl.getUniformLocation(p,'uUseGradient'),uGradientRow=gl.getUniformLocation(p,'uGradientRow')
 const ONE=new Float32Array([1,0,0,0,1,0,0,0,1]),api={lastStats:{records:0,add:0,normal:0}}
  function draw(items,W,H){
  let n=0,normal=0,add=0,subtract=0,masks=0;gl.useProgram(p);gl.uniform2f(uRes,W,H);gl.uniform1i(uTex,0);gl.uniform1i(uMask,1);gl.uniform1i(uGradient,2);gl.uniform1f(uUseMask,0);gl.uniform1f(uUseGradient,0);gl.enable(gl.BLEND);gl.disable(gl.DEPTH_TEST);gl.depthMask(false);gl.activeTexture(gl.TEXTURE0)
  for(const m of items||[]){
   if(!m||!m.vertices?.length||!m.texture)continue
    if(m.blend==='normal'){gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);normal++}else if(m.blend==='subtract'){gl.blendFunc(gl.ZERO,gl.ONE_MINUS_SRC_COLOR);subtract++}else{gl.blendFunc(gl.ONE,gl.ONE);add++}
    bindGeometry(m.vertices);gl.bindTexture(gl.TEXTURE_2D,texture(m.texture))
    if(m.mask){gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,texture(m.mask));gl.uniform1f(uUseMask,1);masks++;gl.activeTexture(gl.TEXTURE0)}else gl.uniform1f(uUseMask,0)
    if(m.gradient){gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,texture(m.gradient));gl.uniform1f(uGradientRow,m.gradientRow??.5);gl.uniform1f(uUseGradient,1);gl.activeTexture(gl.TEXTURE0)}else gl.uniform1f(uUseGradient,0)
   gl.uniform2f(uC,m.x||0,m.y||0);const sc=Array.isArray(m.scale)?m.scale:[m.scale??1,m.scale??1];gl.uniform2f(uS,sc[0],sc[1]);gl.uniformMatrix3fv(uM,false,m.model||ONE)
    const uv=m.uvOffset||[0,0],cell=m.uvCell||[1,1,0,0],mc=m.maskUvCell||[1,1,0,0];gl.uniform2f(uUv,uv[0],uv[1]);gl.uniform4f(uCell,cell[0],cell[1],cell[2],cell[3]);gl.uniform4f(uMaskCell,mc[0],mc[1],mc[2],mc[3]);const c=m.color||[1,1,1,1];gl.uniform4f(uColor,c[0],c[1],c[2],c[3]);gl.drawArrays(gl.TRIANGLES,0,m.vertices.length/6);n++
  }
  gl.activeTexture(gl.TEXTURE0);gl.depthMask(true);api.lastStats={records:n,add,normal,subtract,masks,gradient:items?.filter(m=>m.gradient).length||0};return n
 }
 return {draw,get stats(){return api.lastStats},destroy(){
  for(const {vao,buf} of geometry.values()){gl.deleteVertexArray(vao);gl.deleteBuffer(buf)}
  geometry.clear()
  gl.deleteProgram(p)
  for(const t of owned)gl.deleteTexture(t)
 }}
}
