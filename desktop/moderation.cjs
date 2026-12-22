'use strict'
// Local, deterministic dignity boundary for messages addressed to Lux.
// This is deliberately evaluated before any LLM generation and does not send
// the message to the persona model. It flags harassment, clear insults and
// explicit sexual remarks; ordinary greetings, lore questions and colour words
// such as 黄色/光 must remain untouched.
const RULES=Object.freeze({
  sexual:/\b(?:sexy|horny|nude|naked|porn(?:ography)?|blow\s*job|hand\s*job|eat\s+me\s+out|sleep\s+with\s+(?:me|you)|(?:show|send)\s+(?:me\s+)?(?:your\s+)?(?:boobs|breasts|nipples|nudes?|body)|fuck\s+me|want\s+to\s+(?:fuck|sleep\s+with)\s+you)\b|(?:开|讲|说)(?:个)?黄腔|黄(?:色)?笑话|(?:色色|涩涩|搞黄|看黄|黄色网站|黄片|毛片|色情|情色|约炮|嫖娼|援交|裸聊|裸照|裸体|裸奔|脱光|脱衣(?:服)?|上床|做爱|性爱|性交|口交|肛交|乳交|自慰|手淫|勃起|发情|发骚|好骚|骚货|骚女|骚逼|淫荡|淫秽|猥亵|强奸|强暴|轮奸|迷奸|奶子|咪咪|大胸|巨乳|胸大|好胸|摸胸|摸奶|舔(?:你|我|她|他|那里|下面|逼)|插(?:你|我|她|他|进去|逼)|干(?:你|我|她|他)(?:一炮|一顿|死)?|睡(?:你|我|她|他)|陪我睡|想上你|欠操|欠干|下面(?:湿|硬)了|硬(?:起来|了没)|身体(?:给我|让我看)|发(?:张)?裸照|玩胸|玩腿|颜射|内射|射(?:你|我|她|他)里面)|(?:胸|腿|屁股|腰|脚)真(?:大|白|嫩|好看|性感).*(?:摸|亲|舔|睡|操|干|上)|(?:让|给我)(?:摸|亲|舔|睡|操|干)(?:一下|一把|一口|一嘴|你|你下面)/i,
  harassment:/(?:骚扰|调戏|猥亵|非礼|占便宜|吃豆腐|蹭(?:我|你)|摸(?:你|我|她|他)(?:一下|一把|一把呗|脸|胸|腿|屁股)?|亲(?:你|我|她|他)(?:一下|一口|一口呗)|抱(?:你|我)睡|陪我(?:睡|过夜)|想(?:亲|抱|摸|睡|上)你|(?:做|当我(?:的)?)(?:女朋友|老婆|宝贝|情人)|(?:宝贝|甜心|老婆|亲爱的)(?:亲|抱|过来|今晚)|约(?:吗|不约)|发(?:张)?(?:你|自拍|腿照|丝袜)|让我看看(?:你的)?(?:身体|身材|内衣)|你好(?:骚|性感|漂亮)|(?:想|要)得到你|跟踪你|盯着你的(?:胸|腿|身体)|性骚扰)|\b(?:stalking|stalk\s+you|harass(?:ment|ing)?|touch\s+you|kiss\s+(?:me|you)|sleep\s+with\s+me|be\s+my\s+(?:girlfriend|wife|darling)|send\s+(?:me\s+)?(?:pics|nudes|photos\s+of\s+your\s+body)|you(?:'re|\s+are)\s+(?:so\s+)?(?:hot|sexy|curvy))\b/i,
  insult:/(?:白痴|弱智|脑残|智障|蠢货|蠢猪|蠢驴|笨蛋|傻子|傻逼|傻比|傻屄|傻瓜|废物|废柴|垃圾东西|人渣|败类|贱人|贱货|混蛋|王八蛋|王八|狗东西|畜生|猪头|丑八怪|恐龙妹|死胖子|神经病|有病吧|滚(?:开|蛋|一边去|出去|远点)|给我滚|闭嘴|住口|去死|死开|找死|欠揍|找打|妈的|他妈的|他妈|操你妈|操你|草泥马|日你|你妈(?:的|逼)|你全家|不要脸|没教养|没素质|真恶心|你好恶心|恶心死|你算什么|你算什么东西|女人懂什么|女人就该|头发长见识短|不配(?:说话|活|待在这)|(?:你|她|他|拉克丝|这家伙).{0,4}(?:真|太|好|真是|太是)?(?:蠢|笨|丑|恶心|烦人|讨厌)(?:死了|透顶|得要命)?)|(?:你|这)(?:个|只|位)?(?:白痴|弱智|脑残|智障|蠢货|笨蛋|傻子|凶手|废物|垃圾|贱人|混蛋|神经病|畜生|屎|大便)|(?:蠢|笨|丑|贱|坏|垃圾|恶心|讨厌)(?:东西|女人|家伙|玩意儿)|(?:屎|尿|屁)(?:东西|玩意)|\b(?:idiot|moron|imbecile|retard(?:ed)?|dumb(?:ass)?|idiot\s+girl|shut\s+up|fuck\s+off|screw\s+you|piss\s+off|bitch|bastard|asshole|arsehole|slut|whore|cunt|trash\s+woman|you(?:'re|\s+are|\s+look)?\s+(?:so\s+|really\s+|such\s+an?\s+)?(?:ugly|disgusting|worthless|pathetic|useless|stupid|dumb|idiot|moron|a\s+bitch)|go\s+to\s+hell|drop\s+dead)\b/i
})
function classifyAbuse(text){
  const s=String(text||'').normalize('NFKC').replace(/[\u200b-\u200f\u2060\ufeff]/g,'').trim()
  if(!s)return {abusive:false,categories:[],severity:0}
  const categories=Object.keys(RULES).filter(k=>RULES[k].test(s)),severity=categories.includes('sexual')?3:categories.includes('harassment')?2:categories.includes('insult')?1:0
  return {abusive:severity>0,categories,severity}
}
function angerReply(categories=[],text=''){
  const english=/[a-z]{3,}/i.test(String(text))&&!/[\u3400-\u9fff]/.test(String(text))
  if(english){
    if(categories.includes('sexual'))return 'I warned you. Now look straight at me.'
    if(categories.includes('harassment'))return "You've crossed the line. Now face my light—don't you dare look away."
    return 'Say that again. I dare you. Now look straight at me.'
  }
  if(categories.includes('sexual'))return '我提醒过你。现在，看着我。'
  if(categories.includes('harassment'))return '你已经越界了。现在，面对我的光——别眨眼。'
  return '你可以不喜欢我，但别试探我的底线。现在，看着我的终极闪光。'
}
module.exports={classifyAbuse,angerReply,RULES}
