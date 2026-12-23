"use strict";
const {rig,p,TAU}=require("./pen.cjs");
const {abs,cos,sin,PI}=Math;

// Debris has its own low silhouette. Reuse the last known orientation without
// touching the operation's random stream or leaving a standing, flashing unit.
const infantry=["hero","rifle","medic","shield","grenadier","sentinel","warden","rocket"];
const crawlers=["scout","drone","runner","bomber","flamer"];
const vehicles=["tank","artillery","mortar","armored"];
const foundations={
  base:[86,86],barracks:[120,120],foundry:[160,120],outpost:[160,160],
  bunker:[120,120],arsenal:[120,80],logistics:[80,80],condenser:[120,120],
  bastion:[86,83],south:[86,83],citadel:[96,90],turret:[48,46],jammer:[56,55],
  "power-node":[77,73],"archive-depot":[125,110],
};
function fallen(b,kind,a){
  const r=rig(b,a,0,0,0,.73,.73),{block,seam,hub,lamp}=r;
  const hostile=infantry.indexOf(kind)>4,top=hostile?p.rust:p.mid;
  for(const s of [-1,1]){
    seam(p.ink,4,[-2,s*2,2],[-8,s*4,2],[-12-s,s*4,1]);
    seam(p.metal,2,[-9,s*4,2],[-12-s,s*4,2]);
  }
  block(0,0,1,13,12,4,3,top,p.ink,p.dark,p.mid);
  block(-3,-1,5,7,9,3,1,p.metal,p.lo,p.dark,p.mid);
  hub(9,-1,1,4,3,top,p.lo,hostile?p.cam:p.plate);
  if(kind==="shield"){
    block(2,-11,0,21,11,3,3,p.metal,p.lo,p.dark,p.mid);
    seam(p.mid,2,[-3,-11,4],[5,-11,4]);
  }
  if(kind==="medic"||kind==="grenadier"){
    block(-6,-7,0,11,6,4,1,p.metal,p.dark,p.lo,kind==="medic"?p.jade:p.terra);
    lamp(-6,-7,5,2,p.plate);
  }
  if(kind==="hero")seam(p.terra,3,[4,-4,4],[5,-9,2],[0,-12,1]);
  const rocket=kind==="rocket",heavy=kind==="warden";
  seam(p.ink,rocket?7:heavy?5:3,[3,7,2],[rocket?23:heavy?19:16,9,1]);
  seam(p.metal,rocket?4:2,[4,7,3],[rocket?21:13,8,2]);
}
function broken(b,kind,a){
  const r=rig(b,a,0,0,0,.73,.73),{block,seam,hub,vent}=r;
  const enemy=crawlers.indexOf(kind)>1,tone=enemy?p.ox:p.metal;
  for(const s of [-1,1])for(const f of [-1,1]){
    seam(p.dark,4,[f*5,s*4,3],[f*9,s*8,3],[f*13+s*3,s*11,0]);
    seam(p.metal,2,[f*9,s*8,4],[f*13+s*3,s*11,1]);
  }
  if(kind==="bomber"){
    hub(0,0,1,9,2,p.wine,p.dark,p.cam);hub(0,0,4,6,1,p.dark,p.ink,p.terra);
    return;
  }
  block(0,0,2,19,15,4,4,tone,p.ink,p.dark,enemy?p.rust:p.mid);
  vent(-3,0,6,8,9,3);
  if(kind==="scout"){
    seam(p.mid,2,[-2,-1,7],[8,-11,3]);
    block(9,-11,0,11,5,4,1,p.plate,p.dark,p.lo,p.mid);
  }else if(kind==="drone"){
    for(const s of [-1,1])seam(p.terra,2,[6,s*3,3],[16,s*4,1],[18,s*2,2]);
  }else if(kind==="flamer"){
    for(const s of [-1,1])hub(-5,s*6,5,4,3,p.cam,p.dark,p.rust);
    seam(p.ink,5,[5,0,4],[21,4,2]);
  }else for(const s of [-1,1])seam(p.cam,2,[8,s*3,4],[15,s*6,2],[17,s*4,0]);
}
function scrap(b,kind,a){
  const r=rig(b,a,0,0,0,.73,.73),{block,seam,hub,vent}=r;
  const armor=kind==="armored",hostile=kind==="tank"||kind==="mortar",tone=hostile?p.ox:p.metal;
  for(const s of [-1,1]){
    if(armor)for(const x of [-14,0,14])hub(x,13*s,0,5,3,p.lo,p.ink,p.metal);
    else{
      block(0,s*13,1,41,9,6,2,p.metal,p.dark,p.lo,p.mid);
      vent(1,s*13,7,34,6,10);
    }
  }
  block(-1,0,1,39,23,7,5,tone,p.dark,p.lo,hostile?p.rust:p.mid);
  block(-5,2,8,21,18,4,4,p.metal,p.ink,p.dark,p.mid);
  hub(-5,2,13,6,1,p.dark,p.ink,p.lo);
  const x=kind==="mortar"?20:kind==="artillery"?35:28;
  seam(p.ink,armor?4:7,[2,3,10],[x,7,2]);
  seam(p.metal,armor?2:4,[3,3,11],[x,7,3]);
  if(kind==="artillery")seam(p.lo,4,[1,-3,10],[x-3,1,1]);
  vent(-14,0,9,8,13,3);
}
function ruin(b,kind,a,index){
  const {block,seam,vent,hub}=rig(b,a,0,0,0,.73,.73),[w,d]=foundations[kind],
    hostile=index>7,s=Math.min(1,w/90),turn=index*7;
  block(0,0,0,w-4,d-4,2,9,p.lo,p.ink,p.dark,p.metal);
  block(0,0,2,w-14,d-14,2,7,p.dark,p.ink,p.lo,p.metal);
  const chunks=[];
  for(let i=0;i<17;i++){
    const t=i*2.4+turn,range=.12+.26*(i%4)/3;
    const x=cos(t)*range*w,y=sin(t)*range*d;
    chunks.push([x,y,i,cos(a)*y+sin(a)*x]);
  }
  for(const [x,y,i] of chunks.sort((a,b)=>a[3]-b[3])){
    const h=(4+((i*3+turn)%13))*s;
    const tone=[p.metal,hostile?p.ox:p.mid,p.ash,p.lo][i%4];
    block(x,y,4,s*(13+i%5*3),s*(12+i%4*3),h,3,tone,p.ink,p.dark,i%2?p.slag:p.metal);
    if(i%5===1)vent(x,y,h+4,10*s,8*s,3);
    if(i%5===3)seam(p.terra,2,[x-4,y,h+4],[x+3,y,h+4]);
  }
  if(["base","bunker","condenser","turret","citadel"].includes(kind)){
    hub(-4,0,12,13*s,3,p.metal,p.dark,p.ash);
    hub(-4,0,17,8*s,1,p.ink,p.lo,p.dark);
  }
  if(["bastion","south","turret","citadel","jammer"].includes(kind)){
    seam(p.ink,6,[0,0,15],[w*.31,9,5]);
    seam(p.metal,3.5,[0,0,16],[w*.31,9,6]);
  }
}
function flash(b,a,f,i,type){
  const {poly,line,dot,at}=b;
  const blue=type==="ion",flame=type==="flame",strength=1-f*.82;
  const length=(flame?32:21)*strength;
  at(0,0,Math.atan2(.73*sin(a),cos(a)),()=>{
    const edge=blue?p.teal:flame?p.red:p.orange,colour=blue?p.shine:p.sun,w=(flame?11:6)*strength;
    poly(edge,[-2,0,3,-w*.44,2,-w,7,-w*.53,length*.77,-w*.74,length*.58,-w*.23,length,0,
      length*.5,w*.2,length*.64,w*.75,7,w*.52,3,w,2,w*.4]);
    poly(colour,[-1,0,2,-w*.78,5,-w*.35,length*.74,0,5,w*.4,2,w*.8]);
    line(p.hot,2.4,[0,0,length*.55,0]);
    if(i===1||i===2)for(let k=-1;k<=1;k++)dot(colour,length+3+i*k*4,k*(3+i*2),1.2);
  });
}
function sparks(b,t,kind){
  const {line,dot,rect}=b;
  for(let i=0;i<6;i++){
    const q=(t+i*.253)%1,a=i*2.4;
    const h=12*q-11*q*q,x=cos(a)*11*q,y=sin(a)*7*q-h*3;
    const col=kind==="smoke"?i%2?p.ash:p.metal:kind==="heal"?p.mint:i%2?p.shine:p.sun;
    if(kind==="heal"){
      const z=8-20*q;rect(col,x*1.6-2,z,5,1.4);rect(col,x*1.6,z-2,1.4,5);
    }else if(kind==="smoke")dot(col,x+q*7,-23*q,1+q*2);
    else line(col,1.2,[x,y,x+cos(a)*2,y+sin(a)*2]);
  }
}
module.exports=function debris(add){
  for(const [list,fn] of [[infantry,fallen],[crawlers,broken],[vehicles,scrap]]){
    for(const kind of list)add(kind+".wreck",1,9,1.24,1.24,(b,a)=>fn(b,kind,a),1.6);
  }
  Object.keys(foundations).forEach((kind,i)=>add(kind+".wreck",1,i<8?-4:1,.82,.82,(b,a)=>ruin(b,kind,a,i),1.7));
  for(const type of ["ion","flame","fire"])
    add("fx."+type,4,17,1.4,1.4,(b,a,f,t,i)=>flash(b,a,f,i,type),1.3);
  for(const type of ["weld","smoke","heal"])
    add("fx."+type,8,1,1.4,1.4,(b,a,f,t)=>sparks(b,t,type),1.3);
  add("fx.boost",6,9,1.12,1.12,(b,a,f,t)=>{
    const {seam,lamp}=rig(b,a,0,0,0,.73,.73);
    for(const s of [-1,1]){
      const n=22+sin(t*TAU+s)*7;
      seam(p.teal,4,[-6,5*s,15],[-n,6*s,16]);
      seam(p.shine,2.1,[-7,5*s,16],[-n*.74,6*s,16]);
      lamp(-n-6,6*s,16,2,p.aqua);
      seam(p.aqua,1.7,[-n*.62,s*7,8],[-n*1.25,s*7,8]);
    }
  },1.3);
  add("fx.block",5,9,1.32,1.32,(b,a,f)=>{
    const {seam,lamp}=rig(b,a,0,0,0,.73,.73);
    const x=12+f*7;
    for(const s of [-1,1]){
      seam(f>.6?p.aqua:p.frost,2,[x-4,s*12,15],[x,s*8,15],[x,s*3,15]);
      for(const h of [-1,1])lamp(x+f*2,s*5,15+h*(5+f*6),3-f*1.5,p.shine);
    }
    lamp(x,0,15,6-4*f,p.hot);
  },1.4);
  add("fx.brass",6,1,1.6,1.6,(b,a,f)=>{
    const x=-4*f,y=-sin(PI*f)*7+5*f;
    b.line(p.honey,2,[x,y,x+2*cos(TAU*f),y+2*sin(TAU*f)]);
    b.dot(p.hot,x,y,1);
  },1.2);
  add("fx.warning",2,1,1.4,1.4,(b,a,f)=>{
    b.poly(f?p.sun:p.orange,[-6,0,0,-10,6,0],1.3);
    b.rect(p.dark,-.8,-7,1.6,3);b.rect(p.dark,-.8,-3,1.6,1.6);
  },1.25);
};
