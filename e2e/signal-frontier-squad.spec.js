"use strict";
const {test, expect} = require("@playwright/test");
const {E, foundryField, train} = require("../tests/helpers/signal-frontier-armored.cjs");
const {graduate} = require("../tests/helpers/signal-frontier-medic.cjs");
const {scene} = require("../tests/helpers/signal-frontier-balance.cjs");
const route = "/games/signal-frontier/?renderer=canvas";
const ids = page => page.evaluate(() => SignalGame.selection().ids);
const snapshot = page => page.evaluate(() => JSON.stringify(SignalGame.snapshot()));
const camera = page => page.evaluate(() => SignalGame.camera());

async function boot(page, save, controlGroups = {}) {
  await page.clock.install({time:new Date("2030-01-01T00:00:00Z")});
  await page.clock.pauseAt(new Date("2030-01-01T00:00:01Z"));
  await page.addInitScript(({ save, controlGroups }) => {
    localStorage.setItem("signal-frontier-v1", JSON.stringify({save,settings:{reduced:true,volume:0,controlGroups}}));
  },{save,controlGroups});
  await page.goto(route);
  await page.locator(save ? "#continue" : "#start").click();
  await expect(page.locator("#hud")).toBeVisible();
  if (save) await page.keyboard.press("Tab");
  await page.clock.runFor(250);
  expect(await page.evaluate(()=>SignalGame.mode())).toBe("tactical");
}

test("F2 selects without issuing orders, preserves camera, and has a separate double press to frame",async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await boot(page,null);
  await expect(page.locator("#select-army")).toHaveAttribute("aria-keyshortcuts","F2");
  await expect(page.locator("#select-army kbd")).toHaveText("F2");
  await expect(page.locator("#select-army kbd")).toBeVisible();
  const initial=await snapshot(page), state=JSON.parse(initial);
  const infantry=state.units.filter(u=>!u.team && u.kind==="rifle" && u.hp>0).map(u=>u.id);
  expect(infantry).toHaveLength(3);
  const before=await camera(page);
  const screenBefore=await page.evaluate(()=>SignalGame.screen(480,2348));
  await page.keyboard.press("Shift+F2");
  expect(await ids(page)).toEqual([]);
  await page.keyboard.down("F2");
  await page.keyboard.down("F2");
  await page.keyboard.up("F2");
  await page.clock.runFor(80);
  expect(await ids(page)).toEqual(infantry);
  expect(await camera(page)).toEqual(before);
  expect(await page.evaluate(()=>SignalGame.screen(480,2348))).toEqual(screenBefore);
  await expect(page.locator(".squad-line")).toContainText("345 / 345");
  await page.keyboard.press("F2");
  await page.clock.runFor(80);
  expect(await camera(page)).not.toEqual(before);
  expect(await snapshot(page)).toBe(initial);
  await page.keyboard.press("Control+1");
  await page.locator("[data-member]").first().click();
  expect(await ids(page)).toEqual(infantry.slice(0,1));
  await page.locator("#menu-button").click();
  await page.keyboard.press("F2");
  expect(await ids(page)).toEqual(infantry.slice(0,1));
  await page.locator("#resume").click();
  await page.keyboard.press("b");
  await page.locator("#develop-barracks").click();
  await page.clock.runFor(50);
  await page.keyboard.press("F2");
  await expect(page.locator("#placement-panel")).toBeVisible();
  await page.keyboard.press("Escape");
  expect(await ids(page)).toEqual(infantry.slice(0,1));
  await page.locator("#collapse-deck").click();
  await page.clock.runFor(500);
  await page.keyboard.press("F2");
  await expect(page.locator("#command-dock")).toBeVisible();
  expect(await ids(page)).toEqual(infantry);
  expect(await page.evaluate(()=>SignalGame.selection().groups[1])).toEqual(infantry);
  await page.locator("#follow-scout").click();
  const after=JSON.parse(await snapshot(page));
  expect(after.t).toBe(0);
  for(const id of infantry) expect(after.units.find(u=>u.id===id).order.followId).toBe(state.heroId);
  await expect(page.locator(".squad-line")).toContainText("Следуют за разведчиком");
  await page.locator("#order-cancel").click();
  await page.keyboard.press("Tab");
  const live=await snapshot(page);
  await page.keyboard.press("F2");
  expect(await page.evaluate(()=>SignalGame.mode())).toBe("playing");
  expect(await ids(page)).toEqual(infantry);
  expect(await snapshot(page)).toBe(live);
  await page.keyboard.press("Tab");
  await expect(page.locator("#frame-squad")).toBeVisible();
  await expect(page.locator("#dock-selection")).toHaveAttribute("aria-pressed","true");
  expect(await snapshot(page)).toBe(live);
  await page.keyboard.press("b");
  await expect(page.locator("#dock-shop")).toHaveAttribute("aria-pressed","true");
  expect(await ids(page)).toEqual(infantry);
});

test("the roster count changes on the same rendered frame as a casualty",async({page})=>{
  const {s,target}=scene("sentinel",400);
  target.hp=1;
  await boot(page,s);
  await page.keyboard.press("F2");
  expect(await ids(page)).toContain(target.id);
  await page.evaluate(()=>{
    const render=SignalView.prototype.render;
    window.troopFrames=[];
    SignalView.prototype.render=function(state,ui,dt){
      if(ui.mode==="playing") window.troopFrames.push([ui.selectionIds.length,
        Number(document.querySelector("#dock-count").textContent)]);
      return render.call(this,state,ui,dt);
    };
  });
  await page.keyboard.press("Tab");
  await page.clock.runFor(4500);
  const frames=await page.evaluate(()=>window.troopFrames);
  expect(frames.length).toBeGreaterThan(10);
  expect(frames[0][0]).toBeGreaterThan(frames.at(-1)[0]);
  expect(frames.filter(([onMap,onPanel])=>onMap!==onPanel)).toEqual([]);
});

test("F2 with no troops keeps the selected worker and never frames it",async({page})=>{
  const s=E.make("frontier-9",{resources:2,arc:true});
  for (const u of s.units) if (!u.team && [1,2].includes(u.group)) u.hp=0;
  E.step(s);
  const worker=E.living(s,"drone");
  expect(E.restore(s)).not.toBeNull();
  await boot(page,s,{1:[worker.id]});
  await page.keyboard.press("1");
  await page.clock.runFor(150);
  expect(await ids(page)).toEqual([worker.id]);
  const before=await camera(page), initial=await snapshot(page);
  await page.keyboard.press("F2");
  await page.clock.runFor(50);
  await page.keyboard.press("F2");
  await page.clock.runFor(150);
  await expect(page.locator("#notice")).toHaveText("Нет доступных войск");
  expect(await ids(page)).toEqual([worker.id]);
  expect(await camera(page)).toEqual(before);
  expect(await snapshot(page)).toBe(initial);
});

let fixture;
function mixedSquad() {
  if(!fixture) {
    const s=foundryField();
    train(s,"armored");
    train(s,"scout");
    graduate(s);
    train(s,"rifle",2);
    E.refreshRecon(s);
    expect(E.restore(s)).not.toBeNull();
    fixture=E.snapshot(s);
  }
  return fixture;
}

async function controls(page, selectors, touch) {
  for (const selector of selectors) {
    const button=page.locator(selector).first();
    await expect(button).toBeInViewport({ratio:.99});
    const result=await button.evaluate(el=>{
      const r=el.getBoundingClientRect();
      return { w:r.width,h:r.height,hit:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest("button")===el };
    });
    expect(result.hit,selector).toBe(true);
    if(touch){
      expect(result.h,selector).toBeGreaterThanOrEqual(43);
      expect(result.w,selector).toBeGreaterThanOrEqual(43);
    }
  }
}

for (const [width, height, routeName] of [[1440,900,"direct"], [320,568,"closed"], [568,320,"service"], [915,364,"arrived"]]) {
  const touch = width < 1000;
  test.describe("archive transport " + routeName, () => {
    test.use({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:1});
    test("F2 includes the claimed carrier and the dock action requires a complete route", async ({page}) => {
      const state = E.make("frontier-10");
      E.living(state, "citadel").hp = 0;
      E.step(state);
      const carrier = E.east.carrier(state);
      state.east.claimed = true;
      carrier.group = 1;
      if (routeName === "service") {
        for (const u of state.units) if (u.eastRole === "guard") u.hp = 0;
        Object.assign(E.hero(state), {x:4880,y:3000});
        for (let i=0; i<365; i++) E.step(state,{interact:true});
        expect(state.east.service).toBe(true);
      } else {
        if (routeName === "direct" || routeName === "arrived") state.east.power = true;
        if (routeName === "arrived") Object.assign(carrier,E.east.dock,{order:{...E.east.dock}});
        E.step(state);
      }
      if (routeName === "closed") expect(E.orderUnits(state,[carrier.id],3960,2240)).toBe(true);
      const save = E.snapshot(state);
      expect(E.restore(save)).not.toBeNull();
      await boot(page,save);
      const before = await snapshot(page);
      const activate = sel => touch ? page.locator(sel).tap() : page.locator(sel).click();
      await page.keyboard.press("F2");
      expect(await ids(page)).toContain(carrier.id);
      await activate('[data-squad-type="carrier"]');
      expect(await ids(page)).toEqual([carrier.id]);
      await unitCard(page);
      if (routeName === "arrived") {
        await expect(page.locator("#objective-text")).toContainText("Отправить архив");
        await expect(page.locator("[data-archive-move]")).toHaveText("В доке");
        await expect(page.locator("[data-archive-move]")).toBeDisabled();
        await expect(page.locator(".role-note")).toContainText("разведчика к пульту");
        expect(await snapshot(page)).toBe(before);
        return;
      }
      await controls(page,["[data-archive-move]","#frame-squad"],touch);
      await activate("[data-archive-move]");
      if (routeName === "closed") {
        await expect(page.locator("#notice")).toContainText("Путь к доку закрыт");
        expect(await snapshot(page)).toBe(before);
      } else {
        await expect(page.locator("[data-archive-move]")).toHaveText("Курс на док");
        const after = JSON.parse(await snapshot(page));
        expect(after.t).toBe(JSON.parse(before).t);
        const ship = E.east.carrier(after);
        expect(ship.order).toMatchObject(E.east.dock);
        expect(ship.path.some(p=>p.y>2800)).toBe(routeName === "service");
        expect(await page.evaluate(()=>JSON.parse(localStorage.getItem("signal-frontier-v1")).save.units.find(u=>u.kind==="carrier").order)).toEqual(ship.order);
        expect(E.restore(after)).not.toBeNull();
      }
      await unitCard(page);
      await activate("#tactical");
      await activate("#tactical");
      await expect(page.locator("#frame-squad")).toBeVisible();
      expect(await ids(page)).toEqual([carrier.id]);
    });
  });
}

async function unitCard(page) {
  const clipped = await page.locator(".roster-detail").evaluate(el => {
    const box = el.getBoundingClientRect();
    return [...el.querySelectorAll(".roster-detail-head, .roster-identity strong, .roster-detail-body, .roster-note, .roster-stats, .roster-inspect")]
      .filter(n => {
        const r = n.getBoundingClientRect();
        return r.height && (r.top < box.top - 1 || r.bottom > box.bottom + 1 || r.right > box.right + 1 ||
          n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1);
      }).map(n => n.className || n.textContent);
  });
  expect(clipped).toEqual([]);
}

for(const [width,height] of [[1440,900],[800,600],[320,568],[390,844],[568,320],[768,1024],[844,390]]) {
  const touch = width<760 || width===768 || height<500;
  test.describe("command strip "+width+"×"+height,()=>{
    test.use({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:1});
    test("mixed troops, precise group filters and focus without spending",async({page})=>{
      const errors=[];
      page.on("pageerror",error=>errors.push(String(error)));
      const activate=selector=>touch?page.locator(selector).tap():page.locator(selector).click();
      const save=mixedSquad();
      await boot(page,save);
      const initial=await snapshot(page);
      const army=save.units.filter(u=>!u.team&&u.hp>0&&[1,2].includes(u.group));
      expect(army.map(u=>u.kind)).toEqual(expect.arrayContaining(["rifle","armored","scout","medic"]));
      await activate("#army-shortcut");
      await page.clock.runFor(120);
      expect(await ids(page)).toEqual(army.map(u=>u.id));
      const supply=army.reduce((n,u)=>n+E.development.items(save)[u.kind].pop,0);
      await expect(page.locator(".squad-total")).toContainText("Снабжение "+supply);
      await expect(page.locator("#field-army-used")).toHaveText(String(supply));
      if(width>=1100) await expect(page.locator(".squad-total .squad-hp")).toBeVisible();
      await expect(page.locator("#select-army")).toBeHidden();
      await controls(page,["#follow-scout","#frame-squad","#order-move","#order-cancel","#army-shortcut",'[data-squad-type="armored"]'],touch);
      if(width===568) {
        await controls(page,['[data-roster-page="1"]'],true);
        await activate('[data-roster-page="1"]');
        await controls(page,['[data-roster-page="-1"]'],true);
        await expect(page.locator('[data-member="'+army.at(-1).id+'"]')).toBeVisible();
        await activate('[data-roster-page="-1"]');
        expect(await ids(page)).toEqual(army.map(u=>u.id));
      }
      await activate('[data-squad-type="armored"]');
      expect(await ids(page)).toEqual(army.filter(u=>u.kind==="armored").map(u=>u.id));
      await expect(page.locator(".roster-detail-head")).toContainText("Бронемашина");
      await unitCard(page);
      expect(await page.locator(".roster-identity strong").evaluate(n =>
        n.clientHeight <= parseFloat(getComputedStyle(n).lineHeight) + 1)).toBe(true);
      await activate("#select-army");
      await page.clock.runFor(100);
      await activate("#frame-squad");
      await page.clock.runFor(100);
      const obscured=await page.evaluate(()=>{
        const state=SignalGame.snapshot();
        return SignalGame.selection().ids.filter(id=>{
          const u=state.units.find(o=>o.id===id);
          const p=SignalGame.screen(u.x,u.y);
          return document.elementFromPoint(p.x,p.y)?.id!=="field";
        });
      });
      expect(obscured).toEqual([]);
      expect(await snapshot(page)).toBe(initial);
      await activate("#order-move");
      await expect(page.locator("#order-move")).toHaveAttribute("aria-pressed","true");
      await expect(page.locator("#order-cue")).toBeVisible();
      await expect(page.locator("#order-cue")).toHaveText(touch ? "Коснитесь цели" : "Укажите цель");
      await activate("#order-cancel");
      expect(await snapshot(page)).toBe(initial);
      await activate('[data-squad-type="rifle"]');
      expect(await ids(page)).toEqual(army.filter(u=>u.kind==="rifle").map(u=>u.id));
      await activate("#follow-scout");
      const next=JSON.parse(await snapshot(page));
      for(const u of army){
        const after=next.units.find(v=>v.id===u.id);
        if(u.kind==="rifle") expect(after.order.followId).toBe(next.heroId);
        else expect(after.order).toEqual(u.order);
      }
      expect(next.t).toBe(save.t);
      expect(next.shots).toBe(save.shots);
      expect(next.economy).toEqual(save.economy);
      expect(errors).toEqual([]);
    });
  });
}

test.describe("touch gestures over an occupied edge",()=>{
  test.use({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  test("short contact selects a soldier and holding scrolls without selecting or issuing an order",async({page,browserName})=>{
    test.skip(browserName!=="chromium","The controllable hold uses Chromium's touch input protocol.");
    await boot(page,null);
    const spot=await page.evaluate(()=>{
      const camera=SignalGame.camera();
      return SignalGame.snapshot().units.filter(u=>!u.team&&u.kind==="rifle").map(u=>{
        const p=SignalGame.screen(u.x,u.y);
        return {id:u.id,x:Math.max(p.x,innerWidth-24),y:p.y-8*camera.scale,d:p.x};
      }).sort((a,b)=>b.d-a.d)[0];
    });
    expect(spot.x-spot.d).toBeLessThan(24);
    const session=await page.context().newCDPSession(page);
    const touch=type=>session.send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchStart"?[{x:spot.x,y:spot.y,id:1}]:[]});
    const initial=await snapshot(page);
    await touch("touchStart");await page.clock.runFor(90);await touch("touchEnd");
    await page.clock.runFor(250);
    expect(await ids(page)).toEqual([spot.id]);
    await page.locator("#order-cancel").tap();await page.clock.runFor(100);
    const base=await camera(page);
    await touch("touchStart");await page.clock.runFor(200);
    expect(await camera(page)).toEqual(base);
    await page.clock.runFor(265);
    expect((await camera(page)).x).toBeGreaterThan(base.x+40);
    await touch("touchEnd");
    const stop=await camera(page);
    await page.clock.runFor(200);
    expect(await camera(page)).toEqual(stop);
    expect(await ids(page)).toEqual([]);
    expect(await snapshot(page)).toBe(initial);
  });
});

test("the tactical pointer describes a visible order without issuing it or leaking concealed enemies",async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  const save=E.make("frontier-9",{resources:2,arc:true}), h=E.hero(save);
  const foe=save.units.find(u=>u.team && u.kind==="sentinel");
  Object.assign(foe,{x:h.x+200,y:h.y});
  foe.ai.home={x:foe.x,y:foe.y};
  E.refreshRecon(save);
  expect(E.visible(save,0,foe)).toBe(true);
  await boot(page,save);
  await page.keyboard.press("F2");
  await page.clock.runFor(250);
  const initial=await snapshot(page);
  const point=async u=>{
    const p=await page.evaluate(u=>SignalGame.screen(u.x,u.y),{x:u.x,y:u.y});
    await page.mouse.move(p.x,p.y);
    await page.clock.runFor(70);
    return p;
  };
  const tip=page.locator("#order-preview");
  await point(h);
  await expect(tip).toBeVisible();
  await expect(tip).toHaveText("ПКМ · Следовать");
  await point(foe);
  await expect(tip).toHaveText("ПКМ · Атака");
  await page.mouse.move(900,130);
  await page.clock.runFor(70);
  await expect(tip).toBeHidden();
  await page.locator("#order-move").click();
  await page.clock.runFor(100);
  const p=await point(foe);
  await expect(tip).toHaveText("ЛКМ · Атака");
  expect(await snapshot(page)).toBe(initial);
  await page.mouse.click(p.x,p.y);
  await expect(tip).toBeHidden();
  const next=JSON.parse(await snapshot(page));
  for (const id of await ids(page))
    expect(next.units.find(u=>u.id===id).target?.id).toBe(foe.id);
  await page.locator("#map-overview").click();
  await page.clock.runFor(200);
  const unseen=save.units.find(u=>u.team && u.kind==="sentinel" && !E.visible(save,0,u) && u.x>2100);
  expect(unseen).toBeTruthy();
  await point(unseen);
  await expect(tip).toBeHidden();
});
for (const [width,height] of [[320,568],[568,320]]) {
  test.describe("complete map "+width+"×"+height,()=>{
    test.use({viewport:{width,height},hasTouch:true,isMobile:true});
    test("the frame can include soldiers on opposite edges of the longer operation",async({page,browserName})=>{
      const save=E.make("frontier-9",{resources:2,arc:true});
      const spots=[[360,320],[1800,4840],[3960,4480]];
      save.units.filter(u=>!u.team&&u.group===1).forEach((u,i)=>{
        const [x,y]=spots[i];
        expect(E.free(x,y,E.C[u.kind].r,E.navigation(save))).toBe(true);
        Object.assign(u,{x,y});
      });
      E.refreshRecon(save);
      expect(E.restore(save)).not.toBeNull();
      await boot(page,save);
      const initial=await snapshot(page);
      await page.locator("#army-shortcut").tap();
      await page.clock.runFor(100);
      await page.locator("#frame-squad").tap();
      await page.clock.runFor(150);
      // At map scale a foot soldier can be less than one pixel across.
      // Test both the exposed hit point and the actual mint ring around it.
      const readMarkers=()=>page.evaluate(spots=>{
        const field=document.querySelector("#field"), c=field.getContext("2d");
        const bounds=field.getBoundingClientRect(), ratio=field.width/bounds.width;
        const r=Math.ceil(12*ratio);
        return spots.map(([x,y])=>{
          const pt=SignalGame.screen(x,y);
          if(document.elementFromPoint(pt.x,pt.y)!==field)return false;
          const data=c.getImageData(Math.round((pt.x-bounds.left)*ratio)-r,
            Math.round((pt.y-bounds.top)*ratio)-r,2*r,2*r).data;
          let hits=0;
          for(let i=0;i<data.length;i+=4)
            if(Math.abs(data[i]-149)<12 && data[i+1]>242 && Math.abs(data[i+2]-241)<12 && data[i+3]>160) hits++;
          return hits>12;
        });
      },spots);
      expect(await readMarkers()).toEqual([true,true,true]);
      const original=(await camera(page)).scale;
      const clientX=width===568?330:170, clientY=height===320?117:220;
      // Playwright's mobile WebKit has no mouse wheel input. Send the
      // equivalent DOM event there, and use real wheel input in Chromium.
      if (browserName==="webkit") {
        await page.locator("#field").dispatchEvent("wheel",{clientX,clientY,deltaY:120,cancelable:true});
      } else {
        await page.mouse.move(clientX,clientY);
        await page.mouse.wheel(0,120);
      }
      await page.clock.runFor(450);
      expect((await camera(page)).scale).toBeLessThanOrEqual(original+.0001);
      expect(await readMarkers()).toEqual([true,true,true]);
      await page.setViewportSize({width:height,height:width});
      await page.clock.runFor(800);
      expect(await readMarkers()).toEqual([true,true,true]);
      expect(await snapshot(page)).toBe(initial);
    });
    test("the initial site is optional and confirming it pays for one building",async({page})=>{
      await boot(page,null);
      await page.locator("#army-shortcut").tap();
      const infantry=await ids(page);
      await page.locator("#dock-shop").tap();
      await page.clock.runFor(150);
      const initial=await snapshot(page), original=await camera(page);
      await page.locator("#develop-barracks").tap();
      await page.clock.runFor(100);
      await expect(page.locator("#placement-confirm")).toBeEnabled();
      expect(await snapshot(page)).toBe(initial);
      await page.locator("#placement-cancel").tap();
      await page.clock.runFor(150);
      expect(await ids(page)).toEqual(infantry);
      expect(await camera(page)).toEqual(original);
      expect(await snapshot(page)).toBe(initial);
      await page.locator("#develop-barracks").tap();
      await page.locator("#placement-confirm").tap();
      await page.clock.runFor(120);
      const result=JSON.parse(await snapshot(page));
      const buildings=result.units.filter(u=>!u.team && u.kind==="barracks");
      expect(buildings).toHaveLength(1);
      expect(buildings[0].construction.builderId).toBeTruthy();
      expect(result.economy.alloy).toBe(JSON.parse(initial).economy.alloy-120);
      expect(result.t).toBe(0);
      expect(E.restore(result)).not.toBeNull();
    });
  });
}
