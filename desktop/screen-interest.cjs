'use strict'
// R34 on-demand active-window attention. Pure helpers only: no capture, no I/O,
// no retained pixels. Windows OCR returns extra spaces between Han glyphs; these
// are presentation artifacts and are removed locally before understanding.
const CJK='\\u3400-\\u9fff\\u3000-\\u303f\\uff00-\\uffef'
function normalizeOcr(raw){
  let s=String(raw||'').replace(/\r\n?/g,'\n').replace(/\u00a0/g,' ').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]+/g,' ')
  s=s.split('\n').map(line=>line.trim().replace(/[ \t]+/g,' ').replace(new RegExp(` (?=[${CJK}])`,'g'),'').replace(new RegExp(`(?<=[${CJK}]) `,'g'),'').trim()).filter(Boolean).join('\n')
  return s.trim()
}
function clipForScreen(text,max=3400){const s=normalizeOcr(text);return s.length>max?s.slice(0,max):s}
function fallbackScreenSummary(text,title=''){
  const t=clipForScreen(text,180).replace(/\n+/g,'，').replace(/[。.!！?？]+$/,'');if(t)return `我看了看${title?`《${String(title).slice(0,36)}》`:'当前窗口'}，上面写着“${t.slice(0,72)}”${t.length>72?'……':''}。`
  return '我看向这个窗口了，不过上面没有我能读出的文字。'
}
function externalWindowObservation(observation,self={}){
  if(!observation||observation.ok===false||!observation.foreground)return null
  const fg=String(observation.foreground);if(fg===String(self.overlayHwnd||'')||fg===String(self.nativeHwnd||''))return null
  const w=observation.window;if(!w||![w.left,w.top,w.right,w.bottom].every(Number.isFinite))return null
  if(w.right-w.left<80||w.bottom-w.top<60)return null
  return {foreground:observation.foreground,title:String(observation.title||'').slice(0,180),class:String(observation.class||'').slice(0,100),window:{left:w.left,top:w.top,right:w.right,bottom:w.bottom},at:Date.now()}
}
function facingForWindow(windowRect,self={}){
  if(!windowRect||!Number.isFinite(self.x)||!Number.isFinite(self.y))return null
  const cx=(windowRect.left+windowRect.right)/2,cy=(windowRect.top+windowRect.bottom)/2,dx=cx-self.x,dy=cy-self.y,d=Math.hypot(dx,dy)
  const yaw=d<1?0:((Math.atan2(dx,dy)*180/Math.PI)%360+360)%360
  return {yawDeg:Number(yaw.toFixed(3)),dx:Number(dx.toFixed(1)),dy:Number(dy.toFixed(1)),distancePx:Number(d.toFixed(1))}
}
function chooseCaptureSource(sources,hwnd,title=''){
  const list=Array.from(sources||[]),id=hwnd===undefined||hwnd===null?'':String(hwnd)
  if(id){const exact=list.find(s=>String(s?.id||'').split(':')[1]===id);if(exact)return exact}
  const t=String(title||'').trim().slice(0,100);if(!t)return null
  return list.find(s=>String(s?.name||'').includes(t.slice(0,24)))||null
}
module.exports={normalizeOcr,clipForScreen,fallbackScreenSummary,externalWindowObservation,facingForWindow,chooseCaptureSource}
