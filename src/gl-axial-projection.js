// RETIRED 2D AXIAL-PROJECTION BATCH (Round 275). Not imported anywhere; the
// production 3D path no longer projects axis sprites to a 2D screen texture.
// GPU axial projection for the authored "angry" Final Spark variant.
// Reproduces the stable companion's front-facing cross-section strictly in
// WebGL2: both sides of the original beam texture/mask are integrated into one
// circular RGBA texture and cached for the sprite batch. No Canvas2D readback
// or CPU pixel loop is involved.
import {sourceFor} from './effects.js'
const SIZE=256
const VS=`#version 300 es
layout(location=0)in vec2 aPos;out vec2 vP;void main(){vP=aPos;gl_Position=vec4(aPos,0.,1.);}`
const FS=`#version 300 es
precision highp float;precision highp int;
uniform sampler2D uTex;uniform sampler2D uMask;uniform ivec2 uSize;uniform ivec2 uMaskSize;uniform float uUseMask;in vec2 vP;out vec4 o;
vec4 tap(sampler2D t,ivec2 p){if(p.x<0||p.y<0||p.x>=textureSize(t,0).x||p.y>=textureSize(t,0).y)return vec4(0.);return texelFetch(t,p,0);}
vec4 sampleLinear(sampler2D t,ivec2 sz,vec2 uv){vec2 q=uv*(vec2(sz)-vec2(1.));ivec2 p=ivec2(floor(q));vec2 f=fract(q);return mix(mix(tap(t,p),tap(t,p+ivec2(1,0)),f.x),mix(tap(t,p+ivec2(0,1)),tap(t,p+ivec2(1,1)),f.x),f.y);}
void main(){
 vec2 p=vec2(vP.x*2.-1.,1.-vP.y*2.);float r=length(p);if(r>=1.){o=vec4(0.);return;}
 vec3 sum=vec3(0.);bool ok=true;
 for(int side=-1;side<=1;side+=2){
  vec2 uv=vec2(.5+float(side)*r*.5,.38+r*.24+(p.x+p.y)*.14);
  vec2 q=uv*(vec2(uSize)-vec2(1.));ivec2 pi=ivec2(floor(q));
  if(pi.x<0||pi.y<0||pi.x>=uSize.x-1||pi.y>=uSize.y-1){ok=false;break;}
  if(uUseMask>.5){vec2 mq=uv*(vec2(uMaskSize)-vec2(1.));ivec2 mi=ivec2(floor(mq));if(mi.x<0||mi.y<0||mi.x>=uMaskSize.x-1||mi.y>=uMaskSize.y-1){ok=false;break;}}
  vec4 texel=sampleLinear(uTex,uSize,uv);float gain=1.;
  if(uUseMask>.5){vec4 m=sampleLinear(uMask,uMaskSize,uv);gain=max(m.r,max(m.g,m.b))/255.;}
  sum+=texel.rgb*gain;
 }
 if(!ok){o=vec4(0.);return;}
 float peak=max(sum.r,max(sum.g,sum.b));if(!(peak>0.)){o=vec4(0.);return;}
 o=vec4(sum/peak,clamp(peak*.5/255.,0.,1.));
}`
function compile(gl,type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s}
function makeProgram(gl){const p=gl.createProgram();gl.attachShader(p,compile(gl,gl.VERTEX_SHADER,VS));gl.attachShader(p,compile(gl,gl.FRAGMENT_SHADER,FS));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));return p}

export function createAxialProjector(gl){
 const p=makeProgram(gl),vao=gl.createVertexArray(),buf=gl.createBuffer(),fbo=gl.createFramebuffer(),rawCache=new WeakMap(),cache=new WeakMap(),owned=new Set(),rawOwned=new Set()
 gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,-1,1,1,-1,1]),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);gl.bindVertexArray(null)
 const uTex=gl.getUniformLocation(p,'uTex'),uMask=gl.getUniformLocation(p,'uMask'),uSize=gl.getUniformLocation(p,'uSize'),uMaskSize=gl.getUniformLocation(p,'uMaskSize'),uUseMask=gl.getUniformLocation(p,'uUseMask')
 function raw(src){
  let t=rawCache.get(src.tex);if(t)return t
  t=gl.createTexture();rawCache.set(src.tex,t);rawOwned.add(t);gl.bindTexture(gl.TEXTURE_2D,t);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,src.w,src.h,0,gl.RGBA,gl.FLOAT,src.values);return t
 }
 function project(textureCanvas,maskCanvas=null){
  const src=sourceFor(textureCanvas),msk=maskCanvas?sourceFor(maskCanvas):null;if(!src)return null
  let bucket=cache.get(src.tex);if(!bucket){bucket=new Map();cache.set(src.tex,bucket)}
  const keyMask=maskCanvas||null,found=bucket.get(keyMask);if(found)return found
  const rt=raw(src),mt=msk?raw(msk):rt
  const out=gl.createTexture();owned.add(out);gl.bindTexture(gl.TEXTURE_2D,out);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,SIZE,SIZE,0,gl.RGBA,gl.UNSIGNED_BYTE,null);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
  const prevFbo=gl.getParameter(gl.FRAMEBUFFER_BINDING),prevViewport=gl.getParameter(gl.VIEWPORT),prevProgram=gl.getParameter(gl.CURRENT_PROGRAM),prevBlend=gl.isEnabled(gl.BLEND),prevDepth=gl.isEnabled(gl.DEPTH_TEST),prevCull=gl.isEnabled(gl.CULL_FACE),prevDepthMask=gl.getParameter(gl.DEPTH_WRITEMASK)
  gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,out,0);if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Axial projection FBO incomplete');gl.viewport(0,0,SIZE,SIZE);gl.disable(gl.BLEND);gl.disable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);gl.depthMask(false);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT)
  gl.useProgram(p);gl.bindVertexArray(vao);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,rt);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,mt);gl.uniform1i(uTex,0);gl.uniform1i(uMask,1);gl.uniform2i(uSize,src.w,src.h);gl.uniform2i(uMaskSize,msk?.w||1,msk?.h||1);gl.uniform1f(uUseMask,msk?1:0);gl.drawArrays(gl.TRIANGLES,0,6)
  gl.bindVertexArray(null);gl.bindFramebuffer(gl.FRAMEBUFFER,prevFbo);gl.viewport(prevViewport[0],prevViewport[1],prevViewport[2],prevViewport[3]);gl.useProgram(prevProgram);gl.activeTexture(gl.TEXTURE0);gl.depthMask(prevDepthMask);if(prevBlend)gl.enable(gl.BLEND);else gl.disable(gl.BLEND);if(prevDepth)gl.enable(gl.DEPTH_TEST);else gl.disable(gl.DEPTH_TEST);if(prevCull)gl.enable(gl.CULL_FACE);else gl.disable(gl.CULL_FACE)
  const result={key:{label:'axis/'+src.label+'/'+(msk?.label||''),width:SIZE,height:SIZE},texture:out,label:src.label}
  bucket.set(keyMask,result);return result
 }
 return {project,destroy(){gl.deleteVertexArray(vao);gl.deleteBuffer(buf);gl.deleteFramebuffer(fbo);gl.deleteProgram(p);for(const t of rawOwned)gl.deleteTexture(t);for(const t of owned)gl.deleteTexture(t);rawCache.clear?.();cache.clear?.()}}
}
