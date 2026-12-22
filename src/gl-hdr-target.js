// HDR accumulation target + display resolve for the rewrite.
// RGBA16F keeps additive energy above 1 until all native contributions of a
// frame are accumulated; the resolve pass then maps premultiplied HDR RGBA to
// the transparent LDR WebGL canvas.
const VS=`#version 300 es
out vec2 vUv;void main(){vec2 p=vec2(float(gl_VertexID&1),float((gl_VertexID>>1)&1));if(gl_VertexID==3)p=vec2(0.,1.);else if(gl_VertexID==4)p=vec2(1.,1.);vUv=p;gl_Position=vec4(p*2.-1.,0.,1.);}`
const FS=`#version 300 es
precision highp float;uniform sampler2D uTex;uniform sampler2D uField;uniform float uExposure,uUseDistort,uUpscale;in vec2 vUv;out vec4 o;
float wLanczos(float x){float a=abs(x);if(a<1e-5)return 1.;if(a>=2.)return 0.;const float PI=3.14159265359;return (sin(PI*x)/(PI*x))*(sin(PI*x*.5)/(PI*x*.5));}
void main(){
 vec2 uv=vUv;if(uUseDistort>.5){vec2 d=texture(uField,uv).rg;uv=clamp(uv+d,vec2(.001),vec2(.999));}
 vec4 c;
 if(uUpscale>.5){
  vec2 sz=vec2(textureSize(uTex,0));vec2 at=uv*sz-.5;vec2 base=floor(at)+.5;vec4 acc=vec4(0.);float sum=0.;
  for(int y=-1;y<=2;y++)for(int x=-1;x<=2;x++){
   vec2 q=base+vec2(float(x),float(y));float w=wLanczos(q.x-at.x)*wLanczos(q.y-at.y);
   vec2 ts=clamp(q,vec2(.5),sz-.5)/sz;acc+=texture(uTex,ts)*w;sum+=w;
  }
  c=acc/max(sum,1e-5);
 }else c=texture(uTex,uv);
 float alpha=clamp(c.a,0.,1.);vec3 straight=c.rgb/max(c.a,1e-5);vec3 m=vec3(1.)-exp(-straight*uExposure);o=vec4(m*alpha,alpha);
}`
export function createHdrTarget(gl,W,H){
 const hasFloat=gl.getExtension('EXT_color_buffer_float')
 const sh=(t,s)=>{const q=gl.createShader(t);gl.shaderSource(q,s);gl.compileShader(q);if(!gl.getShaderParameter(q,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(q));return q},p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,VS));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,FS));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p))
 const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);const internal=hasFloat?gl.RGBA16F:gl.RGBA8,type=hasFloat?gl.HALF_FLOAT:gl.UNSIGNED_BYTE;gl.texImage2D(gl.TEXTURE_2D,0,internal,W,H,0,gl.RGBA,type,null);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
 const fbo=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);const depth=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,depth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,W,H);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);const status=gl.checkFramebufferStatus(gl.FRAMEBUFFER);if(status!==gl.FRAMEBUFFER_COMPLETE){gl.bindFramebuffer(gl.FRAMEBUFFER,null);throw Error('HDR FBO '+status)}
 gl.bindFramebuffer(gl.FRAMEBUFFER,null);const vao=gl.createVertexArray(),loc=gl.getUniformLocation(p,'uExposure'),fieldLoc=gl.getUniformLocation(p,'uField'),useLoc=gl.getUniformLocation(p,'uUseDistort'),upLoc=gl.getUniformLocation(p,'uUpscale'),texLoc=gl.getUniformLocation(p,'uTex')
  return {fbo,tex,hasFloat,format:hasFloat?'RGBA16F':'RGBA8',bindForRender(){gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.viewport(0,0,W,H)},resolve(exposure=1,fieldTex=null){gl.bindFramebuffer(gl.FRAMEBUFFER,null);const outW=gl.drawingBufferWidth,outH=gl.drawingBufferHeight;gl.viewport(0,0,outW,outH);gl.colorMask(true,true,true,true);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);gl.disable(gl.BLEND);gl.disable(gl.DEPTH_TEST);gl.useProgram(p);gl.uniform1f(loc,exposure);gl.uniform1f(upLoc,outW!==W||outH!==H?1:0);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tex);gl.uniform1i(texLoc,0);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,fieldTex||tex);gl.uniform1i(fieldLoc,1);gl.uniform1f(useLoc,fieldTex?1:0);gl.bindVertexArray(vao);gl.drawArrays(gl.TRIANGLES,0,6);gl.bindVertexArray(null);gl.activeTexture(gl.TEXTURE0)},destroy(){gl.deleteFramebuffer(fbo);gl.deleteTexture(tex);gl.deleteRenderbuffer(depth);gl.deleteProgram(p);gl.deleteVertexArray(vao)}}
}
