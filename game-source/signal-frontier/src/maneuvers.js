/* Local squad movement and fire control. No global map scans, random choices or
   saved caches. All decisions are reconstructed from the visible simulation. */
(function (root) {
  "use strict";
  function create(E) {
    // The usual nearest-free allocation can send the rear rank across the
    // front. Exchange positions within a role when it reduces total squared
    // travel. Two untouched endpoints cost nothing on a straight march.
    function match(placements, origin) {
      const role = (u) => u.guard ? 1 : u.kind === "artillery" ? 2 : u.kind === "medic" ? 3 : 0;
      for (let pass = 0; pass < 4; pass++) {
        let changed = false;
        for (let i = 1; i < placements.length; i++) {
          const a = placements[i];
          for (let j = 0; j < i; j++) {
            const b = placements[j];
            if (role(a.u) !== role(b.u)) continue;
            const p = origin(a.u), q = origin(b.u);
            const delta = (p.x - q.x) * (a.slot.x - b.slot.x) + (p.y - q.y) * (a.slot.y - b.slot.y);
            if (delta > 1e-6) continue;
            // Equal-cost swaps in a grid can still leave one soldier crossing
            // an occupied row. Shorten the longest leg by at least half a radius.
            if (delta >= -1e-6 && Math.max(E.dist(p, a.slot), E.dist(q, b.slot)) <=
                Math.max(E.dist(p, b.slot), E.dist(q, a.slot)) + Math.min(E.C[a.u.kind].r, E.C[b.u.kind].r) * .5)
              continue;
            const swap = a.u; a.u = b.u; b.u = swap;
            changed = true;
          }
        }
        if (!changed) break;
      }
      return placements;
    }

    const vacant = (p, r, taken) => !taken.some((q) => {
      const dx = p.x - q.x, dy = p.y - q.y, gap = r + q.r + 6;
      return dx * dx + dy * dy < gap * gap;
    });

    // Reserve destinations even while the previous wave is on the road.
    // The first free flag stays exact. Keep the door clear and choose only
    // positions connected to the flag on the same side of an obstacle.
    function rally(s, anchor, recruit) {
      const { x, y } = anchor.rally, flag = { x, y }, r = E.C[recruit.kind].r, taken = [];
      for (const v of s.units) {
        if (v.team || v === recruit || v.hp <= 0 || v.care?.inside || (!v.group && v.kind !== "hero")) continue;
        const p = v.path.at(-1) || v;
        if (Math.abs(x - p.x) < 360 && Math.abs(y - p.y) < 360)
          taken.push({ x: p.x, y: p.y, r: E.C[v.kind].r });
      }
      if (vacant(flag, r, taken)) return flag;
      const world = E.navigation(s), step = Math.max(36, 2 * r + 8),
        door = anchor.construction && E.construction.exit(anchor, r),
        bearing = Math.atan2(y - anchor.y, x - anchor.x) + Math.PI / 2;
      for (let ring = 1; ring <= 6; ring++) {
        const radius = ring * step;
        for (let k = 0; k < ring * 6; k++) {
          const a = bearing + Math.PI * ((k % 2) + Math.floor(k / 2) / (ring * 3)),
            p = { x: x + radius * Math.cos(a), y: y + radius * Math.sin(a) };
          if ((!door || E.dist(p, door) >= r + 28) && vacant(p, r, taken) &&
              E.travelClear(flag, p, r, world)) return p;
        }
      }
      return flag;
    }

    // Late reinforcements share a leader with the existing escort. Leave its
    // orders intact and fit newcomers on the flanks, then in the next rank.
    function joinEscort(s, leader, plans, selected) {
      const taken = [];
      for (const v of s.units) {
        if (v.hp <= 0 || v.order?.followId !== leader.id || selected.has(v.id)) continue;
        taken.push({ x: v.order.followX, y: v.order.followY, r: E.C[v.kind].r });
      }
      if (!taken.length) return;
      const world = E.navigation(s);
      for (const { u, order } of plans) {
        const r = E.C[u.kind].r, slot = { x: order.followX, y: order.followY, r };
        if (!vacant(slot, r, taken)) {
          const bearing = Math.atan2(slot.y, slot.x), gap = Math.max(36, 2 * r + 8);
          ranks: for (let radius = Math.hypot(slot.x, slot.y); radius <= 480; radius += gap) {
            const stride = 2 * Math.asin(Math.min(1, gap / (2 * radius)));
            for (let k = 0; k <= 2 * Math.floor(Math.PI / 2 / stride); k++) {
              const a = bearing + Math.ceil(k / 2) * (k % 2 ? stride : -stride),
                p = { x: radius * Math.cos(a), y: radius * Math.sin(a) };
              if (!vacant(p, r, taken) ||
                  !E.travelClear(leader, { x: leader.x + p.x, y: leader.y + p.y }, r, world)) continue;
              slot.x = order.followX = p.x;
              slot.y = order.followY = p.y;
              break ranks;
            }
          }
        }
        taken.push(slot);
      }
    }

    // Build the shared path from the soldiers who will actually use it.
    // Reinforcements several districts away must not pull the vanguard back
    // to their last corner. Only the approach is local. Slots stay global.
    function corridors(members, goal, front) {
      const result = new Map(), groups = [];
      for (const u of members) {
        const group = groups.find(g => !front || E.dist(g[0], u) <= 480);
        if (group) group.push(u);
        else groups.push([u]);
      }
      for (const group of groups) {
        if (group.length < 2) continue;
        const centre = group.reduce((p, u) => ({
          x: p.x + u.x / group.length, y: p.y + u.y / group.length,
        }), { x: 0, y: 0 });
        for (const r of new Set(group.map(u => E.C[u.kind].r))) {
          const file = group.filter(u => E.C[u.kind].r === r && !u.care?.inside)
            .sort((a, b) => E.dist(a, centre) - E.dist(b, centre) || a.id - b.id);
          if (!file.length) continue;
          const leader = file[0], path = E.pathTo(leader, goal, r);
          if (!path.length) continue;
          const guide = { centre, spine: [{ x: leader.x, y: leader.y }, ...path] };
          for (const u of file) result.set(u.id, guide);
        }
      }
      return result;
    }

    // One shared route can carry several files around a bend. Offset the
    // intermediate guides, not the endpoints. Try a narrower file before
    // falling back to the original passage, e.g. on a single narrow ramp.
    function lane(from, to, start, end, spine, r, world) {
      if (spine.length < 3 || spine.length > 64 || E.dist(from, start) > 360) return null;
      const length = E.dist(start, end);
      if (length < 160) return null;
      const dx = (end.x - start.x) / length, dy = (end.y - start.y) / length,
        side = (p, centre) => (p.y - centre.y) * dx - (p.x - centre.x) * dy,
        bias = (side(from, start) + side(to, end)) * .5;
      // Try the side already occupied by the soldier. The bend may be
      // mirrored only when every leg on that side is safe for its footprint.
      let peak = 0, near = length, far = 0;
      for (let i = 1; i < spine.length - 1; i++) {
        const p = spine[i], shift = side(p, start),
          along = (p.x - start.x) * dx + (p.y - start.y) * dy;
        if (Math.abs(shift) > Math.abs(peak)) peak = shift;
        near = Math.min(near, along); far = Math.max(far, along);
      }
      if (near < 64 || far > length - 64 || far - near > length * .7 || Math.abs(peak) > 360) return null;
      const before = Math.max(near - 72, near * .55),
        after = Math.min(far + 72, far + (length - far) * .45);
      for (const shift of [Math.sign(bias || peak) * (Math.abs(peak) + Math.abs(bias)), peak + bias, peak]) {
        const guide = (d) => ({ x: start.x + d * dx - shift * dy, y: start.y + d * dy + shift * dx });
        const a = guide(before), b = guide(after);
        if (E.travelClear(from, a, r, world) && E.travelClear(a, b, r, world) && E.travelClear(b, to, r, world))
          return E.smoothRoute(from, [a, b, to], r, world);
      }
      return null;
    }

    // The overlap allowance is a fraction of the smaller footprint's area.
    // Invert the two circular segments once per pair of radii. All subsequent
    // contact checks compare squared distances without trigonometry.
    const spacing = new Map(), overlap = .15;
    function clearance(a, b) {
      const r = Math.min(a, b), R = Math.max(a, b), key = r * 256 + R;
      if (spacing.has(key)) return spacing.get(key);
      const area = Math.PI * r * r * overlap;
      let low = R - r, high = R + r;
      for (let i = 0; i < 32; i++) {
        const d = (low + high) / 2, x = (d * d + r * r - R * R) / (2 * d),
          y = Math.sqrt(Math.max(0, r * r - x * x)),
          lens = r * r * Math.atan2(y, x) + R * R * Math.atan2(y, d - x) - d * y;
        if (lens > area) low = d;
        else high = d;
      }
      spacing.set(key, high);
      return high;
    }
    function blocker(u, p, near) {
      if (!near) return;
      for (const { v, limit } of near) {
        const x = p.x - v.x, y = p.y - v.y, next = x*x + y*y;
        if (next + 1e-7 >= limit || v.hp <= 0 || v.care?.inside) continue;
        // An older save can start with stacked troops. Allow them to leave
        // at their normal speed, never to move farther into the same unit.
        const dx = u.x - v.x, dy = u.y - v.y;
        if (next + 1e-8 < dx*dx + dy*dy) return v;
      }
    }
    // Project the proposed endpoint onto the nearest free arc of this
    // step. Even a narrow gap between two parked allies has two exact ends,
    // so it does not depend on sampling headings at arbitrary increments.
    function slide(u, next, goal, near, world) {
      if (!blocker(u, next, near)) return next;
      const dx = next.x - u.x, dy = next.y - u.y, step2 = dx*dx + dy*dy, r = E.C[u.kind].r;
      let best = null, score = -Infinity;
      for (const { v, limit } of near) {
        const x = v.x - u.x, y = v.y - u.y, d2 = x*x + y*y;
        if (!d2) continue;
        const along = (d2 + step2 - Math.min(limit, d2)) / (2*d2),
          h2 = step2 / d2 - along*along;
        if (h2 <= 0) continue;
        const height = Math.sqrt(h2);
        for (const side of [height, -height]) {
          const a = x*along - y*side, b = y*along + x*side, forward = a*dx + b*dy;
          if (forward < score + 1e-8) continue;
          const p = { x:u.x+a, y:u.y+b };
          if (blocker(u, p, near) || !E.travelClear(u, p, r, world)) continue;
          if (E.travelClear(p, goal, r, world)) { best = p; score = forward; }
        }
      }
      return best;
    }

    // Patients walk before the main movement pass. Keep the same clearance
    // against earlier arrivals without rebuilding traffic for the entire map.
    function patientBody(u, army) {
      const r = E.C[u.kind].r, near = [];
      for (const v of army) {
        if (v === u || v.team || !v.group || v.kind === "carrier" || v.care?.inside || v.hp <= 0) continue;
        const radius = E.C[v.kind].r;
        if (E.dist(u, v) < r + radius + 8) near.push({ v, limit: clearance(r, radius) ** 2 });
      }
      if (near.length) return { r, near };
    }

    // A medic or a newly stopped ally can occupy the last slot after
    // dispatch. Finish beside them, without cancelling the next leg or
    // treating an intermediate turn, a pursuit or a doorway as arrival.
    function arrived(u, near) {
      if (u.path.length !== 1 || !u.order || u.order.followId !== undefined || u.order.post ||
          u.care || u.target || u.triage) return false;
      const goal = u.path[0], d = E.dist(u, goal);
      for (const { v, limit } of near) {
        if (v.path.length || v.hp <= 0 || v.care || E.dist(v, goal) ** 2 >= limit) continue;
        const edge = Math.sqrt(limit) + E.C[u.kind].speed * E.DT;
        if (d <= edge && E.dist(u, v) <= edge) return true;
      }
      return false;
    }

    const directions = [[1,0],[0,1],[-1,0],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
    const holding = (s, v) => v.advance?.hold > s.t || v.patrol?.hold > s.t;

    // A parked line can form a pocket that has no forward sidestep. Search
    // locally only on contact, staggered across ticks. Retain the final slot
    // and the rest of the player's route. Both the approach and the shortcut
    // must clear terrain as well as parked bodies.
    function bypass(s, u, army, near) {
      if ((Math.round(s.t / E.DT) + u.id * 7) % 18 || !u.path.length ||
          !near.some(({ v, limit }) => E.dist(u, v) < Math.sqrt(limit) + (u.drive ? 20 : 2.2))) return;
      const r = E.C[u.kind].r, world = E.navigation(u), obstacles = [], outer = [];
      for (const v of army) {
        if (v === u || v.team || !v.group || v.hp <= 0 || v.care?.inside || v.kind === "carrier" ||
            (v.path.length && !holding(s, v) && !(v.drive && Math.abs(v.drive.speed) < 25))) continue;
        const d = E.dist(u, v);
        if (d > 20 * r + 30) continue;
        (d <= 125 ? obstacles : outer).push({ v, limit: clearance(r, E.C[v.kind].r) ** 2 });
      }
      // A shield line can be wider than the local search. See both ends before
      // picking a side, keeping fine steps for gaps between single units.
      const wide = obstacles.length >= 3 && outer.some(({ v, limit }) => obstacles.some(w =>
        E.dist(v, w.v) < Math.sqrt(limit) + Math.sqrt(w.limit)));
      if (wide) obstacles.push(...outer);
      // Several lanes can converge on the first corner. If a later bend
      // is already in sight, do not turn back into oncoming traffic.
      // Assaults and patrols need their approach to find firing arcs.
      if ((!u.advance && !u.patrol) || u.drive || near.some(({ v }) => v.drive) ||
          (u.path.length > 2 && E.dist(u.path[0], u.path[2]) < 1)) {
        for (let i = Math.min(12, u.path.length - 1); i > 0; i--) {
          // Choose the next terrain bend first, then plan around the
          // soldiers in front of it. Keep the final approach to a slot
          // until both terrain and bodies allow a straight line.
          if (i < u.path.length - 1) {
            if (E.travelClear(u, u.path[i], r, world)) { u.path.splice(0, i); break; }
          } else if (clear(u, u.path[i])) { u.path.splice(0, i); return; }
        }
      }
      if (!obstacles.length) return;
      function clear(a, b) {
        const x = b.x - a.x, y = b.y - a.y, d = x*x + y*y || 1;
        for (const { v, limit } of obstacles) {
          const dx = v.x - a.x, dy = v.y - a.y, k = E.clamp((dx*x + dy*y) / d, 0, 1);
          if ((dx - k*x) ** 2 + (dy - k*y) ** 2 + 1e-6 < Math.min(limit, dx*dx + dy*dy) ||
              (dx-x) ** 2 + (dy-y) ** 2 < limit) return false;
        }
        return E.travelClear(a, b, r, world);
      }
      if (clear(u, u.path[0])) return;
      for (let i = Math.min(5, u.path.length - 1); i > 0; i--) {
        if (clear(u, u.path[i])) { u.path.splice(0, i); return; }
      }
      let skip = 0;
      while (skip < u.path.length - 1 && obstacles.some(({ v, limit }) => E.dist(v, u.path[skip]) ** 2 < limit)) skip++;
      const end = u.path[skip], grid = wide ? 2 * r : (u.drive ? r + 1 : r),
        queue = [{ x: u.x, y: u.y, i: 0, j: 0 }], visited = new Set([0]);
      // Wide vehicles sometimes have to go around the entire front rank.
      // Stay within the same local 19 by 19 grid, even on a long route.
      for (let k = 0; k < queue.length && k < 320; k++) {
        const a = queue[k];
        if (k && clear(a, end)) {
          const path = [];
          for (let p = a; p.prev; ) {
            path.push({ x: p.x, y: p.y });
            let b = p.prev;
            while (b.prev && clear(b.prev, p)) b = b.prev;
            p = b;
          }
          if (u.path.length - skip + path.length <= 400) u.path.splice(0, skip, ...path.reverse());
          return;
        }
        for (const [di, dj] of directions) {
          const i = a.i + di, j = a.j + dj, id = i * 19 + j;
          if (visited.has(id) || Math.max(Math.abs(i), Math.abs(j)) > 9) continue;
          const p = { i, j, x: u.x + i * grid, y: u.y + j * grid, prev: a };
          if (!clear(a, p)) continue;
          visited.add(id);
          queue.push(p);
        }
      }
    }

    // Do not chase an ideal firing slot through the next rank when we
    // already have a clear shot. Everyone keeps their original march order.
    function deployed(s, u, position, near) {
      return near?.some(({ v, limit }) => holding(s, v) && E.dist(u, v) < Math.sqrt(limit) + E.C[u.kind].speed * E.DT &&
        (v.x - u.x) * (position.x - u.x) + (v.y - u.y) * (position.y - u.y) > 0);
    }

    // Sample all neighbours before anyone moves. Only moving infantry can
    // yield. A parked unit, a firing line and a vehicle keep their positions.
    function traffic(s, army, limits) {
      if (!army.some(u => u.group && (u.path.length || u.target || u.advance || u.patrol ||
          u.triage || u.order?.followId !== undefined || u.kind === "medic"))) return null;
      const bodies = [];
      for (const u of army) {
        if (!u.group || u.hp <= 0 || u.care?.inside || u.kind === "carrier") continue;
        const def = E.C[u.kind],
          leg = u.advance || u.patrol,
          p = leg?.position || (!u.grenadeAim && (!(leg?.hold > s.t) || (u.advance && u.triage)) && u.path[0]),
          d = p ? E.dist(u, p) : 0,
          speed = d ? (u.drive ? Math.abs(u.drive.speed) : Math.min(limits?.get(u) ?? def.speed,
            u.guard ? def.speed + (E.support.plate.speed - def.speed) * u.guard.lift : def.speed)) : 0,
          x = speed ? (p.x - u.x) / d : 0, y = speed ? (p.y - u.y) / d : 0,
          walking = !u.drive && !u.care && d > 3;
        bodies.push({ u, p, d, x, y, speed, vx: x * speed, vy: y * speed, r: def.r, walking });
      }
      if (bodies.length < 2) return null;
      bodies.sort((a, b) => a.u.x - b.u.x || a.u.id - b.u.id);
      // If the front of a mixed column slows after the rear has been
      // processed, relay the correction back along that column this tick.
      let changed, secondPass;
      const pacedTags = limits && new Set();
      if (limits) for (const u of limits.keys()) pacedTags.add(u.advance.tag);
      for (let pass = 0; pass <= 1; pass++) {
        if (pass && !secondPass) break;
        const step = pass ? -1 : 1;
        for (let i = pass ? bodies.length - 1 : 0; i >= 0 && i < bodies.length; i += step) {
          const a = bodies[i];
          if (pass && !a.u.advance) continue;
          for (let j = i + step; j >= 0 && j < bodies.length; j += step) {
            const b = bodies[j], dx = b.u.x - a.u.x, dy = b.u.y - a.u.y;
            if (dx * step > 90) break;
            if (Math.abs(dy) > 90) continue;
            // Each moving body can travel at most 215/60 units this tick.
            // Keep live neighbours so an earlier step is already accounted for.
            if (!pass && dx*dx + dy*dy < (a.r + b.r + 8) ** 2) {
              const limit = clearance(a.r, b.r) ** 2;
              (a.near ||= []).push({ v: b.u, limit });
              (b.near ||= []).push({ v: a.u, limit });
              changed ||= new Map();
              changed.set(a.u, a);
              changed.set(b.u, b);
            }
            if (!a.walking && !b.walking) continue;
            const assault = a.u.advance && a.u.advance.tag === b.u.advance?.tag &&
              pacedTags?.has(a.u.advance.tag);
            if (pass && !assault) continue;
            const gap = a.r + b.r + (assault ? 9 : 4), d = Math.hypot(dx, dy);
            if (d > gap + 42) continue;
            const nx = d > .001 ? dx / d : 0, ny = d > .001 ? dy / d : step,
              closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny,
              excess = closing - (d - gap) * 7;
            if (excess <= 0) continue;
            if (assault) a.column = b.column = secondPass = true;
            // In a queue only the follower brakes. Neighbours moving
            // side by side or towards each other share the correction.
            const cutoff = d >= gap - 1 ? .01 : assault ? .35 : Infinity;
            const wa = a.walking && a.x * nx + a.y * ny > -cutoff,
              wb = b.walking && b.x * nx + b.y * ny < cutoff;
            if (!wa && !wb) continue;
            const correction = wa && wb ? excess * .5 : excess;
            if (wa) yieldTo(a, nx, ny, correction);
            if (wb) yieldTo(b, -nx, -ny, correction);
            changed ||= new Map();
            if (wa) changed.set(a.u, a);
            if (wb) changed.set(b.u, b);
          }
        }
      }
      return changed;
    }
    function yieldTo(a, nx, ny, amount) {
      a.steering = true;
      a.vx -= amount * nx; a.vy -= amount * ny;
      // Two approaching files both keep right on a head-on encounter.
      const cross = a.y * nx - a.x * ny;
      if (Math.abs(cross) < .24 && a.x * nx + a.y * ny > .95) {
        const slide = Math.min(amount, a.speed) * (.24 - Math.abs(cross)) * 2.5 * (cross < -.01 ? -1 : 1);
        a.vx -= slide * a.y; a.vy += slide * a.x;
      }
    }
    function steer(u, dt, body, budget, position) {
      if (!body.steering || (position || u.path[0]) !== body.p) return false;
      const { x, y, speed, d, vx, vy } = body;
      // Keep progress even where two destinations overlap. No displacement
      // outside a movement tick, no added speed and no pushing through cover.
      const forward = Math.max(speed * (position ? .5 : .18), x * vx + y * vy),
        side = E.clamp(x * vy - y * vx, -speed * .86, speed * .86),
        scale = Math.min(1, Math.min(speed, budget) / Math.hypot(forward, side)) * dt;
      // If the wall blocks the sidestep, retain braking on the original path.
      if (body.column) body.forward = forward;
      const dx = (x * forward - y * side) * scale, dy = (y * forward + x * side) * scale,
        next = { x: u.x + dx, y: u.y + dy }, world = E.navigation(u);
      if (d < Math.hypot(dx, dy) || E.dist(next, body.p) >= d - 1e-4 ||
          blocker(u, next, body.near) || !E.travelClear(u, next, body.r, world)) return false;
      if (!position && u.path.length > 1 && d < body.r * 2 && E.travelClear(next, u.path[1], body.r, world)) u.path.shift();
      else if (side && !E.travelClear(next, body.p, body.r, world)) return false;
      u.x = next.x; u.y = next.y;
      u.angle = Math.atan2(dy, dx);
      return true;
    }

    // A soft reservation, not a hit prediction. A bolt has to be headed
    // towards the unit's *current* body. Ignore misses, slow shells and any
    // shot that will arrive too late. Rebuild only for visible candidates that
    // compete for a ready weapon, including shots fired earlier this tick.
    function covered(s, v, book) {
      let entry = book.get(v);
      if (!entry || entry.x !== v.x || entry.y !== v.y) {
        entry = { x: v.x, y: v.y, first: 0, damage: 0 };
        book.set(v, entry);
      }
      const radius = E.C[v.kind].r;
      for (let i = entry.first; i < s.bullets.length; i++) {
        const b = s.bullets[i];
        if (b.team || b.kind !== "bolt" || Math.abs(b.tx - v.x) > radius ||
            Math.abs(b.ty - v.y) > radius) continue;
        const dx = v.x - b.x, dy = v.y - b.y, speed2 = b.vx ** 2 + b.vy ** 2,
          projection = dx * b.vx + dy * b.vy;
        if (projection < 0 || projection > speed2 * Math.min(.55, b.life) ||
            (dx * b.vy - dy * b.vx) ** 2 > radius ** 2 * speed2) continue;
        entry.damage += E.weaponDamage(s, v, b.damage, b);
      }
      entry.first = s.bullets.length;
      return entry.damage >= v.hp;
    }

    // Send a compact formation straight to its firing line when approaching
    // an exposed, stationary objective. Keep the existing planner for mixed
    // ranges, scattered units, obstructed lines and close engagements.
    function frontage(s, troops, target, range) {
      if (troops.length < 2 || E.C[target.kind].speed || range <= 0 ||
          troops.some(u => !E.C[u.kind].damage || u.care || E.dist(u, target) < range)) return null;
      const n = troops.length, centre = { x: 0, y: 0 };
      for (const u of troops) { centre.x += u.x / n; centre.y += u.y / n; }
      const d = E.dist(target, centre);
      if (d < range || troops.some(u => E.dist(centre, u) > 360)) return null;
      const dx = (target.x - centre.x) / d, dy = (target.y - centre.y) / d,
        gap = Math.max(42, ...troops.map(u => 2 * E.C[u.kind].r + 8)),
        depth = Math.min(3, Math.ceil(Math.sqrt(n / 2)), 1 + Math.floor(range * .20 / gap)),
        width = Math.ceil(n / depth), world = E.navigation(s), placements = [];
      if (gap * width > range) return null;
      for (let i = 0; i < n; i++) {
        const row = Math.floor(i / width),
          side = (i % width - (Math.min(width, n - row * width) - 1) / 2) * gap,
          radius = range * .90 - (depth - 1 - row) * gap,
          back = Math.sqrt(radius * radius - side * side);
        placements.push({ u: troops[i], slot: {
          x: target.x - dx * back - dy * side, y: target.y - dy * back + dx * side,
        } });
      }
      const slots = new Map();
      for (const { u, slot } of match(placements, u => u)) {
        if (!E.free(slot.x, slot.y, E.C[u.kind].r, world) ||
            !E.fireClear({ ...slot, map: world, kind: u.kind }, target)) return null;
        slots.set(u.id, slot);
      }
      return slots;
    }

    // Reserve firing positions along a shallow arc. Prefer a direct line
    // of approach. On a blocked approach, keep the navigation route up to
    // its last safe corner. Never steer through cover to fill a vacancy.
    function firingLine(u, target, range, army) {
      const r = E.C[u.kind].r, gap = 2 * r + 8, taken = [];
      let grouped = false;
      for (const v of army) {
        if (v === u || !v.group || v.target?.id !== target.id || v.hp <= 0 ||
            v.care || !E.C[v.kind].damage) continue;
        grouped = true;
        const p = v.target.line && v.path.length ? v.path.at(-1) : v;
        if (E.dist(p, target) < range + 2 * gap) taken.push({ p, spacing: r + E.C[v.kind].r + 6 });
      }
      if (!grouped) return null;
      const world = E.navigation(u), end = u.path.at(-1),
        vacant = (p) => !taken.some(({ p: q, spacing }) => {
          const dx = p.x - q.x, dy = p.y - q.y;
          return dx * dx + dy * dy < spacing * spacing;
        }),
        clear = (p) => E.fireClear({ x: p.x, y: p.y, kind: u.kind, map: world }, target);
      if (u.target.line && end && E.dist(end, target) <= range * .92 && vacant(end) && clear(end))
        return u.path;
      const aim = (from, anchor, route) => {
        const angle = Math.atan2(anchor.y - target.y, anchor.x - target.x),
          outer = Math.min(range * .9, E.dist(anchor, target));
        // Add ranks instead of extending the file around the back of a base.
        // Only a bounded local fan is sampled, never another world search.
        for (let rank = 0; rank < 3; rank++) {
          const radius = outer - rank * gap, stride = gap / Math.max(gap, radius);
          if (rank && radius < range * .7) break;
          for (let k = 0; k <= 18; k++) {
            const turn = Math.ceil(k / 2) * stride;
            if (turn > .76) break;
            const a = angle + (k % 2 ? turn : -turn);
            const p = { x: target.x + Math.cos(a) * radius, y: target.y + Math.sin(a) * radius };
            if (vacant(p) && E.travelClear(from, p, r, world) && clear(p)) return [...route, p];
          }
        }
        return null;
      };
      if (E.dist(u, target) > range * .92) {
        const path = aim(u, u, []);
        if (path) return path;
      }
      const route = E.firingPath(u, target);
      if (!route.length || (vacant(route.at(-1)) && clear(route.at(-1)))) return route;
      const anchor = route.pop(), from = route.at(-1) || u;
      return aim(from, anchor, route) || [...route, anchor];
    }

    // Compare the remaining *route*, not the distance through a cliff. Only
    // neighbours on this leg can set the pace. Rejoining patients, detached
    // groups on the other side of the map and firing guns do not pin a column.
    function pace(s, army) {
      let groups, limits;
      for (const u of army) {
        if (!u.advance || u.hp <= 0 || u.care || u.triage || u.rejoin) continue;
        groups ||= new Map();
        const key = u.advance.tag;
        if (!groups.has(key)) groups.set(key, []);
        let previous = u, distance = 0;
        for (const p of u.path) { distance += E.dist(previous, p); previous = p; }
        groups.get(key).push({ u, distance, speed: E.C[u.kind].speed });
      }
      if (!groups) return null;
      for (const group of groups.values()) for (const a of group) {
        const u = a.u, support = !E.C[u.kind].damage;
        if (a.distance < 1) continue;
        let limit = a.speed;
        for (const b of group) {
          if (a === b || !E.C[b.u.kind].damage || E.dist(u, b.u) > 360) continue;
          if (b.u.advance.hold > s.t) {
            // A medic or scout must not walk through a friendly firing line.
            if (support && E.dist(u, b.u) <= 165)
              u.advance.hold = Math.max(u.advance.hold || 0, b.u.advance.hold);
            continue;
          }
          if (b.distance < 1 || b.speed >= a.speed && !support) continue;
          const lead = b.distance - a.distance,
            room = b.u.kind === "artillery" ? 128 : support ? 0 : 44;
          if (lead > room - 24 && lead < 360)
            limit = Math.min(limit, Math.max(a.speed * .34, b.speed + (room - lead) * 1.6));
        }
        if (limit < a.speed) (limits ||= new Map()).set(u, limit);
      }
      return limits;
    }

    // Two consecutive sightings give a short lead on a crossing runner.
    // Never use an enemy path, hidden position or turn. The original straight
    // bolt still has to clear the muzzle, terrain and all intervening units.
    function lead(s, u, v, def) {
      const a = u.advance, last = a.contact;
      if (!v || !E.C[v.kind].speed || !E.fireClear(u, v)) {
        delete a.contact;
        return v;
      }
      a.contact = { id: v.id, x: v.x, y: v.y };
      if (!last || last.id !== v.id || (!u.drive && u.cool)) return v;
      const vx = (v.x - last.x) / E.DT, vy = (v.y - last.y) / E.DT,
        speed = Math.hypot(vx, vy);
      if (speed < 4 || speed > E.C[v.kind].speed * 1.05) return v;
      const flight = Math.min(.46, Math.max(0, E.dist(u, v) - def.r - 9) / E.boltSpeed),
        aim = { x: v.x + vx * flight, y: v.y + vy * flight };
      return E.dist(u, aim) < def.range && E.fireClear(u, aim) && E.visible(s, 0, aim, u) ? aim : v;
    }

    const approach = 140, spreadRadius = 236;
    // In a narrow pass every rifle reaches the same edge of weapon range.
    // Spread only on the current leg, and only for a visible emplacement.
    // The following waypoint must remain reachable from the firing position.
    function spread(s, u, def, target, opponents, army) {
      const leg = u.advance || u.patrol, next = u.path[0], r = def.r;
      if (leg.position) {
        const p = leg.position, v = opponents.find(v => v.id === p.id);
        if (next && v && !E.C[v.kind].speed && (!target || target === v) && E.visible(s, 0, v, u)) {
          const world = E.navigation(s);
          if (E.travelClear(u, p, r, world) && E.travelClear(p, next, r, world)) return p;
        }
        delete leg.position;
      }
      if (!next || leg.hold > s.t || !opponents.length) return;
      const v = target || opponents.find(v => !E.C[v.kind].speed && E.visible(s, 0, v, u) &&
        E.dist(u, v) < def.range + approach);
      if (!v || E.C[v.kind].speed) return;
      const dx = next.x - u.x, dy = next.y - u.y, d = Math.hypot(dx, dy), range = E.dist(u, v);
      if (!d || range < def.range * .54) return;
      // Intersect the actual path segment with the weapon's reach. A
      // contact off to the side cannot pull the column off its route.
      const along = ((v.x - u.x) * dx + (v.y - u.y) * dy) / d,
        delta = def.range ** 2 - (range ** 2 - along ** 2);
      if (along <= 0 || delta < 0) return;
      const entry = Math.max(0, along - Math.sqrt(delta));
      if (entry > Math.min(d, approach)) return;
      const world = E.navigation(s), cross = { x: u.x + dx / d * entry, y: u.y + dy / d * entry,
        kind: u.kind, map: world };
      if (!E.fireClear(cross, v)) return;
      const taken = [];
      let arriving = 0;
      for (const b of army) {
        if (b === u || !b.group || b.hp <= 0 || b.care) continue;
        const other = b.advance || b.patrol;
        if (!other?.position && !(other?.hold > s.t)) {
          if (other?.tag === leg.tag && b.kind === u.kind && E.dist(b, u) < 330) arriving++;
          continue;
        }
        const p = other.position || b;
        if (E.dist(p, cross) < 280) taken.push({ x: p.x, y: p.y, r: E.C[b.kind].r });
      }
      if ((!taken.length && arriving < 3) || (!arriving && vacant(cross, r + 5, taken))) return;
      // First arrivals leave room for the files behind them. Sample a
      // bounded arc without any path searches or edits to the march.
      const gap = 2 * r + 9, depth = Math.min(3, Math.floor(arriving / 5), Math.floor((d - entry) / gap)),
        angle = Math.atan2(cross.y - v.y, cross.x - v.x), outer = Math.min(def.range - 6, E.dist(v, cross));
      let best, score = Infinity;
      for (let row = 0; row < 5; row++) {
        const radius = outer - row * gap;
        if (radius < Math.min(outer - gap, def.range * .68)) break;
        for (let k = 0; k < 15; k++) {
          const file = Math.ceil(k / 2), cost = Math.abs(row - depth) * 45 + file * 29;
          if (cost >= score) break;
          const a = angle + file * (k % 2 ? 1 : -1) * gap / radius,
            p = { x: v.x + Math.cos(a) * radius, y: v.y + Math.sin(a) * radius, kind: u.kind, map: world },
            distance = E.dist(u, p), value = cost + distance * .3;
          if (value >= score || E.dist(cross, p) > spreadRadius || (u.path.length === 1 && distance > d) ||
              !vacant(p, r, taken)) continue;
          if (E.travelClear(u, p, r, world) && E.travelClear(p, next, r, world) && E.clear(p, v) && E.fireClear(p, v)) {
            best = { x: p.x, y: p.y, id: v.id };
            score = value;
          }
        }
      }
      if (best) leg.position = best;
      return best;
    }

    // Held formations can stop at exactly the same range or in the same
    // tracks on a ramp. Make a short adjustment between shots, restricted to
    // this assault. Keep the original route, the firing line and the speed cap.
    function settle(s, u, dt, army, near, target, def = E.C[u.kind]) {
      if (!army || !u.advance || u.flash || u.care || u.rejoin || u.drive || u.grenadeAim) return;
      // A treating medic has already reached the patient and cleared its path.
      if (u.triage ? u.path.length > 0 : !u.path.length || !(u.advance.hold > s.t)) return;
      let dx = 0, dy = 0;
      for (const v of army) {
        if (v === u || !v.advance || v.advance.tag !== u.advance.tag || v.hp <= 0 || v.care ||
            !(v.advance.hold > s.t || v.triage)) continue;
        const x = u.x - v.x, y = u.y - v.y, span = clearance(def.r, E.C[v.kind].r);
        if (x * x + y * y >= span * span) continue;
        const gap = Math.hypot(x, y);
        if (!gap) dy += u.id < v.id ? -span : span;
        else {
          const weight = (span + 1 - gap) / gap;
          dx += x * weight; dy += y * weight;
        }
      }
      const d = Math.hypot(dx, dy);
      if (d < .2) return;
      const patient = u.triage && army.find(v => v.id === u.triage.patient && v.hp > 0);
      if (u.triage && !patient) return;
      const speed = u.guard ? E.support.plate.speed : def.speed,
        step = Math.min(d * .5, speed * .42 * dt) / d, world = E.navigation(u);
      for (const turn of [0, 1, -1]) {
        const a = turn ? .5 : 1, b = turn * .8660254,
          p = { x: u.x + (dx * a - dy * b) * step, y: u.y + (dy * a + dx * b) * step, kind: u.kind, map: world };
        if (blocker(u, p, near)) continue;
        if (target && (E.rangeDistance(p, target) >= def.range || !E.fireClear(p, target))) continue;
        if (patient && (E.dist(p, patient) > E.support.fieldCare.range || !E.fireClear(p, patient) ||
            E.dist(p, u.triage.home) > E.support.fieldCare.search)) continue;
        if (E.travelClear(u, p, def.r, world) && (patient || E.travelClear(p, u.path[0], def.r, world))) {
          u.x = p.x; u.y = p.y;
          return;
        }
      }
    }

    return { clearance, blocker, slide, settle, deployed, arrived, bypass, patientBody, positionReach: approach + spreadRadius,
      match, spread, rally, joinEscort, corridors, lane, traffic, steer, covered, frontage, firingLine, pace, lead };
  }
  const api = { create };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SignalManeuvers = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
