"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../game-source/signal-frontier/src/engine.js");
const T = require("../game-source/signal-frontier/src/touch-controls.js");

function fixture() {
  const s = E.make("frontier-9", { resources:2, arc:true }), hero = E.hero(s);
  const enemies = s.units.filter(u => u.kind === "sentinel");
  const view = {
    width:800, height:500, camera:{scale:.64},
    screen: (x, y, z = 0) => ({
      x: 400 + (x - hero.x) * .64,
      y: 250 + (y - hero.y - E.elevation(x, y, s) - z + E.elevation(hero.x,hero.y,s)) * .64 * .73,
    }),
  };
  return {s, hero, enemies, view};
}

test("all stick sizes preserve direction, neutral contact, fine steps and a full-speed outer ring", () => {
  for (const radius of [30,38,42]) {
    const stick = {cx:72, cy:610, radius};
    for (let i=0; i<32; i++) {
      const a=i*Math.PI/16, dx=Math.cos(a), dy=Math.sin(a);
      let speed=0;
      for (let d=0; d<100; d+=.5) {
        T.deflect(stick,72+dx*d,610+dy*d,false);
        const next=Math.hypot(stick.x,stick.y);
        assert(next+1e-8 >= speed && next<=1+1e-8);
        if(d<=6) assert(next<1e-8);
        if(d>=radius) assert(Math.abs(1-next)<1e-8);
        if(d>6) assert(Math.abs(stick.x*dy-stick.y*dx)<1e-8);
        assert(Math.hypot(stick.visualX,stick.visualY)<=radius+1e-8);
        assert(!stick.firing);
        speed=next;
      }
    }
  }
});

test("inner aim does not fire, the trigger ignores jitter, full return stops both", () => {
  for (const radius of [30,38,42]) {
    const stick = {cx:0,cy:0,radius};
    for (const [d,active,fire] of [
      [0,false,false],[5,false,false],[9,true,false],[.46*radius,true,false],
      [.48*radius,true,true],[.45*radius,true,true],[.33*radius,true,true],
      [.31*radius,true,false],[.37*radius,true,false],[0,false,false],
    ]) {
      T.deflect(stick,d,0,true);
      assert.equal(stick.active,active);
      assert.equal(stick.firing,fire);
    }
    assert.equal(stick.used,true,"releasing an aimed gesture must not add a tap shot");
  }
});

test("aim assistance respects visible bearings, narrow lock limits, the viewport and an opt out", () => {
  const {s, hero, enemies:[u], view}=fixture();
  Object.assign(u,{x:620,y:2390.5});
  E.refreshRecon(s);
  assert(E.visible(s,0,u) && E.fireClear(hero,u));
  const before=JSON.stringify(E.snapshot(s)), stick={cx:0,cy:0,radius:38};
  function aim(degrees, enabled=true) {
    const a=degrees*Math.PI/180;
    T.deflect(stick,35*Math.cos(a),35*Math.sin(a),true);
    return T.bearing(E,s,view,stick,enabled);
  }
  assert.notEqual(aim(6).x,u.x);
  assert.equal(aim(4).x,u.x);
  assert.equal(aim(6).x,u.x);
  assert.notEqual(aim(8).x,u.x);
  assert.equal(aim(1).x,u.x);
  const manual = aim(1,false);
  assert.equal(stick.lock,null);
  assert(Math.abs((manual.y-hero.y)*.73/(manual.x-hero.x)-Math.tan(Math.PI/180))<1e-8);
  view.width=495;
  assert.notEqual(aim(0).x,u.x);
  assert.equal(JSON.stringify(E.snapshot(s)),before);
});

test("a tap on a specific opponent beats distance, never fog, friendly units, a shield or cover", () => {
  const {s,hero,enemies:[near,far],view}=fixture();
  Object.assign(near,{x:525,y:2370});
  Object.assign(far,{x:620,y:2250});
  E.refreshRecon(s);
  const quick = u => {
    const p = u && view.screen(u.x,u.y,10);
    return T.bearing(E,s,view,null,true,p && {clientX:p.x,clientY:p.y});
  };
  assert.equal(quick().x,near.x);
  assert.equal(quick(far).x,far.x);
  far.hp=0;
  assert.equal(quick(far).x,near.x);
  const other = s.units.find(u => u.kind === "citadel");
  Object.assign(other,{x:620,y:2250});
  E.refreshRecon(s);
  assert(E.shielded(s));
  assert.notEqual(quick(other).x,other.x);
  const hidden = {...E,visible:()=>false};
  const aim = T.bearing(hidden,s,view,null,true);
  assert(Math.abs(E.dist(hero,aim)-E.stats(s,hero).range)<.01);

  const edge=fixture(), blocked=edge.enemies[0], safe=edge.enemies[1];
  Object.assign(edge.hero,{x:650,y:2239});
  Object.assign(blocked,{x:875,y:2239});
  Object.assign(safe,{x:420,y:2420});
  E.refreshRecon(edge.s);
  assert(E.visible(edge.s,0,blocked) && E.clear(edge.hero,blocked));
  assert(!E.fireClear(edge.hero,blocked) && E.fireClear(edge.hero,safe));
  const p=edge.view.screen(blocked.x,blocked.y,10);
  const result=T.bearing(E,edge.s,edge.view,null,true,{clientX:p.x,clientY:p.y});
  assert.equal(result.x,safe.x);
});

test("dragging from the pad lifts the mark without creating a dead strip at the top", () => {
  for (const top of [52,119]) {
    let last=0;
    for (let y=top; y<900; y++) {
      const lifted=T.orderPoint(78,y,top,true);
      assert(lifted.clientY>last && lifted.clientY>=top && y-lifted.clientY<=50);
      assert.equal(lifted.clientX,78);
      last=lifted.clientY;
      assert.equal(T.orderPoint(78,y,top,false).clientY,y);
    }
  }
});
