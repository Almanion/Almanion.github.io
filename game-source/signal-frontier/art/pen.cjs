"use strict";
// Offline pixel brush. Strokes and fills sample the same pixel centres. No
// antialias fringe, browser, GPU or installed fonts enter the texture build.
const {floor,ceil,min,max,cos,sin,abs,sqrt,hypot}=Math;
const TAU=Math.PI*2;
const mix=(a,b,t)=>a+(b-a)*t;
const clamp=t=>max(0,min(1,t));
const colours={
  ink:"090e24",dark:"111b34",lo:"213354",metal:"3d527b",mid:"6684a2",
  plate:"a7c3d1",ceramic:"e7e6d9",hot:"fffae5",teal:"147d91",aqua:"29d7d2",
  shine:"a1ffed",terra:"9c3e33",orange:"ff7736",sun:"ffcf77",ox:"652a47",
  cam:"ae3a46",red:"e95750",peach:"ff9a6a",jade:"208675",mint:"6beca9",
  pine:"105066",azure:"4195e1",blue:"345294",frost:"9fe0ff",honey:"e4932f",
  wine:"401c39",violet:"7756af",lilac:"c78bff",plasma:"eedaff",coal:"2d2546",
  brick:"813036",rust:"bb5945",beige:"f7bd83",ash:"51455b",slag:"846566",
};
const p=Object.fromEntries(Object.keys(colours).map((key,i)=>[key,i+1]));
const rgb=[0,...Object.values(colours).map(s=>parseInt(s,16))];
const SIZE=512,Z=SIZE/2,buffer=new Uint8Array(SIZE**2);
function pen(scale,weight=2.4){
  buffer.fill(0);
  let transform=[scale,0,0,scale,Z,Z],x0=SIZE,x1=0,y0=SIZE,y1=0;
  function pt(x,y){
    const [a,b,c,d,e,f]=transform;
    return [a*x+c*y+e,b*x+d*y+f];
  }
  function at(x,y,r,fn,sx=1,sy=sx){
    const prev=transform,[a,b,c,d]=prev,v=cos(r),u=sin(r);
    transform=[(a*v+c*u)*sx,(b*v+d*u)*sx,(c*v-a*u)*sy,(d*v-b*u)*sy,...pt(x,y)];
    const value=fn();transform=prev;return value;
  }
  function span(col,x,y,u){
    const left=ceil(x-.5),right=ceil(u-.5);
    if(right<=left)return;
    if(!col||col>=rgb.length||left<0||y<0||right>SIZE||y>=SIZE)throw Error("Invalid ink or sprite outside drawing board");
    x0=min(x0,left);x1=max(x1,right);y0=min(y0,y);y1=max(y1,y+1);
    buffer.fill(col,y*SIZE+left,y*SIZE+right);
  }
  function oval(col,x,y,w,h){
    const from=ceil(y-h-.5),to=ceil(y+h-.5);
    for(let j=from;j<to;j++){
      const u=w*sqrt(max(0,1-((j+.5-y)/h)**2));
      span(col,x-u,j,x+u);
    }
  }
  function fill(col,points){
    let bottom=0,top=SIZE;
    for(const [,y] of points){top=min(top,y);bottom=max(bottom,y);}
    for(let j=ceil(top-.5);j<bottom-.5;j++){
      const scan=j+.5,hits=[];
      let [ax,ay]=points[points.length-1];
      for(const [x,y] of points){
        if((y>scan)!==(ay>scan))hits.push(ax+(x-ax)*(scan-ay)/(y-ay));
        ax=x;ay=y;
      }
      hits.sort((a,b)=>a-b);
      for(let i=1;i<hits.length;i+=2)span(col,hits[i-1],j,hits[i]);
    }
  }
  function stroke(col,w,points,closed){
    const r=max(.52,w*scale*.5);
    for(let i=0;i<points.length;i++){
      const [x,y]=points[i];
      oval(col,x,y,r,r);
      if(!i&&!closed)continue;
      const [a,b]=points[i?i-1:points.length-1],d=hypot(a-x,b-y);
      if(!d)continue;
      const dx=(b-y)*r/d,dy=(x-a)*r/d;
      fill(col,[[x+dx,y+dy],[x-dx,y-dy],[a-dx,b-dy],[a+dx,b+dy]]);
    }
  }
  function path(q){
    const points=[];
    for(let i=0;i<q.length;i+=2){
      if(!Number.isFinite(q[i]+q[i+1]))throw Error("Invalid path "+q.join(","));
      points.push(pt(q[i],q[i+1]));
    }
    return points;
  }
  function poly(col,q,w=0,edge=p.ink){
    const points=path(q);fill(col,points);if(w)stroke(edge,w,points,true);
  }
  const line=(col,w,q)=>stroke(col,w,path(q),false);
  function rect(col,x,y,w,h){poly(col,[x,y,x+w,y,x+w,y+h,x,y+h]);}
  function dot(col,x,y,rx,ry=rx,w=0,edge=p.ink){
    const [a,b]=pt(x,y);
    if(w)oval(edge,a,b,(rx+w/2)*scale,(ry+w/2)*scale);
    oval(col,a,b,max(.56,(rx-w/2)*scale),max(.56,(ry-w/2)*scale));
  }
  function cut(col,x,y,w,h,d=3,sw=weight,edge=p.ink){
    d=min(w/2,h/2,d);
    poly(col,[x+d,y,x+w-d,y,x+w,y+d,x+w,y+h-d,x+w-d,y+h,x+d,y+h,x,y+h-d,x,y+d],sw,edge);
  }
  function limb(a,b,w,col,light){
    const x=b[0]-a[0],y=b[1]-a[1],l=hypot(x,y);
    at(...a,Math.atan2(y,x),()=>{
      poly(col,[-1,-w*.35,2,-w*.55,l-2,-w*.43,l+1,0,l-1,w*.38,1,w*.48],weight*.85);
      poly(light,[1,-w*.28,3,-w*.44,l-2,-w*.32,l-5,-w*.08,2,0]);
    });
  }
  function crop(){
    if(x1<=x0||y1<=y0)throw Error("Empty frame");
    const w=x1-x0,h=y1-y0,pixels=Buffer.alloc(w*h);
    for(let j=0;j<h;j++)pixels.set(buffer.subarray((y0+j)*SIZE+x0,(y0+j)*SIZE+x1),j*w);
    return {x:x0-Z,y:y0-Z,w,h,pixels};
  }
  return {p,poly,line,rect,cut,dot,limb,at,crop,sw:weight};
}

// Local axes are forward, right, altitude. Only the exposed bevels and
// vertical faces are drawn. A turret can rotate independently of its chassis.
function rig(b,angle,x=0,y=0,z=0,pitch=.55,up=.89){
  const {poly,line,dot,sw}=b,C=cos(angle),S=sin(angle);
  const project=(u,v,h=0)=>[x+u*C-v*S,y+(u*S+v*C)*pitch-up*(z+h)];
  const face=(tone,points,stroke=0)=>poly(tone,points.flatMap(q=>project(...q)),stroke);
  const seam=(colour,width,...q)=>line(colour,width,q.flatMap(v=>project(...v)));
  function block(u,v,h,w,d,l,r,top,front,side,trim,weight=sw*.76){
    const a=w/2,t=d/2;
    r=min(a-.05,t-.05,r);
    const points=[[r-a,-t],[a-r,-t],[a,r-t],[a,t-r],[a-r,t],[r-a,t],[-a,t-r],[-a,r-t]];
    const ring=dz=>points.map(([i,j])=>project(u+i,v+j,h+dz));
    const lower=ring(0),upper=ring(l);
    for(let j=0;j<8;j++){
      const n=(j+1)%8;
      if(upper[n][0]>upper[j][0]-.01)continue;
      poly(j===4||j===0?side:front,[...lower[n],...lower[j],...upper[j],...upper[n]],weight);
    }
    poly(top,upper.flat(),weight);
    if(trim)line(trim,sw*.74,[...upper[6],...upper[7],...upper[0],...upper[1]]);
  }
  function inset(u,v,h,w,d,tone){
    face(tone,[[u-w/2,v-d/2,h],[u+w/2,v-d/2,h],[u+w/2,v+d/2,h],[u-w/2,v+d/2,h]]);
  }
  const lamp=(u,v,h,w,col)=>dot(col,...project(u,v,h),w/2);
  function vent(u,v,h,w,d,count){
    inset(u,v,h,w,d,p.ink);
    for(let i=0;i<count;i++){
      const dx=u-w*.5+1.5+i*(w-1)/count;
      seam(p.metal,sw*.74,[dx,v-d/2+1,h],[dx,v+d/2-1,h]);
    }
  }
  function hub(u,v,h,r,ht,top,edge,highlight){
    const [a,d]=project(u,v,h);
    dot(edge,a,d,r,r*pitch,sw);
    b.rect(edge,a-r,d-ht,r*2,ht);
    line(p.ink,sw,[a-r,d,a-r,d-ht]);line(p.ink,sw,[a+r,d,a+r,d-ht]);
    dot(top,a,d-ht,r,r*pitch,sw);
    if(highlight)line(highlight,sw*.68,[a-r+2,d-ht,a-r*.65,d-ht-(r-2)*pitch*.8,a,d-ht-(r-2)*pitch,a+r*.32,d-ht-(r-2)*pitch]);
  }
  return {project,block,face,seam,inset,vent,lamp,hub};
}
module.exports={pen,p,rgb,rig,TAU,mix,clamp};
