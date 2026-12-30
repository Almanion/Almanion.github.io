const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),assert=require('assert/strict'),crypto=require('crypto');
const out=path.resolve(__dirname,'../..'),ev=path.join(out,'evidence-v2');
(async()=>{const browser=await chromium.launch({channel:'msedge'});try{
 const p=await browser.newPage(),errors=[],requests=[],metrics=[];p.on('pageerror',e=>errors.push(e.message));await p.route(/^https?:/,r=>{requests.push(r.request().url());r.abort()});await p.context().setOffline(true);
 const go=async(s,o={})=>{await p.waitForTimeout(280);assert(await p.evaluate(([s,o])=>DEMO.go(s,o),[s,o]));};
 const snap=()=>p.evaluate(()=>({step:DEMO.step,pose:DEMO.pose,cursor:DEMO.cursor,visible:getComputedStyle($('site')).visibility,ending:getComputedStyle($('pulsar-ending')).visibility,opacity:$('cursor').style.opacity,cursorVisibility:$('cursor').style.visibility,final:$('stage').dataset.pulsarFinal,sky:$('cosmos').toDataURL(),pulsar:$('pulsar').toDataURL(),shards:$('cursor-fragments').toDataURL(),page:currentPage,scroll:doc().defaultView.scrollY}));
 for(const width of [1920,1366]){
  await p.setViewportSize({width,height:width===1920?1080:768});await p.goto('file:///'+path.join(out,'Almanion.html').replace(/\\/g,'/'));await p.waitForFunction(()=>window.DEMO);await p.evaluate(()=>DEMO.setReduced(true));
  const journey=await p.evaluate(()=>DEMO.order.map(s=>({s,...PulsarScene.viewFor(s)})));assert.equal(journey[0].x,960);const sideViews=await p.evaluate(()=>LEARNING_ORDER.slice(1));
  for(const v of journey.slice(0,-1)){
   assert(Math.abs(v.x-960)<(sideViews.includes(v.s)?510:100),'pulsar in the field of view '+v.s);
   assert(v.y>0&&v.y<1080,'pulsar within frame');
  }
  assert.equal(await p.evaluate(()=>PulsarScene.reconstructionError()),0,'all source pixels survive the initial handoff');
  await p.evaluate(()=>DEMO.setReduced(false));
  const sync=[];for(const [from,s] of [[0,33],[33,1],[1,2],[2,1],[15,16],[17,35],[18,19],[41,43],[28,29]]){
   if(await p.evaluate(()=>DEMO.step)!==from)await go(from,{instant:true});
   await p.waitForTimeout(280);await p.evaluate(s=>{window.syncFrames=[];window.syncRun=DEMO.go(s);function take(){const v=PulsarScene.stats,c=Cosmos.telemetry.camera,w=Cosmos.volume.pulsar,d=w.z-c.z;syncFrames.push({error:Math.max(Math.abs(v.center.x-(960+1100*(w.wx-c.x)/d)),Math.abs(v.center.y-(540+1100*(w.wy-c.y)/d)),Math.abs(v.radius-1100*w.radius/d)),camera:c});if(DEMO.busy)requestAnimationFrame(take)}requestAnimationFrame(take)},s);await p.evaluate(()=>syncRun);const frames=await p.evaluate(()=>syncFrames);assert(frames.length>5);assert(frames.every(f=>f.error<1e-7),'same camera in every rendered frame '+s);sync.push({s,frames:frames.length,maxError:Math.max(...frames.map(f=>f.error))});
  }
  await p.evaluate(()=>DEMO.setReduced(true));await go(0);
  const expected={};for(const s of [0,29,34]){if(s)await go(s);expected[s]=await snap();}
  assert.equal(await p.evaluate(()=>PulsarScene.active),false);assert(await p.locator('#pulsar-pause').isDisabled());assert.equal(expected[34].opacity,'1');assert.equal(expected[34].cursorVisibility,'hidden');assert.equal(expected[34].visible,'hidden');
  await go(29);await p.evaluate(()=>DEMO.setReduced(false));await p.waitForTimeout(280);
  await p.evaluate(()=>{window.framesP=[];window.pulsarRun=DEMO.go(34);window.rejected=DEMO.go(1);function take(t){framesP.push({t,...PulsarScene.stats,opacity:Number($('cursor').style.opacity||1),visible:getComputedStyle($('cursor')).visibility==='visible',cursor:DEMO.cursor,star:Cosmos.telemetry});if(DEMO.busy)requestAnimationFrame(take)}requestAnimationFrame(take)});
  assert.equal(await p.evaluate(()=>rejected),false);
  // Filmstrip captured independently by verify-frames.cjs.
  await p.evaluate(()=>pulsarRun);assert.equal(await p.evaluate(()=>DEMO.step),34);assert(await p.evaluate(()=>PulsarScene.active));assert(await p.locator('#next').isDisabled());
  const frames=await p.evaluate(()=>framesP),travel=frames.filter(f=>f.flight),fracturing=travel.filter(f=>f.flight.replaced);
  assert(travel.at(-1).t-travel[0].t>=6400);assert(travel.every(f=>f.opacity===1),'the arrow never fades');assert(fracturing.some(f=>f.fragments.attached>0&&f.fragments.detached>0),'some source pieces leave while others remain');assert(fracturing.some(f=>f.fragments.material>0&&f.fragments.stars>0),'original material turns into stars');assert(fracturing.some(f=>f.fragments.material===0&&f.fragments.stars>0),'all material transferred');assert(travel[0].fragmentCount>100);
  assert(fracturing[0].flight.progress<.30,'cursor starts breaking early in the flight');
  const approaching=travel.filter(f=>f.flight.progress>=.12&&f.flight.progress<.27),gap=f=>Math.hypot(f.cursor.x-f.flight.view.x,f.cursor.y-f.flight.view.y);assert(gap(approaching.at(-1))<gap(approaching[0])*.8,'arrow approaches the visible pulsar before fragmenting');
  const breaking=fracturing.filter(f=>f.fragments.attached>0&&f.fragments.detached>0);assert(Math.hypot(breaking.at(-1).cursor.x-breaking[0].cursor.x,breaking.at(-1).cursor.y-breaking[0].cursor.y)>15,'cursor keeps flying while it breaks');
  const allStars=fracturing.find(f=>f.fragments.material===0&&f.fragments.stars>0),captured=fracturing.find(f=>f.fragments.transport>=1);assert(allStars.flight.progress<.53);assert(captured.t-allStars.t>2700,'fully formed stars travel for more than 2.7 seconds before capture');
  const world=await p.evaluate(()=>Cosmos.volume.pulsar);for(const f of travel){assert.deepEqual(f.camera,f.star.camera,'final flight uses the star camera');const d=world.z-f.camera.z;assert(Math.abs(f.radius-1100*world.radius/d)<1e-7);assert(f.star.layers.every(l=>Number.isFinite(l.meanSpeed)),'passed depth layers have finite motion statistics');}
  for(let i=1;i<frames.length;i++){const a=frames[i-1],b=frames[i];if(b.t-a.t<30&&a.visible&&b.visible)assert(Math.hypot(a.cursor.x-b.cursor.x,a.cursor.y-b.cursor.y)<75,'no visible cursor teleport');}
  const picture=await p.screenshot();const phase=await p.evaluate(()=>PulsarScene.stats.rotation);await p.waitForTimeout(850);assert(!picture.equals(await p.screenshot()),'final remains alive');assert(await p.evaluate(()=>PulsarScene.stats.rotation)>phase);
  await p.screenshot({path:path.join(ev,`pulsar-final-${width}.png`)});
  await p.locator('#pulsar-pause').click();assert(!await p.evaluate(()=>PulsarScene.active));const paused=await p.screenshot();await p.waitForTimeout(300);assert(paused.equals(await p.screenshot()),'pause is pixel stable');await p.locator('#pulsar-pause').click();assert(await p.evaluate(()=>PulsarScene.active));
  await go(29);assert.deepEqual(await snap(),expected[29],'exact restoration after reverse');assert(!await p.evaluate(()=>PulsarScene.active));
  await go(34,{replay:true});assert(await p.evaluate(()=>PulsarScene.active));await p.evaluate(()=>DEMO.setReduced(true));assert(!await p.evaluate(()=>PulsarScene.active));await go(34,{replay:true,instant:true});assert.deepEqual(await snap(),expected[34],'reproducible still final');
  await p.waitForTimeout(280);await p.keyboard.press('Home');await p.waitForFunction(()=>!DEMO.busy);assert.deepEqual(await snap(),expected[0],'Home clears final loop and restores initial sky');
  await p.waitForTimeout(280);await p.keyboard.press('End');await p.waitForFunction(()=>!DEMO.busy);assert.equal(await p.evaluate(()=>DEMO.step),34);
  await p.locator('#controls-toggle').click();await p.locator('#toc-open').click();await p.locator('#toc-items [data-step="0"]').click();await p.waitForFunction(()=>!DEMO.busy);assert.deepEqual(await snap(),expected[0]);
  const draw=travel.map(f=>f.drawMs).sort((a,b)=>a-b);metrics.push({width,flightMs:travel.at(-1).t-travel[0].t,fractureBeginsMs:fracturing[0].t-travel[0].t,allStarsMs:allStars.t-travel[0].t,freeStarsFlightMs:captured.t-allStars.t,fragments:travel[0].fragmentCount,drawP95:draw[Math.floor(draw.length*.95)],maxStarTrails:Math.max(...travel.map(f=>f.star.streaks)),journey,sync});
 }
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);const report={htmlSha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(out,'Almanion.html'))).digest('hex'),viewports:[1920,1366],offline:true,sharedCamera:true,forwardLandmark:true,continuousFinal:true,literalCursorFracture:true,sourcePixelError:0,cursorNeverFades:true,reverse:true,replay:true,pause:true,reduced:true,home:true,end:true,outline:true,errors,requests,metrics};fs.writeFileSync(path.join(ev,'pulsar-verification.json'),JSON.stringify(report,null,2));console.log('PASS: same camera in every frame, forward landmark, exact cursor reconstruction, physical fragmentation without opacity fading, live finale and full controls, offline, both resolutions.');
 }finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
