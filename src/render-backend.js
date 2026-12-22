// Stable boundary between the Electron UI and renderer implementations.
// Round 57 wraps the existing WebGL2 renderer behind this contract first.
// OpenGL and Vulkan (and a future validated D3D12/DXR path) must implement
// the same contract as independent backends; none of them is claimed yet.
import {mountCharacterPreview} from './gl-character-view.js'

export const RENDER_BACKEND_API=1
export const RENDER_BACKENDS=Object.freeze({
 webgl2:{id:'webgl2',label:'WebGL2 / ANGLE',implemented:true,rayTracing:false,realtimeUpscaling:true},
 opengl:{id:'opengl',label:'OpenGL',implemented:false,rayTracing:false,realtimeUpscaling:false},
 vulkan:{id:'vulkan',label:'Vulkan',implemented:false,rayTracing:false,realtimeUpscaling:false},
 d3d12:{id:'d3d12',label:'D3D12 / DXR',implemented:false,rayTracing:false,realtimeUpscaling:false}
})

class WebGL2Backend {
 constructor(raw,request){
  this.id='webgl2';this.apiVersion=RENDER_BACKEND_API;this.raw=raw;this.request=request
  this.kind='webgl2'
 }
 get clips(){return this.raw.clips}
 duration(name){return this.raw.duration(name)}
 play(name,options={}){return this.raw.play(name,options)}
 renderFrame(name,t,fx=false,useRim=true,useDistort=true,usePersistent=true,clock=t,action='',turn=0,angry=false){
  return this.raw.renderFrame(name,t,fx,useRim,useDistort,usePersistent,clock,action,turn,angry)
}
 // Diagnostic and testing surface. UI code must use adapterInfo(), not .gl.
 get diagnostics(){return {fxCalls:this.raw.fxCalls,lastFx:this.raw.lastFx,lastDistortion:this.raw.lastDistortion,spriteStats:this.raw.spriteStats,meshStats:this.raw.meshStats,ribbonStats:this.raw.ribbonStats}}
 // Compatibility for the standalone GPU shell's existing diagnostics only.
 get gl(){return this.raw.gl}
 get hdr(){return this.raw.hdr}
 get fxCalls(){return this.raw.fxCalls}
 get lastFx(){return this.raw.lastFx}
 get lastAction(){return this.raw.lastAction}
 get lastGrips(){return this.raw.lastGrips}
 get expression(){return this.raw.expression}
 setEnvironmentLight(value){this.raw.setEnvironmentLight(value)}
 getEnvironmentLight(){return this.raw.getEnvironmentLight()}
 setIdleGaze(x,y){return this.raw.setIdleGaze?.(x,y)||this.raw.getIdleGaze?.()||{x:0,y:0}}
 getIdleGaze(){return this.raw.getIdleGaze?.()||{x:0,y:0}}
 setIdleSwayEnabled(v){return this.raw.setIdleSwayEnabled?.(!!v)}
 getIdleSwayEnabled(){return this.raw.getIdleSwayEnabled?.()??true}
 setSpeechMouth(v){return this.raw.setSpeechMouth?.(v)??0}
 getSpeechMouth(){return this.raw.getSpeechMouth?.()??0}
 get localPose(){return this.raw.localPose}
 get worldPose(){return this.raw.worldPose}
 get lastPersistent(){return this.raw.lastPersistent}
 get lastPersistentFrame(){return this.raw.lastPersistentFrame}
 adapterInfo(){
  const gl=this.raw.gl,ext=gl.getExtension('WEBGL_debug_renderer_info')
  return {backend:'webgl2',renderer:String(ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)),vendor:String(ext?gl.getParameter(ext.UNMASKED_VENDOR_WEBGL):gl.getParameter(gl.VENDOR)),version:String(gl.getParameter(gl.VERSION)),glError:gl.getError(),contextLost:gl.isContextLost(),contextRecovery:'automatic',validationScope:['NVIDIA','AMD'],hdr:true,hdrFormat:this.raw.hdr?.format||'unknown',rayTracing:false,realtimeUpscaling:this.raw.upscaling,upscaler:this.raw.upscaling?'realtime-lanczos2-spatial':'off',animationCount:this.raw.clips.length,animations:this.raw.clips.slice(),internalWidth:this.raw.width,internalHeight:this.raw.height,outputWidth:this.raw.outputWidth,outputHeight:this.raw.outputHeight}
 }
 get capabilities(){return Object.freeze({backend:'webgl2',hdr:true,rayTracing:false,realtimeUpscaling:true,upscaler:'realtime-lanczos2-spatial',contextRecovery:'automatic',validationScope:Object.freeze(['NVIDIA','AMD']),gpuRaster:true,animationCount:this.raw.clips.length,animations:Object.freeze(this.raw.clips.slice())})}
 destroy(){try{this.raw.destroy()}catch{}}
}

// The only accepted arguments here are data/canvas plus a generic preference
// hint. No WebGL object escapes this module to the UI. Adding OpenGL/Vulkan
// means registering an independent implementation here, not branching the UI.
export async function createRenderBackend(request){
 const id=request?.backend||'webgl2'
 if(id!=='webgl2')throw Error('Renderer backend not implemented: '+id)
 const raw=await mountCharacterPreview(request.canvas,request.arrayBuffer,request.image,request.form||'Light',{powerPreference:request.powerPreference||'default',renderScale:request.renderScale||1})
 return new WebGL2Backend(raw,request)
}
