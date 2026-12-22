// Save lossless native D3D12 readbacks. The HTML file only displays the PNGs.
import fs from 'node:fs'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {crc32,deflateSync} from 'node:zlib'
import assert from 'node:assert/strict'
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const out='evidence/rebuild/',scratch='build/gallery/'
for(const dir of [out,scratch])fs.mkdirSync(dir,{recursive:true})
const exe={preView:'build/before-view-aaeab4a4/lux-native-runtime.exe',preSpells:'build/before-spells-aeb58f07/lux-native-runtime.exe',before:'build/before-3ad62c4f/lux-native-runtime.exe',current:'build/lux-native-runtime.exe',prior:'build/before-dark-d024d2f4/lux-native-runtime.exe',preStaff:'build/before-staff-f170f06a/lux-native-runtime.exe'}
const hash=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const identity=()=>Object.fromEntries(Object.entries(exe).map(([key,file])=>[key,hash(file)]))
const data={exe:identity(),emission:hash('assets/runtime/lux-emission.bin'),frames:[]}
assert(data.exe.before.startsWith('3ad62c4f'))
assert(data.exe.prior.startsWith('d024d2f4'))
assert(data.exe.preStaff.startsWith('f170f06a'))
assert(data.exe.preSpells.startsWith('aeb58f07'))
assert(data.exe.preView.startsWith('aaeab4a4'))
const motion=JSON.parse(fs.readFileSync(out+'motion.json'))
assert.equal(motion.runtime,data.exe.current)
for(const seq of motion.sequences)assert.equal(hash(out+seq.file),seq.sha256)
const word=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b}
function chunk(name,body){
  const b=Buffer.concat([Buffer.from(name),body])
  return Buffer.concat([word(body.length),b,word(crc32(b))])
}
function png(from,to,w){
  const s=fs.readFileSync(from)
  const head=Buffer.from('P6\n'+w+' '+w+'\n255\n')
  assert(s.subarray(0,head.length).equals(head))
  assert.equal(s.length,head.length+3*w*w)
  const scan=Buffer.alloc((3*w+1)*w)
  for(let y=0;y<w;y++)s.copy(scan,(3*w+1)*y+1,head.length+3*w*y,head.length+3*w*(y+1))
  fs.writeFileSync(to,Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR',Buffer.concat([word(w),word(w),Buffer.from([8,2,0,0,0])])),
    chunk('IDAT',deflateSync(scan)),chunk('IEND',Buffer.alloc(0))]))
}
function render(build,id,form,clip,t,showcase=false,w=640,vfx='mounted',extra=[]){
  const base=scratch+id, file=id+'.png'
  const args=['--assets','assets/runtime','--capture','--form',form,'--clip',clip,'--time',String(t),'--vfx',vfx,
    '--width',String(w),'--height',String(w),'--hdr','--out',base+'.ppm','--json',base+'.json',...extra]
  if(showcase)args.push('--showcase','1')
  const p=spawnSync(exe[build],args,{env:{...process.env,LUX_ADAPTER:'nvidia'},windowsHide:true,encoding:'utf8',timeout:30000})
  if(p.status!==0)throw p.error||Error(p.stderr)
  const result=JSON.parse(fs.readFileSync(base+'.json'))
  assert(result.capture.litPixels>0&&result.backend==='d3d12'&&result.stats.dxrDispatched,id)
  if(data.frames.length)assert.equal(result.adapter,data.frames[0].result.adapter)
  png(base+'.ppm',out+file,w)
  data.frames.push({file,build,showcase,sha256:hash(out+file),result})
  return '<a href="'+file+'"><img width="'+w+'" height="'+w+'" alt="'+form+' · '+clip+' · '+t+' s · '+build+'" src="'+file+'"></a>'
}
const views=[
  ['storm-regular','Spell4',1.15,'Storm shoulder','preView',[]],
  ['storm-clean','Spell4',1.15,'Storm shoulder','current',[]],
  ['storm-wide','Idle1',4.75,'Manual zoom · 100%','current',[]],
  ['storm-close','Idle1',4.75,'Manual zoom · 150%','current',['--zoom','1.5']],
  ['storm-start','Spell4',.2,'Angry R · turn','current',['--angry-r']],
  ['storm-charge','Spell4',.84,'Angry R · charge','current',['--angry-r']],
  ['storm-flash','Spell4',1.32,'Angry R · release','current',['--angry-r']],
  ['storm-recover','Spell4',2.85,'Angry R · recovery','current',['--angry-r']],
  ['storm-throw','Spell2',.92,'W · approach','current',[]],
  ['storm-back','Spell2',1.45,'W · return','current',[]]
].map(([key,clip,t,label,build,args],i)=>{
  const frame=render(build,key,'Storm',clip,t,true,720,'mounted',args)
  const title=i<2?label+(i?' · After':' · Before'):label
  const result=data.frames.at(-1).result
  const detail=i<2?'': ' · '+result.cameraZoom.toFixed(2)+'×'
  return '<figure>'+frame+'<figcaption>'+title+' <span>'+t.toFixed(2)+' s'+detail+'</span></figcaption></figure>'
})
const spellChanges=[
  ['dark-shot','Dark','Spell4',1.08,'R · Beam release','Check the beam edges and the opening in the rune ring. The heat mask now bends the light passing through it.'],
  ['water-shot','Water','Spell4',1.06,'R · Water comets','Watch the path from the center of the ring to the far end of the beam. The original flash appeared behind Lux.'],
  ['light-recovery','Light','Spell4',1.82,'R · Recovery','As the staff returns, the fading trail stays on the firing line.'],
  ['light-shield','Light','Spell2',.78,'W · Shield surface','The highlights and scrolling bands share a single sphere centered on the upper body. The rim fades into the halo.'],
  ['fire-shield','Fire','Spell2',1.46,'W · Return flight','The new throw travels toward the viewer. Watch the fire texture wrap around the arm as the shield returns.']
].map(([key,form,clip,t,title,note])=>{
  const images=['preSpells','current'].map(build=>{
    const image=render(build,key+'-'+build,form,clip,t,true,720)
    return '<figure>'+image+'<figcaption>'+(build==='current'?'After':'Before')+' <code>'+data.exe[build].slice(0,8)+'</code></figcaption></figure>'
  }).join('')
  return '<article id="'+key+'"><div class="intro"><h3>'+title+'</h3><span>'+form+' · '+t.toFixed(2)+' s</span></div><p>'+note+'</p><div class="grid pair">'+images+'</div></article>'
}).join('')
const staff=['Dark','Nature','Ice','Mystic'].map(form=>{
  const images=['preStaff','current'].map(build=>{
    const img=render(build,'staff-'+form+'-'+build,form,'Idle1',4.75,false,720)
    return '<figure>'+img+'<figcaption>'+form+' · '+(build==='current'?'After':'Before')+' <code>'+data.exe[build].slice(0,8)+'</code></figcaption></figure>'
  }).join('')
  return '<div class="grid pair">'+images+'</div>'
}).join('')
const focus=[
  ['light-stars','Light','Idle1',4.74,3.44,'Both staff stars','The same band travels across both sets of crystal points.'],
  ['light-collar','Light','Idle1',4.74,1.64,'Radiant collar','With Lux in the same pose, the band reaches the collar and the staff shifts back toward gold.'],
  ['dark-idle','Dark','Idle1',.5,.5,'Outer feathers and inner collar','Compare the two flame roots with the gap in front of the neck.'],
  ['dark-run','Dark','Run_Base',.24,.24,'Running','The flame strips follow the forward lean and the turn of the shoulders.'],
  ['dark-read','Dark','Reading',2.3,2.3,'Reading','The ward sphere and turning page stay separate from the shoulder flames.']
].map(([key,form,clip,t,age,title,note])=>{
  const args=['--vfx-time',String(age),...(clip==='Reading'?['--reading-view','detail']:[])]
  const images=['prior','current'].map(build=>{
    const frame=render(build,key+'-'+build,form,clip,t,false,720,'mounted',args)
    return '<figure>'+frame+'<figcaption>'+(build==='prior'?'Before':'After')+' <code>'+data.exe[build].slice(0,8)+'</code></figcaption></figure>'
  }).join('')
  return '<article id="'+key+'"><div class="intro"><h3>'+title+'</h3><span>'+clip+' · pose '+t.toFixed(2)+' s · effects '+age.toFixed(2)+' s</span></div><p>'+note+'</p><div class="grid pair">'+images+'</div></article>'
})
const watch=(name,poster,file,other,otherTitle)=>`<figure class="watch">
  <a href="${file}"><picture><source media="(prefers-reduced-motion: reduce)" srcset="${poster}"><img width="640" height="640" src="${file}" alt="${name}"></picture></a>
  <figcaption><a href="${file}">${name}</a><a href="${other}">${otherTitle} ↗</a></figcaption></figure>`
const pairs=[
  ['staff','Light','Idle1',2,'Staff attachments','Check the separate glows at the hand and lower tip. Both follow the moving staff.'],
  ['wings','Fire','Idle1',.5,'Fire shoulders','The two meshes and two flame trails follow the inner and outer prongs of the animated collar.'],
  ['jump','Light','Joke',3.4,'Airborne staff','The camera fits the sampled bounds of the whole clip, keeping the staff in view.'],
  ['surface','Light','Spell4',.8,'Cast lighting','Check the face, shoulder plates and fabric during the edge-light pass.']
]
const spells=[
  ['q','Light','Spell1',.65,'Q · Light Binding'],
  ['w','Light','Spell2',.78,'W · Prismatic Barrier'],
  ['return','Fire','Spell2',1.55,'W · Return flight'],
  ['e','Storm','Spell3',1.31,'E · Detonation'],
  ['windup','Light','Spell4',.47,'R · Windup'],
  ['r','Light','Spell4',1.1,'R · Final Spark']
]
const forms=['Light','Air','Water','Fire','Nature','Storm','Ice','Magma','Mystic','Dark']
const compare=pairs.map(([key,form,clip,t,title,note])=>{
  const columns=['before','current'].map(b=>'<figure>'+render(b,key+'-'+b,form,clip,t)+'<figcaption>'+(b==='before'?'Previous build':'Current build')+' <code>'+data.exe[b].slice(0,8)+'</code></figcaption></figure>').join('')
  return '<article><div class="intro"><h3>'+title+'</h3><span>'+form+' / '+clip+' / '+t.toFixed(2)+' s</span></div><p>'+note+'</p><div class="grid pair">'+columns+'</div></article>'
}).join('')
const shoulders=[['Idle1',.5],['Run_Base',.24],['Dance_Loop',1.15],['Spell1',.55]].map(([clip,t])=>{
  const make=(vfx,title)=>'<figure>'+render('current','fire-'+clip+'-'+vfx,'Fire',clip,t,false,640,vfx)+'<figcaption>'+title+' <span>'+clip+' · '+t.toFixed(2)+' s</span></figcaption></figure>'
  return make('none','Model guides')+make('i_wings','Shoulder flames')
}).join('')
const cast=spells.map(([key,form,clip,t,title])=>'<figure>'+render('current',key,form,clip,t,true)+'<figcaption>'+title+' <span>'+form+' · '+t.toFixed(2)+' s</span></figcaption></figure>').join('')
const idle=forms.map(f=>'<figure>'+render('current','idle-'+f.toLowerCase(),f,'Idle1',5,false,432)+'<figcaption>'+f+'</figcaption></figure>').join('')
assert.deepEqual(data.exe,identity())
fs.writeFileSync(out+'captures.json',JSON.stringify(data,null,2)+'\n')
fs.writeFileSync(out+'index.html',`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Elementalist Lux · Native frame comparisons</title>
<style>
*{box-sizing:border-box}html{color-scheme:dark;background:#0e1016;color:#ebebf1;font:16px/1.52 "Segoe UI",sans-serif}
body{margin:0}main,nav{width:min(1080px,92%);margin:auto}
header{border-bottom:1px solid #292d39}nav,.intro,figcaption{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
nav{padding:16px 0;font-size:14px}nav strong{font-weight:600;color:#ddc694;letter-spacing:.12em}nav a{margin-left:16px}
a{color:#c3dcec;text-decoration:none}a:hover{text-decoration:underline;color:white}
h1,h2{font:normal clamp(38px,5vw,64px)/1.1 Georgia,serif;letter-spacing:-.024em;margin:42px 0 14px}
h2{font-size:34px;margin:0 0 8px}h3{font-size:20px;font-weight:600;margin:0}
p{max-width:760px;margin:4px 0 20px;color:#b6bccb}span,code,footer{color:#a8afbe;font-size:14px}
section,footer{border-top:1px solid #303440;padding:30px 0;margin-top:32px}
article+article{margin-top:42px}.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.forms{grid-template-columns:repeat(5,minmax(0,1fr));gap:10px}
figure{margin:0;border:1px solid #2e313d;background:#171a23;border-radius:8px;overflow:hidden}
img{display:block;width:100%;height:auto;background:black;object-fit:contain}
figcaption{padding:11px 14px;font-weight:500}figcaption code{font-size:12px}
.staff .pair+.pair{margin-top:16px}.pair img{max-height:56vh}footer{margin-bottom:32px}
@media(max-width:800px){.forms{grid-template-columns:repeat(3,1fr)}nav a{margin:0 14px 0 0}}
@media(max-width:590px){.forms{grid-template-columns:repeat(2,1fr)}.casts{grid-template-columns:1fr}.grid{gap:8px}figcaption{padding:8px;font-size:14px}.pair code{display:none}h1{margin-top:25px}}
</style>
<header><nav><strong>DIRECT3D 12 &nbsp; / &nbsp; 1.2.2</strong><div><a href="#storm">Zoom</a><a href="#changes">R and W</a><a href="#staff">Staff</a><a href="#light">Light</a><a href="#dark">Dark</a><a href="#fire">Fire</a><a href="#compare">Changes</a><a href="#casts">Spells</a><a href="#forms">Ten forms</a></div></nav></header>
<main><h1>Elementalist Lux</h1>
<p>Native captures from the previous and current companion builds on ${data.frames[0].result.adapter}. Both use the same assets, clip times and ray tracing settings. Select a frame for its original size.</p>
<div class="grid">
${watch('Storm · Angry R','storm-charge.png','Storm-Angry-R.webp','Storm-R.webp','Regular R')}
${watch('Storm · W toward viewer','storm-throw.png','Storm-W.webp','Light-W.webp','Light W')}
</div>
<section id="storm"><h2>Storm and the camera</h2>
<p>Right-click Lux in the native window to choose Zoom or Angry R. The first row shows the blue arc above Storm before and after the fix. The armor and weapon effects remain.</p>
<p>The second row shows manual zoom. The next four frames follow the automatic close-up and recovery. W now travels toward the viewer and back to the hand.</p>
<div class="grid pair">${views.join('')}</div></section>
<section id="changes"><h2>Final Spark and Prismatic Barrier</h2>
<div class="grid">
${watch('Dark · Final Spark','dark-shot-current.png','Dark-R.webp','Water-R.webp','Water')}
${watch('Light · Prismatic Barrier','light-shield-current.png','Light-W.webp','Fire-W.webp','Fire')}
</div>
<p style="margin-top:18px">These comparisons use the mounted desktop casts. Each pair shows the same point in the spell. The recordings above run at 40 frames per second.</p>
${spellChanges}</section>
<section id="mounts"><h2>Light and Dark in motion</h2><div class="grid">
${watch('Light · fixed pose','light-stars-current.png','Light-flow.webp','Light-idle.webp','Moving idle')}
${watch('Dark · idle','staff-Dark-current.png','Dark-idle.webp','Dark-run.webp','Run')}
</div></section>
<section id="staff"><h2>Staff alignment</h2>
<p>Idle1 at 4.75 seconds. Compare the direction of the two crystals with the shaft. The left column shows the previous world-up orientation. On the right, the ornaments follow the two rotating tips.</p>
<div class="staff">${staff}</div></section>
<section id="light"><h2>Light · prismatic flow</h2>
<p>Watch both stars change together in the six-second <a href="#mounts">recording</a>. The collar catches the same sweep at a different point on its texture. <a href="https://modelviewer.lol/model-viewer?id=99007">Khada visual reference</a></p>
${focus.slice(0,2).join('')}</section>
<section id="dark"><h2>Dark · shoulder flames</h2>
<p>24 points on the moving model guide two sheets of flame and four trails. <a href="../reading/Dark-turn.webp">Watch a page turn</a></p>
${focus.slice(2).join('')}</section>
<section id="fire"><h2>Fire shoulder alignment</h2><p>Each pair holds the pose fixed. The right frame adds the two meshes and two trails bound to the collar. The twelve guide points come from Fire’s skinned body in both clients.</p><div class="grid pair">${shoulders}</div></section>
<section id="compare"><h2>Before and after</h2>${compare}</section>
<section id="casts"><h2>Spell previews</h2><p>Mounted desktop playback uses a local target. Cast frames and projectile speeds come from the supplied game archives. Flight distance and camera framing are adapted for the desktop.</p><div class="grid casts">${cast}</div></section>
<section id="forms"><h2>All ten forms</h2><p>Idle1 at five seconds with mounted effects active.</p><div class="grid forms">${idle}</div></section>
<footer>These are companion captures on black. No live game footage was used. &nbsp; <a href="captures.json">Frames and build hashes</a> · <a href="motion.json">Recordings</a></footer>
</main></html>`)
console.log(data.frames.length+' native frames, '+data.exe.current)
