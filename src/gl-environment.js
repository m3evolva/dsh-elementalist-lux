// Desktop colors are display-referred RGB averages, not sensor lux.
// The calibrated diffuse textures already contain painted lighting.
const bound=(v,lo,hi)=>Math.min(hi,Math.max(lo,v))
export function environmentLight(value){
 const live=Array.isArray(value?.color)&&value.color.length===3&&value.color.every(Number.isFinite)
 const color=live?value.color.map(x=>bound(x,0,1)):[.5,.5,.5]
 const level=.2126*color[0]+.7152*color[1]+.0722*color[2]
 const axis=x=>live&&Number.isFinite(x)?bound(x,-1,1):0
 const dx=axis(value?.horizontal),dy=axis(value?.vertical)
 // Keep the painted hue dominant even against a saturated background.
 // rgb is a relative channel tint around 1; level carries overall brightness.
 const intensity=1.24+.46*(level-.5)
 const rgb=color.map(c=>intensity*(1+.20*(c-level)))
 const x=-.36+.78*dx,y=.59+.46*dy,z=.74,n=Math.hypot(x,y,z)
 return {source:live?'desktop':'studio',level,color,horizontal:dx,vertical:dy,rgb,key:[x/n,y/n,z/n]}
}

// Interpolate on application time. Animation clips may loop, restart, or seek.
export function createEnvironmentFollower(){
 let goal=null,current=null,last=0,dirty=false
 return {
  target(sample){
   goal=environmentLight(sample)
   if(!current)current=environmentLight(null)
   dirty=true
  },
  next(ms){
   if(!dirty)return undefined
   const a=1-Math.exp(-bound(ms-last,0,120)/360)
   last=ms
   let distance=0
   const mix=(v,t)=>{distance=Math.max(distance,Math.abs(t-v));return v+(t-v)*a}
   current.color=current.color.map((v,i)=>mix(v,goal.color[i]))
   current.horizontal=mix(current.horizontal,goal.horizontal)
   current.vertical=mix(current.vertical,goal.vertical)
   if(distance<.002){
    dirty=false
    current=goal
    return goal.source==='studio'?null:goal
   }
   // Recompute every derived field on the intermediate sample. The raw view
   // accepts the same display-referred tuple, while callers inspecting the
   // follower must not see the previous goal's rgb/key/level while it fades.
   return environmentLight(current)
  }
 }
}

// Map the painted base into the HDR buffer before adding local RGB light.
// The inverse of the final exponential resolve avoids tonemapping the
// already display-referred albedo twice. A soft shoulder reserves highlights.
export const STUDIO_GLSL=`
uniform int uLightCount;
uniform vec3 uLightPos[4];
uniform vec3 uLightColor[4];
uniform float uLightRadius[4];
uniform vec3 uStudioKey;
uniform vec3 uAmbient;
uniform float uInverseExposure;
vec3 studioRadiance(vec3 albedo, vec3 N, vec3 viewPosition){
 vec3 energy=vec3(0.);
 for(int i=0;i<4;i++){
  if(i>=uLightCount)break;
  vec3 L=uLightPos[i]-viewPosition;
  float dist=max(length(L),1e-5),x=dist/max(uLightRadius[i],1e-4);
  float win=clamp(1.-x*x*x*x,0.,1.);
  energy+=uLightColor[i]*max(dot(N,L/dist),0.)*win*win;
 }
 float sky=.5+.5*N.y;
 float key=max(0.,dot(N,uStudioKey));
 float edge=1.-abs(N.z);
 vec3 fill=mix(vec3(.81,.795,.80),vec3(.90,.925,.96),sky);
 vec3 light=fill+vec3(1.05,1.,.91)*(.225*key)+vec3(.055,.070,.09)*edge*edge;
 vec3 base=max(vec3(0.),albedo*uAmbient*light);
 vec3 high=max(vec3(0.),base-.76);
 vec3 display=min(base,vec3(.76))+.225*high/(high+.225);
 vec3 baseHDR=-log(1.-display);
 // Keep bright spell peaks chromatic. Compress all three channels by the
 // same scalar as any channel approaches the available HDR headroom.
 vec3 added=albedo*energy;
 vec3 ratio=added/(max(vec3(.05),3.80-baseHDR)*uInverseExposure);
 float peak=max(max(ratio.r,ratio.g),ratio.b);
 if(peak>.5)added*=(1.-.25/peak)/peak;
 return baseHDR*uInverseExposure+added;
}`

