"use strict";
// Workshop parts are drawn about their own pivots. A whole deck or crane
// doesn't need to be copied into every cell for one lamp or tool to move.
const {rig,p,TAU}=require("./pen.cjs");
const {abs,cos,sin,PI}=Math;
const wave=t=>.5-.5*cos(TAU*t);

// The pedestal, rotating counterweight and slotted receiver have different
// silhouettes even when the dish is seen from the back.
function radar(b,r,t,active){
  const [x,y]=r.project(0,-2,49),angle=t*TAU;
  b.at(x,y,0,()=>{
    const {block,seam,lamp,inset,face}=rig(b,angle,0,0,0,.73,.73);
    const tilt=(active?4:2)*wave(t*2);
    block(0,0,0,14,12,6,2,p.plate,p.lo,p.mid,p.ceramic);
    block(-8,0,4,8,13,7,2,p.teal,p.pine,p.teal,p.aqua);
    inset(-8,0,11,5,7,p.lo);
    seam(p.ink,4,[0,0,7],[15,0,11+tilt]);
    seam(p.plate,2,[0,0,8],[15,0,12+tilt]);
    const v=(u,z)=>[abs(u)*.21+z*.17-4,u,7+z+tilt];
    for(let i=-2;i<2;i++){
      const lo=i*8,hi=lo+8;
      face(i===-2||i===1?p.plate:p.ceramic,[v(lo,0),v(hi,0),v(hi,11),v(lo,11)],1.3);
      seam(p.hot,1.8,v(lo,11),v(hi,11));
      seam(p.teal,3.8,v(lo,6),v(hi,6));
      seam(active?p.shine:p.aqua,1.7,v(lo,7),v(hi,7));
    }
    block(14,0,10+tilt,6,6,5,2,p.metal,p.lo,p.dark,p.plate);
    lamp(14,0,15+tilt,active?6:4,active?p.sun:p.aqua);
    lamp(14,0,16+tilt,2,p.hot);
  });
}
function recruit(b,r,t,active){
  // Each berth lifts on its own pair of struts. Doors stop briefly at both
  // ends. The position of the bright scan line follows the returning sled.
  const {block,inset,seam}=r,slide=wave(t),h=active?12*slide*slide*(3-2*slide):0;
  if(h>1){
    for(const x of [-4,4])block(x,0,0,3,14,h,1,p.mid,p.dark,p.lo,p.plate);
    seam(p.aqua,2,[0,7,0],[0,7,h]);
  }
  block(0,0,h,13,22,4,3,p.plate,p.metal,p.lo,p.ceramic);
  inset(0,0,h+4,9,16,p.dark);
  inset(0,1,h+4,7,11,active?p.teal:p.pine);
  const y=5-11*slide;
  inset(0,y,h+4,8,active?6:3,active&&h>8?p.sun:p.aqua);
  if(active)inset(0,y-1,h+4,6,2,p.hot);
  seam(active?p.shine:p.teal,2,[-3,9,h+4],[3,9,h+4]);
}
function gantry(b,r,t,i){
  const {block,seam,inset}=r;
  const z=i*2;
  block(0,0,z,83,9,7,2,p.plate,p.metal,p.mid,p.ceramic);
  seam(p.teal,3,[-31,0,7+z],[31,0,7+z]);
  for(const s of [-1,1]){
    block(38*s,0,-9,10,14,8,2,p.metal,p.teal,p.lo,p.plate);
    if(z)block(38*s,0,-1,6,9,z+1,1,p.plate,p.lo,p.metal,p.hot);
    block(38*s,0,z-1,9,14,10,2,p.ceramic,p.teal,p.metal,p.hot);
    inset(38*s,0,9+z,4,9,p.teal);
  }
}
function carriage(b,r,t){
  const {block,inset,seam,lamp}=r;
  block(0,0,0,19,15,9,3,p.honey,p.terra,p.rust,p.sun);
  inset(0,0,9,12,9,p.dark);
  const u=wave(t)*7-3.5;
  inset(u,0,9,3,7,p.aqua);
  for(const s of [-1,1])seam(p.plate,2,[7*s,-4,9],[7*s,4,9]);
  lamp(-5,-4,9,3,p.hot);
}
function workpiece(b,r,t,i){
  const {block,inset}=r;
  // The actual chassis sits between these rails. Close the clamps for
  // welding, illuminate the hoist, then pull clear for the launch.
  block(0,0,39,34,47,3,5,p.metal,p.lo,p.mid,p.plate);
  for(let y=-15;y<=15;y+=10)inset(0,y,42,27,5,p.dark);
  if(i>=1)for(const s of [-1,1]){
    const x=(i===4?26:i===1?22:20)*s;
    block(x,0,40,8,44,5,3,p.lo,p.ink,p.dark,p.mid);
    for(let j=-17;j<=17;j+=6)inset(x,j,45,6,3,p.mid);
    if(i>=2)for(const y of [-14,14]){
      block(x,y,45,9,10,5,2,p.plate,p.lo,p.metal,p.ceramic);
      inset(x,y,50,5,6,i===4?p.shine:i===3?p.aqua:p.honey);
    }
  }
}
function torch(b,r,t){
  const {block,seam}=r;
  block(0,0,0,9,8,8,2,p.metal,p.lo,p.dark,p.plate);
  seam(p.aqua,2,[0,0,0],[0,0,-5]);
  b.dot(p.azure,0,4,5.6+sin(t*TAU)*1.5);
  for(let i=0;i<5;i++){
    const f=(t+i*.38)%1,a=i*2.39+Math.floor(t+i*.38),u=cos(a),v=sin(a)*.74;
    const dx=u*(3+14*f),dy=v*(3+14*f)+5*f*f-5*f;
    b.line(i%2?p.sun:p.frost,1.8,[dx,4+dy,dx+u*(5-3*f),4+dy+v*(5-3*f)]);
  }
  b.dot(p.hot,0,4,3.2);
}
function piston(b,r,t,active){
  const {block,inset}=r,lift=active?11*wave(t):0;
  block(0,0,0,10,19,2+lift,2,p.metal,p.pine,p.lo,p.mid);
  block(0,0,2+lift,11,19,3,2,p.plate,p.teal,p.mid,p.hot);
  inset(0,0,5+lift,7,14,p.dark);
  inset(0,0,5+lift,7,9,active?p.honey:p.teal);
  inset(0,5-10*wave(t),5+lift,7,4,active?p.hot:p.aqua);
}
function turbine(b,r,t){
  // Four pitched vanes, one quarter turn per seamless loop.
  const {face,lamp}=r;
  for(let i=0;i<4;i++){
    const a=PI*.5*(i+t);
    const q=(radius,d)=>[radius*cos(a+d),radius*sin(a+d),0];
    face(p.plate,[q(1,0),q(8,.1),q(8,.65),q(4,.46)]);
  }
  lamp(0,0,0,5,p.teal);lamp(0,0,0,2,p.shine);
}
function impeller(b,r,t){
  const {face,seam,lamp}=r;
  b.dot(p.dark,0,0,30,30*.73);
  // One blade pitch forms the loop. The blades fade into the frame at
  // tactical zoom because the intake has no bright gameplay accents.
  for(let i=0;i<6;i++){
    const a=TAU*(i+t)/6;
    const at=(d,k)=>[d*cos(a+k),d*sin(a+k),0];
    face(p.metal,[at(6,0),at(22,.05),at(28,.28),at(28,.75),at(19,.58),at(7,.46)]);
    seam(p.mid,2.25,at(9,.02),at(22,.05),at(28,.28));
  }
  lamp(0,0,0,19,p.lo);lamp(0,0,0,13,p.mid);lamp(0,0,0,8,p.metal);
}
function ward(b,r,t){
  const h=wave(t)**2,size=21+h*5;
  r.inset(-16,23,36,size,7,p.mint);r.inset(-16,23,36,7,size,p.mint);
  const y=13+20*t;
  r.inset(-16,y,36,abs(y-23)<4?size:6,3,p.hot);
  r.inset(-16,23,36,4,4,p.shine);
}
function hatch(b,r,t,active){
  const {seam,lamp,hub}=r;
  const radius=active?14:11,a=t*TAU;
  hub(0,0,47,14,active?5:3,p.lo,p.ink,p.plate);
  const z=active?54:51;
  for(let i=0;i<8;i++){
    const q=i*.125*TAU;
    seam(p.mid,1.6,[cos(q)*9,sin(q)*9,z],[cos(q)*12,sin(q)*12,z]);
  }
  for(let j=0;j<4;j++){
    const u=cos(a-j*.27),v=sin(a-j*.27);
    seam([active?p.sun:p.shine,p.aqua,p.teal,p.pine][j],2.5,[u*4,v*4,z],[u*radius,v*radius,z]);
  }
  lamp(0,0,z,7,p.metal);lamp(0,0,z,4,active?p.sun:p.aqua);
  if(active)lamp(cos(a)*11,sin(a)*11,z,4,p.hot);
}
function armory(b,r,t,active){
  const {block,seam,face,inset}=r;
  const press=wave(t);
  const travel=active?Math.min(1,press*1.35)*7:0;
  const z=active?37+travel:35;
  block(0,0,34,17,21,z-34,4,p.metal,p.dark,p.lo,p.mid);
  face(active?p.plate:p.teal,[[0,-11,z+2],[8,-6,z+2],[8,3,z+2],[0,11,z+2],[-8,3,z+2],[-8,-6,z+2]],1.35);
  seam(p.shine,2,[0,-6,z+2],[0,6,z+2]);
  for(const s of [-1,1]){
    const x=s*(10+travel);
    block(x,0,36,14,32,8,3,p.ceramic,p.mid,p.plate,p.hot);
    seam(p.teal,4,[x,-11,44],[x,10,44]);
    seam(p.aqua,3,[x,-10+press*15,44],[x,-6+press*15,44]);
    if(active)inset(x,-13,44,7,3,p.honey);
  }
  if(active){
    const y=10*sin(t*TAU);
    for(const s of [-1,1])block(s*14,y,44,6,6,5,1,p.honey,p.terra,p.rust,p.sun);
    seam(p.azure,4,[-13,y,47],[13,y,47]);
    seam(p.shine,1.7,[-12,y,47],[12,y,47]);
  }
}
function hoist(b,r,t){
  const {block,inset,seam}=r;
  // The cradle closes around a strapped freight cell, then rolls to the
  // opposite berth. The cell sits below the white retaining clips.
  block(0,0,0,20,19,5,3,p.plate,p.teal,p.mid,p.hot);
  inset(0,0,5,17,14,p.dark);
  const lift=3+6*wave(t);
  block(0,0,5,13,13,lift,2,p.honey,p.terra,p.rust,p.sun);
  inset(0,0,5+lift,4,13,p.lo);
  for(const s of [-1,1]){
    block(s*8,0,5,4,16,6,1,p.ceramic,p.teal,p.mid,p.hot);
    seam(p.shine,2,[s*8,-3,11],[s*8,3,11]);
  }
}

// The split cage sits either side of the suspended crystal. Keep the two
// halves on the same clock when a courier deposits a load or leaves the pad.
function yoke(b,r,t,near){
  const {face,seam,lamp}=r;
  const point=(a,d,z)=>[d*cos(a),d*sin(a),z];
  // Three identical conductors give a seamless loop at one third turn.
  for(let j=0;j<3;j++){
    const a=TAU*(j+t)/3;
    const steps=10,span=1.48;
    for(let i=0;i<steps;i++){
      const lo=a+(i/steps-.5)*span,hi=lo+span/steps;
      if((sin((lo+hi)*.5)>0)!==near)continue;
      const A=point(lo,29,25),B=point(hi,29,25),C=point(hi,30,39),D=point(lo,30,39);
      face(i===0||i===steps-1?p.metal:p.pine,[A,B,C,D]);
      seam(p.ink,1.8,A,B);
      seam(p.teal,3.8,point(lo,29,29),point(hi,29,29));
      seam(p.lilac,2.4,point(lo,29,33),point(hi,29,33));
      face(p.plate,[D,C,point(hi,25,40),point(lo,25,40)]);
      seam(p.hot,1.8,point(lo,25,40),point(hi,25,40));
      if(i===steps-1||!i){
        const edge=i?hi:lo;
        seam(p.ink,1.5,point(edge,29,25),point(edge,30,39),point(edge,25,40));
        lamp(...point(edge+(i?-.09:.09),27,39),3.7,p.plasma);
      }
    }
  }
}
function prism(b,r,t,active){
  // Project a spinning, six-sided crystal. Draw the far facets before the
  // near facets. A fixed side light tracks across the individual planes.
  const a=TAU*t/2,radius=active?12.4:10.4,h=active?24:19;
  const upper=[0,0,h],lower=[0,0,-h],edge=(q,z)=>[cos(q)*radius,sin(q)*radius,z];
  const facets=Array.from({length:6},(_,i)=>a+i*TAU/6);
  facets.sort((l,v)=>sin(l+PI/6)-sin(v+PI/6));
  const top=active?[p.coal,p.violet,p.lilac,p.plasma]:[p.coal,p.violet,p.violet,p.lilac];
  const bottom=active?[p.coal,p.violet,p.lilac]:[p.ink,p.coal,p.violet];
  const tone=active?p.lilac:p.violet;
  for(const lo of facets){
    const hi=lo+TAU/6;
    const L=edge(lo,-1),R=edge(hi,-1),l=edge(lo,-5),j=edge(hi,-5);
    const strength=cos(lo+PI/6-2.94)*.5+.5;
    r.face(bottom[Math.floor(strength*2.99)],[l,j,lower]);
    r.face(top[Math.floor(strength*3.99)],[upper,L,R]);
    r.face(strength>.86?p.hot:tone,[L,l,j,R]);
    if(sin(lo+PI/6)>0){
      r.seam(strength>.8?p.hot:strength>.5?p.lilac:p.violet,1.4,upper,L);
      r.seam(strength>.8?p.lilac:p.coal,1.3,lower,l);
    }
  }
  if(active){
    const x=cos(t*TAU)*6,y=-5+sin(t*TAU)*3;
    b.line(p.hot,1.8,[x-3,y,x+3,y]);b.line(p.hot,1.5,[x,y-4,x,y+4]);
  }
}
function stream(b,r,t){
  const {lamp,seam}=r;
  for(let j=0;j<3;j++){
    const a=TAU*((j-t)/3),v=9+2*cos(t*TAU);
    const pos=(d,z)=>[v*cos(a+d),v*sin(a+d),z];
    seam(p.violet,2.8,pos(-.65,0),pos(-.38,4),pos(-.1,10),pos(.16,14));
    seam(p.lilac,2,pos(-.38,4),pos(-.1,10),pos(.16,14));
    lamp(...pos(.16,14),3.5,p.plasma);
  }
  lamp(0,0,1,7,p.lilac);lamp(0,0,3,4,p.hot);
}
function mote(b,r,t){
  const glow=wave(t);
  b.dot(p.violet,0,0,2.5+glow*1.6);b.dot(p.lilac,0,0,2+glow);
  b.dot(p.plasma,0,0,1.4+glow);
  if(glow>.6){
    b.line(p.plasma,1.5,[-5,0,5,0]);b.line(p.plasma,1.5,[0,-5,0,5]);b.dot(p.hot,0,0,1.8);
  }
}
function capacitor(b,r,t){
  const k=wave(t);
  r.inset(0,0,0,11,14,p.coal);
  r.inset(0,0,0,8,11,k>.29?p.violet:p.metal);
  r.inset(0,3-4*k,0,8,3+6*k,k>.54?p.lilac:p.violet);
  if(k>.6)r.inset(0,2-3*k,0,5,5,k>.86?p.hot:p.plasma);
}
function dockLight(b,r,t){
  const {inset}=r;
  for(const s of [-1,1]){
    inset(s*7,0,0,5,4,p.teal);
    inset(s*7,1+t*10,0,6,3,p.shine);
    if(t>.36)inset(s*7,-2+t*10,0,5,2,p.aqua);
  }
}
function clamp(b,r,t){
  const {block,inset,seam}=r,slide=wave(t)*4;
  block(0,0,0,15,12,8,2,p.honey,p.terra,p.rust,p.sun);
  inset(0,0,8,9,7,p.dark);
  inset(0,slide-2,8,7,3,p.shine);
  for(const s of [-1,1])seam(p.metal,2.7,[5*s,0,0],[s*(5+slide),0,-5],[s*(3+slide),0,-7]);
}
module.exports=function workshops(draw){
  draw("base.idle",40,(b,r,t)=>radar(b,r,t,false),1);
  draw("base.active",40,(b,r,t)=>radar(b,r,t,true),1);
  for(const mode of ["idle","active"]){
    const active=mode==="active";
    draw("barracks."+mode,active?20:9,(b,r,t)=>recruit(b,r,t,active));
    draw("outpost."+mode,active?16:9,(b,r,t)=>piston(b,r,t,active));
    draw("arsenal."+mode,active?20:8,(b,r,t)=>armory(b,r,t,active));
    draw("condenser."+mode,24,(b,r,t)=>prism(b,r,t,active),1,1.18);
  }
  draw("condenser.front",32,(b,r,t)=>yoke(b,r,t,true),1);
  draw("condenser.back",32,(b,r,t)=>yoke(b,r,t,false),1);
  draw("condenser.stream",16,stream,1);
  draw("condenser.coil",12,capacitor,1);
  draw("condenser.mote",10,mote,1,1.25);
  draw("foundry.active",5,workpiece);
  draw("foundry.bridge",7,gantry);
  draw("foundry.carriage",10,carriage);
  draw("foundry.torch",12,torch,1);
  draw("outpost.fan",12,turbine,1,1.32);
  draw("roof.impeller",18,impeller,1,.69);
  draw("outpost.care",12,ward);
  draw("bunker.scan",32,(b,r,t)=>hatch(b,r,t,false),1);
  draw("bunker.occupied",32,(b,r,t)=>hatch(b,r,t,true),1);
  draw("logistics.idle",12,hoist);
  draw("dock.light",8,dockLight);
  draw("site.clamp",10,clamp,1);
};
