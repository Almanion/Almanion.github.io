"use strict";
const {rig,p}=require("./pen.cjs");
const {abs}=Math;

// The five entrances face local +y, matching construction.direction(). Draw
// each rotated building before packing. Only the small parts that move need
// multiple frames, even on the four-cell factory.
const plans={
  base:      {w:86, d:86, bay:[0,34,32,19]},
  barracks:  {w:120,d:120,bay:[-6,43,48,22]},
  foundry:   {w:160,d:120,bay:[0,44,74,25]},
  outpost:   {w:160,d:160,bay:[-17,53,60,24]},
  bunker:    {w:120,d:120,bay:[0,46,26,15]},
  arsenal:   {w:120,d:80},
  logistics: {w:80, d:80},
  condenser: {w:120,d:120},
};
const stage=(b,a)=>rig(b,a,0,0,0,.73,.73);
function order(r,points){
  return points.sort((a,b)=>r.project(...a)[1]-r.project(...b)[1]);
}
function pad(r,w,d){
  const {block,inset,seam}=r,u=w/2,v=d/2;
  block(0,0,0,w-2,d-2,4,12,p.metal,p.ink,p.dark,p.mid);
  block(0,0,4,w-10,d-10,2,10,p.lo,p.dark,p.lo,p.metal);
  for(const s of [-1,1]){
    for(const k of [-1,1]){
      inset(s*(u-6),k*(v-21),6,4,9,p.teal);
      seam(p.plate,1.4,[s*(u-19),k*(v-5),6],[s*(u-11),k*(v-5),6],[s*(u-5),k*(v-12),6]);
    }
    inset(s*(u-6),0,6,2,d*.26,p.dark);
  }
}
// Break up a visible service wall with inset hatches and a slim light strip.
// The back wall is often the side seen from a player's rally point.
function panels(r,x,y,z,w,d,h,col=p.aqua){
  const {project,seam}=r;
  const left=project(1,0)[1],front=project(0,1)[1];
  const span=(abs(front)>.5?w:d)-6;
  if(span<7||h<5)return;
  const count=Math.ceil(span/22),gap=span/count;
  const q=(u,v)=>abs(front)>.5?[x+u,y+Math.sign(front)*d/2,z+v]:[x+Math.sign(left)*w/2,y+u,z+v];
  for(let i=0;i<count;i++){
    const u=-span/2+gap*(i+.5);
    seam(p.dark,1.3,q(u-gap*.43,.5),q(u-gap*.43,h-1),q(u+gap*.43,h-1));
    seam(p.mid,1.3,q(u-gap*.38,h-3),q(u+gap*.29,h-3));
    if(i%2===0)seam(col,1.5,q(u-gap*.2,2),q(u+gap*.2,2));
  }
}
function casing(r,x,y,z,w,d,h,colour=p.ceramic,accent=p.teal){
  const {block,inset,seam,lamp}=r,b=Math.min(w/4,d/4,7),top=z+h;
  block(x,y,z,w-4,d-4,h-4,b,p.plate,p.dark,p.lo,p.plate);
  block(x,y,z+3,w,d,5,b,p.mid,p.metal,p.metal,p.plate);
  panels(r,x,y,z+8,w-5,d-5,h-16,p.teal);
  block(x,y,top-9,w,d,9,b,colour,p.mid,p.plate,p.hot);
  for(const k of [-1,1]){
    inset(x+k*(w/2-3),y,top,3,d*.38,accent);
    inset(x,y+k*(d/2-3),top,w*.4,2,p.plate);
    lamp(x+k*(w/2-b),y+d/2-b,top,2.4,p.metal);
    seam(p.metal,1.2,[x+k*(w/2-b),y-d/2+1,top],[x+k*(w/2-b-3),y-d/2+5,top]);
  }
}
function antenna(r,x,y,z,h,tip){
  r.block(x,y,z,8,7,5,1,p.metal,p.dark,p.lo,p.plate);
  r.seam(p.ink,3.8,[x,y,z+5],[x,y,z+h]);
  r.seam(p.mid,1.5,[x-1,y,z+6],[x-1,y,z+h-2]);
  r.lamp(x,y,z+h,4,tip);
}
function entrance(r,bay,d){
  const {inset,block,seam}=r,[x,y,w,h]=bay;
  inset(x,(d/2+y)*.5,6,w,d/2-y,p.dark);
  for(const s of [-1,1]){
    for(let i=0;i<3;i++){
      const v=d/2-2-i*4;
      if(v>y)seam(p.honey,2,[x+s*(w/2-5),v,6],[x+s*(w/2-2),v-2,6]);
    }
    block(x+s*(w/2+2),y,5,6,9,h+4,2,p.plate,p.lo,p.mid,p.hot);
    seam(p.aqua,2.6,[x+s*(w/2+2),y+4,8],[x+s*(w/2+2),y+4,h+5]);
  }
  block(x,y-1,h+5,w+5,7,4,1,p.ceramic,p.metal,p.mid,p.hot);
  inset(x,y-1,h+9,w*.52,3,p.teal);
}
function door(r,bay,f){
  const [x,y,w,h]=bay,low=5+f*(h-2),bar=5+h;
  const {face,seam}=r;
  const strip=(col,v,length,width)=>seam(col,width,[x-length*.5,y+1,v],[x+length*.5,y+1,v]);
  face(p.ink,[[x-w/2,y,5],[x+w/2,y,5],[x+w/2,y,bar],[x-w/2,y,bar]]);
  strip(p.lo,7,w-2,3);
  if(f>0)strip(p.aqua,6,w*.6,2);
  face(p.metal,[[x-w/2+2,y,low],[x+w/2-2,y,low],[x+w/2-2,y,bar],[x-w/2+2,y,bar]]);
  for(let v=bar-3;v>low+2;v-=5)strip(p.dark,v,w-4,2);
  strip(p.plate,low,w-3,1.65);
  strip(f>.1?p.shine:p.aqua,bar+1,w*.34,2.5);
}
function base(r){
  const {block,hub,vent,seam}=r;
  block(0,0,5,58,66,21,8,p.mid,p.dark,p.lo,p.plate);
  panels(r,0,0,6,56,66,12);
  casing(r,0,-4,19,58,64,14);
  for(const [x,y] of order(r,[[-31,-21],[31,-21],[-31,18],[31,18]])){
    block(x,y,6,17,28,21,4,p.plate,p.metal,p.teal,p.hot);
    block(x,y,26,15,28,8,4,p.ceramic,p.metal,p.plate,p.hot);
    vent(x,y-3,34,10,12,3);
    seam(p.aqua,2.4,[x-4,y+9,34],[x+4,y+9,34]);
  }
  hub(0,-2,33,23,5,p.teal,p.dark,p.shine);
  hub(0,-2,40,17,4,p.ceramic,p.lo,p.hot);
  hub(0,-2,45,11,2,p.metal,p.lo,p.plate);
  antenna(r,-21,-21,34,25,p.orange);
}
function barracks(r){
  const {block,inset,seam,vent}=r;
  block(-6,-1,6,67,86,26,6,p.plate,p.lo,p.metal,p.ceramic);
  panels(r,-6,-1,7,64,86,11);
  casing(r,-6,-2,19,66,81,15);
  for(const [x,y] of order(r,[[-42,-26],[35,-26],[-42,20],[35,20]])){
    casing(r,x,y,6,21,40,27,p.plate);
    vent(x,y-5,33,14,15,4);
    inset(x,y+11,34,10,6,p.teal);
    seam(p.aqua,2,[x-4,y+12,34],[x+4,y+12,34]);
  }
  for(const x of [-25,-6,13]) {
    block(x,-11,33,16,48,8,4,p.metal,p.dark,p.lo,p.plate);
    block(x,-11,40,12,43,6,3,p.plate,p.metal,p.mid,p.ceramic);
    vent(x,-21,46,8,13,3);
    inset(x,0,46,8,13,p.teal);inset(x,-4,46,5,2,p.aqua);
  }
  // Twin infantry chevrons, visible from every entrance orientation.
  for(const y of [16,23])seam(p.teal,3.4,[-17,y,35],[-6,y+5,35],[5,y,35]);
  antenna(r,20,-33,34,28,p.aqua);
}
function foundry(r){
  const {block,inset,vent,seam}=r;
  block(0,-4,6,92,95,28,7,p.mid,p.lo,p.dark,p.plate);
  panels(r,0,-4,7,86,95,20,p.honey);
  block(0,0,34,88,84,5,5,p.metal,p.lo,p.mid,p.plate);
  inset(0,-2,39,68,71,p.dark);
  for(let i=-2;i<=2;i++)inset(0,i*12-3,39,61,6,p.lo);
  for(const s of [-1,1]){
    block(s*39,-2,32,9,87,9,2,p.plate,p.lo,p.metal,p.hot);
    block(s*42,-5,41,4,74,3,1,p.teal,p.lo,p.metal,p.aqua);
    for(let j=0;j<4;j++)inset(s*39,-30+j*18,41,4,10,p.metal);
  }
  for(const [x,y] of order(r,[[-57,-21],[57,-21],[-57,21],[57,21]])){
    casing(r,x,y,6,28,43,y<0?39:28,p.plate,p.honey);
    if(y<0){
      block(x,y,45,22,32,7,4,p.mid,p.lo,p.metal,p.plate);
      vent(x,y,52,16,25,5);
    }else{
      inset(x,y,34,20,20,p.teal);
      seam(p.aqua,3,[x-7,y,34],[x+7,y,34]);
      seam(p.mid,1.5,[x-9,y+13,34],[x+8,y+13,34]);
    }
  }
}
function outpost(r){
  const {block,hub,inset,vent,seam}=r;
  block(-12,-4,6,94,112,25,9,p.plate,p.metal,p.lo,p.plate);
  panels(r,-12,-4,7,90,112,13);
  casing(r,-13,-6,20,88,104,15);
  for(const [x,y] of order(r,[[49,32],[49,-32],[-60,-30],[-60,27]])){
    if(x>0) {
      block(x,y,6,39,54,10,7,p.mid,p.lo,p.metal,p.plate);
      hub(x,y,16,19,14,p.plate,p.teal,p.ceramic);
      hub(x,y,35,14,5,p.metal,p.lo,p.mid);
      hub(x,y,42,10,3,p.teal,p.lo,p.shine);
      vent(x,y,46,10,12,3);
    }else{
      casing(r,x,y,6,21,49,21);
      vent(x,y,27,13,23,4);
    }
  }
  block(-12,-26,34,68,38,5,5,p.metal,p.lo,p.mid,p.plate);
  for(const x of [-36,-20,-4,12]){
    block(x,-26,39,13,31,9,4,p.plate,p.teal,p.mid,p.hot);
    inset(x,-25,48,9,14,p.teal);
  }
  hub(0,0,35,14,5,p.teal,p.dark,p.shine);
  hub(0,0,42,9,2,p.metal,p.dark,p.plate);
  for(const x of [-43,15]){
    vent(x,23,35,12,23,4);
    seam(p.teal,3,[x-6,35,35],[x+6,35,35]);
  }
  inset(-16,23,35,32,28,p.lo);
  antenna(r,25,-40,35,25,p.aqua);
}
function bunker(r){
  const {block,hub,seam,vent}=r;
  block(0,0,6,95,94,15,21,p.mid,p.metal,p.lo,p.plate);
  block(0,0,20,97,96,6,22,p.metal,p.ink,p.dark,p.mid);
  block(0,0,26,92,91,9,20,p.plate,p.mid,p.metal,p.ceramic);
  block(0,0,35,64,64,4,16,p.mid,p.lo,p.metal,p.plate);
  for(const [x,y] of order(r,[[-38,-38],[38,-38],[-38,38],[38,38]])){
    block(x,y,6,25,25,21,5,p.plate,p.lo,p.metal,p.ceramic);
    panels(r,x,y,8,21,21,16,p.teal);
    vent(x,y,27,13,13,4);
  }
  for(const s of [-1,1]){
    seam(p.aqua,2,[-19,s*48,23],[19,s*48,23]);
    seam(p.teal,4,[s*41,-14,35],[s*41,14,35]);
  }
  hub(0,0,39,22,4,p.ceramic,p.lo,p.hot);
  hub(0,0,45,16,2,p.metal,p.ink,p.plate);
  seam(p.plate,2,[-9,-3,49],[0,9,49],[9,-3,49]);
  for(let i=0;i<4;i++){
    const x=(i%2?1:-1)*24,y=(i>1?1:-1)*24;
    block(x,y,39,11,10,3,2,p.lo,p.ink,p.dark,p.mid);
    r.inset(x,y,42,7,6,p.dark);
  }
}
function arsenal(r){
  const {block,vent,inset,seam}=r;
  block(0,0,6,98,57,18,6,p.mid,p.dark,p.lo,p.ceramic);
  casing(r,0,0,9,62,54,19);
  for(const x of [-40,40]){
    block(x,0,6,23,61,18,5,p.mid,p.lo,p.dark,p.plate);
    panels(r,x,0,7,20,58,15,p.teal);
    for(const y of [-18,0,18]){
      block(x,y,24,24,14,7,3,p.plate,p.teal,p.metal,p.ceramic);
      vent(x,y,31,15,8,4);
    }
  }
  block(0,0,28,48,43,6,6,p.teal,p.lo,p.metal,p.aqua);
  inset(0,0,34,41,36,p.dark);
  for(const y of [-12,0,12])seam(p.mid,2.4,[-16,y,34],[16,y,34]);
  antenna(r,26,-18,27,23,p.sun);
}
function logistics(r){
  const {block,vent,inset}=r;
  block(0,0,6,62,60,11,9,p.mid,p.lo,p.dark,p.plate);
  casing(r,0,0,10,34,61,14,p.plate);
  for(const [x,y] of order(r,[[-22,-15],[22,-15],[-22,15],[22,15]])){
    block(x,y,6,20,26,15,5,p.metal,p.lo,p.dark,p.mid);
    block(x,y,21,20,25,12,4,p.honey,p.terra,p.rust,p.sun);
    inset(x,y,33,4,22,p.lo);
    inset(x,y,33,14,4,p.metal);
  }
  for(const y of [-17,17])vent(0,y,24,14,12,4);
  for(const x of [-9,9])block(x,0,25,4,53,4,1,p.mid,p.lo,p.metal,p.plate);
}
function condenser(r){
  const {block,hub,inset}=r;
  hub(0,0,6,45,8,p.metal,p.lo,p.mid);
  hub(0,0,17,38,5,p.violet,p.dark,p.lilac);
  hub(0,0,24,31,2,p.coal,p.wine,p.metal);
  hub(0,0,27,19,1,p.dark,p.coal,p.violet);
  hub(0,0,29,10,1,p.violet,p.ink,p.lilac);
  for(const [x,y] of order(r,[[-37,-37],[37,-37],[-37,37],[37,37]])){
    block(x,y,5,24,25,12,5,p.metal,p.dark,p.lo,p.plate);
    block(x,y,17,15,19,19,4,p.plate,p.teal,p.mid,p.ceramic);
    block(x,y,36,17,21,8,4,p.ceramic,p.metal,p.mid,p.hot);
    inset(x,y,44,10,13,p.violet);inset(x,y,44,5,8,p.lilac);
  }
}

function scaffold(b,r,back){
  const {seam,block,lamp}=r,y=back?-49:49;
  for(const side of [-1,1]){
    const x=side*49;
    block(x,y,0,9,10,5,1,p.mid,p.lo,p.metal,p.plate);
    seam(p.dark,5,[x,y,4],[x,y,50]);
    seam(p.mid,2,[x-1,y,4],[x-1,y,50]);
    lamp(x,y,51,4,p.sun);
  }
  seam(p.dark,6,[-49,y,50],[49,y,50]);
  seam(p.plate,2,[-49,y,52],[49,y,52]);
  for(let i=-40;i<=40;i+=16)seam(p.honey,2.4,[i,y,49],[i+3,y,51]);
}
function crane(b,r){
  r.seam(p.dark,6,[0,-52,51],[0,52,51]);
  r.seam(p.plate,2,[0,-52,53],[0,52,53]);
  for(const y of [-48,48]){
    r.block(0,y,47,10,10,9,2,p.metal,p.lo,p.dark,p.plate);
    r.lamp(0,y,56,4,p.honey);
  }
}
module.exports=function colony(add){
  const shells={base,barracks,foundry,outpost,arsenal,bunker,logistics,condenser};
  const draw=(name,n,fn,d=-4,scale=1.04)=>add(name,n,d,scale,scale,
    (b,a,f,t,i)=>{fn(b,stage(b,a),t,i,f);},1.7);
  for(const [kind,{w,d,bay}] of Object.entries(plans)){
    draw(kind+".body",1,(b,r,t,i,f)=>{
      pad(r,w,d);
      const front=bay&&r.project(0,1)[1]>.5;
      if(bay&&!front)entrance(r,bay,d);
      shells[kind](r);
      if(front)entrance(r,bay,d);
    });
    if(bay)draw(kind+".door",6,(b,r,t,i,f)=>door(r,bay,f),1);
  }
  require("./workshops.cjs")(draw);
  for(const key of ["sight","medic","gun","launcher"]){
    add("port."+key,key==="gun"||key==="launcher"?3:6,key==="medic"||key==="sight"?1:9,1.42,1.42,
      (b,a,f,t)=>{
        const {hub,seam,block,lamp}=stage(b,a);
        hub(0,0,0,5,3,p.metal,p.dark,p.plate);
        if(key==="medic"){
          const tone=t<.5?p.shine:p.mint;
          seam(tone,2,[-3,0,4],[3,0,4]);seam(tone,2,[0,-3,4],[0,3,4]);
        }else if(key==="sight"){
          block(0,0,2,4,4,6,1,p.ceramic,p.pine,p.teal,p.plate);
          lamp(0,0,9,4,t>.6?p.shine:p.aqua);
        }else{
          const launcher=key==="launcher",end=(launcher?17:14)-f*1.35;
          seam(p.ink,launcher?6:4,[0,0,2],[end,0,2]);
          seam(p.plate,launcher?3:2,[2,0,3],[end-2,0,3]);
          if(launcher)seam(p.honey,2,[7,-2,4],[7,2,4]);
          lamp(0,0,4,4,launcher?p.sun:p.aqua);
          return stage(b,a).project(end,0,2);
        }
      },1.35);
  }
  draw("site.pad",1,(b,r)=>pad(r,112,112),1,1);
  for(const key of ["front","back"])draw("site."+key,1,(b,r)=>scaffold(b,r,key==="back"),1);
  draw("site.crane",1,crane,1);
};
