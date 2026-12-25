/* The visit story: up to four pictures (1080 x 1920) a customer can play with and share.
   Used by customer.html and by the landing demo. It fills the screen; everything is drawn on one canvas, so the shared picture is what they see.
   shortcut: the card side is drawn here again, next to the 3D card in customer.html; keep both alike when the card design changes. */
function StampinStory(ui){
const palettes={berry:['#632552','#a44b77','#ee9474'],forest:['#18392e','#4e8060','#b2c592'],aurora:['#263c9c','#985ca4','#eeab66'],ocean:['#243e9b','#2787bb','#7ad8da'],amber:['#834328','#be7540','#f2c27c'],graphite:['#25272d','#585d68','#a9aab0']};
const DAY=['Senin','Selasa','Rabu','Kamis','Jumat','Sabtu','Minggu'],PART=['pagi hari','jam makan siang','sore hari','malam hari'];
const HINTS=['Ambil koinnya, lalu lempar','Ketuk hari lain untuk melihat jumlahnya','Ketuk koinnya untuk membuka julukanmu','Gerakkan kartunya, ketuk untuk menukar'];
const state={slide:3,mode:'light',theme:'aurora'};
let data=null,first=3,busy=0,isOpen=false;
/** Turns the visit counts (day x part of day) into the texts of the slides. */
function facts(visits){const days=visits.map(row=>row.reduce((a,b)=>a+b,0)),parts=PART.map((_,h)=>visits.reduce((a,row)=>a+row[h],0)),total=days.reduce((a,b)=>a+b,0),best=days.indexOf(Math.max(...days)),part=parts.indexOf(Math.max(...parts));
 const nickname=total<3?'Wajah Baru':days[best]*3>=total&&days[best]>1?'Si Paling '+DAY[best]:parts[part]*2>=total?['Anak Pagi','Anak Makan Siang','Anak Sore','Anak Malam'][part]:'Langganan Setia';
 return {total,days,busy:best,nickname,dayPart:PART[visits[best].indexOf(Math.max(...visits[best]))]}}
const canvas=ui.canvas,FONT='Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',TAU=Math.PI*2;
const still=matchMedia('(prefers-reduced-motion: reduce)');
function loadArt(src){return new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=reject;image.src=src})}
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v)),ease=t=>1-(1-clamp(t))**3,mixn=(a,b,t)=>a+(b-a)*t;
const dark=()=>state.mode==='dark',ink=()=>dark()?'#f4f3ef':'#232422',soft=()=>dark()?'#b1b1ac':'#62645c';
function layer(w=1080,h=1920){const e=document.createElement('canvas');e.width=w;e.height=h;return e}
function write(c,t,x,y,size,color,{align='left',weight=400,max=920}={}){c.fillStyle=color;c.textAlign=align;c.font=`${weight} ${size}px ${FONT}`;const w=c.measureText(t).width;if(w>max)c.font=`${weight} ${size*max/w}px ${FONT}`;c.fillText(t,x,y)}
/** Draws `work` faded in and rising a little; p goes 0..1. */
function rise(c,p,work){if(p<=0)return;const a=c.globalAlpha;c.save();c.globalAlpha=a*ease(p);c.translate(0,(1-ease(p))*36);work();c.restore()}
function mix(colors,t){const n=Math.min(colors.length-2,Math.floor(t*(colors.length-1))),f=t*(colors.length-1)-n,p=s=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16)),a=p(colors[n]),b=p(colors[n+1]);return `rgb(${a.map((v,i)=>Math.round(v+(b[i]-v)*f))})`}

/* Background: the stamp dots. Every slide has its own shape; the dots grow and shrink from one shape into the next. */
const FIELD=[
 (x,y)=>1.02-Math.abs(y-1190-Math.sin(x/250)*70)/430,
 (x,y)=>Math.max(.8-Math.hypot((x-1080)/800,(y-60)/620),.42-Math.abs(y-1330)/420),
 (x,y)=>1.15-Math.abs(Math.hypot(x-540,y-640)-300)/150,
 (x,y)=>.95-Math.abs(y-960+(x-540)*.35)/520,
];
const DOTS=[];for(let row=-7,step=30;row*step*.87<1530;row++)for(let x=-1020+(row&1)*step/2;x<2100;x+=step){const y=row*step*.87;DOTS.push({x,y,b:Math.floor(clamp(x/1080*.7+y/1920*.3)*23.9),m:clamp((1500-y)/160),f:FIELD.map(f=>clamp(f(x,y)))})}
let BUCKETS=[],backdrops=[];
/** Where the 1080 x 1920 slide sits on the canvas: `k` pixels per unit, moved by ox, oy. The background always fills the whole canvas. */
let view={w:1080,h:1920,k:1,ox:0,oy:0};
const place=(c,v)=>c.setTransform(v.k,0,0,v.k,v.ox*v.k,v.oy*v.k);
const touch={x:540,y:900,on:false,power:0},ripples=[];
function ripple(x,y,power=1){if(still.matches||ripples.length&&clock-ripples.at(-1).at<.14)return;ripples.push({x,y,power,at:clock});if(ripples.length>3)ripples.shift()}
/** Paper, dots and business name of one slide, drawn once and reused for every frame. */
function backdrop(slide,v){const e=layer(v.w,v.h),c=e.getContext('2d'),g=c.createLinearGradient(0,0,v.w,v.h);
 (dark()?['#1b1c20','#131417','#0f1012']:['#fbfaf6','#f1f0ea','#e6e5df']).forEach((s,i)=>g.addColorStop(i/2,s));c.fillStyle=g;c.fillRect(0,0,v.w,v.h);place(c,v);
 BUCKETS.forEach((list,b)=>{c.fillStyle=colors[b];c.beginPath();for(const d of list){const s=d.f[slide]*d.m;if(s<.06)continue;const r=s*13.5;c.moveTo(d.x+r,d.y);c.arc(d.x,d.y,r,0,TAU)}c.fill()});
 footer(c);return e}
/** Dots near the finger or under a ripple grow; all others stay as they are in the backdrop. */
function glowDots(c){
 const near=touch.power*(state.slide===1?.3:1),waves=ripples.map(w=>{const age=clock-w.at;return {x:w.x,y:w.y,r:age*1050,k:w.power*Math.exp(-age*2.6)}}).filter(w=>w.k>.08);
 if(near<.05&&!waves.length)return;
 BUCKETS.forEach((list,b)=>{let any=false;
  for(const d of list){let g=0;
   if(near>=.05){const dx=d.x-touch.x,dy=d.y-touch.y,q=dx*dx+dy*dy;if(q<110000)g+=near*.75*Math.exp(-q/44000)}
   for(const w of waves){const dx=d.x-w.x,dy=d.y-w.y,e=(Math.sqrt(dx*dx+dy*dy)-w.r)/85;if(e>-1.7&&e<1.7)g+=w.k*.7*Math.exp(-e*e)}
   if(g<.07)continue;const s=(d.f[state.slide]+g)*d.m;if(s<.06)continue;if(!any){any=true;c.fillStyle=colors[b];c.beginPath()}
   const r=Math.min(1.08,s)*13.5;c.moveTo(d.x+r,d.y);c.arc(d.x,d.y,r,0,TAU)}
  if(any)c.fill()})}

/* The stamp from the loyalty card, drawn once per size. */
function coin(face,d,gold,label,size=.62){const e=layer(d+20,d+26),c=e.getContext('2d'),o=10,g=cs=>{const l=c.createLinearGradient(o,o,o+d,o+d);cs.forEach((s,i)=>l.addColorStop(i/(cs.length-1),s));return l},disc=(r,f,s,y=0)=>{c.beginPath();c.arc(o+d/2,o+d/2+y,r,0,7);c.fillStyle=f;c.fill();if(s){c.strokeStyle=s;c.lineWidth=Math.max(1.5,d/160);c.stroke()}};
 if(d<300)disc(d/2,gold?'#976b32':'#8d775a',null,d*.03);disc(d/2,g(gold?['#ffefb4','#c99c4e','#fff0b5','#ac762d']:['#fff6df','#d8c1a0','#a8967c','#f3e4cd','#bba88b']),gold?'#ffefb4':'#f9ebd3');disc(d*.41,g(gold?['#f9e2a6','#ca9c45','#f9e3a0']:['#ead8bd','#c9b294','#efe1c9']),'#8e765777');
 if(label)label.forEach(([t,size,y])=>write(c,t,o+d/2,o+d*y,d*size,'#4a3413',{align:'center',weight:500,max:d*.7}));
 else{c.globalAlpha=.8;c.drawImage(face,o+d*(1-size)/2,o+d*(1-size)/2,d*size,d*size)}return e}
const hex=(a,b,t)=>'#'+[1,3,5].map(i=>Math.round(mixn(parseInt(a.slice(i,i+2),16),parseInt(b.slice(i,i+2),16),t)).toString(16).padStart(2,'0')).join('');
function tint(face,color){const e=layer(200,200),c=e.getContext('2d');c.drawImage(face,0,0,200,200);c.globalCompositeOperation='source-in';c.fillStyle=color;c.fillRect(0,0,200,200);return e}
/** The stamp stack of the dashboard chart. One visit is `unit` high and built from thin coins; `shift(k)` moves group k, null hides it. */
const sprites=new Map();
function stack(c,x,base,visits,w,unit,[c1,c2],mark,shift){
 // Groups of three thin coins; with many visits a coin stands for more than one, the height stays true.
 const ry=w*.25,groups=visits&&Math.max(1,Math.round(visits*unit/60)),step=visits*unit/groups;
 for(let k=0;k<groups;k++){const move=shift(k);if(!move)continue;const key=[c1,visits,k].join();
  if(!sprites.has(key))sprites.set(key,coins3(k,groups,step,w,c1,c2,k===groups-1?mark:null));
  const a=c.globalAlpha;c.globalAlpha=a*move.alpha;c.drawImage(sprites.get(key),x-w/2-4,base-(k+1)*step-ry-4+move.y);c.globalAlpha=a}}
function coins3(k,groups,step,w,c1,c2,mark){
 const rx=w/2,ry=w*.25,x=rx+4,base=step+ry+4,h=step/3,rows=groups*3,e=layer(Math.ceil(w+8),Math.ceil(step+ry*2+8)),c=e.getContext('2d'),shade=c.createLinearGradient(x-rx,0,x+rx,0);[[0,'#0000004d'],[.26,'#ffffff4d'],[.56,'#ffffff00'],[1,'#00000059']].forEach(s=>shade.addColorStop(...s));
 const arc=(y,color)=>{c.strokeStyle=color;c.lineWidth=2;c.beginPath();c.ellipse(x,y,rx-1,ry,0,0,Math.PI);c.stroke()};
 for(let i=0;i<3;i++){const y=base-i*h;
  c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI);c.lineTo(x-rx,y-h);c.ellipse(x,y-h,rx,ry,0,Math.PI,0,true);c.closePath();c.fillStyle=hex(c2,c1,(k*3+i+1)/rows);c.fill();c.fillStyle=shade;c.fill();arc(y-1,'#00000055');arc(y-h+1.5,'#ffffff66')}
 const y=base-step,top=hex(c2,c1,(k+1)/groups),g=c.createLinearGradient(x-rx*.6,y-ry,x+rx*.6,y+ry);g.addColorStop(0,hex(top,'#ffffff',.42));g.addColorStop(.55,top);g.addColorStop(1,hex(top,c2,.28));
 c.beginPath();c.ellipse(x,y,rx,ry,0,0,TAU);c.fillStyle=g;c.fill();c.strokeStyle='#ffffff99';c.lineWidth=2;c.stroke();c.beginPath();c.ellipse(x,y,rx*.84,ry*.84,0,0,TAU);c.strokeStyle='#0000002b';c.stroke();
 if(mark){const s=w*(data.plainIcon?.46:.6);c.drawImage(mark,x-s/2,y-s*.25,s,s*.5)}return e}
const stampAt=(c,art,x,y,d,turn=0)=>{const k=d/(art.width-20);c.save();c.translate(x,y);if(turn)c.rotate(turn);c.drawImage(art,-art.width*k/2,-(d/2+10*k),art.width*k,art.height*k);c.restore()};

/** One side of the loyalty card, 880 x 541 in the middle of a 1080 x 760 layer. The card number and the customer's name are never drawn. */
function cardSide(rec,backSide,mark,icon){
 const layerOut=layer(1080,760),c=layerOut.getContext('2d'),W=880,H=W/1.625;
 const theme={
 aurora:['#2f49ac','#30337f','#9c466e','#e89059','#af6fd4','#e7ab71'],
 forest:['#133b32','#30594a','#497458','#a0b982','#658d65','#658d65'],
 berry:['#642657','#873d76','#b25464','#ef916e','#c76488','#ef916e'],
 ocean:['#102858','#175789','#339fbd','#6ed1ed','#353cbd','#339fbd'],
 amber:['#7a3e22','#b16a31','#d09a54','#e7b076','#713a32','#d09a54'],
 graphite:['#272b32','#44474d','#777b81','#777c86','#12131a','#777b81']
 }[rec.theme]||['#2f49ac','#30337f','#9c466e','#e89059','#af6fd4','#e7ab71'];
 const rr=(x,y,w,h,r,fill,stroke)=>{c.beginPath();c.roundRect(x,y,w,h,r);if(fill){c.fillStyle=fill;c.fill()}if(stroke){c.strokeStyle=stroke;c.lineWidth=1.8;c.stroke()}};
 const linear=(x,y,X,Y,colors)=>{const g=c.createLinearGradient(x,y,X,Y);colors.forEach((s,i)=>g.addColorStop(i/(colors.length-1),s));return g};
 const text=(t,x,y,size,color='#fff',align='left',maxWidth)=>{c.font='400 '+size+'px '+FONT;c.fillStyle=color;c.textAlign=align;c.textBaseline='alphabetic';if(maxWidth)c.fillText(t,x,y,maxWidth);else c.fillText(t,x,y)};
 const rad=(x,y,r,color)=>{const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');return g};
 // Original dark shell, inset textured gradient, identical card proportions.
 function shell(backSide){
  c.shadowColor='#24212648';c.shadowBlur=48;c.shadowOffsetY=28;rr(0,0,W,H,53,linear(0,0,W,H,['#363539','#29292a','#171719']));c.shadowBlur=0;c.shadowOffsetY=0;
  rr(0,0,W,H,53,null,'#555359');
  const top=backSide?123:156,outer=21;
  text(rec.business,56,backSide?79:72,backSide?38:47,'#fff','left',backSide?670:530);
  if(backSide)text(rec.earned+'/'+rec.goal+' Stamp',W-55,79,30,'#e5e1dd','right');
  else {text(rec.bio,57,111,25,'#aaa','left',640);text(rec.level||'',W-56,70,29,'#fff','right',220);text('Level '+(rec.levelNo||rec.cycle),W-56,108,23,'#d3d0cd','right')}
  c.save();c.beginPath();c.roundRect(outer,top,W-outer*2,H-top-outer,44);c.clip();
  c.fillStyle=linear(outer,top,W,H,[theme[0],theme[1],theme[2]]);c.fillRect(outer,top,W,H-top);
  for(const [x,y,r,col] of [[W*.79,top+(H-top)*.37,W*.52,theme[3]],[W*.08,top+(H-top)*.08,W*.57,theme[4]],[W*.99,H,W*.45,theme[5]]]){c.fillStyle=rad(x,y,r,col);c.fillRect(outer,top,W,H-top)}
  if(backSide){c.fillStyle=linear(0,top,W,H,['#17162375','#181824a1']);c.fillRect(outer,top,W,H-top)}
  if(rec.finish==='pearl'||rec.finish==='prism'||rec.finish==='chrome'){c.fillStyle=linear(0,top,W,H,['#ffffff00',rec.finish==='prism'?'#a9d8f866':'#f5f2e877','#ffffff00']);c.fillRect(outer,top,W,H-top)}
  for(const odd of [0,1]){c.fillStyle=odd?'#ffffff12':'#0000000b';let seed=backSide?321:191;for(let i=0;i<18000;i++){seed=(seed*1664525+1013904223)>>>0;const x=outer+seed%(W-outer*2);seed=(seed*1664525+1013904223)>>>0;const y=top+seed%(Math.floor(H-top-outer));if(i%2===odd)c.fillRect(x,y,1.5,1.5)}}
  if(!backSide){c.strokeStyle='#fff3';c.lineWidth=2;for(let i=0;i<22;i++){c.beginPath();c.ellipse(W*1.17,H*.99,65+i*33,38+i*21,-.35,0,Math.PI*2);c.stroke()}}
  c.restore();rr(outer,top,W-outer*2,H-top-outer,44,null,'#ffffff39');return top;
 }
 c.translate(540-W/2,380-H/2);const top=shell(backSide);
 if(backSide){
 const cols=rec.goal<=6?3:rec.goal<=12?Math.ceil(rec.goal/2):rec.goal<=15?5:7,rows=Math.ceil(rec.goal/cols);
 const zoneX=49,zoneY=top+26,zoneW=W-98,zoneH=H-top-55,cellW=zoneW/cols,cellH=zoneH/rows;
 const d=Math.min(151,cellW-14,cellH-14),r=d/2;
 for(let i=0;i<rec.goal;i++){
  const x=zoneX+(i%cols)*cellW+(cellW-d)/2,y=zoneY+Math.floor(i/cols)*cellH+(cellH-d)/2,filled=i<rec.earned,last=i===rec.goal-1;
  if(filled){
   c.shadowColor='#100c1a70';c.shadowBlur=9;c.shadowOffsetY=5;
   rr(x,y+4,d,d,r,last?'#976b32':'#8d775a');c.shadowBlur=0;c.shadowOffsetY=0;
   const metal=linear(x,y,x+d,y+d,last?['#ffefb4','#c99c4e','#fff0b5','#ac762d']:['#fff6df','#d8c1a0','#a8967c','#f3e4cd','#bba88b']);
   rr(x,y,d,d,r,metal,last?'#ffefb4':'#f9ebd3');
   rr(x+d*.09,y+d*.09,d*.82,d*.82,r*.82,linear(x,y,x+d,y+d,last?['#f9e2a6','#ca9c45','#f9e3a0']:['#ead8bd','#c9b294','#efe1c9']),'#8e765777');
   c.globalAlpha=.76;const k=data.plainIcon?.47:.64;c.drawImage(icon,x+d*(1-k)/2,y+d*(1-k)/2,d*k,d*k);c.globalAlpha=1;
  }else{
   rr(x,y,d,d,r,linear(x,y,x+d,y+d,last?['#655034','#292234']:['#151427aa','#15142745']),last?'#e7be7a88':'#ffffff35');
   rr(x+d*.13,y+d*.13,d*.74,d*.74,r*.74,null,last?'#e7b66c45':'#ffffff25');
   text(String(i+1),x+r,y+r+d*.08,d*.24,last?'#ffe4a9':'#e7dfe2bd','center');
  }
 }
 }else{
 // Same contact chip visual; masked identification is intentionally nonfunctional on public art.
 const chipX=W-54-106,chipY=top+36;
 rr(chipX,chipY,106,80,13,linear(chipX,chipY,chipX+106,chipY+80,['#71624f','#e9d6aa','#b19a74']), '#f9e8c166');
 for(let row=0;row<2;row++)for(let col=0;col<3;col++){const x=chipX+5+col*33,y=chipY+5+row*35;rr(x,y,30,32,3,linear(x,y,x+30,y+32,['#ffedc5','#c3ad84','#f4e0b8','#b19a73']))}
 text('CARD ID',58,top+54,20,'#eee9e6');
 text('•••• •••• ••••',58,top+91,33,'#fff');
 const progress=rec.earned+'/'+rec.goal;
 text(progress,54,H-100,92,'#fff','left',420);
 c.font='400 92px '+FONT;const pWidth=Math.min(c.measureText(progress).width,420);
 text('Stamp',64+pWidth,H-102,38,'#fff');
 text(rec.reward,56,H-51,27,'#fff','left',W-185);
 c.drawImage(mark,W-134,H-130,92,92);
 }
 return layerOut}
let art=null,colors=[],token=0;
async function prepare(){const mine=++token,{record}=data,[face,stamp]=await Promise.all([loadArt(data.face),loadArt(data.icon)]),size=data.plainIcon?.47:.62;
 if(mine!==token)return false;
 const next={front:cardSide(record,false,tint(face,'#000000cc'),stamp),back:cardSide(record,true,null,stamp)};
 if(first===0)Object.assign(next,{coin:coin(stamp,180,false,null,size),white:tint(stamp,'#ffffff'),brown:tint(stamp,'#3d280a'),big:coin(face,620,true),secret:coin(face,620,true,[['?',.5,.67]]),rank:data.top?coin(face,620,true,[['Top',.12,.38],[data.top+'%',.32,.65]]):coin(face,620,true,[[String(data.total),.34,.58],['kunjungan',.1,.72]])});
 art=next;sprites.clear();colors=Array.from({length:24},(_,b)=>mix(palettes[state.theme],b/24));return true}
// Business name and address on every slide, inside the area Instagram and WhatsApp leave free.
function footer(c){c.fillStyle=dark()?'#ffffff26':'#0000001c';c.fillRect(80,1530,920,2);write(c,data.record.business,80,1598,42,ink(),{weight:500,max:680});write(c,data.address||'',80,1646,28,soft(),{max:680});write(c,'stampin',1000,1598,32,soft(),{align:'right'})}

/* Slide 1: one coin per visit, with weight. */
const FLOOR=1500;let R=60,coins=[],held=null;
function spawn(){const n=Math.min(data.total,120);R=clamp(Math.sqrt(940*560*.72/n/.785),44,170)/2;const every=Math.min(.075,2/n);coins=Array.from({length:n},(_,i)=>({x:150+((i*367)%780),y:-R-40,vx:((i*53)%7-3)*50,vy:0,a:((i*29)%9-4)*.09,tilt:((i*29)%9-4)*.06,at:.25+i*every,landed:false}));held=null}
function physics(dt){let moving=false;const age=clock-entered;for(const k of coins){k.px=k.x;k.py=k.y;k.pa=k.a}
 for(let step=0;step<3;step++){const h=dt/3;
  for(const k of coins){if(age<k.at){moving=true;continue}
   if(k===held){k.vx=clamp((touch.x-k.x)*22,-3400,3400);k.vy=clamp((touch.y-k.y)*22,-3400,3400);moving=true}else k.vy+=3600*h;
   k.x+=k.vx*h;k.y+=k.vy*h;k.a+=k.vx*h/R*.55;
   if(k.x<R+20){k.x=R+20;k.vx=Math.abs(k.vx)*.4}if(k.x>1060-R){k.x=1060-R;k.vx=-Math.abs(k.vx)*.4}
   if(k.y>FLOOR-R){const hit=k.vy;k.y=FLOOR-R;k.vy=hit>160?-hit*.28:0;k.vx*=.94;land(k,hit)}}
  for(let i=0;i<coins.length;i++)for(let j=i+1;j<coins.length;j++){const a=coins[i],b=coins[j];if(age<a.at||age<b.at)continue;
   const dx=b.x-a.x,dy=b.y-a.y,q=dx*dx+dy*dy;if(q>=4*R*R)continue;const l=Math.sqrt(q)||1,nx=dx/l,ny=dy/l,over=(2*R-l),wa=a===held?0:b===held?1:.5;
   a.x-=nx*over*wa*.8;a.y-=ny*over*wa*.8;b.x+=nx*over*(1-wa)*.8;b.y+=ny*over*(1-wa)*.8;
   const v=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny;if(v<0){const e=v<-220?1.22:1;a.vx+=v*nx*e*wa;a.vy+=v*ny*e*wa;b.vx-=v*nx*e*(1-wa);b.vy-=v*ny*e*(1-wa);if(b.landed||a.landed){land(a,-v);land(b,-v)}}}}
 // Coins roll while they move and turn upright again as they come to rest.
 for(const k of coins){k.vx*=.985;const calm=clamp(1-Math.hypot(k.vx,k.vy)/500);k.a=Math.atan2(Math.sin(k.a),Math.cos(k.a));k.a+=(k.tilt-k.a)*Math.min(1,dt*4*calm);if(age>=k.at&&(Math.hypot(k.x-k.px,k.y-k.py)>30*dt||Math.abs(k.a-k.pa)>.25*dt))moving=true}
 return moving}
function land(k,speed){if(!k.landed&&speed>0){k.landed=true;ripple(k.x,k.y,.55)}else if(speed>1500)ripple(k.x,k.y,.5)}
function settle(){const real=clock;held=null;let n=0;while(n++<900&&physics(1/60))clock+=1/60;clock=real;ripples.length=0;coins.forEach(k=>{k.at=0;k.landed=true})}

/* Slide 2: stamps per day. */
let day=0,dayAt=0,cardSwap=0,swapAt=-9,opened=false,openAt=-9,spin=0,spinV=0,tiltX=0,tiltY=0;
const COL=920/7,columnX=i=>80+COL*(i+.5),BASE=1385;

const slides=[
 {label:()=>`Setahun terakhir aku ${data.total} kali ke ${data.record.business}`,
  enter(){spawn();if(still.matches)settle()},
  draw(c,t){const n=Math.round(data.total*coins.filter(k=>k.landed).length/coins.length);
   rise(c,t/.5,()=>write(c,'Setahun terakhir aku',80,330,52,soft()));rise(c,(t-.1)/.5,()=>write(c,`${n} kali`,72,560,230,ink(),{weight:500}));rise(c,(t-.2)/.5,()=>write(c,`ke ${data.record.business}`,80,660,52,ink()));
   for(const k of coins)if(k!==held&&t>=k.at)stampAt(c,art.coin,k.x,k.y,R*2,k.a);if(held)stampAt(c,art.coin,held.x,held.y,R*2.16,held.a)},
  hit:(x,y)=>coins.findLast(k=>Math.hypot(k.x-x,k.y-y)<R*1.1),
  tap(k){if(!k)return;k.vy=-1500;k.vx=((k.x*7)%5-2)*110;ripple(k.x,k.y,.8)}},
 {label:()=>day===busy?`Hari andalanku ${DAY[day]}, paling sering ${data.dayPart}`:`${DAY[day]}, ${data.days[day]} kali`,
  enter(){day=busy;dayAt=clock},
  draw(c,t){const s=clock-dayAt;
   rise(c,t/.5,()=>write(c,day===busy?'Hari andalanku':'Di hari lain',80,330,52,soft()));rise(c,Math.min((t-.1)/.5,.35+s/.35),()=>write(c,DAY[day],72,540,200,ink(),{weight:500}));rise(c,Math.min((t-.2)/.5,.2+s/.4),()=>write(c,day===busy?`${data.days[day]} kali, paling sering ${data.dayPart}`:data.days[day]?`${data.days[day]} kali setahun terakhir`:'Belum pernah',80,640,52,ink()));
   const unit=Math.min(60,480/data.days[busy]),p=palettes[state.theme],plain=[hex(p[1],'#ffffff',.3),p[0]],gold=['#f2cf7e','#b9822f'];
   data.days.forEach((n,i)=>{const on=i===day,x=columnX(i);
    stack(c,x,BASE,n,on?114:106,unit,on?gold:plain,on?art.brown:art.white,k=>{const q=(t-.15-i*.05-k*.055)/.42;if(q<=0)return null;
     return {alpha:clamp(q*3),y:(q<1?(1-ease(q))*-240:0)-(on&&s<1.1?Math.sin(clamp((s-k*.035)/.42)*Math.PI)*(16+k*7):0)}});
    if(on)rise(c,Math.min((t-.9)/.4,(s-.35)/.35),()=>write(c,String(n),x,BASE-n*unit-46,44,ink(),{align:'center',weight:500}));
    rise(c,(t-.3)/.4,()=>write(c,DAY[i].slice(0,3),x,1470,34,on?ink():soft(),{align:'center',weight:on?500:400}))})},
  hit(x,y){const d=clamp(Math.floor((x-80)/COL),0,6);return x>60&&x<1020&&y<1510&&y>BASE-data.days[d]*Math.min(60,480/data.days[busy])-90?{day:d}:null},
  tap(h){day=h?h.day:(day+1)%7;dayAt=clock;ripple(columnX(day),BASE-data.days[day]/data.days[busy]*400,.6);announce()}},
 {label:()=>opened?`${data.nickname}${data.top?`, top ${data.top}% pelanggan`:''} ${data.record.business}`:'Julukanku masih rahasia',
  enter(){opened=false;openAt=-9;spin=spinV=0},
  draw(c,t){const s=opened?clock-openAt:-1,p=ease(t/.6),turn=opened?ease(s/1.25)*Math.PI*5+spin:Math.sin(t*1.7)*(still.matches?0:.13),cos=Math.cos(turn),sin=Math.sin(turn),d=620*(1.25-.25*p),a=c.globalAlpha;
   c.save();c.globalAlpha=a*p;c.translate(540,640);c.rotate(-.1);
   // Edge of the coin: thin slices between the two faces.
   const thick=42*sin,wide=Math.max(.012,Math.abs(cos));c.fillStyle='#a87832';for(let i=0;i<=14;i++){c.beginPath();c.ellipse(thick*(i/14-.5)*2*Math.sign(cos||1)*-.5,0,d/2*wide,d/2,0,0,TAU);c.fill()}
   c.translate(thick*.5*Math.sign(cos||1),0);c.scale(wide,1);stampAt(c,cos>0?(opened&&s>.5?art.rank:art.secret):art.big,0,0,d);c.restore();
   if(!opened){rise(c,(t-.3)/.5,()=>{write(c,'Julukanku di sini',540,1150,46,soft(),{align:'center'});write(c,'Ketuk koinnya',540,1280,96,ink(),{align:'center',weight:500})});return}
   rise(c,(s-.75)/.4,()=>write(c,'Julukanku di sini',540,1150,46,soft(),{align:'center'}));rise(c,(s-.9)/.45,()=>write(c,data.nickname,540,1280,122,ink(),{align:'center',weight:500}));
   rise(c,(s-1.1)/.45,()=>{c.font=`500 40px ${FONT}`;const label=data.top?`Top ${data.top}% pelanggan`:`${data.total} kunjungan`,b=c.measureText(label).width+80;c.fillStyle=ink();c.beginPath();c.roundRect(540-b/2,1345,b,84,42);c.fill();write(c,label,540,1401,40,dark()?'#1b1c20':'#fff',{align:'center',weight:500})})},
  hit:(x,y)=>Math.hypot(x-540,y-640)<330?{big:true}:null,
  tap(){if(!opened){opened=true;openAt=still.matches?clock-9:clock;ripple(540,640,1.3);setTimeout(()=>{if(isOpen){ripple(540,640,1.5);wake()}},950);announce()}else{spinV+=11;ripple(540,640,.8)}}},
 {label:()=>`Kartu ${data.record.business}, ${data.record.level||''} Level ${data.record.levelNo||data.record.cycle}, ${data.record.earned} dari ${data.record.goal} stamp`,
  enter(){cardSwap=0;swapAt=-9},
  draw(c,t){rise(c,t/.5,()=>write(c,'Sudah jadi',80,300,46,soft()));rise(c,(t-.1)/.5,()=>write(c,data.record.level||'Level '+data.record.cycle,74,410,110,ink(),{weight:500}));
   const w=ease((clock-swapAt)/.65),f=cardSwap?w:1-w,part=Math.sin(w*Math.PI);
   const place=(img,k,enter,side)=>{const p=ease(enter);if(!p)return;const a=c.globalAlpha,depth=k?-.6:1;c.save();c.globalAlpha=a*Math.min(1,p*1.5);
    c.translate(mixn(512,566,k)+side*part*150+tiltX*30*depth,mixn(735,1166,k)+(1-p)*260+tiltY*24*depth);c.rotate(mixn(-.145,.135,k)+tiltX*.045);c.transform(1-Math.abs(tiltX)*.05,tiltY*.035,-tiltX*.05,1-Math.abs(tiltY)*.05,0,0);c.scale(.93,.93);c.drawImage(img,-540,-380);
    if(Math.abs(tiltX)+Math.abs(tiltY)>.02){c.beginPath();c.roundRect(-440,-270.8,880,541.5,53);c.clip();const g=c.createRadialGradient(tiltX*420,tiltY*260,0,tiltX*420,tiltY*260,430),k2=Math.min(1,Math.hypot(tiltX,tiltY)*1.4);g.addColorStop(0,`rgba(255,250,235,${.3*k2})`);g.addColorStop(1,'rgba(255,250,235,0)');c.fillStyle=g;c.fillRect(-440,-271,880,542)}c.restore()};
   const front=()=>place(art.front,f,(t-.3)/.6,-1),back=()=>place(art.back,1-f,(t-.15)/.6,1);if(f<.5){back();front()}else{front();back()}},
  hit:(x,y)=>x>70&&x<1010&&y>450&&y<1480?{card:true}:null,
  tap(){cardSwap=1-cardSwap;swapAt=still.matches?clock-9:clock;ripple(540,950,1)}},
];

let clock=0,entered=0,previous=null,last=0,raf=0,quiet=0;const live=canvas.getContext('2d',{alpha:false});
function render(c,v,isLive){const t=clock-entered,back=i=>isLive?backdrops[i]??=backdrop(i,v):backdrop(i,v);
 c.setTransform(1,0,0,1,0,0);
 if(isLive&&previous!==null&&t<.35){c.drawImage(back(previous),0,0);c.globalAlpha=t/.35}c.drawImage(back(state.slide),0,0);c.globalAlpha=1;place(c,v);if(isLive)glowDots(c);
 if(isLive&&previous!==null&&t<.22){c.globalAlpha=1-t/.22;slides[previous].draw(c,99);c.globalAlpha=1}
 slides[state.slide].draw(c,t)}
function frame(now){raf=0;const dt=Math.min(.033,(now-last)/1000||.016);last=now;clock+=dt;let busyNow=clock-entered<2.4;
 const want=touch.on&&!still.matches?1:0;touch.power+=(want-touch.power)*Math.min(1,dt*9);if(Math.abs(want-touch.power)>.01)busyNow=true;else touch.power=want;
 while(ripples.length&&clock-ripples[0].at>1.5)ripples.shift();if(ripples.length)busyNow=true;
 if(state.slide===0&&!still.matches&&physics(dt))busyNow=true;
 if(state.slide===1&&clock-dayAt<1.2)busyNow=true;
 if(state.slide===2){if(!opened&&!still.matches)busyNow=true;if(opened&&clock-openAt<1.7)busyNow=true;
  if(opened&&!grab?.moved&&(spinV||spin)){spin+=spinV*dt;spinV*=1-dt*1.5;if(Math.abs(spinV)<3){const goal=Math.round(spin/TAU)*TAU;spinV=0;spin+=(goal-spin)*Math.min(1,dt*6);if(Math.abs(goal-spin)<.004)spin=0}busyNow=true}}
 if(state.slide===3){const gx=touch.on&&!still.matches?clamp((touch.x-540)/480,-1,1):0,gy=touch.on&&!still.matches?clamp((touch.y-950)/560,-1,1):0;tiltX+=(gx-tiltX)*Math.min(1,dt*8);tiltY+=(gy-tiltY)*Math.min(1,dt*8);if(Math.abs(gx-tiltX)+Math.abs(gy-tiltY)>.004||clock-swapAt<.8)busyNow=true}
 render(live,view,true);
 quiet=busyNow?0:quiet+1;if(isOpen&&quiet<4&&!document.hidden)raf=requestAnimationFrame(frame)}
function wake(){quiet=0;if(isOpen&&!raf&&art){last=performance.now();raf=requestAnimationFrame(frame)}}
// At most 2.2 million pixels, so phones with very sharp screens stay smooth.
function resize(){const W=canvas.clientWidth,H=canvas.clientHeight;if(!W||!H)return;
 const d=Math.min(devicePixelRatio,2,Math.sqrt(2.2e6/(W*H))),w=Math.round(W*d),h=Math.round(H*d);
 if(w!==canvas.width||h!==canvas.height||!BUCKETS.length){canvas.width=w;canvas.height=h;const k=Math.min(w/1080,h/1920),ox=(w/k-1080)/2;view={w,h,k,ox,oy:Math.min(180,(h/k-1920)*.4-50)};
  const seen=DOTS.filter(d=>d.x>-ox-20&&d.x<1100+ox);BUCKETS=Array.from({length:24},(_,b)=>seen.filter(d=>d.b===b));backdrops=[]}wake()}
function announce(){canvas.setAttribute('aria-label',slides[state.slide].label());ui.hint.textContent=state.slide===2&&opened?'Geser koinnya untuk memutar':HINTS[state.slide]}
function go(to){to=clamp(to,first,3);if(to===state.slide)return;previous=state.slide;state.slide=to;entered=clock;held=null;grab=null;slides[to].enter();controls();wake()}
function controls(){ui.root.dataset.mode=state.mode;ui.light.setAttribute('aria-pressed',!dark());ui.dark.setAttribute('aria-pressed',dark());ui.root.classList.toggle('one-slide',first===3);
 [...ui.bars.children].forEach((b,i)=>{b.classList.toggle('on',i<=state.slide);b.setAttribute('aria-current',i===state.slide)});announce()}

/* Touch: a tap at the left or right edge turns the page, also on top of a coin or the card. Elsewhere things on the slide react first, and a tap on empty space turns the page.
   The days are the exception: they reach the edges and each one can be tapped. */
const EDGE=220;
let grab=null;const at=e=>{const r=canvas.getBoundingClientRect();const s=view.k*r.width/view.w;return [(e.clientX-r.left)/s-view.ox,(e.clientY-r.top)/s-view.oy]};
canvas.addEventListener('pointerdown',e=>{if(!art)return;const [x,y]=at(e);touch.x=x;touch.y=y;touch.on=true;canvas.setPointerCapture(e.pointerId);const target=slides[state.slide].hit(x,y);grab={x,y,target,moved:false,last:x,time:performance.now()};if(state.slide===0&&target&&!still.matches)held=target;wake()});
canvas.addEventListener('pointermove',e=>{if(!art)return;const [x,y]=at(e);touch.x=x;touch.y=y;touch.on=e.pointerType==='mouse'||Boolean(grab);if(grab){if(Math.hypot(x-grab.x,y-grab.y)>24)grab.moved=true;
  if(state.slide===2&&opened&&grab.target&&grab.moved){const now=performance.now(),d=(x-grab.last)*.009;spin+=d;spinV=clamp(d/Math.max(.008,(now-grab.time)/1000),-18,18);grab.time=now}grab.last=x;
  if(state.slide===1&&grab.moved){const h=slides[1].hit(x,y);if(h&&h.day!==day)slides[1].tap(h)}}
 canvas.style.cursor=grab?'grabbing':slides[state.slide].hit(x,y)?'grab':'pointer';wake()});
function release(e){if(!grab)return;const g=grab;grab=null;held=null;if(e.pointerType!=='mouse')touch.on=false;if(e.type==='pointerup'&&!g.moved){const side=g.x<EDGE?-1:g.x>1080-EDGE?1:0,to=state.slide+side;if(side&&to>=first&&to<=3&&!(g.target&&state.slide===1))go(to);else if(g.target)slides[state.slide].tap(g.target);else go(state.slide+(g.x<360?-1:1))}else if(e.type==='pointerup'&&!g.target&&Math.abs(g.last-g.x)>140)go(state.slide+(g.last<g.x?1:-1));wake()}
canvas.addEventListener('pointerup',release);canvas.addEventListener('pointercancel',release);canvas.addEventListener('pointerleave',()=>{if(!grab){touch.on=false;wake()}});
canvas.addEventListener('keydown',e=>{if(art&&(e.key==='Enter'||e.key===' ')){e.preventDefault();slides[state.slide].tap(state.slide===0?coins[Math.floor(clock*10)%coins.length]:null);wake()}});
ui.root.addEventListener('keydown',e=>{if(!isOpen)return;if(e.key==='ArrowRight')go(state.slide+1);if(e.key==='ArrowLeft')go(state.slide-1)});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)wake()});new ResizeObserver(resize).observe(canvas);
slides.forEach((_,i)=>{const b=document.createElement('button');b.type='button';b.setAttribute('aria-label','Slide '+(i+1));b.onclick=()=>go(i);ui.bars.append(b)});
for(const mode of ['light','dark'])ui[mode].onclick=()=>{if(!art)return;state.mode=mode;backdrops=[];controls();wake()};
/** The shared picture: 1080 x 1920, everything finished, no touch effects. */
function picture(){if(state.slide===0)settle();if(state.slide===2&&!opened){opened=true;openAt=-99;announce()}
 const e=layer(),c=e.getContext('2d'),keep=[clock,tiltX,tiltY,spin];clock=Math.max(clock,entered+9);tiltX=tiltY=spin=0;render(c,{w:1080,h:1920,k:1,ox:0,oy:0},false);[clock,tiltX,tiltY,spin]=keep;wake();return e}
return {
 palette:theme=>palettes[theme]||palettes.aurora,
 /** record: the card to show. visits: 7 days x 4 parts of the day, or null for the card alone. plainIcon: the stamp is a line icon, not a face. */
 async open({record,face,icon,plainIcon,address,top,visits,dark:isDark}){
  const found=visits&&facts(visits);data={record,face,icon,plainIcon,address,top,...found};first=found&&found.total>0?0:3;busy=found?.busy??0;
  Object.assign(state,{slide:first,mode:isDark?'dark':'light',theme:palettes[record.theme]?record.theme:'aurora'});art=null;previous=null;ripples.length=0;touch.on=false;touch.power=0;grab=null;
  backdrops=[];const ready=await prepare();if(!ready)return false;isOpen=true;slides[first].enter();entered=clock;controls();resize();wake();return true},
 close(){isOpen=false;token++;art=null;cancelAnimationFrame(raf);raf=0;coins=[];held=null;backdrops=[];sprites.clear();live.setTransform(1,0,0,1,0,0);live.clearRect(0,0,canvas.width,canvas.height);ui.hint.textContent=''},
 blob:()=>new Promise((resolve,reject)=>picture().toBlob(blob=>blob?resolve(blob):reject(new Error('PNG gagal dibuat')),'image/png')),
}}
