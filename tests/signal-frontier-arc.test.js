"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {E,findSite,frames,build} = require("./helpers/signal-frontier-construction.cjs");
const M = require("../game-source/signal-frontier/src/minimap");
const A=E.arc;
const fresh=()=>E.make("frontier-9",{resources:2,arc:true});
const isLock=u=>u.kind==="turret"&&A.locks.some(p=>u.x===p.x&&u.y===p.y);
function quiet(){
  const s=fresh();
  for(const u of s.units)if(u.team&&u.kind!=="citadel"&&!isLock(u))u.hp=0;
  for(const c of s.campaign.camps)c.reserve=0;
  E.refreshRecon(s);
  return s;
}
function roundTrip(s){
  const copy=E.snapshot(s);
  const next=E.restore(copy);
  assert.ok(next,"save must restore at "+s.t);
  assert.deepEqual(E.snapshot(next),copy);
  return next;
}
function visit(s,p,u=E.hero(s)){
  Object.assign(u,{x:p.x,y:p.y,path:[],order:null});
  E.refreshRecon(s);
}
function walk(s,p){
  const h=E.hero(s);
  for(let i=0;i<320;i++){
    const d=E.dist(p,h);
    if(d<5)return;
    E.step(s,{x:(p.x-h.x)/d,y:(p.y-h.y)/d});
  }
  assert.fail("walk interrupted");
}

test("arc deployments are isolated from earlier western and archive saves",()=>{
  const arc=fresh(),w=E.map(arc),east=E.make("frontier-10",{resources:2,arc:true});
  assert.equal(arc.version,15);
  assert.deepEqual([w.id,w.W,w.H,w.districts.length,w.links.length],["districts-arc",4400,4960,19,23]);
  assert.equal(arc.campaign.mines.length,14);
  assert.equal(arc.caches.length,8);
  assert.equal(arc.economy.alloy,180);assert.equal(arc.economy.matter,0);
  assert.equal(arc.units.filter(u=>u.kind==="turret").length,10);
  const initialGarrison=E.make("frontier-9").units.filter(u=>u.team&&E.C[u.kind].speed).length;
  assert.equal(arc.units.filter(u=>u.team&&E.C[u.kind].speed).length,initialGarrison+21+6);
  assert.equal(A.count(arc),0);
  assert.equal(Buffer.byteLength(JSON.stringify(E.snapshot(arc)))<2000000,true);
  for(const [s,v,id,x,y] of [[E.make("frontier-9"),11,"districts",3600,3840],
    [E.make("frontier-9",{resources:2}),13,"districts",3600,3840],
    [east,14,"districts-east",5600,3840]]){
    assert.equal(s.arc,undefined);
    assert.deepEqual([s.version,E.map(s).id,E.map(s).W,E.map(s).H],[v,id,x,y]);
    roundTrip(s);
    assert.equal(E.restore({...E.snapshot(s),arc:arc.arc}),null);
  }
  assert.equal(E.restore({...E.snapshot(arc),version:13}),null);
  assert.equal(E.restore({...E.snapshot(arc),arc:null}),null);
  roundTrip(arc);
});

test("districts, garrisons and resources sit on reachable terrain; heavy units detour around narrow bridges",()=>{
  const s=fresh(),world=E.map(s),t=E.terrainFor(s),base=E.hero(s),nav=E.navigation(s);
  let large=0,old=0;
  for(let y=20;y<world.H;y+=40)for(let x=20;x<world.W;x+=40){
    if(t.free(x,y,8))large++;
    if(E.terrain.free(x,y,8))old++;
  }
  assert.ok(large>old*1.4);
  for(const u of s.units)assert.ok(E.free(u.x,u.y,E.C[u.kind].r,s),u.kind+" "+u.id);
  for(const b of world.walls)for(const x of [b.x,b.x+b.w-1])for(const y of [b.y,b.y+b.h-1]){
    assert.ok(t.level(x,y)>=0);assert.equal(t.level(x,y),t.level(b.x,b.y));
  }
  const toVisit=[A.capsule,...A.antennae,A.ring,...A.locks,...s.caches,...s.campaign.mines,
    ...A.guards.map(([,x,y])=>({x,y})),...E.terminalSites(s),s.relay,E.living(s,"citadel")];
  for(const r of [8,14,20,22,24,28])for(const p of toVisit){
    let prev=base;
    const path=E.pathTo(base,p,r);
    for(const node of path){
      assert.ok(E.travelClear(prev,node,r,nav),r+" invalid segment "+JSON.stringify(node));
      prev=node;
    }
    assert.ok(E.dist(prev,p)<.01,r+" failed to reach "+JSON.stringify(p));
  }
  for(const p of world.links){
    const y=p.axis?p.axis==="y":p.h>p.w;
    const src={x:p.x+(y?p.w/2:5),y:p.y+(y?5:p.h/2)},dst={x:p.x+p.w-(y?p.w/2:5),y:p.y+p.h-(y?5:p.h/2)};
    assert.equal(E.travelClear(src,dst,8,nav),p.id!=="citadel-rear",p.id+" drone");
    assert.equal(E.travelClear(src,dst,24,nav),!["footbridge","salt-walk","citadel-rear"].includes(p.id),p.id+" tank");
  }
});

test("capsule rescue requires the interaction and a real journey back, pays once across reloads",()=>{
  let s=fresh();
  walk(s,A.capsule);
  assert.equal(E.interaction(s).type,"rescue");
  for(let i=0;i<48;i++)E.step(s,{interact:true});
  assert.ok(s.arc.charge>0&&s.arc.charge<1);s=roundTrip(s);
  for(let i=0;i<42;i++)E.step(s,{interact:true});
  assert.equal(s.arc.rescue,1);assert.equal(E.interaction(s),null);
  assert.equal(s.economy.alloy,180);
  s=roundTrip(s);
  walk(s,E.living(s,"base"));
  assert.equal(s.arc.rescue,2);assert.equal(s.economy.alloy,260);
  s=roundTrip(s);
  frames(s,8);assert.equal(s.economy.alloy,260);assert.equal(A.count(s),1);
  s.arc.rescue=1;
  assert.equal(E.restore(s),null,"cannot replay a paid rescue");
});

test("two operators synchronize the array; the persistent sensors obey cliffs and fog",()=>{
  let s=quiet();
  const a=A.antennae[0],b=A.antennae[1];
  visit(s,a);frames(s,24);assert.equal(s.arc.sync,0);
  visit(s,b,s.units.find(u=>u.kind==="rifle"));frames(s,150);
  assert.ok(s.arc.sync>2&&s.arc.sync<3);
  visit(s,{x:400,y:2400});const held=s.arc.sync;
  frames(s,30);assert.equal(held,s.arc.sync);
  s=roundTrip(s);visit(s,a);frames(s,330);
  assert.equal(s.arc.sync,8);
  for(const u of s.units.filter(u=>!u.team&&u.kind!=="drone"&&E.C[u.kind].speed))
    visit(s,{x:340,y:2490},u);
  const observed=E.observe(s);
  assert.equal(observed.fog.observers.filter(u=>String(u.id).startsWith("array-")).length,2);
  assert.ok(E.visible(s,0,a)&&E.visible(observed,0,b));
  assert.equal(E.visible(s,0,{x:2330,y:800}),false,"no vision up the northern ledge");
  assert.equal(A.radar(s,1).length,0);
  roundTrip(s);
});

test("the two groups that attack the ring already exist, can be ambushed and only move once",()=>{
  const s=fresh();
  const teams=A.relief.map(team=>team.map(([kind,x,y])=>s.units.find(u=>u.kind===kind&&u.x===x&&u.y===y)));
  for(const u of s.units)if(u.team&&u.kind!=="citadel"&&!isLock(u)&&!teams.flat().includes(u))u.hp=0;
  visit(s,A.ring);
  const seq=s.seq;
  E.step(s);
  assert.equal(s.arc.hold,E.DT);
  for(const u of teams[0])assert(E.dist(u.ai.home,A.ring)<100);
  for(const u of teams[1])assert(E.dist(u.ai.home,A.ring)>700);
  const a=teams[0][0],distance=E.dist(a,A.ring);
  frames(s,60);assert.ok(E.dist(a,A.ring)<distance-50);
  for(const u of teams[0])u.hp=0;
  teams[1][1].hp=0;
  frames(s,490);
  assert(E.dist(teams[1][0].ai.home,A.ring)<100);
  assert(E.dist(teams[1][1].ai.home,A.ring)>700);
  assert.equal(s.seq,seq,"no extra soldiers created");
  const enemy=teams[1][0];
  visit(s,{x:A.ring.x+42,y:A.ring.y},enemy);
  const held=s.arc.hold;
  E.step(s);
  assert.equal(s.arc.hold,held,"contested sector");
  assert.match(A.progress(E.observe(s),E,"ring"),/^Враг в круге/);
  assert.doesNotMatch(A.progress(s,{...E,visible:()=>false},"ring"),/^Враг в круге/);
  for(const u of teams[1])u.hp=0;
  E.refreshRecon(s);
  const next=roundTrip(s);
  frames(next,710);
  assert.equal(next.arc.hold,A.HOLD);
  const h=E.hero(next);
  h.hp=70;h.repair=0;frames(next,60);
  assert.ok(Math.abs(h.hp-78)<1e-6);
  visit(next,{x:1600,y:4440});frames(next,15);
  assert.ok(Math.abs(h.hp-78)<1e-6,"no healing outside");
  roundTrip(next);
});

test("glass deposit pays only after real extraction, including a partial delivery and a reload",()=>{
  let s=quiet();
  visit(s,{x:A.vein.x-215,y:A.vein.y});
  const node=build(s,"outpost",A.vein);
  assert.equal(node.site,A.vein.id);
  const workers=s.units.filter(u=>!u.team&&u.kind==="drone");
  const assigned=E.support.assignResource(s,workers.map(u=>u.id),A.vein.id);
  assert.ok(assigned.allowed);
  const mined=()=>A.vein.stock-s.campaign.mines.find(m=>m.id===A.vein.id).remaining;
  for(let n=0;n<7500&&mined()<40;n++)E.step(s);
  assert.ok(mined()>=40&&mined()<A.QUOTA,"mining began");
  assert.equal(s.economy.matter,0);
  s=roundTrip(s);
  for(let n=0;n<4500&&mined()<A.QUOTA;n++)E.step(s);
  assert.ok(mined()>=A.QUOTA);
  assert.equal(s.economy.matter,A.MATTER);
  assert.equal(s.arc.extracted,true);
  s=roundTrip(s);
  frames(s,120);assert.equal(s.economy.matter,A.MATTER);
  const forged=E.snapshot(s);
  forged.economy.matter+=A.MATTER;assert.equal(E.restore(forged),null);
  forged.economy.matter=0;forged.arc.extracted=false;
  assert.equal(E.restore(forged),null,"cannot replay ore reward");
});

test("the eastern interlock changes genuine navigation, sight and fire but never bypasses the citadel shield",()=>{
  let s=quiet();
  const from={x:3760,y:2180},to={x:3460,y:2180};
  visit(s,from);
  const h=E.hero(s),tower=i=>s.units.find(u=>isLock(u)&&u.x===A.locks[i].x);
  assert.ok(!E.travelClear(h,to,24,E.navigation(s)));
  assert.ok(!E.clear(h,to));assert.ok(!E.visible(s,0,to));
  assert.ok(E.pathTo(h,to,24).length>=4);
  tower(0).hp=0;E.step(s);assert.equal(s.arc.locks,1);assert.equal(s.arc.open,false);
  s=roundTrip(s);assert.ok(!E.clear(E.hero(s),to));
  tower(1).hp=0;E.step(s);
  assert.ok(s.arc.open);
  assert.ok(E.travelClear(E.hero(s),to,24,E.navigation(s)));
  assert.deepEqual(E.pathTo(E.hero(s),to,24),[to]);
  assert.ok(E.clear(E.hero(s),to));assert.ok(E.visible(s,0,to));
  assert.ok(E.visible(E.observe(s),0,to));
  assert.equal(E.map(s).walls.some(w=>w.gate==="rim"),false);
  assert.equal(E.shielded(s),true);
  s=roundTrip(s);assert.ok(E.clear(E.hero(s),to));
  // Save during the crossing, with a formation and the scout on the exact
  // cells previously occupied by the barrier. A closed gate still blocks it.
  const crossing={x:A.gate.x+A.gate.w/2,y:A.gate.y+A.gate.h/2};
  visit(s,crossing);
  visit(s,{...crossing,y:crossing.y+40},E.living(s,"rifle"));
  assert.ok(E.free(crossing.x,crossing.y,14,E.map(s)));
  assert.ok(!E.free(crossing.x,crossing.y,14,A.id));
  s=roundTrip(s);
  assert.deepEqual(E.firingPath(E.hero(s),{...to,kind:"sentinel",team:1,map:A.id}),[]);
  const sealed=quiet();visit(sealed,crossing);
  assert.equal(E.restore(E.snapshot(sealed)),null);
  s.arc.open=false;
  assert.equal(E.restore(s),null);
  assert.equal(E.map(fresh()).walls.some(w=>w.gate==="rim"),true,"other operations stay locked");
});

test("the journal marks only coordinates; destruction, depletion and fog remain authoritative",()=>{
  const s=fresh(), before=E.snapshot(s),normal=M.collect(s),tracked=M.collect(s,[],"array");
  assert.equal(normal.filter(m=>m.symbol==="signal").length,1);
  assert.equal(tracked.filter(m=>m.key.startsWith("task:array")).length,2);
  assert.deepEqual(tracked.filter(m=>m.symbol==="enemy"),normal.filter(m=>m.symbol==="enemy"));
  assert.equal(E.observe(s).campaign.mines.some(p=>p.id==="glass"),false);
  assert.deepEqual(E.snapshot(s),before);
  for(const field of [{sync:8.1},{hold:-1},{rescue:3},{charge:2},{open:true},{locks:2},{extracted:true}])
    assert.equal(E.restore({...before,arc:{...before.arc,...field}}),null);
  for(const site of [A.capsule,...A.antennae,A.ring]){
    visit(s,site);
    const plan=E.construction.check(s,"logistics",site);
    assert.ok(!plan.allowed);
  }
  visit(s,{x:3880,y:780});
  const storm=s.campaign.mines.find(m=>m.id==="storm");
  for(let turn=0;turn<4;turn++)assert.ok(findSite(s,"condenser",storm,turn),"storm condenser "+turn);
});

test("painted road centres and shoulders clear the walls on both western plates",()=>{
  for(const s of [fresh(),E.make("frontier-9",{resources:2})]){
    const world=E.map(s),T=E.terrainFor(world);
    for(const road of world.roads)for(let k=1;k<road.length;k++){
      const [x,y]=road[k-1],dx=road[k][0]-x,dy=road[k][1]-y;
      const steps=Math.ceil(Math.hypot(dx,dy)/5);
      for(let j=0;j<=steps;j++){
        const a=x+dx*j/steps,b=y+dy*j/steps;
        assert.ok(T.free(a,b,24),"road leaves the deck near "+a+","+b);
        for(const wall of world.walls){
          if(wall.gate)continue; // the rear barrier deliberately spans the road
          const d=Math.hypot(Math.max(0,wall.x-a,a-wall.x-wall.w),Math.max(0,wall.y-b,b-wall.y-wall.h));
          assert.ok(d>=38,"painted lane under a solid roof at "+a+","+b);
        }
      }
    }
  }
});
