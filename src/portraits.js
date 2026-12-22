// One Light-form portrait set accompanies all ten full-size forms.
// Rows carry the asset stem, both accessible labels, preview gesture and dialogue.
export const sections=[
 ['Daily','日常'],['Work','工作'],['Joy','喜悦'],['Tension','心绪'],['Magic','魔法']
]
export const portraits=[
 ['hello','Greeting','问候','bow','Lux, at your service. What are we investigating today?','我是拉克丝。今天我们探索什么呢？'],
 ['idle','At ease','闲暇','idle','The dust in that sunbeam looks like a tiny galaxy.','这束阳光里的尘埃，像一个小小的星系。'],
 ['listen','Listening','倾听','listen','Go on. You had me at the part about the prism.','接着说吧。你一提到棱镜，我就听入迷了。'],
 ['reply','Speaking','交谈','listen','May I try explaining it with a ray of light?','我可以用一束光来解释吗？'],
 ['sleep','Resting','小憩','rest','I’ll let the light settle. Tap my shoulder when you need me.','让光沉静一会儿。需要我就拍拍我的肩膀。'],
 ['wake','Awake','醒来','listen','I was listening. What did I miss?','我一直听着呢。错过什么了？'],

 ['think','Thinking','思考','ponder','One moment. I’m following the light back to its source.','等一下，我正沿着这束光寻找它的源头。'],
 ['watch','Watching','观察','look','Watch closely. Even a small change can tell us something.','仔细看。再小的变化也能告诉我们一点什么。'],
 ['discovery','New file','新发现','ponder','A new clue. Let’s follow it.','新的线索。看看它会把我们带向哪里。'],
 ['read','Reading','阅读','ponder','Is that how you store a whole library in something so small?','这么小的东西，居然能装下一整座图书馆？'],
 ['victory','Complete','完成','bow','The light’s steady again. Shall we check the result?','光芒稳定下来了。一起检查结果吧？'],
 ['concern','Concerned','担心','listen','Something went dim. Let’s check where the light stopped.','有一处暗下去了。我们找找光是在哪里停下来的。'],

 ['smile','Happy','开心','bow','I’d like to remember this light.','真想把这一刻的光留下来。'],
 ['laugh','Laughing','开怀','laugh','You should have seen your face when the prism split!','棱镜裂开的那一瞬间，你的表情太有意思了！'],
 ['wonder','Amazed','惊叹','trace','There’s another rainbow inside the first one. Look!','快看，第一道彩虹里还藏着另一道！'],
 ['surprise','Surprised','惊讶','look','Wait. That shadow just moved on its own.','等等。那个影子刚才自己动了。'],
 ['thanks','Grateful','感谢','bow','We did it together. I’m keeping that result.','这是我们一起做到的。这个结果，我会记住。'],
 ['proud','Proud','自豪','flourish','A perfect angle. I might have practised that once or twice.','角度刚刚好。也许我偷偷练过一两次。'],

 ['puzzle','Puzzled','困惑','listen','But if the lamp is here, what’s casting that second shadow?','可是灯在这里，第二道影子又是从哪里来的？'],
 ['sad','Sad','难过','bow','Stay with me a moment. The light will come back.','陪我一会儿吧。光会回来的。'],
 ['doubt','Doubtful','怀疑','ponder','I’d like to see that happen twice before I believe it.','让我再看一次，我才会信。'],
 ['warn','Warning','警告','taunt','One more poke and you’ll see what this staff does.','再戳一下，你就知道这根法杖能做什么了。'],
 ['spark','Angry','生气','castR','I warned you. Now look straight at me.','我提醒过你了。现在，看着我。'],
 ['peace','At peace','和好','bow','All right. Truce. My staff stays here.','好吧，休战。我把法杖放下。'],

 ['change','Transform','变身','spin','Watch the light separate into its elements.','看，光正在分化成不同的元素。'],
 ['binding','Binding','光之束缚','castQ','Two threads of light, tied in a knot.','两束光，打成一个结。'],
 ['barrier','Barrier','曲光屏障','castW','Stand close. There’s room under the shield for both of us.','靠近一点，屏障下能容得下我们两个。'],
 ['orb','Singularity','透光奇点','castE','How much light can I fit into one point?','一个点里能装下多少光？'],
 ['focus','Final Spark','终极闪光','castR','Steady. One ray, all the way to the horizon.','稳住。一束光，直抵地平线。'],
 ['stars','Stargazing','观星','trace','One point for every direction. Now watch the pattern close.','每个方向一点光。看，图案要连起来了。']
]
export const lookup=Object.fromEntries(portraits.map(row=>[row[0],row]))
export const caption=(key,zh)=>lookup[key][zh?5:4]
export const label=(key,zh)=>lookup[key][zh?2:1]
export const actionPortrait={
  idle:'idle',castQ:'binding',castW:'barrier',castE:'orb',castR:'focus',
  wave:'hello',share:'reply',ponder:'think',play:'wonder',nap:'sleep',wake:'wake',read:'read',listen:'listen',trace:'stars',rest:'sleep',
  bow:'hello',spin:'wonder',dance:'smile',laugh:'laugh',joke:'laugh',flourish:'proud',
  arrive:'change',drag:'surprise',look:'watch',taunt:'warn'
}
export function directPortrait(text){
 const value=text.trim().toLowerCase()
 const name=value.replace(/^(?:gif|portrait|表情)\s+/i,'')
 const r=portraits.find(row=>row[0]===name||row[1].toLowerCase()===name||row[2]===name)
 return r?.[0]
}

