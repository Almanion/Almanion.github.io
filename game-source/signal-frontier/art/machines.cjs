"use strict";
const {p,rig,TAU}=require("./pen.cjs");
const {foot}=require("./gaits.cjs");
const {abs,max,sin,cos,PI}=Math;

// Two diagonal pairs support the chassis. The pad is planted for the whole
// backstroke. The talons of the runner instead trail the knee in a gallop.
const frames={
  drone: {span:24,reach:24,lift:27,w:10,clips:{gather:9,weld:6}},
  scout: {span:21,reach:27,lift:30,w:8,clips:{}},
  runner:{span:20,reach:24,lift:23,w:8,clips:{aim:6,fire:5}},
  bomber:{span:18,reach:18,lift:23,w:8,clips:{aim:7}},
  flamer:{span:25,reach:23,lift:34,w:12,clips:{aim:5,fire:5,vent:6}},
};
function struts(b,r,kind,h,t,walk,coil,near){
  const {dot,limb,cut,poly,line}=b,{project}=r;
  const {span,reach,w}=frames[kind];
  const claw=kind==="runner",heavy=kind==="flamer",allied=kind==="drone"||kind==="scout";
  const tone=near?(allied?p.plate:p.red):p.metal,edge=near?(allied?p.hot:p.peach):p.mid;
  for(const f of [-1,1])for(const side of [-1,1]){
    const gait=foot(kind,t+(f*side>0?.5:0)+(claw?f*.07:heavy?f*.038:0));
    const stride=walk?gait.position*1.38/.59:0,lift=walk?gait.lift:0;
    const dx=f*(reach+coil*4)+stride,dy=side*(span+coil*3);
    const ground=(x,y,z)=>{
      const q=project(x,y,z);
      // The deck is foreshortened to .73 in the gameplay camera. Keep
      // the chassis silhouette but match that scale for the moving foot.
      q[1]+=(project(stride,0)[1]/.55)*(.73-.55);
      return q;
    };
    if((project(f*reach,side*span)[1]>=0)!==near)continue;
    const toe=ground(dx,dy,lift+2),base=project(f*12,side*9,h-7),
      knee=project(f*(claw?26:21)+stride*.48+f*lift*.52,side*(span-2),h+(claw?6:-3)+lift*.45);
    limb(base,knee,w+1,p.lo,tone);
    limb(knee,[toe[0],toe[1]-3],w,p.dark,tone);
    if(claw){
      const tip=ground(dx+f*10-5,dy+side*2,lift);
      poly(p.cam,[...knee,toe[0]+4,toe[1]-5,...tip,toe[0]-5,toe[1]-5],2.2);
      line(edge,2,[knee[0]-2,knee[1]+1,toe[0]-3,toe[1]-6,...tip]);
    }else{
      const [x,y]=toe,pad=heavy?11:kind==="scout"?6:8;
      cut(p.dark,x-pad,y-6,pad*2,9,2,2);
      poly(tone,[x-pad,y-5,x-pad+4,y-10,x+pad-4,y-10,x+pad,y-5,x+pad-2,y-3,x-pad+1,y-3]);
      line(edge,2,[x-pad,y-5,x-pad+4,y-9,x+pad-3,y-9]);
    }
    dot(p.lo,...knee,w*.68,w*.68,2);
    dot(edge,knee[0]-1,knee[1]-1,w*.35);
    if(heavy)dot(p.orange,...knee,2.1);
  }
}
function drone(b,r,a,h,t,clip){
  const {dot,limb,line}=b,{project,block,hub,seam,vent}=r;
  const weld=clip==="weld",mine=clip==="gather",work=weld||mine;
  const bend=mine?.5-.5*cos(t*TAU):weld?.75+.15*sin(t*TAU):0;
  const distance=work?42+10*bend:35,level=weld?23+sin(t*TAU)*4:mine?29-22*bend:14;
  function arm(s){
    const open=weld?1:mine?4+5*sin(TAU*t):12;
    const socket=project(14,s*9,h-6),joint=project(27+bend*6,s*17,h+3),hand=project(distance,s*open,level+4);
    limb(socket,joint,10,p.metal,p.plate);
    limb(joint,hand,7,p.dark,p.mid);
    dot(p.lo,...joint,5,5,2);dot(p.sun,...joint,2.7);
    const hook=[...hand,...project(distance+6,s*(open+1),level+2),...project(distance+4,s*(open-3),level-3)];
    line(p.ink,8,hook);line(p.orange,4,hook);
  }
  if(a<.05)arm(-1);
  if(a<-.8)arm(1);
  block(-1,0,h-14,42,30,12,6,p.lo,p.ink,p.dark);
  block(-2,0,h-6,45,33,12,6,p.plate,p.lo,p.metal,p.hot);
  block(-5,0,h+6,30,27,6,4,p.ceramic,p.mid,p.plate,p.hot);
  block(-18,0,h-9,11,36,14,3,p.mid,p.dark,p.teal,p.plate);
  vent(-11,0,h+12,14,17,4);seam(p.aqua,3.8,[-19,15,h+3],[-13,15,h+3]);
  if(a>=.05)arm(-1);
  if(a>=-.8)arm(1);
  hub(9,0,h+10,9,5,p.metal,p.ink,p.plate);
  const head=rig(b,a+(work?0:.32*sin(t*TAU)),...project(9,0,h+13));
  head.block(2,0,0,24,24,15,5,p.ceramic,p.dark,p.mid,p.hot);
  if(a>-.86){
    for(const [w,col] of [[11,p.ink],[6,p.teal],[4,work?p.sun:p.aqua]])
      head.seam(col,w,[0,12,8],[9,12,8],[14,6,8],[14,-6,8]);
    head.lamp(14,3,8,3.5,p.shine);
  }
  head.inset(-1,1,15,8,12,p.teal);
  if(weld||mine&&bend>.75)dot(weld?p.shine:p.sun,...project(distance+5,0,level),3+t*2);
  return project(distance+5,0,level);
}
function payload(b,a,matter,n){
  const {block,face,lamp}=rig(b,a);
  const glow=matter?p.lilac:p.sun;
  block(-15,0,36,19,29,6,2,p.lo,p.dark,p.ink,p.plate);
  for(let i=0;i<n;i++){
    const u=-19+8*(i%2),v=-6+12*(i>>1),h=54+(i*5)%9;
    const tip=[u-2,v,h];
    face(glow,[[u-4,v-4,42],[u+4,v-4,42],[u+5,v+4,42],[u-4,v+4,42],tip],2);
    face(matter?p.violet:p.orange,[[u-4,v+4,42],[u+4,v+4,42],tip]);
    lamp(...tip,3.5,matter?p.plasma:p.hot);
  }
}
function scout(b,r,a,h,t){
  const {block,seam,hub,inset,project,vent}=r;
  block(0,0,h-12,44,19,11,5,p.mid,p.dark,p.metal,p.plate);
  block(2,0,h-3,33,23,9,6,p.ceramic,p.mid,p.plate,p.hot);
  for(const s of [-1,1]){
    block(-9,s*12,h-8,20,7,10,3,p.teal,p.lo,p.dark,p.aqua);
    seam(p.ink,3.4,[-15,s*11,h],[-21,s*15,h+22]);
    seam(p.aqua,3,[-21,s*15,h+22],[-22,s*16,h+25]);
  }
  inset(15,0,h+6,4,13,p.teal);vent(7,0,h+6,8,10,3);
  hub(-5,0,h+6,9,5,p.metal,p.dark,p.plate);
  const up=h+30+sin(TAU*t)*3;
  block(-5,0,h+10,8,7,up-h-10,1,p.plate,p.lo,p.metal,p.hot);
  seam(p.aqua,2.3,[-2,3,h+14],[-2,3,up]);
  const eye=rig(b,a+.88*sin(TAU*t),...project(-5,0,up));
  eye.block(0,0,0,21,32,12,6,p.ceramic,p.dark,p.mid,p.hot);
  eye.inset(-2,0,12,10,18,p.teal);
  eye.seam(p.aqua,3,[-6,0,12],[2,0,12]);
  if(sin(a+.88*sin(TAU*t))>-.45){
    eye.seam(p.ink,10,[1,16,6],[6,16,6],[11,10,6],[11,-10,6]);
    eye.seam(p.aqua,5.4,[4,16,6],[6,16,6],[11,10,6],[11,-10,6]);
    eye.lamp(11,10*sin(TAU*t),6,5,p.hot);
  }
}
function runner(b,r,a,h,t,brace,kick){
  const {face,seam,lamp,project,block}=r,{limb,line}=b;
  const thrust=kick*11-brace*6;
  function mandible(s){
    const claw=[...project(20,s*9,h-2),...project(33+thrust,s*(9+6*brace),h+4),
      ...project(41+thrust,s*(2+brace*6),h-6)];
    line(p.ink,10,claw);line(p.red,6,claw);line(p.peach,2.5,claw.slice(2));
  }
  if(a<0){mandible(-1);mandible(1);}
  block(-1,0,h-10,45,24,14,7,p.cam,p.ox,p.wine,p.red);
  for(const s of [-1,1]){
    const blade=[[-18,s*4,h+8],[-31-brace*3,s*13,h+20+brace*7],[7,s*17,h+4],[16,s*5,h+12]];
    face(p.red,blade,2.4);seam(p.peach,2,...blade.slice(0,3));
    face(p.cam,[blade[1],[-13,s*9,h+11],[9,s*15,h+5]]);
  }
  limb(project(-12,0,h+10),project(14,0,h+9),12,p.dark,p.metal);
  block(15,0,h-5,19,22,12,5,p.red,p.wine,p.ox,p.peach);
  seam(p.ink,8,[10,11,h+2],[19,11,h+2],[25,6,h+2],[25,-6,h+2]);
  seam(brace>.4?p.hot:p.sun,4,[15,11,h+2],[19,11,h+2],[25,6,h+2],[25,-6,h+2]);
  if(a>=0){mandible(-1);mandible(1);}
  lamp(3,0,h+13,5+brace*4,brace>.7?p.hot:p.orange);
}
function bomber(b,r,h,t,brace){
  const {dot,line}=b,{hub,lamp,project,block}=r;
  hub(0,0,h-12,21,12,p.red,p.ox,p.peach);
  const [x,y]=project(0,0,h+11+brace*5);
  const q=14+brace*5;
  dot(p.wine,x,y,q+4,q+6,3);dot(p.orange,x,y,q,q+2);
  dot(p.sun,x-2,y-3,q*.74,q*.82);dot(p.hot,x-5,y-7,4+brace*4);
  const spread=brace*9;
  for(let i=0;i<6;i++){
    const a=i*TAU/6,s=sin(a),c=cos(a);
    if(project(c,s,0)[1]<-.01)continue;
    const [u,v]=project(c*(19+spread),s*(19+spread),h+5-6*brace);
    const cap=[u+(u-x)*.12,v-(abs(u-x)<10?4:11)+brace*8];
    line(p.ink,12,[u,v+8,...cap]);line(p.cam,8,[u,v+8,...cap]);
    dot(p.red,...cap,5,4,1.8);dot(brace>.6?p.hot:p.peach,cap[0]-1,cap[1]-1,2.5);
  }
  if(project(1,0)[1]>=0){
    block(17,0,h-8,13,16,9,3,p.cam,p.wine,p.ox,p.peach);
    lamp(22,0,h-2,5,brace>.4?p.hot:p.sun);
  }
}
function flamer(b,r,a,h,t,brace,kick,venting){
  const {block,seam,vent,lamp,project,hub}=r;
  block(-3,0,h-14,48,36,17,6,p.cam,p.wine,p.ox,p.red);
  function tank(s){
    const z=h+2+(venting?5*sin(t*PI):0);
    hub(-12,s*14,z,11,18,p.red,p.ox,p.peach);
    hub(-12,s*14,z+20,7,5,p.metal,p.dark,p.mid);
    lamp(-12,s*14,z+25,6,venting?p.sun:p.orange);
    seam(p.orange,4,[-12,s*25,z+6],[-12,s*25,z+12]);
    seam(p.ink,5.5,[-6,s*14,z+25],[5,s*9,h+16],[11,s*8,h+10]);
    seam(p.mid,2.1,[-6,s*14,z+26],[5,s*9,h+17]);
    seam(p.sun,2.5,[-19,s*19,z+14],[-13,s*24,z+14],[-7,s*22,z+14]);
  }
  if(a>=-.7)tank(-1);
  if(a>.8)tank(1);
  block(9,0,h,26,23,17,6,p.red,p.cam,p.ox,p.peach);
  vent(7,0,h+17,10,15,3);
  const x=35+6*brace-2*kick;
  const hot=kick||brace>.7?p.hot:brace>.2?p.sun:p.orange;
  block(x-9,0,h-3,27,13,14,2,p.metal,p.dark,p.lo,p.mid);
  for(let i=0;i<3;i++)seam(hot,3,[x-i*6,7,h+2],[x-i*6,7,h+11],[x-i*6,-5,h+11]);
  block(x+6,0,h-6,11,21,21,4,p.cam,p.dark,p.wine,p.red);
  seam(p.ink,10,[x+1,11,h+5],[x+5,11,h+5],[x+11,6,h+5],[x+11,-6,h+5]);
  seam(hot,5,[x+2,11,h+5],[x+5,11,h+5],[x+11,6,h+5],[x+11,-6,h+5]);
  if(a>-.85)lamp(x+12,0,h+5,5+brace*5,hot);
  if(a<-.7)tank(-1);
  if(a<=.8)tank(1);
  return project(x+12,0,h+5);
}
function animate(b,kind,a,f,t,clip){
  const r=rig(b,a),walk=clip==="walk",brace=clip==="aim"?f:0,kick=clip==="fire"?1-f:0;
  const h=frames[kind].lift+(walk?-(kind==="runner"?3.8:kind==="flamer"?1.4:2.1)*sin(2*TAU*t+.16):clip==="idle"?sin(t*TAU)*1.6:0)
    -(kind==="runner"?8:3)*brace-(clip==="gather"?3-3*cos(t*TAU):0);
  struts(b,r,kind,h,t,walk,brace,false);
  let tip;
  switch(kind){
    case "scout":scout(b,r,a,h,t);break;
    case "drone":tip=drone(b,r,a,h,t,clip);break;
    case "runner":runner(b,r,a,h,t,brace,kick);break;
    case "bomber":bomber(b,r,h,t,brace);break;
    case "flamer":tip=flamer(b,r,a,h,t,brace,kick,clip==="vent");break;
  }
  struts(b,r,kind,h,t,walk,brace,true);
  return tip;
}
module.exports=function machines(add){
  for(const [kind,d] of Object.entries(frames)){
    for(const [clip,n] of Object.entries({idle:kind==="scout"?12:7,walk:kind==="runner"||kind==="scout"?12:10,...d.clips})){
      add(kind+"."+clip,n,9,.59,1.38,(b,a,f,t)=>animate(b,kind,a,f,t,clip));
    }
  }
  for(const ore of ["alloy","matter"])
    add("drone."+ore,4,9,.59,1.38,(b,a,f,t,i)=>payload(b,a,ore==="matter",i+1));
};
