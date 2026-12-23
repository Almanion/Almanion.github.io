"use strict";
// Authoring command. The normal site build only copies the resulting local assets.
const fs=require("node:fs"),path=require("node:path"),zlib=require("node:zlib");
const checksum=zlib.crc32||require("pngjs/lib/crc").crc32; // Node 20
const art="../game-source/signal-frontier/art/";
const {pen,rgb,TAU}=require(art+"pen.cjs");
const root=path.resolve(__dirname,"../game-source/signal-frontier/src/assets/sprites");
const width=2048,pad=2,gap=pad*2;

// Keep the original pen indices through the PNG instead of inflating them
// to four bytes per pixel. Entry zero is the only transparent colour.
function indexed(height,rows){
  if(rgb.length>256)throw Error("Sprite palette overflow");
  function chunk(name,data){
    const bytes=Buffer.alloc(data.length+12);
    bytes.writeUInt32BE(data.length);bytes.write(name,4,4,"ascii");data.copy(bytes,8);
    bytes.writeUInt32BE(checksum(bytes.subarray(4,-4))>>>0,bytes.length-4);
    return bytes;
  }
  const header=Buffer.alloc(13),palette=Buffer.alloc(rgb.length*3);
  header.writeUInt32BE(width);header.writeUInt32BE(height,4);
  header[8]=8;header[9]=3;
  for(let i=0;i<rgb.length;i++)palette.writeUIntBE(rgb[i],3*i,3);
  return Buffer.concat([Buffer.from("89504e470d0a1a0a","hex"),
    chunk("IHDR",header),chunk("PLTE",palette),chunk("tRNS",Buffer.from([0])),
    chunk("IDAT",zlib.deflateSync(rows,{level:9})),chunk("IEND",Buffer.alloc(0))]);
}

function generate(painters) {
  const clips={},frames=[],seen=new Map();
  function add(name,n,dirs,scale,density,paint,weight) {
    if(clips[name])throw Error("Duplicate sprite "+name);
    const ids=[];
    clips[name]=[n,dirs,density,ids];
    for(let d=0;d<Math.abs(dirs);d++) {
      const angle=dirs<0?d*TAU/dirs:dirs===1?0:Math.PI*(d/(dirs-1)-.5);
      for(let i=0;i<n;i++){
        const b=pen(scale,weight);
        const tip=paint(b,angle,n>1?i/(n-1):0,i/n,i,d);
        const cut=b.crop();
        const coords=tip?[Math.round(tip[0]*scale),Math.round(tip[1]*scale)]:[];
        if(!coords.every(Number.isFinite))throw Error("Invalid muzzle on "+name);
        const key=[cut.x,cut.y,cut.w,cut.h,...coords,cut.pixels.toString("latin1")].join("/");
        if(!seen.has(key)){
          seen.set(key,frames.length);frames.push({...cut,coords,id:frames.length});
        }
        ids.push(seen.get(key));
      }
    }
  }
  for(const painter of painters)painter(add);

  // Deterministic skyline shelves. Crop transparent padding, keep separate
  // gutters for the minified zoom levels, share identical poses.
  const pages=[],rects=[];
  const ordered=frames.slice().sort((a,b)=>b.h-a.h||b.w-a.w||a.id-b.id);
  for(const f of ordered){
    const w=f.w+gap,h=f.h+gap;
    let shelf=null;
    for(const page of pages){
      shelf=page.rows.findLast(row=>row.at+w<=width);
      if(shelf)break;
    }
    if(!shelf){
      // Short clips at the end can fit below the tall poses of an earlier
      // page. Reuse those strips before reserving another pair of GPU passes.
      let page=pages.find(p=>p.h+h<=width);
      if(!page){page={i:pages.length,rows:[],h:0};pages.push(page);}
      shelf={at:0,top:page.h,page:page.i};page.rows.push(shelf);page.h+=h;
    }
    rects[f.id]=[shelf.page,shelf.at+pad,shelf.top+pad,f.w,f.h,f.x,f.y,...f.coords];
    shelf.at+=w;
  }
  const files=require(art+"deck.cjs")(),sizes=[];
  for(const page of pages){
    const height=Math.ceil(page.h/32)*32;
    const rows=Buffer.alloc((width+1)*height); // leading zero filter per row
    for(const f of frames){
      const [i,x,y]=rects[f.id];if(i!==page.i)continue;
      for(let j=0;j<f.h;j++)
        f.pixels.copy(rows,(y+j)*(width+1)+x+1,j*f.w,(j+1)*f.w);
    }
    sizes.push([width,height]);
    files["page-"+page.i+".png"]=indexed(height,rows);
  }
  // The same physical stride drives authoring and the in-game phase.
  const strides=Object.fromEntries(Object.entries(require(art+"gaits.cjs").gaits)
    .map(([kind,[length,duty]])=>[kind,[length,duty]]));
  const data={sizes,clips,rects,strides};
  files["atlas.json"]=Buffer.from(JSON.stringify(data)+"\n");
  return {files,data};
}
function compile(){
  return generate([
    require(art+"infantry.cjs"),
    require(art+"vehicles.cjs"),
    require(art+"machines.cjs"),
    require(art+"colony.cjs"),
    require(art+"forts.cjs"),
    require(art+"landmarks.cjs"),
    require(art+"debris.cjs"),
  ]);
}
if(require.main===module){
  const {files,data}=compile();
  const verify=process.argv.includes("--check");
  if(!verify)fs.mkdirSync(root,{recursive:true});
  for(const [name,bytes] of Object.entries(files)){
    const dest=path.join(root,name);
    if(fs.existsSync(dest)&&fs.readFileSync(dest).equals(bytes))continue;
    if(verify)throw Error("Stale artwork: "+name);
    fs.writeFileSync(dest,bytes);
  }
  console.log(Object.keys(data.clips).length+" clips, "+data.rects.length+" frames, "+data.sizes.map(s=>s.join("x")).join(", ")+", "+Object.values(files).reduce((sum,b)=>sum+b.length,0)+" bytes");
}
module.exports={generate,compile};
