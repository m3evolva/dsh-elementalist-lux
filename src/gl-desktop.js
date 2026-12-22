// Production-facing WebGL2 shell entry. The independent desktop window owns
// the transparent surface; all character/effect pixels come from the GPU path.
import {unpack} from './model-meta.js'
import {createRenderBackend} from './render-backend.js'

let canvas=document.querySelector('#lux-gpu')
const FORMS=['Light','Magma','Dark','Nature','Fire','Mystic','Storm','Water','Ice','Air']
const ACTIONS={q:'Spell1',w:'Spell2',e:'Spell3',r:'Spell4',d:'Dance'}
const renderScale=Math.max(.33,Math.min(1,Number(new URLSearchParams(location.search).get('scale'))||1))
let preview=null,form='Light',ticket=0,stop=null,returnTimer=0,busy=false
let recoveryTimer=0,loadRetries=0
function onContextLost(event){
 event.preventDefault();if(event.currentTarget!==canvas||recoveryTimer)return
 cancelReturn();stop?.();stop=null;preview=null;window.__gpuShell.ready=false;window.__gpuShell.loading=true;window.__gpuShell.error='context lost';busy=false;loadRetries=0
 recoveryTimer=setTimeout(()=>{recoveryTimer=0;const next=canvas.cloneNode(false);next.addEventListener('webglcontextlost',onContextLost);canvas.replaceWith(next);canvas=next;load(form)},350)
}
canvas.addEventListener('webglcontextlost',onContextLost)

function idle(){
 clearTimeout(returnTimer);stop?.();stop=null
 if(preview)stop=preview.play('Idle1',{loop:true,fx:true})
}
function cancelReturn(){clearTimeout(returnTimer);returnTimer=0}
function playOneShot(clip){
 if(!preview)return false
 cancelReturn();stop?.();stop=null
 const total=preview.duration(clip)
 stop=preview.play(clip,{loop:false,fx:true})
 returnTimer=setTimeout(()=>{if(preview&&!busy)idle()},total*1000+130)
 return true
}
async function load(next=form){
 if(!FORMS.includes(next))return false
 const token=++ticket;cancelReturn();stop?.();stop=null;busy=true;window.__gpuShell.loading=true;window.__gpuShell.error=null
 try{
  const bytes=await window.luxGPU.model(next)
  if(token!==ticket)return false
  const buf=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),u=unpack(buf)
  let mime='image/png';if(u.image[0]===0xff&&u.image[1]===0xd8)mime='image/jpeg';if(u.image[0]===0x52&&u.image[1]===0x49)mime='image/webp'
  const bmp=await createImageBitmap(new Blob([u.image],{type:mime}))
  if(token!==ticket){bmp.close?.();return false}
  preview?.destroy();preview=null;form=next
  const nextPreview=await createRenderBackend({backend:'webgl2',canvas,arrayBuffer:buf,image:bmp,form,renderScale})
  if(token!==ticket){nextPreview.destroy();return false}
  preview=nextPreview;window.__gpuShell.form=form;window.__gpuShell.error=null;loadRetries=0
  idle();return true
 }catch(e){
 window.__gpuShell.error=String(e)
  if(token===ticket&&loadRetries<2){loadRetries++;const delay=800*loadRetries;clearTimeout(recoveryTimer);recoveryTimer=setTimeout(()=>{recoveryTimer=0;if(token===ticket)load(form)},delay)}
  return false
 }finally{if(token===ticket){busy=false;window.__gpuShell.ready=!!preview;window.__gpuShell.loading=false}}
}

window.__gpuShell={
 get preview(){return preview},get form(){return form},set form(v){form=v},
 ready:false,loading:false,error:null,
 load,idle,playClip:playOneShot,
 renderFrame(name,t,fx=true){if(!preview)return false;cancelReturn();stop?.();stop=null;preview.renderFrame(name,t,fx);return true},
 stop(){cancelReturn();stop?.();stop=null},
 destroy(){cancelReturn();stop?.();preview?.destroy();preview=null},
 forms:FORMS,actions:ACTIONS
}

addEventListener('keydown',e=>{
 if(e.repeat||e.ctrlKey||e.altKey||e.metaKey)return
 if(e.key==='Escape'){window.luxGPU.close();return}
 if(e.key===' '){e.preventDefault();idle();return}
 const action=ACTIONS[e.key.toLowerCase()];if(action){e.preventDefault();playOneShot(action);return}
 const digit='1234567890'.indexOf(e.key);if(digit>=0)load(FORMS[digit])
})
window.luxGPU.ready?.()
const initial=new URLSearchParams(location.search).get('form')
window.__gpuShell.loading=true
load(FORMS.includes(initial)?initial:'Light')
