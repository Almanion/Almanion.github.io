"use strict";
const {rig,p,TAU}=require("./pen.cjs");
const {abs,cos,sin,PI}=Math;
const stage=(b,a=0)=>rig(b,a,0,0,0,.73,.73);
function crystal(r,x,y,size,matter,lean){
  const {face,seam}=r;
  const [light,mid,shadow,edge]=matter?[p.plasma,p.lilac,p.violet,p.wine]:[p.hot,p.sun,p.honey,p.terra];
  const a=[x-size*.3,y,4],u=[x+size*.24,y,4],v=[x,y+size*.18,3],
    c=[x+size*(lean-.24),y,size*.65],e=[x+size*(lean+.29),y,size*.61],
    d=[x+size*lean,y+size*.21,size*.73],tip=[x+size*lean,y,size+4];
  face(edge,[a,c,tip,e,u,v],2);
  face(shadow,[d,e,u,v]);face(mid,[a,c,d,v]);face(light,[c,tip,d]);face(mid,[tip,e,d]);
  seam(edge,1.2,c,a,v,u);seam(light,1.4,c,d,v);
}
function ore(b,r,matter,empty){
  const {hub,block}=r;
  if(matter){
    hub(0,0,0,48,3,p.metal,p.dark,p.mid);
    hub(0,0,5,39,2,p.coal,p.wine,p.violet);
    hub(0,0,8,24,1,empty?p.lo:p.violet,p.coal);
  }
  for(const [x,y,t] of [[-12,-11,.35],[4,-17,.25],[17,-6,.62],[-19,7,.46],[-5,12,.54],[13,13,.4]]){
    const u=x*(matter?1.64:1),v=y*(matter?1.5:1);
    block(u,v,matter?4:0,12+t*12,8+t*14,4+t*6,4,matter?p.coal:p.ash,p.dark,p.lo,matter?p.violet:p.slag);
    if(!empty||t<.36)crystal(r,u,v+2,empty?10:17+t*31,matter,x*.019);
  }
  if(!empty)crystal(r,0,1,42,matter,.12);
}
function beacon(b,r,kind){
  const {block,hub,vent,seam,inset}=r;
  const relay=kind==="relay",watch=kind==="watch",cache=kind==="cache";
  if(cache){
    block(0,0,0,23,17,11,3,p.honey,p.terra,p.rust,p.sun);
    for(const x of [-7,7]){
      block(x,0,0,4,19,12,1,p.mid,p.dark,p.lo,p.plate);
      inset(x,0,12,2,9,p.teal);
    }
    inset(0,0,12,6,3,p.dark);return;
  }
  block(0,0,0,relay?38:31,26,5,6,p.metal,p.dark,p.lo,p.mid);
  if(watch||relay){
    for(const s of [-1,1]){
      const x=s*(relay?13:10);
      block(x,0,4,7,17,8,3,p.plate,p.lo,p.metal,p.ceramic);
      seam(p.ink,5,[x,0,11],[s*4,0,28]);
      seam(p.mid,2,[x-1,0,11],[s*4-1,0,28]);
    }
    hub(0,0,22,10,5,p.mid,p.dark,p.plate);
    if(relay){
      block(0,0,29,12,12,15,2,p.plate,p.teal,p.lo,p.ceramic);
      for(const s of [-1,1]){
        seam(p.dark,3,[s*4,0,41],[s*6,0,52]);
        seam(p.plate,1.6,[s*5,0,46],[s*6,0,52]);
      }
    }else{
      block(0,0,30,27,19,7,3,p.plate,p.lo,p.mid,p.hot);
      inset(0,0,37,18,11,p.dark);
    }
  }else{
    block(0,-3,6,21,17,14,4,p.mid,p.lo,p.dark,p.plate);
    block(0,-3,20,25,17,6,3,p.plate,p.metal,p.mid,p.ceramic);
    inset(0,-3,26,18,11,p.ink);
    vent(0,7,5,14,5,4);
  }
}
function status(b,r,kind,t,active){
  const {lamp,inset,block}=r;
  const colour=active?p.aqua:p.orange,light=active?p.shine:p.sun;
  if(kind==="cache"){
    lamp(0,0,13,4,t>.6?p.shine:p.aqua);
  }else if(kind==="relay"){
    lamp(0,0,44,6,light);lamp(0,6,36,5,colour);
    for(const s of [-1,1])lamp(6*s,0,52,3,t>.5?light:colour);
  }else if(kind==="watch"){
    const [x,y]=r.project(0,0,39);
    b.at(x,y,0,()=>{
      const arm=stage(b,t*TAU);
      arm.block(0,0,0,27,7,5,3,p.metal,p.lo,p.dark,p.mid);
      for(const s of [-1,1])arm.lamp(s*9,0,5,4,light);
    });
  }else{
    inset(0,-3,26,14,8,active?p.teal:p.terra);
    inset(0,-5+t*5,26,13,3,light);
  }
}
function dock(b,r){
  const {block,inset,seam,hub}=r;
  block(0,0,0,126,126,5,14,p.metal,p.dark,p.lo,p.mid);
  inset(0,0,5,98,98,p.lo);
  hub(0,0,5,43,2,p.mid,p.lo,p.plate);
  hub(0,0,9,38,1,p.metal,p.lo);
  for(const s of [-1,1]){
    block(50*s,0,5,14,100,6,4,p.plate,p.lo,p.mid,p.ceramic);
    inset(50*s,0,11,7,87,p.teal);
    for(const v of [-1,1]){
      const x=30*s,y=32*v;
      seam(p.plate,2,[x-10*s,y,11],[x,y,11],[x,y-9*v,11]);
    }
  }
  block(68,-30,3,16,24,18,4,p.plate,p.lo,p.mid,p.hot);
  inset(68,-30,21,9,15,p.teal);
}
// Interactable terrain uses the same palette and real-time bearing as the
// colony, but amber beacons and lilac signal receivers are neutral.
function pod(b,empty){
  const r=stage(b,-.43),{block,vent,inset,seam,lamp}=r;
  for(const s of [-1,1]){
    block(0,s*15,1,39,9,8,3,p.metal,p.lo,p.dark,p.mid);
    block(-6,s*15,9,19,7,5,2,p.honey,p.terra,p.terra,p.sun);
    seam(p.mid,3,[4,s*16,13],[15,s*16,11],[24,s*21,2]);
  }
  block(0,0,3,49,26,10,8,p.lo,p.metal,p.dark,p.mid);
  block(-3,0,13,39,22,10,6,p.plate,p.mid,p.metal,p.hot);
  block(-10,0,23,10,20,3,2,p.orange,p.terra,p.ox,p.sun);
  block(6,0,22,19,19,4,4,p.dark,p.mid,p.metal,p.ceramic);
  if(empty){
    block(-20,0,22,15,20,4,3,p.plate,p.ash,p.dark,p.hot);
    inset(6,0,27,13,13,p.ink);
    vent(6,0,27,9,7,3);
  }else{
    block(6,0,26,14,15,4,4,p.azure,p.blue,p.dark,p.frost);
    inset(6,-3,31,9,3,p.aqua);
  }
  seam(p.ink,3,[-18,0,22],[-22,0,36]);
  lamp(-22,0,36,5,empty?p.lo:p.red);
}
function receiver(b,r){
  const {block,hub,lamp}=r;
  hub(0,0,0,24,7,p.mid,p.dark,p.plate);
  for(const s of [-1,1]){
    block(19*s,0,1,9,13,8,3,p.ash,p.ink,p.lo,p.plate);
    lamp(19*s,4,8,4,p.violet);
  }
  hub(0,0,7,15,4,p.metal,p.lo,p.plate);
  block(0,0,10,12,12,23,3,p.mid,p.dark,p.lo,p.plate);
  block(0,0,29,18,14,6,3,p.lilac,p.wine,p.violet,p.plasma);
}
function dish(b,t,online){
  const a=Math.sin(t*TAU)*1.12-.2;
  const r=rig(b,a,0,0,34,.73,.73),{face,seam,lamp}=r;
  const rim=[],core=[0,0,0];
  for(let i=0;i<12;i++){
    const u=i*TAU/12;
    rim.push([6+12*sin(u),22*cos(u),8-10*sin(u)]);
  }
  const tone=online?p.aqua:p.lilac;
  for(let i=0;i<12;i++)face(i%2?p.metal:p.mid,[core,rim[i],rim[(i+1)%12]],1);
  seam(p.ink,4,...rim,rim[0]);seam(p.ceramic,2,...rim,rim[0]);
  for(const i of [1,5,9])seam(tone,1.7,rim[i],[17,0,22]);
  lamp(17,0,22,7,p.dark);lamp(17,0,23,4,tone);
  lamp(0,0,0,6,p.plate);
}
function serviceArm(b,r,t,on){
  const {block,seam,lamp,hub}=r,k=on?Math.sin(TAU*t):0;
  block(0,0,0,29,44,7,6,p.metal,p.dark,p.ink,p.mid);
  block(-4,0,7,20,34,10,5,p.plate,p.mid,p.lo,p.hot);
  hub(-2,0,15,10,4,p.pine,p.dark,p.mint);
  const pivot=[-2,0,20],joint=[5+k*5,0,40],tip=[20+k*9,0,29-k*3];
  seam(p.ink,11,pivot,joint,tip);seam(p.mid,7,pivot,joint,tip);
  seam(p.plate,3,[-4,0,20],[joint[0]-2,0,40],[tip[0]-1,0,31]);
  lamp(...joint,10,p.dark);lamp(...joint,6,p.jade);
  lamp(...tip,8,p.dark);lamp(...tip,4,on?p.mint:p.honey);
  if(on&&k>.12)seam(p.mint,2,tip,[tip[0]+5,0,5]);
}
module.exports=function landmarks(add){
  const draw=(name,n,fn,density=1.2)=>add(name,n,1,density,density,
    (b,a,f,t,i)=>{fn(b,stage(b),t,i,f);},1.7);
  for(const type of ["matter","alloy"]){
    for(const state of ["full","empty"])
      draw(type+"."+state,1,(b,r)=>ore(b,r,type==="matter",state==="empty"));
    draw(type+".gleam",8,(b,r,t)=>{
      const x=4-Math.cos(t*TAU)*1.5,y=-29+t*7;
      const h=1+3*sin(t*PI);
      b.rect(p.hot,x-h,y-.7,h*2,1.4);b.rect(p.hot,x-.7,y-h,1.4,h*2);
    });
  }
  for(const type of ["cache","watch","console","relay"]){
    draw(type+".body",1,(b,r)=>beacon(b,r,type));
    for(const state of type==="cache"?["online"]:["online","standby"])
      draw(type+"."+state,type==="watch"?10:6,(b,r,t)=>status(b,r,type,t,state==="online"));
  }
  draw("pod.body",1,b=>pod(b,false),1);
  draw("pod.empty",1,b=>pod(b,true),1);
  draw("pod.lamp",8,(b,r,t)=>{
    const glow=1+Math.max(0,Math.sin(t*TAU))*2;
    const pos=stage(b,-.43).project(-22,0,36);
    b.dot(p.orange,...pos,glow*1.6);b.dot(p.hot,...pos,glow*.85);
  });
  draw("array.body",1,receiver,1);
  draw("array.receive",14,(b,r,t)=>dish(b,t,false),1);
  draw("array.link",14,(b,r,t)=>dish(b,t,true),1);
  for(const side of [-1,1]){
    const rigged=b=>stage(b,side===1?Math.PI:0);
    draw("ring."+side+".idle",1,b=>serviceArm(b,rigged(b),0,false),1);
    draw("ring."+side+".repair",10,(b,r,t)=>serviceArm(b,rigged(b),t,true),1);
  }
  draw("dock.body",1,dock,1);
  draw("dock.progress",12,(b,r,t,i,f)=>{
    for(const s of [-1,1])r.inset(50*s,43-f*43,11,5,3+f*83,i===11?p.mint:p.frost);
    r.lamp(68,-30,21,7,i===11?p.shine:p.aqua);
  },1);
};
