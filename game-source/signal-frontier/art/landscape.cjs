"use strict";
// A whole-operation ground plate. All paths, shoulders, roofs, ore beds and
// loading ramps share the very same world coordinates as the pathfinder.
// Only the small baked result is shipped, never this drawing code.
const { PNG }=require("pngjs");
const E=require("../src/engine.js");
const D=require("../src/districts.js");
const M=require("../src/matter.js");
const industry=require("./industry.cjs");
const {round,floor,abs,hypot,sin,cos,PI}=Math;
const TAU=2*PI;
function mix(a,b,t){
  const u=1-t;
  return (round((a>>16)*u+(b>>16)*t)<<16) |
    (round(((a>>8)&255)*u+((b>>8)&255)*t)<<8) | round((a&255)*u+(b&255)*t);
}
function surface(width,height,scale,seed){
  const w=round(width*scale),h=round(height*scale),c=new Uint32Array(w*h);
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const n=k=>floor(rand()*k),pick=items=>items[n(items.length)];
  const put=(x,y,tone,a=1)=>{
    if(x<0||y<0||x>=w||y>=h)return;
    const k=x+y*w;c[k]=a===1?tone:mix(c[k],tone,a);
  };
  function rect(x,y,b,d,tone,a=1){
    const l=Math.max(0,round(x*scale)),r=Math.min(w,round((x+b)*scale)),v=Math.min(h,round((y+d)*scale));
    for(let j=Math.max(0,round(y*scale));j<v;j++)
      if(a===1)c.fill(tone,l+j*w,r+j*w);
      else for(let i=l;i<r;i++)put(i,j,tone,a);
  }
  function cut(x,y,b,d,r,tone,a=1){
    x=round(x*scale);y=round(y*scale);b=round(b*scale);d=round(d*scale);r=round(r*scale);
    for(let j=0;j<d;j++){
      const offset=Math.max(0,r-Math.min(j,d-1-j));
      for(let i=offset;i<b-offset;i++)put(x+i,y+j,tone,a);
    }
  }
  function dot(x,y,r,tone,a=1,ry=r){
    x=round(x*scale);y=round(y*scale);r=Math.max(.5,r*scale);ry=Math.max(.5,ry*scale);
    for(let j=-floor(ry);j<=ry;j++){
      const u=floor(r*Math.sqrt(1-j*j/(ry*ry)));
      for(let i=-u;i<=u;i++)put(x+i,y+j,tone,a);
    }
  }
  function line(x,y,x1,y1,b,tone,a=1){
    const dx=x1-x,dy=y1-y,N=Math.max(1,Math.ceil(Math.max(abs(dx),abs(dy))*scale));
    const k=Math.max(1,round(b*scale)),u=floor(k/2);
    for(let i=0;i<=N;i++){
      const left=round((x+dx*i/N)*scale)-u,top=round((y+dy*i/N)*scale)-u;
      for(let j=0;j<k;j++)for(let m=0;m<k;m++)put(left+m,top+j,tone,a);
    }
  }
  function stroke(path,b,tone,a=1){
    for(let i=1;i<path.length;i++)line(...path[i-1],...path[i],b,tone,a);
  }
  function arc(x,y,r,b,tone,start=0,end=TAU,a=1){
    let u=x+cos(start)*r,v=y+sin(start)*r;
    const steps=Math.max(1,Math.ceil((end-start)*r/8));
    for(let i=1;i<=steps;i++){
      const angle=start+(end-start)*i/steps,k=x+cos(angle)*r,l=y+sin(angle)*r;
      line(u,v,k,l,b,tone,a);u=k;v=l;
    }
  }
  function finish(fold=false){
    const png=new PNG(fold?{width:w/2,height:h*2}:{width:w,height:h});
    // Fold the long front into two rows. Neither side exceeds 4096 texels.
    for(let j=0;j<c.length;j++){
      const k=fold ? (floor(j/w)+(j%w>=w/2?h:0))*(w/2)+j%(w/2) : j;
      png.data.writeUInt32BE((c[j]*256+255)>>>0,k*4);
    }
    return PNG.sync.write(png,{colorType:2,inputColorType:6,filterType:0,deflateLevel:9,deflateStrategy:0});
  }
  return {c,w,h,scale,rand,n,pick,put,rect,cut,dot,line,stroke,arc,finish};
}
const ink=0x101c31, steel=0x6a87a4, blue=0x6fcfd7, snow=0xabc8d5, rust=0xcd8661,
  amber=0xe1b76c, green=0x86c9a8, lilac=0xb9a0f4;
function landscape(layout){
  const world=E.map(layout),T=E.terrainFor(world),east=layout==="districts-east",arcLayout=layout===E.arc.id,front=layout===E.front.id,
    p=surface(world.W,world.H,front?.3:east?.35:.4,121011),{c,w,h,scale,rand,n,pick,rect,dot,cut,line,stroke,arc}=p;
  // Quiet, cool landing deck, warmer northern hangars, violet veins and a
  // weathered copper quarry. Large masses matter more than speckled details.
  function district(x,y){
    if(front && x>=4400){
      if(x<8800)return y<1560?0x504348:y<3160?0x404752:0x345059;
      if(x<13200)return y<1640?0x364970:y<3280?0x282f4f:0x493f63;
      if(x<17600)return y<1200?0x394857:y<3320?0x553f51:0x3e373e;
      return x>20800?0x2d515b:y>3420?0x354457:0x39405a;
    }
    if(x>=3600&&east)return y<1500?0x39536c:y>2700?0x273342:0x344962;
    if(x>=3600)return y<1240?0x415879:y<3000?0x3e3854:0x294962;
    if(y>=3880)return x<1300?0x4c434a:x<2420?0x2d4556:0x443959;
    if(y>=3070)return x<1850?0x4b4143:0x4d3847;
    if(x>2480&&y>=1440&&y<2720)return 0x413b55;
    if(x>2320&&y<1120)return 0x4f444d;
    if(y<680)return 0x354956;
    if(y<1490&&x<1550)return 0x3a4150;
    if(x>1420&&y<1780)return 0x254557;
    return x>1400?0x324058:0x2e405b;
  }
  function panel(x,y,b,d,tone){
    const tint=pick([.025,.045,.02,.08,.105]),face=mix(tone,rand()<.4?0x6593b2:ink,tint);
    const shadow=mix(face,ink,.5),edge=mix(face,0xadc4da,.12);
    cut(x,y,b-2,d-2,8,shadow);
    cut(x+2,y+2,b-6,d-7,7,edge);
    cut(x+2,y+5,b-6,d-10,6,face);
    if(b>=90&&d>=65){
      for(const i of [x+9,x+b-15])for(const j of [y+8,y+d-13])rect(i,j,4,3,shadow);
      const side=rand()<.5?x+16:x+b-46;
      if(rand()<.4){
        cut(side,y+2,30,7,2,shadow);rect(side+4,y+3,19,2.5,edge);
      }
      if(rand()<.12){
        for(let i=0;i<5;i++)line(x+b-58+i*7,y+d-14,x+b-50+i*7,y+d-26,3,shadow);
      }else if(rand()<.13){
        rect(x+18,y+16,20,3,edge);rect(x+18,y+21,10,3,edge);
      }
    }
    for(let i=0;i<floor(b*d/4700);i++){
      const u=x+8+n(b-32),v=y+8+n(d-16);
      rect(u,v,n(10)+4,2.5,rand()<.5?shadow:edge,.6);
    }
  }
  c.fill(0x19293f);
  for(let y=0;y<world.H;y+=160)for(let x=0;x<world.W;x+=200){
    const tint=district(x+100,y+80),style=n(8);
    rect(x,y,200,160,mix(tint,ink,.38));
    if(style<=2)panel(x,y,200,160,tint);
    else if(style<=4){panel(x,y,200,80,tint);panel(x,y+80,200,80,tint);}
    else if(style===5){panel(x,y,100,160,tint);panel(x+100,y,100,160,tint);}
    else{panel(x,y,200,120,tint);panel(x,y+120,200,40,tint);}
  }
  const hash=(x,y)=>{
    let m=Math.imul(x,0x1f123bb5)^Math.imul(y,0x5f356495);
    m=Math.imul(m^(m>>>15),0x6a666d39);return ((m^(m>>>13))>>>0)/4294967296;
  };
  function noise(x,y,k){
    const l=floor(x/k),r=floor(y/k),a=x/k-l,b=y/k-r;
    return (hash(l,r)*(1-a)+hash(l+1,r)*a)*(1-b)+(hash(l,r+1)*(1-a)+hash(l+1,r+1)*a)*b;
  }
  // Dust catches in recesses in broad, stepped drifts. None of the stones
  // painted on the playing surface is large enough to suggest a blocker.
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const x=i/scale,y=j/scale;
    if(T.level(x,y)<0)continue;
    const k=j*w+i,quarry=y>3040&&x<1800,salt=y>3900&&x<1300,
      glass=y>3900&&x>2420&&x<3600,north=x<2240&&y<600,
      deposit=quarry||glass||north||x>3780&&y<1100,
      u=.5*noise(x,y*1.25,200)+.28*noise(x,y*1.25,67)+.15*noise(x,y,21)+.07*noise(x,y,7),
      band=Math.max(0,Math.min(7,floor((u-(deposit?.21:.50))*12)));
    if(!band)continue;
    const mineral=salt?0xac8272:quarry?0x97644c:glass?0x77569d:north?0x77919a:0x7087a3;
    c[k]=mix(c[k],mineral,band*(deposit?.082:.035));
    if(deposit&&u>.56&&hash(i,j)>.953)c[k]=mix(c[k],i%3?ink:snow,.24);
  }
  industry.detail(p,east,arcLayout||front);
  // Service ducts with inspection covers, cables and colour-coded light bars.
  function duct(path,tint=blue,b=15){
    stroke(path.map(([x,y])=>[x+2,y+5]),b+5,ink,.5);
    stroke(path,b+4,0x14283d);
    stroke(path,b,0x40516a);
    stroke(path,b-5,0x20324b);
    stroke(path,2.5,mix(tint,ink,.45));
    for(let i=1;i<path.length;i++){
      const [x,y]=path[i-1],[u,v]=path[i],lens=hypot(u-x,v-y);
      for(let j=26;j<lens-6;j+=55){
        const cx=x+(u-x)*j/lens,cy=y+(v-y)*j/lens;
        if(abs(v-y)>abs(u-x)){
          rect(cx-b*.65,cy-4,b*1.3,9,0x1c2a43);rect(cx-b*.55,cy-4,b*1.1,5,0x4d637c);
          if(rand()<.6)rect(cx-1,cy+13,3,12,tint,.86);
        }else{
          rect(cx-4,cy-b*.65,9,b*1.3,0x1c2a43);rect(cx-4,cy-b*.55,5,b*1.1,0x4d637c);
          if(rand()<.6)rect(cx+13,cy-1,12,3,tint,.86);
        }
      }
    }
  }
  for(const path of [
    [[120,2230],[270,2230],[342,2302],[342,2360],[424,2442],[640,2442],[720,2362]],
    [[200,3040],[200,2880],[242,2838],[242,2680],[300,2622]],
    [[120,2680],[176,2680],[244,2612]],[[320,2560],[320,2470],[395,2395],[440,2395]],
    [[380,2630],[620,2630],[692,2702],[995,2702],[1080,2617],[1080,2470]],
    [[272,1900],[516,1900],[630,2014],[720,2014]],[[1000,2120],[1080,2120],[1190,2230],[1400,2230]],
    [[150,1240],[440,1240],[526,1154],[526,784],[700,784]],[[760,400],[880,400],[1140,660],[1780,660]],
    [[1960,480],[1960,820],[2120,980],[2120,1350],[1950,1520],[1950,1640]],
    [[1520,2050],[1640,2050],[1880,1810],[1880,1640],[2000,1520]],
    [[2560,1800],[2780,1800],[2960,1980],[3400,1980],[3520,2100]],
    [[2620,2520],[2880,2520],[3100,2300],[3420,2300]],
    [[2520,3480],[2760,3480],[2860,3380],[3360,3380]],
    [[240,3280],[580,3280],[760,3460],[1120,3460],[1220,3360],[1420,3360]],
    [[3280,720],[3280,900],[3040,900],[2840,700],[2840,480]],
  ])duct(path,path[0][0]>2400?rust:blue);
  if(east)for(const path of [
    [[4480,1060],[4480,1190],[4380,1290],[3820,1290]],[[3780,3200],[4200,3200],[4360,3040],[4860,3040]],
    [[4400,1840],[4740,1840],[4820,1920],[4820,2300]],[[5200,1560],[5200,2580],[5400,2580]],
  ])duct(path,green);
  else if(arcLayout)for(const path of [
    [[1640,4000],[1640,4280],[1760,4400],[1800,4400],[1800,4710],[1910,4820],[2220,4820]],
    [[3200,4090],[3200,4280],[3040,4440],[3040,4540],[2900,4680],[2760,4680]],
    [[4060,1460],[4060,1720],[3980,1800],[3980,2080],[3860,2200],[3580,2200]],
    [[3860,2600],[3860,2420],[3780,2340],[3780,2200]],
    [[4100,292],[4100,700],[3940,860],[3940,1000],[4100,1160]],
  ])duct(path,path[0][0]<2400?green:rust);
  if(front) {
    for(const site of E.front.bases)for(const m of site.sockets){
      const offset=site.x<m.x?32:-32;
      duct([[site.x,site.y],[site.x+offset,site.y],[m.x,m.y]],rust,12);
    }
    for(const path of [
      [[5320,1080],[5560,1080],[5560,1280],[5760,1280],[5880,1160]],
      [[5480,3600],[5720,3600],[5760,3640],[6040,3640],[6320,3920]],
      [[6040,2440],[6040,2640],[5920,2760],[5200,2760]],
      [[13840,360],[13840,840],[14400,840],[14400,1080]],
      [[15760,2160],[15920,2320],[16240,2320],[16400,2160],[16880,2160]],
      [[21580,2520],[21460,2640],[21260,2640],[21080,2820]],
    ])duct(path,amber);
    for(const [x,y] of [[11440,760],[10960,4120],[15760,2160],[21580,2520]]){
      const tint=x===15760?rust:x>21000?green:lilac;
      for(let i=0;i<8;i++){
        const a=i*PI/4;
        for(const r of [204,222,268])arc(x,y,r,6,tint,a+.06,a+.46,.42);
        const radial=(r,b)=>[x+r*cos(a)-b*sin(a),y+r*sin(a)+b*cos(a)];
        for(const b of [-10,10])line(...radial(120,b),...radial(312,b),6,ink,.74);
        line(...radial(178,0),...radial(306,0),5,tint,.62);
        dot(...radial(310,0),12,ink);dot(...radial(310,0),5,tint);
      }
    }
  }
  function road(path){
    stroke(path,86,0x142438,.17);
    stroke(path,76,0x637790,.34);
    stroke(path,70,0x192a40,.62);
    stroke(path,58,0x41516b,.65);
    stroke(path,41,0x2d3e56,.76);
    for(let i=1;i<path.length;i++){
      const [x,y]=path[i-1],[u,v]=path[i],length=hypot(u-x,v-y),dx=(u-x)/length,dy=(v-y)/length;
      for(let t=10;t<length-15;t+=40)line(x+t*dx,y+t*dy,x+(t+15)*dx,y+(t+15)*dy,3,0x91a3ad,.57);
      for(const sign of [-1,1])for(let t=30;t<length-55;t+=104){
        const cx=x+t*dx-dy*32*sign,cy=y+t*dy+dx*32*sign;
        line(cx,cy,cx+dx*29,cy+dy*29,4,n(5)?0x687d8b:0xae9168);
      }
    }
  }
  for(const path of world.roads)road(path);
  if(east)for(const path of [
    [[3480,2080],[4080,2080],[4720,2080],[5320,2080]],[[4040,3000],[4040,1140],[4720,1140],[4720,1760]],
    [[4040,3000],[5280,3000],[5280,2080]],
  ])road(path);
  const dashed=(x,y,r,k,width,tint,t=.6)=>{
    for(let i=0;i<k;i++)arc(x,y,r,width,tint,i*TAU/k,(i+t)*TAU/k);
  };
  function pad(x,y,r,tint,flat=false) {
    dot(x+6,y+9,r+6,ink,.5);
    dot(x,y,r,0x132239,.88);dot(x,y,r-5,0x4a6179);
    dot(x,y,r-11,0x273b54);dot(x,y,r-21,0x405169);
    dot(x,y,r-26,0x2b405b);
    dashed(x,y,r-16,16,5,mix(tint,ink,.24));
    for(let i=0;i<8;i++){
      const a=i*TAU/8,dx=cos(a),dy=sin(a);
      line(x+dx*(r-23),y+dy*(r-23),x+dx*18,y+dy*18,3,ink,.66);
      cut(x+dx*r-11,y+dy*r-10,23,20,5,0x172b44);
      rect(x+dx*r-5,y+dy*r-3,10,5,i%2?tint:steel);
    }
    const radius=round(r*.65);
    arc(x,y,radius,4,0x64758c);
    dot(x,y,radius-3,flat?0x233349:0x354b64);
    if(!flat){
      dashed(x,y,radius-8,20,4,0x62778e,.36);
      cut(x-r*.39,y-r*.39,r*.78,r*.78,r*.16,0x213149);
      cut(x-r*.36,y-r*.36,r*.72,r*.72,r*.14,0x30475d);
    }
  }
  pad(320,2560,147,blue);
  if(front){
    for(const f of E.front.bases){
      pad(f.x,f.y,f.kind==="citadel"?149:121,rust);
      for(const m of f.sockets)pad(m.x,m.y,m.kind==="archive-depot"?79:55,rust,true);
    }
    for(const [kind,x,y] of E.front.guards)if(kind==="turret")pad(x,y,56,rust,true);
    for(const q of [E.front.relay,...E.front.array,E.front.beacon]){
      pad(q.x,q.y,144,q.x<10000?blue:q.x>20000?green:lilac);
      dashed(q.x,q.y,156,32,5,green,.72);
    }
    pad(E.front.jammer.x,E.front.jammer.y,92,rust,true);
    pad(E.front.terminal.x,E.front.terminal.y,62,amber,true);
  }else{
    pad(1880,1640,112,blue);
  pad(2320,1280,84,rust,true);
  for(const f of D.bases)pad(f.x,f.y,f.kind==="citadel"?149:121,rust);
  for(const p of D.terminals)pad(p.x,p.y,51,amber,true);
    for(const p of [...D.turrets,...(arcLayout?E.arc.locks:[])])pad(p.x,p.y,56,rust,true);
  }
  if(east){
    pad(5280,2080,157,green);pad(3960,2040,78,amber);pad(4480,1080,88,blue);
  }else if(arcLayout){
    pad(E.arc.ring.x,E.arc.ring.y,147,green);
    for(const tower of E.arc.antennae)pad(tower.x,tower.y,82,steel,true);
    const {x,y}=E.arc.capsule;
    for(let i=0;i<3;i++)line(x+44+i*12,y+100,x-10+i*12,y,8,ink,.38);
    for(let i=0;i<24;i++)dot(x+n(140)-60,y+n(115)-15,1+n(5),pick([0x586579,ink,rust]),.56);
    dot(x,y,55,ink,.55,32);
  }
  for(const m of [...(front?E.front.mines:east?E.east.mines:arcLayout?E.arc.mines:D.mines),...M.craters]){
    const {x,y}=m,tint=m.resource==="matter"?lilac:amber;
    for(let i=0;i<24;i++){
      const a=rand()*TAU,r=25+n(49);
      const u=x+cos(a)*r,v=y+sin(a)*r;
      dot(u,v,n(9)+4,mix(ink,district(x,y),.6),.5,7);
      if(i%4===0)line(u,v,u+cos(a)*n(38),v+sin(a)*n(38),3,ink,.55);
    }
    dot(x,y,59,ink,.7,50);
    arc(x,y,48,5,mix(tint,ink,.6),.1,2.4);
    for(let i=0;i<49;i++){
      const a=rand()*TAU,u=x+(42+n(33))*cos(a),v=y+(38+n(21))*sin(a),r=2+n(5);
      const colour=i%3?0x354154:mix(tint,ink,rand()*.45+.22);
      dot(u,v+3,r+1,ink);dot(u,v,r,colour);rect(u-2,v-r,3,3,mix(colour,snow,.36));
    }
  }
  // Bridge decks have a dashed centreline and side rails. On a slope the
  // pairs of bright wedges always point to the higher of the two ends.
  for(const b of world.links){
    const alongY=b.axis?b.axis==="y":b.h>b.w,L=alongY?b.h:b.w,S=alongY?b.w:b.h;
    const at=(u,v)=>alongY?[b.x+v,b.y+u]:[b.x+u,b.y+v];
    const stripe=(u,v,l,d,tone,a=1)=>rect(...at(u,v),alongY?d:l,alongY?l:d,tone,a);
    const narrow=S<=40,signal=narrow?lilac:b.axis?amber:blue;
    stripe(0,0,L,S,0x14293e);
    for(let i=0;i<L;i+=40){
      const size=Math.min(40,L-i);
      stripe(i+2,4,size-2,S-8,pick([0x41546a,0x41536c,0x3c5067]));
      stripe(i+3,8,3,S-16,0x566a7e);
      for(const v of [S*.3,S*.7])stripe(i,v-4,size,8,0x2e4159,.55);
      if(!b.axis)stripe(i+10,S/2-2,14,4,0x8798a1);
    }
    if(narrow){
      // Handrails leave a single tread. Bracketed ends and purple rungs
      // distinguish the two light crossings even in the overhead view.
      stripe(0,0,L,S,ink);
      for(let i=8;i<L-10;i+=14)stripe(i,6,9,S-12,0x59607c);
      for(const v of [1,S-7]){
        stripe(0,v,L,6,0x697298);
        for(let i=0;i<L-16;i+=36)stripe(i,v,12,6,signal);
      }
      for(const edge of [0,L-8]){
        stripe(edge,-12,8,S+24,0x66708d);stripe(edge,0,6,S,signal);
      }
      continue;
    }
    for(const v of [5,S-19]){
      stripe(0,v,L,14,0x172a3d);stripe(0,v+2,L,3,steel);
      for(let i=0;i<L-16;i+=40)stripe(i+5,v+6,14,5,signal);
    }
    // Recesses flanking a solid traffic lane; the arrowheads are supplied
    // by the renderer with the exact pitch of the ramp.
    for(const v of [25,S-43])for(let i=30;i<L-55;i+=40){
      stripe(i,v,29,18,0x22364c);
      stripe(i+3,v+2,24,5,0x5c7287);
      stripe(i+7,v+11,16,3,(i-30)%160?0x4b657e:signal);
    }
    for(const v of [S*.3,S*.7])for(let i=30;i<L-40;i+=80){
      stripe(i,v-2,26,4,0x91a0ad,.51);
    }
    if(S>70)for(const edge of [4,L-23]){
      stripe(edge,0,20,S,ink);
      for(let j=2;j<S-15;j+=19)line(...at(edge+4,j),...at(edge+15,j+11),6,signal);
    }
  }
  for(const wall of world.walls){
    if(wall.gate||wall.mission)continue;
    const {x,y,w:b,h:d,role="depot"}=wall;
    // The top face samples this same patch of the ground atlas. Contact
    // shadow is static, so even the entire industrial district costs one draw.
    cut(x+15,y+25,b+5,d+5,9,0x071325,.58);
    cut(x+4,y+12,b+10,d+7,7,0x0d1523,.68);
    rect(x,y,b,d,ink);
    const tone=role==="ridge"?0x72594e:role==="factory"?0x804d4b:role==="comms"?0x59607c:0x475972;
    cut(x+2,y+2,b-5,d-5,7,mix(tone,snow,.52));
    cut(x+3,y+6,b-7,d-10,7,tone);
    cut(x+9,y+10,b-18,d-19,4,0x273443);
    if(d<=80||role==="barrier"||role==="ridge"){
      const parts=Math.max(1,round(b/47)),size=(b-20)/parts;
      for(let i=0;i<parts;i++){
        const u=x+11+size*i;
        cut(u,y+11,size-4,d-22,5,mix(tone,snow,rand()*.24));
        cut(u+4,y+18,size-11,d-31,3,mix(tone,ink,.36));
        if(i%3===0)rect(u+6,y+12,size-16,5,amber);
      }
    }else{
      const cols=round(b/78),rows=Math.max(1,round(d/110)),cw=(b-24)/cols,ch=(d-24)/rows;
      for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
        const u=x+12+i*cw,v=y+12+j*ch,cw2=cw-5,ch2=ch-6;
        cut(u,v,cw2,ch2,6,mix(tone,snow,.42));
        cut(u+3,v+4,cw2-5,ch2-7,4,tone);
        if((i+j)%3===1&&cw2>50&&ch2>50){
          const cx=u+cw2/2,cy=v+ch2/2,rad=Math.min(cw2,ch2)*.4;
          dot(cx,cy,rad,ink);arc(cx,cy,rad-4,4,steel);
          for(let k=0;k<8;k++){
            const t=k*PI/4;
            line(cx+cos(t)*5,cy+sin(t)*5,cx+cos(t+.33)*(rad-9),cy+sin(t+.33)*(rad-9),5,0x536378);
          }
          dot(cx,cy,6,0x273c55);
        }else{
          for(let k=12;k<ch2-8;k+=12){
            rect(u+9,v+k,cw2-18,6,mix(tone,ink,.61));rect(u+9,v+k+5,cw2-18,2.5,mix(tone,snow,.34));
          }
        }
        rect(u+7,v+ch2-7,cw2*.34,5,i%2?steel:rust);
      }
    }
    industry.roof(p,wall);
    for(let i=15;i<b-15;i+=32)rect(x+i,y+d-10,15,4,role==="comms"?blue:amber,.84);
  }
  // Ledges, bolted edge strips and interrupted light bars line the traversable
  // side of each cliff. Deep void is not discoverable from the background.
  for(let y=0;y<world.H;y+=40)for(let x=0;x<world.W;x+=40){
    const z=T.level(x+20,y+20);
    if(z<0)continue;
    for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]]){
      const other=T.level(x+20+dx*40,y+20+dy*40);
      if(other>z-.45)continue;
      const at=(d,v)=>[x+20+dx*(20-d)+abs(dy)*(v-20),y+20+dy*(20-d)+abs(dx)*(v-20)];
      line(...at(12,1),...at(12,39),26,ink,.25);
      line(...at(8,1),...at(8,39),15,0x16293d);
      line(...at(6,1),...at(6,39),6,0x68819a);
      line(...at(10,4),...at(10,18),4,n(5)?0x384f67:z<.5?amber:blue);
    }
  }
  // Fill the mip fringe underneath every ledge with matching colours.
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const x=(i+.5)/scale,y=(j+.5)/scale;
    if(T.level(x,y)>=0)continue;
    c[j*w+i]=0x22334b;
  }
  return p.finish(front);
}
function orbit(){
  const p=surface(768,768,1,52732),{c,w,h,n,rand,dot,rect}=p;
  // Periodic grids, sampled on both sides of the wrap. Warp the large
  // banks of dust before adding their filaments to avoid repeating stripes.
  function cloud(size){
    const data=Float32Array.from({length:size*size},rand);
    return (u,v)=>{
      u=(u-floor(u))*size;v=(v-floor(v))*size;
      const x=floor(u),y=floor(v),a=u-x,b=v-y,s=a*a*(3-2*a),t=b*b*(3-2*b),
        i=(x+1)%size,j=(y+1)%size*size,r=y*size;
      return (data[r+x]*(1-s)+data[r+i]*s)*(1-t)+(data[j+x]*(1-s)+data[j+i]*s)*t;
    };
  }
  const [big,drift,curl,knot,fibre,silt,grain]=[3,4,8,15,37,77,165].map(cloud);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const u=i/w,v=j/h,a=u+.12*drift(u,v)+.035*knot(u,v),b=v+.09*curl(u,v)+.02*fibre(u,v);
    const fold=.43*big(a,b)+.25*curl(a,b)+.15*knot(a,b)+.1*fibre(a,b)+.05*silt(a,b)+.02*grain(a,b);
    const t=Math.max(0,Math.min(1,(fold-.34)*2.5)),tone=mix(0x413360,0x19526d,drift(b,a));
    c[j*w+i]=mix(0x070e1e,tone,floor(t*t*18)/31);
  }
  for(let i=0;i<16;i++){
    const cx=60+n(w-120),cy=60+n(h-120);
    for(let k=0;k<40;k++){
      const a=rand()*TAU,r=rand()**1.5*50;
      rect(cx+r*cos(a),cy+r*sin(a)*.69,1,1,0x92b0e8,.06+rand()*.23);
    }
  }
  for(let i=0;i<1570;i++){
    const x=4+n(w-8),y=4+n(h-8),k=rand();
    const tone=i%11===1?0xe8c5a5:rand()<.44?0x9ca5e3:0x7ab8cd;
    if(k>.992){dot(x,y,3,tone,.12);rect(x-2,y,5,1,tone,.34);rect(x,y-2,1,5,tone,.34);}
    rect(x,y,k>.966?2:1,k>.976?2:1,tone,.10+.54*k*k*k);
  }
  return p.finish();
}
// The classic renderer has no WebGL sprites. Bake only the interactive
// equipment into small, precomposed 80 px frames with a common foot anchor.
function fieldSites(){
  const {pen,rgb}=require("./pen.cjs"),layers=new Map();
  require("./landmarks.cjs")((name,n,dirs,scale,density,paint,weight)=>{
    if(/^(pod|array|ring)\./.test(name))layers.set(name,{n,paint,weight});
  });
  const rows=[
    ["pod.body","pod.lamp"],["pod.empty"],["array.body","array.receive"],["array.body","array.link"],
    ["ring.-1.idle"],["ring.-1.repair"],["ring.1.idle"],["ring.1.repair"],
  ];
  const png=new PNG({width:14*80,height:rows.length*80});
  png.data.fill(0);
  rows.forEach((names,row)=>{
    const stack=names.map(name=>layers.get(name));
    for(let i=0;i<Math.max(...stack.map(layer=>layer.n));i++){
      const b=pen(1,stack[0].weight);
      for(const {n,paint} of stack)paint(b,0,n===1?0:i/(n-1),i%n/n,i%n,0);
      const {x,y,w,h,pixels}=b.crop();
      if(x< -40||y< -58||x+w>40||y+h>22)throw Error("Field prop overflow "+names);
      for(let j=0;j<h;j++)for(let k=0;k<w;k++){
        const index=pixels[j*w+k];
        if(!index)continue;
        const at=4*((row*80+58+y+j)*png.width+i*80+40+x+k),c=rgb[index];
        png.data[at]=c>>16;png.data[at+1]=(c>>8)&255;png.data[at+2]=c&255;png.data[at+3]=255;
      }
    }
  });
  return PNG.sync.write(png,{filterType:0,deflateLevel:9,deflateStrategy:0});
}
// Old saves still need a clean shoreline, without roads to inaccessible
// bridges or antenna bases from the expansion. Only one plate loads per map.
module.exports=()=>({
  "front.png":landscape(E.front.id),"arc.png":landscape(E.arc.id),"east.png":landscape("districts-east"),
  "orbit.png":orbit(),"sites.png":fieldSites(),"west.png":landscape("districts"),
});
