'use strict'
// R28 curiosity: turn everyday desktop context into a gaze direction.
// Inputs are local, read-only measurements from LuxWindowAgent "observe":
// screen cursor, foreground window rect/title/class and screen metrics.
// No screenshot, audio, keystrokes or clipboard is observed here.
function norm(deg){const x=Number(deg);return Number.isFinite(x)?((x%360)+360)%360:0}
function angleDelta(a,b){return ((a-b+540)%360)-180}
function yawForScreenVector(dx,dy){return norm(Math.atan2(dx,dy)*180/Math.PI)}
function chooseCuriousTarget({observation,self,stageWidthDip=1088,displayScale=1,cycle=0,last=null}={}){
  if(!observation||!self||!Number.isFinite(self.x)||!Number.isFinite(self.y))return null
  const scale=Number(displayScale)||1,shield=Math.max(72*scale,Number(self.width)||0)*.135
  const candidates=[]
  if(observation.cursorOk&&Number.isFinite(observation.cursorX)&&Number.isFinite(observation.cursorY)){
    const dx=observation.cursorX-self.x,dy=observation.cursorY-self.y,d=Math.hypot(dx,dy)
    if(d>shield)candidates.push({kind:'cursor',label:'pointer',dx,dy,distance:d,priority:0})
  }
  const w=observation.window,own=(observation.foreground&&(observation.foreground===self.overlayHwnd||observation.foreground===self.nativeHwnd))
  if(!own&&w&&Number.isFinite(w.left)&&Number.isFinite(w.top)&&Number.isFinite(w.right)&&Number.isFinite(w.bottom)&&w.right-w.left>=40&&w.bottom-w.top>=30){
    const dx=(w.left+w.right)/2-self.x,dy=(w.top+w.bottom)/2-self.y,d=Math.hypot(dx,dy)
    if(d>24*scale)candidates.push({kind:'window',label:String(observation.title||'window').trim().slice(0,80),dx,dy,distance:d,priority:1})
  }
  // Pointer wins when it is somewhere meaningful on screen. If she is being
  // hovered/touched or no external window is distinguishable, attend to the
  // brighter/threatening direction of the screen itself via a varied edge.
  let p=candidates.find(x=>x.kind==='cursor')||candidates.find(x=>x.kind==='window')
  if(!p){
    const edges=[{yaw:90,label:'right side of screen'},{yaw:270,label:'left side of screen'},{yaw:180,label:'screen behind'},{yaw:55,label:'far right of screen'}]
    let i=Math.abs(Number(cycle)||0)%edges.length
    if(last&&typeof last.yawDeg==='number'&&Math.abs(angleDelta(edges[i].yaw,last.yawDeg))<10)i=(i+1)%edges.length
    p={kind:'screen',...edges[i],dx:Math.sin(edges[i].yaw*Math.PI/180),dy:Math.cos(edges[i].yaw*Math.PI/180),distance:Infinity,priority:2}
  }
  const yawDeg=p.kind==='screen'?norm(p.yaw):yawForScreenVector(p.dx,p.dy)
  const previousGap=last&&typeof last.yawDeg==='number'?Math.abs(angleDelta(yawDeg,last.yawDeg)):Infinity
  return {kind:p.kind,reason:'curious-'+p.kind,yawDeg,label:p.label,dx:p.dx,dy:p.dy,distance:Number.isFinite(p.distance)?p.distance:null,hold:previousGap<6,previousGapDeg:Number.isFinite(previousGap)?previousGap:null}
}
module.exports={chooseCuriousTarget,yawForScreenVector,angleDelta,norm}
