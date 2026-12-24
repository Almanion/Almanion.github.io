"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { E, frames, findSite, build } = require("./helpers/signal-frontier-construction.cjs");
const F = E.front;
const fresh = () => E.make(F.profile);
const byId = (s, id) => s.units.find(u => u.id === id);
const source = (s, i) => byId(s, s.campaign.camps[i].source);
function destroy(s, u) {
  u.hp = 0;
  u.deadAt = s.t;
  E.development.onDeath(s, u);
}
function visit(s, unit, point, offset = 0) {
  Object.assign(unit, { x: point.x + offset, y: point.y, path: [], order: null });
  E.refreshRecon(s);
}
function saved(s) {
  const snapshot = E.snapshot(s), restored = E.restore(snapshot);
  assert.ok(restored, "load at " + s.t);
  assert.deepEqual(E.snapshot(restored), snapshot);
  return restored;
}
function clock(s, n) {
  // Advance only the director. Use normal spawning, supplies and dispatch.
  for (let i=0; i<n; i++) {
    s.t += .5;
    E.development.operation(s, {}, E.DT);
  }
  E.refreshRecon(s);
}

test("long front is a separate profile with five times the traversable span", () => {
  const s = fresh(), world = E.map(s);
  const old = E.make("frontier-9", { resources:2, arc:true }), west = E.map(old);
  assert.equal(s.version,16);
  assert.deepEqual([world.W,world.H],[west.W*5,west.H]);
  assert.equal(world.links.length,61);
  assert.equal(world.districts.length,42);
  assert.equal(s.campaign.camps.length,10);
  assert.equal(s.campaign.mines.length,34);
  assert.equal(s.caches.length,20);
  assert.equal(s.campaign.camps.filter(c=>c.active).length,2);
  assert.equal(E.observe(s).campaign.camps.length,0);
  assert.ok(JSON.stringify(E.snapshot(s)).length<2000000);
  saved(s);
  for(const oldSave of [old,E.make("frontier-10",{resources:2}),E.make("frontier-9")]) {
    const restored = saved(oldSave);
    assert.equal(restored.front,undefined);
    assert.notEqual(E.map(restored).id,world.id);
  }
  for(const p of [...F.bases.flatMap(b=>[b,...b.sockets]),...F.mines,...F.caches,
      ...F.array,F.relay,F.jammer,F.terminal,F.beacon])
    assert.ok(E.free(p.x,p.y,p.kind?E.C[p.kind].r:20,world),JSON.stringify(p));
  for (const p of F.links) {
    const a={x:p.x+p.w/2,y:p.y+p.h/2}, b={...a}, axis=p.w>p.h?"x":"y";
    a[axis]=p[axis]-40;
    b[axis]=p[axis]+(axis==="x"?p.w:p.h)+40;
    assert.ok(E.travelClear(a,b,24,world),p.id);
  }
});

test("roads, ramps and new construction admit two-way heavy convoys with independent endpoints", () => {
  const s = fresh(), start = E.hero(s);
  const plot = findSite(s,"barracks",start);
  assert.ok(plot && E.purchase(s,"barracks",plot).allowed);
  const nav = E.navigation(s);
  for(const radius of [8,12,22,24]) {
    let a = {...start,map:nav};
    for (const goal of [F.beacon,F.array[1],F.array[0],F.relay,start]) {
      const path=E.pathTo(a,goal,radius);
      assert.ok(path.length && path.length<=400);
      for(const b of path) {
        assert.ok(E.travelClear(a,b,radius,nav),[a.x,a.y,b.x,b.y,radius].join(","));
        a={...b,map:nav};
      }
      assert.equal(E.dist(a,goal),0);
    }
  }
  const troops=s.units.filter(u=>u.group>0);
  assert.ok(E.orderUnits(s,troops.map(u=>u.id),F.beacon.x,F.beacon.y));
  assert.equal(new Set(troops.map(u=>JSON.stringify(u.order))).size,troops.length);
  for(const u of troops)assert.ok(E.dist(u.order,F.beacon)<100);
  saved(s);
});

test("mobilisation is staggered, announced and saved, and a real column leaves its own HQ", () => {
  let s=fresh();
  clock(s,289);
  assert.equal(s.front.radio,null);
  clock(s,1);
  assert.deepEqual(s.front.radio,{index:0,at:159,count:0,goal:{x:320,y:2560}});
  assert.equal(s.campaign.squadSeq,0);
  clock(s,10);
  s=saved(s);
  const pending=E.snapshot(s);
  // A capture can bring forward the next attack but cannot replace a live warning.
  s.front.nextRaid=s.t;
  s.campaign.camps[1].cooldown=0;
  clock(s,1);
  assert.equal(s.front.radio.index,0);
  assert.equal(s.campaign.camps.filter(c=>c.warning>0).length,1);
  s=saved(pending);
  clock(s,18);
  const squad=s.units.filter(u=>u.ai?.raid);
  assert.deepEqual(squad.map(u=>u.kind),["sentinel","runner"]);
  assert.equal(s.front.radio.count,2);
  assert.equal(s.campaign.camps[0].waves,1);
  assert.equal(s.campaign.squadSeq,1);
  for(const u of squad) {
    assert.ok(E.dist(u,source(s,0))<200);
    assert.ok(E.dist(u,E.living(s,"base"))>2000);
    assert.ok(u.ai.waypoints.length>0);
  }
  assert.equal(E.observe(s).units.some(u=>u.ai?.raid),false);
  assert.equal(E.observe(s).campaign.camps.length,0);
  destroy(s,source(s,0));
  clock(s,2);
  assert.ok(squad.every(u=>u.hp>0));
  saved(s);
  const stop=saved(pending);
  destroy(stop,source(stop,0));
  assert.equal(stop.front.radio,null);
  clock(stop,20);
  assert.equal(stop.campaign.squadSeq,0);
  saved(stop);
});

test("intercepts expire from the HUD but retain the last four launches without spying through fog", () => {
  const s=fresh();
  assert.deepEqual(F.intelligence(s).map(b=>b.index),[0,1]);
  // Destroy each column on departure so that the dispatch slots stay free.
  for(let i=0;i<2200;i++){
    s.t+=.5;
    E.development.operation(s,{},E.DT);
    for(const u of s.units)if(u.ai?.raid && u.hp>0)destroy(s,u);
  }
  E.refreshRecon(s);
  assert.equal(s.front.radio,null);
  assert.ok(s.campaign.squadSeq>4);
  const loaded=saved(s), reports=loaded.front.reports;
  assert.equal(reports.length,4);
  assert.ok(reports.every((p,i)=>p.count>0 && (!i || p.at>reports[i-1].at)));
  const last=reports.at(-1);
  assert.ok(last.index>=2);
  assert.deepEqual(F.intelligence(s).map(b=>b.index),[0,1,last.index]);
  assert.ok(F.intelligence(s).every(b=>b.seenAt===undefined && !b.modules.length));
  const hero=E.hero(s), home={x:hero.x,y:hero.y};
  visit(s,hero,F.bases[0],-140);
  const observed=F.intelligence(s)[0];
  assert.deepEqual(observed.modules,["Генератор","Турель","Тяжёлый цех"]);
  assert.equal(observed.seenAt,s.t);
  visit(s,hero,home);
  destroy(s,byId(s,s.campaign.camps[0].modules[2]));
  destroy(s,source(s,0));
  clock(s,2);
  assert.deepEqual(F.intelligence(saved(s))[0],observed);
  visit(s,hero,F.bases[0],-140);
  assert.equal(F.intelligence(s)[0].down,true);
  assert.deepEqual(F.intelligence(s)[0].modules,["Генератор","Турель"]);
  for(const tamper of [
    a=>a.push(last), a=>a.reverse(), a=>a[0].count=0,
    a=>a[0].index=10, a=>a[3].at=s.t+1, a=>a[0].goal.x=-1,
  ]){
    const snapshot=E.snapshot(loaded);
    tamper(snapshot.front.reports);
    assert.equal(E.restore(snapshot),null);
  }
});

test("modules are destructible, finite and influence real production and the heavy roster", () => {
  const s=fresh(), camp=s.campaign.camps[0];
  clock(s,340);
  assert.deepEqual(camp.modules.map(id=>byId(s,id).kind),["power-node"]);
  const cut=saved(s);
  destroy(cut,byId(cut,camp.modules[0]));
  const before=camp.reserve;
  clock(s,60); clock(cut,60);
  assert.ok(camp.reserve>before && camp.reserve>cut.campaign.camps[0].reserve);
  assert.ok(camp.work>cut.campaign.camps[0].work);
  clock(s,1000);
  assert.deepEqual(camp.modules.map(id=>byId(s,id).kind),["power-node","turret","archive-depot"]);
  assert.equal(s.campaign.camps[2].active,true);
  assert.equal(s.campaign.camps[2].waves,0);
  assert.equal(s.campaign.camps[9].active,false);
  assert.ok(F.Bases.composition(s,camp,0).includes("tank"));
  destroy(s,byId(s,camp.modules[2]));
  assert.ok(!F.Bases.composition(s,camp,0).some(k=>k==="tank"||k==="mortar"));
  clock(s,300);
  assert.equal(camp.modules.length,3);
  assert.equal(F.Bases.building(s,camp,2),false);
  saved(s);
});

test("both eastern approach roads cross every intermediate sector and target the landing zone", () => {
  const s=fresh(), base=E.living(s,"base");
  for(const index of [8,9]){
    if(index===9)clock(s,12); // Let the first dispatch leave the minimum radio slot.
    const fort=source(s,index), camp=s.campaign.camps[index];
    fort.hp--;
    camp.active=true;
    camp.cooldown=0;
    s.front.nextRaid=0;
    s.front.cursor=index;
    clock(s,29);
    assert.equal(s.front.radio.index,index);
    assert.equal(s.campaign.squadSeq,index-7);
    const squad=s.units.filter(u=>u.ai?.squad===s.campaign.squadSeq);
    assert.equal(squad.length,2);
    assert.ok(squad.every(u=>u.ai.waypoints.length===7 && E.dist(u.ai.goal,base)===0));
    const road=squad[0].ai.waypoints;
    assert.ok(road.slice(0,4).every(p=>index===8?p.y<1300:p.y>3600));
    let p=fort;
    for(const next of [...road,base]){
      const route=E.pathTo({...p,map:F.id},next,24);
      assert.equal(E.dist(route.at(-1),next),0);
      p=next;
    }
    saved(s);
  }
});

test("destroyed forts release artillery locks, and interrupted charges and forged saves are checked", () => {
  const s=fresh(),fort=source(s,1);
  Object.assign(fort,{wind:.2,cool:5.1,target:{id:s.seq,x:500,y:2000}});
  Object.assign(fort.combat,{mode:"aim",time:.2,total:1.4});
  destroy(s,fort);
  assert.equal(fort.combat.mode,"idle");
  assert.equal(fort.target,null);
  assert.equal(fort.cool,0);
  E.refreshRecon(s);
  saved(s);
  for(const tamper of [
    p=>p.front.stage++,
    p=>p.front.upload=F.UPLOAD,
    p=>p.campaign.camps[3].source=p.campaign.camps[1].source,
    p=>p.campaign.camps[0].reserve=500,
    p=>p.campaign.camps[0].modules.push(p.campaign.camps[0].source),
    p=>p.campaign.camps[0].warning=12,
    p=>p.front.radio={index:30,at:p.t,count:0,goal:{x:1,y:2}},
    p=>p.campaign.camps[8].waves++,
    p=>p.campaign.id="frontier-10",
    p=>p.version=15,
  ]){
    const copy=E.snapshot(s);
    tamper(copy);
    assert.equal(!!E.restore(copy),false,String(tamper));
  }
});

function quiet() {
  const s=fresh();
  for (const u of s.units)
    if(u.team && !["jammer","citadel"].includes(u.kind)) destroy(s,u);
  E.refreshRecon(s);
  return s;
}
function deposit(s,id,amount) {
  const mine=s.campaign.mines.find(m=>m.id===id);
  mine.remaining-=amount;
  s.campaign.deposited+=amount;
  s.economy.alloy+=amount;
}

test("all five links require real ground presence, local ore, two teams and a forward base", () => {
  let s=quiet();
  const army=()=>[E.hero(s),...s.units.filter(u=>u.kind==="rifle")];
  const [hero,a,b,c]=army();
  visit(s,hero,F.relay); visit(s,a,F.relay,40);
  visit(s,s.units.find(u=>u.kind==="drone"),F.relay,-40);
  E.step(s);
  assert.equal(s.front.link,0,"a worker cannot capture a ring");
  visit(s,b,F.relay,-40);
  frames(s,180);
  assert.ok(Math.abs(s.front.link-9)<1e-6);
  visit(s,b,F.relay,220);
  const partial=s.front.link;
  frames(s,30);
  assert.equal(s.front.link,partial);
  visit(s,c,F.relay,-40);
  frames(s,730);
  assert.equal(s.front.stage,1);
  assert.equal(s.relay.online,true);
  deposit(s,"home",F.ORE);
  E.step(s);
  assert.equal(F.progress(s,E).value,0);
  deposit(s,"kiln",480); deposit(s,"bay",F.ORE-480);
  E.step(s);
  assert.equal(s.front.stage,1);
  s.campaign.tier=2;
  E.step(s);
  assert.equal(s.front.stage,2);
  assert.deepEqual(E.observe(s).observationTask.points,F.array);
  visit(s,hero,F.array[0]);visit(s,a,F.array[0],42);visit(s,b,F.array[1]);
  frames(s,10);
  assert.equal(s.front.sync,0);
  visit(s,c,F.array[1],42);
  frames(s,120);
  s=saved(s);
  frames(s,1090);
  assert.equal(s.front.stage,3);
  assert.equal(E.shielded(s),true);
  assert.match(E.objective(s).title,/контур/);
  s.campaign.tier=3;
  assert.ok(E.objective(s).buildEast);
  destroy(s,E.living(s,"jammer"));
  E.step(s);
  assert.equal(s.front.stage,3);
  const target=F.footholds[0];
  visit(s,E.hero(s),target);
  // A real worker completes the site with the normal build order.
  visit(s,s.units.find(u=>u.kind==="drone"),target,-120);
  const forward=build(s,"barracks",target,1);
  E.step(s);
  assert.equal(s.front.stage,4);
  assert.equal(E.shielded(s),false);
  assert.equal(F.fieldBase(s).id,forward.id);
  assert.equal(s.front.approach,"siege");
  for(const [i,u] of army().entries())visit(s,u,F.beacon,(i-1)*38);
  frames(s,12);
  assert.equal(s.front.upload,0);
  destroy(s,source(s,9));
  E.step(s);
  assert.equal(s.status,"playing","destroying the citadel alone is insufficient");
  assert.ok(s.front.upload>0);
  destroy(s,forward);
  E.refreshRecon(s);
  s=saved(s);
  frames(s,2420);
  assert.equal(s.status,"won");
  assert.equal(s.front.marks.length,5);
  assert.equal(s.approach,"siege");
  saved(s);
});

test("infiltration bypasses a live citadel and contesting the beacon suspends rather than erases progress", () => {
  const s=quiet();
  const hero=E.hero(s), team=s.units.filter(u=>u.kind==="rifle");
  visit(s,hero,F.footholds[0]);
  visit(s,s.units.find(u=>u.kind==="drone"),F.footholds[0],150);
  build(s,"barracks",F.footholds[0],1);
  deposit(s,"kiln",F.ORE);
  s.campaign.tier=3;
  for (const [i,u] of team.entries())visit(s,u,F.relay,i*35);
  frames(s,920);
  visit(s,hero,F.array[0]);visit(s,team[0],F.array[0],42);
  visit(s,team[1],F.array[1]);visit(s,team[2],F.array[1],42);
  frames(s,1220);
  assert.equal(s.front.stage,3);
  visit(s,hero,F.terminal);
  for(let i=0;i<230;i++)E.step(s,{interact:true});
  assert.equal(s.terminal.alarm,false);
  s.economy.kit=true;
  for(let i=0;i<230;i++)E.step(s,{interact:true});
  assert.equal(s.terminal.alarm,true);
  assert.equal(s.front.stage,4);
  frames(s,450);
  assert.equal(s.terminal.window,0);
  assert.equal(s.front.approach,"infiltration");
  saved(s);
  for(const [i,u] of team.entries())visit(s,u,F.beacon,i*36);
  frames(s,22*60);
  const value=s.front.upload;
  assert.ok(value>0);
  const foe=s.units.find(u=>u.hp>0 && u.ai?.raid);
  assert.ok(foe);
  assert.deepEqual(foe.ai.goal,F.beacon);
  visit(s,foe,F.beacon,-70);
  assert.ok(E.objective(s).held[0].contested);
  E.step(s);
  assert.equal(s.front.upload,value);
  assert.ok(E.objective(s).held[0].contested);
  destroy(s,foe);
  for(let i=0;i<100*60 && s.status==="playing";i++){
    for (const u of s.units) if(u.hp>0 && u.ai?.raid) destroy(s,u);
    E.step(s);
  }
  assert.equal(s.status,"won");
  assert.ok(E.living(s,"citadel"));
  assert.equal(s.approach,"infiltration");
  saved(s);
});
