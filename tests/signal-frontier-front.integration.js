"use strict";
// Optional full operation. Only normal player orders, fixed simulation steps
// and save/restore are used. The common approach is played once, then both
// endings are played from independent copies of the same field checkpoint.
const assert = require("node:assert/strict");
const E = require("../game-source/signal-frontier/src/engine.js");

function pilot(s, firing = true) {
  const hero = E.hero(s);
  const own = kind => s.units.filter(u => !u.team && u.hp > 0 && (!kind || u.kind === kind));
  const army = () => own().filter(u => u.group > 0);
  const east = () => army().filter(u => u.x > 10000);
  const guard = () => army().filter(u => u.x < 3000);
  const time = () => Math.round(s.t) + " s";

  function tick(input = {}) {
    assert.equal(s.status, "playing", time());
    if (firing && !input.interact && hero.cool <= .02 && !s.reload) {
      // The scout only ever fires on visible, unobstructed targets.
      const target = s.units.filter(u => u.hp > 0 && u.team && E.dist(hero, u) < 671 &&
        E.visible(s, 0, u) && E.fireClear(hero, u))
        .sort((a, b) => E.dist(hero, a) - E.dist(hero, b))[0];
      if (target) {
        input.aim = { x: target.x, y: target.y };
        input.fire = true;
      }
    }
    const before = s.front.stage;
    E.step(s, input);
    if (before !== s.front.stage || Math.round(s.t / E.DT) % 600 === 0)
      assert.ok(E.restore(E.snapshot(s)), "checkpoint at " + time());
    if (before !== s.front.stage)
      console.log(time(), E.front.stages[before].name, "waves", s.campaign.squadSeq);
  }
  function wait(seconds, input = {}) {
    for (let i = 0; i < Math.round(seconds / E.DT) && s.status === "playing"; i++) tick({ ...input });
  }
  function until(ready, description) {
    for (let i = 0; i < 500 / E.DT; i++) {
      if (ready()) return;
      tick();
    }
    assert.fail(description + " at " + time());
  }
  function walk(point) {
    for (let i = 0; i < 1600; i++) {
      const d = E.dist(hero, point);
      if (d < 2.8) return true;
      tick({ x: (point.x - hero.x) / d, y: (point.y - hero.y) / d });
      if (i > 8 && E.dist(hero, point) > d - .01) return false;
    }
    return false;
  }
  function run(x, y) {
    for (let i = 0; i < 8; i++) {
      const path = E.pathTo(hero, { x, y }, 14);
      if (path.length && path.every(walk)) return;
      const a = Math.atan2(y - hero.y, x - hero.x) + (i % 2 ? -1.5 : 1.5);
      wait(.35, { x: Math.cos(a), y: Math.sin(a) });
    }
    assert.fail("scout cannot reach " + x + ", " + y + " at " + time());
  }
  function send(units, x, y) {
    assert.ok(E.orderUnits(s, units.map(u => u.id), x, y), "march at " + time());
  }
  function advance(units, x, y, scoutX, scoutY, duration = 0) {
    send(units, x, y);
    run(scoutX, scoutY);
    wait(duration);
  }
  function funds(action) {
    const item = E.development.items(s)[action];
    return s.economy.alloy >= item.cost && s.economy.matter >= item.matter;
  }
  function buy(action, amount = 1, producer) {
    for (let i = 0; i < amount; i++) {
      until(() => funds(action) && E.supplyStatus(s, action, producer?.id).allowed, action);
      const result = E.purchase(s, action, producer?.id);
      assert.ok(result.allowed, action + " at " + time() + " " + result.reason);
    }
  }
  function build(kind, x, y, turn = 0) {
    until(() => funds(kind), kind);
    const result = E.purchase(s, kind, { x, y, turn });
    assert.ok(result.allowed, kind + " at " + time() + " " + result.reason);
    return own(kind).find(u => u.id === result.buildingId);
  }
  return { own, army, east, guard, wait, until, run, send, advance, buy, build,
    openFire() { firing = true; } };
}

function approach() {
  const s = E.make(E.front.profile), p = pilot(s, false);
  const { own, army, east, buy, build, send, advance, run, wait, until } = p;
  const base = E.living(s, "base");
  const push = (...args) => advance(army(), ...args);
  const cache = (x, y) => { run(x, y); wait(1.3, { interact: true }); };

  // Build two local mining teams and break the northern garrison.
  buy("drone", 2, base);
  cache(560, 2120);
  push(880, 2360, 760, 2340, 8);
  const west = build("outpost", 600, 2560, 2);
  push(860, 1980, 940, 1850, 10);
  push(700, 1380, 680, 1600, 8);
  cache(600, 1440);
  build("barracks", 460, 2820);
  until(() => !west.build, "west mine");
  buy("drone", 5, west);
  push(900, 760, 940, 1180, 6);
  cache(1040, 960);
  run(810, 590);
  wait(5);
  send(army(), 840, 520);
  const north = build("outpost", 960, 600);
  buy("rifle", 3);
  buy("network");
  p.openFire();
  push(1680, 510, 1520, 610, 4);
  run(1700, 480);
  wait(10);
  push(2200, 500, 2060, 460, 3);
  send(army(), 2790, 450);
  wait(1);
  run(2370, 445);
  wait(7);
  run(2450, 670);
  wait(12);

  // The siege needs matter, a foundry and the command upgrade.
  buy("drone", 4, north);
  push(2170, 1770, 2180, 1440, 4);
  run(2200, 1840);
  wait(4);
  buy("defense", 1, west);
  run(1250, 2140);
  wait(8);
  run(1100, 2330);
  wait(8);
  send(army(), 1150, 2110);
  build("condenser", 1100, 2500, 2);
  buy("rifle", 3);
  buy("defense", 1, base);
  buy("medic", 2);
  send(army().filter(u => u.y > 2400), 1120, 2200);
  const factory = build("foundry", 420, 1960, 1);
  run(1100, 2250);
  buy("armored", 3);
  buy("command");
  send(army(), 1120, 2110);
  wait(10);
  push(1700, 3130, 1520, 3070, 9);
  push(2270, 3340, 1930, 3280, 12);
  push(2650, 3260, 2270, 3270, 19);
  push(2970, 3340, 2450, 3150, 7);
  push(2900, 2200, 2510, 2380, 9);
  push(3150, 1900, 2740, 1970, 6);
  build("outpost", 2160, 2000);
  wait(23);
  run(3160, 1880);
  wait(4);
  buy("artillery");
  buy("defense", 1, north);

  // Fund a second production line with local ore.
  push(4360, 690, 4310, 760, 7);
  push(5260, 1160, 5220, 1240, 4);
  const kiln = build("outpost", 5040, 1080, 1);
  build("logistics", 2040, 2440);
  wait(8);
  buy("drone", 3, kiln);
  buy("artillery");
  push(5630, 1270, 5560, 1270, 22);
  build("arsenal", 1900, 2160);
  wait(8);
  push(6120, 820, 6110, 820, 22);
  buy("weapons");
  push(6970, 790, 6780, 960, 14);
  push(7380, 850, 7250, 720, 18);
  push(8020, 780, 7850, 820, 9);
  buy("armor");
  push(7560, 2380, 7560, 2260, 12);
  const forge = build("foundry", 7320, 2100, 2);
  push(7410, 3580, 7380, 3470, 16);
  push(7810, 3760, 7390, 3620, 18);
  push(7070, 2480, 7150, 2530);
  build("logistics", 5240, 1360, 2);
  buy("defense", 1, kiln);
  const forward = build("barracks", 7100, 2260, 1);
  buy("drone", 3, kiln);
  send(army(), 7280, 2160);
  buy("artillery", 1, forge);
  buy("hack");
  buy("medic", 2, forward);
  buy("armored", 1, forge);
  buy("shield", 2, forward);

  // Leave two riflemen on the north antenna while clearing the south.
  push(8880, 1020, 8890, 950, 18);
  buy("artillery", 1, forge);
  push(9730, 1040, 9610, 880, 12);
  push(11000, 910, 11000, 890, 9);
  push(11560, 850, 11420, 860, 14);
  push(11980, 780, 11590, 780, 18);
  push(11440, 760, 11300, 800, 18);
  const [first, , third] = own("rifle");
  const flank = (...args) => advance(army().filter(u => u !== first && u !== third), ...args);
  flank(12400, 2260, 12360, 2260, 12);
  flank(12340, 3750, 12240, 3420, 8);
  flank(12020, 4010, 12260, 3640, 14);
  flank(10960, 4120, 11100, 3980, 30);

  // Establish a forward base and keep a reserve on the western roads.
  const rifles = own("rifle").slice(0, 4);
  send(rifles, 11220, 845);
  const vanguard = () => army().filter(u => !rifles.includes(u));
  advance(vanguard(), 13800, 4100, 13610, 3940, 8);
  // Leave the eastern barracks footprint clear even if both medics survive.
  advance(vanguard(), 13780, 2760, 13940, 2780, 8);
  // Protect the builders at the northern crossing until the convoy passes.
  // Keep the reserve on this job while the vanguard takes the southern road.
  send(rifles, 10080, 1340);
  const south = () => east().filter(u => !rifles.includes(u));
  const outpost = build("outpost", 13560, 2480, 1);
  const barracks = build("barracks", 14020, 2580, 1);
  build("logistics", 13440, 2320);
  buy("artillery", 2, factory);
  advance(south(), 13980, 3930, 13890, 3770, 9);
  advance(south(), 15980, 4010, 15750, 4090, 12);
  advance(south(), 16450, 4110, 16060, 4110, 32);
  send(rifles.filter(u => u.hp > 0), 10320, 930);
  wait(4);
  send(army().filter(u => u.x < 2000), 910, 2380);
  buy("artillery", 1, factory);
  buy("drone", 3, outpost);
  advance(east(), 17060, 2210, 17050, 2400, 14);
  assert.ok(E.construction.assign(s, barracks.id).allowed);
  advance(east(), 17010, 2730, 17050, 2840, 12);
  until(() => !barracks.build, "eastern barracks");
  build("logistics", 13560, 2320, 1);
  buy("medic", 1, barracks);
  buy("rifle", 4, barracks);
  buy("medic", 1, barracks);
  buy("rifle", 2, barracks);
  assert.equal(s.front.stage, 3);
  return E.snapshot(s);
}

function finish(snapshot, route) {
  const s = E.restore(snapshot);
  assert.ok(s);
  const { own, army, guard, east, advance, send, wait, buy, run } = pilot(s);
  const ahead = x => army().filter(u => u.x > x);
  if (route === "infiltration") {
    // Reinforcements travel north on the western side of the jammer,
    // the scout moves up its eastern side. Both forces meet at the terminal.
    const relief = () => ahead(13000).filter(u => u.x < 15000);
    const push = (...args) => advance(ahead(13000), ...args);
    send(relief(), 14340, 810);
    advance(ahead(16000), 17540, 2670, 17440, 2690, 29);
    send(relief(), 14640, 780);
    advance(ahead(16000), 17360, 1120, 17300, 1250, 16);
    send(relief(), 14360, 790);
    wait(22);
    advance(ahead(15200), 16640, 730, 17030, 800, 9);
    send(ahead(13000), 16240, 770);
    wait(13);
    push(15980, 570, 16800, 640);
    wait(5, { interact: true });
    assert.ok(s.terminal.alarm && E.living(s, "jammer"));
    push(18200, 880, 17900, 750, 32);
    push(19500, 940, 18660, 960, 18);
    push(20110, 940, 18940, 1060, 22);
    push(21420, 1160, 20500, 1050, 12);
    push(21580, 2480, 21310, 1100, 15);
  } else {
    assert.equal(route, "siege");
    const push = (...args) => advance(east(), ...args);
    send(east(), 16990, 2590);
    wait(31);
    send(east(), 17010, 2080);
    wait(22);
    advance(east(), 17000, 1620, 17100, 1780, 12);
    push(16600, 2320, 17020, 2140, 22);
    push(16080, 2340, 16840, 2230, 22);
    push(15750, 2340, 16420, 2290, 14);
    push(18100, 2490, 17550, 2200, 28);
    send(guard(), 1010, 1610);
    buy("armored", 1, own("foundry")[0]);
    buy("rifle", 3, own("barracks")[0]);
    send(east(), 18230, 2460);
    wait(21);
    push(18440, 1090, 18260, 990, 13);
    push(19470, 930, 18700, 950, 16);
    send(guard(), 1260, 1470);
    push(19820, 940, 19400, 980, 9);
    push(20100, 960, 19600, 1100, 18);
    // Enter at firing distance. Fall back to the marked point while the
    // citadel is concealed, then focus it when the scout has a clear view.
    const assault = (x, y, scoutX, scoutY, duration) => {
      const citadel = E.living(s, "citadel"), ids = east().map(u => u.id);
      if (citadel && !E.shielded(s) && E.visible(s, 0, citadel))
        assert.ok(E.attackUnits(s, ids, citadel.id));
      else assert.ok(E.orders.issue(s, ids, { x, y }, null, { advance: true }).allowed);
      if (duration) { run(scoutX, scoutY); wait(duration); }
    };
    assault(19940, 1700, 19700, 1200, 18);
    assault(19900, 1950, 19940, 1620, 18);
    send(guard(), 930, 1680);
    buy("rifle", 3, own("barracks")[0]);
    assault(19940, 2110, 19940, 1950, 12);
    assault(19940, 2370);
    wait(14);
    assert.ok(!E.living(s, "citadel"), "Clear the citadel before entering the last district");
    push(20640, 2490, 20100, 2490, 9);
    send(guard(), 740, 2120);
    push(21100, 2470, 20670, 2510, 9);
    push(21580, 2520, 21250, 2480, 6);
  }
  wait(160);
  assert.equal(s.status, "won", route);
  assert.equal(s.front.approach, route);
  assert.equal(s.front.marks.length, 5);
  assert.equal(!!E.living(s, "citadel"), route === "infiltration");
  assert.ok(E.living(s, "base") && E.hero(s).hp > 0);
  assert.ok(E.restore(E.snapshot(s)));
  console.log(route, Math.round(s.t), "seconds, HQ", Math.round(E.living(s, "base").hp));
}

const routes = process.env.SIGNAL_QA_ROUTE ? [process.env.SIGNAL_QA_ROUTE] : ["siege", "infiltration"];
const checkpoint = approach();
for (const route of routes) finish(checkpoint, route);
