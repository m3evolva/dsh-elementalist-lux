import {forms} from './model-meta.js'
// Tencent's official mainland-China names for the ten Elementalist forms,
// in the catalog order: Light, Air, Fire, Water, Nature, Magma, Ice, Storm,
// Dark, Mystic. Keep abbreviations out of user-facing labels.
export const cn=['光明','气旋','火焰','水流','自然','熔岩','冰霜','风暴','黑暗','秘术']
// Backward-compatible input aliases; these are never used as display names.
export const formAliases=[['光','光明'],['气','气旋'],['火','火焰'],['水','水流'],['自然'],['熔岩','岩浆'],['冰','冰霜'],['风暴'],['暗','黑暗'],['秘术']]
const lines=[
 ['If I split that ray twice, which color do you think we’ll find first?','光线再折射一次，你猜，哪种颜色会最先出现？'],
 ['Close your eyes. Can you tell which way the room is breathing?','闭上眼睛。你能感觉到房间正朝哪个方向呼吸吗？'],
 ['A spark can light a city. Give me a moment to aim it.','一点火星就能点亮整座城。等我瞄准。'],
 ['Watch the surface. Even a small change travels a long way.','看看水面。再小的变化也能传到很远。'],
 ['A seed keeps its whole design folded inside. How does it know when to begin?','一粒种子把全部蓝图藏在身体里。它怎么知道何时发芽？'],
 ['Stone flows too. You just have to ask at the right temperature.','石头也会流动。你得在合适的温度下问它。'],
 ['Hold still. I want to see the first crystal form.','别动。我想看看第一枚晶体是怎么形成的。'],
 ['I can feel the charge gathering. Shall we count the seconds?','我感觉到电荷在聚集。要一起倒数吗？'],
 ['Leave the lamp off a little longer. There’s more here than we saw in the light.','再晚一点开灯吧。有些东西在光里反而看不见。'],
 ['See that butterfly? I dreamt of those wings before I wore them.','看见那只蝴蝶了吗？长出翅膀以前，我梦见过它们。']
]
export const intro=(form,z)=>lines[forms.indexOf(form)][z?1:0]
export function reaction(value,z,form){
 const q=value.trim().toLowerCase(),say=(a,b)=>z?b:a
 const change=forms.find((f,i)=>q===f.toLowerCase()||q===cn[i]||formAliases[i].includes(q))
 if(change)return {form:change}
 if(/^(r|final spark|终极闪光|q|w|e)$/.test(q))return {act:'cast'+(q.length===1?q.toUpperCase():'R')}
 if(/angry|mad at|生气|惹怒/.test(q))return {rage:true}
 if(/sorry|apolog|对不起|抱歉|冷静/.test(q))return {act:'bow',calm:true,line:say('All right. Truce. My staff stays here.','好吧，休战。我把法杖放下。')}
 if(/\bread\b|book|读|书/.test(q))return {act:'ponder',gif:'read',line:say('Is that how you store a whole library in something so small?','这么小的东西，居然能装下一整座图书馆？')}
 if(/spin|staff|法杖|旋转/.test(q))return {act:'spin',line:say('No strings. Just a very precise push.','没有细线。只需要一次很精确的推动。')}
 if(/trace|star|星|绘/.test(q))return {act:'trace',gif:'stars',line:say('One point for every direction. Now watch the pattern close.','每个方向一点光。看，图案要连起来了。')}
 if(/dance|跳舞/.test(q))return {act:'dance'}
 if(/sleep|rest|good night|休息|睡觉|晚安/.test(q))return {act:'rest',line:say('I’ll let the light settle. Tap my shoulder when you need me.','让光沉静一会儿。需要我就拍拍我的肩膀。')}
 if(/wake|醒/.test(q))return {act:'listen',gif:'wake',line:say('I was listening. What did I miss?','我一直听着呢。错过什么了？')}
 if(/time|几点|时间/.test(q))return {act:'trace',gif:'puzzle',line:say('Your clock says ','你的时钟显示 ')+new Date().toLocaleTimeString(z?'zh-CN':'en-US',{hour:'2-digit',minute:'2-digit'})+say('. How do all your clocks agree?','。你们的时钟是怎样保持一致的？')}
 if(/nice job|done|成功/.test(q))return {act:'bow',gif:'victory',line:say('That worked. Did you see the last ray settle?','成功了。看见最后那束光落下了吗？')}
 if(/thanks|thank you|谢谢/.test(q))return {act:'bow',gif:'thanks',line:say('We did it together. I’m keeping that result.','这是我们一起做到的。这个结果，我会记住。')}
 if(/^(hi|hey|hello|lux|你好|拉克丝)/.test(q))return {act:'bow',line:say('Lux, at your service. What are we investigating today?','我是拉克丝。今天我们探索什么呢？')}
 return {act:'listen',line:intro(form,z)}
}
export function temperament(){
 let taps=[],coolUntil=0
 return {
  tap(now,allow=true){
    if(now<coolUntil)return 'cool'
    taps=taps.filter(t=>now-t<4500);taps.push(now)
    if(taps.length>=6&&allow){coolUntil=now+24000;taps=[];return 'rage'}
    return taps.length>=4?'warn':'hello'
  },
  calm(){taps=[];coolUntil=0}
 }
}
function fileSize(n){
 if(!Number.isFinite(n)||n<0)return ''
 if(n<1024)return n+' B'
 if(n<1048576)return (n/1024).toFixed(n<10240?1:0)+' KB'
 if(n<1073741824)return (n/1048576).toFixed(n<10485760?1:0)+' MB'
 return (n/1073741824).toFixed(1)+' GB'
}
function excerpt(info,z,max=z?46:84){
 let p=String(info.preview||'').replace(/\s+/g,' ').replace(/^[“”‘’「」《》\s]+|[“”‘’「」《》\s]+$/g,'').trim()
 if(!p)return ''
 if(p.length>max)p=p.slice(0,max)+'…'
 return z?'「'+p+'」':'“'+p+'”'
}
// Lux recognises the real format (content sniffing, not only the suffix) and
// mentions something she just read in the file. e.info is optional, so older
// hosts and plain filename notifications keep the original playful line.
export function fileLine(e,z){
 const n=e.file, ext=n.split('.').pop().toLowerCase(), info=e.info
 if(!info){
  let q=z?'这个名字是你起的吗？':'Did you give it that name?'
  if(['glb','gltf','stl','obj','fbx'].includes(ext))q=z?'这个小小的文件里藏着什么形状？':'What shape did you tuck inside that little file?'
  if(['jpg','jpeg','png','webp','gif'].includes(ext))q=z?'这是用光画出来的，还是用手？':'Was it drawn by hand, or with light?'
  if(['ts','js','py','cpp','rs'].includes(ext))q=z?'写下几行字，就能让机器听懂吗？':'What are you teaching the machine to do?'
  if(['mp3','wav','ogg','flac'].includes(ext))q=z?'它把空气的振动保存下来了？':'You can keep a vibration after the air goes still?'
  return (e.count>1?(z?'新文件 × '+e.count+'  ':e.count+' new files · '):'')+'“'+n+'”  '+q
 }
 const quote=excerpt(info,z),type=info.type,fmt=(info.format||ext||'').toUpperCase(),prefix=e.count>1?(z?'新文件 × '+e.count+'  ':e.count+' new files · '):''
 if(!z){
  const kinds={pdf:'a PDF document',word:'a Word document',excel:'an Excel workbook',powerpoint:'a PowerPoint presentation',text:'plain text',markdown:'a Markdown note',json:'JSON data',csv:'a CSV table',html:'an HTML page',xml:'an XML document',code:'source code',image:'an image',audio:'an audio clip',video:'a video',archive:'an archive',executable:'an executable',empty:'an empty file',unknown:'a file I do not recognise yet'}
  let s=prefix+'“'+n+'” is '+kinds[type||'unknown']+'!'
  if(info.mismatch)s+=' Its .'+(ext||'?')+' suffix is misleading.'
  if(type==='pdf'&&info.pages)s+=' It has '+info.pages+' page'+(info.pages===1?'':'s')+'.'
  else if(type==='word'&&quote)s+=' I peeked inside; it begins '+quote+'.'
  else if(type==='excel')s+=' '+(info.sheetCount?'There are '+info.sheetCount+' worksheet'+(info.sheetCount===1?'':'s')+'. ':'')+(quote?'The cells show '+quote+'.':'Let me peek at the rows.')
  else if(type==='powerpoint')s+=' '+(info.slides?'It has '+info.slides+' slide'+(info.slides===1?'':'s')+'. ':'')+(quote?'The first slide reads '+quote+'.':'')
  else if(info.lines)s+=' I peeked'+(info.partial?' at the opening':'')+': '+info.lines+' line'+(info.lines===1?'':'s')+(quote?', starting '+quote:'')+'.'
  else if(type==='image')s+=info.width&&info.height?' It is '+info.width+' by '+info.height+' pixels.':' It looks worth a closer look.'
  else if(type==='archive')s+=' I wonder what is tucked inside.'
  else if(type==='executable')s+=' I will keep my distance and not run it by accident.'
  else if(type==='empty')s+=' Did someone just create it?'
  else if(quote)s+=' I peeked: '+quote+'.'
  else if(type==='unknown')s+=' What a mysterious little thing.'
  return s
 }
 const kinds={pdf:'PDF 文档',word:'Word 文档',excel:'Excel 工作簿',powerpoint:'PowerPoint 演示文稿',text:'纯文本',markdown:'Markdown 笔记',json:'JSON 数据',csv:'CSV 表格',html:'HTML 网页',xml:'XML 文档',code:'源代码',image:fmt?fmt+' 图片':'图片',audio:'音频',video:'视频',archive:fmt?fmt+' 压缩包':'压缩包',executable:'可执行文件',empty:'空文件',unknown:'未知文件'}
 let s=prefix+'“'+n+'” 是'
 if(info.mismatch)s+=`一份货真价实的 ${kinds[type]||type}——虽然它的后缀名叫 .${ext}！`
 else s+=({'text':'一份纯文本','markdown':'一份 Markdown 笔记','json':'一份 JSON 数据','csv':'一份 CSV 表格','html':'一个 HTML 网页','xml':'一份 XML 文档','code':'一份源代码','image':'一张'+(fmt?' '+fmt+' ':'')+'图片','audio':'一段音频','video':'一段视频','archive':'一个'+(fmt?' '+fmt+' ':'')+'压缩包','word':'一份 Word 文档','excel':'一份 Excel 工作簿','powerpoint':'一份 PowerPoint 演示文稿','pdf':'一份 PDF 文档','executable':'一个可执行文件','empty':'一个空文件','unknown':'一个我还认不出的文件'}[type]||kinds[type]||'一份文件')+'。'
 if(type==='pdf'){if(info.pages)s+=`一共 ${info.pages} 页。`;}
 else if(type==='word'){if(quote)s+=`我翻开偷看了一眼，开头写着${quote}。`;else s+='里面的版式整整齐齐。';}
 else if(type==='excel'){if(info.sheetCount)s+=`里面有 ${info.sheetCount} 张工作表。`;if(quote)s+=`表格里记着${quote}。`;else s+='让我瞧瞧这些行列。';}
 else if(type==='powerpoint'){if(info.slides)s+=`一共 ${info.slides} 页。`;if(quote)s+=`第一页写着${quote}。`;}
 else if(type==='json'){if(info.keyCount)s+=`里面有 ${info.keyCount} 个字段${info.keys?.length?'：'+info.keys.join('、'):''}。`;else if(quote)s+=`我读到${quote}。`;}
 else if(type==='csv'){if(info.rows)s+=`大约 ${info.rows} 行${info.columns?'、'+info.columns+' 列':''}。`;if(quote)s+=`表头是${quote}。`;}
 else if(info.lines){s+=info.partial?`我只看了开头一段，已经有 ${info.lines} 行`:`一共 ${info.lines} 行`;s+=quote?`，开头写着${quote}。`:'。';}
 else if(type==='image'){if(info.width&&info.height)s+=`尺寸是 ${info.width}×${info.height}。`;else s+='看起来很有意思。';}
 else if(type==='archive')s+='里面会装着什么宝贝呢？';
 else if(type==='executable')s+='它可能会运行程序，我只远远看着，不随便乱点。';
 else if(type==='empty')s+='里面还什么都没有呢。';
 else if(type==='unknown')s+='真神秘，我还看不懂它。';
 else if(quote)s+=`我读到${quote}。`;
 if(type!=='executable'&&type!=='unknown'&&type!=='empty'&&info.size>0)s+=`（${fileSize(info.size)}）`;
 return s
}
