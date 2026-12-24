"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {PNG}=require("pngjs");
const E=require("../game-source/signal-frontier/src/engine.js");
const {rgb}=require("../game-source/signal-frontier/art/pen.cjs");
const {foot,gaits}=require("../game-source/signal-frontier/art/gaits.cjs");
const {readConfig,isPublishable}=require("../tools/build-site.js");
const config=readConfig(),root=path.resolve(__dirname,".."),prefix="games/signal-frontier/assets/sprites/";
const directory=path.join(root,"game-source/signal-frontier/src/assets/sprites");
const atlas=JSON.parse(fs.readFileSync(path.join(directory,"atlas.json")));
const {rects,sizes,clips}=atlas;
const expected=["atlas.json","deck.png","fascia.png",...sizes.map((_,i)=>"page-"+i+".png")].sort();
assert.deepEqual(fs.readdirSync(directory).sort(),expected);
assert.deepEqual(fs.readdirSync(path.join(root,prefix)).sort(),expected);
let bytes=0;
for(const name of expected){
  assert.ok(isPublishable(prefix+name,config),name+" must reach the built site");
  const source=fs.readFileSync(path.join(directory,name));
  assert.deepEqual(fs.readFileSync(path.join(root,prefix+name)),source,name+" must match the artwork build");
  if(process.env.ALMANION_TEST_SITE)
    assert.deepEqual(fs.readFileSync(path.join(process.env.ALMANION_TEST_SITE,prefix+name)),source,name+" on the assembled site");
  bytes+=source.length;
}
assert.ok(bytes<=2*1024*1024,"two MiB download budget for sprites, metadata and deck");
const groundPrefix="games/signal-frontier/assets/landscape/";
const groundDir=path.resolve(directory,"../landscape");
const plates={"arc.png":[1760,1984],"east.png":[1960,1344],"front.png":[3300,2976],"orbit.png":[768,768],"sites.png":[1120,640],"west.png":[1440,1536]};
let groundBytes=0;
assert.deepEqual(fs.readdirSync(groundDir).sort(),Object.keys(plates));
assert.deepEqual(fs.readdirSync(path.join(root,groundPrefix)).sort(),Object.keys(plates));
for(const [name,size] of Object.entries(plates)){
  const file=groundPrefix+name,source=fs.readFileSync(path.join(groundDir,name));
  assert.ok(isPublishable(file,config),file);
  assert.ok(source.equals(fs.readFileSync(path.join(root,file))),"outdated landscape "+file);
  if(process.env.ALMANION_TEST_SITE)
    assert.ok(source.equals(fs.readFileSync(path.join(process.env.ALMANION_TEST_SITE,file))),"missing or stale on site "+file);
  const {width,height}=PNG.sync.read(source);
  assert.deepEqual([width,height],size);
  if(name==="front.png"){
    assert.ok(Math.max(width,height)<=4096,"folded long front fits a mobile texture");
    assert.ok(source.length<1.5*1024*1024,"separately loaded long front");
    continue;
  }
  assert.ok(Math.max(width,height)<=2048);
  // The legacy plate replaces the arc on a continued v11/v13 operation.
  if(name==="west.png")assert.ok(source.length<512*1024,"legacy surface download");
  else groundBytes+=source.length;
}
assert.ok(groundBytes<=1024*1024,"one MiB download budget across both regions and sky");
const {gunRecoil}=require("../game-source/signal-frontier/src/unit-models.js");
const recoil=Array.from({length:101},(_,i)=>gunRecoil((100-i)/1000));
assert.equal(recoil[0],0);
assert.equal(recoil.at(-1),0);
assert.equal(Math.max(...recoil),1.4);
assert.ok(recoil.every((d,i)=>!i||(i<=18?d>=recoil[i-1]:d<=recoil[i-1])),"single eased impulse");
assert.ok(sizes.length<=3,"at most three draw batches plus shadows");
const palette=new Set(rgb),seen=new Set();
let textureBytes=0;
for(const [page,[w,h]] of sizes.entries()){
  const png=PNG.sync.read(fs.readFileSync(path.join(directory,"page-"+page+".png")));
  assert.deepEqual([png.width,png.height],[w,h]);
  assert.ok(w<=2048&&h<=2048);
  for(let x=w,y=h;;x=Math.max(1,x>>1),y=Math.max(1,y>>1)){
    textureBytes+=x*y*4;if(x===1&&y===1)break;
  }
  const occupied=new Uint8Array(w*h);
  for(const [id,r] of rects.entries()){
    if(r[0]!==page)continue;
    const [,x,y,width,height]=r;
    assert.ok(r.every(Number.isInteger)&&[7,9].includes(r.length));
    assert.ok(width>0&&height>0&&x>=2&&y>=2&&x+width<=w-2&&y+height<=h-2,id+" out of bounds");
    let ink=0;
    for(let j=y-2;j<y+height+2;j++)for(let i=x-2;i<x+width+2;i++){
      const n=j*w+i;
      if(occupied[n])assert.fail("overlapping UVs "+id);
      occupied[n]=1;
      const colour=png.data.readUInt32BE(n*4);
      if(!colour)continue;
      if(i<x||j<y||i>=x+width||j>=y+height)assert.fail("nonempty gutter "+id);
      if((colour&255)!==255||!palette.has(colour>>>8))assert.fail("off-palette pixel "+id);
      ink++;
    }
    assert.ok(ink,"empty sprite "+id);
  }
}
assert.ok(textureBytes<=64*1024*1024,"bounded RGBA allocation with mip levels");
// The atlas and distance tracker must agree. Verify the stationary contact
// and continuity of both the position and velocity at heel strike/toe-off.
assert.deepEqual(Object.keys(atlas.strides),Object.keys(gaits));
for(const [kind,[length,duty]] of Object.entries(gaits)){
  assert.deepEqual(atlas.strides[kind],[length,duty]);
  assert.ok(length>0&&duty>0&&duty<1);
  const ground=foot(kind,0).position;
  for(let i=0;i<80;i++){
    const t=duty*i/80,p=foot(kind,t);
    assert.ok(p.grounded&&p.lift===0);
    assert.ok(Math.abs(p.position+t*length-ground)<1e-8,kind+" planted foot");
  }
  assert.ok(foot(kind,(1+duty)/2).lift>5,kind+" toe clearance");
  const delta=1e-6;
  for(const x of [0,duty,1]){
    const p=foot(kind,x),a=foot(kind,x-delta),b=foot(kind,x+delta);
    for(const key of ["position","lift"]){
      assert.ok(Math.abs(p[key]-a[key])<.001&&Math.abs(p[key]-b[key])<.001,kind+" contact position");
      assert.ok(Math.abs(2*p[key]-a[key]-b[key])/delta<.002,kind+" contact velocity");
    }
  }
}
for(const [key,[count,dirs,density,ids]] of Object.entries(clips)){
  assert.ok(Number.isInteger(count)&&count>0&&[1,9,17,-4].includes(dirs)&&density>0,key);
  assert.equal(ids.length,count*Math.abs(dirs),key+" complete bearings");
  for(const index of ids){
    assert.ok(rects[index]&&sizes[rects[index][0]],key+" valid UVs");seen.add(index);
    if(/^(?:hero|rifle|shield|medic|grenadier|warden|sentinel|rocket)\.fire$|\.turret$|^(guard|defense|lance|battery)$/.test(key))
      assert.equal(rects[index].length,9,key+" has a muzzle");
  }
}
assert.equal(seen.size,rects.length,"no orphaned frames");
for(const [kind,def] of Object.entries(E.C)){
  const keys=Object.keys(clips).filter(k=>k.startsWith(kind+"."));
  assert.ok(keys.length>=2,kind+" art");
  assert.ok(keys.some(key=>clips[key][0]>1&&new Set(clips[key][3].slice(0,clips[key][0])).size>1),kind+" animation");
  if(def.speed)assert.ok(["walk","chassis","stride"].some(k=>clips[kind+"."+k]?.[1]>=9),kind+" directional movement");
  if(!["carrier","archive-gate"].includes(kind))assert.ok(clips[kind+".wreck"],kind+" wreck");
}
for(const key of ["hero.dash","hero.link","hero.reload","shield.plate","grenadier.reload","medic.heal",
  "armored.left","armored.right","scout.idle","drone.weld","drone.gather","drone.matter","drone.alloy",
  "runner.aim","flamer.vent","bomber.aim","mortar.charge","artillery.charge","citadel.shield","citadel.open",
  "south.body","south.wreck","site.crane","bunker.scan","port.launcher","foundry.active","outpost.care",
  "condenser.active","relay.online","watch.online","console.online","dock.progress","cache.body",
  "pod.body","pod.lamp","pod.empty","array.receive","array.link","ring.-1.repair","ring.1.idle"])
  assert.ok(clips[key],key);
for(const kind of Object.keys(E.construction.shapes))assert.equal(clips[kind+".body"][1],-4);
// Count distinct crops per bearing, not just entries in the timeline.
// In particular a pair of tall poses must not replace a full turn of a rotor.
for(const [key,min] of Object.entries({
  "base.idle":32,"base.active":32,"barracks.active":10,"outpost.active":9,
  "outpost.fan":10,"outpost.care":8,"arsenal.active":16,"logistics.idle":5,
  "condenser.front":28,"condenser.back":28,"condenser.active":22,
  "condenser.mote":6,"condenser.stream":12,"condenser.coil":5,
  "bunker.scan":24,"bunker.occupied":24,"foundry.active":5,"foundry.torch":10,
  "foundry.carriage":5,"site.clamp":5,"jammer.spin":28,"roof.impeller":16,
  "citadel.shield":20,"citadel.open":8,"bastion.alarm":5,"south.alarm":9,
  "turret.sensor":12,"power-node.coil":16,"archive-depot.read":6,
})){
  const [n,d,,ids]=clips[key];
  for(let i=0;i<Math.abs(d);i++)
    assert.ok(new Set(ids.slice(n*i,n*(i+1))).size>=min,key+" bearing "+i);
}
assert.equal(clips["condenser.front"][0],clips["condenser.back"][0]);
console.log("PASS Tactical Pixel · "+Object.keys(E.C).length+" types, "+rects.length+" frames, "+sizes.length+" pages, "+bytes+" bytes");
console.log("PASS landscape · "+groundBytes+" bytes for both plates and orbit");
