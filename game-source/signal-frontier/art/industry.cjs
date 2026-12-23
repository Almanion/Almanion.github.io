"use strict";
// Small industrial landmarks are part of the ground plate. All machinery
// sits on existing roofs. Wear, salts and fault lines below are walkable.
const {sin,cos,PI,round,floor}=Math;
const TAU=2*PI;
const shade=0x152338,steel=0x506782,metal=0x7593a7,pale=0x93abb8,
  brass=0xb99365,amber=0xf5c27c,ice=0x8bcbd9,glass=0x9589cb;
function detail(p,east,arcLayout){
  const {cut,line,stroke,dot,arc,rect,n,rand}=p;
  function inlay(x,y,r,colour,corners=8){
    for(let i=0;i<corners;i++){
      const a=i*TAU/corners,b=a+.82*TAU/corners;
      line(x+r*cos(a),y+r*sin(a),x+r*cos(b),y+r*sin(b),5,colour,.38);
      rect(x+r*cos(b)-2,y+r*sin(b)-2,4,4,colour,.7);
    }
  }
  function grate(x,y,w,h,tone){
    cut(x,y,w,h,7,metal,.43);cut(x+2,y+2,w-5,h-6,5,shade,.81);
    for(let i=7;i<w-9;i+=9){
      rect(x+i,y+6,5,h-13,steel,.8);rect(x+i,y+6,2.5,h-14,tone,.25);
    }
    for(const dy of [7,h-12])for(const dx of [0,w-9])rect(x+dx,y+dy,9,5,metal,.86);
  }
  function traces(x,y,a,k,tint){
    const c=cos(a),s=sin(a),at=(u,v)=>[x+u*c-v*s,y+u*s+v*c];
    for(const i of [-14,14]){
      line(...at(0,i),...at(k,i),12,shade,.19);
      for(let j=0;j<k;j+=11)line(...at(j,i-5),...at(j+5,i+5),4,tint,.24);
    }
  }
  // Mooring sockets and weathered tracks near the landing site.
  for(const [x,y,a,l] of [[225,2050,.23,168],[575,2140,1.1,100],[1130,2300,1.43,154],
    [540,2870,.36,108],[390,2732,.86,84],[2120,2100,1.15,112]])traces(x,y,a,l,0x697e96);
  for(const [x,y,w,h] of [[176,1976,82,44],[1050,2750,133,40],[1220,1190,89,44],
    [1800,1020,93,40],[1520,2260,35,102],[2200,1400,55,78],[240,3520,100,50],
    [2710,510,100,48],[2890,2370,77,50],[3240,1640,61,65]])grate(x,y,w,h,ice);
  for(const [x,y] of [[205,2150],[510,2585],[505,2670],[925,2460],[1160,990],[1640,1340],[1520,2360]]){
    cut(x-15,y-15,30,30,6,metal,.48);cut(x-14,y-14,28,26,6,shade,.8);
    dot(x,y,9,steel,.94);rect(x-9,y-2,18,4,shade);
  }
  // Low-contrast landing stripes. This is paint, not a clickable object.
  for(const y of [2365,2750]){
    const s=y<2560?1:-1;
    for(const x of [180,465]){
      const k=x<320?1:-1;
      stroke([[x,y+s*34],[x,y],[x+k*45,y]],6,0x75889e,.55);
      line(x+k*55,y,x+k*72,y,5,brass,.58);
    }
  }
  // Painted loading lanes continue at the doors of the industrial stores.
  // Leave their middle clear: squads hold this ground between two roofs.
  for(const [x,y,w] of [[640,870,155],[1410,990,178],[1538,1390,148],[1482,506,158]]){
    for(let j=0;j<w;j+=19)line(x+j,y,x+j+8,y-11,4,brass,.55);
    for(const anchor of [x-7,x+w+3])rect(anchor,y-12,4,31,metal,.56);
  }
  for(const [x,y,a,l] of [[605,1001,-.38,154],[1230,1440,-.8,130],[1480,559,.12,245],
    [1620,1122,-.12,126],[1880,1192,1.15,139]])traces(x,y,a,l,0x8292ae);
  if(east){
    for(const [x,y,w,h] of [[4350,1300,97,46],[4230,1810,52,80],[4890,1720,80,40],
      [5160,2360,120,52],[4860,3110,89,42]])grate(x,y,w,h,ice);
    traces(4160,3120,-.17,185,metal);traces(5020,1610,1.42,175,metal);
    return;
  }
  if(!arcLayout)return;
  // Shallow crystal fissures branch through the glass shelf. Pale edges
  // fade into the dust, leaving the orange deposit as the brightest point.
  const fissure=(x,y,a,l,b)=>{
    const count=Math.ceil(l/36);
    for(let i=0;i<count;i++){
      const h=a+(rand()-.5)*.8,dx=cos(h)*34,dy=sin(h)*34;
      line(x,y,x+dx,y+dy,b*4,0x533e78,.25);
      line(x,y,x+dx,y+dy,b*2,shade,.8);
      line(x+3,y,x+dx+3,y+dy,b,glass,.6);
      if(b>3&&i%3===2)fissure(x,y,a+(i%2?.62:-.77),36+n(79),2.5);
      x+=dx;y+=dy;
    }
  };
  for(const [x,y,a,l] of [[3000,4560,-1.02,375],[3000,4560,2.3,345],
    [3000,4560,-2.87,392],[3000,4560,.5,195],[3315,4480,-1.05,210],
    [3110,4180,-2.76,275]])fissure(x,y,a,l,5);
  // Salt crust catching the light on windward edges.
  for(const [x,y] of [[375,4130],[430,4560],[808,4720],[938,4240],[640,4660],[223,4410]]){
    for(let k=0;k<57;k++){
      const u=x+n(180)-90,v=y+n(106)-53,r=6+n(15);
      cut(u,v,r,r*.75,round(r*.28),k%3?0xa38c80:0x684f49,.26);
      if(k%2===0)rect(u+4,v,r*.38,3,0xe3c7ac,.32);
    }
  }
  traces(374,4540,.17,197,brass);traces(734,4140,.8,100,brass);
  // A calibration dial around the weather extraction site.
  for(const r of [109,121,172])inlay(3920,920,r,ice,16);
  for(let i=0;i<12;i++){
    const a=TAU*i/12;
    line(3920+cos(a)*123,920+sin(a)*123,3920+cos(a)*146,920+sin(a)*146,4,metal);
  }
  // The repair cradle has matching cable trenches at its entrances.
  for(const [x,y] of [[1580,4260],[1970,4260],[1580,4500],[1970,4480]])grate(x,y,66,33,ice);
  inlay(1800,4400,182,0x64998b,12);
  for(const [x,y] of [[3720,2010],[4060,2490],[4070,3420],[3960,3830],[3830,4210]]){
    grate(x,y,86,45,ice);
  }
  // Water reclamation pipes of the high eastern platform.
  for(const y of [3670,3745,3820]){
    const path=[[4045,y],[4140,y],[4175,y-35],[4230,y-35]];
    stroke(path,30,shade,.82);stroke(path,20,steel);stroke(path,11,0x293f56);stroke(path,3,0x629aaf);
    for(const x of [4056,4096,4131]){
      rect(x-4,y-15,10,31,shade);rect(x-4,y-11,6,22,metal);
    }
  }
}
function roof(p,wall){
  const {cut,line,stroke,dot,arc,rect}=p,{x,y,w,h,role}=wall;
  function solar(u,v,w,h){
    cut(u,v,w,h,3,metal);
    rect(u+3,v+4,w-6,h-6,shade);
    for(let i=5;i<w-8;i+=14)for(let j=6;j<h-9;j+=15){
      rect(u+i,v+j,11,12,0x394975);rect(u+i,v+j,11,3,0x66649b);
      if(i+j>w*.6&&i+j<w*.6+48)rect(u+i,v+j,11,12,0x84b9d1,.22);
    }
  }
  function tank(u,v,r,tone){
    dot(u+3,v+6,r+2,shade);dot(u,v,r+1,pale);dot(u,v,r-3,steel);
    dot(u,v,r-6,shade);dot(u,v,r-9,tone);
    arc(u,v,r-6,3,pale,PI,1.65*PI);
    arc(u,v,r-13,3,shade,1.65*PI,2.8*PI);
    dot(u,v,8,shade);dot(u,v,5,metal);
    rect(u-5,v-3,7,3,pale);
    for(let i=0;i<6;i++)rect(u-2+cos(i*PI/3)*(r-4),v-2+sin(i*PI/3)*(r-4),4,4,shade);
  }
  function pipe(path,tone){
    stroke(path,15,shade);stroke(path,10,tone);stroke(path.map(([x,y])=>[x-2,y-2]),3,pale,.82);
  }
  if(wall.fan){
    const {x:u,y:v}=wall.fan;
    // The intake and hatch rims stay in the plate. A small impeller can
    // rotate inside the intake without drawing the rest of the roof again.
    cut(x+10,y+11,w-20,h-22,5,0x263344);
    cut(x+13,y+15,91,h-30,7,steel);
    cut(x+17,y+18,84,h-36,6,0x30435a);
    for(const dy of [-1,1]){
      const k=v+dy*(h*.5-22);
      rect(u-22,k-2,44,4,0x58738c);
      rect(u-13,k-2,13,4,dy===1?amber:ice);
    }
    dot(u+3,v+4,39,shade);dot(u,v,38,metal);dot(u,v,35,0x32455e);
    dot(u,v,32,shade);arc(u,v,37,3,pale,PI,PI*1.72);
    for(let i=0;i<6;i++){
      const a=i*PI/3;
      dot(u+cos(a)*34,v+sin(a)*34,2,shade);
      line(u+6*cos(a),v+6*sin(a),u+cos(a+.32)*26,v+sin(a+.32)*26,9,0x486076);
      line(u+24*cos(a+.29),v+24*sin(a+.29),u+24*cos(a+.63),v+24*sin(a+.63),6,0x5c7890);
    }
    dot(u,v,10,0x293d54);dot(u,v,6,metal);
    const left=x+114,span=w-130;
    if(h===120){
      // A low solar shed above the northern switchback.
      solar(left,y+16,span,h-32);
      for(const sy of [y+20,y+h-24])rect(left+9,sy,19,4,ice);
    }else if(x<1000){
      // Two sealed freight containers strapped into the west warehouse.
      for(const dy of [-1,1]){
        const top=v+dy*32-27;
        cut(left,top,span,54,4,0x866754);
        cut(left+4,top+5,span-8,43,3,0x604e4a);
        for(let i=11;i<span-10;i+=10){
          rect(left+i,top+9,5,35,0x92725c);
          rect(left+i,top+9,2.5,35,0xa38468);
        }
        for(const offset of [16,span-25]){
          rect(left+offset,top,8,54,shade);rect(left+offset+2,top+1,4,51,metal);
        }
        rect(left+span-17,top+37,8,9,amber);
      }
    }else if(y<1000){
      // Refrigeration lines feeding the relay's cold store.
      for(const i of [0,1]){
        const k=left+22+(span-44)*i;
        pipe([[k,v-47],[k,v+47],[left+span/2,v+47]],0x557c97);
        tank(k,v-33,24,0x366680);
        tank(k,v+27,24,0x366680);
      }
      for(let j=0;j<9;j++){
        rect(left+span/2-16,v-49+j*11,32,7,steel);
        rect(left+span/2-15,v-49+j*11,30,2.5,metal);
      }
    }else{
      // The crane maintenance bay has retracted split shutters.
      cut(left,y+20,span,h-40,6,steel);
      for(const dy of [-1,1]){
        for(let j=1;j<=4;j++){
          const sy=v+dy*j*11;
          rect(left+7,sy-4,span-14,8,shade);rect(left+8,sy-2,span-16,3,0x42546c);
        }
        for(const dx of [-1,1]){
          const sx=left+span*.5+dx*37;
          line(sx+dx*10,v-5*dy,sx,v-5*dy,4,amber);
          line(sx,v-5*dy,sx-dx*5,v-13*dy,4,brass);
        }
      }
      rect(left,v-2,span,4,shade);
    }
  }else if(role==="comms"){
    cut(x+10,y+10,w-20,h-22,5,0x33394d);
    solar(x+16,y+16,40,h-34);solar(x+w-56,y+16,40,h-34);
    const u=x+w/2,v=y+h/2;
    tank(u,v,Math.min(33,w/2-57),0x526387);
    rect(u-10,y+17,21,5,ice);rect(u-7,y+h-22,14,4,ice);
  }else if(role==="factory"||role==="barracks"){
    cut(x+12,y+12,w-24,h-24,4,0x422f3e);
    const r=Math.min(w/4-17,h/2-26);
    for(const i of [-1,1]){
      const u=x+w/2+i*w/4,v=y+h/2;
      for(const d of [-1,1])pipe([[u,v],[u,v+d*(r+4)],[x+w/2,v+d*(r+4)]],0xa06452);
      tank(u,v,r,0x9e5948);
      for(let j=-1;j<2;j++)rect(u+j*10-3,y+14,6,4,amber);
    }
    for(let j=y+25;j<y+h-26;j+=12){
      rect(x+w/2-12,j,24,7,0x6d5053);rect(x+w/2-12,j,24,2.5,brass);
    }
  }else if(role==="depot"&&w>=180){
    const u=x+50,v=y+h*.5;
    tank(u,v,33,0x417189);
    pipe([[u+7,v-2],[u+35,v-2],[u+35,y+h-23],[x+w-34,y+h-23]],metal);
    for(const dx of [u+1,u+19]){
      rect(dx,v-9,6,15,shade);rect(dx,v-5,3,9,ice);
    }
  }else if(role==="ridge"&&w>=160){
    const k=Math.floor((w-24)/40);
    for(let i=0;i<k;i++){
      const u=x+14+i*(w-26)/k,v=y+13,d=h-27,b=(w-26)/k-4;
      cut(u,v,b,d,4,i%2?0xa5795c:0x8e6e5c);
      cut(u+3,v+4,b-6,d-9,2,0x5d4945);
      for(let j=9;j<d-8;j+=11)rect(u+4,v+j,b-8,5,0x8e6655);
      rect(u+7,v+1,12,4,amber);
    }
  }else if(role==="rail"&&h>=80){
    const v=y+h/2;
    for(const u of [x+w*.33,x+w*.67]){
      rect(u-9,y+10,18,h-20,shade);rect(u-7,y+11,12,h-24,steel);
      rect(u-6,y+11,3,h-24,metal);
      for(const i of [-1,1])rect(u-10,v+i*h*.2-3,20,7,brass);
    }
  }
}
module.exports={detail,roof};
