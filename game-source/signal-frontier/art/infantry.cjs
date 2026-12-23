"use strict";
const {p,rig,mix,clamp,TAU}=require("./pen.cjs");
const {foot}=require("./gaits.cjs");
const {sin,cos,abs,min,max,PI,hypot}=Math;

const kit={
  hero:      [p.ceramic,p.mid,p.aqua,p.teal],
  rifle:     [p.plate,p.metal,p.aqua,p.pine],
  medic:     [p.hot,p.plate,p.mint,p.jade],
  shield:    [p.plate,p.metal,p.frost,p.blue],
  grenadier: [p.ceramic,p.mid,p.sun,p.honey],
  sentinel:  [p.red,p.cam,p.sun,p.ox],
  warden:    [p.rust,p.ox,p.peach,p.wine],
  rocket:    [p.peach,p.cam,p.sun,p.ox],
};
const enemy=k=>["sentinel","warden","rocket"].includes(k);

// The planted boot moves back by exactly the distance travelled by the
// sprite. The joint is solved in the sagittal plane before projection.
function legs(b,kind,a,t,walk){
  const {poly,line,dot,limb,at,cut,rect}=b;
  const robot=enemy(kind),heavy=kind==="warden"||kind==="shield";
  const [cap,shade,led]=kit[kind],fore=cos(a),depth=sin(a);
  const hipY=robot?-41:-35,compression=walk?2.25*sin(2*TAU*(t+.012)):0;
  const shift=walk?cos(TAU*(t-.16))*(heavy?2.8:2.1):0;
  function step(side){
    const cycle=t+(side<0?.5:0),stride=foot(kind,cycle);
    const lift=walk?stride.lift:0,travel=walk?stride.position*1.44/.54:side*(heavy?10:8);
    const width=heavy?12:9.5,lateral=side*width;
    const project=(forward,down,splay)=>[
      forward*fore+depth*splay,down+.73*(forward*depth-fore*splay)
    ];
    const [x,y]=project(travel,-lift,lateral);
    const hip=project(-1,hipY+compression,side*6+shift),heel=project(travel,-lift-6,lateral);
    const top=side>0?shade:cap,steel=side>0?p.metal:p.plate;
    if(robot){
      const knee=project(10+.41*travel+lift*.62,-29+compression-lift*.45,lateral);
      const joint=project(.7*travel-9,-16-lift*.72,lateral);
      limb(hip,knee,heavy?17:13,p.ox,p.red);limb(knee,joint,heavy?13:9,p.lo,p.mid);
      limb(joint,heel,heavy?11:8,p.ink,p.metal);dot(p.ink,...joint,5);dot(p.metal,...joint,2.4);
      at(...knee,.2,()=>{
        poly(top,[-9,-8,3,-7,8,-2,2,6,-6,9,-3,1],2);
        line(p.peach,2.5,[-8,-7,1,-6,6,-2]);rect(p.ink,1,-2,4,4);
      });
    }else{
      const dx=travel+1,dy=-lift-6-hipY-compression,d=hypot(dx,dy);
      const bend=Math.sqrt(max(0,(heavy?21.5:23.5)**2-d*d*.25))/d;
      const [kx,ky]=project(-1+dx*.5+dy*bend,hipY+compression+dy*.5-dx*bend,
        side*(width-.8)+shift*.55);
      limb(hip,[kx,ky],heavy?20:16,p.dark,side>0?p.lo:p.metal);
      limb([kx,ky],heel,heavy?17:14,side>0?p.lo:p.metal,steel);
      limb([kx,ky+4],[x,y-8],heavy?14:11,shade,steel);
      line(top,2.4,[kx-4,ky+4,x-5,y-9]);line(p.teal,2.5,[x-4,y-10,x+3,y-9]);
      cut(shade,kx-8,ky-5,16,10,3,2);line(top,2.4,[kx-5,ky-2,kx+2,ky-2,kx+5,ky]);
      if(heavy)rect(led,kx-3,ky,7,2);
    }
    const toe=8+6*fore,swing=stride.swing;
    const pitch=walk?fore*(.52*sin(swing*TAU)*sin(swing*PI)+.17*lift/14):0;
    at(x,y,pitch,()=>{
      poly(p.lo,[-8,-9,4,-10,toe-5,-6,toe,-4,toe,0,toe-4,2,-7,2,-9,0],2.5);
      rect(p.ink,-7,-2,toe+5,4);
      poly(robot?top:steel,[-7,-8,3,-9,toe-5,-6,toe-2,-5,toe-2,-3,3,-3,-1,-6,-6,-6]);
      line(robot?p.peach:top,1.8,[3,-7,toe-2,-5]);
    });
  }
  step(1);cut(robot?p.ox:p.metal,-13,hipY+compression-6,26,13,4);step(-1);
}

function scarf(b,a,v,running,kick){
  const {poly,line}=b,upper=[],lower=[],length=52+cos(a)*12;
  for(let i=0;i<10;i++){
    const f=i/9,x=-length*f,wave=sin(8*f-v)*5+sin(11*f-v*2)*2.8;
    const y=f*(wave+11-running*19-kick*6-sin(a)*13);
    upper.push(x,y);lower.unshift(x+(i===9?10:0),y+11-4*f);
  }
  poly(p.terra,[-2,3,-18,8,-24,14,-46,15+sin(v)*3,-34,22+sin(v)*3,-21,16,-14,16,0,9],2);
  poly(p.orange,upper.concat(lower),2);
  line(p.sun,1.8,upper.slice(0,16).map((u,i)=>i%2?u+1.6:u));
  poly(p.terra,[-12,8,-16,3,-23,upper[7]+2,-21,upper[7]+6,-27,upper[9]+7,-17,upper[7]+8]);
}

function helmet(b,kind,a,blink){
  const {poly,line,rect,dot,cut}=b,[cap,shade,led,stripe]=kit[kind],turn=sin(a);
  if(enemy(kind)){
    const wide=kind==="warden"?26:21;
    poly(shade,[-wide,-10,-14,-17,5,-17,wide,-9,wide,0,12,7,-11,7,-wide,-2],2.6);
    poly(cap,[-wide+1,-10,-13,-16,4,-16,wide-1,-9,7,-6,-12,-6,-17,-2]);
    poly(p.peach,[-wide+2,-10,-14,-16,5,-16,11,-12,-13,-13,-18,-9]);
    dot(p.ink,-14,-2,4.2);dot(p.metal,-14,-2,1.9);
    if(turn<-.56){cut(p.ox,-13,-8,24,12,3,1.7);for(let i=-1;i<2;i++)rect(p.ink,6*i-2,-6,3,7);return;}
    const eye=13*cos(a),y=-2+3*turn;
    cut(p.dark,eye-19,y-6,24,12,4,1.6);rect(p.red,eye-16,y-1,11,3);
    dot(p.ink,eye,y,8,7.8);dot(p.terra,eye,y,6.1);
    dot(led,eye+1,y,4.4,blink?1.4:4.4);rect(p.hot,eye,y-2,3,2);
    if(kind==="warden"){
      poly(p.ox,[-wide,-4,-27,-20,-16,-15,-12,1],2);
      line(p.peach,2.4,[-26,-18,-16,-12,-14,-7]);
      line(p.ceramic,2.5,[-8,-14,-3,-10,5,-12]);
      rect(p.dark,eye-8,y+5,18,4);
      rect(led,eye-6,y+6,10,2);
    }
    if(kind==="rocket"){
      cut(p.dark,-10,-20,19,7,2,1.8);
      rect(p.orange,-7,-19,10,3);rect(p.sun,-6,-19,4,3);
    }
    return;
  }
  poly(shade,[-17,-6,-11,-13,0,-17,10,-14,17,-7,17,4,11,11,3,13,-9,9,-17,3],2.5);
  poly(p.plate,[-16,-7,-10,-13,2,-16,12,-11,16,-6,7,-5,2,-2,-15,0]);
  poly(cap,[-15,-8,-9,-13,0,-15,9,-13,14,-9,4,-7,0,-5,-6,-7]);
  line(kind==="rifle"?p.plate:p.hot,2,[-15,-8,-8,-13,0,-15,5,-14]);
  poly(kind==="hero"?p.metal:stripe,[-6,-10,4,-14,11,-11,4,-9,0,-6]);
  if(turn<-.54){
    cut(p.metal,-14,-4,27,13,4,1.6);rect(p.ink,-10,1,18,4);
    rect(led,-4,1,6,2);rect(p.plate,-10,-5,5,4);
  }else{
    const x=6-6*max(0,turn),y=2*turn,w=turn>.46?14:11;
    cut(p.dark,x-w,y-5,w*2,13,3,1.7);
    poly(p.teal,[x-w+2,y-2,x+w-2,y-4,x+w,y+1,x+5,y+5,x-3,y+5,x-w+2,y+2]);
    line(led,blink?1.8:3.6,[x-w+4,y-.3,x,y+.4,x+w-2,y-2]);
    line(p.shine,1.8,[x,y-.5,x+w-3,y-2]);
    poly(cap,[x-10,y+4,x-4,y+6,x,y+9,x+9,y+6,x+5,y+11,x-1,y+13,x-8,y+9]);
    rect(p.metal,x-2,y+10,5,2);
  }
  const ear=-16-3*max(0,turn);
  cut(p.dark,ear,-4,10,12,3,1.6);rect(p.metal,ear+2,-2,6,7);
  rect(p.plate,ear+2,-1,2.4,4);rect(led,ear+8,-2,2,3);
  if(kind==="medic"){rect(p.jade,-7,-13,11,3);rect(p.jade,-3,-16,3,9);}
  if(kind==="grenadier"){cut(p.dark,-17,-10,13,7,1,1.4);rect(p.sun,-15,-9,6,3);}
}

function pack(b,kind,v,heat){
  const {poly,rect,line,cut,dot}=b,[cap,shade,led,stripe]=kit[kind];
  if(kind==="hero"||kind==="medic"){
    line(p.ink,2.6,[-6,0,-7,-32]);line(p.mid,1.3,[-6,-14,-7,-31]);rect(led,-8,-33,3,4);
  }
  cut(p.dark,-10,-14,20,29,4);
  cut(shade,-9,-11,16,12,2.4,0);rect(p.ink,-9,-3,13,14);
  line(p.plate,2,[-8,-10,-5,-12,1,-12]);rect(p.metal,0,1,4,9);rect(p.plate,-8,11,7,2);
  rect(led,-8,0,5,7);rect(p.shine,-8,0,3,3);
  if(kind==="medic"){
    for(const offset of [-9,1]){
      cut(stripe,offset,-19,8,31,3,2);rect(led,offset+1,-12,5,15);
      line(p.hot,1.8,[offset+1,-11,offset+1,1]);
    }
  }else if(enemy(kind)){
    if(kind==="rocket"){
      // A pair of spare warheads ride above the shoulder. The clamp rises
      // while the guidance head locks, then sinks as the pack cools.
      for(let j=0;j<2;j++){
        const x=-13+j*10,y=-26-j*6-heat*6;
        cut(p.wine,x,y,10,34,2,2);
        poly(p.cam,[x,y+1,x+2,y-9,x+5,y-12,x+9,y-7,x+10,y+1],2);
        rect(p.sun,x+2,y-4,6,3);rect(p.rust,x+2,y+2,3,14);
        rect(p.peach,x+2,y-8,3,4);
      }
    }
    if(kind==="warden"){
      const y=-18-heat*6;
      cut(p.ox,-19,y,19,36,5);rect(p.cam,-17,y+3,14,10);
      rect(p.peach,-16,y+3,11,3);rect(p.ink,-17,y+16,16,12);
      for(let i=0;i<2;i++)rect(heat?p.sun:p.orange,-15,y+17+i*6,7,3);
    }
    for(let i=0;i<3;i++){rect(p.ink,-11,-9+i*7,16,6);rect(heat?p.orange:p.metal,-11-heat*3,-8+i*7,13,3);}
  }else if(kind==="grenadier"){
    cut(p.metal,-14,-7,18,20,3);dot(p.ink,-5,2,7);dot(led,-5,2,4);
  }else if(kind==="rifle"){
    poly(p.metal,[-8,-9,-14,-22,-9,-23,-3,-12],2);rect(p.plate,-13,-22,5,4);
  }else if(kind==="shield")for(let j=0;j<3;j++)rect(p.frost,-7,-7+j*6,8,2);
}

function weapon(b,kind,len,action,kick,open){
  const {poly,line,rect,cut,dot}=b,[cap,shade,led,stripe]=kit[kind];
  if(kind==="medic"||action==="link"){
    const gap=action==="heal"?10:6;
    cut(p.metal,-4,-7,len-3,14,3);rect(p.ceramic,-2,-6,len-5,4);
    for(const s of [-1,1])line(p.plate,3,[len-12,0,len-5,s*gap,len,s*gap]);
    dot(p.dark,len-3,0,6);dot(led,len-3,0,action==="heal"||action==="link"?5:3);
    if(kind==="medic"){
      rect(p.jade,6,-5,9,7);rect(p.mint,8,-4,4,4);
      for(const s of [-1,1])dot(p.mint,len,s*gap,2.2);
    }
    return;
  }
  if(kind==="rocket"){
    cut(p.ox,-18,-11,len+18,23,4);
    rect(p.red,-16,-9,len+13,6);rect(p.ink,-19,0,len+15,6);
    for(const x of [-15,len*.32,len-9]){
      cut(p.dark,x,-13,9,26,2,2);
      rect(p.metal,x+1,-11,7,10);rect(p.peach,x+2,-10,5,4);
    }
    rect(p.sun,len-3,-8,3,14);rect(p.hot,len-3,-3,3,6);
    rect(p.orange,-12,1,7,3);return;
  }
  if(kind==="grenadier"){
    cut(p.dark,-8,-10,len+9,21,5);
    for(const s of [-1,1]){
      cut(shade,1,s*6-5,len,10,2,2);
      rect(cap,2,s*6-4,len-3,3);rect(stripe,len-11,s*6-4,4,8);
    }
    cut(p.metal,-6-open*6,-13,16,27,3,2);
    rect(p.ink,-5-open*6,-9,12,16);rect(p.sun,-3-open*6,-6,9,6);
    dot(p.ink,6,9,9);dot(shade,6,9,6);dot(p.sun,6,9,3);
    return;
  }
  if(kind==="warden"){
    for(const s of [-1,1]){
      cut(p.dark,0,s*5-4,len,8,2,1.8);
      rect(p.mid,5,s*5-3,len-7,2);rect(p.orange,len-4,s*5-3,3,6);
    }
    cut(shade,-9,-11,len*.68+8,23,5);
    rect(p.rust,-6,-10,len*.64,6);rect(p.dark,0,-2,len*.5,8);
    for(let i=0;i<3;i++)rect(p.peach,i*5+2,-1,2.4,6);
    return;
  }
  const main=min(len*.67,36);
  cut(p.dark,0,-4,len,9,2,2.2);rect(p.mid,1,-3,len-3,2);
  if(len>38)line(p.plate,2,[main,-2,len-7,-2]);
  if(!enemy(kind)){
    cut(p.dark,3,3,11,13,2,1.8);rect(shade,5,6,5,6);
  }
  cut(shade,-7,-9,main+7,17,3);
  poly(cap,[-5,-7,-1,-9,main-4,-9,main,-5,main,0,main*.68,0,main*.50,-3,-5,-2]);
  if(len>38){rect(stripe,main-8,-8,3,7);rect(p.ink,main-11,-5,3,4);rect(p.hot,2,-9,12,2);}
  cut(p.dark,0,-1,main*.78,6,1.5,0);rect(led,2,0,min(main*.62,8),2.6);
  rect(p.ink,1,-13,10,4);rect(p.mid,4,-13,6,2);
  if(kind==="rifle"){
    cut(p.metal,6,-17,16,8,2,2);rect(p.plate,7,-16,11,3);rect(p.aqua,19,-16,3,6);
    rect(p.teal,main-4,-6,5,11);
  }
  if(len>34)for(let i=0;i<3;i++)rect(p.metal,13+i*3,0,1.8,3);
  cut(p.dark,len-9,-7,11,14,1.5,2);
  rect(shade,len-7,-5,6,10);rect(cap,len-7,-5,6,5);rect(p.ink,len-5,-1,2,4);
  rect(kick>.7?p.hot:led,len-1,-3,2,5);
}
function torso(b,kind,a,f,phase,state){
  const {at,dot,line,poly,rect,limb,cut}=b,[cap,shade,led,stripe]=kit[kind];
  const hero=kind==="hero",bot=enemy(kind),medic=kind==="medic",heavy=kind==="warden"||kind==="shield";
  const front=sin(a),side=cos(a),back=front<-.5;
  const firing=state==="fire",walk=state==="walk"||state==="dash";
  // Keep the firing shoulder set through a burst. The rifle travels mostly
  // into the stock, with much less motion transmitted to the pack and head.
  const discharge=firing?1-f:0,brace=state==="aim"?f:firing&&bot?1:0;
  const kick=discharge*.36,swap=state==="reload"?sin(f*PI):0,heat=state==="vent"?sin(f*PI):0;
  const link=state==="link",heal=state==="heal"?sin(f*PI):0,rush=state==="dash";
  // The scarf must not play an entire wind cycle on every gunshot.
  const v=firing?0:phase*TAU,breath=state==="idle"?sin(v):0;
  const breathing={hero:1.6,rifle:2.5,medic:1.6,shield:1.1,grenadier:1.7,warden:2.2,sentinel:1,rocket:1.2}[kind];
  // Let the equipment follow the shoulders a little later than the hips.
  const roll=walk?cos(v-.85):0,drive=walk?sin(v-.8):0;
  const hip=bot?-41:-35,shoulder=hip-26-breath*breathing+swap*3+kick*2+brace*4;
  const lean=(walk?heavy?3:6:1)-kick*(kind==="warden"?3:2)+brace*4+(rush?8:0);
  const x=(lean+drive*1.3)*side+roll*front*1.65,y=shoulder+front*lean*.48-roll*side*.8;
  const width=heavy?23:16;
  const packAt=()=>at(x-(kind==="rocket"?26:22)*side,y+8-front*11+roll*1.9,
    walk?.12+drive*.048:-kick*.11,()=>pack(b,kind,v,kind==="rocket"?Math.max(heat,brace):heat));
  function gun(){
    const mount=kind==="rocket"?9:kind==="grenadier"?12:medic?14:15;
    const gx=x+side*(8-kick*5-drive*2)-front*5,gy=y+mount+front*4+swap*3-roll*.9;
    const length=link?26:({hero:58,rifle:54,medic:35+heal*12,shield:38,grenadier:45,sentinel:51,warden:59,rocket:56})[kind];
    const l=length-kick*(kind==="rocket"?3:7);
    const patrol=state==="idle"&&kind==="rifle"?.09*(1-cos(v)):0;
    const pitch=kind==="grenadier"?-.44*(brace+discharge)+swap*.38:kind==="rocket"?-.1*brace:link?-.7:
      (walk?(heavy?.15:.21)+.026*drive:0)-.052+swap*.52-(bot?.11:.14)*kick-.11*heal+patrol;
    const vx=l*side,vy=l*(.585*front+pitch),barrel=max(14,hypot(vx,vy)),angle=Math.atan2(vy,vx);
    const aim=(u,w)=>[gx+u*cos(angle)-w*sin(angle),gy+u*sin(angle)+w*cos(angle)];
    const left=aim(barrel*(swap>.2?.18:.5),6+swap*8),elbow=[x+16+drive*3,y+17-roll*2];
    limb([x+11,y+4],elbow,11,p.dark,shade);limb(elbow,left,9,p.lo,cap);
    at(gx,gy,angle,()=>weapon(b,kind,barrel,state,discharge,swap));
    cut(p.ink,left[0]-4,left[1]-3,8,7,1.2,0);
    if(swap>.15&&hero)at(...left,.18,()=>{cut(p.lo,-5,1,9,12+swap*4,1.4,1.8);rect(led,-3,9,6,3);});
    const right=aim(0,5),joint=[x-13-swap*3-drive*3,y+22+(walk?2:0)+roll*2];
    limb([x-11,y+7],joint,heavy?17:12,p.dark,shade);
    limb(joint,right,heavy?15:11,shade,cap);
    cut(p.dark,right[0]-3,right[1]-4,9,10,2,1.7);
    return aim(barrel+1,0);
  }
  if(!back)packAt();
  let muzzle;
  if(back)muzzle=gun();
  cut(p.lo,-13,hip-7,26,11,3);rect(p.metal,-10,hip-5,8,4);
  cut(shade,-16,hip-6,9,11,1.6,2);rect(cap,-14,hip-4,5,4);
  at(x,y,(walk?.12+drive*.035:-kick*.09)*side,()=>{
    cut(p.dark,-width,0,width*2,24,7);
    cut(shade,-width-2,-2,width*2+4,18,5);
    poly(cap,[-width,5,-6,-2,7,-2,width,6,width-2,11,4,14,-width,9]);
    poly(p.lo,[-10,11,2,14,14,9,10,18,-2,21,-12,16]);
    line(p.ink,2.4,[-7,6,3,9,14,5]);line(led,2.2,[4,7,10,5]);
    if(medic){rect(p.jade,-3,-1,5,12);rect(p.jade,-7,3,13,4);}
    if(bot)for(let i=0;i<3;i++)rect(heat?p.orange:p.dark,-7+i*5,0,3,7);
  });
  if(hero){
    at(x-4,y-5,0,()=>scarf(b,a,v,walk?1:0,kick));
    poly(p.terra,[x-15,y-7,x+12,y-10,x+14,y,x+6,y+5,x-14,y+1],2);
    line(p.orange,5,[x-13,y-5,x+4,y-1,x+13,y-4]);line(p.sun,1.8,[x-12,y-7,x+1,y-4]);
  }
  const hy=y-(bot?7:16)+swap*2;
  at(x+2*side,hy,(.11*swap+(walk?.1:0)-kick*.09)*side,()=>{
    helmet(b,kind,a,state==="idle"&&phase>.7);
  },hero?1.09:bot?1:.94);
  if(back)packAt();
  else muzzle=gun();
  const shoulderX=x-13-(heavy?3:0);
  at(shoulderX-drive*2,y+6+roll*1.6,-.12+kick*.1+roll*.06,()=>{
    poly(shade,[-13,-3,-7,-11,4,-11,12,-5,11,7,4,11,-11,8],2.5);
    poly(cap,[-12,-3,-6,-10,3,-10,10,-4,9,2,-2,5,-12,2]);
    line(bot?p.peach:p.hot,2,[-11,-2,-7,-9,1,-10]);
    poly(p.lo,[-10,7,0,7,9,4,8,7,3,11]);
    if(hero){poly(p.plate,[-9,0,1,3,11,-2,9,4,0,7,-9,4]);line(stripe,3.8,[-7,-2,0,1,5,-2]);line(led,1.6,[-5,-2,0,0]);}
    if(medic){rect(p.jade,-9,-5,14,4);rect(p.jade,-4,-9,4,12);}
    if(kind==="rifle")for(const q of [-5,0])line(p.teal,2.4,[q+3,-6,q,1]);
    if(kind==="grenadier"){dot(p.ink,-2,-2,5);dot(p.sun,-2,-2,3);}
    if(kind==="sentinel"){rect(p.ox,-10,-1,17,5);rect(p.orange,0,-1,6,3);}
    if(kind==="shield"){line(p.blue,4,[-9,-5,-2,1,6,-5]);line(p.frost,2,[-8,-7,-1,-2]);}
    if(kind==="warden"){
      poly(p.cam,[-13,-5,-11,-12,4,-14,13,-8,14,3,6,7,-9,4],2);
      line(p.peach,2.2,[-11,-10,4,-13,11,-8]);
      for(let j=0;j<3;j++)line(heat?p.sun:p.ink,2.2,[-8+5*j,1,-4+5*j,-6]);
    }
    if(kind==="rocket")line(p.ox,3,[-10,0,-4,-6,3,-5]);
  },heavy?1.4:1.12);
  return muzzle;
}

function plate(b,a,t){
  const {poly,line,limb,dot}=b,m=rig(b,a+.21,0,0,0,.58);
  const x=22+8*t,y=-10*(1-t),z=17+4*(1-t);
  const q=(d,h)=>m.project(x+(h-18)*(1-t)*.24,y+d,z+h);
  limb([-3,-49],q(1,30),10,p.metal,p.plate);
  const pts=[q(-25,7),q(-25,47),q(-16,55),q(14,55),q(25,46),q(25,7),q(14,0),q(-14,0)];
  const shifted=pts.map(([u,v])=>[u-7*cos(a),v-4*sin(a)]);
  poly(p.lo,shifted.flat(),3);
  for(let i=0;i<8;i++){
    const n=(i+1)%8;
    poly(p.metal,[...shifted[i],...pts[i],...pts[n],...shifted[n]],1.2);
  }
  poly(p.blue,pts.flat(),2.6);
  line(p.plate,4.7,[...q(-23,9),...q(-23,45),...q(-14,52),...q(14,52),...q(22,45)]);
  poly(p.dark,[...q(-19,44),...q(19,44),...q(16,33),...q(-16,33)]);
  line(p.aqua,3.8,[...q(-15,39),...q(15,39)]);
  line(p.frost,3,[...q(-16,23),...q(0,14),...q(15,23)]);
  for(const off of [-20,20])dot(p.ceramic,...q(off,10),2.4);
}
const heroCoarse=(kind,key)=>kind==="hero"&&["dash","reload","link"].includes(key);
function infantry(add){
  for(const kind of Object.keys(kit)){
    const dirs=kind==="hero"?17:9;
    const emit=(key,n,fn,d=dirs)=>add(kind+"."+key,n,d,.54,1.44,fn);
    emit("stance",1,(b,a)=>legs(b,kind,a,0,false),9);
    emit("stride",kind==="hero"?16:12,(b,a,f,t)=>legs(b,kind,a,t,true),9);
    const clips={idle:6,walk:kind==="hero"?8:6,fire:3};
    if(kind==="hero")Object.assign(clips,{reload:8,dash:4,link:5});
    if(kind==="grenadier")Object.assign(clips,{aim:5,reload:4});
    if(kind==="medic")Object.assign(clips,{heal:6});
    if(kind==="shield")emit("plate",4,plate);
    if(enemy(kind))Object.assign(clips,{aim:4,vent:4});
    for(const [name,count] of Object.entries(clips))
      // During interactions and the lunge the hands are not tracking a
      // firing arc. Use the same bearings as the boots for these clips.
      emit(name,count,(b,a,f,t)=>torso(b,kind,a,f,t,name),
        heroCoarse(kind,name)?9:dirs);
  }
}
module.exports=infantry;
