"use strict";
const { test, expect } = require("@playwright/test");
const E = require("../game-source/signal-frontier/src/engine.js");
const F = E.front;
const url = "/games/signal-frontier/?renderer=pixel";
test.use({ reducedMotion:"reduce", launchOptions:{args:["--enable-unsafe-swiftshader"]} });
const settled = page => page.waitForFunction(()=>window.SignalGame?.mode()==="tactical" && SignalGame.cameraSettled());
const inside = (page,p) => page.evaluate(({x,y})=>{
  const pt=SignalGame.screen(x,y);
  return pt.x>=0 && pt.x<innerWidth && pt.y>=0 && pt.y<innerHeight;
},p);

for(const [width,height] of [[1440,900],[390,844],[844,390],[320,568],[568,320]]){
  test("front chart, journal travel, field focus and resume "+width+"×"+height,async({browser})=>{
    const touch=width<1000;
    const context=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,reducedMotion:"reduce"});
    try {
      const page=await context.newPage(), errors=[];
      page.on("pageerror",e=>errors.push(e.message));
      const hit=async selector=>page.locator(selector)[touch?"tap":"click"]();
      await page.goto(url);
      await expect(page.locator(".mission-list button:visible").first()).toHaveId("start-front");
      await hit("#start-front");
      await settled(page);
      expect(await page.evaluate(()=>SignalGame.renderer().active)).toBe("pixel");
      expect(await page.evaluate(()=>SignalGame.snapshot().front.stage)).toBe(0);
      await expect(page.locator("#field-count")).toHaveText("1/5");
      const selection=await page.evaluate(()=>SignalGame.selection().ids);
      if(touch)await hit("#field-journal");else await page.keyboard.press("j");
      await expect(page.locator("#tasks-title")).toHaveText("Дальний рубеж");
      await expect(page.locator(".front-stop")).toHaveCount(5);
      await expect(page.locator(".front-links button")).toHaveCount(3);
      await expect(page.locator("#tasks-count")).toHaveText("0 из 5");
      expect(await page.evaluate(()=>{
        const panel=document.querySelector("#dialog"),list=document.querySelector("#task-list");
        return panel.scrollWidth<=panel.clientWidth && list.scrollWidth<=list.clientWidth &&
          [...list.querySelectorAll("button")].every(b=>b.getBoundingClientRect().height>=44);
      })).toBe(true);
      await hit("#front-enemy");
      await expect(page.locator("#front-intel .front-stop")).toHaveCount(2);
      await expect(page.locator("#front-intel")).not.toContainText("Цитадель");
      expect(await page.locator("#task-list").evaluate(l=>l.scrollWidth<=l.clientWidth)).toBe(true);
      await hit("#front-route");
      await expect(page.locator("#task-route")).toBeVisible();
      await hit(".front-links button:first-child");
      await settled(page);
      expect(await inside(page,F.bases[0])).toBe(true);
      await hit("#field-journal");
      await hit('[data-task="front-4"]');
      await settled(page);
      expect(await inside(page,F.beacon)).toBe(true);
      expect(await page.evaluate(()=>SignalGame.observation().units.some(u=>u.team && u.x>10000))).toBe(false);
      await hit("#map-overview");
      await page.waitForFunction(()=>SignalGame.camera().overview && SignalGame.cameraSettled());
      const points=await page.evaluate(stops=>stops.map(p=>SignalGame.screen(p.x,p.y)),F.stops);
      expect(points.every(p=>p.x>=9&&p.x<=width-9&&p.y>9&&p.y<height-9)).toBe(true);
      const p=points[2];
      if(touch)await page.touchscreen.tap(p.x,p.y);else await page.mouse.click(p.x,p.y);
      await page.waitForFunction(()=>!SignalGame.camera().overview && SignalGame.cameraSettled());
      expect(await inside(page,F.array[0])).toBe(true);
      expect(await page.evaluate(()=>SignalGame.selection().ids)).toEqual(selection);
      expect(await page.evaluate(()=>SignalGame.snapshot().t)).toBe(0);
      await hit("#menu-button");
      await expect(page.locator("#pause-mission")).toContainText("Дальний рубеж");
      await hit("#to-home");
      await expect(page.locator("#continue-detail")).toContainText("Дальний рубеж · 1/5");
      expect(await page.locator("#home").evaluate(e=>e.scrollHeight<=e.clientHeight)).toBe(true);
      await page.reload();
      await hit("#continue");
      await page.waitForFunction(()=>SignalGame.mode()==="playing");
      expect(await page.evaluate(()=>SignalGame.snapshot().campaign.id)).toBe(F.profile);
      expect(errors).toEqual([]);
    } finally { await context.close(); }
  });
}

test("the small touch HUD fits an intercept, pauses the countdown and restores the district",async({browser})=>{
  const s=E.make(F.profile);
  for(let i=1;i<=289;i++){
    s.t=i*.5;
    E.development.operation(s,{},E.DT);
  }
  E.refreshRecon(s);
  const context=await browser.newContext({viewport:{width:320,height:568},hasTouch:true,isMobile:true,reducedMotion:"reduce"});
  try {
    const page=await context.newPage();
    await page.addInitScript(save=>{
      localStorage.setItem("signal-frontier-v1",JSON.stringify({save,settings:{volume:40,reduced:true}}));
    },E.snapshot(s));
    await page.goto(url);
    await page.locator("#continue").tap();
    const clock=page.locator("#field-count");
    await expect(clock).toHaveText(/\d+ с/);
    await expect(page.locator("#notice")).toContainText("Кварц → Штаб");
    await expect(page.locator("#field-journal")).toHaveAccessibleName(/район 1\/5 · Кварц → Штаб/);
    expect(await page.evaluate(()=>["#notice","#field-count"].every(id=>{
      const el=document.querySelector(id), r=el.getBoundingClientRect();
      return r.width>0 && r.left>=0 && r.right<=innerWidth && el.scrollWidth<=el.clientWidth+1;
    }))).toBe(true);
    await page.locator("#field-journal").tap();
    await expect(page.locator(".front-alert")).toContainText("Кварц → Штаб");
    const frozen=await clock.textContent();
    await page.locator(".front-alert button").last().tap();
    await settled(page);
    await expect(clock).toHaveText(frozen);
    await page.setViewportSize({width:844,height:390});
    await expect(clock).toHaveText(frozen);
    await page.locator("#tactical").tap();
    await expect(clock).toHaveText("1/5",{timeout:35000});
    const snapshot=await page.evaluate(()=>SignalGame.snapshot());
    expect(snapshot.campaign.squadSeq).toBe(1);
    expect(snapshot.front.radio.count).toBe(2);
  } finally { await context.close(); }
});

test("a saved radio message keeps its countdown in tactical view and the launch is not duplicated",async({page})=>{
  const s=E.make(F.profile);
  for(let i=1;i<=310;i++){
    s.t=i*.5;
    E.development.operation(s,{},E.DT);
  }
  E.refreshRecon(s);
  expect(E.restore(E.snapshot(s))).toBeTruthy();
  await page.addInitScript(save=>{
    const key="signal-frontier-v1";
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({save,settings:{volume:0,reduced:true}}));
  },E.snapshot(s));
  await page.goto(url);
  await page.locator("#continue").click();
  await page.waitForFunction(()=>SignalGame.mode()==="playing");
  await page.locator("#field-journal").click();
  await expect(page.locator(".front-alert")).toContainText("Кварц");
  await expect(page.locator(".front-alert")).toContainText("Штаб");
  const t=await page.evaluate(()=>SignalGame.snapshot().t);
  await page.locator(".front-alert button").first().click();
  await settled(page);
  expect(await inside(page,F.bases[0])).toBe(true);
  expect(await page.evaluate(()=>SignalGame.snapshot().t)).toEqual(t);
  await page.locator("#tactical").click();
  await page.waitForFunction(()=>SignalGame.mode()==="playing" && SignalGame.snapshot().campaign.squadSeq===1,null,{timeout:35000});
  expect(await page.evaluate(()=>SignalGame.snapshot().units.filter(u=>u.ai?.raid).length)).toBe(2);
  await page.locator("#menu-button").click();
  await page.locator("#to-home").click();
  await page.reload();
  await page.locator("#continue").click();
  await page.waitForFunction(()=>SignalGame.mode()==="playing");
  expect(await page.evaluate(()=>SignalGame.snapshot().campaign.squadSeq)).toBe(1);
  await page.locator("#field-journal").click();
  await page.locator("#front-enemy").click();
  await expect(page.locator("#front-intel .front-alert")).toHaveCount(1);
  await expect(page.locator("#front-intel .front-alert")).toContainText("2:39 · 2 ед.");
  await page.locator("#front-intel .front-alert button").last().click();
  await settled(page);
  expect(await inside(page,E.living(s,"base"))).toBe(true);
});
