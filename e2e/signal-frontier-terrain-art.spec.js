"use strict";
const {test,expect}=require("@playwright/test"),{PNG}=require("pngjs");
test.use({launchOptions:{args:["--enable-unsafe-swiftshader"]},viewport:{width:1280,height:800}});
async function capture(page){
 await page.addInitScript(()=>Object.defineProperty(window,"SignalGraphics",{configurable:true,set(value){
  const create=value.create;value.create=function(c){window.terrainTestView=create(c);const render=terrainTestView.render;terrainTestView.testFrames=0;
   terrainTestView.render=function(...args){this.testFrames++;return render.apply(this,args);};return terrainTestView;};
  Object.defineProperty(window,"SignalGraphics",{value,writable:true,configurable:true});
 }}));
}
for(const resume of [false,true]){
 test("3D prepares the "+(resume?"saved":"selected")+" operation on the home screen and reuses its textures",async({page})=>{
  await capture(page);
  if(resume){
   const E=require("../game-source/signal-frontier/src/engine");
   await page.addInitScript(save=>localStorage.setItem("signal-frontier-v1",JSON.stringify({save})),E.snapshot(E.make("frontier-10",{resources:2})));
  }
  const files=[];
  page.on("request",r=>{if(r.url().includes("/assets/terrain/"))files.push(new URL(r.url()).pathname.split("/").pop());});
  await page.goto("/games/signal-frontier/?renderer=babylon"+(resume?"":"&mission=east"));
  await page.waitForFunction(()=>window.terrainTestView?.terrainTextures.get("districts-east")?.state==="ready"&&terrainTestView.gpuMap?.terrain.art.cliff==="ready");
  expect(await page.evaluate(()=>SignalGame.mode())).toBe("menu");
  await page.evaluate(()=>{window.warmedArt=["districts-east","cliff"].map(id=>terrainTestView.terrainTextures.get(id).texture);});
  await page.locator(resume?"#continue":"#start-east").click();
  await page.waitForFunction(()=>terrainTestView.gpuMap?.id==="districts-east");
  expect(await page.evaluate(()=>warmedArt.every(t=>terrainTestView.materials.terrain.getActiveTextures().includes(t)))).toBe(true);
  expect(files.filter(f=>f==="districts-east.webp")).toHaveLength(1);
  expect(files.filter(f=>f==="cliff.webp")).toHaveLength(1);
  expect(files).not.toContain("districts.webp");
 });
}
for(const renderer of ["babylon","canvas"]){
 test(renderer+": expanded operation loads its complete deck without stretching the western atlas",async({page})=>{
  await capture(page);const requests=[],errors=[];
  page.on("request",r=>{if(r.url().includes("/assets/terrain/"))requests.push(new URL(r.url()).pathname);});
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto("/games/signal-frontier/?renderer="+renderer+"&mission=east");await page.waitForFunction(()=>window.SignalGame);
  await page.locator("#start-east").click();
  // The home preview can finish its own terrain while the console is loading.
  await page.waitForFunction(renderer=>SignalGame.mode()==="tactical"&&(renderer==="babylon"?
   terrainTestView.gpuMap?.id==="districts-east"&&terrainTestView.gpuMap.terrain.art.ground==="ready"&&terrainTestView.gpuMap.terrain.art.cliff==="ready":
   terrainTestView.mapId==="districts-east"&&SignalTerrainArt.peek("districts-east")&&SignalTerrainArt.peek("cliff")&&!terrainTestView.groundArtPending),renderer);
  const size=await page.evaluate(renderer=>{
   if(renderer==="babylon")return terrainTestView.materials.terrain.getActiveTextures().find(t=>t.url?.includes("/districts-east.webp")).getSize();
   const image=SignalTerrainArt.peek("districts-east");return {width:image.naturalWidth,height:image.naturalHeight};
  },renderer);
  expect(size).toEqual({width:3200,height:2048});
  expect(requests).toContain("/games/signal-frontier/assets/terrain/districts-east.webp");
  expect(requests).not.toContain("/games/signal-frontier/assets/terrain/districts.webp");
  expect(errors).toEqual([]);
 });
 test(renderer+": delayed materials update a stationary tactical pause and return to idle",async({page})=>{
  await capture(page);const errors=[];page.on("pageerror",e=>errors.push(e.message));
  let release;const gate=new Promise(r=>release=r),requests=[];
  await page.route(/\/assets\/(?:terrain\/[^?]+\.webp|landscape\/arc\.png)/,async route=>{requests.push(route.request().url());await gate;await route.continue();});
  // The held Image requests can block window.load if the menu starts drawing early.
  // Capture the fallback first, then require a full load after releasing the artwork.
  let initial,state;
  try {
   await page.goto("/games/signal-frontier/?renderer="+renderer,{waitUntil:"domcontentloaded"});
   await page.waitForFunction(()=>window.SignalGame);
   await page.locator("#start").click();await expect.poll(()=>page.evaluate(()=>SignalGame.mode())).toBe("tactical");
   await page.waitForFunction(()=>SignalGame.cameraSettled()&&!terrainTestView.memoryNeedsRefine);
   await expect.poll(()=>requests.some(url=>url.includes("/landscape/arc.png"))).toBe(true);
   initial=PNG.sync.read(await page.screenshot());
   state=await page.evaluate(()=>SignalGame.snapshot());
  } finally { release(); }
  await page.waitForLoadState("load");
  await page.waitForFunction(renderer=>renderer==="babylon"?
    terrainTestView.gpuMap?.terrain.art.ground==="ready"&&terrainTestView.gpuMap?.terrain.art.cliff==="ready":
    SignalTerrainArt.peek("districts-arc")&&SignalTerrainArt.peek("cliff")&&!terrainTestView.groundArtPending,renderer);
  await page.waitForFunction(()=>!terrainTestView.memoryNeedsRefine&&SignalGame.cameraSettled());
  const after=PNG.sync.read(await page.screenshot());let changed=0;
  for(let y=160;y<480;y++)for(let x=300;x<1100;x++){const i=(y*initial.width+x)*4;if(Math.abs(initial.data[i]-after.data[i])+Math.abs(initial.data[i+1]-after.data[i+1])>15)changed++;}
  expect(changed).toBeGreaterThan(5000);
  const frames=await page.evaluate(()=>terrainTestView.testFrames);await page.waitForTimeout(200);
  expect(await page.evaluate(()=>terrainTestView.testFrames)).toBe(frames);
  expect(await page.evaluate(()=>SignalGame.snapshot())).toEqual(state);
  // The animated home preview uses the older expedition map before deployment.
  expect(requests.length).toBeLessThanOrEqual(renderer==="babylon"?4:3);expect(errors).toEqual([]);
  if(renderer==="babylon"){
   const geometry=await page.evaluate(()=>{const mesh=terrainTestView.gpuMap.terrain.mesh,p=mesh.getVerticesData("position"),uv=mesh.getVerticesData("uv"),kind=mesh.getVerticesData("uv2"),world=SignalEngine.map("districts-arc");let error=0;
    for(let i=0;i<p.length/3;i++)if(kind[i*2]===0)error=Math.max(error,Math.abs(uv[i*2]-p[i*3]/world.W),Math.abs(uv[i*2+1]+p[i*3+2]/world.H));
    return {error,kinds:[...new Set(kind.filter((_,i)=>i%2===0))].sort(),draws:SignalGame.renderer().details.drawCalls,batches:SignalGame.renderer().details.activeBatches};});
   expect(geometry.error).toBeLessThan(.000001);expect(geometry.kinds).toEqual([0,1,2,3]);expect(geometry.draws).toBeLessThanOrEqual(geometry.batches*2+1);
  }
 });
 test(renderer+": missing artwork keeps the map usable without retrying every frame",async({page})=>{
  await capture(page);let requests=0;
  await page.route(/\/assets\/(?:terrain\/[^?]+\.webp|landscape\/arc\.png)/,route=>{requests++;return route.fulfill({status:404,body:"missing test asset"});});
  await page.goto("/games/signal-frontier/?renderer="+renderer);await page.waitForFunction(()=>window.SignalGame);
  await page.locator("#start").click();await page.waitForFunction(()=>SignalGame.cameraSettled()&&!terrainTestView.memoryNeedsRefine);
  expect(await page.evaluate(()=>SignalGame.renderer().active)).toBe(renderer);
  const screenshot=PNG.sync.read(await page.screenshot());let visible=0;
  for(let y=160;y<480;y++)for(let x=300;x<1100;x++){if(screenshot.data[(y*screenshot.width+x)*4+1]>40)visible++;}
  expect(visible).toBeGreaterThan(5000);
  const frames=await page.evaluate(()=>terrainTestView.testFrames),requested=requests;await page.waitForTimeout(200);
  expect(await page.evaluate(()=>terrainTestView.testFrames)).toBe(frames);expect(requests).toBe(requested);
  expect(requests).toBeLessThanOrEqual(renderer==="babylon"?4:3);
 });
}
