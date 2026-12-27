/* Decisions for the current operations. Only confirmed contacts enter
 * this module. There is no access to player controls, waypoints or aim. */
(function (root) {
  "use strict";

  // Time from the warning to when a bolt would intersect a moving target.
  // At t = delay the muzzle is already muzzle units along the firing line.
  function intercept(dx, dy, vx, vy, delay, muzzle) {
    const speed = 520, offset = muzzle - delay * speed;
    const a = speed * speed - vx * vx - vy * vy,
      b = dx * vx + dy * vy - speed * offset,
      c = dx * dx + dy * dy - offset * offset;
    return Math.max(delay, (b + Math.sqrt(Math.max(0, b * b + a * c))) / a);
  }

  // Three measured positions, at 1/6 s intervals, tell a turn from a
  // change of pace. Extrapolate a short arc from observed displacement.
  function courses(dx, dy, vx, vy, px, py, burst, muzzle) {
    const d = Math.max(.001, Math.hypot(dx, dy)), speed = Math.hypot(vx, vy);
    const pv = Math.hypot(px, py), delay = burst ? .55 : 22 / 60;
    const time = intercept(dx, dy, vx, vy, delay, muzzle);
    const turn = pv < 8 ? 0 : Math.atan2(px * vy - py * vx, px * vx + py * vy) * 6;
    const change = Math.hypot(vx - px, vy - py);
    const features = [speed / 220, Math.min(1, change / 220), time * .5,
      Math.abs(dx * vy - dy * vx) / d / 220, (dx * vx + dy * vy) / d / 220,
      burst ? 1 : 0,
      Math.min(1, Math.abs(turn) / 3), (speed - pv) / 220];
    const offsets = [[0, 0], [vx * time * .5, vy * time * .5], [vx * time, vy * time]];
    let arc = offsets[2];
    if (Math.abs(turn) > .04 && Math.abs(turn) < 4.5) {
      let t = time;
      for (let n = 0; n < 2; n++) {
        const a = turn * (t + 1 / 6) * .5;
        const chord = 2 * Math.sin(turn * t * .5) / turn;
        arc = [(vx * Math.cos(a) - vy * Math.sin(a)) * chord,
          (vy * Math.cos(a) + vx * Math.sin(a)) * chord];
        t = delay + Math.max(0, Math.hypot(dx + arc[0], dy + arc[1]) - muzzle) / 520;
      }
    }
    offsets.push(arc);
    return { features, offsets };
  }

  // Training and held-out comparisons live in tools/signal-aim-lab.js.
  // Six hidden units. The sigmoid on the four independent probabilities is
  // monotonic, so inference only compares the logits. Never run this per frame.
  const weights = Object.freeze([
    -0.76811, 1.22229, 3.82109, -0.95493, -0.90877, 0.1709, -0.21836, -3.56955, -5.87379,
    1.70702, -1.23096, -0.38721, -0.398, 0.02201, 1.64121, 1.0991, 1.4978, -2.72289,
    -3.41568, 0.17044, 2.11345, 2.93134, 5.75054, -0.73037, -0.07863, 0.4779, -0.49585,
    -0.49689, -3.60281, 3.69916, 5.09511, -0.44847, 0.10233, -0.5708, -1.47784, -1.95844,
    -0.21339, -0.72442, 1.29976, -0.56178, -4.18676, 0.4608, -0.15062, -1.57528, -3.70649,
    1.01818, -3.59714, 2.85002, 5.08944, -0.35904, -2.04941, 0.21262, 2.40734, -3.75539,
    -1.63463, 2.81353, 0.10346, -1.42783, -0.61154, -1.3144, 0.93575,
    0.38243, 0.84905, 0.02182, -1.4812, -1.13675, 0.82204, -0.38882,
    2.14149, -0.82744, -0.97921, -1.03354, -1.25093, 2.30246, -1.25571,
    2.13789, -0.31149, -1.17523, -0.96163, -1.05221, 1.89285, -1.44503,
  ]);
  function vehicleCourse(features, w = weights) {
    const hidden = [];
    let k = 0;
    for (let j = 0; j < 6; j++) {
      let v = w[k++];
      for (let i = 0; i < 8; i++) v += features[i] * w[k++];
      hidden.push(Math.tanh(v));
    }
    let choice = 0, best = -Infinity;
    for (let j = 0; j < 4; j++) {
      let v = w[k++];
      for (const x of hidden) v += x * w[k++];
      if (v > best) {
        best = v;
        choice = j;
      }
    }
    return choice;
  }
  function analyticCourse(x) {
    return x[6] > .025 && x[6] < .9 && Math.abs(x[7]) < .12 ? 3 : 2;
  }
  function create(E, chooseVehicle = vehicleCourse) {
    const closing = u => u.kind === "runner" || u.kind === "bomber";
    const burst = u => u.kind === "sentinel" || u.kind === "warden";
    function aim(s, u, target, def) {
      const ai = u.ai, top = E.C[target.kind].speed;
      const vx = ai.vx || 0, vy = ai.vy || 0, speed = Math.hypot(vx, vy);
      // A new contact, a dash, or an interrupted observation is not a track.
      // Keep melee, guided rockets, tank traverse and marked areas distinct.
      if (!top || speed < 8 || speed > top * 1.05 ||
          ai.seen?.id !== target.id || s.t - ai.seenAt > .18 ||
          (s.t - ai.seenAt > .06 && E.dist(ai.seen, target) < .25) ||
          !(burst(u) || u.kind === "turret" || (u.kind === "bastion" && !def.siege)))
        return target;
      const dx = target.x - u.x, dy = target.y - u.y, muzzle = def.r + 9;
      let ox, oy;
      if ((target.kind === "armored" || target.kind === "hero") && ai.pvx !== undefined) {
        const { features, offsets } = courses(dx, dy, vx, vy, ai.pvx, ai.pvy, burst(u), muzzle);
        const choice = target.kind === "armored" ? chooseVehicle(features) : analyticCourse(features);
        [ox, oy] = offsets[choice];
      } else {
        const time = intercept(dx, dy, vx, vy, burst(u) ? .55 : 22 / 60, muzzle);
        ox = vx * time;
        oy = vy * time;
      }
      const point = { x: target.x + ox, y: target.y + oy };
      const world = E.map(s);
      // No predicted shot into a cliff, outside the bolt's reach or across
      // a wall. A failed projection falls back to the actual visible contact.
      return point.x >= 24 && point.x <= world.W - 24 && point.y >= 24 && point.y <= world.H - 24 &&
        E.dist(u, point) < def.range + muzzle && E.fireClear(u, point) ? point : target;
    }

    // Only count committed attacks. This table lives for one simulation step
    // and is rebuilt from the same wind-ups and missiles after a restore.
    function reserve(frame, u, def) {
      if (!frame.commitments || !u.target?.id) return;
      const id = u.target.id;
      const amount = burst(u) ? (u.combat.mode === "aim" ? 3 : u.combat.burst) * def.damage * .65 :
        u.kind === "flamer" ? def.damage * .65 : def.damage;
      frame.commitments.set(id, (frame.commitments.get(id) || 0) + amount);
      if (frame.barrages && (u.kind === "mortar" || def.siege)) frame.barrages.push(u.target);
    }
    function committed(s, frame) {
      if (!frame.commitments) {
        frame.commitments = new Map();
        if (s.front?.revision === 2) frame.barrages = [];
        for (const ally of s.units)
          if (ally.team && ally.hp > 0 && ally.combat && ally.combat.mode !== "idle")
            reserve(frame, ally, E.stats(s, ally));
        for (const b of s.bullets) {
          if (b.team && b.guided && b.lockId)
            frame.commitments.set(b.lockId, (frame.commitments.get(b.lockId) || 0) + b.damage);
          else if (frame.barrages && b.team && b.kind === "shell" && b.life > 0)
            frame.barrages.push({ x: b.tx, y: b.ty });
        }
      }
      return frame.commitments;
    }
    function areaBonus(u, v, contacts) {
      const flame = u.kind === "flamer", cone = Math.cos(65 * Math.PI / 360);
      const dx = v.x - u.x, dy = v.y - u.y, d = Math.hypot(dx, dy);
      let score = 0;
      for (const q of contacts) {
        if (q === v) continue;
        if (flame) {
          const x = q.x - u.x, y = q.y - u.y, reach = Math.hypot(x, y);
          if (reach < E.balance.units.flamer.range && dx * x + dy * y > d * reach * cone)
            score += 1;
        } else if (Math.abs(v.x - q.x) < 78 && E.dist(v, q) < 78 && E.clear(v, q))
          score += 1;
        if (score >= 4) break;
      }
      return score * 1.6;
    }
    function shielded(from, to, contacts) {
      for (const v of contacts) {
        if (!v.guard || v.guard.lift < 1) continue;
        // The support module uses the actual width, orientation and facing
        // of a raised shield, including an ally directly behind the plate.
        if (E.support.plateContact(v, {
          kind: "bolt", x: from.x, y: from.y, vx: to.x - from.x, vy: to.y - from.y,
        }, to) !== null) return true;
      }
      return false;
    }
    function acquire(s, frame, u, contacts) {
      if (contacts.length < 2) return contacts[0];
      const focus = contacts.find(v => v.id === u.ai.seen?.id);
      // Don't evaluate a second firing plan mid-burst. Ordinary movement
      // keeps its target between the staggered tactical decisions.
      if (u.combat.mode !== "idle") return focus || contacts[0];
      if (focus && u.think > 0 && u.cool > 0) return focus;
      const orders = committed(s, frame);
      let target, best = -Infinity;
      for (const v of contacts) {
        const def = E.stats(s, u, v), d = E.rangeDistance(u, v);
        const blind = u.kind === "mortar" && d < 240;
        const ready = d < def.range && !blind && E.fireClear(u, v);
        const area = def.siege || u.kind === "mortar" || u.kind === "flamer";
        const pending = orders.get(v.id) || 0, left = v.hp - pending;
        // Prefer a usable lane and completing a kill. Do not spend the
        // squad's entire salvo on an already covered, nearly dead unit.
        let value = (ready ? 10 : blind ? -7 : 0) - d / (closing(u) ? 58 : 165);
        if (v === focus) value += .55;
        if (left <= 0) value -= 6;
        else if (left <= def.damage * (burst(u) ? 1.95 : 1)) value += 2.8;
        else value += 1.2 * (1 - left / E.C[v.kind].hp);
        if (v.kind === "artillery" || v.kind === "grenadier") value += 2.3;
        else if (v.kind === "medic") value += 1.9;
        else if (v.kind === "hero") value += 1.6;
        else if (E.stats(s, v).damage) value += 1.25;
        else if (v.kind === "drone") value += closing(u) ? 1.2 : .35;
        else if (v.kind === "scout") value -= .45;
        if (area && ready) {
          value += areaBonus(u, v, contacts);
          // A second mortar can cover a different cluster while the first
          // shell is still in flight. A lone target is always eligible.
          if (u.kind !== "flamer" && frame.barrages?.some(p => E.dist(p, v) < 78 && E.clear(p, v)))
            value -= 5;
        } else if (!area && !closing(u) && u.kind !== "rocket" && shielded(u, v, contacts))
          value -= 3.2;
        if (u.kind === "tank")
          value += 1.8 * Math.cos(Math.atan2(v.y - u.y, v.x - u.x) - u.combat.angle);
        if (value > best) {
          target = v;
          best = value;
        }
      }
      return target;
    }

    // Close in on different lines. A neighbour's actual destination breaks
    // ties even for two shooters with the same preferred side. Blocked arcs
    // fall through to the normal path search around walls and ramps.
    function approach(s, u, target, def, contacts, neighbors) {
      if (target.construction || u.kind === "mortar" || !neighbors.some(v =>
          v !== u && v.hp > 0 && E.dist(v, u) < 124)) return;
      const map = E.navigation(u), angle = Math.atan2(u.y - target.y, u.x - target.x),
        radius = def.range * .89, step = Math.min(.38, 112 / radius), side = u.id % 2 ? 1 : -1;
      let best = Infinity, plan;
      for (const turn of [side, -side, 0]) {
        const a = angle + step * turn;
        const p = { x: target.x + Math.cos(a) * radius, y: target.y + Math.sin(a) * radius, kind: u.kind, map };
        if ((!u.ai.raid && E.dist(p, u.ai.home) > 360) || !E.free(p.x, p.y, def.r, map) ||
            !E.travelClear(u, p, def.r, map) || !E.fireClear(p, target)) continue;
        let cost = E.dist(u, p) + (turn ? 0 : 80);
        if (u.kind !== "flamer" && shielded(p, target, contacts)) cost += 160;
        for (const mate of neighbors) {
          if (mate === u || mate.hp <= 0) continue;
          cost += Math.max(0, 144 - E.dist(p, mate.path.at(-1) || mate)) * 2;
        }
        if (cost < best) {
          best = cost;
          plan = { x: p.x, y: p.y };
        }
      }
      return plan;
    }

    // Only react to an observed projectile after a delay. A unit already
    // winding up, a heavy chassis or a melee attacker cannot sidestep it.
    function evade(s, frame, u, def) {
      if (!def.speed || closing(u) || u.kind === "tank" || u.combat.mode !== "idle") return;
      const incoming = frame.incoming ||= s.bullets.filter(b => !b.team &&
        (b.kind === "shell" || b.kind === "grenade") && b.age > .25 && b.life > .06);
      for (const b of incoming) {
        const r = b.radius || 70;
        if (Math.abs(u.x - b.tx) >= r || Math.abs(u.y - b.ty) >= r) continue;
        const mark = { x: b.tx, y: b.ty }, d = E.dist(u, mark);
        // A gun's range bounds shell lifetime. A nearer aim point reaches
        // the ground sooner, so use flight time when it is available.
        const eta = b.duration == null ? b.life : Math.min(b.life, b.duration - b.age);
        const travel = Math.min(110, (eta - .04) * def.speed);
        if (d >= r || d + travel < r + 2 || E.dist(u, b) > E.sightRange(s, u) ||
            !E.clear(u, b) || !E.visible(s, u.team, b, u) ||
            (b.radius && !E.insideArea(E.impactArea(s, mark, r), u))) continue;
        const next = u.path[0];
        if (next && E.dist(next, mark) >= r + 2 && E.dist(next, u) <= travel) return next;
        const angle = d < 1 ? u.id * 2.4 : Math.atan2(u.y - mark.y, u.x - mark.x);
        const map = E.navigation(u), side = u.id % 2 ? 1 : -1;
        for (const offset of [0, side * .65, -side * .65, side * 1.2, -side * 1.2]) {
          const a = angle + offset;
          const p = { x: u.x + Math.cos(a) * travel, y: u.y + Math.sin(a) * travel };
          if (E.dist(p, mark) < r + 2 || (!u.ai.raid && E.dist(p, u.ai.home) > 360)) continue;
          if (E.free(p.x, p.y, def.r, map) && E.travelClear(u, p, def.r, map)) return p;
        }
      }
    }

    // The local movement planner is only called on the staggered decision
    // clock. All candidates use the same hull and navigation as normal paths.
    // undefined hands a blocked approach back to the full firing-lane search.
    function maneuver(s, u, target, def, contacts, neighbors) {
      const d = E.rangeDistance(u, target), reach = def.range;
      const rush = closing(u), flame = u.kind === "flamer";
      if (u.kind === "tank" || !E.fireClear(u, target)) return;
      if (rush) {
        if (d < reach) return null;
        if (d > 355) return;
      } else if (d >= reach) {
        if (s.front?.revision === 2) return approach(s, u, target, def, contacts, neighbors);
        return;
      } else if (flame || u.cool < .3 && !(u.kind === "mortar" && d < 240)) return null;

      const sign = u.id % 2 ? 1 : -1;
      const from = Math.atan2(u.y - target.y, u.x - target.x);
      const minRange = u.kind === "mortar" ? 280 : 0;
      const retreat = Math.max(.69 * reach, minRange);
      const travel = Math.min(115, def.speed * Math.max(.6, Math.min(1.3, u.cool)));
      // A wounded gunner takes greater distance. Mortars have to escape
      // their blind spot, even if a full step cannot clear it this turn.
      const ideal = rush ? reach * .73 :
        u.hp < def.hp * .32 ? .89 * reach : u.kind === "mortar" ? .75 * reach : .78 * reach;
      const map = E.navigation(u);
      const blast = s.front?.revision !== 2 && !rush && s.bullets.find(b =>
        b.team !== u.team && (b.kind === "shell" || b.kind === "grenade") &&
        b.age > .25 && b.life > .25 && Math.hypot(u.x - b.tx, u.y - b.ty) < (b.radius || 70) &&
        E.dist(u, b) < E.sightRange(s, u) && E.clear(u, b) && E.visible(s, u.team, b, u));
      const shooters = contacts.filter(v => E.stats(s, v).damage && E.dist(u, v) < E.stats(s, v).range + 125);
      const danger = shooters.sort((a, b) => E.dist(u, a) - E.dist(u, b)).slice(0, 3);

      function utility(p) {
        const distance = E.rangeDistance(p, target);
        let value = -Math.abs(distance - ideal) * (rush ? .032 : .018);
        if (!rush && distance < retreat) value -= (retreat - distance) * .014;
        if (!rush && u.kind !== "rocket" && u.kind !== "mortar" && shielded(p, target, contacts))
          value -= 3;
        // Stepping out of a second firing lane is worth more than a
        // marginal change in distance to the primary target.
        for (const q of danger) {
          const gun = E.stats(s, q);
          if (q !== target && E.dist(p, q) < gun.range && E.fireClear(q, p))
            value -= rush ? .8 : 1.6;
        }
        for (const mate of neighbors) {
          if (mate === u || mate.hp <= 0) continue;
          const goal = mate.path.at(-1);
          const gap = Math.min(E.dist(p, mate), goal ? E.dist(p, goal) : Infinity);
          if (gap < 84) value -= (84 - gap) * .032;
        }
        if (blast) value += Math.min(100, Math.hypot(p.x - blast.tx, p.y - blast.ty)) * .095;
        return value;
      }

      let best = rush || d < minRange ? -Infinity : utility(u) + .36, plan = null;
      const flanking = rush && d > 145;
      const radius = rush ? flanking ? d * .48 : ideal : E.clamp(ideal, d - travel, d + travel);
      const stride = flanking ? .66 : rush ? .35 : Math.min(.7, travel / Math.max(1, radius));
      const angles = flanking ? [sign, -sign, 0] : [0, sign, -sign, sign * .5, -sign * .5];
      for (const turn of angles) {
        const angle = from + stride * turn;
        const p = {
          x: target.x + Math.cos(angle) * radius,
          y: target.y + Math.sin(angle) * radius,
          kind: u.kind, map,
        };
        if (!E.free(p.x, p.y, def.r, map) ||
            !E.travelClear(u, p, def.r, map) || !E.fireClear(p, target)) continue;
        const value = utility(p) + (flanking && turn ? .9 : 0);
        if (value > best) {
          best = value;
          plan = { x: p.x, y: p.y };
        }
      }
      return plan || (rush || d < minRange ? undefined : null);
    }

    return { aim, acquire, reserve, maneuver, evade };
  }

  const api = { create, intercept, courses, vehicleCourse, analyticCourse, weights };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SignalTactics = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
