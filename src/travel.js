// Native run tiers. `stride` is the screen travel (in portrait widths) needed
// to advance one full clip cycle while a planted toe stays fixed on the
// desktop. It is solved from the actual skinned toe tracks at side-on travel
// yaw, not guessed from cadence: during a contact interval Δu, a toe moves
// Δx pixels while the clip advances, so stride = -Δx/(Δu×size). The 240-step
// projection measured slow .7675 (mean of .780/.755), base .7795
// (.786/.773), haste 2.7095 (2.711/2.708), and Homeguard_IN push-off .786
// (.745/.827). Haste is deliberately a much longer airborne stride.
// Homeguard's loop has no ground contacts in the game clip (airborne glide),
// so its loop uses a travel unit chosen for a smooth float when drag speed is
// high; the final grounded push-off in Homeguard_IN still uses its measured
// .786 travel so the take-off foot does not slide.
export const GAITS={
 run_slow:{duration:.8666666746,stride:.7675,rate:.44},
 run_base:{duration:.8666666746,stride:.7795,rate:.55},
 run_haste:{duration:1.1333333254,stride:2.7095,rate:1.30},
 run_homeguard:{duration:4.6333332062,stride:3.2,rate:Infinity},
 run_homeguard_in:{duration:.9666666389,stride:.786,rate:Infinity}
}
// Choose the authored gait from actual screen speed in portrait-widths/s.
// Small hysteresis avoids flicker between tiers while dragging. Homeguard_IN
// is an entry state: gaitForSpeed always returns the loop name.
export function gaitForSpeed(speed,size,current=null){
 if(!Number.isFinite(speed)||!Number.isFinite(size)||size<=0)return 'run_base'
 const v=Math.max(0,speed)/size,home=current==='run_homeguard'||current==='run_homeguard_in'
 const margin=.018
 if(home){if(v>=GAITS.run_haste.rate-margin*2)return 'run_homeguard';current='run_haste'}
 if(v<GAITS.run_slow.rate-(current==='run_slow'?margin:0))return 'run_slow'
 if(v<GAITS.run_base.rate-(current==='run_base'?margin:0))return 'run_base'
 if(v<GAITS.run_haste.rate-(current==='run_haste'?margin:0))return 'run_haste'
 return 'run_homeguard'
}
function pickGait(distance,duration,size){
 const gait=gaitForSpeed(distance/(duration/1000),size)
 // Planned desktop trips top out at Run_Haste; the faster Homeguard tier is
 // reserved for high-speed manual dragging, where its authored IN→loop pair
 // is driven by the same distance-based phase clock.
 return gait==='run_homeguard'?'run_haste':gait
}
// A trip uses one work area in logical pixels. The clip phase is advanced by
// actual screen distance, never wall-clock time: one full cycle corresponds
// to exactly GAITS[gait].stride×size moved pixels. A dropped/slow frame thus
// cannot carry the feet ahead of the window or past its destination.
export function planWalk({x,left,right,size},direction=0,random=Math.random){
 if(![x,left,right,size].every(Number.isFinite)||size<=0||right<=left)return null
 const free=[x-left,right-x],minimum=Math.min(size*.38,(right-left)*.3)
 if(!direction)direction=free[0]<minimum?1:free[1]<minimum?-1:random()<.5?-1:1
 const room=free[direction===1?1:0]
 if(room<4)return null
 const span=Math.min(room,size*(.57+random()*.98))
 const end=Math.round(Math.max(left,Math.min(right,x+span*direction)))
 const distance=Math.abs(end-x),duration=1000*(.4+distance/(size*.59))
 const gait=pickGait(distance,duration,size)
 return {x,end,direction,duration,size,gait,speed:distance/(duration/1000)}
}
export function walkStep(plan,ms,period){
 const u=Math.max(0,Math.min(1,ms/plan.duration)),lead=.14
 const ramp=v=>v*v/(2*lead*(1-lead))
 const progress=u<lead?ramp(u):u>1-lead?1-ramp(1-u):(u-lead/2)/(1-lead)
 const x=Math.round(plan.x+(plan.end-plan.x)*progress)
 const gait=GAITS[plan.gait]||GAITS.run_base
 const distance=Math.abs(x-plan.x),cycles=distance/(plan.size*gait.stride)
 const k=Math.min(1,u/lead,(1-u)/lead)
 return {x,time:(plan.gait?gait.duration:period)*cycles,cycles,distance,turn:plan.direction*k*k*(3-2*k),done:u>=1}
}

// Walk in two dimensions to a point on the desktop. The ordinary idle walk
// stays on one horizontal line; this one is used for approaching a desktop
// file icon. The same ease curve and run cadence are used, so the body turns
// toward the destination and the feet keep pace with the travel distance.
export function planApproach(area,target){
 const {x,y,left,right,top,bottom,size}=area||{}
 if(![x,y,left,right,top,bottom,size].every(Number.isFinite)||size<=0||right<left||bottom<top)return null
 if(!target||![target.x,target.y].every(Number.isFinite))return null
 const endX=Math.round(Math.max(left,Math.min(right,target.x)))
 const endY=Math.round(Math.max(top-size*.34,Math.min(bottom+size*.08,target.y)))
 const dx=endX-x,dy=endY-y,distance=Math.hypot(dx,dy)
 if(distance<4)return {kind:'approach',x,y,endX,endY,direction:0,duration:0,distance,size}
 const duration=1000*(.4+distance/(size*.72)),gait=pickGait(distance,duration,size)
 return {kind:'approach',x,y,endX,endY,direction:dx<0?-1:1,duration,distance,size,gait,speed:distance/(duration/1000)}
}
export function approachStep(plan,ms,period){
 if(!(plan.duration>0))return {x:plan.endX??plan.x,y:plan.endY??plan.y,time:0,turn:0,done:true}
 const u=Math.max(0,Math.min(1,ms/plan.duration)),lead=.14
 const ramp=v=>v*v/(2*lead*(1-lead))
 const progress=u<lead?ramp(u):u>1-lead?1-ramp(1-u):(u-lead/2)/(1-lead)
 const x=Math.round(plan.x+(plan.endX-plan.x)*progress)
 const y=Math.round(plan.y+(plan.endY-plan.y)*progress)
 const gait=GAITS[plan.gait]||GAITS.run_base
 const distance=Math.hypot(x-plan.x,y-plan.y),cycles=distance/(plan.size*gait.stride)
 const k=Math.min(1,u/lead,(1-u)/lead)
 return {x,y,time:(plan.gait?gait.duration:period)*cycles,cycles,distance,turn:plan.direction*k*k*(3-2*k),done:u>=1}
}

// Pick a window position that puts Lux beside a desktop icon, not on top of
// it. Bounds allow the transparent padding above her head to leave the work
// area so top-row icons can still be viewed at eye level. If there is room on
// the right she stands to the right of the icon and faces it on arrival.
export function spotBeside(icon,area,gap=10){
 if(!icon||![icon.x,icon.y,icon.width,icon.height].every(Number.isFinite)||icon.width<=0||icon.height<=0)return null
 const {x,left,right,top,bottom,size}=area||{}
 if(![x,left,right,top,bottom,size].every(Number.isFinite)||size<=0)return null
 const body={left:size*149/650,right:size*484/650,top:size*203/650,bottom:size*604/650}
 const workRight=right+size,workBottom=bottom+size
 const desiredY=icon.y+icon.height/2-(body.top+body.bottom)/2
 const y=Math.round(Math.max(top-body.top,Math.min(workBottom-body.bottom,desiredY)))
 const rightX=Math.round(icon.x+icon.width+gap-body.left)
 const leftX=Math.round(icon.x-gap-body.right)
 const fitsR=rightX>=left&&rightX<=right,fitsL=leftX>=left&&leftX<=right
 let nextX
 if(fitsR&&fitsL)nextX=Math.abs(rightX-x)<=Math.abs(leftX-x)?rightX:leftX
 else if(fitsR)nextX=rightX
 else if(fitsL)nextX=leftX
 else nextX=Math.abs(rightX-x)<=Math.abs(leftX-x)?rightX:leftX
 return {x:Math.round(Math.max(left,Math.min(right,nextX))),y}
}
