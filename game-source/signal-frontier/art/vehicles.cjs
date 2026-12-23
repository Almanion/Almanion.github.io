"use strict";
const {p,rig,TAU,mix}=require("./pen.cjs");
const {abs,cos,sin,hypot}=Math;

// Hull and carriage have independent bearings. All pivots share the world
// projection, so aiming through 90 degrees changes the visible barrel length.
const designs={
  armored:   {half:53,gauge:28,deck:30,track:9,front:77,mount:41},
  artillery: {half:47,gauge:31,deck:31,track:11,front:96,mount:44},
  tank:      {half:54,gauge:33,deck:34,track:10,front:89,mount:50,hostile:true},
  mortar:    {half:42,gauge:28,deck:28,track:10,front:63,mount:69,hostile:true},
  carrier:   {half:57,gauge:39,deck:38,track:10},
};
function wheels(b,r,a,side,phase,turn) {
  const {block,project,seam}=r,{dot,line,poly}=b;
  const order=sin(a)>0?[-36,0,36]:[36,0,-36];
  for(const axle of order){
    const steer=axle>0?turn*.31:0;
    const c=rig(b,a+steer,...project(axle,side*29,0),0,.68);
    c.block(0,0,0,27,15,23,6,p.lo,p.ink,p.dark,p.mid);
    if(side<0)continue;
    const at=(u,h)=>c.project(u,8.5,h);
    const [x,y]=at(0,11),w=5+7*abs(cos(a+steer));
    dot(p.dark,x,y,w,12,2.4);dot(p.metal,x,y,w*.72,9);
    dot(p.lo,x,y,w*.46,6);dot(p.plate,x,y,2.6);
    for(let i=0;i<5;i++){
      const angle=TAU*(phase+i)/5,spoke=(u,t=angle)=>[x+cos(t)*u*w,y+sin(t)*u*11];
      line(p.mid,1.9,[...spoke(.38),...spoke(.65)]);
      line(p.ink,1.8,[...spoke(.9),...spoke(1.02,angle+.18)]);
    }
    const edge=[at(-15,13),at(-10,22),at(7,24),at(14,17)];
    line(p.ink,5,edge.flat());line(p.plate,2.8,edge.flat());
  }
}
function tracks(b,r,a,side,kind,t){
  const {half,gauge:g,track:w,hostile}=designs[kind],{block,seam,vent,project}=r;
  const {poly,line,dot}=b,q=g*side;
  const base=hostile?p.red:p.plate,cap=hostile?p.peach:p.ceramic,edge=hostile?p.ox:p.metal;
  block(0,q,1,half*2,w*2+2,18,6,p.lo,p.ink,p.dark);
  const plank=(u,h)=>project(u,q+w+1,h);
  if(side>0){
    const points=[[-half+1,7],[-half+6,1],[half-8,1],[half,9],[half-1,19],[-half+1,19]];
    poly(p.dark,points.flatMap(([u,h])=>plank(u,h)),2);
    const n=kind==="mortar"?4:5;
    for(let i=0;i<n;i++){
      const [x,y]=plank(mix(-half+12,half-12,i/(n-1)),10);
      const rw=2+5*cos(a);
      dot(p.metal,x,y,rw,6,1.6);dot(p.lo,x,y,rw*.7,4.2);
      dot(p.mid,x+cos(t*TAU+i)*rw*.48,y+sin(t*TAU+i)*2,2);
    }
    for(let x=-half+9-t*8;x<half-6;x+=8)line(p.metal,2,[...plank(x,1),...plank(x-2,4)]);
  }
  const front=sin(a)>0?1:-1,end=(v,h)=>project(half*front,v+q,h);
  poly(p.ink,[...end(-w+1,6),...end(w-1,6),...end(w-1,20),...end(-w+1,20)]);
  for(let i=0;i<3;i++){
    const h=7+(i+t)*4;
    line(p.metal,2.4,[...end(-w+1,h),...end(w-1,h+1)]);
  }
  block(0,q,18,half*2+2,2*w+1,9,4,base,edge,hostile?p.cam:p.mid,cap);
  vent(-half+16,q,27.4,20,11,4);
  for(let i=-1;i<=1;i++)seam(edge,2,[i*18+5,q-7,27.4],[i*18+9,q+7,27.4]);
  block(half-10,q,22,18,2*w-1,8,2,p.metal,p.ink,p.lo,p.plate);
  seam(hostile?p.sun:p.aqua,4,[half,q-5,26],[half,q+5,26]);
}

function hull(b,kind,a,t,turn=0) {
  const r=rig(b,a,0,0,0,.68),{project,block,face,inset,vent,seam,hub,lamp}=r;
  const {half,gauge:g,track:w,deck:z,hostile}=designs[kind];
  const base=hostile?p.red:p.plate,light=hostile?p.peach:p.hot,edge=hostile?p.ox:p.metal;
  const gear=side=>kind==="armored"?wheels(b,r,a,side,t,turn):tracks(b,r,a,side,kind,t);
  gear(-1);
  block(-3,0,9,half*2-3,2*g-5,z-13,12,p.metal,p.dark,edge,light);
  block(-2,0,z-5,half*2-10,2*g-2,8,9,base,edge,hostile?p.cam:p.mid,light);
  if(kind==="armored"){
    // Six-wheel patrol car with a forward, faceted windscreen and side lockers.
    block(-5,0,23,88,58,8,10,p.ceramic,p.metal,p.mid,p.hot);
    block(21,0,31,29,45,9,9,p.teal,p.dark,p.pine,p.frost);
    face(p.pine,[[35,-16,39],[35,16,39],[42,13,31],[42,-13,31]],2);
    seam(p.aqua,2.6,[38,-13,35],[38,11,35]);
    block(13,0,37,29,42,6,7,p.ceramic,p.metal,p.mid,p.hot);
    inset(15,0,43.2,5,39,p.teal);vent(-34,0,32,14,24,4);
    for(const sy of [-1,1]){
      block(-21,sy*23,28,40,9,6,2,p.mid,p.lo,p.pine,p.plate);
      inset(-17,sy*23,34.3,12,9,p.aqua);
      block(42,sy*18,23,15,13,7,3,p.plate,p.lo,p.metal,p.hot);
      seam(p.aqua,3.8,[50,sy*13,26],[50,sy*22,26]);
    }
    block(50,0,15,17,45,8,4,p.metal,p.ink,p.lo,p.plate);
    seam(p.plate,2.4,[59,-12,21],[59,12,21]);
  }else if(kind==="artillery"){
    for(const s of [-1,1]){
      block(-22,s*14,33,40,13,5,3,p.metal,p.lo,p.dark,p.plate);
      for(let j=0;j<4;j++)inset(-35+j*8,14*s,38.2,4,10,p.sun);
    }
    block(26,0,29,33,39,9,5,p.ceramic,p.metal,p.mid,p.hot);
    vent(27,0,38.4,21,24,6);
  }else if(kind==="carrier"){
    block(-4,0,35,91,62,7,9,p.ceramic,p.metal,p.mid,p.hot);
    for(const side of [-1,1]){
      block(-11,side*26,42,72,16,6,5,p.plate,p.metal,p.pine,p.hot);
      inset(-14,side*26,48.2,32,9,p.pine);inset(-14,side*26,48.3,25,4,p.aqua);
    }
    block(-11,0,42,50,43,9,7,p.lo,p.dark,p.metal,p.plate);
    block(29,0,42,27,49,9,7,p.mid,p.teal,p.lo,p.hot);
    inset(35,0,51.2,7,30,p.pine);inset(34,0,51.4,3,27,p.frost);
  }else{
    for(const side of [-1,1]){
      vent(-half+15,side*12,z+3.1,16,14,4);
      inset(half-19,side*12,z+3.1,12,16,p.cam);
      inset(half-20,side*12,z+3.3,4,16,p.peach);
    }
    const nose=half-17;
    face(p.cam,[[nose,-17,z+4],[half-6,-15,z-3],[half+1,12,z-11],[nose,17,z+4]],2);
    face(p.red,[[nose,-16,z+4],[nose+7,-14,z+1],[half,12,z-10],[nose,16,z+4]]);
    block(half-10,0,13,16,33,8,3,p.ox,p.dark,p.cam,p.cam);
    seam(p.orange,3,[half-1,-9,16],[half-1,9,16]);
    if(kind==="mortar"){
      for(const s of [-1,1]){
        block(-23,s*13,z+2,18,14,9,4,p.ox,p.dark,p.cam,p.peach);
        for(let i=0;i<2;i++)lamp(-28+i*8,s*13,z+11,5,p.sun);
      }
    }
  }
  gear(1);
  if(kind!=="armored"){
    const q=g+w+1;
    face(edge,[[-32,q,27],[25,q,27],[22,q,16],[-24,q,16]],2);
    face(base,[[-31,q,27],[25,q,27],[20,q,22],[-27,q,21]]);
    seam(light,2,[-31,q,27],[25,q,27]);
    for(const x of [-10,-2])seam(hostile?p.hot:p.teal,3,[x,q,26],[x+5,q,19]);
  }
  if(kind!=="carrier")hub(0,0,z+4,kind==="armored"?17:24,4,p.metal,p.ink,p.plate);
}

function archive(b,a,t){
  const {inset,block,seam,lamp}=rig(b,a,0,0,0,.68);
  block(-11,0,51,41,33,6,6,p.teal,p.metal,p.pine,p.plate);
  const z=58+sin(TAU*t)*3.2;
  for(let i=0;i<3;i++){
    block(-11,0,z+6*i,26-i*2,22-i*2,3,4,i===2?p.frost:p.blue,p.pine,p.azure,p.hot);
    seam(p.aqua,2,[-20,10-i,z+6*i],[-3,10-i,z+6*i]);
  }
  inset(-11,0,z+15.2,10,9,p.azure);lamp(-11,0,z+16,4,p.hot);
}
const sockets={
  defense:{front:29,mount:0,deck:-11,hostile:true},
  battery:{front:38,mount:0,deck:-12,hostile:true},
  lance:{front:41,mount:0,deck:-12,hostile:true},
  guard:{front:32,mount:0,deck:-10},
};
function turret(b,kind,a,kick,aim=0){
  const {front,mount,deck,hostile}=designs[kind]||sockets[kind],small=!!sockets[kind];
  const {line,cut,poly,rect,dot,at}=b;
  const r=rig(b,a,0,0,0,.68),{project,block,face,inset,vent,seam,hub,lamp}=r;
  const field=kind==="artillery",mortar=kind==="mortar",light=kind==="armored";
  const z=small?deck:deck+6,cap=hostile?p.red:p.ceramic,side=hostile?p.cam:p.mid,
    trim=hostile?p.peach:p.hot,edge=hostile?p.ox:p.metal,led=hostile?p.sun:p.aqua;
  const lance=kind==="lance",heavy=kind==="battery";
  const width=lance?19:heavy?15:small?12:light?18:field?31:mortar?19:31,
    d=lance||heavy?14:small?11:light?13:field?16:21;
  const rise=heavy||lance?15:small?10:light?13:field?18:mortar?12:19;
  const bias=field?6:kind==="tank"||lance?4.5:heavy?3:small?1.5:2.5;
  const tip=project(front-kick*bias,0,mount+(mortar?aim*7-kick*3.5:kick*.8));
  function cannon(offset=0){
    const root=project(width*.45,offset,mortar?z+9:mount);
    const dx=tip[0]-root[0]-offset*sin(a),dy=tip[1]-root[1]+offset*cos(a)*.68;
    const len=hypot(dx,dy),size=lance?4:heavy?5:small?2.8:mortar?10:light?4:field?5:6.5;
    at(...root,Math.atan2(dy,dx),()=>{
      cut(p.dark,0,-size,len,size*2,2.2);rect(p.metal,1,1-size,len-3,size*.7);
      if(!small){
        rect(p.plate,12,1-size,len-17,2);
        cut(side,2,-size-3,len*.39,size*2+6,2);
        rect(cap,4,-size,len*.32,size-1);rect(trim,6,-size,len*.25,2);
        if(mortar)for(const x of [.32,.58])rect(p.ox,len*x,-size-2,4,size*2+4);
        const band=field?11:light?10:15;
        cut(p.lo,len-band,-size-3,band+1,size*2+6,2);
        rect(p.metal,len-band+2,-size-1,band-5,size);rect(trim,len-band+2,-size-1,band-8,2);
        if(!light)rect(p.ink,len-10,0,3,size);
      }
      if(heavy){
        cut(p.ox,1,-size-2,len*.5,2*size+4,2);
        rect(p.red,2,-size,len*.43,3);
        cut(p.metal,len-7,-size-1,8,2*size+2,1.5);
        rect(p.plate,len-5,-size,4,2);
      }else if(lance){
        rect(p.cam,0,-size+1,len*.8,size*.85);
        rect(kick>.3?p.hot:p.orange,3,0,len-4,2.1);
        rect(p.mid,len-5,-size-1,3,size*2+2);
      }
      rect(kick>.5?p.hot:led,len-1,-size*.7,3,size*1.4);
      if(field)line(p.aqua,2.2,[len*.48,2,len*.8,2]);
    });
  }
  const fire=()=>{
    if(heavy)cannon();
    else if(field||small){
      const offset=field||lance?7:5;
      cannon(-offset);cannon(offset);
    }else cannon();
  };
  hub(0,0,z,small?12:light?17:24,4,p.lo,p.dark,p.mid);
  if(a<0)fire();
  block(-3-kick*.7,0,z+3,width*2,d*2,rise,small?4:7,cap,edge,side,trim);
  const h=z+rise+3;
  block(-4,0,h,width*1.7,d*2-6,small?3:5,5,cap,side,edge,trim);
  if(!small){
    vent(-width*.73,0,h+5.4,9,d,3);
    const sy=d+1;
    face(p.dark,[[-width+4,sy,h],[width*.52,sy,h],[width*.67,sy,h-6],[-width+9,sy,z+4]],1.5);
    face(side,[[-width+4,sy,h-1],[width*.5,sy,h-1],[width*.57,sy,h-6],[-width+7,sy,z+8]]);
    seam(trim,3,[-width*.57,sy,h-2],[-width*.35,sy,h-8]);
    seam(trim,3,[-width*.35,sy,h-2],[-width*.13,sy,h-8]);
    if(field)for(const s of [-1,1]){
      block(-14,s*17,h,36,9,8,2,p.mid,p.metal,p.lo,p.plate);
      for(let j=0;j<4;j++)inset(-27+j*7,s*17,h+8.1,4,6,j/4<=aim?p.shine:p.pine);
    }
    if(mortar){
      for(const off of [-13,13])block(-4,off,h-1,19,7,10,2,p.cam,p.ox,p.dark,p.peach);
    }else{
      hub(-7,-3,h+5,light?6:9,3,p.metal,p.dark,p.plate);
      block(4,d*.43,h+5,light?10:16,9,7,2,p.lo,p.ink,p.dark,p.mid);
      seam(led,3.3,[2,d*.43+5,h+9],[8,d*.43+5,h+9],[10,d*.43,h+9]);
      seam(p.ink,2.3,[-15,6,h+5],[-17,6,h+(light?27:21)]);
      lamp(-17,6,h+(light?27:21),4.4,aim>.5?p.hot:led);
    }
  }else{
    if(heavy){
      block(-7,-3,h+3,12,10,5,2,p.metal,p.ink,p.lo,p.mid);
      inset(-7,-3,h+8,8,3,led);
      vent(1,5,h+4,10,6,3);
    }else if(lance){
      for(const s of [-1,1]){
        block(-5,s*10,h,28,8,6,2,p.metal,p.wine,p.ox,p.red);
        seam(p.sun,2,[-14,s*10,h+6],[2-kick*11,s*10,h+6]);
      }
      hub(-3,0,h+4,6,3,p.orange,p.cam,p.sun);
      lamp(-3,0,h+8,4,p.hot);
    }else{
      inset(-2,0,h+3.2,8,11,p.dark);lamp(-2,0,h+4,4,led);
    }
  }
  if(a>=0)fire();
  if(abs(a)>1.16){
    dot(p.ink,...tip,small?4:7,small?3:5);
    dot(kick>.5?p.hot:led,...tip,small?2:4,small?1.5:2.4);
  }
  return tip;
}
function vehicles(add){
  for(const kind of Object.keys(designs)){
    const emit=(key,n,fn,d=9)=>add(kind+"."+key,n,d,.54,1.32,fn);
    emit("chassis",4,(b,a,f,t)=>hull(b,kind,a,t));
    if(kind==="armored")for(const sign of [-1,1])
      emit(sign>0?"right":"left",3,(b,a,f,t)=>hull(b,kind,a,t,sign));
    if(kind==="carrier"){emit("archive",6,(b,a,f,t)=>archive(b,a,t));continue;}
    emit("turret",4,(b,a,f)=>turret(b,kind,a,f),17);
    emit("charge",3,(b,a,f)=>turret(b,kind,a,0,f),17);
  }
  for(const kind of Object.keys(sockets))
    add(kind,3,17,1.08,1.08,(b,a,f)=>turret(b,kind,a,f),1.6);
}
module.exports=vehicles;
