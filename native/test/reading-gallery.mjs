import {createRequire} from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const dir='evidence/reading/',data=JSON.parse(fs.readFileSync(dir+'reading-tests.json','utf8'))
const sha=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex')
assert(data.passed&&sha('build/lux-native-runtime.exe')===data.runtime)
const dev=process.env.LUX_DEV_DIR||'C:/Users/m3evo/Documents/ChatGPT/Elementalist Lux fan story/dev'
const {createCanvas}=createRequire(path.resolve(dev,'texture.mjs'))('@napi-rs/canvas')
const installed=Boolean(data.installed)
function transcode(name){
  const raw=fs.readFileSync('build/reading/'+name+'.ppm')
  const header=raw.toString('ascii',0,32).match(/^P6\s(\d+)\s(\d+)\s255\s/)
  assert(header)
  const w=Number(header[1]),h=Number(header[2])
  let offset=header[0].length
  assert.equal(raw.length-offset,w*h*3)
  const canvas=createCanvas(w,h),ctx=canvas.getContext('2d'),pixels=ctx.createImageData(w,h)
  for(let i=0;i<w*h*4;i+=4){
    pixels.data[i]=raw[offset++]
    pixels.data[i+1]=raw[offset++]
    pixels.data[i+2]=raw[offset++]
    pixels.data[i+3]=255
  }
  ctx.putImageData(pixels,0,0)
  fs.writeFileSync(dir+name+'.png',canvas.toBuffer('image/png'))
}
for(const row of data.forms)for(const s of ['on','off'])transcode(row.form+'-'+s)
const pages=installed?['open',...data.installedTurns.map((_,i)=>'page-'+i)]:[]
pages.forEach(transcode)
const views=installed?['pages','below','left','right','detail']:[]
for(const v of views)transcode('view-'+v)
const cycles=installed&&fs.existsSync(dir+'cycles.json')?JSON.parse(fs.readFileSync(dir+'cycles.json','utf8')):null
const motion=cycles?.passed&&cycles.runtime===data.runtime&&cycles.installed===data.installed&&cycles.forms.length===data.forms.length
if(motion)for(const f of cycles.forms)assert.equal(sha(dir+f.file),f.sha256)
const html=`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Elementalist Lux · Reading</title>
<style>
:root{color-scheme:dark;--ink:#ece6d9;--dim:#a9b3c2;--rule:#29323c;--accent:#dfbd82}
*{box-sizing:border-box}body{margin:0;background:#090c11;color:var(--ink);font:16px/1.5 "Segoe UI",sans-serif}
main{width:min(1190px,94%);margin:0 auto;padding:2em 0}header,footer{display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap}
header{padding:.55em 0 1.25em;text-transform:uppercase;letter-spacing:.18em;font-size:12px;color:var(--accent);border-bottom:1px solid var(--rule)}
section{display:grid;grid-template-columns:minmax(240px,1fr) minmax(320px,1.6fr);gap:3vw;align-items:center;padding:2.4em 0}
h1,h2{font:400 clamp(38px,4.6vw,68px)/1.07 Georgia,serif;margin:0 0 .38em}h2{font-size:32px}
p{color:var(--dim);margin:0 0 1.5rem;max-width:44ch}
#forms{display:grid;grid-template-columns:1fr 1fr;gap:7px}
button{font:inherit;text-align:left;padding:.6em .85em;border:1px solid var(--rule);border-radius:3px;background:#121820;color:var(--ink);cursor:pointer;display:flex;align-items:center;gap:.65em}
button:hover,button[aria-pressed=true]{background:#252421;border-color:var(--accent)}
button:focus-visible{outline:2px solid #9cdeff;outline-offset:1px}i{display:inline-block;width:.68em;height:.68em;border-radius:50%}
figure{margin:0;position:relative;overflow:hidden;background:#000;aspect-ratio:1;border:1px solid var(--rule)}
img{display:block;max-width:100%;margin:auto}figure img{width:100%;height:100%;object-fit:contain}
figcaption{position:absolute;top:4%;left:4%;font:24px Georgia;color:var(--accent)}
.modes{display:flex;gap:6px;flex-wrap:wrap;margin-top:1.3em}
.modes button{justify-content:center;font-size:14px;flex:1;white-space:nowrap}
#play{background:#e1c292;color:#15130e;border-color:#e1c292;font-weight:600}
#play:hover{background:#f6d9a8}
.strip>div{background:#000;position:relative}
.strip span{position:absolute;bottom:9px;left:9px;background:#07090ed9;color:#ece6d9;font-size:13px;padding:3px 8px;border-radius:3px}
.strip img{width:100%}
figcaption{font-size:18px;background:#07090ea6;padding:3px 9px;border-radius:3px}
@media(max-width:680px){.strip{grid-template-columns:1fr 1fr!important}.grip>div:last-child{grid-column:span 2}}
#detail,footer{font-size:13px;color:var(--dim)}#detail{margin-top:1.3em}
footer{padding-top:1.3em;border-top:1px solid var(--rule)}a{color:var(--accent)}.strip{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:2em}
@media(min-width:751px){figure{width:min(100%,max(485px,calc(100vh - 150px)));justify-self:center}}
@media(min-width:751px) and (max-height:820px){main{padding:1em 0}section{padding:1.25em 0}header{padding:.25em 0 .85em}h1{font-size:46px}}
@media(max-width:750px){section{grid-template-columns:1fr;gap:1.2rem;padding:1em 0}figure{grid-row:1}header{font-size:10px}#forms{grid-template-columns:repeat(2,1fr)}}
</style>
<main><header><span>Elementalist Lux &nbsp; / &nbsp; 1.2.2</span><span>Direct3D 12 &nbsp; · &nbsp; 640 × 640</span></header>
<section><div><h1>${installed?'Reading':'Ward light'}</h1>
<p>${motion?'Choose an element and play the page turn up close. Switch the sphere on and off to compare its light on the same pose.':installed?'The Elementalist Ward book is held by both covers. Select a form to compare the light.':'Hand pose and light preview. No book is installed.'}</p>
<div id="forms"></div><div class="modes">${motion?'<button id="play" aria-pressed="false">Play close-up</button>':''}<button id="toggle">Hide light</button></div>
<div id="detail" aria-live="polite"></div></div>
<figure><img id="shot" src="Light-on.png" alt="Light form"><figcaption>Light</figcaption></figure></section>
${installed?'<h2>Holding the book</h2><p>Both thumbs rest on the outer edges. The fingers support the covers while the pages move freely.</p><div class="strip grip">'+[['pages','Page edges'],['below','Under the covers'],['left','Fire sphere']].map(([view,label])=>'<div><img src="view-'+view+'.png" alt="'+label+'"><span>'+label+'</span></div>').join('')+'</div><h2>Page turns</h2><p>These six frames hold the camera and character still. The sphere is off so the pages stay visible.</p><div class="strip">'+pages.map((name,i)=>'<div><img src="'+name+'.png" alt="Page sample '+(i+1)+'"><span>'+(i?'Frame '+data.installedTurns[i-1].pageFrame.toFixed(1):'Open spread')+'</span></div>').join('')+'</div>':''}
<footer><span>Native DX12 captures on black &nbsp; · &nbsp; Still at 2.30 s</span><a href="reading-tests.json">Open test results</a></footer></main>
<script>
const forms=${JSON.stringify(data.forms)}
const controls=document.querySelector('#forms'),toggle=document.querySelector('#toggle'),shot=document.querySelector('#shot')
const play=document.querySelector('#play')
let index=0,on=true,moving=false
function draw(){
 const f=forms[index]
 shot.src=f.form+(moving?'-turn.webp':(on?'-on.png':'-off.png'))
 if(play){
  play.textContent=moving?'Show full pose':'Play close-up'
  play.setAttribute('aria-pressed',String(moving))
 }
 shot.alt=f.form+' form with ward light '+(on?'on':'off')
 document.querySelector('figcaption').textContent=f.form
 toggle.textContent=on?'Hide light':'Show light'
 document.querySelector('#detail').textContent=moving?'4.72 s loop · 50 fps · '+f.form+' sphere':f.form+' · '+(on?'Light on':'Light off')+' · '+f.delta.pixels.toLocaleString()+' pixels affected by the light'
 Array.from(controls.children).forEach((b,i)=>b.setAttribute('aria-pressed',i===index?'true':'false'))
}
forms.forEach((f,i)=>{
 const b=document.createElement('button'),swatch=document.createElement('i')
 swatch.style.background='rgb('+f.tint.map(v=>Math.round(Math.sqrt(v/Math.max(...f.tint))*255)).join(',')+')'
 b.append(swatch,f.form)
 b.onclick=()=>{index=i;draw()}
 controls.append(b)
})
if(play)play.onclick=()=>{moving=!moving;on=true;draw()}
toggle.onclick=()=>{moving=false;on=!on;draw()}
document.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){index=(index+(e.key==='ArrowRight'?1:-1)+forms.length)%forms.length;draw()}})
draw()
</script></html>`
fs.writeFileSync(dir+'index.html',html)
console.log('Gallery saved',dir+'index.html')
