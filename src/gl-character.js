import {STUDIO_GLSL} from './gl-environment.js'
// WebGL2 skinned-character core for the 1.2.1 rewrite.
// The compact GLB supplies POSITION, TEXCOORD_0, JOINTS_0 and WEIGHTS_0.
// Bone world*inverseBind matrices are uploaded as a float RGBA texture so all
// joints fit without uniform-vector limits.
export const CHARACTER_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec2 aUv;
layout(location=2) in vec4 aJoints;
layout(location=3) in vec4 aWeights;
layout(location=4) in vec3 aNormal;
layout(location=5) in vec3 aExprClosed;
layout(location=6) in vec3 aExprMouth;
layout(location=7) in vec3 aExprSmile;
uniform sampler2D uBones;
uniform mat4 uViewProj;
uniform mat3 uViewRot;
uniform vec2 uGhostShift;
uniform float uExprClosed;
uniform float uExprMouth;
uniform float uExprSmile;
out vec2 vUv;
out vec3 vNormal;
out vec3 vViewPos;
mat4 bone(float i){int x=int(i+.5);return mat4(texelFetch(uBones,ivec2(x*4,0),0),texelFetch(uBones,ivec2(x*4+1,0),0),texelFetch(uBones,ivec2(x*4+2,0),0),texelFetch(uBones,ivec2(x*4+3,0),0));}
void main(){mat4 m=bone(aJoints.x)*aWeights.x+bone(aJoints.y)*aWeights.y+bone(aJoints.z)*aWeights.z+bone(aJoints.w)*aWeights.w;vec3 localPos=aPos+uExprClosed*aExprClosed+uExprMouth*aExprMouth+uExprSmile*aExprSmile;vec4 modelPos=m*vec4(localPos,1.);gl_Position=uViewProj*modelPos;gl_Position.xy+=uGhostShift*gl_Position.w;vUv=aUv;vNormal=uViewRot*(mat3(m)*aNormal);vViewPos=uViewRot*modelPos.xyz;}`
export const CHARACTER_FS = `#version 300 es
precision highp float;
uniform sampler2D uAlbedo;
uniform sampler2D uRimTex;
uniform vec4 uTint;
uniform vec4 uRimColor;
uniform vec2 uRimOffset;
uniform vec2 uRimScale;
uniform sampler2D uRimTexA;
uniform sampler2D uRimTexB;
uniform sampler2D uRimTexC;
uniform sampler2D uRimTexD;
uniform vec4 uRimColorA;
uniform vec4 uRimColorB;
uniform vec4 uRimColorC;
uniform vec4 uRimColorD;
uniform vec2 uRimOffsetA;
uniform vec2 uRimOffsetB;
uniform vec2 uRimOffsetC;
uniform vec2 uRimOffsetD;
uniform vec2 uRimScaleA;
uniform vec2 uRimScaleB;
uniform vec2 uRimScaleC;
uniform vec2 uRimScaleD;
uniform float uRimBlendA;
uniform float uRimBlendB;
uniform float uRimBlendC;
uniform float uRimBlendD;
uniform float uRimBlend;
uniform int uRimExtraCount;
uniform int uRimMask;
// Material selection and texture masking are independent bitfields.
uniform int uRimMasked;
uniform sampler2D uRimMaskTex,uRimMaskTexA,uRimMaskTexB,uRimMaskTexC,uRimMaskTexD;
uniform vec4 uRimMaskCell,uRimMaskCellA,uRimMaskCellB,uRimMaskCellC,uRimMaskCellD;
uniform float uAlphaCutoff;
uniform float uRimStrength;
uniform sampler2D uGhostTex;
uniform float uGhostMix;
uniform float uGhostAlpha;
${STUDIO_GLSL}
uniform float uGhostClip;
uniform float uGroundY;
uniform vec2 uResolution;
uniform vec4 uGhostRect;
 in vec2 vUv;in vec3 vNormal;in vec3 vViewPos;out vec4 fragColor;
vec4 rimSample(sampler2D tex,vec2 uv,vec4 col,sampler2D maskTex,vec4 cell,int bit){
 // Raw unlit skin-targeted emitter: authored texture × authored colour/alpha.
 // No constructed light, normal-based rim weight, ambient or specular term.
 vec4 rt=texture(tex,uv);
 float mask=(uRimMasked&bit)!=0?texture(maskTex,vUv*cell.xy+cell.zw).a:1.;
 float sa=clamp(rt.a*col.a*mask,0.,1.);
 return vec4(col.rgb*rt.rgb*sa,sa);
}
vec4 rimLayer(vec4 dst,vec4 src,float rawBlend){
 // Raw Alpha(1)/PremultipliedAlpha(5) are source-over on our premultiplied
 // target; raw Add/AlphaAdd(0/4) adds the premultiplied source directly.
 if((rawBlend>0.5&&rawBlend<1.5)||rawBlend>4.5){
  return vec4(src.rgb+dst.rgb*(1.-src.a),src.a+dst.a*(1.-src.a));
 }
 return vec4(dst.rgb+src.rgb,min(1.,dst.a+src.a));
}
void main(){
 if(uGhostMix>.5){
  if(uGhostClip>.5&&gl_FragCoord.y<uGroundY)discard;
  vec2 guv=clamp((gl_FragCoord.xy-uGhostRect.xy)/max(uGhostRect.zw,vec2(1.)),vec2(0.),vec2(.999));
  vec3 g=texture(uGhostTex,guv).rgb;
  fragColor=vec4(g*uGhostAlpha,uGhostAlpha);return;
 }
 vec4 c=texture(uAlbedo,vUv)*uTint;if(c.a<uAlphaCutoff)discard;
 vec3 n=normalize(vNormal+vec3(0.,0.,1e-7));
 vec4 outc=vec4(studioRadiance(c.rgb,n,vViewPos)*c.a,c.a);
 if(uRimStrength>.0001&&(uRimMask&1)!=0){
  outc=rimLayer(outc,rimSample(uRimTex,vUv*uRimScale+uRimOffset,uRimColor,uRimMaskTex,uRimMaskCell,1),uRimBlend);
 }
 if((uRimMask&2)!=0){
  outc=rimLayer(outc,rimSample(uRimTexA,vUv*uRimScaleA+uRimOffsetA,uRimColorA,uRimMaskTexA,uRimMaskCellA,2),uRimBlendA);
 }
 if((uRimMask&4)!=0)outc=rimLayer(outc,rimSample(uRimTexB,vUv*uRimScaleB+uRimOffsetB,uRimColorB,uRimMaskTexB,uRimMaskCellB,4),uRimBlendB);
 if((uRimMask&8)!=0)outc=rimLayer(outc,rimSample(uRimTexC,vUv*uRimScaleC+uRimOffsetC,uRimColorC,uRimMaskTexC,uRimMaskCellC,8),uRimBlendC);
 if((uRimMask&16)!=0)outc=rimLayer(outc,rimSample(uRimTexD,vUv*uRimScaleD+uRimOffsetD,uRimColorD,uRimMaskTexD,uRimMaskCellD,16),uRimBlendD);
 fragColor=outc;
}`
// View-space point lights compiled from active original VFX glow emitters.
// Ambient and studio key are shared by the character and handheld props.
const lightLocations=new WeakMap()
export function setCharacterLighting(gl,p,{ambient=[1,1,1],lights=[],environment=null,exposure=1}={}){
 let loc=lightLocations.get(p)
 if(!loc){
  const uniform=name=>gl.getUniformLocation(p,name)
  loc={key:uniform('uStudioKey'),inverseExposure:uniform('uInverseExposure'),ambient:uniform('uAmbient'),count:uniform('uLightCount'),slots:[]}
  for(let i=0;i<4;i++)loc.slots.push({
   pos:uniform('uLightPos['+i+']'),color:uniform('uLightColor['+i+']'),radius:uniform('uLightRadius['+i+']')
  })
  lightLocations.set(p,loc)
 }
 gl.useProgram(p)
 const key=environment?.key||[0,0,1],rgb=environment?.rgb||[1,1,1]
 gl.uniform3f(loc.ambient,ambient[0]*rgb[0],ambient[1]*rgb[1],ambient[2]*rgb[2])
 gl.uniform3f(loc.key,key[0],key[1],key[2])
 gl.uniform1f(loc.inverseExposure,1/exposure)
 const n=Math.min(4,lights.length)
 gl.uniform1i(loc.count,n)
 for(let i=0;i<n;i++){
  const l=lights[i],lp=l.pos||[l.x,l.y,l.z],u=loc.slots[i]
  gl.uniform3f(u.pos,lp[0],lp[1],lp[2])
  gl.uniform3f(u.color,l.color[0],l.color[1],l.color[2])
  gl.uniform1f(u.radius,l.radius)
 }
}
export function createCharacterProgram(gl){
 const compile=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s}
 const p=gl.createProgram();gl.attachShader(p,compile(gl.VERTEX_SHADER,CHARACTER_VS));gl.attachShader(p,compile(gl.FRAGMENT_SHADER,CHARACTER_FS));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));return p
}
// Upload rigid + skinned meshes with the fixed layout above. JOINTS arrive as
// float indices from the JS unpacker; indices stay element-array backed so a
// skinned model is a single drawElements call rather than CPU triangles.
export function createCharacterMesh(gl,{positions,uvs,joints,weights,normals,indices,expression=null}){
 if(!gl||!positions?.length||!indices?.length||!uvs||!joints||!weights||!normals)throw Error('incomplete character mesh')
 const vao=gl.createVertexArray(),buffers=[];gl.bindVertexArray(vao)
 const attr=(location,data,size)=>{const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);gl.enableVertexAttribArray(location);gl.vertexAttribPointer(location,size,gl.FLOAT,false,0,0);buffers.push(b)}
 attr(0,positions,3);attr(1,uvs,2);attr(2,joints,4);attr(3,weights,4);attr(4,normals,3)
 if(expression){attr(5,expression.closed,3);attr(6,expression.mouth,3);attr(7,expression.smile,3)}
 const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);buffers.push(ib)
 gl.bindVertexArray(null)
 return {vao,count:indices.length,indexType:indices instanceof Uint32Array?gl.UNSIGNED_INT:gl.UNSIGNED_SHORT,draw(){gl.bindVertexArray(vao);gl.drawElements(gl.TRIANGLES,this.count,this.indexType,0)},destroy(){gl.deleteVertexArray(vao);for(const b of buffers)gl.deleteBuffer(b)}}
}
// Bone palette lives in RGBA32F texels (four texels per 4x4 matrix). Columns
// are written in column-major order, matching GLSL mat4(vec4,vec4,...).
export function createBonePalette(gl,capacity=256){
 const data=new Float32Array(capacity*16),tex=gl.createTexture()
 gl.bindTexture(gl.TEXTURE_2D,tex);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
 let uploaded=false
 return {tex,capacity,update(matrices,count){if(matrices.length>data.length)throw Error('bone palette overflow');data.set(matrices);gl.bindTexture(gl.TEXTURE_2D,tex);if(!uploaded){gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,capacity*4,1,0,gl.RGBA,gl.FLOAT,data);uploaded=true}else gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,capacity*4,1,gl.RGBA,gl.FLOAT,data);this.count=count??matrices.length/16},destroy(){gl.deleteTexture(tex)}}
}
