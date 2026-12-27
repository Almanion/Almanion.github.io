"use strict";
const { test, expect } = require("@playwright/test"),
  { E, industry } = require("../tests/helpers/signal-frontier-industry.cjs");
const { clinic, barracksField, graduate } = require("../tests/helpers/signal-frontier-medic.cjs");

const selection = page => page.evaluate(() => SignalGame.selection());
const state = page => page.evaluate(() => SignalGame.snapshot());
const isActive = page => page.evaluate(() => SignalGame.mode());
const infantry = s => s.units.filter(u => !u.team && u.hp > 0 && u.group === 1);

async function boot(page, save, groups = {}) {
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.clock.install({ time:new Date("2031-02-20T12:00:00Z") });
  await page.clock.pauseAt(new Date("2031-02-20T12:00:01Z"));
  await page.addInitScript(({ save, groups }) => {
    if (!localStorage.getItem("signal-frontier-v1"))
      localStorage.setItem("signal-frontier-v1", JSON.stringify({
        save, settings:{ volume:0, reduced:true, controlGroups:groups },
      }));
  }, { save, groups });
  await page.goto("/games/signal-frontier/?renderer=canvas");
  await page.locator(save ? "#continue" : "#start-front").click();
  await expect(page.locator("#hud")).toBeVisible();
  if (save) await page.keyboard.press("Tab");
  await page.clock.runFor(250);
  expect(await isActive(page)).toBe("tactical");
  return errors;
}
async function points(page) {
  // Choose clear terrain from the rendered view. The camera, top-left map
  // and safe areas differ between combat, pause, touch and mouse.
  return page.evaluate(() => {
    const s = SignalGame.snapshot(), map = SignalEngine.map(s), h = SignalEngine.hero(s);
    const locations = [];
    // Live stick zones cover the field. An order already captured by the
    // pad may end there without starting a second stick gesture.
    const mapHit = (x,y) => {
      const el = document.elementFromPoint(x,y);
      return el?.id === "field" || (SignalGame.mode() === "playing" && el?.closest(".stick"));
    };
    for (let dy = -600; dy<=600; dy+=40) for (let dx = 650; dx>=-520; dx-=40) {
      const x=h.x+dx, y=h.y+dy, p=SignalGame.screen(x,y);
      if (x<60 || y<60 || x>map.W-60 || y>map.H-60 || p.x<38 || p.x>innerWidth-38 ||
          p.y<55 || p.y>innerHeight-65 || !mapHit(p.x,p.y) ||
          // Keep the entire contact patch on the map. A mobile browser can
          // redirect a near miss to an actionable button along the edge.
          (matchMedia("(pointer:coarse)").matches && [[0,-12],[0,12],[-12,0],[12,0]].some(
            ([dx,dy])=>!mapHit(p.x+dx,p.y+dy))) ||
          s.units.some(u=>u.hp>0 && Math.hypot(u.x-x,u.y-y)<100) ||
          s.campaign.mines.some(m=>Math.hypot(m.x-x,m.y-y)<90) ||
          !SignalEngine.free(x,y,22,SignalEngine.navigation(s)) ||
          locations.some(v=>Math.hypot(v.x-p.x,v.y-p.y)<46)) continue;
      locations.push({x:p.x,y:p.y});
      if (locations.length===4) return locations;
    }
    return locations;
  });
}
async function visibleButton(page, selector, min = 1) {
  const target = page.locator(selector);
  await expect(target).toBeVisible();
  const result = await target.evaluate((button, min) => {
    const b = button.getBoundingClientRect();
    return b.width>=min-.1 && b.height>=min-.1 && b.x>=0 && b.y>=0 &&
      b.right<=innerWidth+.5 && b.bottom<=innerHeight+.5 &&
      button.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
  }, min);
  expect(result, selector).toBe(true);
}
async function hold(page, selector) {
  const d = await page.context().newCDPSession(page), b = await page.locator(selector).boundingBox();
  await d.send("Input.dispatchTouchEvent", { type:"touchStart", touchPoints:[{
    x:b.x+b.width/2, y:b.y+b.height/2, id:2,
  }] });
  await page.clock.runFor(515);
  await d.send("Input.dispatchTouchEvent", { type:"touchEnd", touchPoints:[] });
  await page.clock.runFor(100);
  await d.detach();
}
for (const mode of ["tactical","playing"]) test("Shift + RMB, Esc and F1 keep the active route in " + mode, async ({page}) => {
  await page.setViewportSize({width:1400,height:850});
  const errors = await boot(page);
  if (mode==="playing") await page.keyboard.press("Tab");
  await page.keyboard.press("F2");
  await page.clock.runFor(250);
  const picked = await selection(page), before = await state(page);
  expect(picked.ids.length).toBeGreaterThanOrEqual(3);
  await expect(page.locator(".dock-order-actions button:visible")).toHaveCount(7);
  for (const id of ["plan-undo","plan-stop","plan-auto","plan-treat","plan-detach","select-army"])
    await expect(page.locator("#" + id)).toBeHidden();
  const area = await page.locator(".dock-orders").boundingBox(), left = await page.locator("#selection-content").boundingBox();
  expect(area.x).toBeGreaterThanOrEqual(left.x+left.width-.5);
  const path = await points(page);
  expect(path.length).toBeGreaterThanOrEqual(3);
  await page.mouse.click(path[0].x,path[0].y,{button:"right"});
  await page.keyboard.down("Shift");
  for (const p of path.slice(1,3)) await page.mouse.click(p.x,p.y,{button:"right"});
  await page.keyboard.up("Shift");
  await page.clock.runFor(80);
  const queued = await state(page);
  expect(queued.dash).toBe(before.dash);
  expect(queued.shots).toBe(before.shots);
  for (const u of infantry(queued)) expect(u.nextOrders?.map(p=>p.kind)).toEqual(["move","move"]);
  expect(await isActive(page)).toBe(mode);
  await page.keyboard.press("Escape");
  expect((await selection(page)).ids).toEqual([]);
  expect(await isActive(page)).toBe(mode);
  expect(await state(page)).toEqual(queued);
  await page.keyboard.press("F2");
  await page.keyboard.press("KeyZ");
  const undone = await state(page);
  for (const u of infantry(undone)) expect(u.nextOrders).toHaveLength(1);
  await page.keyboard.press("F1");
  expect((await selection(page)).ids).toEqual([]);
  expect(await state(page)).toEqual(undone);
  await page.keyboard.press("F2");
  await page.keyboard.press("KeyX");
  for (const u of infantry(await state(page))) {
    expect(u.path).toEqual([]);
    expect(u.nextOrders).toBeUndefined();
  }
  expect(errors).toEqual([]);
});

for (const mode of ["tactical","playing"]) test("T advances, Shift+T queues and Esc disarms without replacing a route in " + mode, async ({page}) => {
  await page.setViewportSize({width:1400,height:850});
  const errors = await boot(page);
  if (mode === "playing") await page.keyboard.press("Tab");
  await page.keyboard.press("F2"); await page.clock.runFor(250);
  const [a, b, c] = await points(page), command = page.locator("#plan-advance");
  const baseline = await state(page);
  await expect(command).toHaveAttribute("aria-keyshortcuts","T");
  await page.keyboard.press("KeyT");
  await expect(command).toHaveAttribute("aria-pressed","true");
  await page.keyboard.press("Escape");
  expect((await selection(page)).ids.length).toBeGreaterThan(0);
  expect(await state(page)).toEqual(baseline);
  await page.keyboard.press("KeyT");
  await page.mouse.click(a.x,a.y);
  await page.keyboard.press("Shift+KeyT");
  await page.mouse.click(b.x,b.y);
  await page.clock.runFor(60);
  const issued = await state(page);
  for (const u of infantry(issued)) {
    expect(u.advance).toBeTruthy();
    expect(u.target).toBeNull();
    expect(u.nextOrders.map(step => step.kind)).toEqual(["advance"]);
  }
  expect(issued.shots).toEqual(baseline.shots);
  expect(issued.dash).toEqual(baseline.dash);
  await expect(command).toHaveAttribute("aria-pressed","false");
  await page.locator("#plan-undo").click();
  await command.click();
  await page.locator("#order-move").click();
  await expect(command).toHaveAttribute("aria-pressed","false");
  await expect(page.locator("#order-move")).toHaveAttribute("aria-pressed","true");
  await page.mouse.click(c.x,c.y);
  for (const u of infantry(await state(page))) {
    expect(u.advance).toBeUndefined();
    expect(u.nextOrders).toBeUndefined();
  }
  expect(errors).toEqual([]);
});

test("the command pad follows the actual squad, health, beds and active order", async ({page}) => {
  const s = clinic(), [a, b, c] = infantry(s);
  a.hp = 48;
  b.autoCare = true;
  const errors = await boot(page, E.snapshot(s), {1:[a.id,b.id], 2:[c.id]});
  await page.keyboard.press("2");
  await expect(page.locator("#plan-auto")).toHaveAttribute("aria-pressed","false");
  for (const id of ["treat","split","stop","detach","undo","repair","mine"])
    await expect(page.locator("#plan-"+id)).toBeHidden();
  await page.keyboard.press("1");
  await visibleButton(page,"#plan-treat");
  await expect(page.locator("#plan-treat span")).toHaveText("На лечение");
  await expect(page.locator("#plan-treat small")).toHaveText("1");
  await expect(page.locator("#plan-auto")).toHaveAttribute("aria-pressed","mixed");
  await page.locator("#plan-treat").click();
  const after = infantry(await state(page));
  expect(after.filter(u=>u.care).map(u=>u.id)).toEqual([a.id]);
  await expect(page.locator("#plan-treat")).toBeHidden();
  await page.locator("#plan-stop").click();
  await expect(page.locator("#plan-stop")).toBeHidden();
  await expect(page.locator("#plan-treat")).toBeVisible();
  await page.locator("#follow-scout").click();
  await expect(page.locator("#follow-scout")).toBeHidden();
  await page.locator("#plan-treat").click({modifiers:["Shift"]});
  const waiting = infantry(await state(page));
  expect(waiting.find(u=>u.id===a.id).nextOrders.map(task=>task.kind)).toEqual(["heal"]);
  expect(waiting.find(u=>u.id===b.id).nextOrders).toBeUndefined();
  await expect(page.locator("#plan-treat")).toBeHidden();
  await page.locator("#plan-undo").click();
  await expect(page.locator("#plan-treat small")).toHaveText("1");
  await page.locator("#plan-stop").click();
  await expect(page.locator("#follow-scout")).toBeVisible();
  await expect(page.locator("#plan-stop")).toBeHidden();
  await page.keyboard.press("F2");
  await expect(page.locator("#select-army")).toBeHidden();
  await expect(page.locator("#plan-detach span")).toHaveText("Объединить");
  await page.locator("#plan-detach").click();
  await expect(page.locator("#plan-detach")).toBeHidden();
  expect((await selection(page)).ids).toEqual([a.id,b.id,c.id]);
  expect(errors).toEqual([]);
});

test("a field medic heals automatically and only an armed escort enables assault", async ({page}) => {
  const s = barracksField(), medic = graduate(s), [soldier] = infantry(s);
  soldier.hp = 45;
  const errors = await boot(page, E.snapshot(s), {1:[medic.id],2:[soldier.id]});
  await page.keyboard.press("1");
  for (const key of ["advance","treat","auto","split","repair","mine","detach"])
    await expect(page.locator("#plan-"+key)).toBeHidden();
  await expect(page.locator("#order-move")).not.toHaveAttribute("title", /атаковать/);
  await visibleButton(page, "#plan-patrol");
  await page.keyboard.press("Shift+2");
  await visibleButton(page, "#plan-advance");
  await expect(page.locator("#plan-treat")).toBeHidden();
  await expect(page.locator("#plan-auto")).toBeHidden();
  expect(errors).toEqual([]);
});

test("split, add and detach update control groups without changing orders; B returns to a usable store", async ({page}) => {
  await page.setViewportSize({width:1440,height:900});
  const errors = await boot(page);
  await page.keyboard.press("F2");
  const all = (await selection(page)).ids, before = await state(page);
  await page.locator("#plan-split").click();
  const { groups, ids } = await selection(page);
  expect(new Set([...groups[1],...groups[2]])).toEqual(new Set(all));
  expect(ids).toEqual(groups[1]);
  await page.keyboard.press("Shift+2");
  expect((await selection(page)).ids).toEqual(all);
  await page.locator('[data-member="'+all[0]+'"]').click();
  await page.locator("#plan-detach").click();
  const grouped = await selection(page);
  expect(Object.values(grouped.groups).filter(team=>team.includes(all[0]))).toEqual([[all[0]]]);
  await page.keyboard.press("F1");
  await page.keyboard.press("KeyB");
  await expect(page.locator("#develop-tab-build")).toBeFocused();
  await page.locator("#dock-selection").click();
  await page.locator('[data-shop="research"]').click();
  await expect(page.locator("#develop-tab-research")).toHaveAttribute("aria-selected","true");
  expect(await state(page)).toEqual(before);
  expect(errors).toEqual([]);
});

test("B and G swap shop and orders, drop an armed cursor and preserve every waypoint", async ({page}) => {
  await page.setViewportSize({width:1366,height:768});
  const errors = await boot(page);
  await page.keyboard.press("F2");
  await page.clock.runFor(250);
  const [a,b] = await points(page);
  await page.mouse.click(a.x,a.y,{button:"right"});
  await page.keyboard.down("Shift");
  await page.mouse.click(b.x,b.y,{button:"right"});
  await page.keyboard.up("Shift");
  const plan = await state(page), roster = await selection(page);
  for (const u of infantry(plan)) expect(u.nextOrders).toHaveLength(1);
  for (const button of ["#order-move","#plan-advance","#plan-chain","#plan-patrol"]) {
    await page.locator(button).click();
    expect((await selection(page)).command).toBe(true);
    await page.keyboard.press("KeyB");
    await expect(page.locator("#development-content")).toBeVisible();
    await expect(page.locator("#develop-tab-build")).toBeFocused();
    expect((await selection(page)).command).toBe(false);
    await page.keyboard.press("KeyG");
    for (const id of ["plan-undo","plan-stop","plan-advance","plan-chain","plan-patrol"])
      await expect(page.locator("#"+id)).toBeVisible();
    for (const id of ["plan-auto","plan-treat","plan-detach","select-army"])
      await expect(page.locator("#"+id)).toBeHidden();
    await expect(page.locator("#order-move")).toHaveAttribute("aria-pressed","false");
    expect(await selection(page)).toEqual(roster);
    expect(await state(page)).toEqual(plan);
  }
  expect(errors).toEqual([]);
});

test("spent deposits expose only idle probes, including on the smallest landscape dock", async ({page}) => {
  const s = E.make("frontier-9"), D = E.development, base = E.living(s, "base"), mine = D.mineFor(s, base),
    [ordered,free] = s.units.filter(u => u.kind === "drone" && !u.team && u.hp > 0);
  s.economy.alloy += mine.remaining;
  s.campaign.deposited += mine.remaining;
  mine.remaining = 0;
  E.commandSelection(s,[ordered.id],ordered);
  for (let i=0;i<600;i++) E.step(s);
  expect(D.miningStatus(s,mine,base).idle).toEqual([free.id]);
  expect(E.restore(s)).toBeTruthy();
  const errors = await boot(page,E.snapshot(s));
  await page.locator("#dock-shop").click();
  await page.locator("#develop-tab-economy").click();
  const card = page.locator('[data-select="'+base.id+'"]'), pick = '[data-idle-probes="'+base.id+'"]';
  await expect(card).toContainText("Истощено");
  const before = await state(page);
  for (const [width,height] of [[1440,900],[390,844],[568,320],[320,568]]) {
    await page.setViewportSize({width,height});
    await page.clock.runFor(250);
    await visibleButton(page,pick,44);
  }
  await page.locator(pick).click();
  expect((await selection(page)).ids).toEqual([free.id]);
  await expect(page.locator("#plan-repair")).toBeVisible();
  const stats = page.locator('.roster-detail[data-kind="drone"] .roster-stats');
  await expect(stats).toContainText("Груз");
  await expect(stats).toContainText("Ремонт");
  await expect(stats).not.toContainText("Урон");
  expect(await state(page)).toEqual(before);
  expect(errors).toEqual([]);
});

test("mixed production is scoped, load-balanced and cancellable through the same buttons", async ({page}) => {
  await page.setViewportSize({width:1366,height:768});
  const {s,sites,barracks:[a,b],factory} = industry();
  const errors = await boot(page,E.snapshot(s),{4:[a.id,factory.id]});
  await page.keyboard.press("F3");
  const ids = sites.map(u=>u.id);
  expect((await selection(page)).ids).toEqual(ids);
  await expect(page.locator("#joint-production")).toBeVisible();
  await expect(page.locator("#joint-production [data-train]")).toHaveCount(7);
  const rifle = page.locator('[data-train="rifle"]:visible'), at = await rifle.boundingBox();
  const item = E.development.items(s), stock = (await state(page)).economy.alloy;
  for (let n=0; n<4; n++) {
    await page.mouse.click(at.x+at.width/2,at.y+at.height/2);
    expect(await rifle.boundingBox()).toEqual(at);
  }
  await page.locator('[data-train="armored"]:visible').click();
  const jobs = (s,b) => s.units.find(u=>u.id===b.id).jobs.map(j=>j.action);
  const result = await state(page);
  expect(jobs(result,a)).toEqual(["rifle","rifle"]);
  expect(jobs(result,b)).toEqual(["rifle","rifle"]);
  expect(jobs(result,factory)).toEqual(["armored"]);
  expect(result.economy.alloy).toBe(stock - item.rifle.cost*4 - item.armored.cost);
  await page.locator("#joint-production [data-production-cancel]").click();
  expect(jobs(await state(page),factory)).toEqual([]);
  expect((await selection(page)).ids).toEqual(ids);
  await page.keyboard.press("4");
  await page.mouse.click(at.x+at.width/2,at.y+at.height/2);
  const after = await state(page);
  expect(jobs(after,a)).toHaveLength(3); expect(jobs(after,b)).toHaveLength(2);
  await expect(rifle).toHaveAttribute("aria-disabled","true");
  await page.mouse.click(at.x+at.width/2,at.y+at.height/2);
  expect(await state(page)).toEqual(after);
  await page.keyboard.press("F1");
  expect((await selection(page)).ids).toEqual([]);
  await expect(page.locator("#joint-production")).toBeHidden();
  expect(E.restore(after)).not.toBeNull();
  expect(errors).toEqual([]);
});

test("a fork keeps each group's two steps after reload", async ({page}) => {
  await page.setViewportSize({width:1550,height:940});
  const errors = await boot(page);
  await page.keyboard.press("F2");
  const path = await points(page);
  expect(path).toHaveLength(4);
  const mark = async (point, append = true) => {
    if (append) await page.keyboard.down("Shift");
    await page.mouse.click(point.x,point.y,{button:"right"});
    if (append) await page.keyboard.up("Shift");
  };
  await mark(path[0],false);
  await mark(path[1]);
  await page.keyboard.press("v");
  const groups = (await selection(page)).groups;
  await mark(path[2]);
  await page.keyboard.press("2");
  await mark(path[3]);
  await page.keyboard.press("Shift+1");
  await page.clock.runFor(100);
  const routes = s => infantry(s).map(u=>({ id:u.id,
    tags:u.nextOrders.map(q=>q.tag), steps:u.nextOrders.map(q=>[q.x,q.y]),
  }));
  const issued = routes(await state(page));
  for (const {id,tags} of issued)
    expect(tags).toEqual([1,groups[1].includes(id)?2:3]);
  expect(new Set(issued.map(q=>JSON.stringify(q.steps[1]))).size).toBe(2);
  await page.reload();
  await page.locator("#continue").click();
  await page.locator("#hud").waitFor();
  await page.keyboard.press("Tab");
  await page.clock.runFor(130);
  expect((await selection(page)).groups).toEqual(groups);
  expect(routes(await state(page))).toEqual(issued);
  expect(errors).toEqual([]);
});

test("Alt rectangle across soldiers picks the two workshops, Shift changes membership and F1 clears it", async ({page}) => {
  await page.setViewportSize({width:1550,height:940});
  const {s,barracks:[a,b],factory} = industry();
  const errors = await boot(page,E.snapshot(s));
  await page.keyboard.press("F3");
  await page.locator("#frame-squad").click();
  await page.clock.runFor(950);
  const at = p => page.evaluate(({x,y})=>SignalGame.screen(x,y),p);
  const click = async p => {
    const pos = await at(p);
    expect(await page.evaluate(p=>document.elementFromPoint(p.x,p.y)?.id,pos)).toBe("field");
    await page.mouse.click(pos.x,pos.y);
  };
  await page.keyboard.press("F1");
  await click(a);
  expect((await selection(page)).ids).toEqual([a.id]);
  await page.keyboard.down("Shift");
  await click(factory);
  await page.keyboard.up("Shift");
  expect((await selection(page)).ids).toEqual([a.id,factory.id]);
  await expect(page.locator("#joint-production [data-train]")).toHaveCount(7);
  const from = await at({x:a.x-84,y:a.y-84}), to = await at({x:b.x+72,y:a.y+44});
  await page.keyboard.down("Alt");
  await page.mouse.move(from.x,from.y);
  await page.mouse.down();
  await page.mouse.move(to.x,to.y,{steps:6});
  await page.mouse.up();
  await page.keyboard.up("Alt");
  expect((await selection(page)).ids).toEqual([a.id,b.id]);
  await expect(page.locator("#joint-production [data-train]")).toHaveCount(5);
  await page.keyboard.press("Control+5");
  await page.keyboard.press("F1");
  expect((await selection(page)).ids).toEqual([]);
  await page.keyboard.press("5");
  expect((await selection(page)).ids).toEqual([a.id,b.id]);
  await page.keyboard.press("Escape");
  expect((await selection(page)).ids).toEqual([]);
  expect(errors).toEqual([]);
});

test("local minimap shows the district and appends orders in the same world coordinates", async ({page}) => {
  await page.setViewportSize({width:1366,height:768});
  const errors = await boot(page);
  await page.keyboard.press("F2");
  await page.clock.runFor(250);
  const mini = page.locator("#minimap-canvas");
  const [a,b] = await mini.evaluate(el => {
    const { geometry:g, markers } = SignalGame.diagnostics().minimap, box = el.getBoundingClientRect();
    if (!g.local || g.width/g.scale>3550 || g.height/g.scale>3500) return [];
    const free = [];
    for (let x=box.width*.34; x<box.width-10; x+=12) for (let y=20; y<box.height-12; y+=12) {
      const w = SignalMiniMap.unproject(g,x,y);
      if (!w || !SignalEngine.free(w.x,w.y,52,SignalEngine.navigation(SignalGame.snapshot())) ||
          markers.some(u=>u.unitId && Math.hypot(u.x-w.x,u.y-w.y)<320) ||
          free.some(p=>Math.hypot(p.wx-w.x,p.wy-w.y)<520)) continue;
      free.push({x:box.x+x,y:box.y+y,wx:w.x,wy:w.y});
      if (free.length===2) return free;
    }
    return free;
  });
  expect(b).toBeTruthy();
  await page.mouse.click(a.x,a.y,{button:"right"});
  await page.keyboard.down("Shift");
  await page.mouse.click(b.x,b.y,{button:"right"});
  await page.keyboard.up("Shift");
  for (const u of infantry(await state(page))) {
    expect(u.nextOrders).toHaveLength(1);
    expect(Math.hypot(u.nextOrders[0].x-b.wx,u.nextOrders[0].y-b.wy)).toBeLessThan(80);
  }
  expect(errors).toEqual([]);
});

test.describe("reinforced touch squad", () => {
  test.use({viewport:{width:375,height:667},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  test("army count, shop and undo keep distinct targets through tablet rotation and live combat", async ({page}) => {
    const s = E.make("frontier-11"), rifle = E.living(s, "rifle");
    for (let i=0; i<19; i++)
      s.units.push({ ...structuredClone(rifle), id: ++s.seq, x: 345 + (i % 5) * 40, y: 2100 + Math.floor(i / 5) * 36 });
    const army = infantry(s).map(u=>u.id);
    expect(E.orders.issue(s,army,{x:1120,y:2320}).allowed).toBe(true);
    expect(E.orders.issue(s,army,{x:1500,y:2520},null,{append:true}).queued).toBe(true);
    E.refreshRecon(s);
    const errors = await boot(page, E.snapshot(s));
    await page.locator("#army-shortcut").tap();
    await page.clock.runFor(250);
    expect((await selection(page)).ids).toHaveLength(22);
    for (const [width, height] of [[375,667], [320,568], [568,320], [1024,768]]) {
      await page.setViewportSize({width,height});
      for (const mode of ["tactical","playing"]) {
        if (await isActive(page) !== mode) await page.keyboard.press("Tab");
        await page.clock.runFor(220);
        if (!await page.locator("#plan-undo").isVisible()) {
          await page.locator("#dock-selection").tap();
          await page.clock.runFor(140);
        }
        await visibleButton(page,"#plan-advance",44);
        await visibleButton(page,"#plan-undo",44);
        await visibleButton(page,"#dock-shop");
        const issues = await page.evaluate(() => {
          const dock = document.getElementById("command-dock").getBoundingClientRect();
          return ["dock-selection","dock-shop","plan-undo"].filter(id => {
            const button = document.getElementById(id), b = button.getBoundingClientRect();
            return b.y < dock.y - 1 || b.bottom > dock.bottom + 1 ||
              b.x < dock.x - 1 || b.right > dock.right + 1 ||
              [...button.children].some(el => {
                const c = el.getBoundingClientRect();
                return c.width > 0 && c.height > 2 && (c.left < b.left - 1 || c.right > b.right + 1);
              });
          });
        });
        expect(issues, width + " " + mode).toEqual([]);
      }
    }
    expect(errors).toEqual([]);
  });
});

for (const [width,height] of [[844,390],[390,844],[568,320],[320,568]]) {
  test.describe("touch " + width + "x" + height, () => {
    test.use({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1});
    test("one wounded soldier can be sent, recalled and admitted without a medic", async ({page}) => {
      const s = clinic(), [u] = infantry(s);
      u.hp = 48;
      const errors = await boot(page, E.snapshot(s), {1:[u.id]});
      await page.locator('[data-control-group="1"]').tap();
      const treat = page.locator("#plan-treat"), exit = page.locator('.roster-detail [data-care="exit"]');
      await visibleButton(page, "#plan-treat", 44);
      await treat.tap();
      await expect(treat).toBeHidden();
      await expect(exit).toHaveText("Отменить лечение");
      await expect(page.locator("#notice")).toContainText("На лечение в экстрактор");
      await expect(page.locator("#notice")).not.toHaveClass(/visible/);
      await visibleButton(page, '.roster-detail [data-care="exit"]', 44);
      await exit.tap();
      expect(infantry(await state(page))[0].care).toBeUndefined();
      await treat.tap();
      await page.locator("#tactical").tap();
      await page.clock.runFor(3850);
      expect(await isActive(page)).toBe("playing");
      const patient = infantry(await state(page))[0];
      expect(patient.care.inside).toBe(true);
      expect(patient.hp).toBeGreaterThan(48);
      await expect(treat).toBeHidden();
      await expect(exit).toHaveText("Выйти из экстрактора");
      await visibleButton(page, '.roster-detail [data-care="exit"]', 44);
      await exit.tap();
      expect(infantry(await state(page))[0].care).toBeUndefined();
      expect((await selection(page)).ids).toEqual([u.id]);
      expect(errors).toEqual([]);
    });
    test("whole squad, split, merge and plan from one command pad", async ({page}) => {
      const errors = await boot(page);
      await page.locator("#army-shortcut").tap();
      await page.clock.runFor(250);
      const all = (await selection(page)).ids;
      expect(all.length).toBeGreaterThanOrEqual(3);
      for (const key of ["advance","chain","patrol","split"]) await visibleButton(page,"#plan-"+key,44);
      for (const key of ["undo","stop","detach","auto","treat","mine","repair"])
        await expect(page.locator("#plan-"+key)).toBeHidden();
      await page.locator("#plan-split").tap();
      const split = await selection(page);
      expect(split.ids).toEqual(split.groups[1]);
      await hold(page,'[data-control-group="2"]');
      expect(new Set((await selection(page)).ids)).toEqual(new Set(all));
      await visibleButton(page,"#plan-detach",44);
      await expect(page.locator("#plan-auto")).toBeHidden();
      await page.locator("#plan-chain").tap();
      await page.clock.runFor(200);
      await visibleButton(page,"#order-cancel",44);
      expect((await page.locator("#command-dock").boundingBox()).height).toBeLessThanOrEqual(60);
      const path = await points(page);
      expect(path.length).toBeGreaterThanOrEqual(2);
      for (const p of path.slice(0,2)) await page.touchscreen.tap(p.x,p.y);
      await expect(page.locator("#order-cancel")).toContainText("Готово");
      await expect(page.locator("#order-cancel .done-mark")).toBeVisible();
      await expect(page.locator("#order-cancel .clear-mark")).toBeHidden();
      await page.locator("#order-cancel").tap();
      await expect(page.locator("#order-cancel .clear-mark")).toBeVisible();
      await expect(page.locator("#order-cancel .done-mark")).toBeHidden();
      const moved = infantry(await state(page));
      for (const u of moved) {
        expect(u.autoCare).toBeUndefined();
        expect(u.nextOrders).toHaveLength(1);
      }
      await page.locator("#plan-patrol").tap();
      await page.clock.runFor(100);
      const [to] = await points(page);
      await page.touchscreen.tap(to.x,to.y);
      for (const u of infantry(await state(page))) {
        expect(u.patrol.stops).toHaveLength(2);
        expect(u.nextOrders).toBeUndefined();
      }
      expect(errors).toEqual([]);
    });
    test("assault command uses a single drag and can stay armed through a touch route", async ({page}) => {
      const errors = await boot(page);
      await page.locator("#army-shortcut").tap();
      await page.clock.runFor(250);
      const button = page.locator("#plan-advance"), undo = page.locator("#plan-undo");
      await visibleButton(page,"#plan-advance",44);
      const input = await page.context().newCDPSession(page);
      const drag = async (end, source = button, kind = "advance") => {
        await page.clock.runFor(250);
        const b = await source.boundingBox(), [to] = await points(page);
        expect(to).toBeTruthy();
        for (const [type, touchPoints] of [
          ["touchStart", [{ id:2,x:b.x+b.width/2,y:b.y+b.height/2 }]],
          ["touchMove", [{ id:2,x:to.x,y:to.y }]], [end, []],
        ]) {
          await input.send("Input.dispatchTouchEvent", { type, touchPoints });
          await page.clock.runFor(60);
          if (type === "touchMove") {
            await expect(page.locator("#touch-order")).toHaveText(kind === "advance" ? "С боем" : "Патруль");
            await expect(page.locator("#touch-order")).toHaveAttribute("data-kind",kind);
          }
        }
      };
      await drag("touchCancel");
      expect(infantry(await state(page)).some(u=>u.advance)).toBe(false);
      await drag("touchEnd", page.locator("#plan-patrol"), "patrol");
      expect(infantry(await state(page)).every(u => u.patrol && !u.advance)).toBe(true);
      await page.locator("#plan-stop").tap();
      await expect(page.locator("#plan-stop")).toBeHidden();
      await drag("touchEnd");
      expect(infantry(await state(page)).every(u=>u.advance)).toBe(true);
      await page.locator("#plan-chain").tap(); await button.tap();
      await page.clock.runFor(150);
      await expect(button).toHaveAttribute("aria-pressed","true");
      expect((await page.locator("#command-dock").boundingBox()).height).toBeLessThanOrEqual(60);
      for (const p of (await points(page)).slice(0,2)) await page.touchscreen.tap(p.x,p.y);
      await page.clock.runFor(100);
      await visibleButton(page,"#plan-undo",44);
      await undo.tap();
      await page.locator("#order-cancel").tap();
      await expect(button).toHaveAttribute("aria-pressed","false");
      for (const u of infantry(await state(page))) {
        expect(u.advance).toBeTruthy();
        expect(u.nextOrders.map(p => p.kind)).toEqual(["advance"]);
      }
      await page.locator("#tactical").tap();
      await page.clock.runFor(250);
      await expect(page.locator("#command-dock")).toHaveAttribute("data-strip","compact");
      await visibleButton(page,"#plan-advance",44);
      await expect(page.locator("#plan-patrol")).toBeHidden();
      await drag("touchEnd");
      expect(infantry(await state(page)).every(u => u.advance && !u.nextOrders)).toBe(true);
      await input.detach();
      expect(errors).toEqual([]);
    });

    test("repair controls fit and affect only the selected drones in pause and combat", async ({page}) => {
      const {s} = industry();
      const ids = s.units.filter(u => u.kind === "drone" && !u.team && u.hp > 0).slice(0,2).map(u=>u.id);
      expect(ids).toHaveLength(2);
      const errors = await boot(page, E.snapshot(s), {1:ids, 2:ids.slice(0,1)});
      const toggled = async () => (await state(page)).units.filter(u => u.manualRepair).map(u => u.id);
      for (const n of [1,2]) {
        await page.locator('[data-control-group="' + n + '"]').tap();
        if (!await page.locator("#plan-repair").isVisible()) await page.locator("#dock-selection").tap();
        await page.clock.runFor(125);
        await visibleButton(page,"#plan-repair",44);
        await visibleButton(page,"#order-cancel",44);
        const repair = page.locator("#plan-repair");
        await expect(repair).toHaveText("Авторемонт");
        expect(await repair.evaluate(el => el.scrollWidth <= el.clientWidth + 1 &&
          el.scrollHeight <= el.clientHeight + 1)).toBe(true);
        await repair.tap();
        await page.clock.runFor(125);
        await expect(repair).toHaveAttribute("aria-pressed", String(n === 2));
        if (n === 1) {
          expect(await toggled()).toEqual(ids);
          await page.locator("#tactical").tap();
          expect(await isActive(page)).toBe("playing");
        } else expect(await toggled()).toEqual(ids.slice(1));
      }
      expect(errors).toEqual([]);
    });
    test("hold the army counter for production, drill down and return to all barracks", async ({page}) => {
      const {s,sites,barracks} = industry();
      const errors = await boot(page,E.snapshot(s));
      await hold(page, "#army-shortcut");
      expect((await selection(page)).ids).toEqual(sites.map(u=>u.id));
      const buttons = page.locator("#command-dock .dock-header button:visible");
      const covered = await buttons.evaluateAll(items=>items.filter(button=>{
        const b=button.getBoundingClientRect();
        return !button.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
      }).map(button=>button.id));
      expect(covered).toEqual([]);
      const card = '[data-train="rifle"]:visible';
      await visibleButton(page,card,44);
      const pos = await page.locator(card).boundingBox();
      for (let i=0; i<2; i++) await page.touchscreen.tap(pos.x+pos.width/2,pos.y+pos.height/2);
      expect(await page.locator(card).boundingBox()).toEqual(pos);
      const built = await state(page);
      expect(barracks.map(b=>built.units.find(u=>u.id===b.id).jobs.length)).toEqual([1,1]);
      await visibleButton(page,"[data-only-producer]");
      await page.locator("[data-only-producer]").tap();
      await page.clock.runFor(110);
      const all = '[data-all-producers="barracks"]:visible';
      await visibleButton(page,all);
      await page.locator(all).tap();
      expect((await selection(page)).ids).toEqual(barracks.map(u=>u.id));
      await expect(page.locator("#joint-production [data-train]")).toHaveCount(5);
      await expect(page.locator('[data-train="armored"]')).toHaveCount(0);
      await visibleButton(page,"#order-move",44);
      await visibleButton(page,"#order-cancel",44);
      await page.locator("#order-move").tap();
      await page.clock.runFor(80);
      expect((await selection(page)).command).toBe(true);
      const [to] = await points(page);
      expect(to).toBeTruthy();
      await page.touchscreen.tap(to.x,to.y);
      const routed = await state(page);
      const rallies = barracks.map(b=>routed.units.find(u=>u.id===b.id).rally);
      expect(rallies[0]).toBeTruthy();
      expect(rallies[0]).toEqual(rallies[1]);
      expect(rallies[0]).not.toEqual(built.units.find(u=>u.id===barracks[0].id).rally);
      expect((await selection(page)).command).toBe(false);
      await page.locator("#order-cancel").tap();
      expect((await selection(page)).ids).toEqual([]);
      expect(errors).toEqual([]);
    });
  });
}
