"use strict";
// The HUD has a separate, tiny atlas. It is also available on Canvas and on
// the start screen, without having to unpack the three animated model pages.
const { PNG } = require("pngjs");
const { p, pen, rgb } = require("./pen.cjs");

function sheet(width,height) {
  const png = new PNG({width,height});
  png.data.fill(0);
  function paint(x,y,w,h,draw) {
    const b = pen(1,1);
    draw(b);
    const frame = b.crop();
    for(let j=0;j<frame.h;j++) for(let i=0;i<frame.w;i++) {
      const col=frame.pixels[j*frame.w+i], u=i+frame.x, v=j+frame.y;
      if(!col || u<0 || u>=w || v<0 || v>=h) continue;
      const index=((v+y)*width+x+u)*4;
      png.data.writeUInt32BE(rgb[col]*256+255,index);
    }
  }
  return {paint, bytes:()=>PNG.sync.write(png,{filterType:0,deflateLevel:9,deflateStrategy:0})};
}

// Hand-pixelled operation vignettes. The three crops belong to different
// scenes, but their horizons and edge lighting line up in a stacked list.
function vista({rect,poly,cut,dot,line},id) {
  const west=id===0,east=id===1;
  let seed=9421+id;
  function rand(n){ seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed*n/4294967296); }
  const sky=west?[p.lo,p.blue,p.violet,p.rust,p.peach,p.sun]:
    east?[p.dark,p.lo,p.blue,p.violet,p.lilac,p.plasma]:[p.dark,p.lo,p.pine,p.teal,p.aqua,p.shine];
  rect(sky[0],0,0,96,48);
  for(let i=1;i<6;i++) {
    const h=[0,5,12,17,20,26][i];
    rect(sky[i],0,h,96,48-h);
    for(let j=0;j<22;j++) rect(sky[i],rand(92),h-1-rand(3),rand(15)+1,1);
  }
  for(let i=0;i<36;i++) rect(i%3?p.frost:p.hot,rand(96),rand(15),1,1);
  if(east) {
    dot(p.plasma,74,20,16); dot(p.lilac,76,21,16);
    dot(p.violet,78,22,15);
    line(p.plasma,1,[40,29,60,25,81,18,98,10]);
    line(p.frost,1,[42,30,61,26,82,19,98,12]);
  } else {
    dot(west?p.sun:p.shine,west?68:27,24,west?7:10);
    dot(p.hot,west?68:27,24,west?5:7);
  }
  for(let i=0;i<12;i++) rect(i%3?sky[4]:sky[5],rand(90),17+rand(10),rand(17)+4,1);
  for(let i=0;i<2;i++) for(let x=0;x<96;) {
    const h=14+rand(10)-4*i,c=i?p.lo:p.blue,w=rand(8)+2;
    rect(c,x,48-h,w,20);
    if(rand(3)===0) rect(c,x+1,43-h,1,6);
    x+=w;
  }
  if(west) {
    // Layered radiator towers and the luminous vent of the western citadel.
    rect(p.ink,1,29,94,5);rect(p.peach,12,29,76,1);
    for(const [x,y,w] of [[15,18,7],[49,13,9],[27,11,7],[35,6,9],[21,23,36]]) {
      const h=39-y;
      rect(p.ink,x+2,y-5,1,6);rect(p.red,x+2,y-6,1,1);
      cut(p.dark,x,y,w,h,2,1);rect(p.ox,x+w-3,y+1,3,h-2);
      rect(p.peach,x+w-1,y+1,1,h-2);rect(p.slag,x+1,y+1,w-2,1);
      for(let j=y+4;j<36;j+=4) rect(p.red,x+w-4,j,3,1);
    }
    cut(p.ink,30,21,17,15,3);rect(p.red,33,23,11,2);rect(p.sun,35,23,7,1);
    for(let i=0;i<3;i++)rect(p.orange,34+i*4,28,2,7);
    line(p.ink,2,[78,34,78,20,84,20,92,27]);rect(p.sun,77,18,2,2);
  } else if(east) {
    // The archive shuttle, with two aft thrusters and a raised cargo hold.
    poly(p.lo,[8,20,13,11,25,12,31,9,47,9,56,14,66,15,76,20,72,23,41,26,12,25],1);
    poly(p.plate,[12,15,16,11,25,12,31,9,46,9,54,14,43,17,18,18]);
    poly(p.hot,[23,13,32,9,46,9,48,11,32,11,27,14]);
    rect(p.blue,23,14,18,1);rect(p.orange,46,12,4,3);
    poly(p.ceramic,[41,17,56,14,66,15,76,20,73,21,57,20,51,22,38,21]);
    poly(p.pine,[56,15,65,16,69,18,59,18]);rect(p.shine,60,16,4,1);
    for(const y of [16,22]) {
      rect(p.ink,8,y-1,12,5);rect(p.plate,9,y-1,10,1);
      rect(p.teal,1,y,8,2);rect(p.shine,4,y,6,1);
    }
    for(let i=0;i<4;i++) rect(p.mid,23+i*4,20,3,4);
    for(const x of [4,80,89]) {
      rect(p.dark,x,24,5,20);rect(p.lilac,x,24,1,11);
      rect(p.dark,x,18,1,6);rect(p.shine,x,17,1,1);
    }
  } else {
    // A compact relay dish above the ridge of the player's command post.
    poly(p.dark,[21,37,29,29,56,29,63,34,69,37],1);
    cut(p.plate,28,25,32,11,4);rect(p.metal,28,30,32,5);
    rect(p.ink,31,30,26,3);rect(p.shine,33,30,22,1);
    rect(p.dark,42,16,8,12);rect(p.plate,43,22,2,5);
    poly(p.mid,[27,8,57,18,51,23,40,22,32,18,28,13],1);
    line(p.hot,2,[28,8,58,18]);line(p.ink,1,[32,9,47,5,55,17,47,5,42,13]);
    dot(p.hot,47,5,1.5);
    for(const [x,y] of [[68,13],[79,21],[14,27]]) {
      rect(p.dark,x,y,2,25);rect(p.dark,x-2,y+5,6,2);rect(p.orange,x,y-1,2,2);
      rect(p.frost,x,y+2,1,4);
    }
  }
  poly(p.ink,[0,31,13,33,30,39,65,35,96,29,96,48,0,48]);
  for(let i=0;i<24;i++) {
    const x=rand(94),y=38+rand(8);
    rect(p.lo,x,y,rand(6)+1,1);
    if(i%3===0) rect(i%2?p.shine:p.peach,x,y,2,1);
  }
  rect(p.ink,0,46,96,2);
}

// The visor and shoulder patches are deliberately large enough to survive a
// 24px queue slot. Faces are turned toward the action column on the right.
function infantry({cut,rect,poly,dot,line},kind) {
  const hero=kind==="hero",med=kind==="medic",guard=kind==="shield",gren=kind==="grenadier";
  const strip=med?p.jade:gren?p.terra:guard?p.blue:p.teal;
  const light=med?p.mint:gren?p.sun:guard?p.frost:p.shine;
  if(hero||med) {
    rect(p.ink,3,5,2,20);rect(p.mid,3,5,1,7);rect(p.aqua,3,4,2,2);
    cut(med?p.ceramic:p.metal,1,11,7,17,2);
    rect(strip,2,14,4,6);rect(light,2,15,2,3);
  }
  if(gren) for(const x of [1,5,9]) {
    cut(p.metal,x,9,4,15,1);rect(p.orange,x,10,3,3);rect(p.hot,x,10,2,1);
  }
  cut(p.dark,4,16,24,14,5);
  poly(p.plate,[8,17,16,17,24,19,29,25,26,30,12,30,7,25],1);
  poly(strip,[9,21,19,23,26,21,25,25,19,27,9,25]);
  rect(p.ink,17,26,5,4);rect(light,18,27,3,1);
  cut(p.mid,3,18,11,11,3);cut(p.ceramic,3,18,11,8,2);
  rect(strip,4,22,9,2);rect(p.hot,6,19,5,1);
  if(hero) {
    poly(p.terra,[7,16,18,14,25,17,23,21,16,24,12,21,6,21,1,18],1);
    line(p.orange,2,[7,17,16,21,24,19]);line(p.sun,1,[7,16,13,18]);
  }
  // Faceted helmet, recessed visor, headset and chin guard.
  poly(p.mid,[7,6,11,2,20,2,25,6,25,13,22,18,17,19,10,16,7,12],1);
  poly(hero?p.ceramic:p.plate,[7,10,8,5,12,2,20,2,24,5,24,8,18,9,12,12]);
  poly(p.hot,[9,7,10,4,13,2,20,2,22,4,15,4,12,7]);
  if(!hero) poly(strip,[12,3,16,2,18,2,15,5,14,9,10,10,11,6]);
  poly(p.dark,[13,10,19,7,26,7,26,13,23,17,21,19,15,17,13,14],1);
  poly(strip,[14,10,20,8,26,8,25,12,19,13,15,14]);
  poly(light,[15,10,21,8,26,8,25,10,18,12,15,12]);
  rect(p.hot,21,8,4,1);
  line(p.metal,1,[16,15,19,17,22,16]);rect(p.plate,19,16,3,1);
  dot(p.metal,10,12,3.8,4,1);dot(p.plate,10,12,2.4);dot(strip,10,12,1.3);
  if(med) {
    rect(p.jade,18,20,6,10);rect(p.jade,16,22,10,6);
    rect(p.hot,20,21,2,8);rect(p.hot,17,24,8,2);
  } else if(guard) {
    poly(p.mid,[13,18,23,15,31,18,29,27,22,32,14,28],1);
    poly(p.blue,[15,19,23,16,29,19,28,26,22,30,16,27]);
    poly(p.azure,[23,17,28,19,27,25,23,29]);
    line(p.frost,1.5,[17,21,23,19,27,21]);rect(p.hot,22,22,2,5);
  } else if(gren) {
    cut(p.dark,13,20,18,9,3);cut(p.metal,14,21,11,7,2);
    for(const x of [16,20,24])rect(p.sun,x,21,2,6);
    dot(p.mid,27,24,4,4,1);dot(p.ink,27,24,2.4);rect(p.orange,26,22,2,1);
  } else {
    poly(p.dark,[11,28,17,24,21,24,24,22,30,22,30,25,24,25,22,29,15,31],1);
    rect(p.mid,16,25,7,2);rect(p.plate,25,22,4,1);rect(p.aqua,19,25,3,1);
  }
}

function vehicle({rect,cut,line,dot,poly},kind) {
  const artillery=kind==="artillery",drone=kind==="drone",archive=kind==="carrier";
  if(drone||kind==="scout") {
    for(const x of [6,26]) {
      const d=x<16?-1:1;
      for(const y of [drone?7:17,24]) {
        line(p.ink,4,[15,17,x,y,x+d*2,y+2]);
        line(p.mid,2,[15,16,x,y,x+d*2,y+2]);
        if(drone) {
          cut(p.teal,x-4,y-4,8,8,2);cut(p.ceramic,x-3,y-3,6,4,1,0);
          rect(p.shine,x-2,y+2,4,1);
        } else {
          cut(p.plate,x-3,y-1,6,5,1);rect(p.aqua,x-2,y-1,4,1);
        }
      }
    }
    const y=drone?10:13;
    cut(p.metal,7,y,18,12,4);cut(p.plate,7,y,18,7,2);
    rect(p.hot,10,y+1,9,1);
    rect(p.ink,12,y+4,11,5);rect(p.teal,13,y+5,9,3);rect(p.shine,17,y+5,5,2);
    if(!drone) {
      rect(p.ink,14,6,4,9);rect(p.mid,15,7,1,7);
      cut(p.plate,6,4,20,6,2);rect(p.dark,17,5,8,4);rect(p.aqua,18,5,6,2);
      rect(p.orange,8,5,2,4);
    }
    return;
  }
  if(artillery||archive) {
    cut(p.metal,1,19,29,9,4);
    for(const x of [6,12,18,24]){dot(p.dark,x,24,2.5);dot(p.mid,x,24,1);}
  }
  poly(p.metal,[2,22,2,14,19,13,27,15,31,20,30,23],1);
  poly(p.plate,[3,15,6,12,22,12,27,15,30,19,23,19,18,16,3,16]);
  rect(p.hot,6,13,15,1);rect(p.teal,3,17,12,3);
  if(archive) {
    cut(p.plate,3,5,18,13,2);
    cut(p.blue,6,6,12,10,1);rect(p.frost,10,7,4,8);rect(p.shine,8,9,8,4);
    rect(p.orange,3,8,2,6);rect(p.dark,23,14,3,3);
    return;
  }
  if(!artillery) for(const x of [6,15,24]){
    dot(p.ink,x,23,4.5);dot(p.mid,x,23,2.6);dot(p.metal,x,23,1.5);
  }
  cut(artillery?p.mid:p.plate,5,artillery?8:9,14,7,2);
  rect(p.hot,7,artillery?8:9,8,1);rect(p.teal,6,11,5,3);
  rect(p.shine,9,11,3,1);
  if(artillery) {
    poly(p.ceramic,[14,9,27,2,30,5,16,13],1);
    cut(p.metal,25,2,6,5,1);rect(p.sun,26,2,3,1);
    rect(p.orange,17,8,3,2);
    rect(p.ink,3,5,2,11);rect(p.aqua,3,4,2,2);
  } else {
    rect(p.ink,18,9,13,4);rect(p.mid,18,10,12,2);rect(p.hot,20,10,6,1);
    rect(p.dark,27,9,3,4);rect(p.orange,27,9,1,3);
    poly(p.pine,[19,14,24,14,27,17,22,17]);rect(p.shine,22,14,3,1);
  }
  rect(p.sun,27,19,3,2);
}

function workshop({rect,cut,poly,line,dot},kind) {
  function block(x,y,w,h,tone=p.ceramic,side=p.metal) {
    cut(side,x,y,w,h,2);
    cut(tone,x,y,w,Math.min(h-2,6),2);
    rect(p.hot,x+2,y,Math.max(1,w-5),1);
    rect(p.dark,x+1,y+h-3,w-2,2);
    rect(p.teal,x+1,y+h-3,Math.max(1,w-5),1);
  }
  function antenna(x,y) {
    rect(p.ink,x-1,y,3,13);rect(p.mid,x,y,1,13);
    rect(p.teal,x-1,y,3,3);rect(p.shine,x-1,y,2,2);
  }
  cut(p.dark,1,21,30,7,3);rect(p.mid,5,26,22,1);
  if(kind==="base") {
    antenna(22,4);antenna(8,6);
    block(2,15,28,11);block(6,10,20,13,p.plate);
    block(10,6,12,10);
    rect(p.ink,9,16,14,9);rect(p.mid,10,19,12,5);
    rect(p.shine,10,17,12,2);rect(p.teal,10,21,12,1);
    for(const x of [3,25]) rect(p.aqua,x,21,4,2);
  } else if(kind==="barracks") {
    antenna(7,4);rect(p.teal,8,4,10,6);rect(p.shine,8,4,10,2);
    block(3,12,26,14);block(8,9,17,11,p.plate);
    for(const x of [6,14,22]) {
      rect(p.ink,x-1,15,6,11);
      rect(p.aqua,x,16,4,3);rect(p.shine,x,16,4,1);
      rect(p.mid,x,21,4,4);
    }
    rect(p.teal,13,9,4,5);rect(p.shine,13,9,4,2);
  } else if(kind==="outpost") {
    block(1,14,30,12,p.plate);
    for(const x of [3,12,21]){
      block(x,x===12?4:8,8,x===12?20:16,p.ceramic,p.slag);
      const h=x===12?11:15;
      rect(p.ink,x+1,h,6,7);rect(p.honey,x+2,h,4,6);
      rect(p.sun,x+2,h,2,5);
    }
    rect(p.orange,6,25,20,1);
  } else if(kind==="condenser") {
    block(4,17,24,9,p.plate);
    for(const x of [3,24]) {
      cut(p.violet,x,7,5,16,2);
      rect(p.lilac,x+1,9,3,10);rect(p.plasma,x+2,9,1,8);
      rect(p.plate,x,18,5,5);
    }
    poly(p.violet,[16,2,22,9,16,20,10,9],1.3);
    poly(p.lilac,[16,3,21,9,16,17,12,9]);
    poly(p.plasma,[16,3,18,9,16,15,13,9]);
    rect(p.plasma,11,21,10,1);
  } else if(kind==="logistics") {
    antenna(16,3);
    cut(p.metal,9,8,14,7,2);rect(p.shine,11,10,10,1);
    for(const x of [2,18]){
      block(x,12,12,14,p.plate);
      rect(p.teal,x+4,12,4,11);rect(p.shine,x+5,12,2,8);
      rect(p.ink,x+1,19,10,3);rect(p.sun,x+2,20,8,1);
    }
  } else if(kind==="bunker") {
    cut(p.metal,6,8,20,12,4);rect(p.aqua,10,10,12,1);
    cut(p.plate,2,13,28,13,4);rect(p.ceramic,6,13,20,2);
    cut(p.dark,2,17,28,5,1);
    for(let i=0;i<4;i++){rect(p.teal,4+6*i,18,5,3);rect(p.shine,5+6*i,18,4,1);}
    rect(p.metal,10,22,12,4);rect(p.sun,14,23,4,1);
  } else if(kind==="foundry") {
    for(const x of [16,24]){
      block(x,4,6,19,p.mid);
      rect(p.orange,x,5,6,2);rect(p.sun,x+1,5,3,1);
    }
    block(2,12,28,14,p.plate);block(5,9,14,9);
    rect(p.ink,6,16,16,10);rect(p.terra,8,19,12,6);
    rect(p.orange,10,21,8,4);rect(p.sun,11,22,6,3);
    for(const x of [6,12,18])rect(p.honey,x,16,3,2);
    rect(p.shine,24,18,3,2);
  } else {
    block(2,15,28,11,p.mid);
    block(7,8,18,18);
    for(const x of [2,25]) {
      cut(p.plate,x,6,5,17,2);rect(p.metal,x+1,12,3,6);
      rect(p.orange,x+1,6,3,3);
    }
    cut(p.dark,9,10,14,13,2);
    poly(p.sun,[16,11,20,11,17,16,21,16,13,23,15,18,11,18]);
    rect(p.hot,16,13,2,2);
  }
}

function crystal({poly,rect},amethyst){
  const [shadow,mid,bright,glint]=amethyst?[p.violet,p.lilac,p.plasma,p.hot]:[p.rust,p.honey,p.sun,p.hot];
  poly(shadow,[9,26,2,12,9,8,14,14,19,14,26,9,31,16,22,27,17,30],1.6);
  poly(bright,[3,12,8,11,12,23]);poly(mid,[9,11,14,16,13,24]);
  poly(mid,[20,24,26,10,30,16]);poly(bright,[19,25,30,16,24,24]);
  poly(mid,[10,18,17,2,24,11,17,29],1.6);
  poly(bright,[11,18,17,3,19,13,17,26]);poly(glint,[12,15,17,3,19,9]);
  poly(shadow,[18,25,20,15,23,12]);
  rect(glint,26,12,2,2);rect(glint,5,12,2,2);
}

function utility(b,kind) {
  const {rect,cut,poly,line,dot}=b;
  if(kind==="alloy"||kind==="glass") return crystal(b,kind==="glass");
  if(kind==="network"||kind==="array") {
    if(kind==="array") {
      for(const d of [-1,1]) for(const r of [6,11])
        line(r===6?p.shine:p.aqua,2,[16+d*r,11-r*.7,16+d*(r+2),10-r*.3,16+d*(r+2),12+r*.3,16+d*r,11+r*.7]);
      line(p.plate,3,[9,28,16,11,23,28]);rect(p.shine,12,24,9,1);dot(p.hot,16,11,3);
    } else {
      line(p.teal,3,[6,24,16,7,26,24,6,24]);
      line(p.shine,1,[6,23,16,6,26,23,6,23]);
      for(const [x,y] of [[6,24],[16,7],[26,24]]) {
        dot(p.teal,x,y,5,5,1);dot(p.shine,x,y-1,3);dot(p.hot,x-1,y-2,1.4);
      }
    }
  } else if(kind==="command"||kind==="hack") {
    for(const i of [9,15,21]) {
      rect(p.mid,i,2,2,28);rect(p.mid,2,i,28,2);
    }
    cut(p.plate,5,5,22,22,3);cut(p.lo,8,8,16,16,2);
    if(kind==="hack") {
      rect(p.teal,10,10,12,12);
      line(p.shine,2,[14,12,10,16,14,20]);line(p.shine,2,[18,12,22,16,18,20]);
    } else {cut(p.violet,10,10,12,12,3);cut(p.plasma,13,13,6,6,2,0);}
  } else if(kind==="weapons") {
    for(const x of [3,12,21]) {
      cut(p.honey,x,8,7,19,1);rect(p.terra,x+1,14,5,8);rect(p.sun,x+1,12,2,11);
      poly(p.orange,[x,10,x+3,3,x+4,3,x+7,10],1);rect(p.hot,x+2,7,2,3);
      rect(p.mid,x,24,7,3);
    }
  } else if(kind==="armor"||kind==="defense") {
    const guard=kind==="defense";
    poly(p.metal,[3,7,16,2,29,7,27,21,16,30,5,21],1);
    poly(p.ceramic,[4,7,16,3,28,7,26,12,16,6,6,13]);
    poly(guard?p.pine:p.blue,[6,9,16,5,26,9,24,20,16,27,8,20]);
    poly(guard?p.teal:p.azure,[16,5,26,9,24,20,16,27]);
    if(guard){rect(p.shine,10,13,12,4);rect(p.shine,14,9,4,12);}
    else for(const y of [10,16])line(p.frost,2,[10,y,16,y+4,22,y]);
  } else if(kind==="repair") {
    line(p.metal,7,[6,26,22,10]);line(p.plate,4,[6,25,22,9]);
    dot(p.ceramic,21,11,8,8,1);
    poly(p.dark,[21,3,28,1,30,9,24,14,19,9]);
    dot(p.metal,6,25,4,4,1);dot(p.shine,6,25,2);
  } else if(kind==="main") {
    cut(p.metal,3,18,26,10,2);cut(p.dark,7,12,18,14,3);cut(p.ash,12,5,8,18,2);
    rect(p.orange,14,6,4,15);rect(p.sun,15,3,2,11);
    for(const x of [5,23]){cut(p.brick,x,9,4,17,1);rect(p.peach,x,10,4,2);}
    rect(p.ink,9,17,14,11);rect(p.red,11,18,10,2);rect(p.orange,13,22,6,5);
  } else if(kind==="rescue") {
    cut(p.metal,4,12,24,14,4);cut(p.blue,6,7,20,14,4);
    cut(p.plate,10,3,12,18,3);rect(p.orange,12,5,8,6);
    rect(p.dark,12,14,8,5);rect(p.shine,13,14,6,2);
    rect(p.mid,7,23,18,1);
  } else if(kind==="ring") {
    dot(p.pine,16,16,14,14,1);dot(p.mint,16,16,11.5);dot(p.lo,16,16,9);
    rect(p.shine,10,14,12,4);rect(p.shine,14,10,4,12);
  } else if(kind==="rim") {
    for(const x of [3,21]) {
      cut(p.mid,x,4,8,24,2);rect(p.plate,x+1,5,6,6);rect(p.plate,x+1,21,6,5);
      rect(p.red,x+1,12,6,8);rect(p.sun,x+3,12,2,7);
    }
    rect(p.orange,11,13,10,2);rect(p.orange,11,17,10,2);
  } else throw Error("No HUD symbol: "+kind);
}

const glyphs=[
  "hero","rifle","medic","shield","grenadier","scout","armored","artillery",
  "drone","carrier","base","barracks","outpost","condenser","logistics","bunker",
  "foundry","arsenal","network","command","hack","weapons","armor","defense",
  "repair","alloy","glass","main","rescue","array","ring","rim"
];

function build(){
  const operations=sheet(96,144),commands=sheet(256,128);
  for(let i=0;i<3;i++) operations.paint(0,48*i,96,48,b=>vista(b,i));
  glyphs.forEach((name,i)=>{
    const draw=i<5?infantry:i<10?vehicle:i<18?workshop:utility;
    commands.paint((i%8)*32,Math.floor(i/8)*32,32,32,b=>draw(b,name));
  });
  return {"operations.png":operations.bytes(),"commands.png":commands.bytes()};
}
module.exports={build,glyphs};
