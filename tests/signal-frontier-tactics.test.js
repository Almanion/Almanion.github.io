"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../game-source/signal-frontier/src/engine.js");
const T = require("../game-source/signal-frontier/src/tactics.js");
const plan = T.create(E);
const fresh = () => E.make("frontier-9", {resources: 2, arc: true});

function post(s, kind, x, y, index = 0) {
  const u = s.units.filter(u => u.kind === kind)[index];
  assert(E.free(x, y, E.C[kind].r, E.navigation(s)), kind + " post");
  Object.assign(u, {x,y,cool:0,think:0,angle:Math.PI});
  Object.assign(u.ai, {home:{x,y},raid:true,goal:{x:320,y:2560},waypoints:[]});
  return u;
}
const contact = (id, x, y, kind = "rifle") => ({
  id, kind, hp:E.C[kind].hp, x, y, map:"districts-arc", team:0,
});

test("a grazing lane can be visible but too narrow to shoot through", () => {
  for (const expanded of [true, false]) {
    const s = E.make("frontier-9", {resources:2, arc:expanded});
    const u = post(s, "sentinel", 650, 2239);
    const [near, far] = s.units.filter(a => a.kind === "rifle");
    Object.assign(near, {x:875, y:2239});
    Object.assign(far, {x:420, y:2420});
    E.refreshRecon(s);
    assert(E.clear(u, near) && E.visible(s, 1, near, u));
    assert(!E.fireClear(u, near));
    assert(E.fireClear(u, far));
    E.development.enemy(s, u, E.DT, [near, far]);
    if (expanded) {
      assert.equal(u.combat.mode, "aim");
      assert.equal(u.target.id, far.id);
    } else {
      assert.equal(u.ai.seen.id, near.id, "old replay keeps distance priority");
      assert.equal(u.combat.mode, "idle");
    }
  }
});

test("a committed burst covers a weak target while the second gun switches", () => {
  const s = fresh(), a = post(s,"sentinel",750,2450), b = post(s,"sentinel",750,2490,1);
  const [weak, freshTarget] = s.units.filter(a => a.kind === "rifle");
  Object.assign(weak, {hp:10,x:490,y:2450});
  Object.assign(freshTarget, {x:470,y:2530});
  E.refreshRecon(s);
  E.development.enemy(s, a, E.DT, [weak, freshTarget]);
  assert.equal(a.target.id, weak.id);
  E.development.enemy(s, b, E.DT, [weak, freshTarget]);
  assert.equal(b.target.id, freshTarget.id);
  const copy = E.restore(E.snapshot(s));
  assert(copy);
  // A reconstructed commitment table is identical to the just-built table.
  const c = post(copy,"sentinel",755,2410,2);
  assert.equal(plan.acquire(copy, {}, c, [weak, freshTarget]).id, freshTarget.id);
});

test("priorities respect a deployed shield, a mortar blind spot and the actual flame sector", () => {
  const s = fresh(), u = post(s, "warden", 880, 2480);
  const shield = contact(600,680,2480,"shield");
  shield.guard = {angle:0,lift:1};
  const covered = contact(601,640,2480,"medic"), flank = contact(602,610,2590);
  assert.equal(plan.acquire(s,{},u,[shield,covered,flank]),flank);
  shield.guard.angle = Math.PI;
  assert.equal(plan.acquire(s,{},u,[shield,covered,flank]),covered);
  const mortar = post(s,"mortar",940,2480);
  const inside = contact(603,830,2480,"artillery"), lone = contact(604,590,2600),
    pair = [contact(605,420,2410),contact(606,440,2430)];
  assert(pair.includes(plan.acquire(s,{},mortar,[inside,lone,...pair])));
  const flamer = post(s,"flamer",795,2480);
  const isolated = contact(607,799,2390), cluster = [contact(608,640,2550),contact(609,630,2560)];
  assert(cluster.includes(plan.acquire(s,{},flamer,[isolated,...cluster])));
});

test("opposite pincers, range recovery and leaving a visible shell on reload use legal paths", () => {
  const s = fresh(), attacker = post(s, "runner", 815,2490),
    partner = post(s, "runner",815,2490,1), goal = contact(610,480,2490);
  const step = (u, nearby=[]) => plan.maneuver(s,u,goal,E.stats(s,u),[goal],nearby);
  const a = step(attacker,[partner]);
  // Both runners have odd IDs. The second must see the first runner's
  // actual destination, otherwise both would take the same approach.
  attacker.path=[a];
  const b = step(partner,[attacker]);
  assert(a && b && (a.y-goal.y)*(b.y-goal.y)<0,"use opposite sides");
  for (const p of [a,b]) {
    assert(E.travelClear(attacker,p,E.C.runner.r,E.navigation(s)));
    assert(E.dist(goal,p)<E.dist(attacker,goal));
  }
  const gun = post(s,"sentinel",635,2490);
  gun.hp = 20;
  gun.cool = 1.4;
  const fallback = step(gun);
  assert(fallback.x>gun.x && E.dist(fallback,goal)<E.stats(s,gun).range);
  Object.assign(gun,{x:808,hp:90});
  E.refreshRecon(s);
  assert.equal(step(gun),null,"hold a good firing position");
  const shell = {kind:"shell",x:767,y:2480,tx:808,ty:2490,team:0,life:.8,age:.05};
  s.bullets.push(shell);
  assert.equal(step(gun),null,"do not react instantly");
  shell.age=.32;
  assert(E.dist(gun,step(gun))>60,"leave the marked point");
  gun.cool=0;
  assert.equal(step(gun),null,"a ready gun commits instead of endlessly dodging");
});

test("aim uses observed motion, keeps the warning fixed and forgets a lost track", () => {
  const s = fresh(), u = post(s,"sentinel",790,2470), target = E.hero(s);
  Object.assign(target, {x:475, y:2410});
  u.cool = 1;
  for (let i=0;i<=22;i++) {
    s.t = i*E.DT;
    target.y += 1.2;
    if (i===22) u.cool=0;
    E.refreshRecon(s);
    E.development.enemy(s,u,E.DT,[target]);
  }
  assert.equal(u.combat.mode,"aim");
  assert(u.target.y>target.y+35);
  const lock = {...u.target};
  for(let i=0;i<13;i++) {
    s.t+=E.DT;
    target.y-=2;
    E.development.enemy(s,u,E.DT,[target]);
    assert.deepEqual(u.target,lock);
  }
  const seen = {...u.ai.seen};
  const at = u.ai.seenAt;
  target.x=1770;
  E.refreshRecon(s);
  for(let i=0;i<90;i++) {
    s.t+=E.DT;
    E.development.enemy(s,u,E.DT,[target]);
  }
  assert.deepEqual(u.ai.seen,seen);
  assert.equal(u.ai.seenAt,at);
  target.x=460;
  E.refreshRecon(s);
  E.development.enemy(s,u,E.DT,[target]);
  assert.equal(u.ai.vx,0);
  assert.equal(u.ai.vy,0);
});

test("training is offline, bounded and only consulted for an observed armored vehicle", () => {
  assert.equal(T.weights.length,82);
  assert(Object.isFrozen(T.weights) && T.weights.every(Number.isFinite));
  const s = fresh(), gun = post(s,"sentinel",810,2480);
  let count=0;
  const selector = T.create(E, features => {
    count++;
    assert.equal(features.length,8);
    assert(features.every(Number.isFinite));
    const k=T.vehicleCourse(features);
    assert(Number.isInteger(k) && k>=0 && k<4);
    return k;
  });
  const a = contact(612,570,2470,"armored");
  Object.assign(gun.ai,{seen:{x:a.x,y:a.y,id:a.id},seenAt:0,vx:0,vy:130,pvx:0,pvy:130});
  const def=E.stats(s,gun);
  selector.aim(s,gun,a,def);
  assert.equal(count,1);
  selector.aim(s,gun,{...a,kind:"hero"},def);
  selector.aim(s,gun,{...a,id:614},def);
  selector.aim(s,{...gun,kind:"rocket"},a,E.C.rocket);
  s.t=.36;
  selector.aim(s,gun,a,def);
  assert.equal(count,1);
});

test("both current operations resume on the same step, including observed motion and locked fire", () => {
  for (const id of ["frontier-9","frontier-10"]) {
    const s = E.make(id,{resources:2,arc:true,tactics:1});
    if (s.arc) {
      post(s,"sentinel",750,2390).cool=.52;
      post(s,"warden",870,2550).cool=.62;
      E.refreshRecon(s);
    } else assert.equal(s.campaign.tactics,1);
    const order = n => ({x:.23,y:.68*Math.sin(n*.08),aim:{x:860,y:2430},fire:n>40});
    for(let i=0;i<38;i++) E.step(s,order(i));
    const copy=E.snapshot(s), restored=E.restore(copy);
    assert(restored);
    assert.deepEqual(E.snapshot(restored),copy);
    if(s.arc){
      const actor=copy.units.find(u=>u.ai?.pvy!==undefined);
      assert(actor);
      actor.ai.pvy=222;
      assert.equal(E.restore(copy),null);
    }
    for(let i=38;i<278;i++){
      E.step(s,order(i));E.step(restored,order(i));
      if(i%30===7)assert.deepEqual(E.snapshot(s),E.snapshot(restored));
    }
    assert.deepEqual(E.snapshot(s),E.snapshot(restored));
  }
  const archive=E.make("frontier-10",{resources:2});
  assert.equal(archive.campaign.tactics,undefined);
  assert(E.restore(E.snapshot(archive)));
  archive.campaign.tactics=7;
  assert.equal(E.restore(E.snapshot(archive)),null);
});
