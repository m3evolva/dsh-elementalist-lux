// Each pose is a periodic performance. Angles are radians. 'lid' closes both
// eyes and 'wink' closes only one. Camera framing never switches out the mesh.
const tau=Math.PI*2,clamp=x=>Math.min(1,Math.max(0,x))
const smooth=x=>clamp(x)**2*(3-2*clamp(x))
export const hues={
 hello:['243d85','96f3ff','ffcf80'],idle:['374e7f','a7dcff','f6c7a0'],listen:['163465','63f2ef','d3b2ff'],reply:['2c357b','bfabff','f7e29e'],sleep:['171e52','9694fa','a4d7ff'],wake:['d4735a','fff4aa','ff9fb2'],
 think:['2e246b','a8b4ff','f3be72'],watch:['125671','69ffff','88c0ff'],discovery:['096983','62fff1','fdee9d'],read:['8d4433','ffc487','fff7b7'],victory:['b77336','ffdf7e','fff7cb'],concern:['54446a','efa6cf','ffa886'],
 smile:['b05068','ffad96','ffeb9f'],laugh:['be5645','fff392','ffa783'],wonder:['4433a1','88fcff','ff9feb'],surprise:['1d5784','a3ffff','fff1ab'],thanks:['95456c','ffc1d5','fff2ae'],proud:['663788','f5b7ff','fff094'],
 puzzle:['4853a1','8bd9ff','f9c1ff'],sad:['1b3963','70c7ef','a0baff'],doubt:['414564','c8dcf3','b9b7dc'],warn:['8d3329','ffac61','ffd8a1'],spark:['8c123c','ff5c44','ffd171'],peace:['236e78','6ffae0','fff09e'],
 change:['78349e','7defff','ff99eb'],binding:['253284','97f9ff','f4e2a2'],barrier:['046e88','79ffff','c3eeff'],orb:['5429ab','c2b4ff','75efff'],focus:['aa5922','ffe786','f9ffff'],stars:['132c66','9ad7ff','f3e9b4']
}
export function pose(key,t){
 const n=Object.keys(hues).indexOf(key)
 const a=t*tau,s=Math.sin(a),c=Math.cos(a),p=.5-.5*c,j=Math.sin(a*2),k=Math.cos(a*2),l=Math.sin(a*3)
 const gate=(l,m,r,h)=>smooth((t-l)/(m-l))*smooth((h-t)/(h-r))
 const pulse=(t0,w)=>Math.exp(-((Math.sin((t-t0)*Math.PI)/(Math.PI*w))**2))
 const blink=offset=>smooth((pulse(offset,.035)-.062)/.85)
 const beat=gate(.06,.27,.54,.94),click=gate(.12,.225,.43,.84),soft=gate(.04,.38,.58,.98)
 const wave=gate(.1,.35,.72,.93)
 const o={turn:.09*s,tilt:.034*s,pitch:.022*c,chest:(n%2?-1:1)*(.135+.026*s),halo:.05*s,lean:.012*s,breathe:.005*s,
   x:0,y:0,op:1,brow:.18,lid:blink(.64+(n%6)*.036),smile:.19,lit:0,power:.15+.35*p}
 switch(key){
 case 'hello':Object.assign(o,{turn:-.23+.29*beat,tilt:-.08+.16*beat,pitch:.13*pulse(.27,.14)-.035,x:.24*(1-beat),smile:.34+.46*beat,open:.48*pulse(.46,.08)+.33*pulse(.6,.055),brow:.42*beat,joy:.35*beat,blush:.18});break
 case 'idle':Object.assign(o,{turn:.17+.12*s,tilt:.05*c,pitch:-.06+.045*s,smile:.25,x:.42*Math.tanh(3*j),y:-.25+.2*c,brow:.30,lid:blink(.35)});break
 case 'listen':Object.assign(o,{turn:-.15+.17*s,tilt:-.1-.22*beat,pitch:.1*j*wave,op:1.04+.08*p,brow:.25+.32*p,smile:.11+.18*c,x:.33-.32*beat,asym:.45*beat});break
 case 'reply':Object.assign(o,{turn:.03+.22*s,tilt:.11*c,pitch:.05*j,brow:.24+.34*beat,smile:.32+.32*wave,round:.8*pulse(.48,.14),open:wave*(.13+.68*(.5-.5*Math.cos(6*a))),x:-.27*s});break
 case 'sleep':Object.assign(o,{turn:-.21,tilt:.23+.045*s,pitch:.175+.044*c,lid:1,smile:.14+.12*p,sad:.2,brow:-.21,open:.13*p,round:.75,breathe:.011*s});break
 case 'wake':Object.assign(o,{turn:.25-.4*beat,tilt:.23-.28*beat,pitch:.2-.35*click,lid:Math.max(1-gate(.09,.29,.64,.94),blink(.39)),brow:.65*click,op:1.25,open:.77*beat,round:1,x:-.48*wave,power:click});break
 case 'think':Object.assign(o,{turn:.14+.21*s,pitch:-.08-.11*beat,tilt:.14*c,x:.64*Math.tanh(3*j),y:-.43*beat,op:.87+.08*s,brow:.26,asym:.68*c,smile:-.24,round:.62,open:.13*p});break
 case 'watch':Object.assign(o,{turn:.46*s,tilt:.055*j,x:.8*Math.sin(a+.62),y:.17*k,pitch:.054*k,brow:-.18+.32*wave,smile:.02,op:.78+.29*p,lid:blink(.52)});break
 case 'discovery':Object.assign(o,{turn:-.36+.52*click,tilt:.22-.39*beat,pitch:.135-.21*click,x:.42+.25*click,y:.23-.54*click,brow:.37+.51*beat,asym:.39,smile:.42*wave,open:.18+.68*click,round:.74*click,op:1.06+.24*click,power:click});break
 case 'read':Object.assign(o,{turn:-.15+.15*s,pitch:.21+.035*c,tilt:.065*s,brow:.14,op:.83,y:.74,x:1.34*(t*3%1-.5),smile:.15+.18*beat,open:.15*(1+k),lid:Math.max(blink(.33),blink(.66),blink(0))});break
 case 'victory':Object.assign(o,{turn:-.13-.16*s,tilt:.065+.18*beat,pitch:.15*pulse(.27,.13)-.05,brow:.5,smile:.7+.29*beat,open:.43*beat,joy:.7,blush:.27,wink:gate(.23,.32,.45,.61),power:click});break
 case 'concern':Object.assign(o,{turn:.19-.34*wave,pitch:.085+.035*j,tilt:-.11-.09*c,brow:.16,sad:.87,op:1.05-.28*beat,smile:-.64,round:.37,open:.21*p,x:-.62*c,y:.41*beat});break
 case 'smile':Object.assign(o,{turn:-.19+.2*s,tilt:.09+.12*soft,pitch:.04*c,smile:.65+.35*soft,op:.9,joy:.85,lid:gate(.26,.39,.56,.72),blush:.45+.2*p,brow:.56,open:.13+.12*p});break
 case 'laugh':Object.assign(o,{turn:.23+.1*s,tilt:-.15+.08*j,pitch:-.17*wave+.08*l,breathe:.011*l,op:.7,joy:1,smile:1,brow:.55,blush:.56,open:.46+wave*(.4+.29*l),lid:gate(.02,.22,.76,.99)});break
 case 'wonder':Object.assign(o,{turn:.4-.64*p,pitch:-.12-.1*p,tilt:.18*s,x:.72*c,y:-.53,op:1.3,brow:.75,open:.43+.28*wave,round:.45,smile:.39,lit:.42*soft,blush:.26});break
 case 'surprise':Object.assign(o,{turn:-.21+.37*click,pitch:.06-.27*click,tilt:.115*j,x:.55*s,y:-.32*click,op:1+.42*click,brow:.98*beat,open:.16+.92*click,round:1,smile:-.19,lean:-.05*click,power:click});break
 case 'thanks':Object.assign(o,{turn:-.13+.21*p,tilt:.12*c,pitch:.24*soft,lid:gate(.11,.33,.59,.88),brow:.51,joy:.65,smile:.73,blush:.73,open:.35*pulse(.095,.06),breathe:-.018*p});break
 case 'proud':Object.assign(o,{turn:-.39+.23*p,pitch:-.18+.1*c,tilt:-.12+.13*s,asym:.73,op:.81,x:.65-.28*p,y:.35,smile:.73+.2*beat,wink:gate(.31,.41,.5,.63),brow:.16});break
 case 'puzzle':Object.assign(o,{turn:.17*c,tilt:.31*Math.tanh(2*c),pitch:.04*s,x:-.75*c,y:-.46*wave,smile:-.33,asym:.87*c,brow:.4,round:.75,open:.36*beat,sad:.29,op:1.11});break
 case 'sad':Object.assign(o,{turn:-.26+.21*p,pitch:.13+.11*p,tilt:.13+.08*p,sad:1,op:.85,x:-.54*s,y:.45,smile:-.94,brow:.23,tear:gate(.14,.79,.84,.96),lid:gate(.64,.78,.86,.99),blush:.41});break
 case 'doubt':Object.assign(o,{turn:.21+.26*beat,pitch:-.09+.09*s,tilt:.14*c,x:-.87+.22*c,brow:.07,asym:.64+.58*beat,smile:-.27,op:.80-.13*beat,anger:.24});break
 case 'warn':Object.assign(o,{turn:-.31+.22*s,tilt:-.12+.09*j,pitch:.06+.08*c,x:.53,smile:-.55,op:.84-.21*beat,anger:.61,asym:.4,brow:.01,open:.32*wave*(1+k),blush:.24,power:beat});break
 case 'spark':Object.assign(o,{turn:-.17+.23*click,pitch:.18-.19*click,tilt:-.05+.08*beat,x:.12-.2*click,y:-.43+.19*beat,op:.65+.54*click,anger:1,brow:-.08,smile:-.88,open:.09+.91*click,round:.31,lit:.87*click,blush:.48,lid:blink(.095),power:click,halo:.1*j});break
 case 'peace':Object.assign(o,{turn:.29-.38*wave,tilt:.12*s,pitch:.16*beat-.07,smile:.26+.37*beat,joy:.35+.44*p,lid:gate(.18,.36,.64,.83),blush:.34,brow:.45,open:.33*pulse(.16,.1)});break
 case 'change':Object.assign(o,{turn:.52*s,pitch:.11*c,tilt:-.2*s,x:.56*s,brow:.43,open:.32,lit:soft,smile:.49,lid:gate(.1,.27,.4,.56),power:soft,halo:.12*s});break
 case 'binding':Object.assign(o,{turn:.37-.31*beat,tilt:-.13*c,pitch:.11*beat,x:-.59+.47*beat,smile:-.18,op:.72+.33*click,anger:.44,open:.48*click,lit:.52*click,power:click});break
 case 'barrier':Object.assign(o,{turn:-.35+.21*s,tilt:.11*s,pitch:-.1+.12*c,x:.53,smile:.28+.28*beat,brow:.14,open:.31*click,lit:.31*beat,power:beat});break
 case 'orb':Object.assign(o,{turn:-.4+.63*wave,pitch:-.05+.14*j,tilt:.19*s,x:-.63+1.28*wave,y:.54*j,asym:.41,smile:.5,op:1.03,lit:.41*beat,power:beat});break
 case 'focus':Object.assign(o,{turn:.27-.35*beat,pitch:.17-.22*beat,tilt:-.09+.06*s,smile:0,op:.78+.24*beat,anger:.42,brow:.22,open:.56*beat,lit:beat,power:beat,lid:gate(.05,.15,.21,.31)});break
 case 'stars':Object.assign(o,{turn:-.1+.45*s,tilt:.09*j,pitch:-.21+.08*c,x:.71*s,y:-.65,brow:.37,smile:.37+.15*s,op:1.16,lit:.29*p,open:.22*beat});break
 }
 return o
}

