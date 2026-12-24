"use strict";

const { test, expect } = require("@playwright/test");
const { E, field, fund, findSite } = require("../tests/helpers/signal-frontier-construction.cjs");
const { clinic } = require("../tests/helpers/signal-frontier-medic.cjs");
const { revealPoint } = require("./helpers/signal-frontier-selection.cjs");

test.use({
  viewport: { width:390, height:844 },
  hasTouch:true, isMobile:true, deviceScaleFactor:2,
});

// Ease the idle camera in 100 ms steps, the same upper bound as the game loop.
// Render each gesture at the normal cadence, even on a software WebGL runner.
async function settleCamera(page, ms) {
  while (ms >= 100) {
    await page.clock.fastForward(100);
    ms -= 100;
  }
  if (ms) await page.clock.runFor(ms);
}

async function boot(page, { save, renderer = "pixel", settings, warmup = 1600 } = {}) {
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.clock.install({ time:new Date("2031-02-01T10:00:00Z") });
  await page.clock.pauseAt(new Date("2031-02-01T10:00:01Z"));
  await page.addInitScript(data => {
    if (!localStorage.getItem("signal-frontier-v1"))
      localStorage.setItem("signal-frontier-v1", JSON.stringify(data));
  }, { save, settings:{ volume:0, ...settings } });
  await page.goto("/games/signal-frontier/?renderer=" + renderer);
  await page.locator(save ? "#continue" : "#start").tap();
  await page.locator("#hud").waitFor();
  if (renderer === "pixel" && warmup >= 1000) await settleCamera(page, warmup);
  else await page.clock.runFor(warmup);
  const cdp = await page.context().newCDPSession(page);
  const tick = ms => page.clock.runFor(ms);
  const hit = async (target, id = 1) => {
    const b = await page.locator(target).boundingBox();
    return { x:b.x + b.width / 2, y:b.y + b.height / 2, id };
  };
  const tap = async target => { await page.locator(target).tap(); await tick(100); };
  const touch = async (phase, touchPoints = [], ms = 34) => {
    await cdp.send("Input.dispatchTouchEvent", { type:"touch" + phase, touchPoints });
    if (ms) await tick(ms);
  };
  const action = () => page.evaluate(() => {
    const s = SignalGame.snapshot(), hero = SignalEngine.hero(s), pick = SignalGame.selection(),
      chosen = s.units.filter(u => pick.ids.includes(u.id));
    return {
      mode:SignalGame.mode(), selected:pick.ids.length, issuing:pick.command, shots:s.shots,
      orders:chosen.filter(u => u.order).length,
      following:chosen.filter(u => u.order?.followId === hero.id).length,
      x:hero.x, y:hero.y, angle:hero.angle,
    };
  });
  return { errors, tick, hit, tap, touch, action };
}

for (const renderer of ["pixel", "canvas"])
  test("two fingers hold the map under their midpoint and keep a pending order in " + renderer, async ({ page }) => {
    const { tap, touch, action, errors } = await boot(page, { renderer });
    await tap("#army-shortcut");
    await tap("#order-move");
    const camera = () => page.evaluate(() => {
      const h = SignalEngine.hero(SignalGame.snapshot());
      return { ...SignalGame.screen(h.x, h.y), scale:SignalGame.camera().scale };
    });
    // A two-finger camera gesture must not re-query the frozen battle or
    // rebuild the order panel. The next order must retire that observation.
    await page.evaluate(() => {
      const observe = SignalEngine.observe, activity = window.cameraActivity = { observations:0, writes:0 };
      SignalEngine.observe = (...args) => {
        activity.observations++;
        return observe(...args);
      };
      const observer = new MutationObserver(list => { activity.writes += list.length; });
      for (const id of ["field-alloy", "objective-text", "selection-content"])
        observer.observe(document.getElementById(id), { childList:true, characterData:true, subtree:true });
    });
    const before = await camera(), { x, y } = before;
    await touch("Start", [{ id:1, x:x-45, y }, { id:2, x:x+45, y }]);
    for (let i=1; i<=8; i++) {
      const dy = y + 2*i, radius = 45 + 5*i;
      await touch("Move", [{ id:1, x:x-radius, y:dy }, { id:2, x:x+radius, y:dy }], 16);
    }
    await touch("End", [], 700);
    const after = await camera();
    expect(after.scale / before.scale).toBeCloseTo(170/90, 2);
    expect(Math.hypot(after.x-x, after.y-y-16)).toBeLessThan(1);
    expect(await page.evaluate(() => cameraActivity)).toEqual({ observations:0, writes:0 });
    expect(await action()).toMatchObject({ selected:3, issuing:true, orders:0 });
    await expect(page.locator("#touch-order")).toBeHidden();
    // A real tap commonly slips a few pixels. The endpoint remains adjustable.
    await touch("Start", [{ id:1, x:266, y:218 }]);
    await touch("Move", [{ id:1, x:280, y:218 }]);
    await touch("End");
    expect(await action()).toMatchObject({ issuing:false, orders:3, shots:0 });
    expect(await page.evaluate(() => cameraActivity.observations)).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });

test("pinch, even after a one-finger drag, preserves the chosen construction square", async ({ page }) => {
  const s = field();
  fund(s, 500);
  const plot = findSite(s, "barracks"), { tap, touch, tick, errors } = await boot(page, { save:s });
  await tap("#tactical");
  await tap("#dock-shop");
  await tap("#develop-tab-build");
  await tap("#develop-barracks");
  const point = await revealPoint(page, plot);
  await page.touchscreen.tap(point.x, point.y);
  await tick(100);
  await expect(page.locator("#placement-confirm")).toBeEnabled();
  const a = { id:1, x:150, y:165 }, b = { id:2, x:295, y:230 };
  await touch("Start", [a]);
  a.y += 65;
  await touch("Move", [a]);
  await touch("Start", [a,b]);
  await touch("Move", [{ ...a, x:112 }, { ...b, x:342 }]);
  await touch("End");
  expect(await page.evaluate(() => SignalGame.snapshot().economy.spent)).toBe(0);
  await tap("#placement-confirm");
  const built = await page.evaluate(() => SignalGame.snapshot().units.filter(u => u.kind === "barracks"));
  expect(built).toHaveLength(1);
  expect(built[0]).toMatchObject({ x:plot.x, y:plot.y });
  expect(errors).toEqual([]);
});

for (const [width, height] of [[320,568], [844,390]])
  test(`one drag from the order button previews, cancels and follows in both modes ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const { tap, touch, tick, hit, action, errors } = await boot(page);
    const reticle = page.locator("#touch-order");
    for (const live of [false,true]) {
      if (live) { await tap("#tactical"); await settleCamera(page, 1200); }
      await tap("#army-shortcut");
      const button = await hit("#order-move");
      const aim = await page.evaluate(() => {
        const h = SignalEngine.hero(SignalGame.snapshot()), at = SignalGame.screen(h.x,h.y);
        const top = Math.max(...[".objective",".topbar"].map(q => document.querySelector(q).getBoundingClientRect().bottom)) + 12;
        return { id:1, x:at.x, y:at.y+Math.min(at.y-top,50)-Math.min(4,SignalGame.camera().scale*6) };
      });
      const drag = async () => {
        await touch("Start", [button]);
        await touch("Move", [aim], 90);
        await expect(reticle).toHaveText("Следовать");
        await expect(reticle).toHaveAttribute("data-kind", "follow");
        expect((await action()).following).toBe(0);
      };
      await drag();
      await touch("Cancel");
      await expect(reticle).toBeHidden();
      await drag();
      await touch("Move", [button]);
      await touch("End");
      expect(await action()).toMatchObject({ issuing:false, selected:3, following:0 });
      if (!live) {
        await drag();
        await touch("Start", [aim, { id:2, x:width*.62, y:height*.42 }]);
        await touch("End");
        expect(await action()).toMatchObject({ selected:3, following:0, issuing:false });
      }
      await drag();
      await touch("End");
      await expect(reticle).toBeHidden();
      expect(await action()).toMatchObject({ following:3, shots:0, issuing:false });
      if (!live) {
        // Replace the follow order so the live drag has to commit again.
        await tap("#order-move");
        await page.touchscreen.tap(width*.61, Math.round(aim.y-52));
        await tick(80);
        expect(await action()).toMatchObject({ following:0, issuing:false });
      }
    }
    expect(errors).toEqual([]);
  });

test("precision band, sustained trigger, contact release, flick and cancelled fire", async ({ page }) => {
  const { tap, touch, tick, hit, action, errors } = await boot(page, { renderer:"canvas" });
  await tap("#tactical");
  const p = await hit("#aim-stick span"), sight = page.locator("#aim-guide"),
    at = distance => [{ ...p, x:p.x + distance }];
  await touch("Start", [p]);
  await touch("Move", at(7), 420);
  expect((await action()).shots).toBe(0);
  await expect(sight).toHaveJSProperty("hidden", false);
  await expect(sight).not.toHaveClass(/firing/);
  await touch("Move", at(26), 380);
  await expect(sight).toHaveClass(/firing/);
  const shots = (await action()).shots;
  expect(shots).toBeGreaterThanOrEqual(2);
  await touch("Move", at(15));
  await expect(sight).toHaveClass(/firing/);
  await touch("Move", at(10));
  await expect(sight).not.toHaveClass(/firing/);
  const stopped = (await action()).shots;
  await touch("End", [], 300);
  expect((await action()).shots).toBe(stopped);
  await expect(sight).toBeHidden();
  // Both contacts end between simulation steps. Only a deliberate release may fire.
  for (const phase of ["Cancel","End"]) {
    await touch("Start", [p], 0);
    await touch("Move", [{ ...p, y:p.y-52 }], 0);
    await touch(phase, [], 0);
    await tick(250);
    const after = await action();
    expect(after.shots).toBe(stopped + (phase === "End" ? 1 : 0));
    if (phase === "End") expect(Math.sin(after.angle)).toBeLessThan(-.98);
  }
  await page.touchscreen.tap(p.x, p.y);
  await tick(250);
  expect((await action()).shots).toBe(stopped + 2);
  expect(errors).toEqual([]);
});

test("second thumb can choose, inspect and order a squad while moving, and pause stops the stick", async ({ page }) => {
  const { tap, touch, hit, action, errors } = await boot(page, { renderer:"canvas" });
  await tap("#tactical");
  const start = await hit("#move-stick span"), held = { ...start, x:start.x+40 };
  const button = async id => {
    const second = await hit(id, 2);
    await touch("Start", [held, second]);
    await touch("End", [second], 70);
  };
  await touch("Start", [start]);
  await touch("Move", [held], 75);
  const initial = await action(), panel = page.locator("#command-dock");
  await button("#army-shortcut");
  expect(await action()).toMatchObject({ selected:3, shots:0 });
  await expect(panel).toHaveAttribute("data-strip","compact");
  await button("#dock-selection");
  await expect(panel).toHaveAttribute("data-strip","open");
  await button("#dock-selection");
  await expect(panel).toHaveAttribute("data-strip","compact");
  await button("#order-move");
  expect(await action()).toMatchObject({ issuing:true, shots:0 });
  await button("#order-cancel");
  expect(await action()).toMatchObject({ issuing:false, shots:0 });
  await expect(page.locator("#move-stick")).toHaveClass(/active/);
  expect((await action()).x).toBeGreaterThan(initial.x);
  await button("#tactical");
  await touch("End");
  await expect(page.locator("#move-stick")).not.toHaveClass(/active|engaged/);
  expect(await action()).toMatchObject({ mode:"tactical", selected:3, shots:0 });
  expect(errors).toEqual([]);
});

for (const [width,height] of [[844,390],[390,844],[568,320],[320,568]]) {
  test("order pad stays open through a split while the other thumb moves " + width + "x" + height, async ({page}) => {
    await page.setViewportSize({width,height});
    const save = clinic(), panel = page.locator("#command-dock"),
      { tap, touch, hit, action, errors } = await boot(page,{save,renderer:"canvas",warmup:300});
    await tap("#army-shortcut");
    await expect(panel).toHaveAttribute("data-strip","compact");
    await tap("#dock-selection");
    const start = await hit("#move-stick span"), held = {...start,x:start.x+24};
    await touch("Start",[start]);
    await touch("Move",[held],120);
    const before = await action();
    const press = async selector => {
      await expect(page.locator(selector)).toBeVisible();
      const finger = await hit(selector,2);
      await touch("Start",[held,finger]);
      await touch("End",[finger],110);
      await expect(page.locator("#move-stick")).toHaveClass(/active/);
    };
    await press("#plan-split");
    await expect(panel).toHaveAttribute("data-strip","open");
    await press("#plan-auto");
    await expect(page.locator("#plan-auto")).toHaveAttribute("aria-pressed","true");
    await press('[data-control-group="2"]');
    await expect(page.locator("#plan-auto")).toHaveAttribute("aria-pressed","false");
    await press('[data-control-group="1"]');
    await expect(page.locator("#plan-auto")).toHaveAttribute("aria-pressed","true");
    await press("#select-army");
    await expect(panel).toHaveAttribute("data-strip","open");
    const after = await action();
    expect(after.selected).toBe(before.selected);
    expect(after.x).toBeGreaterThan(before.x);
    expect(after.shots).toBe(before.shots);
    await press("#dock-selection");
    await press('[data-control-group="1"]');
    await expect(panel).toHaveAttribute("data-strip","compact");
    await touch("End");
    await expect(page.locator("#move-stick")).not.toHaveClass(/active|engaged/);
    expect(errors).toEqual([]);
  });
}

test("second thumb can recall groups and pick a fighter without interrupting the movement stick", async ({ page }) => {
  const save = E.make("frontier-9", { resources:2, arc:true }),
    ids = save.units.filter(u => u.kind === "rifle" && u.hp > 0).map(u => u.id),
    controlGroups = Object.fromEntries(Array.from({ length:10 }, (_, i) => [(i+1)%10, ids.slice(0, i%3+1)])),
    settings = { leftHand:true, controlGroups };
  const { tap, touch, hit, action, errors } = await boot(page, { save, settings, renderer:"canvas", warmup:320 });
  await tap("#army-shortcut");
  const p = await hit("#move-stick span"), held = { ...p, x:p.x+32 };
  await touch("Start", [p]);
  await touch("Move", [held], 75);
  const initial = await action();
  expect(initial.selected).toBe(3);
  const press = async (target, slide = false) => {
    const b = await hit(target, 2);
    await touch("Start", [held, b]);
    if (slide) {
      await touch("Move", [held, { ...b, x:b.x+32 }]);
      await touch("Move", [held, b]);
    }
    await touch("End", [b], 90);
  };
  await press('[data-control-group="1"]', true);
  expect((await action()).selected).toBe(3);
  await press('[data-control-group="1"]');
  expect((await action()).selected).toBe(1);
  await press('[data-control-group="2"]');
  expect((await action()).selected).toBe(2);
  const finger = await hit('[data-control-group="5"]', 2), swipe = { ...finger, x:finger.x-108 };
  await touch("Start", [held, finger]);
  await touch("Move", [held, swipe]);
  await touch("End", [swipe]);
  expect(await page.locator("#control-groups").evaluate(el => el.scrollLeft)).toBeGreaterThan(80);
  expect((await action()).selected).toBe(2);
  await press("#dock-selection");
  await press('[data-member="' + ids[1] + '"]');
  expect(await page.evaluate(() => SignalGame.selection().ids)).toEqual([ids[1]]);
  await expect(page.locator("#move-stick")).toHaveClass(/active/);
  expect((await action()).x).toBeGreaterThan(initial.x);
  await touch("End");
  expect(await action()).toMatchObject({ mode:"playing", selected:1, shots:0 });
  expect(errors).toEqual([]);
});

test("pinning from the phone keeps individual squads across a reload and returns straight to orders", async ({ page }) => {
  await page.setViewportSize({ width:320, height:568 });
  const { tap, tick, action, errors } = await boot(page, { renderer:"canvas", warmup:320 }),
    pin = page.locator("#pin-group"),
    picked = () => page.evaluate(() => SignalGame.selection());
  await tap("#army-shortcut");
  const { ids } = await picked();
  await tap("#pin-group");
  await expect(pin).toHaveAccessibleName("Открепить группу 1");
  await tap('[data-member="' + ids[0] + '"]');
  await tap("#pin-group");
  expect((await picked()).groups).toEqual({ 1:ids, 2:[ids[0]] });
  await tap('[data-control-group="1"]');
  await tap("#pin-group");
  expect(await picked()).toMatchObject({ ids, groups:{ 2:[ids[0]] } });
  await expect(page.locator('[data-control-group="1"]')).toHaveCount(0);
  expect(await action()).toMatchObject({ shots:0, orders:0, mode:"tactical" });
  await page.reload();
  await page.locator("#continue").tap();
  await page.locator("#hud").waitFor();
  await tick(160);
  await tap('[data-control-group="2"]');
  await expect(pin).toBeHidden();
  await tap("#tactical");
  await expect(pin).toHaveAccessibleName("Открепить группу 2");
  await tap("#order-move");
  await expect(pin).toBeHidden();
  await tap("#order-cancel");
  await tap("#pin-group");
  expect((await picked()).ids).toEqual([ids[0]]);
  expect((await picked()).groups).toEqual({});
  await expect(page.locator("#control-groups")).toBeHidden();
  expect(errors).toEqual([]);
});

test("the tenth phone slot is 0 and a full row never overwrites a keyboard group", async ({ page }) => {
  await page.setViewportSize({ width:568, height:320 });
  const save = E.make("frontier-9"), soldier = save.units.find(u => u.kind === "rifle").id,
    controlGroups = Object.fromEntries(Array.from({ length:9 }, (_, i) => [i+1, [soldier]]));
  const { tap, errors } = await boot(page, { save, settings:{ controlGroups }, renderer:"canvas", warmup:220 });
  await tap("#tactical");
  await tap("#army-shortcut");
  const ids = await page.evaluate(() => SignalGame.selection().ids);
  await tap("#pin-group");
  await expect(page.locator("#pin-group")).toHaveAccessibleName("Открепить группу 0");
  await expect(page.locator('[data-control-group="0"]')).toBeInViewport({ ratio:.95 });
  await tap('[data-member="' + ids[1] + '"]');
  await expect(page.locator("#pin-group")).toBeHidden();
  await expect(page.locator("#plan-detach")).toBeHidden();
  expect(await page.evaluate(() => SignalGame.selection().groups)).toEqual({ ...controlGroups, 0:ids });
  await tap('[data-control-group="0"]');
  expect(await page.evaluate(() => SignalGame.selection().ids)).toEqual(ids);
  await expect(page.locator("#pin-group")).toHaveAccessibleName("Открепить группу 0");
  await tap("#pin-group");
  expect(await page.evaluate(() => SignalGame.selection().groups)).toEqual(controlGroups);
  expect(errors).toEqual([]);
});

test("the movement ring stays usable after opening the roster beside a saved group", async ({ page }) => {
  await page.setViewportSize({ width:320, height:568 });
  const { tap, tick, hit, touch, action, errors } = await boot(page, { renderer:"canvas", warmup:320 });
  await tap("#army-shortcut");
  await tap("#pin-group");
  await tap("#tactical");
  await tap("#dock-selection");
  const centre = await hit("#move-stick span"), edge = { ...centre, x:centre.x+29 };
  await touch("Start", [edge]);
  await touch("Move", [{ ...edge, y:edge.y-29 }], 190);
  await expect(page.locator("#move-stick")).toHaveClass(/active/);
  await touch("End");
  expect(await action()).toMatchObject({ shots:0, selected:3 });
  for (const [width, height] of [[768,1024],[896,504]]) {
    await page.setViewportSize({ width, height });
    await tick(180);
    const aim = await hit("#aim-stick span");
    const b = await page.locator("#control-groups").boundingBox();
    expect(b.x+b.width < aim.x-40 || b.y > aim.y+40).toBe(true);
  }
  expect(errors).toEqual([]);
});

test("landscape cutouts leave the map tools, squad commands and return to combat accessible", async ({ page }) => {
  await page.setViewportSize({ width:568, height:320 });
  const { tap, tick, errors } = await boot(page, { renderer:"canvas", warmup:320 });
  const session = await page.context().newCDPSession(page);
  await session.send("Emulation.setSafeAreaInsetsOverride", { insets:{ left:44, right:44, bottom:21, top:0 } });
  await tick(240);
  const scope = page.locator("#minimap-panel"), start = await scope.boundingBox();
  // On this size the legend close target is directly over the play button.
  // A compatibility click must not hit the button exposed on release.
  await tap("#minimap-key");
  await tap("#minimap-key-close");
  await expect(page.locator("#minimap-legend")).toBeHidden();
  expect(await page.evaluate(() => SignalGame.mode())).toBe("tactical");
  for (const selected of [false,true]) {
    if (selected) await tap("#army-shortcut");
    const panel = await page.locator("#command-dock").boundingBox(),
      mini = await page.locator("#minimap-panel").boundingBox();
    expect(mini).toEqual(start);
    expect(mini.x).toBeGreaterThanOrEqual(44);
    expect(mini.y).toBeLessThanOrEqual(10);
    expect(mini.x+mini.width).toBeLessThan((await page.locator(".topbar").boundingBox()).x);
    expect(mini.y+mini.height).toBeLessThan(panel.y);
    expect(panel.x).toBeCloseTo(mini.x, 0);
    expect(panel.x+panel.width).toBeLessThanOrEqual(568-44);
    expect(panel.y+panel.height).toBeLessThanOrEqual(320-21);
    for (const id of ["tactical","map-overview","collapse-deck",...(selected ? ["pin-group","frame-squad","follow-scout"] : [])]) {
      expect(await page.locator("#"+id).evaluate(el => {
        const b = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
      })).toBe(true);
    }
  }
  await tap("#tactical");
  await expect(page.locator("#move-stick")).toBeVisible();
  expect(await scope.boundingBox()).toEqual(start);
  await tap("#dock-selection");
  expect(await scope.boundingBox()).toEqual(start);
  expect(errors).toEqual([]);
});

test("handedness, aim assistance and travel persist without changing the saved operation", async ({ page }) => {
  const { tap, tick, touch, hit, action, errors } = await boot(page, { renderer:"canvas" });
  await tap("#menu-button");
  await tap("#menu-tab-settings");
  for (const [width, height] of [[320,568],[568,320],[390,844]]) {
    await page.setViewportSize({ width, height });
    await tick(120);
    const panel = page.locator("#settings-content");
    expect(await panel.evaluate(el => {
      const area = el.getBoundingClientRect();
      return Array.from(el.querySelectorAll("input, button, a")).every(c => {
        const b = c.getBoundingClientRect();
        return b.top >= area.top-1 && b.bottom <= area.bottom+1 &&
          c.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
      });
    })).toBe(true);
  }
  const short = '[data-travel="30"]';
  await tap("#touch-left");
  await tap("#touch-assist");
  await tap(short);
  await tap("#settings-back");
  await tap("#tactical");
  await tick(400);
  const left = await hit("#aim-stick span");
  expect(left.x).toBeLessThan(110);
  await touch("Start", [left]);
  await touch("Move", [{ ...left, x:left.x+16 }], 125);
  await touch("End");
  expect((await action()).shots).toBe(1);
  await tap("#menu-button");
  await page.reload();
  await page.locator("#continue").tap();
  await page.locator("#hud").waitFor();
  await tick(120);
  expect(await action()).toMatchObject({ mode:"playing", shots:1 });
  expect((await hit("#aim-stick span")).x).toBeCloseTo(left.x, 0);
  await tap("#menu-button");
  await tap("#menu-tab-settings");
  await expect(page.locator("#touch-left")).toBeChecked();
  await expect(page.locator("#touch-assist")).not.toBeChecked();
  await expect(page.locator(short)).toHaveAttribute("aria-pressed","true");
  expect(errors).toEqual([]);
});

for (const leftHand of [false,true])
  test("rotation keeps thumb targets clear, resets input and preserves selection, leftHand=" + leftHand, async ({ page }) => {
    const { tap, tick, touch, hit, action, errors } = await boot(page, { renderer:"canvas", settings:{leftHand} });
    await tap("#tactical");
    const centers = () => Promise.all(["#move-stick span","#aim-stick span"].map(id => hit(id)));
    const unobstructed = async () => {
      const bad = await page.evaluate(() => {
        const ids = ["move-stick","aim-stick","field-journal","menu-button","tactical","dash","reload",
          "dock-selection","dock-shop","order-move","order-cancel","select-army","army-shortcut",
          "minimap-canvas","map-overview","map-center","minimap-key"];
        return ids.filter(id => {
          const el = document.getElementById(id), pad = el.matches(".stick"),
            b = (pad ? el.querySelector("span") : el).getBoundingClientRect();
          if (!b.width) return false;
          const x = b.x+b.width/2, y = b.y+b.height/2;
          const offsets = pad ? [0,36,-36] : [0];
          return offsets.some(d => !el.contains(document.elementFromPoint(x+d,y)) ||
            !el.contains(document.elementFromPoint(x,y+d)));
        });
      });
      expect(bad).toEqual([]);
    };
    for (const [width,height] of [[320,568],[568,320],[640,510],[844,390],[390,844]]) {
      await page.setViewportSize({ width, height });
      await tick(270);
      if ((await action()).selected) await tap("#order-cancel");
      await unobstructed();
      const anchors = await centers();
      expect(anchors[0].x > anchors[1].x).toBe(leftHand);
      await tap("#army-shortcut");
      await unobstructed();
      expect(await centers()).toEqual(anchors);
      const dock = await page.locator("#command-dock").boundingBox();
      expect(dock.height).toBe(48);
      await tap("#dock-selection");
      await unobstructed();
      await tap("#dock-selection");
    }
    const p = await hit("#aim-stick span");
    await touch("Start", [p]);
    await touch("Move", [{ ...p, y:p.y-45 }], 270);
    await page.setViewportSize({ width:844,height:390 });
    await tick(100);
    const shots = (await action()).shots;
    expect(shots).toBeGreaterThan(0);
    await touch("End", [], 270);
    expect(await action()).toMatchObject({ selected:3, shots });
    await expect(page.locator("#aim-stick")).not.toHaveClass(/engaged|active|firing/);
    await tap("#order-move");
    await page.setViewportSize({ width:390, height:844 });
    await tick(250);
    await expect(page.locator("#order-move")).toHaveAttribute("aria-pressed","false");
    expect(await action()).toMatchObject({ selected:3, shots, issuing:false });
    await unobstructed();
    expect(errors).toEqual([]);
  });

test("assistance brackets a visible enemy, releases on a turn and honours the manual setting", async ({ page }) => {
  const save = E.make("frontier-9", { resources:2, arc:true }),
    enemy = save.units.find(u => u.kind === "sentinel");
  Object.assign(enemy, { x:620, y:2390.5, cool:0, think:0, angle:Math.PI });
  Object.assign(enemy.ai, { home:{ x:620, y:2390.5 }, raid:false, goal:null });
  E.refreshRecon(save);
  expect(E.fireClear(E.hero(save),enemy) && E.visible(save,0,enemy)).toBe(true);
  const { tap, touch, hit, action, errors } = await boot(page, { save, warmup:320 }),
    sight = page.locator("#aim-guide"), p = await hit("#aim-stick span");
  const sightEnemy = async () => {
    await touch("Start", [p]);
    await touch("Move", [{ ...p, x:p.x+11 }], 90);
    await expect(sight).toHaveJSProperty("hidden", false);
    expect((await action()).shots).toBe(0);
  };
  await sightEnemy();
  await expect(sight).toHaveClass(/locked/);
  await touch("Move", [{ ...p, y:p.y-11 }], 90);
  await expect(sight).not.toHaveClass(/locked/);
  await touch("End");
  await tap("#menu-button");
  await tap("#menu-tab-settings");
  await tap("#touch-assist");
  await tap("#settings-back");
  await sightEnemy();
  await expect(sight).not.toHaveClass(/locked/);
  await touch("Cancel");
  expect(errors).toEqual([]);
});

test("in landscape the pickup, roster and thumb controls remain reachable together", async ({ page }) => {
  const save = E.make("frontier-9");
  for (const u of save.units) if ((u.team && u.kind!=="citadel") || u.kind==="drone") u.hp=0;
  save.campaign.camps.forEach(c => c.reserve=0);
  const pos = save.caches[0];
  Object.assign(E.hero(save), { x:pos.x, y:pos.y+40 });
  E.refreshRecon(save);
  await page.setViewportSize({ width:844, height:390 });
  const { tap, touch, tick, hit, errors } = await boot(page, { save, settings:{ leftHand:true }, renderer:"canvas" });
  await tap("#army-shortcut");
  for (const [width, height] of [[844,390],[568,320],[915,364],[768,1024]]) {
    await page.setViewportSize({ width,height });
    await tick(200);
    for (const expanded of [false,true]) {
      if (expanded) await tap("#dock-selection");
      const aim = await hit("#aim-stick span");
      const dash = await hit("#dash");
      expect(Math.abs(aim.x - dash.x)).toBeLessThan(72);
      const map = await page.locator("#minimap-panel").boundingBox(),
        pickup = await page.locator("#interact").boundingBox();
      expect(map.x).toBeLessThan(16);
      expect(map.y).toBeLessThan(16);
      expect(map.x + map.width <= pickup.x || map.y + map.height <= pickup.y).toBe(true);
      for (const sel of ["#interact","#dash","#reload","#dock-selection","#order-move"]) {
        expect(await page.locator(sel).evaluate(el => {
          const b = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
        })).toBe(true);
      }
    }
    await tap("#dock-selection");
  }
  // Exercise an actual pickup with the short landscape layout still open.
  await page.setViewportSize({ width:568, height:320 });
  await tick(200);
  await expect(page.locator("#interact-key")).toHaveText("Взять");
  await touch("Start", [await hit("#interact")], 310);
  const progress = await page.locator("#interact").evaluate(e => parseFloat(e.style.getPropertyValue("--cooldown")));
  expect(progress).toBeGreaterThan(0);
  expect(progress).toBeLessThan(100);
  await tick(1100);
  await touch("End");
  expect(await page.evaluate(() => SignalGame.snapshot().caches[0].taken)).toBe(true);
  expect(errors).toEqual([]);
});
