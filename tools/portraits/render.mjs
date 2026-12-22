import {createCanvas} from '@napi-rs/canvas'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import fs from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {model} from './model.mjs'
import {stage} from './toon.mjs'
import {pose,hues} from './motion.mjs'
import {portraits} from '../../src/portraits.js'
import assert from 'node:assert/strict'
const W=384,H=288,N=40,S=2
const out=process.env.LUX_ART||fileURLToPath(new URL('../../art',import.meta.url))
const render=await model(W*S,H*S,process.env.LUX_GLB)
const paint=stage(W*S,H*S)
const final=createCanvas(W,H).getContext('2d')
const names=portraits.map(r=>r[0])
assert.deepEqual(Object.keys(hues),names)
const target=process.argv[2]
const timing={hello:16,idle:4,listen:11,reply:12,think:12,watch:4,read:19,victory:15,wake:12,wonder:19,sad:23,peace:18,proud:18,smile:18,laugh:14,change:23,binding:15,spark:14,focus:17,barrier:14,orb:16,stars:10}
// The first frame in some ffmpeg releases is marked "keep". Full-size
// independent transparent frames must clear before the next frame, even on wrap.
function clearBetweenFrames(file){
 const data=fs.readFileSync(file)
 const table=flags=>flags&128?6*(1<<(flags&7)):0
 let p=13+table(data[10]),count=0
 while(p<data.length){
   const block=data[p++]
   if(block===59)break
   if(block===33){
     if(data[p++]===249){
       assert.equal(data[p+1]&1,1,'Missing GIF transparency')
       data[p+1]=(data[p+1]&~28)|8
       count++
     }
   }else{
     assert.equal(block,44)
     assert.equal(data.readUInt16LE(p+4),data.readUInt16LE(6))
     assert.equal(data.readUInt16LE(p+6),data.readUInt16LE(8))
     p+=10+table(data[p+8])
   }
   while(data[p])p+=data[p]+1
   p++
 }
 assert.equal(count,N)
 fs.writeFileSync(file,data)
}
let top=H*2,left=1,right=0
function picture(key,i){
 const t=i/N,opts=pose(key,t),mesh=render(opts,t),scene=paint(key,t,opts,mesh,hues[key])
 for(const [x,y] of mesh.tips){left=Math.min(x,left);right=Math.max(x,right)}
 const edge=scene.getContext('2d').getImageData(0,0,W*S,Math.max(1,Math.min(top,H/3))).data
 for(let j=3;j<edge.length;j+=4)if(edge[j]){top=(j/(W*S*4))|0;break}
 final.clearRect(0,0,W,H)
 final.drawImage(scene,0,0,W,H)
 return final.canvas
}
if(target==='sheet'){
 const c=createCanvas(W*5,H*6).getContext('2d')
 const n=process.argv[3]
 for(const [j,key] of names.entries()){
   const frame=n!==undefined?Number(n):timing[key]??15
   c.drawImage(picture(key,frame),j%5*W,Math.floor(j/5)*H)
 }
 fs.writeFileSync('check/sheet.png',c.canvas.toBuffer('image/png'))
 console.log(top,left,right)
}else{
 for(const key of target?target.split(','):names){
   assert(names.includes(key))
   const output=join(out,key+'.gif')
   const dest=process.env.LUX_MASTER
   const ff=spawn('ffmpeg',['-loglevel','error','-y','-f','rawvideo','-pixel_format','rgba','-video_size',W+'x'+H,'-framerate','50/3','-i','-','-filter_complex_threads','1','-filter_complex','[0:v]scale=256:192:flags=lanczos,split[a][b];[a]palettegen=reserve_transparent=1:stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:alpha_threshold=128','-gifflags','-offsetting-transdiff','-loop','0','-threads','1',output,...(dest?['-filter_complex','[0:v]split[hi][hb];[hi]palettegen=reserve_transparent=1:stats_mode=full[pal];[hb][pal]paletteuse=dither=bayer:bayer_scale=5:alpha_threshold=128[high]','-map','[high]','-gifflags','-offsetting-transdiff','-loop','0','-threads','1',join(dest,key+'.gif')]:[])],{stdio:['pipe','inherit','inherit']})
   const end=once(ff,'close')
   top=H*2;left=1;right=0
   for(let i=0;i<N;i++){
     const im=picture(key,i)
     if(i===(timing[key]??15)){
       const small=createCanvas(200,150),ctx=small.getContext('2d')
       ctx.imageSmoothingQuality='high';ctx.drawImage(im,0,0,200,150)
       fs.writeFileSync(join(out,key+'.webp'),small.toBuffer('image/webp',92))
     }
     if(!ff.stdin.write(Buffer.from(final.getImageData(0,0,W,H).data.buffer)))await once(ff.stdin,'drain')
   }
   ff.stdin.end();assert.equal((await end)[0],0)
   clearBetweenFrames(output)
   if(dest)clearBetweenFrames(join(dest,key+'.gif'))
   console.log(key,fs.statSync(output).size,'bytes. Top margin',top/2,'px, prong range',left.toFixed(3),right.toFixed(3))
 }
}

