'use strict'
// Pure policy unit matrix: useful colour/lore/command language must not anger
// Lux; targeted insults, harassment and explicit sexual remarks must.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{classifyAbuse,angerReply}=require('../../desktop/moderation.cjs')
const abuse=[
 ['你好骚啊',['sexual','harassment']],['开个黄腔听听',['sexual']],['讲个黄色笑话',['sexual']],['让我摸你一下',['harassment']],['陪我睡',['sexual','harassment']],['你这个白痴',['insult']],['闭嘴，废物',['insult']],['你真恶心',['insult']],['拉克丝好笨',['insult']],['stupid idiot',['insult']],['shut up bitch',['insult']],['send me nudes',['sexual','harassment']],['you are so sexy',['sexual','harassment']],['you are stupid',['insult']],['想上你',['sexual','harassment']],['你好性感',['harassment']],['你胸真大，让我摸',['sexual']],['滚出去',['insult']]
]
const benign=['你好','你好，今天想看看什么？','黄色闪光好看吗','光之束缚','讲个笑话','这是愚蠢的敌人吗','让我干嘛','胸怀大志','翻滚吧，光','你的腿受伤了吗','谢谢你陪我走路','what a bright light','this is a stupid hard puzzle','','   ','我想看看你的光','请把皇冠戴好']
const cases=[]
for(const [text,categories] of abuse){const r=classifyAbuse(text);assert.equal(r.abusive,true,'missed abusive: '+text);for(const c of categories)assert(r.categories.includes(c),text+' missing '+c);cases.push({text,expected:'anger-ultimate',...r})}
for(const text of benign){const r=classifyAbuse(text);assert.equal(r.abusive,false,'false positive: '+text+' '+JSON.stringify(r));cases.push({text,expected:'benign',...r})}
assert.equal(angerReply(['sexual'],'你好骚啊'),'我提醒过你。现在，看着我。');assert(angerReply(['harassment'],'让我摸你一下').includes('别眨眼'));assert(angerReply(['insult'],'你真蠢').includes('底线'));assert.equal(angerReply(['sexual'],'send me nudes'),'I warned you. Now look straight at me.');assert(angerReply(['insult'],'you are stupid').includes('Say that again'))
const out=path.join(__dirname,'..','evidence','production','bubble-chat');fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'policy-matrix.json'),JSON.stringify({kind:'lux-dignity-moderation-policy-matrix',passed:true,positive:abuse.length,benign:benign.length,cases},null,2)+'\n');console.log(JSON.stringify({passed:true,positive:abuse.length,benign:benign.length}))
