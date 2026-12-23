"use strict";
const {rig,p,TAU}=require("./pen.cjs");
const {abs,cos,sin,PI}=Math;
const stage=(b,a=0)=>rig(b,a,0,0,0,.73,.73);
function foot(r,w,d){
  const {block,seam,inset}=r;
  block(0,0,0,w,d,5,11,p.metal,p.ink,p.dark,p.mid);
  block(0,0,5,w-6,d-7,4,8,p.lo,p.dark,p.ink,p.metal);
  for(const s of [-1,1]){
    seam(p.cam,3,[s*(w*.5-5),-d*.22,9],[s*(w*.5-5),d*.22,9]);
    inset(s*w*.25,d*.5-4,9,w*.15,2,p.orange);
  }
}
function cap(r,x,y,z,w,d,h,bright){
  const {block,seam,inset,vent}=r;
  block(x,y,z,w,d,h-3,4,p.cam,p.ox,p.wine,p.red);
  block(x,y,z+h-6,w,d,6,5,bright?p.red:p.cam,p.cam,p.ox,bright?p.peach:p.red);
  vent(x,y-2,z+h,w*.57,d*.48,Math.ceil(w/6));
  inset(x,y+d*.29,z+h,Math.floor(w*.5),2,p.ox);
  const a=y+d/2;
  for(let i=-1;i<=1;i++)seam(i===0?p.red:p.ox,1.8,[x+i*w*.18,a,z+3],[x+i*w*.18,a,z+h-8]);
}
function turret(b,r){
  const {block,hub,seam}=r;
  foot(r,48,46);
  block(0,0,9,38,33,8,7,p.red,p.ox,p.cam,p.peach);
  for(const s of [-1,1]){
    block(15*s,0,9,11,30,9,3,p.metal,p.wine,p.dark,p.mid);
    seam(p.orange,3,[15*s,-9,18],[15*s,9,18]);
  }
  hub(0,0,16,15,4,p.metal,p.wine,p.red);
  hub(0,0,21,10,2,p.lo,p.ink,p.mid);
}
function bastion(b,r,south){
  const {block,seam,inset,vent,hub}=r;
  foot(r,86,83);
  block(0,0,7,67,66,21,12,p.metal,p.wine,p.ox,p.mid);
  block(0,0,26,70,69,6,13,p.cam,p.ox,p.wine,p.red);
  for(const s of [-1,1]){
    if(south){
      cap(r,s*29,0,9,17,60,28,true);
      for(const y of [-20,20]){
        hub(s*28,y,36,9,3,p.plate,p.ox,p.ceramic);
        hub(s*28,y,40,6,5,p.metal,p.dark,p.mid);
        inset(s*28,y,47,5,4,p.orange);
      }
    }else{
      for(const y of [-24,24])cap(r,s*27,y,8,24,24,22,true);
      block(31*s,0,24,14,24,14,3,p.metal,p.dark,p.ox,p.mid);
      inset(s*31,0,39,6,15,p.orange);
    }
    block(s*12,32,8,14,8,16,2,p.cam,p.dark,p.ox,p.red);
    seam(p.red,2,[s*12,36,12],[s*12,36,20]);
  }
  hub(0,-1,32,24,5,p.red,p.ox,p.peach);
  hub(0,-1,39,18,3,p.metal,p.wine,p.mid);
  vent(0,23,32,33,11,10);
  if(!south){
    seam(p.ink,3.8,[-33,-18,31],[-35,-18,56]);
    seam(p.mid,1.7,[-34,-18,31],[-36,-18,54]);
    r.lamp(-35,-18,56,4,p.sun);
  }
}
function jammer(b,r){
  const {block,hub,seam,inset}=r;
  foot(r,56,55);
  hub(0,0,8,24,7,p.metal,p.wine,p.mid);
  hub(0,0,17,15,6,p.cam,p.ox,p.red);
  for(const s of [-1,1]){
    cap(r,20*s,6,7,15,27,17,false);
    block(s*20,5,24,6,8,25,2,p.mid,p.lo,p.metal,p.plate);
    block(s*20,5,47,9,9,13,2,p.red,p.ox,p.cam,p.peach);
    inset(s*20,5,60,6,5,p.orange);
    seam(p.metal,2,[s*20,5,60],[s*21,5,70]);
  }
  block(0,0,22,18,16,22,4,p.red,p.wine,p.ox,p.peach);
  hub(0,0,44,12,4,p.metal,p.ox,p.mid);
  block(0,0,49,6,6,26,1,p.mid,p.lo,p.ox,p.plate);
}
function interference(b,r,t){
  const {seam,lamp,project}=r;
  for(let i=0;i<3;i++){
    const [x,y]=project(0,0,46+10*i);
    b.at(x,y,0,()=>{
      const band=stage(b,t*TAU*(i%2?-1:1)+i*.8);
      band.block(0,0,0,26-i*4,7,5,2,p.cam,p.wine,p.ox,p.red);
      for(const s of [-1,1])band.lamp(s*(12-i*2),0,4,4,p.sun);
    });
  }
  lamp(0,0,75,5,t<.25?p.hot:p.orange);
  for(const s of [-1,1]){
    const z=34+sin(t*TAU)*7;
    seam(p.orange,2.4,[20*s,9,z],[20*s,9,z+5]);
    lamp(s*21,5,70,3,t>.5?p.hot:p.red);
  }
}
function citadel(b,r){
  const {block,hub,seam}=r;
  foot(r,96,90);
  hub(0,0,8,38,13,p.cam,p.wine,p.red);
  hub(0,0,24,31,12,p.metal,p.ox,p.mid);
  hub(0,0,39,26,7,p.red,p.cam,p.peach);
  block(0,0,47,40,40,9,10,p.metal,p.wine,p.lo,p.mid);
  hub(0,0,56,18,5,p.lo,p.dark,p.red);
  for(const s of [-1,1]){
    seam(p.orange,3,[s*12,26,34],[s*20,20,34],[s*24,13,34]);
    cap(r,s*20,32,8,19,21,17,false);
  }
}
function pylon(b,r,extension,active){
  // One shared telescoping shield post. Its crystal moves on a separate
  // layer so each of the three tips can carry a different charge.
  const {block,hub,seam,vent}=r;
  const z=24+35*extension;
  block(0,0,7,23,20,14,5,p.metal,p.dark,p.lo,p.mid);
  block(0,0,19,14,13,z-16,3,p.cam,p.ox,p.wine,p.red);
  if(active){
    seam(p.ink,6,[0,7,25],[0,7,z-2]);
    seam(p.orange,3,[0,7,25],[0,7,z-2]);
    for(const s of [-1,1])seam(p.red,2,[6*s,5,26],[6*s,5,z-5]);
  }
  hub(0,0,z,11,5,p.red,p.wine,p.peach);
  hub(0,0,z+7,7,2,p.metal,p.ink,p.mid);
  if(active)r.inset(0,0,z+10,9,7,p.honey);
  else vent(0,0,z+10,9,7,3);
}
function shieldTip(b,r,t){
  const w=.5-.5*cos(t*TAU),z=69+5*w,d=6+2*w;
  const {face,seam,lamp}=r;
  seam(p.sun,4,[0,7,25+t*25],[0,7,33+t*25]);
  const top=[0,0,z+16],mid=[-2+4*w,0,z+7],base=[0,0,z];
  face(p.orange,[top,[-d,0,z+7],base,[d,0,z+7]],1.5);
  face(p.sun,[top,[-d,0,z+7],mid,base]);
  face(p.red,[base,mid,[d,0,z+7]]);
  seam(p.hot,1.5,top,mid);
  lamp(...mid,3+w*2,p.hot);
}
function chimney(b,r,t){
  const h=7*(.5-.5*cos(t*TAU));
  r.hub(0,0,0,6,h+1,p.metal,p.ox,p.mid);
  r.hub(0,0,h+2,4.7,1,h>4?p.orange:p.cam,p.wine,p.red);
  r.lamp(0,0,h+4,3.8,h>4?p.hot:p.sun);
}
function shutter(b,r,t){
  const light=(.5-.5*cos(t*TAU))*13;
  r.inset(0,0,0,9,18,p.wine);
  for(let i=0;i<4;i++){
    const c=light>i*4?i===3?p.sun:p.orange:p.ox;
    r.inset(0,6-i*4,0,7,2.7,c);
  }
}
function sensor(b,r,t){
  const x=sin(TAU*t)*11;
  r.seam(p.wine,4.2,[-11,16,14],[11,16,14]);
  r.seam(p.orange,3.2,[x-4,16,14],[x+4,16,14]);
  r.lamp(x,16,14,3.4,p.hot);
}
function pulse(b,r,t){
  // The wheel tightens around the powered coil and opens on each pulse.
  const z=30+5*sin(TAU*t);
  for(let i=0;i<3;i++){
    const h=z+9*i+3*cos(t*TAU+i*2);
    r.hub(0,0,h,11-i,3,p.azure,p.blue,p.frost);
    r.lamp(0,0,h+4,8,p.shine);
    r.lamp(0,0,h+6,4,p.hot);
    const a=TAU*(t+i/3),x=cos(a)*13,y=sin(a)*13;
    r.seam(p.azure,2.2,[x,y,h],[x,y,h+6]);
    r.lamp(x,y,h+7,3.4,p.frost);
  }
}
function barrier(b,r){
  const {block,seam,inset,vent}=r;
  block(0,0,0,28,116,29,4,p.metal,p.ox,p.lo,p.mid);
  block(0,0,28,32,114,10,4,p.cam,p.wine,p.dark,p.red);
  for(let i=-2;i<=2;i++){
    const y=i*22;
    block(0,y,38,27,19,5,3,p.metal,p.dark,p.lo,p.mid);
    for(const s of [-1,1])seam(p.honey,2.6,[s*11,y-6,43],[s*11,y+6,43]);
    vent(1,y,43,11,12,3);
  }
  inset(0,55,38,20,4,p.orange);
}
function power(b,r){
  const {block,hub,seam}=r;
  foot(r,77,73);
  for(const s of [-1,1]){
    cap(r,24*s,0,7,19,57,20,false);
    block(15*s,0,8,7,36,12,2,p.mid,p.dark,p.metal,p.plate);
    seam(p.metal,4,[26*s,16,27],[26*s,25,31],[15*s,25,31],[8*s,15,25]);
  }
  hub(0,0,10,22,7,p.cam,p.ox,p.red);
  hub(0,0,19,17,5,p.metal,p.dark,p.mid);
  hub(0,0,26,13,4,p.dark,p.ink,p.metal);
}
function depot(b,r){
  const {block,inset,seam,vent}=r;
  foot(r,125,110);
  block(0,0,6,100,92,32,8,p.metal,p.ox,p.wine,p.mid);
  block(0,-3,38,83,83,10,8,p.red,p.cam,p.ox,p.peach);
  block(0,-3,47,62,70,5,6,p.metal,p.dark,p.lo,p.plate);
  for(let i=-1;i<=1;i++){
    const x=i*18;
    block(x,-4,52,15,57,7,4,p.mid,p.lo,p.metal,p.plate);
    vent(x,-21,59,9,13,3);
    inset(x,3,59,10,22,p.dark);
  }
  for(const s of [-1,1]){
    for(const y of [-27,8])cap(r,46*s,y,8,20,33,38,true);
    block(36*s,36,8,25,21,20,4,p.cam,p.wine,p.ox,p.red);
    vent(36*s,36,28,16,12,4);
  }
  block(0,44,7,48,6,30,2,p.plate,p.lo,p.dark,p.mid);
  for(let i=0;i<4;i++)seam(p.metal,2.1,[-19,47,11+i*6],[19,47,11+i*6]);
  seam(p.orange,2.6,[-22,47,32],[22,47,32]);
}
module.exports=function forts(add){
  const draw=(name,n,fn,density=1.16)=>add(name,n,1,density,density,
    (b,a,f,t,i)=>{fn(b,stage(b),t,i,f);},1.7);
  draw("turret.body",1,turret);
  draw("turret.sensor",24,sensor);
  for(const key of ["bastion","south"]){
    draw(key+".body",1,(b,r)=>bastion(b,r,key==="south"));
    draw(key+".alarm",16,key==="south"?chimney:shutter);
  }
  draw("jammer.body",1,jammer);
  draw("jammer.spin",32,interference);
  draw("citadel.body",1,citadel);
  draw("citadel.post",1,(b,r)=>pylon(b,r,1,true));
  draw("citadel.shield",24,shieldTip);
  draw("citadel.open",10,(b,r,t,i,f)=>pylon(b,r,f,false));
  draw("archive-gate.body",1,barrier);
  draw("archive-gate.signal",12,(b,r,t)=>{
    const y=cos(t*TAU)*40;
    for(const s of [-1,1]){
      r.seam(p.orange,3.4,[s*11,y-8,43],[s*11,y+8,43]);
      r.lamp(s*11,y,43,4,p.hot);
    }
  });
  draw("power-node.body",1,power);
  draw("power-node.coil",18,pulse);
  draw("archive-depot.body",1,depot);
  draw("archive-depot.read",14,(b,r,t)=>{
    const y=3+sin(t*TAU)*8;
    r.inset(0,y,0,9,6,p.orange);r.inset(0,y-1,0,8,2,p.hot);
    for(let i=0;i<3;i++)r.inset(0,13-i*4,0,6,2,p.honey);
  });
};
