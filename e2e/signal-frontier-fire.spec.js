"use strict";
const { test, expect } = require("@playwright/test");
const E = require("../game-source/signal-frontier/src/engine.js");

test.use({ viewport: { width: 1366, height: 768 } });

async function play(page, renderer = "canvas") {
  await page.clock.install({ time: new Date("2031-02-01T10:00:00Z") });
  await page.clock.pauseAt(new Date("2031-02-01T10:00:01Z"));
  await page.addInitScript(save => {
    localStorage.setItem("signal-frontier-v1", JSON.stringify({ save, settings: { volume: 0 } }));
  }, E.snapshot(E.make(E.front.profile)));
  await page.goto("/games/signal-frontier/?renderer=" + renderer);
  await page.locator("#continue").click();
  await expect(page.locator("#hud")).toBeVisible();
  expect(await page.evaluate(() => SignalGame.renderer().active)).toBe(renderer);
  await page.clock.runFor(250);
  return () => page.evaluate(() => {
    const s = SignalGame.snapshot();
    return { shots: s.shots, ammo: s.ammo, cool: SignalEngine.hero(s).cool,
      bolt: s.bullets.find(b => b.team === 0), mode: SignalGame.mode() };
  });
}

for (const renderer of ["canvas", "pixel"])
test("a click entirely between steps fires once at its own bearing in " + renderer, async ({ page }) => {
  const read = await play(page, renderer);
  await page.mouse.click(970, 305);
  await page.mouse.move(400, 420);
  expect((await read()).shots).toBe(0);
  await page.clock.runFor(40);
  const shot = await read();
  expect(shot).toMatchObject({ shots: 1, ammo: 11 });
  expect(shot.bolt.vx).toBeGreaterThan(0);
  expect(shot.bolt.vy).toBeLessThan(0);
  // Too early for a second round. A tap just before recovery is accepted
  // on the first legal step and cannot speed the gun up.
  await page.mouse.click(970, 305);
  await page.clock.runFor(100);
  expect((await read()).shots).toBe(1);
  await page.mouse.click(970, 305);
  await page.clock.runFor(16);
  expect((await read()).shots).toBe(1);
  await page.clock.runFor(70);
  expect(await read()).toMatchObject({ shots: 2, ammo: 10 });
  await page.clock.runFor(240);
  expect((await read()).shots).toBe(2);
});

test("releasing just after a stalled sprite frame preserves the second held shot", async ({ page }) => {
  const read = await play(page, "pixel");
  await page.mouse.move(970, 305);
  await page.mouse.down();
  await page.clock.runFor(94);
  const before = await read();
  expect(before.shots).toBe(1);
  expect(before.cool).toBeGreaterThan(.05);
  expect(before.cool).toBeLessThan(.1);
  // One late callback spans the weapon becoming ready. A release before
  // the following callback must not remove or duplicate this round.
  await page.clock.fastForward(100);
  await page.mouse.up();
  expect(await read()).toMatchObject({ shots: 2, ammo: 10 });
  await page.clock.runFor(200);
  expect(await read()).toMatchObject({ shots: 2, ammo: 10 });
});

test("capture loss, pause and reload discard shots and holding keeps the weapon cadence", async ({ page }) => {
  const read = await play(page);
  await page.locator("#field").evaluate(el => {
    el.addEventListener("gotpointercapture", e => el.releasePointerCapture(e.pointerId), { once: true });
  });
  await page.mouse.move(970, 305);
  await page.mouse.down();
  await page.mouse.move(975, 305);
  await page.mouse.move(980, 305);
  await page.mouse.up();
  await page.clock.runFor(50);
  expect((await read()).shots).toBe(0);
  await page.mouse.click(970, 305);
  await page.keyboard.press("Tab");
  expect((await read()).mode).toBe("tactical");
  await page.keyboard.press("Tab");
  await page.clock.runFor(100);
  expect((await read()).shots).toBe(0);
  await page.mouse.down();
  await page.clock.runFor(460);
  await page.mouse.up();
  expect(await read()).toMatchObject({ shots: 3, ammo: 9 });
  await page.keyboard.press("KeyR");
  await page.mouse.click(970, 305);
  for (let i = 0; i < 13; i++) await page.clock.fastForward(100);
  expect(await read()).toMatchObject({ shots: 3, ammo: 12 });
});
