// Cartoon cel pass for Light. The five prongs and diamond follow the projected
// Light_Collar and Head transforms. Keep the face editable at sticker scale.
import {createCanvas,Path2D} from '@napi-rs/canvas'
const tau=2*Math.PI, {sin,cos,abs,max,min}=Math
const ink='#362443',line='#76547a',gold='#a75731',cream='#fffce9',white='#fff'
const sides=[-1,1]
export function stage(W,H){
 const c=createCanvas(W,H).getContext('2d'),dst=createCanvas(W,H).getContext('2d')
 const q=W/384
 c.scale(q,q);c.lineCap='round';c.lineJoin='round'
 function group(x,y,rot,sx,sy,fn){
   c.save();c.translate(x,y);c.rotate(rot);c.scale(sx,sy);fn();c.restore()
 }
 function path(d,fill,edge,w=3){
   const p=new Path2D(d)
   if(fill){c.fillStyle=fill;c.fill(p)}
   if(edge){c.strokeStyle=edge;c.lineWidth=w;c.stroke(p)}
   return p
 }
 const pen=(d,col=ink,w=3)=>path(d,null,col,w)
 function oval(x,y,w,h,col,edge,l=2){
   c.beginPath();c.ellipse(x,y,w,h,0,0,tau)
   if(col){c.fillStyle=col;c.fill()}
   if(edge){c.lineWidth=l;c.strokeStyle=edge;c.stroke()}
 }
 function grad(x,y,X,Y,...colors){
   const g=c.createLinearGradient(x,y,X,Y)
   colors.forEach((k,i)=>g.addColorStop(i/(colors.length-1),k))
   return g
 }
 const vertical=(a,b,...k)=>grad(0,a,0,b,...k)
 const prism=()=>vertical(35,93,'#e3daf4','#fea9d4','#b8a2ff','#89faff','#f4ffbf')
 const shine=(x,y,r,color=white,stroke,w=1.6,angle=0)=>group(x,y,angle,r,r,()=>{
   path('M0 -1.15 Q.09 -.19 .83 0 Q.12 .1 0 1.15 Q-.12 .1 -.83 0 Q-.09 -.19 0 -1.15Z',color,stroke,w/r)
 })
 function gem(x,y,s,top,bottom){
   group(x,y,0,s,s,()=>{
     path('M0 -38 Q4 -14 24 0 Q7 8 0 31 Q-8 9 -24 0 Q-5 -16 0 -38Z',vertical(-31,27,'#fff8a2','#f6bc44','#ffef91','#cb7224'),ink,2.7)
     path('M-23 0 L-11 1 L0 29 L-3 8 L21 0 L11 -2 L0 -34 L1 -6Z','#d98036')
     path('M0 -23 L13 0 L0 18 L-13 0Z',vertical(-21,17,top,bottom),gold,1.8)
     path('M0 -22 L-5 -1 L-12 0Z M0 17 L4 2 L12 0Z',white)
     path('M0 -22 L5 0 L13 0Z M0 17 L-11 0 L-4 1Z','#704fdc77')
     path('M-12 0 L-3 -4 L4 1 L0 6Z','#d2ffff')
     shine(-5,-6,6)
   })
 }
 // Spread the prongs around the larger cartoon head. Their order is spatial,
 // independent of triangle order in the skin.
 function collar(m,o,t){
   const a=t*tau,T=[...m.tips].sort((a,b)=>a[0]-b[0])
   if(T.length!==5)throw Error('Light collar must have five visible tips')
   const ax=192+(m.charm[0]-.5)*70,ay=225+(m.charm[1]-.84)*124
   for(const [i,[u,v]] of T.entries()){
     const sign=Math.sign(i-2),outer=abs(i-2)===2
     const x=192+(u-.5)*384*(outer?.96:1.28),y=288*v+(outer?7:sign?-21:-14)
     const dx=x-ax,dy=ay-y,h=Math.hypot(dx,dy)
     group(ax,ay,Math.atan2(dx,dy),outer?1.06:.91,h/200,()=>{
       path('M-16 0 L-17 -90 L-24 -117 L-14 -111 L-12 -173 L0 -200 L12 -173 L14 -111 L24 -117 L17 -90 L16 0Z',
            vertical(-198,-68,'#fffed8','#ffd56c','#ef9738','#ffea75','#a34a29'),ink,3.5)
       path('M-14 -4 L-15 -91 L-21 -112 L-5 -97 L0 -196 L2 -5Z','#fff4a3')
       path('M0 -192 L10 -171 L12 -107 L0 -74 L-11 -107 L-9 -171Z',
         vertical(-188,-79,'#fffceb','#8dfaff','#8bb4ff','#eea2ff','#ffe69a','#ffffd0'),gold,1.5)
       path('M0 -187 L0 -82 L10 -108 L8 -167Z','#994ed841')
       path('M-9 -161 L0 -186 L-3 -138 L-8 -123Z M0 -85 L1 -136 L10 -116Z','#ffffffc9')
       const sweep=-131+43*cos(a+i*.66)
       shine(0,sweep,6+3*o.power)
       pen('M-10 -96 L0 -70 L12 -98','#fffdcf',3)
     })
     if(i!==2)shine(x-sign*3,y+6,6.3+3.4*sin(a*2+i),'#fff','#ffc356',1.5)
   }
   group(ax,ay,.02*sin(a),1,1,()=>{
     path('M-99 -19 Q-76 -43 -36 -34 L0 -43 L36 -34 Q76 -43 99 -19 L80 -10 L97 -7 Q64 4 59 25 Q0 67 -59 25 Q-64 4 -97 -7 L-80 -10Z',vertical(-20,43,cream,'#cdcbff','#8176b3'),ink,4)
     for(const s of sides)group(0,0,0,s,1,()=>{
       path('M7 32 L36 -24 L87 -19 L58 -6 L55 24 L28 37Z','#fcf8ff',line,2.5)
       path('M24 -21 L61 -22 L34 18 L26 37 L18 41 L32 9Z','#baa9e0')
       path('M11 2 Q65 -39 115 -67 Q91 -17 42 -6 L28 15 L8 36Z',vertical(-48,16,'#fff59c','#ffb23d','#fff9a2','#e18b39'),ink,3.6)
       path('M28 4 L48 -19 L107 -60 L90 -36Z','#fff7be')
       pen('M74 0 Q44 6 42 29','#e8a942',4)
     })
     path('M-32 -39 L32 -39 L15 4 L0 30 L-15 4Z','#594079',ink)
     gem(0,17,.85,'#ff9dda','#ce2777')
   })
 }
 function eye(s,o,key){
   const lid=max(o.lid,s>0?o.wink||0:0),joy=o.joy||0,sad=o.sad||0,anger=o.anger||0
   const h=min(1.23,o.op)*(1-lid)*(1-.12*joy),sharp=anger*9-sad*5
   const up=(o.asym||0)*s*6
   group(32*s,6-joy*2+up*.23,0,s*(1-s*o.turn*.29),1,()=>{
     // The brow pivots separately so anger and worry survive blinks.
     const y=-28-max(0,o.op-1)*10-o.brow*9+up+anger*3
     const brow='M-19 '+(y+sharp)+' Q-9 '+(y-6)+' 17 '+(y-sharp+1)
     pen(brow,ink,4.6+anger*2);pen(brow,'#966283',1.8)
     if(h>.12){
       group(0,0,-.12-anger*.43+sad*.20,1,h,()=>{
         c.save()
         const edge='M-19 7 C-21 -27 11 -30 19 -13 Q25 -4 19 12 Q6 27 -16 16Z'
         const contour=path(edge,vertical(-21,6,'#d2bfdc','#fff',white))
         c.clip(contour)
         const x=-2+s*o.x*7,y=o.y*7-1
         group(x,y,0,1,1,()=>{
           const magic=o.lit>.48,hot=key==='spark'
           oval(0,0,15.7,21.7,vertical(-19,20,hot?'#402052':'#221857',hot?'#a044d5':magic?'#6259ee':'#3754c1',hot?'#ff8ad8':'#20baf6','#9cfdfa'),ink,2.2)
           oval(0,-3,8.9,14,'#231849')
           path('M-13 6 Q0 20 13 5 Q3 27 -12 11Z',hot?'#ffb2f2':'#7cffff')
           for(let j=-2;j<=2;j++)pen('M'+j*4+' '+(15-j*j*1.1)+' l'+j+' 2','#f8ffff',1.5)
           if(key==='wonder'||key==='stars'||magic)shine(0,1,12,hot?'#ffddeb':'#fffca4')
           oval(-s*6,-9,5.8,6.4,white)
           oval(s*7,5,3.2,3.2,white)
           oval(-s*9,9,1.7,1.7,white)
         })
         c.restore()
         pen('M-14 16 Q4 25 17 13','#904d6f',1.7)
         path('M-20 9 C-25 -19 2 -31 18 -19 L26 -23 L23 -15 L30 -15 Q25 -7 21 -6 L21 2 C14 -26 -13 -19 -20 9Z',ink,ink,1.5)
         pen('M13 -18 L17 -25',ink,3)
       })
     }else{
       const d=joy>.28||o.wink?'M-17 4 Q1 -15 19 0 L24 -3':'M-17 0 Q1 14 19 0 L24 -4'
       pen(d,ink,5);pen('M16 2 L22 3',ink,3)
     }
     if(o.tear&&o.tear>.02){
       const z=o.tear
       oval(5,16,14*z,4*z,'#96eaff','#568cda',1.4)
       group(14,16+z**3*19,0,z,z,()=>{path('M0 -8 C2 0 12 7 1 11 Q-9 10 0 -8Z','#76dbff','#407bc3',2);oval(-1,4,2,3,white)})
     }
   })
 }
 function mouth(o){
   let k=o.open||0,v=o.smile,r=o.round||0
   const w=(9+abs(v)*6+4*k)*(1-.57*r),y=35,h=k*18
   const start='M'+(-w)+' '+(-v*4)
   group(0,y,0,1,1,()=>{
     if(k<.135)pen(start+' Q0 '+v*9+' '+w+' '+(-v*4),ink,3.2)
     else{
       const top=-h*(r*.59+.19)+v*2
       const d='M'+(-w)+' '+(-v*4)+' Q'+(-w)+' '+top+' 0 '+top+' Q'+w+' '+top+' '+w+' '+(-v*4)+' Q'+(w*.85)+' '+(h*.88+2)+' 0 '+(h*.89+1)+' Q'+(-w*.85)+' '+(h*.88+2)+' '+(-w)+' '+(-v*4)+'Z'
       c.save();c.clip(path(d,'#702449'))
       oval(1,h*.9,w*.91,h*.52+1,'#ff758a')
       if(r<.46&&k>.32)path('M-20 '+(top-2)+' h40 v3 Q0 '+(top+5)+' -20 '+(top+1)+'Z',white)
       c.restore();pen(d,ink,2.8)
     }
   })
 }
 function head(m,o,key,t){
   const a=t*tau,tilt=-o.tilt*.87,swing=3*sin(a+.4)
   const cx=192+(m.eye[0]*384-211)*.29-o.turn*6,cy=137+(m.eye[1]*288-137)*.55
   const mx=(m.gem[0]*384-cx)*.40+tilt*21,my=(m.gem[1]*288-72)*.17
   const hair=vertical(-90,82,'#fffef4','#ffefca','#fffef3','#ecdcfe','#b0b4ed')
   group(cx,cy,tilt,1,1,()=>{
     path('M-72 -22 C-103 15 -74 55 -91 76 Q-67 76 -59 60 Q-62 81 -75 86 Q-40 91 -21 67 L12 72 Q45 97 72 81 L57 58 Q75 79 88 69 Q80 56 86 35 L76 -24Z',vertical(-10,88,'#937393','#7166a3','#c3baf7'),ink,4)
     path('M-81 -7 C-86 -79 -49 -96 -10 -91 Q26 -101 54 -77 C83 -56 93 -20 74 28 L47 56 L-70 40Z',hair,ink,4)
     group(o.turn*27,o.pitch*19,0,1,1,()=>{
       path('M-65 -27 Q-76 11 -60 39 Q-49 58 -10 69 Q0 72 10 69 Q56 57 64 28 Q73 -4 60 -46 Q13 -84 -65 -27Z',vertical(-23,64,'#ffb597','#ffe5c6','#ffedda','#ffdbbc'),ink,4)
       path('M-62 0 Q-27 -37 -11 -31 L-20 -15 Q15 -20 42 -45 L62 -15 L52 -57 L-12 -72 L-61 -34Z','#ea907663')
       for(const s of sides){
         group(s*43,30,-.09*s,1,1,()=>{
           oval(0,0,13+(o.blush||0)*5,6+(o.blush||0)*4,o.blush>.35?'#ff928c':'#ffb09b')
           for(let i=-1;i<=1;i++)pen('M'+(i*5+1)+' -2 l-2 4','#ef756e',1.5)
           oval(8,-2,2.6,1.4,white)
         })
         eye(s,o,key)
       }
       path('M-2 23 L1 19 L3 23Z','#e18372')
       mouth(o)
     })
     // Twin tapered locks turn iridescent below the cheeks.
     for(const s of sides)group(0,0,0,s,1,()=>{
       const dx=s*(swing+o.turn*15)
       path('M48 -40 C67 -3 49 22 59 54 Q65 78 '+(57+dx)+' 94 C90 71 75 48 85 23 Q99 -22 60 -66Z',vertical(-35,93,'#fff9d8','#fffff3','#dfccf7','#f29edf','#8af3ff'),ink,3.6)
       path('M74 -20 Q78 9 66 31 Q64 56 '+(65+dx*.5)+' 77 C78 48 69 35 81 13Z',prism())
       pen('M65 -12 Q63 11 61 23','#fff',3.8)
       path('M71 -26 Q86 -29 90 -15 L86 3 L78 9 L78 -9Z',vertical(-20,10,'#ffe577','#e48732'),ink,2.4)
       pen('M80 -20 L85 -14 L82 0','#fff5b2',2)
     })
     group(mx*.63,my,0,1,1,()=>{
       path('M-65 5 Q-79 -48 -44 -74 Q-20 -95 15 -87 L28 -65 Q-2 -42 -19 -39 Q-52 -27 -65 5Z',vertical(-86,-8,'#ffefc4','#fffef1','#f3e1f7','#bec1ff'),ink,3.6)
       path('M-72 -19 Q-86 -55 -45 -79 Q-30 -91 1 -90 Q-35 -84 -44 -66 Q-69 -48 -72 -19Z','#fffdf3')
       path('M-60 -16 Q-52 -40 -14 -56 Q-38 -37 -60 -16Z','#c696b373')
       pen('M-62 -35 Q-51 -63 -26 -73','#efd3ac',2.6)
       path('M-52 -60 Q-34 -84 -10 -86 L-31 -73 L-24 -75 L-49 -53Z',white)
       // Strong diagonal fringe and the gold circlet behind the head symbol.
       path('M8 -84 Q42 -99 65 -62 C76 -46 76 -23 68 -6 Q63 -34 55 -36 Q41 -19 -3 -18 L7 -27 Q-12 -21 -29 -20 Q-3 -44 8 -84Z',vertical(-83,-17,'#fff9d2','#fffef1','#eeddf7','#bfc5f7'),ink,3.4)
       path('M-15 -26 Q30 -46 45 -71 Q33 -44 -15 -26Z M18 -25 Q46 -37 55 -56 Q49 -31 18 -25Z','#d2a8be90')
       path('M34 -65 L46 -73 L35 -60 L47 -67 Q39 -54 25 -50 L30 -59 L19 -51 L27 -66Z',white)
       pen('M55 -36 Q62 -46 61 -53',line,2)
       path('M-73 -39 Q-52 -80 -9 -82 L10 -82 Q52 -85 72 -42 Q47 -73 10 -70 L-11 -70 Q-45 -67 -73 -39Z',vertical(-83,-38,'#ffdb68','#fff3a1','#c6782b'),ink,2.6)
       pen('M-49 -63 Q-27 -83 16 -78','#fff6c6',3.5)
     })
     gem(mx,-70+my,1.08,'#caffff','#1787ef')
     shine(mx-10,-77+my,5+3*(1+cos(a*2)),white)
   })
 }
 function prop(key,t,o,hues){
   const a=t*tau,k=.94+.07*sin(a),b=4*cos(a),y=204+b
   const pink='#ff6185',blue='#66dfff',sun='#ffcb51',purple='#9967f7'
   const color='#'+hues[1]
   const icon=(x,y,f,r=0,s=1)=>group(x,y,r+.05*sin(a),k*s,k*s,f)
   const heart=()=>{path('M0 20 C-53 -10 -13 -34 0 -13 C13 -35 50 -9 0 20Z',vertical(-20,18,'#ffadbe',pink,'#e93d6a'),ink,3.7);oval(-10,-10,4,3,white)}
   const alert=(x,angle)=>icon(x,62+b,()=>{
     path('M-4 6 L-11 -19 Q-12 -32 1 -31 Q11 -31 10 -20 L5 6Z',sun,ink,3.8)
     oval(0,17,6,6,cream,ink,3.4);pen('M-5 -22 l1 7',white,2.5)
   },angle)
   function z(x,Y,n){icon(x,Y,()=>{const d='M-10 -10 L10 -10 L-10 10 L10 10';pen(d,ink,11);pen(d,color,6)},-.14,n)}
   const drop=()=>{path('M0 -25 Q4 -17 14 0 C27 37 -27 31 -14 0Z',vertical(-25,21,white,blue,'#3c83ff'),ink,3.5);oval(-6,7,4,7,white)}
   const twinkles=(x,Y,n,col=sun)=>{shine(x,Y,n*k,col,ink,3.3);shine(x+21,Y-19,8*k,white,ink,2.3)}
   switch(key){
    case 'hello':icon(73,y+4,()=>{
     path('M-12 25 Q-30 5 -24 -5 Q-20 -9 -13 1 L-16 -21 Q-14 -32 -8 -26 L-4 -10 L-2 -33 Q3 -40 7 -32 L7 -11 L13 -26 Q19 -31 21 -22 L16 -5 Q25 -18 28 -11 L23 9 Q19 25 8 30Z','#fff7e4',ink,3.5)
     pen('M-14 1 Q-2 0 2 10','#db9e89',2.7)
     path('M-14 20 Q-2 26 12 21 L15 33 L-13 33Z',sun,ink,3)
     pen('M-32 -11 Q-32 -22 -25 -29 M30 -25 L34 -15',ink,4)
    },-.26+.31*sin(a*3));twinkles(306,68+b,16);break
    case 'idle':twinkles(60,67+b,13,color);shine(319,y,13*k,sun,ink,2.6);break
    case 'listen':for(let j=0;j<3;j++)group(301+j*12,59+b,0,1,.72+j*.25,()=>{pen('M0 -15 Q14 0 0 15',ink,9);pen('M0 -15 Q14 0 0 15',color,4+1.4*cos(a-j))});break
    case 'reply':icon(64,57+b,()=>{path('M-31 -2 Q-30 -26 0 -24 Q32 -24 31 -3 Q31 12 19 14 L24 27 L4 17 Q-31 20 -31 -2Z',white,ink,4);for(let j=-1;j<=1;j++)oval(j*13,-4+3*sin(2*a-j),4,4,purple)});break
    case 'sleep':z(288,75+b,.64);z(316,49+b,.98);z(349,36+b,1.1);break
    case 'wake':case 'surprise':alert(321,.26);if(key==='surprise')alert(57,-.31);else twinkles(57,58-b,18);break
    case 'puzzle':case 'think':icon(key==='think'?62:318,58+b,()=>{
      const d='M-16 -10 C-16 -33 18 -32 17 -12 Q17 -3 6 2 Q0 5 0 11'
      pen(d,ink,17);pen(d,color,10);oval(0,26,6,6,color,ink,3.6)
    },key==='think'?-.28:.22)
    if(key==='think')for(let j=0;j<2;j++)oval(46+22*j,209+j*13+b,7-j,7-j,white,ink,2.8)
    break
    case 'watch':icon(305+10*o.x,y,()=>{pen('M9 9 L29 31',ink,17);pen('M9 9 L29 31',sun,10);oval(0,0,24,24,blue,ink,4);oval(0,0,19,19,'#b9ffff',line,2);pen('M-13 1 Q-13 -9 -4 -12',white,6)},.2*o.x);break
    case 'discovery':icon(311,y,()=>{path('M-28 19 L-28 -21 L-8 -21 L-1 -14 L26 -14 L26 19Z','#f99c33',ink,4);path('M-27 19 L-22 -6 L32 -6 L25 19Z',sun,ink,3);shine(13,-14,16,white,ink,2.6)},.14);break
    case 'read':icon(192,246,()=>{
      path('M-65 -18 L0 -5 L65 -18 L57 25 L0 31 L-57 25Z','#6155b3',ink,4)
      for(const s of sides)group(0,0,0,s,1,()=>{
        path('M0 -8 Q17 -29 59 -26 L51 17 Q23 12 0 28Z',cream,ink,3)
        for(let j=0;j<3;j++)pen('M10 '+(-5+8*j)+' q16 -9 34 -8','#bf946a',2.6)
      })
      path('M24 -19 L32 -22 L32 3 L27 0 L22 7Z',pink,ink,1.5)
    },0,.97);break
    case 'victory':icon(313,y,()=>{oval(0,0,27,27,'#41dba7',ink,4);const d='M-14 0 L-4 10 L16 -12';pen(d,ink,11);pen(d,white,6)});twinkles(52,64,15);break
    case 'concern':icon(308,64+b,drop,.25,.88);break
    case 'sad':for(const s of sides)icon(192+s*121,y+8*s*sin(a),drop,s*.43,.78);break
    case 'smile':case 'thanks':case 'peace':icon(key==='thanks'?192:316,key==='thanks'?239:y,heart,.09,key==='thanks'?1.3:1);if(key==='smile')icon(64,61-b,heart,-.29,.73);if(key==='peace')twinkles(64,57-b,14,'#7effeb');break
    case 'laugh':for(const s of sides)icon(192+s*131,62+b,drop,-s*1.1,.67);break
    case 'wonder':case 'stars':case 'proud':twinkles(58,61+b,20);twinkles(320,y,16,color);if(key!=='proud')twinkles(320,57-b,18,purple);break
    case 'doubt':for(let j=0;j<3;j++)oval(295+j*19,53+b+3*sin(a-j),6.7,6.7,white,ink,3.4);break
    case 'warn':alert(63,-.19);break
    case 'spark':icon(310,60+b,()=>{
      for(let j=0;j<4;j++)group(0,0,j*tau/4,1,1,()=>{const d='M5 -21 Q6 -7 21 -5';pen(d,ink,13);pen(d,'#ff5266',7)})
    },.23,1.13);shine(59,y,18*k,'#bf73ff',ink,3);break
    case 'barrier':icon(317,y,()=>{path('M0 -32 L26 -19 Q28 14 0 32 Q-28 14 -26 -19Z',vertical(-28,28,white,blue,'#6555fa'),ink,4);shine(0,-2,18,white,ink,2)});break
    case 'binding':icon(312,y,()=>{for(const s of sides)group(0,0,s*.72,1,1,()=>{oval(0,0,12,31,null,ink,9);oval(0,0,12,31,null,blue,4.7)});shine(0,0,15,white,'#6244a9',1.8)},a);break
    case 'orb':icon(305+13*cos(a),y+9*sin(a),()=>{oval(0,0,24,24,vertical(-20,19,'#b2fcff',purple,'#473fa9'),ink,3.2);oval(0,0,36,9,null,ink,7);oval(0,0,36,9,null,blue,3);shine(-7,-10,11)},-.36);break
    case 'change':for(let j=0;j<4;j++)group(192+cos(a+j*tau/4)*133,138+sin(a+j*tau/4)*113,a,1,1,()=>{path('M0 -17 L11 0 L0 17 L-11 0Z',[pink,blue,sun,'#5ce69f'][j],ink,3);shine(-2,-3,6)});break
    case 'focus':icon(192,238,()=>{path('M-113 3 L-4 -8 L109 -6 L4 7Z',sun,ink,3);shine(0,0,30,'#ffed82',ink,3);shine(0,0,19,white)},-.1);break
   }
 }
 return (key,t,o,m,hues)=>{
   c.clearRect(0,0,384,288)
   collar(m,o,t)
   head(m,o,key,t)
   prop(key,t,o,hues)
   // A narrow white die-cut edge remains readable on both light and dark
   // surfaces. No matte outside the contour. The encoder reserves a transparent index.
   dst.clearRect(0,0,W,H)
   for(let j=0;j<12;j++)dst.drawImage(c.canvas,Math.round(3.6*q*cos(tau*j/12)),Math.round(3.6*q*sin(tau*j/12)))
   dst.globalCompositeOperation='source-in'
   dst.fillStyle=white;dst.fillRect(0,0,W,H)
   dst.globalCompositeOperation='source-over'
   dst.drawImage(c.canvas,0,0)
   return dst.canvas
 }
}

