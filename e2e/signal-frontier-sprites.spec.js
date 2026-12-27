"use strict";
const {test,expect}=require("@playwright/test");
const path=require("node:path");
const route="/games/signal-frontier/?renderer=pixel";
test.use({launchOptions:{args:["--enable-unsafe-swiftshader"]}});

async function capture(page){
  const errors=[];
  page.on("pageerror",error=>errors.push(String(error)));
  page.on("console",message=>{if(message.type()==="error")errors.push(message.text());});
  await page.addInitScript(()=>Object.defineProperty(window,"SignalGraphics",{configurable:true,set(value){
    const create=value.create;
    value.create=function(canvas){return window.pixelView=create(canvas);};
    Object.defineProperty(window,"SignalGraphics",{value,configurable:true});
  }}));
  return errors;
}
async function start(page,east=false){
  await page.goto(route+(east?"&mission=east":""));
  await page.waitForFunction(()=>window.SignalGame);
  expect(await page.evaluate(()=>SignalGame.renderer().active)).toBe("pixel");
  await page.locator(east?"#start-east":"#start").click();
  await page.waitForFunction(()=>SignalGame.cameraSettled()&&!pixelView.memoryNeedsRefine&&
    pixelView.gpuMap?.terrain.art.ground==="ready"&&pixelView.gpuMap?.terrain.art.cliff==="ready");
}

test("cold tactical landing draws terrain and sprites without a gesture, then rests",async({page})=>{
  const errors=await capture(page);
  await page.setViewportSize({width:844,height:390});
  await page.emulateMedia({reducedMotion:"reduce"});
  // Enter before the menu has had any animation frames to warm up WebGL.
  await page.clock.install({time:new Date("2031-02-01T10:00:00Z")});
  await page.clock.pauseAt(new Date("2031-02-01T10:00:01Z"));
  await page.goto(route);
  await page.locator("#start").click();
  await page.locator("#hud").waitFor();
  await page.clock.runFor(250);
  await page.waitForFunction(()=>pixelView.gpuMap?.terrain.art.ground==="ready",null,{polling:50});
  await page.clock.runFor(700);
  const scene=()=>page.evaluate(()=>({
    calls:pixelView.lastDrawCalls,pending:pixelView.memoryNeedsRefine,
    settled:SignalGame.cameraSettled(),frames:pixelView.scene.getFrameId(),time:SignalGame.snapshot().t,
  }));
  const drawn=await scene();
  expect(drawn).toMatchObject({pending:false,settled:true,time:0});
  expect(drawn.calls).toBeGreaterThan(1);
  await page.clock.runFor(1000);
  expect(await scene()).toEqual(drawn);
  expect(errors).toEqual([]);
});

test("all sprite assets come from the built site and switching renderers retains a save",async({page})=>{
  const errors=await capture(page),images=[];
  page.on("response",response=>{
    const url=new URL(response.url());
    if(url.pathname.includes("/assets/sprites/")&&response.ok())images.push(url.pathname.split("/").pop());
  });
  await start(page,true);
  expect([...new Set(images)].sort()).toEqual(["atlas.json","deck.png","fascia.png","page-0.png","page-1.png","page-2.png"]);
  const result=await page.evaluate(()=>{
    const s=SignalGame.snapshot(),d=SignalGame.renderer().details;
    localStorage.setItem("signal-frontier-v1",JSON.stringify({save:s,settings:{volume:0,reduced:true}}));
    return {s,d};
  });
  expect(result.s.east).toBeTruthy();expect(result.d.backend).toBe("WebGL 2");
  expect(result.d.sprites.pages).toBe(3);expect(result.d.sprites.cards).toBeGreaterThan(result.d.units);
  expect(result.d.drawCalls).toBeLessThanOrEqual(7);expect(result.d.assemblies).toBe(0);
  expect(result.d.sprites.textureBytes).toBeLessThanOrEqual(64*1024*1024);
  await page.goto(route+"&mission=east");
  await page.locator('#home [data-open="settings"]').click();
  await expect(page.locator('a[data-renderer="pixel"]')).toHaveAttribute("aria-current","page");
  await page.locator('a[data-renderer="canvas"]').click();
  await page.waitForFunction(()=>window.SignalGame?.renderer().active==="canvas");
  await page.locator('a[data-renderer="pixel"]').click();
  await page.waitForFunction(()=>window.SignalGame?.renderer().active==="pixel");
  await expect(page).toHaveURL(/mission=east/);
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem("signal-frontier-v1")).save)).toEqual(result.s);
  await page.locator("#settings-back").click();await page.locator("#continue").click();
  // Continue resumes live combat. A fresh start instead opens the tactical deck.
  await page.waitForFunction(()=>SignalGame.mode()==="playing"&&pixelView.gpuMap?.id==="districts-east");
  await page.keyboard.press("Tab");
  await page.waitForFunction(()=>SignalGame.mode()==="tactical");
  expect(errors).toEqual([]);
});

test("a missing sprite page falls back cleanly and the classic route never requests an atlas",async({page})=>{
  let requests=0;
  await page.route("**/assets/sprites/**",r=>{
    requests++;
    return r.request().url().includes("page-1.png")?r.fulfill({status:404,body:"missing"}):r.continue();
  });
  await page.goto(route);
  await page.waitForFunction(()=>window.SignalGame);
  expect(await page.evaluate(()=>SignalGame.renderer().active)).toBe("canvas");
  await expect(page.locator("#renderer-loading")).toContainText("обычная версия");
  await expect(page.locator('a[data-renderer="canvas"]')).toHaveAttribute("aria-current","page");
  await expect(page.locator("#world3d")).toHaveCount(0);
  await page.locator("#start").click();await expect(page.locator("#command-dock")).toBeVisible();
  expect(requests).toBeGreaterThan(0);requests=0;
  await page.goto("/games/signal-frontier/?renderer=canvas");
  await page.waitForFunction(()=>window.SignalGame);expect(requests).toBe(0);
});

test("a stale movement atlas is rejected before the first step and keeps the mission playable",async({page})=>{
  const errors=[];
  page.on("pageerror",error=>errors.push(String(error)));
  await page.route("**/assets/sprites/atlas.json*",async r=>{
    const response=await r.fetch(),data=await response.json();
    delete data.strides;
    await r.fulfill({response,json:data});
  });
  await page.goto(route);
  await page.waitForFunction(()=>window.SignalGame);
  expect(await page.evaluate(()=>SignalGame.renderer().active)).toBe("canvas");
  await expect(page.locator("#world3d")).toHaveCount(0);
  await page.locator("#start").click();
  await expect(page.locator("#command-dock")).toBeVisible();
  expect(errors).toEqual([]);
});

test("either face reveals the entire bridge barrier, not the road behind it",async({page})=>{
  const errors=await capture(page);await start(page);
  const {before,west,past,east,open}=await page.evaluate(()=>{
    const v=pixelView,E=SignalEngine,A=E.arc,s=E.restore(SignalGame.snapshot());
    const h=E.hero(s),start={x:h.x,y:h.y},barrier={x:A.gate.x+A.gate.w/2,y:A.gate.y+A.gate.h/2};
    const ui={mode:"tactical",reduced:true,selectionIds:[],mapArea:{x:0,y:0,right:v.width,bottom:v.height}};
    const batch=v.models.batch,paint=batch.paint;
    let faces=[];
    batch.paint=function(key,...args){
      if(key==="archive-gate.body")faces.push(Math.sign(this.card[12]));
      return paint.call(this,key,...args);
    };
    v.reset(s);
    function probe(p){
      Object.assign(h,p);E.refreshRecon(s);faces=[];
      v.tactical={x:barrier.x,y:barrier.y-75,overview:false,zoom:.9};
      Object.assign(v.camera,{x:v.tactical.x,y:v.tactical.y,scale:v.tactical.zoom});
      v.render(s,ui,0);
      const {world,width,height}=v.gpuMap;
      const at=x=>Array.from(v.maskContext.getImageData(Math.floor(x*width/world.W),Math.floor(barrier.y*height/world.H),1,1).data.slice(0,2));
      return {faces,mask:at(barrier.x),left:at(barrier.x-62),right:at(barrier.x+62),seen:E.visible(s,0,barrier)};
    }
    const before=probe(start),west=probe({x:3500,y:2200}),past=probe(start),east=probe({x:3680,y:2200});
    for(const tower of s.units)
      if(tower.kind==="turret"&&A.locks.some(p=>p.x===tower.x&&p.y===tower.y))tower.hp=0;
    E.step(s);
    const open=probe({x:3680,y:2200});
    batch.paint=paint;
    return {before,west,past,east,open};
  });
  expect(before.faces).toEqual([]);expect(before.mask).toEqual([0,0]);
  for(const side of [west,east]){
    expect(side.faces).toEqual([1,1]);expect(side.mask).toEqual([255,255]);
    expect(side.seen).toBe(false); // The wall still blocks simulated LOS.
  }
  expect(west.right).toEqual([0,0]);expect(east.left[1]).toBe(0);
  expect(past.faces).toEqual([-1,-1]);expect(past.mask).toEqual([255,0]);
  expect(open.faces).toEqual([]);expect(open.mask).toEqual([255,255]);
  expect(open.seen).toBe(true);
  expect(errors).toEqual([]);
});

test("stationary pans do not upload poses again, and growing the batch preserves GPU data",async({page})=>{
  const errors=await capture(page);await start(page);
  const check=await page.evaluate(()=>{
    const v=pixelView,s=SignalEngine.restore(SignalGame.snapshot()),ui={mode:"tactical",reduced:true,selectionIds:[]};
    const saved=JSON.stringify(SignalEngine.snapshot(s));
    v.reset(s);v.render(s,ui,0);v.render(s,ui,0);
    const uploads=[];
    for(let i=0;i<5;i++){
      v.tactical.x+=1;v.camera.x+=1;v.render(s,ui,0);uploads.push(v.diagnostics().sprites.uploadBytes);
    }
    const batch=v.models.batch,gl=v.engine._gl,previous=gl.getParameter(gl.ARRAY_BUFFER_BINDING);
    const probes=[];let mismatch=0;
    for(const n of [337,337,11,337,0,9]){
      batch.begin();
      for(let i=0;i<n;i++){
        batch.origin({x:i*3.1,y:200},72,15,1,0);
        batch.paint("hero.idle",.01,n===11?.33:0);
      }
      batch.commit();
      probes.push(batch.uploadBytes);
      for(const page of batch.pages)for(const mesh of page.nodes){
        if(!page.count)continue;
        const buffer=mesh.getVertexBuffer("world0").getBuffer().underlyingResource;
        gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
        const data=new Float32Array(page.count*16);
        gl.getBufferSubData(gl.ARRAY_BUFFER,0,data);
        for(let i=0;i<data.length;i++)if(data[i]!==page.data[i])mismatch++;
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER,previous);
    v.render(s,ui,0);
    return {uploads,probes,mismatch,error:gl.getError(),stable:saved===JSON.stringify(SignalEngine.snapshot(s))};
  });
  expect(check.uploads).toEqual([0,0,0,0,0]);expect(check.probes[0]).toBeGreaterThan(0);
  expect(check.probes[1]).toBe(0);expect(check.probes[4]).toBe(0);
  expect(check.mismatch).toBe(0);expect(check.error).toBe(0);expect(check.stable).toBeTruthy();expect(errors).toEqual([]);
});

test("WebGL context restoration reuses the operation and rebuilds all sprite textures",async({page})=>{
  const errors=await capture(page);await start(page);
  await page.keyboard.press("Tab");await page.waitForFunction(()=>SignalGame.snapshot().t>.05);
  await page.evaluate(()=>{
    window.lost=pixelView.engine._gl.getExtension("WEBGL_lose_context");lost.loseContext();
  });
  await page.waitForFunction(()=>SignalGame.mode()==="paused");
  const save=await page.evaluate(()=>SignalGame.snapshot());
  await page.evaluate(()=>lost.restoreContext());
  await page.waitForFunction(()=>!SignalGame.renderer().details.lost);
  expect(await page.evaluate(()=>SignalGame.snapshot())).toEqual(save);
  await page.locator("#resume").click();
  await page.waitForFunction(t=>SignalGame.snapshot().t>t+.1&&!pixelView.memoryNeedsRefine,save.t);
  expect(await page.evaluate(()=>pixelView.models.batch.pages.every(p=>p.nodes[0].material.getActiveTextures().every(t=>t.isReady())))).toBeTruthy();
  expect(await page.evaluate(()=>SignalGame.renderer().details.sprites.cards)).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

async function gallery(page){
  const files=new Set(["BABYLON_MODELS.html","babylon-models.js","pixel-preview.js","BABYLON_ART_REFERENCES.json"]);
  await page.route("**/game-source/signal-frontier/design/**",r=>{
    const file=new URL(r.request().url()).pathname.split("/design/")[1];
    return files.has(file)?r.fulfill({path:path.resolve("game-source/signal-frontier/design",file)}):r.continue();
  });
  await page.goto("/game-source/signal-frontier/design/BABYLON_MODELS.html?renderer=pixel");
  await page.waitForFunction(()=>window.SignalModelGallery&&!SignalModelGallery.view().memoryNeedsRefine);
  await page.evaluate(()=>{window.g=SignalModelGallery;g.pause();});
}
test("every playable sprite, both bastions and the archive render in the live gallery",async({page})=>{
  test.setTimeout(90000);
  const errors=await capture(page);await page.setViewportSize({width:700,height:494});await gallery(page);
  const result=await page.evaluate(async()=>{
    const models=[...document.querySelectorAll("#model option")].map(o=>o.value);
    const v=g.view(),batch=v.models.batch,empty=[],still=[],extra=[],signatures=new Set();
    function key(){
      return JSON.stringify(batch.pages.map(p=>Array.from(p.data.subarray(0,p.count*16))));
    }
    for(const kind of models){
      g.choose(kind);g.state("idle",true);
      await v.scene.whenReadyAsync();g.advance(.1);
      if(!batch.cards)empty.push(kind);
      signatures.add(key());
      const states=Array.from(document.querySelectorAll("#state option"),o=>o.value);
      const action=["work","train","occupied","heal","fire","walk","idle"].find(k=>states.includes(k));
      // Catch the first flash as well as a non-integral step of the tread cycle.
      g.state(action);g.advance(.025);const start=key();
      g.advance(.17);const middle=key();g.advance(.223);
      if(start===middle&&start===key())still.push(kind);
      if(states.includes("memory")){
        g.state("memory",true);const before=key();g.advance(2);
        if(before!==key())extra.push(kind);
      }
    }
    return {count:models.length,expected:Object.keys(SignalEngine.C).length+1,unique:signatures.size,
      empty,still,extra,saved:localStorage.getItem("signal-frontier-v1")};
  });
  expect(result.count).toBe(result.expected);expect(result.unique).toBe(result.count);
  expect(result.empty).toEqual([]);expect(result.still).toEqual([]);expect(result.extra).toEqual([]);
  expect(result.saved).toBeNull();expect(errors).toEqual([]);
});

test("actions use the actual bearing, hand, vehicle and bunker sockets and honour reduced motion",async({page})=>{
  const errors=await capture(page);await page.setViewportSize({width:760,height:480});await gallery(page);
  const results=await page.evaluate(()=>{
    const view=g.view(),m=view.models,b=m.batch,E=SignalEngine;
    const s=E.make("frontier-9",{resources:2}),u=E.hero(s),calls=[];
    const paint=b.paint.bind(b);
    b.paint=(...args)=>{calls.push(args);return paint(...args);};
    const sprite=(kind,props={},reduced=false)=>{
      calls.length=0;s.t+=.125;
      const unit={...u,id:560+Object.keys(E.C).indexOf(kind),kind,hp:E.C[kind].hp,angle:.22,...props};
      m.beginFrame(s);m.draw(unit,s,{reduced});return [...calls];
    };
    const armored=sprite("armored",{angle:-1,drive:{heading:1.55,speed:45},flash:.1});
    const healing=sprite("medic",{flash:.24});
    const shield=sprite("shield",{guard:{angle:.5,lift:1,pulse:.15}});
    const muted=sprite("shield",{guard:{angle:.5,lift:1,pulse:.15},flash:.08},true);
    const miner=sprite("drone",{cargo:4,cargoType:"matter"});
    const fire=sprite("flamer",{combat:{angle:-.5,mode:"fire",time:.3,total:1.2}});
    const construction={turn:1,footprint:[3,3]};
    const bunkerId=560+Object.keys(E.C).indexOf("bunker");
    view.garrisonActivity.set(bunkerId,[{kind:"rifle",care:{inside:true,slot:3},angle:.9,flash:.1}]);
    const bunker=sprite("bunker",{construction}),port=E.support.port({...u,construction},3);
    const gun=bunker.find(a=>a[0]==="port.gun");
    const gunOffset=[port.x-u.x,(port.y-u.y-port.mountHeight)*.73];
    const expected=JSON.stringify(E.snapshot(s));
    const drill=sprite("foundry",{jobs:[{action:"armored",duration:10,remaining:4}],construction:{turn:2,footprint:[4,3]}});
    s.t-=.125;
    return {armored,healing,shield,muted,miner,fire,gun,gunOffset,drill,
      unchanged:expected===JSON.stringify(E.snapshot(s))};
  });
  expect(results.armored.map(a=>a[0])).toEqual(["armored.chassis","armored.turret","fx.ion"]);
  expect(results.armored[0][1]).toBe(1.55);expect(results.armored[1][1]).toBe(-1);
  expect(results.healing.map(a=>a[0])).toContain("fx.heal");
  expect(results.shield.map(a=>a[0])).toContain("fx.block");
  expect(results.muted.map(a=>a[0])).toEqual(["shield.stance","shield.idle","shield.plate"]);
  expect(results.miner.map(a=>a[0])).toContain("drone.matter");
  expect(results.fire.map(a=>a[0])).toEqual(["flamer.fire","fx.flame"]);
  expect(results.gun.slice(5,7)).toEqual(results.gunOffset);
  expect(results.drill.map(a=>a[0])).toEqual(["foundry.body","foundry.active","armored.chassis","foundry.bridge","foundry.carriage","foundry.torch"]);
  expect(results.drill[1].slice(1,3)).toEqual([-Math.PI,.6]);
  expect(results.unchanged).toBeTruthy();expect(errors).toEqual([]);
});

test("small touch screens can inspect poses and rotate a building without clipping the controls",async({browser})=>{
  const page=await browser.newPage({viewport:{width:320,height:568},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  try{
    await gallery(page);
    await page.selectOption("#model","foundry");
    await page.selectOption("#state","train");
    await page.selectOption("#speed","0.5");
    await expect(page.locator("#angle")).toHaveAttribute("step","90");
    await page.evaluate(()=>g.angle(67));
    await expect(page.locator("#angle")).toHaveValue("90");
    await page.selectOption("#state","howitzer");
    expect(await page.evaluate(()=>g.snapshot().units[0].jobs[0].action)).toBe("artillery");
    for(const [width,height] of [[320,568],[568,320],[844,390],[390,844]]){
      await page.setViewportSize({width,height});await page.waitForFunction(w=>g.view().width===w,width);
      const checked=await page.evaluate(()=>{
        const stage=document.querySelector("#stage").getBoundingClientRect();
        const controls=[...document.querySelectorAll("button,select,a,input")].map(n=>n.getBoundingClientRect());
        return {height:stage.height,inside:controls.every(q=>q.left>=0&&q.right<=innerWidth+.01&&q.top>=0&&q.bottom<=innerHeight+.01&&
          (q.bottom<=stage.top||q.top>=stage.bottom))};
      });
      expect(checked.inside).toBeTruthy();expect(checked.height).toBeGreaterThan(145);
    }
    await page.tap("#next");await expect(page.locator("#model")).toHaveValue("outpost");
    await page.evaluate(()=>{location.hash="condenser";});
    await expect(page.locator("#model")).toHaveValue("condenser");
    await expect(page.locator("#stage-label")).toHaveText("Добыча материи");
    await page.selectOption("#model","hero");
    await expect(page.locator("#angle")).toHaveAttribute("step","1");
  }finally{await page.close();}
});

test("workshop motion follows mining, real queue progress, building orientation and reduced motion",async({page})=>{
  const errors=await capture(page);await page.setViewportSize({width:720,height:540});await gallery(page);
  const result=await page.evaluate(()=>{
    const v=g.view(),m=v.models,b=m.batch,E=SignalEngine;
    const s=E.make("frontier-9",{resources:2,arc:true}),calls=[],paint=b.paint.bind(b);
    b.paint=(...args)=>{calls.push(args);return paint(...args);};
    const structure=(kind,id)=>({...E.living(s,"base"),kind,id,hp:E.C[kind].hp,defense:false,build:0,jobs:[],
      construction:{turn:0,footprint:[...E.construction.shapes[kind]]}});
    const coil=structure("condenser",930),mill=structure("foundry",931),pods=structure("barracks",932);
    const worker=s.units.find(u=>u.kind==="drone");
    worker.node=coil.id;worker.work="idle";worker.cargo=0;
    let seed=1;
    function frame(u,dt=1/60,reduced=false,memory=false){
      calls.length=0;s.t=seed+=dt;
      m.beginFrame(s);m.draw(u,s,{reduced},memory);
      return calls.slice();
    }
    const names=q=>q.map(r=>r[0]);
    const old=names(frame(coil));
    worker.work="gather";
    for(let i=0;i<32;i++)frame(coil);
    const live=frame(coil),comparison=JSON.stringify(live)===JSON.stringify(frame(coil,0));
    const poses=new Set();
    for(let i=0;i<60;i++){
      const data=frame(coil);
      poses.add(JSON.stringify(data.find(q=>q[0]==="condenser.active").slice(2,7)));
    }
    const reduced=JSON.stringify(frame(coil,.1,true))===JSON.stringify(frame(coil,.81,true));
    const memory=names(frame(coil,1/60,false,true));
    worker.work="idle";
    for(let i=0;i<50;i++)frame(coil);
    const cooled=names(frame(coil));
    const job={action:"armored",remaining:6,duration:12};
    mill.jobs=[job];
    const held=JSON.stringify(frame(mill))===JSON.stringify(frame(mill,.3));
    const weld=frame(mill),deck=weld.find(c=>c[0]==="foundry.active")[2];
    job.remaining=.12;
    const release=frame(mill);
    const assemblies=[];
    for(const action of ["armored","artillery"]){
      for(let turn=0;turn<4;turn++){
        mill.construction.turn=turn;job.action=action;
        const parts=progress=>{
          job.remaining=job.duration*(1-progress);
          const parts=frame(mill),hull=parts.find(c=>c[0]===action+".chassis"),
            gun=parts.find(c=>c[0]===action+".turret");
          return {hull:hull?.[1],gun:gun?.[1],hidden:parts.length-b.cards,
            offset:gun&&Math.hypot(gun[5]-hull[5],gun[6]-hull[6])};
        };
        assemblies.push({turn,empty:parts(.25),welding:parts(.5),hoisting:parts(.68),check:parts(.91),ready:parts(.93),released:parts(1)});
      }
    }
    mill.construction.turn=0;
    const maintenance=["repair","armor"].map(action=>{
      Object.assign(job,{action,remaining:.02});
      const parts=frame(mill);
      return {gate:parts.find(c=>c[0]==="foundry.door")[2],hull:parts.some(c=>c[0].endsWith(".chassis"))};
    });
    pods.jobs=[{action:"rifle",remaining:2,duration:8}];
    const pivots=[];
    for(let turn=0;turn<4;turn++){
      pods.construction.turn=turn;
      const berths=frame(pods).filter(c=>c[0]==="barracks.active");
      pivots.push({count:new Set(berths.map(c=>c[2])).size,x:Math.round(berths[2][5]-berths[0][5]),
        y:Math.round((berths[2][6]-berths[0][6])/.73)});
    }
    return {old,live:names(live),comparison,poses:poses.size,reduced,memory,cooled,held,deck,pivots,assemblies,maintenance,
      torch:names(weld).includes("foundry.torch"),open:release.find(c=>c[0]==="foundry.door")[2],
      completed:release.find(c=>c[0]==="foundry.active")[2]};
  });
  expect(result.old).toContain("condenser.idle");
  expect(result.live).toEqual(expect.arrayContaining(["condenser.back","condenser.active","condenser.stream","condenser.front","condenser.mote"]));
  expect(result.live.indexOf("condenser.back")).toBeLessThan(result.live.indexOf("condenser.active"));
  expect(result.live.indexOf("condenser.front")).toBeGreaterThan(result.live.indexOf("condenser.active"));
  expect(result.poses).toBeGreaterThan(45);
  expect(result.comparison&&result.reduced&&result.held).toBe(true);
  expect(result.memory).toEqual(result.old);
  expect(result.cooled).toEqual(result.old);
  expect(result.deck).toBe(.5);expect(result.completed).toBeCloseTo(.99);
  expect(result.open).toBeGreaterThan(.8);expect(result.torch).toBe(true);
  expect(result.maintenance).toEqual([{gate:0,hull:false},{gate:0,hull:false}]);
  expect(result.assemblies).toHaveLength(8);
  for(const {turn,empty,welding,hoisting,check,ready,released} of result.assemblies){
    const forward=(1-turn)*Math.PI/2;
    expect(empty.hull).toBeUndefined();expect(welding.hull).toBeCloseTo(forward);
    expect(welding.gun).toBeUndefined();expect(hoisting.offset).toBeGreaterThan(8);
    expect(check.gun).not.toBeCloseTo(forward);expect(check.offset).toBeCloseTo(0);
    expect(ready.gun).toBeCloseTo(forward);expect(ready.hull).toBeCloseTo(forward);
    expect(ready.offset).toBeCloseTo(0);
    expect(ready.hidden).toBe(0);expect(released.hidden).toBe(2);
  }
  expect(result.pivots).toEqual([{count:3,x:38,y:0},{count:3,x:0,y:-38},{count:3,x:-38,y:0},{count:3,x:0,y:38}]);
  expect(errors).toEqual([]);
});

test("home menu buttons wait for slow GPU artwork and accept the first click",async({page})=>{
  let resume;
  const gate=new Promise(resolve=>{resume=resolve;});
  await page.route("**/sprites/atlas.json*",async r=>{await gate;await r.continue();});
  const settings=page.locator('#home [data-open="settings"]');
  try{
    await page.goto(route,{waitUntil:"domcontentloaded"});
    await expect(page.locator("#renderer-loading")).toBeVisible();
    await expect(settings).toBeDisabled();
    await expect(page.locator("#start")).toBeDisabled();
  }finally{resume();}
  await settings.click();
  await expect(page.locator('a[data-renderer="canvas"]')).toBeVisible();
  expect(await page.evaluate(()=>SignalGame.renderer().active)).toBe("pixel");
});

test("moving and losing a front observer preserves the exact compound sprite mask",async({page})=>{
  const errors=await capture(page);
  await page.goto(route);
  await page.locator("#start-front").click();
  await page.waitForFunction(()=>window.pixelView?.fogPaths.visible && SignalGame.mode()==="tactical");
  const checks=await page.evaluate(()=>{
    const v=pixelView,E=SignalEngine,s=E.restore(SignalGame.snapshot()),h=E.hero(s);
    const canvas=document.createElement("canvas"),world=E.map(s);
    canvas.width=1024;canvas.height=Math.ceil(canvas.width*world.H/world.W);
    const c=canvas.getContext("2d",{willReadFrequently:true});
    const pixels=path=>{
      c.resetTransform();c.clearRect(0,0,canvas.width,canvas.height);
      c.scale(canvas.width/world.W,canvas.height/world.H);
      c.fill(path,"nonzero");
      return c.getImageData(0,0,canvas.width,canvas.height).data;
    };
    const rifle=s.units.find(u=>u.kind==="rifle");
    return [()=>{},()=>{h.x+=.125;},()=>Object.assign(rifle,E.front.beacon),()=>{rifle.hp=0;}].map(change=>{
      change();E.refreshRecon(s);
      const fog=E.observe(s).fog,reference=new Path2D();
      v.fogPath(fog,"visible");
      for(const u of fog.observers){
        const points=E.visionArea(world,u,u.radius).points;
        points.forEach((p,i)=>i?reference.lineTo(p.x,p.y):reference.moveTo(p.x,p.y));
        reference.closePath();
      }
      const a=pixels(reference),b=pixels(v.fogPaths.visible.maskPath);
      const old=v.exploredPaths,explored=new Path2D();
      v.fogPath(fog,"explored");
      for(const polygon of SignalView.fogContours(fog)){
        polygon.forEach(([x,y],i)=>i?explored.lineTo(x,y):explored.moveTo(x,y));
        explored.closePath();
      }
      const cold=pixels(explored),warm=pixels(v.fogPaths.explored.maskPath);
      return {exact:a.every((value,i)=>value===b[i])&&cold.every((value,i)=>value===warm[i]),
        reused:old!==v.exploredPaths&&[...v.exploredPaths].some(([key,p])=>old?.get(key)===p),
        count:v.sightPaths.size,live:fog.observers.length};
    });
  });
  for(const entry of checks)expect(entry).toMatchObject({exact:true,count:entry.live});
  expect(checks.at(-1).live).toBe(checks[0].live-1);
  expect(checks.some(frame=>frame.reused)).toBe(true);
  expect(errors).toEqual([]);
});

test("the cooling fan only moves on a currently visible warehouse roof",async({page})=>{
  const errors=await capture(page);await start(page);
  const result=await page.evaluate(()=>{
    const v=pixelView,E=SignalEngine,s=E.restore(SignalGame.snapshot());
    const h=E.hero(s),start={x:h.x,y:h.y},wall=E.map(s).walls.find(w=>w.fan),{x,y}=wall.fan;
    const batch=v.models.batch,paint=batch.paint;
    let draws=[];
    batch.paint=function(key,...args){
      if(key==="roof.impeller"&&this.card[0]===x&&this.card[1]===y)draws.push(args[1]);
      return paint.call(this,key,...args);
    };
    v.reset(s);
    function probe(p,reduced=false){
      Object.assign(h,p);s.t+=.25;E.refreshRecon(s);draws=[];
      v.tactical={x,y,overview:false,zoom:1};
      Object.assign(v.camera,{x,y,scale:1});
      v.render(s,{mode:"tactical",reduced,selectionIds:[],mapArea:{x:0,y:0,right:v.width,bottom:v.height}},0);
      return {draws,explored:v.fogPaths.explored.solids.has(wall),visible:v.fogPaths.visible.solids.has(wall)};
    }
    const south={x,y:wall.y+wall.h+76};
    return [probe(start),probe(south),probe(south),probe(south,true),probe(start)];
  });
  const [unseen,first,second,reduced,memory]=result;
  expect(unseen).toEqual({draws:[],visible:false,explored:false});
  expect(first.visible&&second.visible).toBe(true);
  expect(first.draws).toHaveLength(1);expect(second.draws).toHaveLength(1);
  expect(first.draws).not.toEqual(second.draws);
  expect(reduced.draws).toEqual([]);
  expect(memory).toEqual({draws:[],visible:false,explored:true});
  expect(errors).toEqual([]);
});

test("rebuilding on a crater replaces former wrecks and the shield retracts only in sight",async({page})=>{
  const errors=await capture(page);await page.setViewportSize({width:700,height:494});await gallery(page);
  const result=await page.evaluate(()=>{
    const v=g.view(),m=v.models,b=m.batch,E=SignalEngine,draw=b.paint.bind(b);
    const s=E.make("frontier-9",{resources:2,arc:true}),mine=s.campaign.mines.find(r=>r.resource==="matter");
    const plant=(id,hp)=>({...E.living(s,"base"),kind:"condenser",team:0,x:mine.x+20,y:mine.y+20,
      id,hp,site:mine.id,build:0,defense:false,construction:{turn:0,footprint:[3,3]}});
    const old=plant(850,0),scrap=plant(875,0),rebuilt=plant(901,300);
    s.units.push(old,scrap,rebuilt);v.inView=()=>true;
    let seen=[];
    b.paint=(key,...args)=>{seen.push([key,args[1]]);return draw(key,...args);};
    function scene(){
      seen=[];m.beginFrame(s);m.landmark(mine,"mine",false);
      for(const u of [rebuilt,old,scrap])m.draw(u,s,{reduced:false});
      return seen.map(r=>r[0]);
    }
    const running=scene();rebuilt.hp=0;const cleared=scene();
    const citadel=E.living(s,"citadel");
    function towers(shielded,time,memory=false){
      seen=[];m.beginFrame(s);
      m.draw({...citadel,shielded},{...s,fog:{},t:time},{reduced:false},memory);
      return seen.filter(([key])=>key==="citadel.open"||key==="citadel.shield");
    }
    return {running,cleared,active:towers(true,1),start:towers(false,1.05),mid:towers(false,1.34),
      folded:towers(false,1.95),memory:towers(false,1.99,true),rediscovered:towers(false,8)};
  });
  expect(result.running).toContain("condenser.body");
  expect(result.running).not.toContain("condenser.wreck");
  expect(result.running).not.toContain("matter.full");
  expect(result.cleared.filter(key=>key==="condenser.wreck")).toHaveLength(1);
  expect(result.cleared).toContain("matter.full");
  expect(result.active.map(r=>r[0])).toEqual(Array(3).fill("citadel.shield"));
  expect(result.start).toEqual(Array(3).fill(["citadel.open",1]));
  expect(result.mid.every(([key,f])=>key==="citadel.open"&&f>0&&f<1)).toBe(true);
  for(const rows of [result.folded,result.memory,result.rediscovered])
    expect(rows).toEqual(Array(3).fill(["citadel.open",0]));
  expect(errors).toEqual([]);
});

for(const [width,height] of [[1440,900],[390,844]]){
  test("distance-driven gait, retreat and rest in the actual game at "+width+"×"+height,async({page})=>{
    const errors=await capture(page);
    await page.setViewportSize({width,height});
    await start(page);
    const audit=await page.evaluate(()=>{
      const view=pixelView,m=view.models,b=m.batch,E=SignalEngine;
      const s=E.make("frontier-9",{resources:2,arc:true}),initial=JSON.stringify(SignalGame.snapshot());
      const paint=b.paint.bind(b);
      let calls;
      b.paint=(...a)=>{calls.push(a);return paint(...a);};
      const read=(unit,reduced=false,aim=null)=>{
        calls=[];
        m.beginFrame(s);m.draw(unit,s,{reduced,aim});b.begin();
        return calls;
      };
      const cases=[];
      for(const [kind,[length,duty]] of Object.entries(b.strides)){
        const u={...E.hero(s),id:500+cases.length,angle:0,kind,hp:E.C[kind].hp};
        const bipod=!!b.clips[kind+".stride"];
        const expected=bipod?kind+".stride":kind+".walk";
        const phases=new Set();
        const sample=(dt,d)=>{
          s.t+=dt;
          u.x+=d;
          const item=read(u).find(row=>row[0]===expected);
          if(!item)throw Error("missing "+expected);
          const n=b.clips[expected][0],index=Math.floor(n*item[2]);
          phases.add(index);
          return [index,item[5]||0];
        };
        s.t+=.1;
        read(u);
        let maxDrift=0,previous=null;
        const delta=length/96,dt=delta/E.C[kind].speed;
        for(let i=0;i<96;i++){
          const [k,x]=sample(dt,delta);
          const phase=k/b.clips[expected][0];
          if(bipod&&phase<duty){
            const shoe=u.x+x+length*(duty/2-phase);
            if(previous!==null)maxDrift=Math.max(maxDrift,Math.abs(shoe-previous));
            previous=shoe;
          }else previous=null;
        }
        // A whole stride is a whole cycle regardless of the observation cadence.
        const first=sample(dt,delta);
        for(let i=0;i<15;i++)sample(dt*6,delta*6);
        const last=sample(dt*6,delta*6);
        const a=read(u),paused=JSON.stringify(a)===JSON.stringify(read(u));
        const reduced=read(u,true).map(x=>x[0]);
        u.angle=Math.PI*.7;s.t+=1/60;
        const rotation=read(u).map(x=>x[0]);
        cases.push({kind,maxDrift,frames:phases.size,expected:b.clips[expected][0],
          paused,loop:first[0]===last[0]&&Math.abs(first[1]-last[1])<1e-6,
          rested:![...rotation,...reduced].includes(expected)});
      }
      const h={...E.hero(s),id:790,angle:0};
      read(h);s.t+=1/60;h.x-=3;
      const stepping=read(h,false,{x:h.x+320,y:h.y});
      h.flash=.08;
      const firing=read(h,false,{x:h.x+320,y:h.y});
      const reverse=stepping[0][0]==="hero.stride"&&Math.cos(stepping[0][1])>.98;
      const together=firing[0][0]==="hero.stride"&&firing[1][0]==="hero.fire";
      // Keep the gun raised for the four unlit steps of each ten-step
      // cycle. The muzzle flash and brass must still switch off immediately.
      const burst={...E.hero(s),id:791,angle:0},tips=[];
      b.paint=(...a)=>{
        calls.push(a);
        const result=paint(...a);
        if(a[0]==="hero.fire") tips.push([b.tipX,b.tipY]);
        return result;
      };
      let braced=true;
      for(let i=0;i<30;i++){
        const frame=i%10;
        burst.cool=(10-frame)/60;
        burst.flash=Math.max(0,(6-frame)/60);
        s.t+=1/60;
        const layers=read(burst,false,{x:burst.x+320,y:burst.y});
        braced&&=layers[1][0]==="hero.fire";
        braced&&=layers.some(a=>a[0]==="fx.fire")===(frame<6);
        braced&&=layers.some(a=>a[0]==="fx.brass")===(frame<6);
      }
      const maxKick=Math.max(...tips.slice(1).map(([x,y],i)=>Math.hypot(x-tips[i][0],y-tips[i][1])));
      burst.cool=0;
      const relaxed=read(burst)[1][0];
      burst.cool=.08;s.reload=.7;
      const loading=read(burst)[1][0];
      s.reload=0;
      const reducedBurst=read({...burst,flash:.09},true).map(row=>row[0]);
      b.paint=paint;
      return {cases,reverse,together,braced,maxKick,tips:tips.length,relaxed,loading,reducedBurst,unchanged:initial===JSON.stringify(SignalGame.snapshot())};
    });
    expect(audit.braced).toBe(true);
    expect(audit.tips).toBe(30);
    expect(audit.maxKick).toBeGreaterThan(0);
    expect(audit.maxKick).toBeLessThan(3);
    expect(audit.relaxed).toBe("hero.idle");
    expect(audit.loading).toBe("hero.reload");
    expect(audit.reducedBurst).toEqual(["hero.stance","hero.idle"]);
    expect(audit.cases.length).toBe(13);
    for(const result of audit.cases){
      expect(result.maxDrift,result.kind).toBeLessThan(1e-6);
      expect(result.frames,result.kind).toBe(result.expected);
      expect(result.paused&&result.loop&&result.rested,JSON.stringify(result)).toBeTruthy();
    }
    expect(audit.reverse&&audit.together&&audit.unchanged).toBeTruthy();
    expect(errors).toEqual([]);
  });
}

