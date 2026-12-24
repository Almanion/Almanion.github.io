"use strict";
const test = require("node:test"), assert = require("node:assert/strict"),
  { E, frames, barracksField, graduate, clinic: infirmary } = require("./helpers/signal-frontier-medic.cjs"),
  { build, fund, findSite } = require("./helpers/signal-frontier-construction.cjs"),
  Q = E.orders, C = E.construction;
const squad = (s) => s.units.filter(Q.army), ids = (units) => units.map((u) => u.id),
  at = (x, y) => ({ x, y }), append = { append: true }, patrol = { patrol: true },
  stand = (u, x, y) => Object.assign(u, { x, y, path: [], order: null, target: null, cool: 0 });
function quiet(profile = "frontier-9") {
  const s = E.make(profile, { resources: 2 });
  for (const u of s.units) if (u.team && u.kind !== "citadel") u.hp = 0;
  s.campaign?.camps?.forEach((camp) => camp.reserve = 0);
  E.refreshRecon(s);
  return s;
}
function copy(s) {
  E.refreshRecon(s);
  const saved = E.snapshot(s), restored = E.restore(saved);
  assert(restored, "A live route must survive a save");
  assert.deepEqual(restored, saved);
  return restored;
}
function until(s, fn, max = 1800) {
  for (let i = 0; i < max && !fn(); i++) E.step(s);
  assert(fn(), "No progress after " + max + " ticks, t=" + s.t);
}
function resume(s, ticks) {
  const twin = copy(s);
  frames(s, ticks); frames(twin, ticks);
  assert.deepEqual(E.snapshot(s), E.snapshot(twin));
}
test("the command card tracks the selected patients, not the presence of a medic", () => {
  const { context } = require("../game-source/signal-frontier/src/orders-ui.js"),
    s = infirmary(), [a, b, c] = squad(s), post = E.living(s, "outpost"),
    card = (...units) => context(E, s, units, new Map(), [1,2]);
  assert.equal(card(a).hurt, 0);
  assert.equal(card(a).auto, true);
  assert.equal(card(a).moving, false);
  assert.equal(card(a).split, false);
  assert.equal(card(a, b, c).all, false);
  a.hp = 60;
  assert.equal(card(b).hurt, 0);
  assert.equal(card(a, b).hurt, 1);
  assert.equal(card(a, b).all, true);
  Q.setAutoCare(s, [a.id], true);
  assert.equal(card(a, b).policy, 1);
  assert.ok(Q.treat(s, [a.id, b.id]).allowed);
  assert.equal(card(a, b).hurt, 0);
  assert.equal(card(a).moving, true);
  Q.stop(s, [a.id]);
  assert.equal(card(a).hurt, 1);
  a.waitAid = true;
  assert.equal(card(a).hurt, 0);
  delete a.waitAid;
  post.build = { remaining: 1 };
  assert.equal(card(a).hurt, 0);
  assert.equal(card(b).auto, false);
  delete post.build;
  post.hp = 0;
  assert.equal(card(a).hurt, 0);
  assert.equal(card(a).auto, true, "an existing policy can still be switched off");
  Q.setAutoCare(s, [a.id], false);
  assert.equal(card(a).auto, false);
});

test("only actions that can change the current orders and control groups are offered", () => {
  const { context } = require("../game-source/signal-frontier/src/orders-ui.js"),
    s = quiet(), [a,b,c] = squad(s), group = new Map([[1,[a.id,b.id]], [2,[c.id]]]),
    card = (...units) => context(E, s, units, group, [1,2]);
  assert.equal(card(a, b).detach, false);
  assert.equal(card(a, b).split, false);
  assert.equal(card(a).detach, false);
  assert.equal(card(a, b, c).merge, true);
  group.delete(2);
  assert.equal(card(a, b).split, true);
  assert.equal(card(a).detach, true);
  assert.equal(card(a).merge, false);
  assert.equal(card(a).undo, false);
  assert.ok(E.followUnits(s,[a.id],E.hero(s).id));
  assert.equal(card(a).follow, false);
  assert.equal(card(a, b).follow, true);
  assert.ok(Q.issue(s, [a.id], at(1030,2450)).allowed);
  assert.ok(Q.issue(s,[a.id],at(740,2480),null,append).allowed);
  assert.equal(card(a).undo, true);
  assert.equal(card(b).undo, false);
  Q.stop(s, [a.id]);
  assert.equal(card(a).moving, false);
  assert.equal(card(a).undo, false);
});

test("even splitting preserves specialists and ignores workers, buildings and enemies", () => {
  const s = quiet(), force = [];
  for (const [kind, n] of [["rifle", 15], ["shield", 5], ["medic", 4], ["artillery", 3], ["scout", 2]])
    for (let i = 0; i < n; i++) force.push({ kind, hp: E.C[kind].hp - i, group: 1, id: 100 + force.length, team: 0 });
  const result = Q.split([...s.units.filter((u) => !u.group), ...force]);
  assert.deepEqual(result.map((a) => a.length).sort(), [14, 15]);
  assert.deepEqual(new Set(result.flat()), new Set(ids(force)));
  for (const kind of new Set(force.map((u) => u.kind))) {
    const [a, b] = result.map((side) => force.filter((u) => u.kind === kind && side.includes(u.id)).length);
    assert(Math.abs(a - b) <= 1, kind);
  }
  assert.deepEqual(Q.split(force), result);
});

test("Shift appends distinct formation slots, a replacement only affects its recipients, and undo is local", () => {
  for (const profile of ["frontier-9", "frontier-10", "frontier-11"]) {
    const s = quiet(profile), units = squad(s), all = ids(units);
    const first = at(680, 2320), second = at(820, 2230), last = at(550, 2160);
    assert(E.commandSelection(s, all, first, null, append));
    const active = units.map((u) => JSON.stringify([u.path, u.order]));
    assert(E.commandSelection(s, all, second, null, append));
    assert(E.commandSelection(s, all, last, null, append));
    assert.deepEqual(units.map((u) => JSON.stringify([u.path, u.order])), active);
    assert.equal(new Set(units.map((u) => JSON.stringify(u.nextOrders[0].slot))).size, units.length);
    assert.equal(Q.undo(s, [all[1]]), 1);
    assert(E.commandSelection(s, [all[2]], at(510, 2550)));
    assert(!units[2].nextOrders);
    resume(s, 150);
    until(s, () => units.every((u) => !u.nextOrders && !u.path.length));
    assert(E.dist(units[0], last) < 50); assert(E.dist(units[1], second) < 50);
    assert(E.dist(units[2], at(510, 2550)) < 1);
    copy(s);
  }
});

test("attack and follow steps run in order, and a dead contact cannot pin the queue", () => {
  const s = quiet("classic"), u = squad(s)[0], v = s.units.find((a) => a.kind === "sentinel"),
    h = E.hero(s);
  stand(u, 190, 630); stand(h, 300, 710); stand(v, 370, 640); v.hp = E.C[v.kind].hp;
  assert(E.commandSelection(s, [u.id], at(270, 640)));
  assert(E.commandSelection(s, [u.id], v, v.id, append));
  assert(E.commandSelection(s, [u.id], h, h.id, append));
  assert(E.commandSelection(s, [u.id], at(325, 795), null, append));
  assert.equal(u.target, null);
  until(s, () => u.target?.id === v.id);
  v.hp = 0;
  until(s, () => u.order?.followId === h.id);
  until(s, () => !u.nextOrders && !u.path.length);
  assert(E.dist(u, at(325, 795)) < 1); copy(s);
});

test("a queued attack remembers only the last sighting and rejects concealed targets", () => {
  const s = quiet(), u = squad(s)[0], v = s.units.find((a) => a.kind === "sentinel"),
    h = E.hero(s), seen = at(1910, 2410);
  stand(h, 1800, 2410); stand(v, seen.x, seen.y); v.hp = E.C[v.kind].hp;
  E.refreshRecon(s); assert(E.visible(s, 0, v));
  assert(E.commandSelection(s, [u.id], at(640, 2220)));
  assert(E.commandSelection(s, [u.id], v, v.id, append));
  stand(h, 420, 2390); stand(v, 3290, 2470); E.refreshRecon(s);
  assert(!E.visible(s, 0, v)); assert(!E.visible(s, 0, seen));
  const before = E.snapshot(s);
  assert(!E.commandSelection(s, [u.id], v, v.id, append));
  assert.deepEqual(E.snapshot(s), before);
  until(s, () => !u.nextOrders);
  assert.equal(u.target.x, seen.x);
  assert.equal(u.target.y, seen.y);
  assert.notEqual(u.target.x, v.x);
});

test("patrol supports several legs, reverses in order, can be interrupted, and restores exactly", () => {
  const s = quiet(), u = squad(s)[0], all = [u.id], a = at(540, 2200), b = at(800, 2200), c = at(810, 2370);
  stand(u, a.x, a.y);
  assert(E.commandSelection(s, all, b, null, patrol));
  assert(E.commandSelection(s, all, c, null, append));
  assert.equal(u.patrol.stops.length, 3);
  assert.equal(Q.pending(u), 1);
  resume(s, 65);
  const visited = [];
  for (const index of [2, 1, 0, 1]) {
    until(s, () => u.patrol?.index === index, 480);
    visited.push(index);
  }
  assert.deepEqual(visited, [2, 1, 0, 1]);
  assert.equal(Q.undo(s, all), 1); assert.equal(u.patrol.stops.length, 2);
  assert.equal(Q.stop(s, all), 1);
  const here = at(u.x, u.y);
  frames(s, 150);
  assert(!u.patrol); assert(!u.order); assert(!u.path.length);
  assert.equal(E.dist(here, u), 0);
  assert(E.commandSelection(s, all, b, null, patrol));
  assert(E.commandSelection(s, all, a)); assert(!u.patrol); copy(s);
});

test("a queued patrol starts where the march ends, fires from the route and resumes without chasing", () => {
  const s = quiet(), u = squad(s)[0], v = s.units.find((a) => a.kind === "sentinel");
  stand(u, 480, 2200);
  assert(E.commandSelection(s, [u.id], at(620, 2200)));
  assert(E.commandSelection(s, [u.id], at(870, 2200), null, { ...append, ...patrol }));
  assert(E.commandSelection(s, [u.id], at(860, 2310), null, append));
  until(s, () => !!u.patrol);
  assert.equal(u.patrol.stops[0].slot.x, 620);
  assert.equal(u.patrol.stops.length, 3);
  stand(v, 700, 2160); v.hp = E.C[v.kind].hp; delete v.deadAt; E.refreshRecon(s);
  const x = u.x; u.cool = 0; frames(s, 4);
  assert(u.patrol.hold > s.t); assert.equal(u.x, x); assert(!u.target);
  assert(u.cool > 0);
  v.hp = 0; frames(s, 50); assert(u.x > x + 5);
  copy(s);
});

test("critical auto-withdrawal respects its threshold, reserves a real bed and returns to a saved patrol", () => {
  const s = infirmary(), [u, other] = squad(s), b = E.living(s, "outpost");
  stand(u, 480, 2200); u.hp = 35; other.hp = 15;
  assert(E.commandSelection(s, [u.id], at(740, 2200), null, patrol));
  assert.equal(Q.setAutoCare(s, [u.id, E.hero(s).id, b.id], true), 1);
  frames(s, 42); assert(!u.care);
  u.hp = 32; frames(s, 34);
  assert(u.care && !u.care.inside); assert.equal(u.care.facility, b.id); assert(!other.care);
  assert.equal(u.hp, 32);
  resume(s, 120);
  until(s, () => u.care?.inside);
  resume(s, 230);
  until(s, () => !u.care && !u.rejoin);
  assert.equal(u.hp, E.C.rifle.hp);
  assert(u.autoCare && u.patrol);
  until(s, () => u.patrol.index === 0);
  assert.equal(Q.setAutoCare(s, [u.id], false), 1); assert(!u.autoCare); copy(s);
});

test("one-click treatment reserves beds by severity, cycles the fifth casualty and leaves healthy units alone", () => {
  const s = infirmary();
  fund(s, 500); build(s, "barracks", E.hero(s)); s.campaign.tier = 2;
  for (let i = 0; i < 3; i++) graduate(s, "rifle");
  const units = squad(s);
  units.forEach((u, i) => { if (i !== 5) u.hp = 100 - 15 * i; });
  const healthy = E.snapshot(s).units.find((u) => u.id === units[5].id),
    result = Q.treat(s, ids(units));
  assert(result.allowed); assert.equal(result.count, 4); assert.equal(result.waiting, 1);
  assert(units[0].waitAid); assert(!units[0].care);
  assert(units.slice(1, 5).every((u) => u.care));
  assert.deepEqual(units[5], healthy);
  copy(s);
  until(s, () => !!units[0].care);
  assert.equal(units[0].waitAid, undefined);
  until(s, () => units.every((u) => !u.care && !u.rejoin));
  assert(units.every((u) => u.hp === E.C.rifle.hp)); copy(s);
});

test("Shift treatment uses the patients counted on the card, without duplicates or healthy bystanders", () => {
  const s = infirmary(), [hurt, healthy, waiting] = squad(s), all = [hurt, healthy, waiting];
  hurt.hp = 60; waiting.hp = 48;
  assert.ok(Q.treat(s, [waiting.id]).allowed);
  assert.ok(E.commandSelection(s, ids([hurt, healthy]), at(820, 2240)));
  const result = Q.treat(s, ids(all), true);
  assert.equal(result.queued, true);
  assert.equal(result.count, 1);
  assert.deepEqual(hurt.nextOrders.map(step => step.kind), ["heal"]);
  assert.equal(healthy.nextOrders, undefined);
  assert.equal(waiting.nextOrders, undefined);
  assert.ok(waiting.care);
  assert.ok(!all.some(Q.needsCare));
  assert.ok(!Q.treat(s, ids(all), true).allowed);
  assert.equal(hurt.nextOrders.length, 1);
  copy(s);
  until(s, () => !!hurt.care);
  assert.ok(!healthy.care);
});

test("queued treatment precedes the final move, direct orders cancel the trip, no clinic is a no-op", () => {
  const s = infirmary(), [u, v] = squad(s);
  u.hp = 60; v.hp = 48;
  Q.treat(s, [v.id]); assert(v.rejoin);
  E.commandSelection(s, [v.id], at(560, 2200)); assert(!v.rejoin && !v.care);
  E.commandSelection(s, [u.id], at(820, 2240));
  assert(Q.treat(s, [u.id], true).queued);
  E.commandSelection(s, [u.id], at(515, 2280), null, append);
  until(s, () => !!u.care);
  assert.equal(u.nextOrders.length, 1);
  until(s, () => !u.nextOrders && !u.care && !u.rejoin && !u.path.length);
  assert.equal(u.hp, E.C.rifle.hp); assert(E.dist(u, at(515, 2280)) < 1);
  const old = quiet(); squad(old)[0].hp = 14;
  const before = E.snapshot(old);
  assert.equal(Q.treat(old, ids(squad(old))).reason, "no-infirmary");
  assert.deepEqual(E.snapshot(old), before);
});

test("escorting medics step out of formation to heal, share patients, then restore their follow slots", () => {
  const s = barracksField(), a = graduate(s), b = graduate(s), h = E.hero(s), [u, v] = squad(s);
  stand(h, 500, 2200); stand(a, 450, 2210); stand(b, 450, 2180);
  stand(u, 625, 2260); stand(v, 630, 2130); u.hp = v.hp = 95;
  assert(E.followUnits(s, [a.id, b.id], h.id));
  E.step(s);
  assert(a.triage && b.triage); assert.notEqual(a.triage.patient, b.triage.patient);
  const from = at(a.x, a.y);
  resume(s, 24);
  until(s, () => !a.triage && !b.triage && u.hp === E.C.rifle.hp && v.hp === E.C.rifle.hp, 600);
  assert(E.dist(a, from) > 20);
  frames(s, 160);
  for (const m of [a, b]) {
    assert.equal(m.order.followId, h.id);
    assert(E.dist(m, at(h.x + m.order.followX, h.y + m.order.followY)) < 15);
  }
  copy(s);
});

test("an idle medic returns to its post, never chases a distant casualty or overrides a manual march", () => {
  const s = barracksField(), m = graduate(s), [u] = squad(s);
  stand(m, 530, 2200); stand(u, 725, 2200); u.hp = 56;
  E.step(s); assert(m.triage?.patient === u.id);
  frames(s, 14); stand(u, 990, 2200);
  until(s, () => !m.triage && E.dist(m, at(530, 2200)) < 5, 200);
  assert.equal(u.hp, 56);
  stand(u, 725, 2200);
  until(s, () => !!m.triage);
  assert(E.commandSelection(s, [m.id], at(300, 2180)));
  frames(s, 80); assert(!m.triage); assert(m.x < 440); assert.equal(u.hp, 56);
});

test("idle probes repair locally, pay on arrival, respect the reserve and return to their parking spot", () => {
  const s = quiet(), b = E.living(s, "base"), d = E.living(s, "drone"), park = at(500, 2470);
  assert(E.commandSelection(s, [d.id], park));
  until(s, () => d.work === "idle");
  b.hp -= 24;
  const spent = s.economy.spent;
  until(s, () => d.workerTask?.automatic, 100);
  assert.equal(s.economy.spent, spent); assert.equal(b.hp, 676);
  assert.equal(s.units.filter((u) => u.workerTask?.kind === "repair").length, 1);
  resume(s, 42);
  until(s, () => b.hp === 700 && d.work === "idle");
  assert(E.dist(d, park) <= 8);
  assert.equal(s.economy.spent - spent, 3);
  assert.equal(C.setAutoRepair(s, [d.id], false), 1);
  b.hp -= 100; frames(s, 180);
  assert.equal(b.hp, 600);
  C.setAutoRepair(s, [d.id], true);
  until(s, () => d.workerTask?.automatic);
  const delta = s.economy.alloy - C.service.reserve;
  s.economy.spent += delta; s.economy.alloy -= delta;
  E.step(s);
  assert(!d.workerTask?.automatic); assert.equal(s.economy.alloy, C.service.reserve);
  copy(s);
});

test("automatic repair leaves miners, loaded, building, commanded and distant probes alone", () => {
  const s = quiet(), b = E.living(s, "base"), [a, d, w, miner] = s.units.filter((u) => u.kind === "drone");
  b.hp -= 160;
  assert(E.commandSelection(s, [a.id], at(895, 2200)));
  const home = s.campaign.mines.find((m) => m.id === "home");
  home.remaining -= 4; d.cargo = 4;
  assert(E.commandSelection(s, [d.id], at(400, 2530)));
  const site = findSite(s, "barracks");
  assert(site); assert(E.purchase(s, "barracks", { ...site, builderId: w.id }).allowed);
  frames(s, 370);
  assert.equal(b.hp, 540); assert.equal(d.cargo, 4); assert(w.buildingId); assert(!miner.workerTask);
  copy(s);
});

test("queued probe movement, repairs and mining obey the same priority and keep paid credit", () => {
  const s = quiet(), b = E.living(s, "base"), d = E.living(s, "drone"),
    home = s.campaign.mines.find((m) => m.id === "home");
  b.hp -= 48;
  assert(E.commandSelection(s, [d.id], at(470, 2400)));
  assert(E.commandSelection(s, [d.id], b, b.id, append));
  assert(E.commandSelection(s, [d.id], home, null, { append: true, mine: home.id }));
  assert.equal(d.nextOrders.length, 2);
  until(s, () => d.workerTask?.kind === "repair");
  resume(s, 110);
  until(s, () => !d.nextOrders && !d.workerTask);
  assert.equal(d.mineId, home.id); assert.equal(b.hp, E.C.base.hp);
  copy(s);
});

test("queue bounds, malformed saves and invalid replacements leave live commands intact", () => {
  const s = quiet(), [u] = squad(s);
  assert(E.commandSelection(s, [u.id], at(625, 2200)));
  for (let n = 0; n < Q.limit; n++) assert(E.commandSelection(s, [u.id], at(550 + n * 10, 2200), null, append));
  const before = E.snapshot(s);
  assert.equal(Q.issue(s, [u.id], at(300, 2400), null, append).reason, "queue-full");
  assert(!E.commandSelection(s, [u.id], at(-1, 200)));
  assert.deepEqual(E.snapshot(s), before);
  for (const change of [
    (v) => v.nextOrders.push(v.nextOrders[0]),
    (v) => v.nextOrders[0].slot.x = -1,
    (v) => v.nextOrders[0].tag = "4",
    (v) => v.nextOrders[0].kind = "spawn",
    (v) => v.nextOrders[0].ready = 4000,
    (v) => v.nextOrders[0] = { kind: "attack", id: s.heroId, tag: 1, x: 400, y: 2400 },
    (v) => v.autoCare = 1,
    (v) => v.triage = { patient: v.id, home: at(450, 2250) },
    (v) => v.rejoin = { kind: "move", x: 5000000, y: 0 },
    (v) => v.patrol = { tag: 1, index: 2, step: 1, stops: [] },
  ]) {
    const bad = E.snapshot(s); change(bad.units.find((a) => a.id === u.id));
    assert.equal(E.restore(bad), null, String(change));
  }
  copy(s);
});

test("patrol turns never emit repeated player orders; a grenade can be prepared from the route", () => {
  const s = barracksField(), g = graduate(s, "grenadier"), v = s.units.find((a) => a.kind === "sentinel" && a.hp > 0);
  assert(v);
  stand(g, 510, 2190);
  assert(E.commandSelection(s, [g.id], at(725, 2190), null, patrol));
  until(s, () => g.patrol.index === 0);
  assert(!s.events.some(e => e.type === "order"));
  stand(v, 870, 2230); E.refreshRecon(s);
  until(s, () => !!g.grenadeAim, 90);
  assert(g.path.length && g.patrol.hold > s.t);
  const x = g.x, y = g.y;
  resume(s, 22);
  until(s, () => s.events.some(e => e.type === "grenade-launch" && e.owner === g.id), 90);
  assert.equal(g.x, x); assert.equal(g.y, y);
  v.hp = 0;
  until(s, () => g.x < x - 15);
  copy(s);
});

test("queued garrison entrance and departure do not leave soldiers trapped", () => {
  const s = barracksField(), [u] = squad(s), b = build(s, "bunker", E.hero(s));
  assert(E.commandSelection(s, [u.id], b, b.id));
  assert(E.commandSelection(s, [u.id], at(845, 2200), null, append));
  until(s, () => !!u.care?.inside || !u.care);
  until(s, () => !u.care && !u.nextOrders);
  assert(u.order && u.path.length);
  until(s, () => E.dist(u, at(845, 2200)) < 12);
  copy(s);
});

test("a manual diversion takes priority over an automatic evacuation and expires normally", () => {
  const s = infirmary(), [u] = squad(s);
  stand(u, 480, 2200); u.hp = 20;
  Q.setAutoCare(s, [u.id], true);
  until(s, () => !!u.care);
  assert(Q.issue(s, [u.id], at(800, 2200)).allowed);
  frames(s, 80);
  assert(!u.care && u.autoCare && u.deferAid > s.t);
  resume(s, 50);
  until(s, () => !!u.care);
  assert(!u.deferAid);
  copy(s);
});

test("group allocation preserves unrelated groups and handles re-splitting an existing half", () => {
  const UI = require("../game-source/signal-frontier/src/orders-ui.js"),
    parties = [["1", [1,2,3,4]], ["2", [1,3]], ["3", [5,6]]],
    groups = new Map(parties);
  assert.deepEqual(UI.divide(groups, ["1", "2", "3"], [[1,3], [2,4]]), ["2", "1"]);
  assert.deepEqual(groups.get("3"), [5,6]);
  const before = structuredClone(groups);
  assert.equal(UI.divide(groups, ["1", "2", "3"], [[5], [6,7]]), null);
  assert.deepEqual(groups, before);
  assert.equal(UI.detach(groups, ["1","2","3","4"], [3,4]), "4");
  assert.deepEqual(groups.get("2"), [1]);
  assert.deepEqual(groups.get("1"), [2]);
  assert.deepEqual(groups.get("3"), [5,6]);
});

test("a save cannot merge unrelated operations using a shared order serial", () => {
  const s = quiet(), [a, b] = squad(s), group = [a.id, b.id];
  assert(E.commandSelection(s, group, at(830, 2260)));
  assert(E.commandSelection(s, group, at(675, 2180), null, append));
  const saved = copy(s);
  saved.units.find(u => u.id === b.id).nextOrders[0].kind = "heal";
  assert.equal(E.restore(saved), null);
});

test("pooled recruiting uses only selected compatible sites with the least remaining time", () => {
  const { s, sites, barracks:[a,b], factory } = require("./helpers/signal-frontier-industry.cjs").industry(),
    site = { producers: ids(sites), preferred: b.id }, items = E.development.items(s), stock = s.economy.alloy;
  assert.equal(sites.length, 3);
  assert.deepEqual(E.development.recruitsFor("barracks", items), ["rifle","scout","medic","shield","grenadier"]);
  assert.deepEqual(E.development.recruitsFor("foundry", items), ["armored","artillery"]);
  assert.deepEqual(E.development.recruitsFor("logistics", items), []);
  let spent = 0;
  for (const [action, producer] of [["rifle", b], ["scout", a], ["medic", a], ["armored", factory], ["rifle", b]]) {
    const offer = E.supplyStatus(s, action, site);
    assert(offer.allowed, action + " " + offer.reason);
    assert.equal(offer.producer.id, producer.id);
    assert.equal(E.purchase(s, action, site).producerId, producer.id);
    spent += items[action].cost;
    assert.equal(s.economy.alloy, stock - spent);
  }
  assert.deepEqual(a.jobs.map(j => j.action), ["scout","medic"]);
  assert.deepEqual(b.jobs.map(j => j.action), ["rifle","rifle"]);
  assert.deepEqual(factory.jobs.map(j => j.action), ["armored"]);
  const taken = a.jobs[1];
  assert(E.purchase(s, "cancel", a.id + ":" + taken.id).allowed);
  assert.equal(s.economy.alloy, stock - spent + taken.cost);
  assert.equal(E.supplyStatus(s, "rifle", site).producer.id, a.id);
  resume(s, 80);
});

test("a full group never spills over into another factory or pays twice", () => {
  const { s, barracks:[a,b], factory } = require("./helpers/signal-frontier-industry.cjs").industry(),
    site = { producers:[a.id, a.id, factory.id, E.hero(s).id, 999999] };
  for (let i=0; i<3; i++) assert.equal(E.purchase(s, "rifle", site).producerId, a.id);
  const before = E.snapshot(s);
  assert.equal(E.purchase(s, "scout", site).reason, "queue");
  assert.equal(E.purchase(s, "rifle", { producers:[factory.id] }).allowed, false);
  assert.equal(b.jobs.length, 0);
  assert.deepEqual(E.snapshot(s), before);
  assert.equal(E.purchase(s, "rifle", { producers:[a.id,b.id] }).producerId, b.id);
  copy(s);
});

test("recruitment rechecks destruction, incomplete sites, technology, resources and individual drone limits", () => {
  const { s, barracks:[a,b], factory } = require("./helpers/signal-frontier-industry.cjs").industry(),
    both = { producers:[a.id,b.id] };
  const id = E.supplyStatus(s, "rifle", both).producer.id;
  assert.equal(id,a.id);
  a.hp = 0;
  assert.equal(E.purchase(s, "rifle", both).producerId,b.id);
  b.build = 1;
  assert.equal(E.purchase(s, "rifle", both).reason, "construction");
  const base = E.living(s, "base");
  assert.equal(E.purchase(s, "artillery", { producers:[a.id, factory.id] }).allowed,false);
  assert.equal(E.supplyStatus(s,"drone",{producers:[factory.id]}).allowed,false);
  const offer = E.supplyStatus(s,"drone",base.id), scoped = E.supplyStatus(s,"drone",{producers:[base.id,b.id]});
  assert.equal(scoped.allowed,offer.allowed); assert.equal(scoped.reason,offer.reason);
  s.economy.alloy = 0;
  assert.equal(E.purchase(s, "armored", { producers:[factory.id] }).reason, "funds");
  assert.equal(factory.jobs.length, 0);
});

test("mine labels count occupied slots, ignore service jobs and isolate idle probes by deposit", () => {
  const s = E.make("frontier-9"), D = E.development, base = E.living(s, "base"), home = D.mineFor(s, base),
    other = s.campaign.mines.find(m => m.id !== "home" && m.resource !== "matter");
  const [a,b] = s.units.filter(u => u.kind === "drone");
  const extra = (data) => {
    const u = { ...structuredClone(a), id:++s.seq, ...data };
    s.units.push(u);
    return u;
  };
  Object.assign(a,{work:"gather",cargo:0,path:[]});
  Object.assign(b,{work:"idle",cargo:0,path:[]});
  const idle = extra({work:"idle",mineId:other.id});
  for (const data of [{workerTask:{kind:"move"}},{buildingId:base.id},{eastRepair:base.id}])
    extra({work:"idle",...data});
  const status = () => D.miningStatus(s,home,base);
  assert.deepEqual(status(), {capacity:6,used:1,idle:[b.id],empty:false});
  assert.deepEqual(D.miningStatus(s,other).idle, [idle.id]);
  for (let i=0;i<8;i++) extra({work:"return",cargo:4});
  assert.equal(status().used,6);
  home.remaining = 0;
  Object.assign(a,{work:"idle",cargo:1});
  extra({work:"idle",nextOrders:[{kind:"move"}]});
  extra({work:"idle",fright:1});
  const before = E.snapshot(s);
  assert.deepEqual(status(), {capacity:6,used:0,idle:[b.id],empty:true});
  assert.deepEqual(E.snapshot(s),before);
});

test("a local front window follows the scout with uniform scale and invertible coordinates", () => {
  const M = require("../game-source/signal-frontier/src/minimap"), world = E.map(E.front.id);
  for (const [w,h] of [[192,205],[92,92],[110,117],[280,170]]) {
    for (const focus of [at(0,0),at(world.W / 2, world.H / 2),at(world.W,world.H)]) {
      const g = M.geometry(world,w,h,5,focus), p = M.project(g,focus),
        horizontal = M.project(g,at(focus.x+180,focus.y)),
        vertical = M.project(g,at(focus.x,focus.y+180));
      assert(g.local && g.scale * world.W > w * 5);
      assert(Math.abs(horizontal.x-p.x - (vertical.y-p.y)) < 1e-8);
      assert(p.x>2 && p.y>2 && p.x<w-2 && p.y<h-2);
      assert(E.dist(M.unproject(g,p.x,p.y), focus)<1e-6);
      if (focus.x === world.W / 2) {
        assert(Math.abs(w/2-p.x)<=.51); assert(Math.abs(h/2-p.y)<=.51);
        assert(M.project(g,at(0,focus.y)).x<0);
      }
    }
  }
  assert(!M.geometry(E.map(quiet()), 160, 160, 5, at(1250,1800)).local);
});
