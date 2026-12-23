"use strict";
const { test, expect }=require("@playwright/test"),{PNG}=require("pngjs"),
  E=require("../game-source/signal-frontier/src/engine");
const route="/games/signal-frontier/?renderer=babylon";
test.use({launchOptions:{args:['--enable-unsafe-swiftshader']}});
async function ready(page) {
  await page.waitForFunction(()=>window.SignalGame);
  expect(await page.evaluate(()=>SignalGame.renderer().active)).toBe("babylon");
}
async function captureView(page) {
  await page.addInitScript(()=>{
    Object.defineProperty(window,"SignalGraphics",{configurable:true,set(value){
      const create=value.create;value.create=function(canvas){window.gpuTestView=create(canvas);return gpuTestView;};
      Object.defineProperty(window,"SignalGraphics",{value,writable:true,configurable:true});
    }});
  });
}
test("tactical camera draws at evenly spaced refreshes and recovers after a missed frame",async({page})=>{
  await captureView(page);await page.goto(route);await ready(page);
  const result=await page.evaluate(()=>{
    const v=gpuTestView,rows=[];
    let now=0,lastDraw=-1000;
    for(const hz of [60,144,120,165,240,75,90,30]){
      let lastIndex=0;const gaps=new Set();
      for(let i=0;i<160;i++){
        const delta=1000/hz+(i%2?.12:-.12);now+=delta;
        if(!v.tacticalFrameDue(now,lastDraw,delta))continue;
        if(i>70)gaps.add(i-lastIndex);
        lastIndex=i;lastDraw=now;
      }
      rows.push([...gaps]);
    }
    return {rows,late:v.tacticalFrameDue(now+120,lastDraw,120)};
  });
  expect(result.rows).toEqual([[1],[2],[2],[3],[4],[1],[2],[1]]);
  expect(result.late).toBe(true);
});
test("the first zoom frame after idle and the next frame after a stall keep the pointer anchored",async({page})=>{
  await captureView(page);await page.goto(route);await ready(page);await page.locator('#start').click();
  await page.waitForFunction(()=>gpuTestView.cameraSettled&&!gpuTestView.memoryNeedsRefine&&gpuTestView.gpuMap?.terrain.art.ground==="ready");
  await page.waitForTimeout(250);
  const result=await page.evaluate(()=>new Promise(resolve=>{
    const v=gpuTestView,render=v.render,x=v.origin.x+100,y=v.origin.y-40,point=v.world(x,y);
    v.render=function(s,ui,dt){
      v.render=render;
      const period=(v.refreshPeriod||1000/60)*(v.cameraStride||1)/1000;
      function sample(elapsed){
        const before=v.camera.scale,target=v.tactical.zoom;
        render.call(v,s,ui,elapsed);
        return (v.camera.scale-before)/(target-before);
      }
      const first=sample(dt),normal=sample(period),late=sample(.1),anchor=v.screen(point.x,point.y);
      resolve({dt,period,first,normal,late,drift:Math.hypot(anchor.x-x,anchor.y-y),time:s.t});
    };
    document.querySelector('#field').dispatchEvent(new WheelEvent('wheel',{clientX:x,clientY:y,deltaY:-180,bubbles:true,cancelable:true}));
  }));
  expect(result.dt).toBeGreaterThanOrEqual(.099);
  expect(result.first).toBeCloseTo(1-Math.exp(-8*Math.min(result.period,result.dt)),5);
  expect(result.normal).toBeCloseTo(1-Math.exp(-8*result.period),5);
  expect(result.late).toBeCloseTo(1-Math.exp(-8*Math.min(.1,1.5*result.period)),5);
  expect(result.drift).toBeLessThan(.5);expect(result.time).toBe(0);
});
test("3D motion blends between fixed steps without changing the operation or its fog",async({page})=>{
  await captureView(page);await page.goto(route);await ready(page);
  const result=await page.evaluate(()=>{
    const v=gpuTestView,E=SignalEngine,s=E.make('frontier-9'),h=E.hero(s);
    v.render=()=>{};v.reset(s);
    E.step(s,{fire:true,aim:{x:900,y:2400}});
    v.presentation(E.observe(s),{mode:'playing'});
    v.captureStep(s);
    const previous={x:h.x,y:h.y,bullet:{...s.bullets[0]}};
    E.step(s,{x:1,fire:true,aim:{x:900,y:2400}});
    const snapshot=JSON.stringify(E.snapshot(s)),observed=E.observe(s),points=[];
    for(const interpolation of [0,.25,.5,.75,1]){
      const frame=v.presentation(observed,{mode:'playing',interpolation}),hero=E.hero(frame);
      points.push({x:hero.x,y:hero.y,t:frame.t});
      if(frame.fog!==observed.fog)throw Error('Fog was replaced by interpolated knowledge');
    }
    const half=v.presentation(observed,{mode:'playing',interpolation:.5}),paused=v.presentation(observed,{mode:'tactical',interpolation:.5});
    v.resetInterpolation();
    const reset=v.presentation(observed,{mode:'playing',interpolation:.5});
    return {previous,current:{x:h.x,y:h.y,t:s.t,bullet:s.bullets[0]},points,bullet:half.bullets[0],
      paused:E.hero(paused).x,reset:E.hero(reset).x,pure:snapshot===JSON.stringify(E.snapshot(s))};
  });
  expect(result.pure).toBe(true);
  for(const [i,p]of result.points.entries()){
    expect(p.x).toBeCloseTo(result.previous.x+(result.current.x-result.previous.x)*i/4,8);
    expect(p.t).toBeCloseTo(result.current.t-(1-i/4)*E.DT,8);
  }
  expect(result.bullet.x).toBeCloseTo((result.previous.bullet.x+result.current.bullet.x)/2,8);
  expect(result.paused).toBe(result.current.x);expect(result.reset).toBe(result.current.x);
});
test("70 percent scales only the world and keeps picking aligned after resizing",async({browser})=>{
  const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
  try{
    await captureView(page);await page.goto(route+"&scale3d=70");await ready(page);await page.locator('#start').click();
    for(const size of [{width:1920,height:1080},{width:390,height:844},{width:844,height:390}]){
      await page.setViewportSize(size);
      await page.waitForFunction(size=>gpuTestView.canvas.width===size.width&&gpuTestView.cameraSettled&&!gpuTestView.memoryNeedsRefine,size);
      const result=await page.evaluate(()=>{
        const v=gpuTestView,h=SignalEngine.hero(SignalGame.snapshot()),a=v.project(h.x,h.y),b=v.screen(h.x,h.y);
        return {world:[v.gpuCanvas.width,v.gpuCanvas.height],hud:[v.canvas.width,v.canvas.height],
          error:Math.hypot(a.x-b.x,a.y-b.y),t:SignalGame.snapshot().t};
      });
      expect(result.world).toEqual([Math.round(size.width*.7),Math.round(size.height*.7)]);
      expect(result.hud).toEqual([size.width,size.height]);expect(result.error).toBeLessThan(.1);expect(result.t).toBe(0);
    }
  }finally{await page.close();}
});

test("newly visible troops, shelter changes and teleports snap to their observed position",async({page})=>{
  await captureView(page);await page.goto(route);await ready(page);
  const result=await page.evaluate(()=>{
    const v=gpuTestView,E=SignalEngine,s=E.make('frontier-9'),h=E.hero(s),enemy=s.units.find(u=>u.team&&u.kind==='sentinel');
    v.render=()=>{};v.reset(s);v.presentation(E.observe(s),{mode:'playing'});v.captureStep(s);
    const previous=h.x;
    s.t+=E.DT;h.x+=1;Object.assign(enemy,{x:h.x+50,y:h.y});E.refreshRecon(s);
    const seen=v.presentation(E.observe(s),{mode:'playing',interpolation:.5});
    const revealed=seen.units.find(u=>u.id===enemy.id)?.x;
    v.captureStep(s);s.t+=E.DT;h.x+=200;E.refreshRecon(s);
    const teleport=E.hero(v.presentation(E.observe(s),{mode:'playing',interpolation:.5})).x;
    v.captureStep(s);s.t+=E.DT;h.x+=1;h.care={inside:true};E.refreshRecon(s);
    const shelter=E.hero(v.presentation(E.observe(s),{mode:'playing',interpolation:.5})).x;
    delete h.care;h.angle=Math.PI-.1;h.combat={angle:Math.PI-.1};v.captureStep(s);
    s.t+=E.DT;h.angle=-Math.PI+.1;h.combat.angle=-Math.PI+.1;E.refreshRecon(s);
    const rotated=E.hero(v.presentation(E.observe(s),{mode:'playing',interpolation:.5}));
    return {revealed,enemyX:enemy.x,teleport,expectedTeleport:previous+201,shelter,expectedShelter:h.x,angle:rotated.angle,combatAngle:rotated.combat.angle,sourceCombatAngle:h.combat.angle};
  });
  expect(result.revealed).toBe(result.enemyX);expect(result.teleport).toBe(result.expectedTeleport);
  expect(result.shelter).toBe(result.expectedShelter);
  expect(Math.abs(result.angle)).toBeCloseTo(Math.PI,8);
  expect(Math.abs(result.combatAngle)).toBeCloseTo(Math.PI,8);
  expect(result.sourceCombatAngle).toBe(-Math.PI+.1);
});

test("rapid zoom keeps the ground anchor stationary throughout easing and accumulates wheel input",async({page})=>{
  await captureView(page);await page.goto(route);await ready(page);await page.locator('#start').click();
  await page.waitForFunction(()=>SignalGame.cameraSettled()&&!gpuTestView.memoryNeedsRefine);
  const result=await page.evaluate(()=>{
    const v=gpuTestView,s=SignalEngine.restore(SignalGame.snapshot()),ui={mode:'tactical',reduced:false},
      render=v.render.bind(v);
    v.render=()=>{};render(s,ui,0);
    const x=v.origin.x+100,y=v.origin.y-40,point=v.world(x,y),initial=v.tactical.zoom;
    v.zoomAt(1.1,x,y);v.zoomAt(1.1,x,y);v.zoomAt(1.1,x,y);
    let error=0;
    for(let i=0;i<130;i++){render(s,ui,1/72);const p=v.screen(point.x,point.y);error=Math.max(error,Math.hypot(p.x-x,p.y-y));}
    const settled=v.cameraSettled,zoom=v.camera.scale;
    v.pan(30,20);render(s,ui,1/72);
    return {error,zoom,expected:initial*1.1**3,settled,panCancelled:v.zoomAnchor===null,pure:s.t===SignalGame.snapshot().t};
  });
  expect(result.error).toBeLessThan(.01);expect(result.zoom).toBeCloseTo(result.expected,4);
  expect(result.settled).toBe(true);expect(result.panCancelled).toBe(true);expect(result.pure).toBe(true);
});
test("3D touch pinch, edge pan, cancellation and rotation keep the paused operation intact",async({browser,browserName})=>{
  test.skip(browserName!=="chromium","The multi-touch fixture uses Chromium CDP.");
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  try{
    await captureView(page);await page.goto(route);await ready(page);await page.locator('#start').tap();
    await page.waitForFunction(()=>SignalGame.cameraSettled()&&!gpuTestView.memoryNeedsRefine);
    const state=await page.evaluate(()=>SignalGame.snapshot()),initial=await page.evaluate(()=>SignalGame.camera()),
      session=await page.context().newCDPSession(page);
    await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:140,y:360},{id:2,x:240,y:420}]});
    await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:1,x:100,y:340},{id:2,x:280,y:440}]});
    await page.waitForFunction(scale=>SignalGame.camera().scale>scale+.2,initial.scale);
    await session.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
    await page.waitForFunction(()=>SignalGame.cameraSettled());
    const beforePan=await page.evaluate(()=>SignalGame.camera().x);
    await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:3,x:386,y:200}]});
    await page.waitForFunction(x=>SignalGame.camera().x>x+40,beforePan);
    await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await page.setViewportSize({width:844,height:390});await page.waitForFunction(()=>SignalGame.cameraSettled());
    const stopped=await page.evaluate(()=>SignalGame.camera());
    await page.waitForTimeout(160);
    expect(await page.evaluate(()=>SignalGame.camera())).toEqual(stopped);
    expect(await page.evaluate(()=>SignalGame.snapshot())).toEqual(state);
  }finally{await page.close();}
});
test("zoom over empty space preserves the projected anchor as well as solid ground",async({page})=>{
  await captureView(page);await page.goto(route);await ready(page);await page.locator('#start').click();
  await page.waitForFunction(()=>SignalGame.cameraSettled()&&!gpuTestView.memoryNeedsRefine);
  const error=await page.evaluate(()=>{
    const v=gpuTestView,s=SignalEngine.restore(SignalGame.snapshot()),render=v.render.bind(v),ui={mode:'tactical',reduced:false};
    v.render=()=>{};v.tactical={overview:false,x:1800,y:-72,zoom:1};v.camera={x:1800,y:-72,scale:1};
    render(s,ui,0);
    const x=v.origin.x,y=v.origin.y,flatY=v.camera.y;
    v.zoomAt(1.2,x,y);let error=0;
    for(let i=0;i<6;i++){render(s,ui,1/72);error=Math.max(error,Math.abs((flatY-v.camera.y)*v.camera.scale*.73+v.origin.y-y));}
    return error;
  });
  expect(error).toBeLessThan(.01);
});
for(const [width,height]of [[1440,900],[390,844],[844,390]])test(`3D field is visible, aligned and frozen in tactical pause ${width}x${height}`,async({page})=>{
  const errors=[];page.on("pageerror",e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.setViewportSize({width,height});await captureView(page);
  await page.goto(route);await ready(page);await page.locator("#start").click();
  await expect(page.locator(".topbar .objective")).toHaveCSS("backdrop-filter","none");
  await page.waitForFunction(()=>SignalGame.cameraSettled()&&!gpuTestView.memoryNeedsRefine);
  const frameBefore=await page.evaluate(()=>gpuTestView.scene.getFrameId());
  const before=await page.evaluate(()=>SignalGame.snapshot());
  await page.waitForTimeout(180);expect(await page.evaluate(()=>SignalGame.snapshot())).toEqual(before);
  expect(await page.evaluate(()=>gpuTestView.scene.getFrameId())).toBe(frameBefore);
  const metrics=await page.evaluate(()=>({renderer:SignalGame.renderer(),alpha:document.querySelector('#field').getContext('2d').getContextAttributes().alpha,
    clipping:document.documentElement.scrollWidth>innerWidth,canvases:document.querySelectorAll('#world3d').length}));
  expect(metrics.renderer.details.units).toBeGreaterThan(0);expect(metrics.renderer.details.drawCalls).toBeGreaterThan(0);
  expect(metrics.renderer.details.drawCalls).toBeLessThanOrEqual(metrics.renderer.details.activeBatches*2+1);expect(metrics.alpha).toBe(true);expect(metrics.canvases).toBe(1);expect(metrics.clipping).toBe(false);
  const projection=await page.evaluate(()=>{
    const v=gpuTestView,h=SignalEngine.hero(SignalGame.snapshot());let error=0;
    for(const dx of [-100,0,100])for(const height of [0,19.5,72]){
      const p=v.project(h.x+dx,h.y,height),q=v.screen(h.x+dx,h.y);q.y-=height*v.camera.scale*.73;
      error=Math.max(error,Math.hypot(p.x-q.x,p.y-q.y));
    }return error;
  });
  expect(projection).toBeLessThan(.1);
  const png=PNG.sync.read(await page.screenshot());let surface=0;
  for(let y=Math.floor(height*.2);y<height*.65;y++)for(let x=Math.floor(width*.3);x<width*.8;x++){
    const i=(y*png.width+x)*4;if(png.data[i+1]>35&&png.data[i+1]>png.data[i])surface++;
  }
  expect(surface).toBeGreaterThan(width*height*.015);expect(errors).toEqual([]);
});

test("GPU and overlay keep the same physical resolution on HiDPI screens and resize",async({browser})=>{
  const page=await browser.newPage({viewport:{width:600,height:800},deviceScaleFactor:2});
  try {
    await captureView(page);await page.goto(route);await ready(page);await page.locator('#start').click();
    for(const size of [{width:600,height:800},{width:900,height:650}]){
      await page.setViewportSize(size);await page.waitForFunction(()=>SignalGame.cameraSettled());
      expect(await page.evaluate(()=>{
        const a=document.querySelector('#field'),b=document.querySelector('#world3d');
        return [a.width,a.height,b.width,b.height];
      })).toEqual([size.width*2,size.height*2,size.width*2,size.height*2]);
    }
  } finally {await page.close();}
});

test("a GPU context loss pauses combat and restoration allows the same operation to resume",async({page})=>{
  await captureView(page);await page.goto(route);await ready(page);await page.locator('#start').click();
  await expect(page.locator('#command-dock')).toBeVisible();
  await page.keyboard.press('Tab');await page.waitForFunction(()=>SignalGame.snapshot().t>.05);
  const supported=await page.evaluate(()=>{
    window.lostContext=gpuTestView.engine._gl.getExtension('WEBGL_lose_context');
    lostContext?.loseContext();return !!lostContext;
  });
  expect(supported).toBe(true);await page.waitForFunction(()=>SignalGame.mode()==='paused');
  const before=await page.evaluate(()=>SignalGame.snapshot());await page.waitForTimeout(180);
  expect(await page.evaluate(()=>SignalGame.snapshot())).toEqual(before);
  await page.evaluate(()=>lostContext.restoreContext());await page.waitForFunction(()=>!SignalGame.renderer().details.lost);
  expect(await page.evaluate(()=>SignalGame.snapshot())).toEqual(before);
  await page.locator('#resume').click();await page.waitForFunction(t=>SignalGame.snapshot().t>t,before.t);
  expect(await page.evaluate(()=>SignalGame.renderer().active)).toBe('babylon');
});

test("GPU projection shares the aim plane and a live shot damages its cursor target",async({page})=>{
  const s=E.make("frontier-9"),target=s.units.find(u=>u.kind==="sentinel");
  for(const u of s.units)if(u.team&&u!==target&&u.kind!=="citadel")u.hp=0;
  s.campaign.camps.forEach(c=>c.reserve=0);
  Object.assign(E.hero(s),{x:400,y:3600,angle:0});Object.assign(target,{x:650,y:3600,hp:E.C.sentinel.hp,cool:5,path:[],target:null,order:null});
  Object.assign(target.ai,{home:{x:650,y:3600},goal:null,raid:false,seen:null,seenAt:0,vx:0,vy:0});E.refreshRecon(s);expect(E.restore(s)).not.toBeNull();
  await captureView(page);await page.addInitScript(s=>localStorage.setItem("signal-frontier-v1",JSON.stringify({save:s,settings:{reduced:true,volume:0}})),E.snapshot(s));
  await page.clock.install();await page.clock.pauseAt(new Date(Date.now()+1000));
  await page.goto(route);await ready(page);await page.locator("#continue").click();await page.clock.runFor(100);
  const point=await page.evaluate(t=>{const p=SignalGame.screen(t.x,t.y);p.y-=SignalEngine.MOUNTS.hero*SignalGame.camera().scale*.73;return p;},target);
  await page.mouse.move(point.x,point.y);await page.mouse.down();await page.clock.runFor(800);await page.mouse.up();
  const current=await page.evaluate(()=>SignalGame.snapshot());expect(current.shots).toBeGreaterThan(s.shots);expect(current.units.find(u=>u.id===target.id).hp).toBeLessThan(target.hp);
  await page.keyboard.press("Tab");const frozen=await page.evaluate(()=>SignalGame.snapshot());await page.clock.runFor(250);expect(await page.evaluate(()=>SignalGame.snapshot())).toEqual(frozen);
  expect(E.restore(current)).not.toBeNull();
});

test("all model types render without mutating an operation and instances stay bounded at 500",async({page})=>{
  const path=require('node:path');
  await page.route('**/game-source/signal-frontier/design/BABYLON_LAB.html',r=>r.fulfill({path:path.resolve('game-source/signal-frontier/design/BABYLON_LAB.html'),contentType:'text/html; charset=utf-8'}));
  await page.route('**/game-source/signal-frontier/design/babylon-lab.js',r=>r.fulfill({path:path.resolve('game-source/signal-frontier/design/babylon-lab.js'),contentType:'text/javascript; charset=utf-8'}));
  await page.goto('/game-source/signal-frontier/design/BABYLON_LAB.html');await page.waitForFunction(()=>window.SignalBabylonLab);
  const results=await page.evaluate(()=>{
    const lab=SignalBabylonLab;lab.pause();const results=[];
    for(const count of [100,300,500,100]){lab.setCount(count);for(let i=0;i<4;i++)lab.advance(1/60);results.push(lab.diagnostics());}
    const v=lab.view(),s=SignalEngine.make("classic"),kinds=Object.keys(SignalEngine.C);
    s.units=kinds.map((kind,i)=>({id:2000+i,kind,team:0,x:100+i%6*200,y:100+Math.floor(i/6)*200,hp:SignalEngine.C[kind].hp,angle:.4,flash:0,hit:0,build:0,jobs:[],path:[],
      ...(SignalEngine.construction.shapes[kind]?{construction:{turn:i%4}}:{})}));
    s.heroId=s.units.find(u=>u.kind==='hero').id;
    s.bullets=[];s.events=[];const saved=JSON.stringify(s);v.reset(s);v.render(s,{mode:'tactical',reduced:true,selectionIds:[]},1/60);
    const pure=saved===JSON.stringify(s),meshes=v.scene.meshes.length,formation=["medic","shield","grenadier","armored"].map(kind=>s.units.find(u=>u.kind===kind));
    for(let i=0;i<20;i++){const member=formation[i%formation.length];s.units.push({...member,id:3000+i,x:member.x+i*2});}
    v.render(s,{mode:'tactical',reduced:true,selectionIds:[]},1/60);
    return {results,pure,types:kinds.sort(),meshes,formationMeshes:v.scene.meshes.length,maxMeshes:v.diagnostics().maxBatches*2+1};
  });
  // Cover the canonical registry, including the four eastern archive objects.
  // Each distinct model may own one solid and one shadow, irrespective of formation size.
  expect(results.pure).toBe(true);expect(results.types).toEqual(Object.keys(E.C).sort());expect(results.meshes).toBeLessThanOrEqual(results.maxMeshes);
  expect(results.maxMeshes).toBe(151);expect(results.formationMeshes).toBe(results.meshes);
  for(const row of results.results){expect(row.gpu.units).toBe(row.count);expect(row.gpu.batches).toBeGreaterThan(4);expect(row.gpu.batches).toBeLessThanOrEqual(45);expect(row.gpu.drawCalls).toBeLessThanOrEqual(row.gpu.activeBatches*2+1);expect(row.gpu.parts).toBeLessThan(row.count*60+100);}
  expect(results.results.map(r=>r.gpu.batches)).toEqual(Array(4).fill(results.results[0].gpu.batches));
});

test("an unavailable GPU module restores a usable Canvas game",async({page})=>{
  await page.route('**/babylon-view.js*',route=>route.abort());await page.goto(route);await page.waitForFunction(()=>window.SignalGame);
  expect(await page.evaluate(()=>SignalGame.renderer().active)).toBe("canvas");await expect(page.locator('#renderer-loading')).toContainText('обычная версия');
  await expect(page.locator('#start')).toBeEnabled();await page.locator('#start').click();await expect(page.locator('#command-dock')).toBeVisible();expect(await page.locator('#world3d').count()).toBe(0);
});

test("an unavailable WebGL context falls back without leaving an extra canvas",async({page})=>{
  await page.addInitScript(()=>{
    const get=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,...args){return /^(webgl2?|experimental-webgl)$/.test(type)?null:get.call(this,type,...args);};
  });
  await page.goto(route);await page.waitForFunction(()=>window.SignalGame);
  expect(await page.evaluate(()=>SignalGame.renderer().active)).toBe('canvas');
  expect(await page.locator('#world3d').count()).toBe(0);
  await page.locator('#start').click();await expect(page.locator('#command-dock')).toBeVisible();
  await page.keyboard.press('Tab');await page.waitForFunction(()=>SignalGame.snapshot().t>.05);
  expect(E.restore(await page.evaluate(()=>SignalGame.snapshot()))).not.toBeNull();
});
