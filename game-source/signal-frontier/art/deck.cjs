"use strict";
// Seamless plate and retaining-wall tiles. Texture coordinates live in world
// space so a zoom, pan or change of elevation never scrolls the pattern.
const {PNG}=require("pngjs");
function tile(width,height){
  const png=new PNG({width,height}),data=png.data;
  let seed=812;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const rect=(x,y,w,h,colour)=>{
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      const index=((((y+j+height)%height)*width)+((x+i+width)%width))*4;
      data.writeUInt32BE((colour*256+255)>>>0,index);
    }
  };
  function cut(x,y,w,h,corner,colour){
    for(let j=0;j<h;j++){
      const d=Math.max(0,corner-j,corner-(h-j-1));
      rect(x+d,y+j,w-2*d,1,colour);
    }
  }
  function line(x,y,d,height,thickness,colour){
    const steps=Math.max(Math.abs(d),Math.abs(height));
    for(let i=0;i<=steps;i++)rect(x+Math.round(d*i/steps),y+Math.round(height*i/steps),thickness,thickness,colour);
  }
  const bytes=()=>PNG.sync.write(png,{filterType:0,deflateLevel:9,deflateStrategy:0});
  return {rect,cut,line,rand,bytes};
}
function deck(){
  const {rect,cut,line,rand,bytes}=tile(1024,768);
  rect(0,0,1024,768,0x1e2d48);
  for(let row=0;row<12;row++)for(let col=0;col<10;col++){
    const x=col*102+(row%2?54:3),y=row*64,w=col===9?106:102;
    const c=[0x304364,0x2d4062,0x334768,0x364969,0x304262][Math.floor(rand()*5)];
    cut(x,y,w-1,63,8,0x263957);
    cut(x+1,y+1,w-3,60,8,0x435779);
    cut(x+1,y+2,w-3,60,8,c);
    rect(x+11,y+5,2,2,0x4c5f7c);rect(x+w-13,y+5,2,2,0x4c5f7c);
    rect(x+11,y+57,2,1,0x233555);rect(x+w-13,y+57,2,1,0x233555);
    if(rand()<.59){
      const offset=rand()<.5?17:61;
      rect(x+offset,y+2,24,5,0x203250);
      rect(x+offset+3,y+3,17,2,0x3c5171);
    }
    const option=rand();
    if(option<.15){
      for(let j=0;j<5;j++)line(x+58+j*6,y+55,6,-9,2,0x283a57);
    }else if(option<.23){
      for(let i=0;i<2;i++){
        line(x+13+i*7,y+24,6,8,2,0x405775);
        line(x+13+i*7,y+40,6,-8,2,0x405775);
      }
    }else if(option<.32){
      rect(x+21,y+47,34,2,0x283a5a);rect(x+19,y+50,29,1,0x415572);
    }
    for(let i=0;i<14;i++){
      const u=x+6+Math.floor(rand()*84),v=y+8+Math.floor(rand()*45);
      rect(u,v,1+Math.floor(rand()*4),1,rand()<.5?0x263856:0x425574);
      if(rand()<.1)rect(u-3,v+2,1,1,0x1b2f48);
    }
  }
  for(const [x,y,width] of [[74,127,162],[598,575,277],[981,319,165],[351,767,122],[610,191,95],[79,511,164]]){
    for(const [off,tone] of [[1,0x536985],[0,0x1c2a43]]){
      rect(x,y-4+off,width,8,tone);
      for(let i=0;i<11;i++)rect(x+width+i,y+i-4+off,4,8,tone);
      rect(x+width+11,y+7+off,42,8,tone);
    }
    for(let i=0;i<width-13;i+=24)rect(x+5+i,y-1,12,2,i%72===24?0x34758a:0x3a516c);
    rect(x+width+20,y+10,22,2,0x456880);
  }
  return bytes();
}
function fascia(){
  const {rect,cut,line,rand,bytes}=tile(256,256);
  rect(0,0,256,256,0x111f36);
  for(let j=0;j<4;j++)for(let i=0;i<4;i++){
    const x=i*64,y=j*64;
    cut(x+1,y+1,62,61,5,0x344961);
    cut(x+1,y+3,62,60,4,0x1d2c49);
    for(let k=0;k<3;k++){
      const u=x+k*18+7;
      rect(u,y+9,14,39,0x111e33);rect(u+1,y+10,12,37,0x273b57);
      rect(u+2,y+12,1,31,0x394b60);
      for(let m=0;m<3;m++)rect(u+1,y+34+m*4,11,2,0x192940);
      if(rand()<.45)rect(u+2,y+14,9,3,0x42778b);
    }
    rect(x+7,y+53,49,3,0x0d182e);
    for(let q=0;q<4;q++)line(x+11+q*12,y+52,2,4,2,0x334961);
  }
  return bytes();
}
module.exports=()=>({"deck.png":deck(),"fascia.png":fascia()});
