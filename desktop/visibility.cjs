'use strict'
// R29 minimize Lux while a real external fullscreen application owns the
// foreground monitor. A normal maximized window still has a caption/thick frame
// and must NOT hide her. Inputs come only from local Win32 GetWindowRect/style.
function isExternalFullscreen(observation,self={}){
  if(!observation||observation.ok===false)return {fullscreen:false,reason:'no-observation'}
  const w=observation.window;if(!w||!observation.foreground)return {fullscreen:false,reason:'no-window'}
  const fg=String(observation.foreground);if(fg===String(self.overlayHwnd||'')||fg===String(self.nativeHwnd||''))return {fullscreen:false,reason:'own-window'}
  if(![w.left,w.top,w.right,w.bottom].every(Number.isFinite))return {fullscreen:false,reason:'invalid-rect'}
  const width=w.right-w.left,height=w.bottom-w.top;if(width<160||height<120)return {fullscreen:false,reason:'tiny-window'}
  const style=Number(observation.style)>>>0,caption=0x00c00000,thick=0x00040000
  if((style&caption)===caption||(style&thick)===thick)return {fullscreen:false,reason:'windowed-frame',style}
  const m=observation.monitorOk&&observation.monitor?observation.monitor:{left:0,top:0,right:Number(observation.screen?.width)||0,bottom:Number(observation.screen?.height)||0}
  const mw=m.right-m.left,mh=m.bottom-m.top;if(mw<160||mh<120)return {fullscreen:false,reason:'invalid-monitor'}
  const coverage=(width*height)/(mw*mh),tol=Math.max(12,Math.min(mw,mh)*.012)
  const covered=coverage>=.965&&w.left<=m.left+tol&&w.top<=m.top+tol&&w.right>=m.right-tol&&w.bottom>=m.bottom-tol
  if(!covered)return {fullscreen:false,reason:'not-covering-monitor',coverage:+coverage.toFixed(3),style}
  return {fullscreen:true,reason:'external-fullscreen-app',coverage:+coverage.toFixed(3),style,width,height,monitor:[mw,mh],class:String(observation.class||'').slice(0,80)}
}
module.exports={isExternalFullscreen}
