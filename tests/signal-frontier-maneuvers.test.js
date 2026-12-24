"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { E, foundryField, train, place, frames } = require("./helpers/signal-frontier-armored.cjs");
const { graduate } = require("./helpers/signal-frontier-medic.cjs");
const { build, fund } = require("./helpers/signal-frontier-construction.cjs");
const Q = E.orders, advance = { advance: true }, append = { append: true };
const point = (x, y) => ({ x, y }), soldiers = s => s.units.filter(Q.army),
  ids = units => units.map(u => u.id);
function save(s) {
  const snapshot = E.snapshot(s), restored = E.restore(snapshot);
  assert.ok(restored, "operation can resume mid-order");
  assert.deepEqual(restored, snapshot);
  return restored;
}
function until(s, fn, max = 1800) {
  for (let i = 0; i < max && !fn(); i++) E.step(s);
  assert.ok(fn(), "stuck at " + s.t);
}
function range(units) {
  let nearest = Infinity;
  for (let i = 1; i < units.length; i++) for (let j = 0; j < i; j++)
    nearest = Math.min(nearest, E.dist(units[i], units[j]));
  return nearest;
}
// Independent lens-area calculation. The percentage is relative to the
// smaller soldier, including a rifle beside a much larger armoured vehicle.
function overlap(a, b) {
  const d = E.dist(a, b), r = E.C[a.kind].r, R = E.C[b.kind].r;
  if (d >= r + R) return 0;
  if (d <= Math.abs(R-r)) return 1;
  const first = Math.acos((d*d + r*r - R*R) / (2*d*r)),
    second = Math.acos((d*d + R*R - r*r) / (2*d*R)),
    twiceArea = Math.sqrt((r+R+d) * (r+R-d) * (d+R-r) * (d+r-R));
  return (r*r*first + R*R*second - twiceArea/2) / (Math.PI * Math.min(r, R) ** 2);
}
function checkContacts(team) {
  for (let i = 0; i < team.length; i++) for (let j = 0; j < i; j++) {
    const fraction = overlap(team[i], team[j]);
    assert.ok(fraction <= .15 + 1e-8, "body overlap " + fraction + " for " + team[i].id + "/" + team[j].id);
  }
}
// A controlled traffic and volley fixture. The real first barrier, soldier
// footprints, fog and weapon rules all apply. Full saves are exercised below.
function column(count = 12) {
  const s = E.make("frontier-11"), troops = soldiers(s);
  for (const u of s.units) if (u.team && u.kind !== "citadel") u.hp = 0;
  for (const camp of s.campaign.camps) camp.reserve = 0;
  while (troops.length < count) {
    const u = structuredClone(troops[0]);
    u.id = ++s.seq; troops.push(u); s.units.push(u);
  }
  troops.forEach((u, i) => place(u, 408 - Math.floor(i / 4) * 40, 2260 + (i % 4 - 1.5) * 38));
  E.refreshRecon(s);
  return { s, troops, team: ids(troops) };
}

test("flat stretches and ramps agree with every original ten-unit step and footprint sample", () => {
  const rim = Array.from({ length: 12 }, (_, i) =>
    point(Math.cos(i * Math.PI / 6), Math.sin(i * Math.PI / 6)));
  function sampled(g, a, b, r) {
    const n = Math.max(1, Math.ceil(E.dist(a, b) / 10));
    let previous = g.height(a.x, a.y);
    for (let i = 0; i <= n; i++) {
      const x = a.x + (b.x - a.x) * i / n, y = a.y + (b.y - a.y) * i / n, z = g.height(x, y);
      if (z < 0 || Math.abs(z - previous) > 5) return false;
      for (const p of rim) {
        const height = g.height(x + r * p.x, y + r * p.y);
        if (height < 0 || Math.abs(height - z) > r * .45 + 2) return false;
      }
      previous = z;
    }
    return true;
  }
  const overlap = E.terrain.create({ links: [
    { x: 705, y: 1497, w: 111, h: 311, from: 1, to: 2, axis: "x" },
    { x: 708, y: 1440, w: 140, h: 400, from: 2, to: 1, axis: "y" },
  ] });
  for (const g of [E.terrain, E.east.geometry(), E.arc.geometry(), E.front.geometry(), overlap]) {
    let count = 0;
    for (const { x, y, w, h } of g.links) {
      for (const r of [12, 14, 20, 24, 27, 40]) {
        for (const [a, b] of [
          [point(x - 160, y + h / 2), point(x + w + 160, y + h / 2)],
          [point(x + w / 2, y + h + 160), point(x + w / 2, y - 160)],
          [point(x + r, y + r), point(x + w - r, y + h - r)],
          [point(x + w - r + 1e-8, y + h / 2), point(x + r, y + r - 1e-8)],
        ]) {
          const result = g.travel(a, b, r);
          assert.equal(result, sampled(g, a, b, r), "link at " + [x, y, r]);
          if (result) count++;
        }
      }
    }
    assert.ok(count > 0);
  }
});

test("long marches use precisely the directed links of the construction graph in the same order", () => {
  const s = E.make("frontier-11"), nav = E.navigation(s),
    { cols, edges, directions } = E.construction.lanes(nav), offsets = [1, -1, cols, -cols];
  assert.equal(directions.length, edges.length);
  for (let k = 0; k < edges.length; k++) {
    if (!edges[k]) { assert.equal(directions[k], 0); continue; }
    let i = 0;
    for (let d = 0; d < offsets.length; d++)
      if (directions[k] & (1 << d)) assert.equal(k + offsets[d], edges[k][i++]);
    assert.equal(i, edges[k].length);
  }
});

test("old highlands and free construction operations retain the original marching order", () => {
  for (const profile of ["frontier-7", "frontier-8"]) {
    const s = E.make(profile), army = soldiers(s);
    assert.ok(E.orderUnits(s, ids(army), 600, 2500));
    assert.deepEqual(army.map(u => u.order), [point(600,2518), point(618,2482), point(582,2482)]);
    const twin = save(s);
    frames(s, 100); frames(twin, 100);
    assert.deepEqual(E.snapshot(s), E.snapshot(twin));
  }
});

for (const [count, x, y] of [[12, 1100, 2260], [24, 1250, 2470]]) {
  test(count + " soldiers clear a barrier without stacking, pushing or extra speed", () => {
    const { s, troops, team } = column(count);
    assert.ok(E.orderUnits(s, team, x, y));
    const map = E.navigation(s), def = E.C.rifle, goals = troops.map(u => ({ ...u.order }));
    let nearest = Infinity;
    for (let i = 0; i < 500 && troops.some(u => u.path.length); i++) {
      const positions = troops.map(u => point(u.x, u.y));
      E.step(s);
      nearest = Math.min(nearest, range(troops));
      for (const [j, u] of troops.entries()) {
        assert.ok(E.travelClear(positions[j], u, def.r, map));
        assert.ok(E.dist(positions[j], u) <= def.speed * E.DT + 1e-6);
      }
    }
    assert.ok(nearest >= 1.8 * def.r, "formation collapsed, distance " + nearest);
    assert.ok(troops.every((u, i) => !u.path.length && E.dist(u, goals[i]) < .01));
    assert.equal(new Set(goals.map(p => p.x + "/" + p.y)).size, troops.length);
  });
}

test("a forced attack finds separate firing positions, even at a corner or with several ranks", () => {
  for (const [x, count] of [[1050, 12], [1390, 12], [1390, 24]]) {
    const { s, troops, team } = column(count), foe = s.units.find(u => u.kind === "bastion");
    place(foe, x, 2260);
    // Keep the stationary test target alive until the last rank reaches it.
    foe.hp = 50000; foe.cool = 100;
    place(E.hero(s), x + 50, 2150);
    E.refreshRecon(s);
    assert.ok(E.attackUnits(s, team, foe.id));
    const fired = new Set();
    for (let i = 0; i < 800; i++) {
      E.step(s);
      for (const b of s.bullets) if (!b.team) {
        const u = troops.find(v => v.id === b.owner);
        if (!fired.has(u.id)) assert.ok(E.fireClear(u, foe), "shot into cover");
        fired.add(u.id);
      }
      if (x === 1390) {
        assert.ok(range(troops) >= 1.8 * E.C.rifle.r, "the attack collapsed into one file");
        if (count === 12 && i === 329) assert.equal(fired.size, count, "front rank took a detour");
      }
      if (fired.size === count && troops.every(u => !u.path.length)) break;
    }
    assert.equal(fired.size, count);
    assert.ok(troops.every(u => !u.path.length && E.fireClear(u, foe) && u.target.id === foe.id));
    assert.ok(range(troops) >= 2 * E.C.rifle.r);
  }
});

test("eight successive graduates fan out around their flag or the same scout without moving older escorts", () => {
  for (const follow of [false, true]) {
    const s = foundryField(), barracks = E.living(s, "barracks"), hero = E.hero(s);
    fund(s, 1500);
    if (follow) {
      place(hero, 915, 2560); E.refreshRecon(s);
      assert.ok(E.commandSelection(s, [barracks.id], hero, hero.id));
    }
    const flag = { ...barracks.rally }, first = train(s, "rifle", 1)[0];
    frames(s, 720);
    const original = { ...first.order }, origin = point(first.x, first.y),
      team = [first, ...train(s, "rifle", 7)];
    frames(s, 720);
    assert.deepEqual(barracks.rally, flag);
    assert.deepEqual(first.order, original);
    assert.ok(E.dist(first, origin) < .1);
    assert.ok(range(team) >= 2 * E.C.rifle.r);
    assert.ok(team.every(u => !u.path.length && E.dist(u, flag) < 130));
    if (follow) assert.ok(team.every(u => u.order.followId === hero.id));
    else assert.ok(E.dist(first, flag) < .1);
    save(s);
  }
});

test("two buildings share a rally and reserve slots for reinforcements still on the road", () => {
  const s = foundryField(), a = E.living(s, "barracks");
  fund(s, 1800);
  const b = build(s, "barracks", E.hero(s), 1), flag = point(1260, 2520);
  assert.ok(E.commandSelection(s, [a.id, b.id], flag));
  const first = s.seq;
  for (let i = 0; i < 3; i++)
    for (const factory of [a, b]) assert.ok(E.purchase(s, "rifle", factory.id).allowed);
  frames(s, Math.ceil(a.jobs[0].remaining / E.DT) + 2);
  const wave = state => soldiers(state).filter(u => u.id > first && u.kind === "rifle");
  assert.equal(wave(s).length, 2);
  assert.ok(wave(s).every(u => u.path.length));
  assert.ok(range(wave(s).map(u => u.order)) >= 2 * E.C.rifle.r);
  const resume = save(s);
  until(resume, () => wave(resume).length === 6 && wave(resume).every(u => !u.path.length), 3600);
  assert.ok(range(wave(resume)) >= 2 * E.C.rifle.r);
  assert.ok(wave(resume).every(u => E.dist(u, flag) <= 80));
  save(resume);
});

test("reinforcements in other districts never pull the vanguard back to the rear approach", () => {
  const { s, troops, team } = column();
  const front = [[17004,2763],[16965,2791],[17083,2708],[17043,2736],[17032,2803],[16937,2752],[16988,2685]],
    reserves = [[14186,2580],[14108,2580],[408,2203],[368,2203],[328,2203]];
  [...front, ...reserves].forEach(([x, y], i) => place(troops[i], x, y));
  E.refreshRecon(s);
  const target = point(19770,2590), world = E.navigation(s);
  assert.ok(Q.issue(s, team, target, null, advance).advancing);
  for (const u of troops) {
    let last = u;
    for (const p of u.path) {
      assert.ok(E.travelClear(last, p, E.C[u.kind].r, world));
      last = p;
    }
    assert.ok(E.dist(last, target) < 150);
  }
  frames(s, 90);
  for (const [i, [x]] of front.entries())
    assert.ok(troops[i].x > x + 100, "front rank turned back for a distant reinforcement");
});

test("rifles meeting a fort on the march deploy, keep their original slots and resume after the fight", () => {
  for (const [count, x, y, goal] of [[12, 1390, 2260, point(1620, 2260)], [24, 1080, 2250, point(1540, 2460)]]) {
    const { s, troops, team } = column(count), foe = s.units.find(u => u.kind === "bastion");
    place(foe, x, y);
    foe.hp = 50000; foe.cool = 100;
    place(E.hero(s), x + 50, y - 110);
    E.refreshRecon(s);
    assert.ok(Q.issue(s, team, goal, null, advance).advancing);
    const goals = troops.map(u => ({ ...u.order })), fired = new Set(), world = E.navigation(s);
    for (let i = 0; i < 820; i++) {
      const positions = troops.map(u => point(u.x, u.y));
      E.step(s);
      checkContacts(troops);
      for (const [j, u] of troops.entries()) {
        assert.ok(E.dist(positions[j], u) <= E.C.rifle.speed * E.DT + 1e-6);
        assert.ok(E.travelClear(positions[j], u, E.C.rifle.r, world));
        if (u.advance?.position) assert.ok(E.fireClear({ ...u.advance.position, kind: u.kind, map: world }, foe));
      }
      for (const b of s.bullets) if (!b.team) fired.add(b.owner);
      if (fired.size === count && troops.every(u => u.advance?.hold > s.t && !u.advance.position)) break;
    }
    assert.equal(fired.size, count);
    assert.ok(troops.every(u => u.advance?.hold > s.t && !u.advance.position && E.fireClear(u, foe)));
    checkContacts(troops);
    assert.deepEqual(troops.map(u => u.order), goals);
    foe.hp = 0; E.refreshRecon(s);
    until(s, () => troops.every(u => !u.advance && !u.path.length));
    assert.ok(troops.every((u, j) => E.dist(u, goals[j]) < .01));
  }
});

test("a local firing position survives a save but not loss of sight or a new order", () => {
  for (const key of ["advance", "patrol"]) {
    const s = E.make("frontier-11"), troops = soldiers(s),
      tower = s.units.find(u => u.kind === "turret" && u.x === 2760);
    for (const u of s.units)
      if (u.team && u !== tower && u.kind !== "citadel" && E.dist(u, tower) < 1090) u.hp = 0;
    tower.cool = 3;
    troops.forEach((v, i) => place(v, 2140 - i * 45, 1950));
    E.refreshRecon(s);
    assert.ok(Q.issue(s, ids(troops), point(2980, 1950), null, { [key]: true }).allowed);
    const finder = () => troops.find(u => u[key]?.position);
    until(s, finder, 350);
    const u = finder(), before = E.snapshot(s), twin = save(s);
    assert.equal(u[key].position.id, tower.id);
    for (const change of [ { id: u.id }, { x: 200 }, { y: -50 }, { id: 0 } ]) {
      const bad = structuredClone(before);
      Object.assign(bad.units.find(v => v.id === u.id)[key].position, change);
      assert.equal(E.restore(bad), null);
    }
    frames(s, 48); frames(twin, 48);
    assert.deepEqual(E.snapshot(s), E.snapshot(twin));
    const interrupted = E.restore(before), unit = interrupted.units.find(v => v.id === u.id);
    assert.ok(Q.issue(interrupted, [u.id], point(2110, 1950)).allowed);
    assert.equal(unit[key], undefined);
    const hidden = E.restore(before), enemy = hidden.units.find(v => v.id === tower.id);
    place(enemy, 20900, 1040); E.refreshRecon(hidden); E.step(hidden);
    assert.ok(!hidden.units.find(v => v.id === u.id)[key].position);
    until(s, () => !tower.hp);
    if (key === "advance") until(s, () => troops.every(u => !u.advance));
    else until(s, () => troops.some(u => u.patrol?.index === 0));
    save(s);
  }
});

test("three soldiers reserve distinct destinations along the cliffs on each district map", () => {
  for (const profile of ["frontier-9", "frontier-10", "frontier-11"]) {
    const s = E.make(profile), army = soldiers(s), world = E.navigation(s);
    for (const [x, y] of [[1160, 960], [1340, 960], [750, 2260]]) {
      assert.ok(E.orderUnits(s, ids(army), x, y));
      const goals = army.map(u => u.order);
      assert.ok(range(goals) >= 2 * E.C.rifle.r);
      for (const u of army) {
        assert.ok(E.free(u.order.x, u.order.y, E.C.rifle.r, world));
        assert.ok(E.dist(u, u.path[0]) > 0);
        assert.ok(E.dist(u.order, point(x, y)) < 115);
        assert.ok(E.dist(u.order, u.path.at(-1)) < .01);
      }
    }
    save(s);
  }
});

test("crossing fire uses consecutive sightings only and a fired bolt never turns", () => {
  for (const mode of ["idle", "march", "stop", "hidden", "jump"]) {
    const { s, troops } = column(3), u = troops[0], runner = s.units.find(v => v.kind === "runner");
    place(u, 440, 2470);
    troops[1].cool = troops[2].cool = 20;
    u.cool = .025;
    place(runner, 760, 2450);
    runner.hp = E.C.runner.hp; runner.cool = 10;
    E.refreshRecon(s);
    if (mode !== "idle") assert.ok(Q.issue(s, [u.id], point(1240, 2470), null, advance).allowed);
    let first;
    // Drive the same crossing at the runner's actual speed in each case.
    // The enemy can also stop after the shot or vanish for a single tick.
    for (let frame = 0; frame < 26; frame++) {
      const travel = mode === "stop" ? Math.min(frame, 1) : frame;
      runner.x = 760;
      runner.y = 2450 + travel * E.C.runner.speed * E.DT + (mode === "jump" && frame ? 60 : 0);
      if (mode === "hidden" && frame === 1) place(runner, 9300, 2250);
      const y = runner.y;
      E.refreshRecon(s); E.step(s);
      const bolt = s.bullets.find(b => b.owner === u.id);
      if (mode === "hidden" && frame === 1) {
        assert.ok(!bolt && !u.advance.contact);
      }
      if (!bolt) continue;
      if (!first) {
        first = { vx: bolt.vx, vy: bolt.vy };
        if (mode === "march" || mode === "stop") assert.ok(bolt.ty > y + 40);
        else assert.equal(bolt.ty, y);
      }
      assert.equal(bolt.vx, first.vx);
      assert.equal(bolt.vy, first.vy);
    }
    assert.ok(first);
    assert.equal(runner.hp < E.C.runner.hp, mode === "march");
  }
});

function targets() {
  const { s, troops, team } = column();
  troops.forEach((u, i) => place(u, 400 - Math.floor(i / 4) * 34, 2480 + (i % 4 - 1.5) * 34));
  const contacts = s.units.filter(u => u.kind === "sentinel").slice(0, 4);
  contacts.forEach((v, i) => {
    place(v, i ? 690 : 610, [2480,2400,2480,2560][i]);
    v.hp = i ? E.C.sentinel.hp : 8; v.cool = 100; v.think = 100;
  });
  E.refreshRecon(s);
  return { s, troops, team, contacts };
}
test("a volley accounts for armour, remains lethal and respects manual focus even on a wounded enemy", () => {
  for (const [hp, focus, expected] of [[8, false, 1], [10, false, 2], [8, true, 12]]) {
    const { s, team, contacts: [v] } = targets();
    v.hp = hp;
    if (focus) assert.ok(E.attackUnits(s, team, v.id));
    E.step(s);
    const shots = s.bullets.filter(b => !b.team);
    assert.equal(shots.length, team.length);
    assert.equal(shots.filter(b => b.tx === v.x && b.ty === v.y).length, expected);
    if (!focus) assert.ok(new Set(shots.map(b => b.tx + "/" + b.ty)).size >= 2);
    frames(s, 25);
    assert.equal(v.hp, 0);
  }
});
test("an incoming bolt is considered only until it has passed or the target has left its line", () => {
  for (const miss of [false, true]) {
    const { s, troops, contacts: [v] } = targets();
    for (const u of troops.slice(1)) u.cool = 1;
    E.step(s); assert.equal(s.bullets.length, 1);
    if (miss) v.y -= 40;
    troops[1].cool = 0;
    E.refreshRecon(s); E.step(s);
    const b = s.bullets.find(b => b.owner === troops[1].id);
    assert.ok(b);
    assert.equal(b.tx === v.x && b.ty === v.y, miss);
  }
});

test("an assault engages on the way, resumes, then executes mixed Shift orders after a save", () => {
  const s = E.make("frontier-11"), units = soldiers(s), team = ids(units);
  assert.ok(Q.issue(s, team, point(1480,2480), null, advance).advancing);
  assert.ok(Q.issue(s, team, point(1650,2560), null, append).queued);
  assert.ok(Q.issue(s, team, point(1990,2450), null, { ...advance, ...append }).queued);
  until(s, () => units.every(u => u.advance?.hold > s.t + .05 && u.path.length));
  const before = units.map(u => point(u.x, u.y));
  E.step(s);
  assert.ok(units.every((u, i) => E.dist(u, before[i]) < 1e-6 && u.target === null));
  const twin = save(s);
  frames(s, 420); frames(twin, 420);
  assert.deepEqual(E.snapshot(s), E.snapshot(twin));
  assert.ok(s.kills >= 2);
  until(s, () => units.every(u => !u.advance && !u.nextOrders && !u.path.length));
  assert.ok(units.every(u => E.dist(u, point(1990,2450)) < 45));
  save(s);
});

test("disengaging, stopping and undo affect only their recipients, including during contact", () => {
  const s = E.make("frontier-11"), units = soldiers(s), team = ids(units);
  const probe = E.living(s, "drone"), probeJob = structuredClone(probe.workerTask);
  const march = ids => Q.issue(s, ids, point(1410,2470), null, advance);
  assert.equal(march([probe.id]).allowed, false);
  assert.equal(march([...team, probe.id]).count, team.length);
  assert.deepEqual(probe.workerTask, probeJob);
  until(s, () => units.every(u => u.advance?.hold > s.t));
  const [a,b,c] = units;
  assert.ok(Q.issue(s, team, point(1710,2560), null, { ...advance, ...append }).queued);
  assert.equal(Q.undo(s, [a.id]), 1);
  assert.ok(a.advance && !a.nextOrders);
  assert.ok(E.commandSelection(s, [a.id], point(310,2390)));
  assert.equal(Q.stop(s, [b.id]), 1);
  assert.ok(!a.advance && !b.advance && !b.path.length && !b.nextOrders);
  assert.ok(c.advance && c.nextOrders?.[0].kind === "advance");
  frames(s, 15);
  assert.ok(a.x < 560, "move must override contact immediately");
  save(s);
});

test("saved assaults reject forged routes, contacts, mixed batch targets and conflicting orders", () => {
  const s = E.make("frontier-11"), team = ids(soldiers(s));
  Q.issue(s, team, point(1420,2460), null, advance);
  Q.issue(s, team, point(1820,2380), null, { ...advance, ...append });
  save(s);
  for (const change of [
    (u) => { u.advance.tag = -1; },
    (u) => { u.advance.x++; },
    (u) => { u.advance.hold = 1e6; },
    (u) => { u.advance.contact = { id: u.id, x: u.x, y: u.y }; },
    (u) => { u.nextOrders[0].slot.y = -10; },
    (u) => { u.nextOrders[0].tag = u.advance.tag; },
    (u) => { u.nextOrders[0].kind = "move"; },
    (u) => { u.target = { id: 47, x: 900, y: 2400 }; },
    (u) => { delete u.order; },
  ]) {
    const data = E.snapshot(s);
    change(soldiers(data)[0]); assert.equal(E.restore(data), null, change.toString());
  }
});

let mixed;
function field() {
  if (!mixed) {
    const s = foundryField();
    train(s, "armored");
    graduate(s, "medic");
    graduate(s, "grenadier");
    const foe = E.living(s, "sentinel");
    place(foe, 980, 2490); foe.cool = 5;
    place(E.living(s, "armored"), 680, 2490);
    place(E.living(s, "medic"), 560, 2490);
    place(E.living(s, "rifle"), 650, 2520);
    place(E.living(s, "grenadier"), 655, 2450);
    E.refreshRecon(s); mixed = E.snapshot(s);
  }
  return E.restore(mixed);
}

test("escorting medics help on contact and grenadiers can wind up on a saved assault leg", () => {
  const s = field(), medic = E.living(s, "medic"), rifle = E.living(s, "rifle"),
    launcher = E.living(s, "grenadier"), foe = E.living(s, "sentinel");
  rifle.hp = 60;
  const team = [medic.id, rifle.id, launcher.id];
  assert.ok(Q.issue(s, team, point(1540,2480), null, advance).advancing);
  until(s, () => launcher.grenadeAim && medic.advance?.hold > s.t, 90);
  assert.ok(rifle.hp > 60 && medic.x < rifle.x && launcher.path.length);
  const twin = save(s);
  frames(s, 150); frames(twin, 150);
  assert.deepEqual(E.snapshot(s), E.snapshot(twin));
  until(s, () => !foe.hp, 720);
  until(s, () => !launcher.advance && !medic.advance && !rifle.advance);
  assert.ok(medic.x < rifle.x && medic.x > 1300 && launcher.x > 1300);
});

test("a legal overlap stays still and two stacked riflemen gradually clear a saved firing line", () => {
  for (const gap of [0, 18]) {
    const { s, troops, team } = column(3), [a,b,c] = troops, foe = s.units.find(v => v.kind === "bastion");
    place(foe, 1080, 2250); foe.cool = 100;
    place(a, 760, 2410); place(b, 760, 2410 + gap); place(c, 760, 2500);
    E.refreshRecon(s);
    assert.ok(Q.issue(s, team, point(1540,2460), null, advance).advancing);
    for (const u of troops) { u.advance.hold = s.t + .45; u.cool = 1; }
    assert.ok(E.fireClear(a, foe) && E.fireClear(b, foe));
    const original = overlap(a, b);
    if (gap) assert.ok(original > .14 && original < .15);
    for (let i = 0; i < 24; i++) {
      const prior = overlap(a, b), p = point(a.x, a.y);
      E.step(s);
      assert.ok(E.dist(a, p) <= E.C.rifle.speed * E.DT + 1e-6);
      assert.ok(overlap(a, b) <= prior + 1e-8);
    }
    checkContacts(troops);
    if (gap) assert.deepEqual([a.x,a.y,b.x,b.y], [760,2410,760,2410+gap]);
  }
});

test("infantry and armour pass parked allies and share a destination without pushing the occupant", () => {
  for (const kind of ["rifle", "armored"]) {
    const s = field(), u = E.living(s, kind), def = E.C[kind], nav = E.navigation(s),
      line = soldiers(s).filter(v => v.kind === "rifle" && v !== u).slice(0,2);
    for (const v of s.units) if (v.team && v.kind !== "citadel") v.hp = 0;
    if (kind === "rifle") place(E.living(s,"armored"),435,2300);
    place(u, 600, 2490); place(line[0], 900, 2490); place(line[1], 900, 2524);
    E.refreshRecon(s);
    const homes = line.map(v => point(v.x,v.y));
    for (const x of [1300,900]) {
      assert.ok(E.orderUnits(s, [u.id], x, 2490));
      for (let i = 0; i < 600 && u.path.length; i++) {
        const prior = point(u.x,u.y), heading = u.drive?.heading;
        E.step(s);
        checkContacts([u,...line]);
        assert.ok(E.travelClear(prior, u, def.r, nav));
        assert.ok(E.dist(u,prior) <= def.speed * E.DT + .051);
        if (u.drive) {
          const turn = u.drive.heading - heading;
          assert.ok(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) <= .05 + 1e-8);
        }
      }
      assert.equal(u.path.length,0);
      assert.ok(E.dist(u,point(x,2490)) <= (x === 1300 ? .01 : 53));
      assert.deepEqual(line.map(v => point(v.x,v.y)), homes);
    }
  }
});

test("a late arrival in a reserved slot does not stall the next Shift order", () => {
  const { s, troops: [u, other] } = column(3), goal = point(1200, 2490);
  place(u, 600, 2490); place(other, 900, 2320);
  assert.ok(Q.issue(s, [u.id], point(900, 2490)).allowed);
  assert.ok(Q.issue(s, [u.id], goal, null, append).queued);
  // Another squad stops in our assigned position after both orders were set.
  place(other, 900, 2490);
  let nearest = Infinity;
  for (let i = 0; i < 650 && (u.path.length || u.nextOrders); i++) {
    E.step(s);
    checkContacts([u, other]);
    nearest = Math.min(nearest, E.dist(u, other));
  }
  assert.ok(nearest <= E.C.rifle.r * 2);
  assert.deepEqual(point(other.x, other.y), point(900, 2490));
  assert.equal(u.nextOrders, undefined);
  assert.equal(u.path.length, 0);
  assert.ok(E.dist(u, goal) < .01);
});

test("a gun finds the end of a parked shield line beyond the first two neighbours", () => {
  const { s, troops } = column(11), [gun, ...line] = troops, goal = point(900, 2490);
  Object.assign(gun, { kind: "artillery", group: 2, hp: E.C.artillery.hp });
  place(gun, 620, goal.y);
  line.forEach((v, i) => {
    Object.assign(v, { kind: "shield", hp: E.C.shield.hp });
    place(v, 804, goal.y + (i - 4.5) * 48);
  });
  E.refreshRecon(s);
  const homes = line.map(v => point(v.x, v.y)), nav = E.navigation(s);
  assert.ok(E.orderUnits(s, [gun.id], goal.x, goal.y));
  for (let i = 0; i < 1100 && gun.path.length; i++) {
    const prev = point(gun.x, gun.y);
    E.step(s);
    checkContacts(troops);
    assert.ok(E.dist(prev, gun) <= E.C.artillery.speed * E.DT + 1e-6);
    assert.ok(E.travelClear(prev, gun, E.C.artillery.r, nav));
  }
  assert.equal(gun.path.length, 0);
  assert.ok(E.dist(gun, goal) < .01);
  assert.deepEqual(line.map(v => point(v.x, v.y)), homes);
});

test("overlapping guns part between shots without moving the patient or breaking field care", () => {
  const s = foundryField(), crater = s.campaign.mines.find(m => m.id === "M01");
  s.phase = 3; s.campaign.tier = 3;
  Object.assign(s.relay, { online: true, charge: 1, stability: 1 });
  crater.remaining -= 80; s.campaign.matter.deposited += 80; s.economy.matter = 80;
  const [a, b] = train(s, "artillery", 2), medic = graduate(s),
    patient = E.living(s, "rifle"), foe = E.living(s, "sentinel"), squad = [a, b, medic];
  for (const u of squad) place(u, 650, 2480);
  place(patient, 580, 2480); patient.hp = 29;
  place(foe, 980, 2490); foe.cool = 5;
  E.refreshRecon(s);
  assert.ok(Q.issue(s, ids(squad), point(1520, 2520), null, advance).advancing);
  const goals = squad.map(u => ({ ...u.order }));
  a.cool = b.cool = 1.5;
  medic.triage = { patient: patient.id, home: point(650, 2480) }; medic.path = [];
  const twin = save(s), fired = new Set();
  for (let i = 0; i < 105; i++) {
    const prior = squad.map(u => point(u.x, u.y));
    E.step(s);
    for (const [j, u] of squad.entries()) {
      assert.ok(E.dist(u, prior[j]) <= E.C[u.kind].speed * E.DT + 1e-6);
      if (u === medic) assert.ok(E.dist(u, patient) <= E.support.fieldCare.range && E.fireClear(u, patient));
      else assert.ok(E.rangeDistance(u, foe) < E.C.artillery.range && E.fireClear(u, foe));
    }
    for (const bolt of s.bullets) if (!bolt.team) fired.add(bolt.owner);
  }
  assert.ok(fired.has(a.id) && fired.has(b.id));
  assert.ok(E.dist(a, b) >= 2 * E.C.artillery.r);
  checkContacts(squad);
  assert.deepEqual([patient.x, patient.y, patient.hp], [580, 2480, 59]);
  assert.deepEqual(squad.map(u => u.order), goals);
  frames(twin, 105);
  assert.deepEqual(E.snapshot(twin), E.snapshot(s));
});

test("a vehicle beside the south wall turns in place without accumulating false waypoints", () => {
  const s = foundryField("frontier-11"), [car] = train(s, "armored"),
    destination = point(2245.79, 3134.29), nav = E.navigation(s);
  // A scout's column arrives almost tangent to a corner. The route itself
  // is clear, but the first step in the current heading would clip the wall.
  place(car, 2261.45, 3131.001);
  car.drive.heading = -2.55;
  E.refreshRecon(s);
  assert.ok(E.travelClear(car, destination, E.C.armored.r, nav));
  assert.ok(E.orderUnits(s, [car.id], destination.x, destination.y));
  for (let i = 0; i < 90 && car.path.length; i++) {
    const start = point(car.x, car.y);
    E.step(s);
    assert.ok(E.travelClear(start, car, E.C.armored.r, nav));
    assert.ok(car.path.length <= 1);
    if (i === 6) save(s);
  }
  assert.equal(car.path.length, 0);
  assert.ok(E.dist(car, destination) < .01);
  save(s);
});

test("a mixed column relays braking back through the file on the eastern ramp", () => {
  // A deployment at the turn into the final district. Guns set the tempo,
  // medics and rifles must be able to brake even where a side step is blocked.
  const positions = [
    ["rifle", 17004, 2763], ["rifle", 16965, 2791], ["rifle", 17083, 2708],
    ["medic", 17028, 2630], ["medic", 16937, 2752], ["artillery", 16977, 2724],
  ];
  const { s, troops, team } = column(positions.length);
  positions.forEach(([kind, x, y], i) => {
    const u = troops[i];
    Object.assign(u, { kind, hp: E.C[kind].hp, group: kind === "artillery" ? 2 : 1 });
    place(u, x, y);
  });
  E.refreshRecon(s);
  assert.ok(Q.issue(s, team, point(19770, 2590), null, advance).advancing);
  for (let i = 0; i < 1160; i++) {
    const prior = troops.map(u => point(u.x, u.y));
    E.step(s);
    for (const [j, u] of troops.entries()) {
      assert.ok(E.dist(prior[j], u) <= E.C[u.kind].speed * E.DT + 1e-6);
      for (let k = 0; k < j; k++) {
        const v = troops[k];
        assert.ok(E.dist(u, v) >= .9 * (E.C[u.kind].r + E.C[v.kind].r), "compressed on tick " + i);
      }
    }
  }
  assert.ok(troops.every((u, j) => u.x > positions[j][1] + 1250));
});

test("fast armour keeps in touch with its column on assault, normal movement retains its top speed", () => {
  const records = [];
  for (const options of [null, advance]) {
    const s = field(), vehicle = E.living(s, "armored"), rifle = E.living(s, "rifle");
    const foe = E.living(s, "sentinel");
    place(foe, 2450, 550); E.refreshRecon(s);
    assert.ok(E.commandSelection(s, [rifle.id, vehicle.id], point(1830,2490), null, options));
    frames(s, 240);
    records.push(E.dist(vehicle, rifle));
    const twin = save(s); frames(s, 50); frames(twin, 50);
    assert.deepEqual(E.snapshot(s), E.snapshot(twin));
    until(s, () => !vehicle.path.length && !rifle.path.length);
    assert.ok(E.dist(vehicle, rifle) <= 55);
  }
  assert.ok(records[0] > 230 && records[1] < 140, "gaps " + records);
});

test("a wounded marcher rejoins the same leg with the original formation slot and queue", () => {
  const s = E.make("frontier-9");
  for (const u of s.units) if (u.team && u.kind !== "citadel") u.hp = 0;
  s.campaign.camps.forEach(c => c.reserve = 0);
  fund(s, 1000);
  place(E.hero(s), 800, 2440);
  E.refreshRecon(s);
  build(s, "outpost", s.campaign.mines.find(m => m.id === "west"));
  const units = soldiers(s), u = units[0];
  assert.ok(Q.issue(s, ids(units), point(1450,2530), null, advance).advancing);
  const slot = { ...u.order }, tag = u.advance.tag;
  assert.ok(Q.issue(s, [u.id], point(1800,2510), null, append).queued);
  u.hp = 22;
  Q.setAutoCare(s, [u.id], true);
  until(s, () => u.care?.inside);
  assert.ok(u.rejoin && u.advance?.tag === tag);
  const twin = save(s);
  until(s, () => !u.care && !u.rejoin);
  assert.equal(u.hp, E.C.rifle.hp);
  assert.equal(u.advance.tag, tag);
  assert.ok(E.dist(u.order, slot) < 1e-6);
  assert.equal(u.nextOrders.length, 1);
  until(s, () => !u.path.length && !u.advance && !u.nextOrders);
  assert.ok(E.dist(u, point(1800,2510)) < .1);
  until(twin, () => twin.t >= s.t, 3000);
  assert.deepEqual(E.snapshot(twin), E.snapshot(s));
});

test("a queued assault leaves the patrol loop and never consumes the return leg as a patrol stop", () => {
  const s = E.make("frontier-9"), u = soldiers(s)[0], team = [u.id];
  assert.ok(Q.issue(s, team, point(510,2320), null, { patrol: true }).patrolling);
  assert.ok(Q.issue(s, team, point(620,2480), null, { ...advance, ...append }).queued);
  assert.ok(Q.issue(s, team, point(380,2420), null, append).queued);
  assert.equal(u.patrol.stops.length, 2);
  assert.equal(u.nextOrders.length, 2);
  until(s, () => u.advance);
  assert.ok(!u.patrol && !u.target);
  save(s);
  until(s, () => !u.advance && !u.nextOrders && !u.path.length);
  assert.ok(E.dist(u, point(380,2420)) < 1);
});

test("a squad cannot follow a hidden target using reserved positions or keep aiming after a new command", () => {
  const s = E.make("frontier-11"), team = soldiers(s), foe = E.living(s, "sentinel");
  assert.ok(E.attackUnits(s, ids(team), foe.id));
  frames(s, 2);
  assert.ok(team.some(u => u.target?.line));
  const twin = save(s);
  frames(s, 16); frames(twin, 16);
  assert.deepEqual(E.snapshot(s), E.snapshot(twin));
  place(foe, 20900, 1040);
  E.refreshRecon(s); E.step(s);
  for (const u of team) assert.ok(!u.target || u.target.x < 1300);
  assert.ok(E.orderUnits(s, [team[0].id], 350, 2400));
  assert.equal(team[0].target, null);
  assert.equal(team[0].advance, undefined);
});
