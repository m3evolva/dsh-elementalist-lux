// Short, bilingual lines for quiet moments. The selector only sees form,
// local hour and an action name. No file text, model query or screen capture.
const elements={
 Light:['share','smile','I used to hide my light under my sleeves. I like letting it out here.','以前我总把光藏在袖子里。在你这儿，我可以让它照出来。'],
 Air:['wave','wonder','A little breeze just caught my cape. I almost followed it.','风把披风吹起来了，我差点就跟着它飞走了。'],
 Fire:['wave','laugh','I can toast bread with one finger. The trick is knowing when to stop.','我用一根手指就能烤面包。难的是及时收手。'],
 Water:['ponder','think','Sometimes I miss the sound of rain on the roofs of Demacia.','有时候，我会想念雨点敲在德玛西亚屋顶上的声音。'],
 Nature:['share','smile','If I plant a seed here, will you help me name the first flower?','要是我在这里种下一粒种子，第一朵花就由你来取名，好吗？'],
 Magma:['share','proud','I held a river of molten stone still once. My hands remember the heat.','我曾让一整条熔岩河停下来。那股热，我的手还记得。'],
 Ice:['ponder','wonder','I wish I could keep the first snowflake of every winter.','真想把每年冬天的第一片雪花都留下来。'],
 Storm:['wave','proud','Hear that? Well… the thunder in my head is very impressive.','听见了吗？好吧……我脑袋里的雷声倒是很响。'],
 Dark:['share','peace','I like the quiet here. I can hear myself think.','我喜欢这里的安静。连自己的思绪都听得清。'],
 Mystic:['ponder','puzzle','I dreamed I was a butterfly. What do you suppose it dreamed?','我梦见自己是一只蝴蝶。你说，那只蝴蝶又梦见了什么？']
}
const moments=[
 ['wave','hello','Good morning. I’ve already picked my favorite ray of sunlight.','早安。今天最漂亮的那束阳光，我已经选好了。'],
 ['share','smile','The sun’s high. I could use a few minutes in its warmth.','太阳正好，真想停下来晒一会儿。'],
 ['ponder','stars','I like dusk. For a few minutes the sky tries on all my colors.','我喜欢黄昏。天空会把我的颜色一一试过。'],
 ['share','peace','I’ll keep a little light for us tonight. Just enough for one more page.','今晚我给我们留一盏小灯，够再读一页就好。']
]
const memories={
 play:['wave','proud','Did you see that last turn? I finally kept the light steady.','看见最后那一圈了吗？这次光球总算没晃。'],
 read:['ponder','think','I think I’d like to write a book of my own someday.','我想，以后我也要写一本自己的书。'],
 nap:['wave','wake','I almost caught the end of that dream.','刚才那个梦，差一点就能梦到结局了。'],
}
const invitations=[
 ['wave','wonder','Want to see a little trick with a light orb?','想看我用光球变个小戏法吗？','play'],
 ['ponder','read','I saved a page about prisms. Shall we read it together?','我给讲棱镜的那一页做了记号。要一起读吗？','ponder'],
 ['wave','smile','I’ve been practicing a new step. Can I show you?','我练了个新舞步，跳给你看好吗？','dance'],
]
const musings=[
 ['share','thanks','I’m glad you let me stay. This corner is starting to feel like home.','谢谢你让我留下。这个小角落越来越像家了。'],
 ['ponder','puzzle','When I’m all ten elements, which one do you think is really me?','十种元素，哪一种才像真正的我呢？'],
 ['wave','laugh','I tried to surprise my shadow. It knew exactly when I’d turn around.','我想吓影子一跳，可它连我什么时候回头都知道。'],
 ['share','proud','I’m proud of how far I’ve come. Some days I forget to say that.','走到今天，我其实挺为自己骄傲的。有时我会忘了说。'],
 ['ponder','sad','I wonder what my brother is doing right now. I hope he’s well.','不知道哥哥这会儿在做什么。希望他一切都好。'],
 ['share','peace','I’m happy just being here with you for a while.','就这样陪你待一会儿，我也很开心。'],
 ['wave','smile','I made a new rule for myself today. More time for little experiments.','今天我给自己定了条新规矩，要多留点时间做小实验。'],
 ['ponder','think','Can a rainbow make a shadow? I keep coming back to that.','彩虹会有影子吗？我怎么又想到这个问题了。']
]
export function reflections(random=Math.random){
 const history=[]
 let lastForm='',turn=0
 return (form,hour,recent,invite=false)=>{
  const time=moments[hour>=5&&hour<11?0:hour>=11&&hour<17?1:hour>=17&&hour<21?2:3]
  const pick=rows=>{
    const fresh=rows.filter(row=>row&&!history.includes(row))
    return fresh.length?fresh[Math.floor(random()*fresh.length)]:undefined
  }
  let line
  if(invite)line=pick(invitations)||invitations.find(row=>row!==history.at(-1))
  else if(form!==lastForm)line=pick([elements[form]])
  if(!line&&turn%3===1)line=pick(invitations)
  if(!line&&recent)line=pick([memories[recent]])
  if(!line&&turn%4===2)line=pick([time])
  line??=pick([...musings,time,elements[form]])
  lastForm=form
  history.push(line)
  if(history.length>7)history.shift()
  turn++
  return line
 }
}

// Estimate the mouth opening from the synthesized audio itself. Decode the
// existing response in parallel with playback. No input device is involved.
export function energySamples(data,rate){
 const span=Math.max(1,Math.round(rate/30)),n=Math.ceil(data.length/span)
 const samples=new Float32Array(n)
 let peak=.025
 for(let k=0;k<n;k++){
  let sum=0
  for(let i=k*span;i<Math.min(data.length,(k+1)*span);i++)sum+=data[i]*data[i]
  const v=Math.sqrt(sum/span)
  samples[k]=v;peak=Math.max(peak,v)
 }
 for(let k=0;k<n;k++)samples[k]=Math.min(.86,Math.max(0,(samples[k]/peak-.055)*1.55))
 return samples
}
export function articulation(audio,levels){
 if(!audio||audio.paused||audio.ended||!levels)return 0
 const f=audio.currentTime*30,i=Math.floor(f)
 return (levels[i]||0)*(1-f+i)+(levels[i+1]||0)*(f-i)
}
