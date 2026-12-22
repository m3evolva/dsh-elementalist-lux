// HDR refraction vector-field target for native Z_distort emitters.
// Each source is rasterized from its original texture/colour curve into an
// RGBA16F field (RG signed UV displacement, A mask coverage). The resolve pass
// samples the scene texture through that field; the source itself is never
// composited as smoke.
const VS=`#version 300 es
layout(location=0)in vec2 aPos;layout(location=1)in vec2 aUv;layout(location=2)in vec4 aColor;
uniform vec2 uRes;out vec2 vUv;out vec4 vColor;
void main(){vUv=aUv;vColor=aColor;gl_Position=vec4(aPos.x/uRes.x*2.-1.,1.-aPos.y/uRes.y*2.,0.,1.);}`
const FS=`#version 300 es
precision highp float;
uniform sampler2D uTex;uniform float uStrength,uPhase;in vec2 vUv;in vec4 vColor;out vec4 o;
void main(){
 float m=texture(uTex,vUv).a*vColor.a;
 if(m<=.0001)discard;
 vec2 q=vUv-.5;float r=length(q)*2.;
 float fall=exp(-r*r*2.5)*smoothstep(1.02,.18,r);
 vec2 dir=q/max(r,.001);
 float a=uPhase*3.2+(vUv.y*4.+vUv.x)*6.28318;
 vec2 flow=vec2(-sin(a),cos(a));
 vec2 d=(dir*.72+flow*.28)*fall*m*uStrength;
 o=vec4(d,0.,m);
}`
function makeProgram(gl){
 const sh=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s}
 const p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,VS));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,FS));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));return p
}
function upload(gl,c){const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,c);return t}
export function createDistortionField(gl,W,H){
 const hasFloat=!!gl.getExtension('EXT_color_buffer_float');if(!hasFloat)throw Error('distortion field requires EXT_color_buffer_float')
 const program=makeProgram(gl),vao=gl.createVertexArray(),buf=gl.createBuffer(),texs=new WeakMap(),owned=new Set(),stride=8
 gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buf);for(const [i,n,o] of [[0,2,0],[1,2,2],[2,4,4]]){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,stride*4,o*4)}gl.bindVertexArray(null)
 const texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA16F,W,H,0,gl.RGBA,gl.HALF_FLOAT,null);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
 const fbo=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);const status=gl.checkFramebufferStatus(gl.FRAMEBUFFER);gl.bindFramebuffer(gl.FRAMEBUFFER,null);if(status!==gl.FRAMEBUFFER_COMPLETE)throw Error('distortion FBO '+status)
 const U=n=>gl.getUniformLocation(program,n),uRes=U('uRes'),uTex=U('uTex'),uStrength=U('uStrength'),uPhase=U('uPhase')
 const texFor=c=>{let t=texs.get(c);if(!t){t=upload(gl,c);texs.set(c,t);owned.add(t)}return t}
 const state={lastStats:{records:0,draws:0,nonzeroWeights:0}}
 function render(items,phase=0){
  gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.viewport(0,0,W,H);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);gl.disable(gl.DEPTH_TEST);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);gl.depthMask(false)
  let n=0;const used=items||[]
  if(used.length){
   gl.useProgram(program);gl.uniform2f(uRes,W,H);gl.uniform1i(uTex,0);gl.uniform1f(uPhase,phase);gl.bindVertexArray(vao);gl.activeTexture(gl.TEXTURE0)
   for(const q of used){
    if(!q?.texture||!q.w||!q.h)continue
    const c=q.color||[1,1,1,1],tex=Math.cos(q.rot||0),sin=Math.sin(q.rot||0),hw=q.w*.5,hh=q.h*.5,x=q.x||0,y=q.y||0,uv=q.uv||[0,0,1,1],g=[]
    const v=(lx,ly,u,vv)=>{const px=x+lx*tex-ly*sin,py=y+lx*sin+ly*tex;g.push(px,py,u,vv,c[0],c[1],c[2],c[3])}
    v(-hw,-hh,uv[0],uv[1]);v(hw,-hh,uv[2],uv[1]);v(-hw,hh,uv[0],uv[3]);v(hw,-hh,uv[2],uv[1]);v(hw,hh,uv[2],uv[3]);v(-hw,hh,uv[0],uv[3])
    gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(g),gl.DYNAMIC_DRAW);gl.bindTexture(gl.TEXTURE_2D,texFor(q.texture));gl.uniform1f(uStrength,q.strength??.018);gl.drawArrays(gl.TRIANGLES,0,6);n++
   }
  }
  gl.depthMask(true);gl.bindFramebuffer(gl.FRAMEBUFFER,null);state.lastStats={records:used.length,draws:n,nonzeroWeights:used.filter(q=>q.color&&q.color[3]>.001).length};return n
 }
 function read(){const a=new Float32Array(W*H*4);gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.readPixels(0,0,W,H,gl.RGBA,gl.FLOAT,a);gl.bindFramebuffer(gl.FRAMEBUFFER,null);return a}
 return {fbo,texture,hasFloat,format:'RGBA16F',render,read,get stats(){return state.lastStats},destroy(){gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.deleteFramebuffer(fbo);gl.deleteTexture(texture);gl.deleteVertexArray(vao);gl.deleteBuffer(buf);gl.deleteProgram(program);for(const t of owned)gl.deleteTexture(t)}}
}
