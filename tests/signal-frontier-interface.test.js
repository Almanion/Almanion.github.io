"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {PNG} = require("pngjs");
const art = require("../game-source/signal-frontier/art/interface.cjs");
const {readConfig,isPublishable} = require("../tools/build-site.js");
const root = path.resolve(__dirname,"..");
const src = path.join(root,"game-source/signal-frontier/src");
const css = fs.readFileSync(path.join(src,"style.css"),"utf8");

function publishedAsset(asset) {
  const relative = "games/signal-frontier/assets/" + asset;
  assert.ok(isPublishable(relative,readConfig()),relative);
  const bytes = fs.readFileSync(path.join(src,"assets",asset));
  for (const dir of [root,process.env.ALMANION_TEST_SITE].filter(Boolean))
    assert.ok(bytes.equals(fs.readFileSync(path.join(dir,relative))),relative);
  return bytes;
}

const files = art.build();
assert.equal(art.glyphs.length,32);
assert.equal(new Set(art.glyphs).size,32);
for (const [name,bytes] of Object.entries(files)) {
  assert.ok(bytes.equals(publishedAsset("interface/"+name)),"rebuild "+name);
  assert.ok(bytes.length<12000,name+" must be small enough to load on the menu");
  const {width,height,data}=PNG.sync.read(bytes);
  const commands = name==="commands.png",cell=commands?32:96,rows=commands?32:48;
  assert.deepEqual([width,height],commands?[256,128]:[96,144]);
  const unique=new Set();
  for(let y=0;y<height;y+=rows) for(let x=0;x<width;x+=cell) {
    const colours=new Set(),values=[];
    for(let j=0;j<rows;j++) for(let i=0;i<cell;i++) {
      const px=data.readUInt32BE(((y+j)*width+x+i)*4);
      if(px&255) colours.add(px);
      values.push(px);
    }
    const ink=values.filter(px=>px&255).length;
    assert.ok(colours.size>=4 && ink>=cell*rows/5,"empty symbol at "+x+","+y);
    if(commands) assert.ok(ink<cell*rows*.85,"missing transparent margins at "+x+","+y);
    else assert.equal(ink,cell*rows,"operation scene must cover the whole card");
    unique.add(values.join(","));
    if(commands){
      const key=art.glyphs[y/rows*8+x/cell];
      const rule=css.match(new RegExp('\\[data-glyph="'+key+'"\\] \\{ --gx:([0-9.]+)%; --gy:([0-9.]+)%;'));
      assert.ok(rule,key+" must be mapped in style.css");
      assert.deepEqual([Math.round(+rule[1]*(width-cell)/100),Math.round(+rule[2]*(height-rows)/100)],[x,y],key);
    }
  }
  assert.equal(unique.size,commands?32:3,"visually distinct tiles");
}
for(const name of ["orbit.webp","orbit-compact.webp"]){
  const bytes=publishedAsset("menu/tactical/"+name);
  assert.equal(bytes.toString("ascii",8,12),"WEBP");
  assert.ok(bytes.length<(name.includes("compact")?140000:270000));
}
console.log("PASS interface · 32 pixel symbols, three operation previews and both menu crops");
