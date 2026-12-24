/* Explicit mining assignments, extractor infirmaries and bunker garrisons. All work uses simulation time. */
(function (root) {
  "use strict";
  function create(E) {
    const capacity = 4, rate = 8, enabled = (s) => E.construction.enabled(s),
      facility = (u) => u && !u.team && u.hp > 0 && !u.build && ["outpost", "bunker"].includes(u.kind),
      patient = (u) => u && !u.team && u.hp > 0 && ["hero", "rifle", "shield", "grenadier", "medic", "scout", "armored", "artillery"].includes(u.kind),
      occupants = (s, id) => s.units.filter((u) => u.hp > 0 && u.care?.facility === id),
      fail = (reason) => ({ allowed: false, reason });
    const source = (s, p) => ({ ...p, map: E.navigation(s) });
    const fieldCare = Object.freeze({ range: 120, search: 240, amount: 15, interval: 1.25, pulse: .24 });
    const plate = Object.freeze({ halfAngle: Math.PI / 3, turnRate: Math.PI * 2 / 3,
      readyTime: .4, awareness: 560, speed: 72, reduction: .7, offset: 16, halfWidth: 20, pulse: .16 });
    function turnShield(s, u, opponents, dt) {
      const g = u.guard;
      const exposed = (v) => v && E.rangeDistance(u, v) <= plate.awareness &&
        E.visible(s, 0, v, u) && E.fireClear(u, v);
      let threat;
      g.scan = Math.max(0, g.scan - dt);
      if (!g.scan) {
        let best = Infinity;
        for (const v of opponents) {
          if (v.build || !E.stats(s, v, u).damage) continue;
          const score = v.id === u.target?.id ? -1 : E.dist(u, v);
          if (score < best && exposed(v)) { threat = v; best = score; }
        }
        g.watch = threat?.id || 0;
        g.scan = .22 + (u.id % 4) * .02;
      } else if (g.watch) {
        threat = opponents.find((v) => v.id === g.watch);
        if (!exposed(threat)) { threat = null; g.watch = 0; }
      }
      const facing = threat || u.path[0],
        angle = facing ? Math.atan2(facing.y - u.y, facing.x - u.x) : u.angle;
      g.angle = E.turnAngle(g.angle, angle, plate.turnRate * dt);
      g.lift = E.clamp(g.lift + (threat ? dt : -dt) / plate.readyTime, 0, 1);
    }
    function facesBolt(u, b) {
      if (!u.guard || u.guard.lift < 1 || u.care?.inside || b.kind !== "bolt") return false;
      const dot = -b.vx * Math.cos(u.guard.angle) - b.vy * Math.sin(u.guard.angle);
      return dot > 0 && dot + 1e-9 >= Math.hypot(b.vx, b.vy) * Math.cos(plate.halfAngle);
    }
    // Intersection with the finite front edge. The usual cover and elevation
    // tests still decide which object the projectile actually reaches first.
    function plateContact(u, b, next) {
      if (!facesBolt(u, b)) return null;
      const nx = Math.cos(u.guard.angle), ny = Math.sin(u.guard.angle),
        dx = b.x - u.x, dy = b.y - u.y, sx = next.x - b.x, sy = next.y - b.y,
        t = (plate.offset - dx * nx - dy * ny) / (sx * nx + sy * ny);
      if (!(t >= 0 && t <= 1)) return null;
      return Math.abs(-(dx + sx * t) * ny + (dy + sy * t) * nx) <= plate.halfWidth ? t : null;
    }
    // A medic can leave an escort slot for a nearby casualty, but may not
    // chain successive patients across the map. A direct march always wins.
    function endTriage(s, u) {
      const home = u.triage.home;
      delete u.triage;
      u.think = 0;
      if (u.order?.followId !== undefined) u.path = [];
      else {
        const to = u.patrol || u.advance ? u.order : home;
        u.path = to && E.dist(u, to) > 4 ? E.pathTo(u, to, E.C.medic.r) : [];
        if (!u.patrol && !u.advance && u.path.length) u.order = { ...u.path.at(-1) };
      }
    }
    function fieldTick(s, u, dt) {
      const route = u.patrol || u.advance, escort = u.order?.followId !== undefined;
      if (!escort && !route && u.order && u.path.length) { E.follow(u, dt); return; }
      if (!escort && !route) u.order = null;
      if (u.cool > 0) {
        if (!u.flash && (u.triage || !(route?.hold > s.t))) E.follow(u, dt);
        return;
      }
      const from = source(s, u), candidates = [], home = u.triage?.home || u,
        leader = escort && s.units.find((v) => v.id === u.order.followId),
        allies = E.nearby(s, 0, u, fieldCare.search),
        claimed = new Set();
      // Keep a patrolling medic by the firing line while a nearby squadmate
      // engages. Moving to a wounded ally always takes precedence.
      if (u.patrol && allies.some((v) => v.kind !== "medic" && v.patrol?.tag === u.patrol.tag &&
        v.patrol.hold > s.t && v.hp > 0 && E.dist(u, v) < fieldCare.range)) u.patrol.hold = s.t + .45;
      for (const other of allies)
        if (other !== u && other.hp > 0 && other.triage) claimed.add(other.triage.patient);
      u.cool = .32 + (u.id % 5) * .035;
      if (escort && (!(leader?.hp > 0) || leader.care?.inside || E.dist(u, leader) > fieldCare.search + 110)) {
        if (u.triage) endTriage(s, u);
        E.follow(u, dt);
        return;
      }
      for (const v of allies) {
        if (v === u || v.hp <= 0 || v.care || !["hero", "rifle", "shield", "grenadier", "medic"].includes(v.kind) ||
            v.hp >= E.C[v.kind].hp) continue;
        const distance = E.dist(u, v);
        if (distance > fieldCare.search || E.dist(home, v) > fieldCare.search ||
            (leader && E.dist(leader, v) > fieldCare.search + 60)) continue;
        const ready = distance <= fieldCare.range && E.fireClear(from, v);
        candidates.push({ v, ready, distance, claimed: claimed.has(v.id), fraction: v.hp / E.C[v.kind].hp });
      }
      candidates.sort((a, b) => Number(b.ready) - Number(a.ready) ||
        Number(a.claimed) - Number(b.claimed) || a.fraction - b.fraction ||
        Number(b.v.id === u.order?.followId) - Number(a.v.id === u.order?.followId) ||
        a.distance - b.distance || a.v.id - b.v.id);
      for (const { v, ready, claimed } of candidates) {
        if (ready) {
          if (u.triage || (!escort && !route)) u.path = [];
          u.angle = Math.atan2(v.y - u.y, v.x - u.x);
          v.hp = Math.min(E.C[v.kind].hp, v.hp + fieldCare.amount);
          u.cool = fieldCare.interval; u.flash = fieldCare.pulse;
          if (u.triage) {
            u.triage.patient = v.id;
            if (v.hp >= E.C[v.kind].hp) endTriage(s, u);
          }
          E.emit(s, "field-heal", u.x, u.y, { medic: u.id, patient: v.id, team: 0 });
          return;
        }
        if (claimed) continue;
        const end = u.triage && u.path.at(-1);
        if (!(end && E.dist(end, v) <= fieldCare.range &&
            E.fireClear({ ...end, kind: u.kind, map: from.map }, v))) {
          const path = E.firingPath(u, v, fieldCare.range * .85);
          if (!path.length || path.some((p) => E.dist(p, home) > fieldCare.search + 48)) continue;
          u.path = path;
        }
        u.triage = { patient: v.id, home: { x: home.x, y: home.y } };
        E.follow(u, dt);
        return;
      }
      if (u.triage) endTriage(s, u);
      if (!(route?.hold > s.t)) E.follow(u, dt);
    }
    function route(s, u, p) {
      const r = E.C[u.kind].r;
      if (!E.free(p.x, p.y, r, E.navigation(s))) return null;
      const path = E.pathTo(source(s, u), p, r);
      return E.dist(u, p) < 2 || (path.length && E.dist(path.at(-1), p) < 2) ? path : null;
    }
    function assignResource(s, ids, mineId) {
      if (!enabled(s) || s.status !== "playing" || !Array.isArray(ids)) return fail("ended");
      const mine = s.campaign.mines.find((m) => m.id === mineId);
      if (!mine || !E.explored(s, 0, mine)) return fail("unknown-resource");
      if (!mine.remaining) return fail("empty-resource");
      const chosen = new Set(ids), workers = s.units.filter((u) => chosen.has(u.id) &&
        !u.team && u.hp > 0 && u.kind === "drone"),
        nodes = E.development.nodes(s).filter((n) => mine.resource === "matter" ? n.kind === "condenser" && n.site === mine.id : n.kind !== "condenser" && (n.kind === "outpost" || mine.id === "home"))
          .sort((a, b) => E.dist(a, mine) - E.dist(b, mine) || a.id - b.id),
        slots = new Map(nodes.map((n) => [n.id, E.development.usedSlots(s, n)]));
      let count = 0, assigned = E.development.logistics(s)
        ? E.development.mineWorkers(s, mine).filter((u) => !chosen.has(u.id)).length : 0;
      for (const u of workers) {
        if (E.development.logistics(s) && assigned >= E.development.miningCapacity(s, mine)) break;
        for (const node of nodes) {
          if (!E.development.logistics(s) && slots.get(node.id) - (u.node === node.id ? 1 : 0) >= capacity) continue;
          const entry = node.construction ? E.construction.exit(node, E.C.drone.r) : { x: node.x, y: node.y - 44 },
            work = mine.resource === "matter" ? E.construction.advance(node, entry, 40, (assigned - .5) * 30) : mine,
            outward = route(s, { ...u, ...entry }, work), path = route(s, u, u.cargo ? entry : work);
          if (!outward || !path) continue;
          slots.set(u.node, (slots.get(u.node) || 0) - 1);
          slots.set(node.id, slots.get(node.id) + 1);
          E.construction.resumeWorker(s, u);
          u.node = node.id; u.mineId = mine.id; u.path = path; u.fright = 0;
          count++; assigned++; break;
        }
      }
      if (!count) return fail(workers.length ? "extractor-unavailable" : "select-probes");
      E.emit(s, "order", mine.x, mine.y, { intent: "mine" });
      return { allowed: true, count, requested: workers.length };
    }
    function admit(s, ids, id, notify = true) {
      if (!enabled(s) || s.status !== "playing" || !Array.isArray(ids)) return fail("ended");
      const b = s.units.find((u) => u.id === id);
      if (!facility(b)) return fail("extractor-unavailable");
      const garrison = b.kind === "bunker", slots = new Set(occupants(s, id).map((u) => u.care.slot));
      const chosen = new Set(ids), members = s.units.filter((u) => chosen.has(u.id) && patient(u)),
        existing = occupants(s, id);
      let count = 0, reserved = existing.length;
      for (const u of members) {
        if (garrison && u.kind === "armored") continue;
        if (u.care?.facility === id) { count++; continue; }
        if (u.drive && !garrison && u.hp >= E.C.armored.hp) {
          if (E.development.guardPost(s, u, b)) { E.resetOrders(u); count++; }
          continue;
        }
        if (reserved >= capacity || (!garrison && u.hp >= E.C[u.kind].hp)) continue;
        // Changing infirmaries is an explicit exit first; never teleport a patient.
        if (u.care?.inside) continue;
        const entry = E.construction.exit(b, E.C[u.kind].r), path = route(s, u, entry);
        if (!path) continue;
        const slot = garrison ? [0, 1, 2, 3].find((i) => !slots.has(i)) : undefined;
        E.resetOrders(u);
        u.care = { facility: id, entry, retry: 0, inside: false, exit: false,
          ...(garrison ? { garrison: true, slot } : {}) };
        if (garrison) slots.add(slot);
        if (u.guard) Object.assign(u.guard, { lift: 0, pulse: 0, scan: 0, watch: 0 });
        if (u.grenadeAim) delete u.grenadeAim;
        if (u.drive) u.drive.speed = 0;
        u.path = path; u.target = u.order = null; u.wind = 0;
        if (u.kind === "hero") s.dashT = 0;
        reserved++; count++;
      }
      if (!count) return fail(reserved >= capacity ? garrison ? "bunker-full" : "infirmary-full" : garrison ? "bunker-no-route" : "healthy-or-no-route");
      if (notify) E.emit(s, "order", b.x, b.y, { intent: garrison ? "garrison" : "heal" });
      return { allowed: true, count, requested: members.length };
    }
    // Four fixed roof sockets, shared by ballistics and artwork. Slot identity
    // survives partial unloading and saves, so guns never slide between ports.
    function port(b, slot) {
      const x = slot % 2 ? 24 : -24, y = slot < 2 ? -24 : 24,
        a = -(b.construction?.turn || 0) * Math.PI / 2;
      return { x: b.x + x * Math.cos(a) - y * Math.sin(a),
        y: b.y + x * Math.sin(a) + y * Math.cos(a), mountHeight: 42 };
    }
    function origin(s, u) {
      const b = s.units.find((v) => v.id === u.care?.facility);
      return b && u.care?.garrison && u.care.inside
        ? { ...port(b, u.care.slot), kind: u.kind, map: E.map(s).id } : u;
    }
    function departure(s, u, reserved = []) {
      if (!u.care?.inside) return { x: u.x, y: u.y };
      const b = s.units.find((v) => v.id === u.care.facility);
      if (!b) return null;
      const r = E.C[u.kind].r, start = E.construction.exit(b, r), candidates = [start];
      // Prefer the door, then nearby free spaces. Occupants keep their slots if blocked.
      for (let ring = 1; ring <= 5; ring++) for (let i = 0; i < 16; i++) {
        const a = i * Math.PI / 8;
        candidates.push({ x: start.x + Math.cos(a) * ring * 32, y: start.y + Math.sin(a) * ring * 32 });
      }
      if (b.hp <= 0) candidates.push({ x: b.x, y: b.y },
        ...[0, 1, 2, 3].map((i) => ({ x: b.x + Math.cos(i * Math.PI / 2) * (r * 2 + 8),
          y: b.y + Math.sin(i * Math.PI / 2) * (r * 2 + 8) })));
      return candidates.find((p) => E.free(p.x, p.y, r + 2, E.navigation(s)) &&
        (b.hp <= 0 || E.travelClear(start, p, r, E.navigation(s))) &&
        !reserved.some((q) => E.dist(p, q) < r + q.r + 4) &&
        !s.units.some((v) => v !== u && v.hp > 0 && !v.care?.inside &&
          E.C[v.kind].speed && E.dist(p, v) < r + E.C[v.kind].r + 4)) || null;
    }
    function leave(s, u, point = departure(s, u)) {
      if (!u.care) return true;
      if (u.grenadeAim) delete u.grenadeAim;
      if (!point) { u.care.exit = true; return false; }
      if (u.care.inside) {
        const b = s.units.find((v) => v.id === u.care.facility);
        if (b?.hp > 0) E.emit(s, "care-door", b.x, b.y);
      }
      Object.assign(u, point); delete u.care;
      u.path = []; u.order = u.target = null; u.think = 0;
      return true;
    }
    function evacuate(s, id) {
      if (s.status !== "playing") return false;
      const units = occupants(s, id);
      for (const u of units) { u.care.exit = true; leave(s, u); }
      return !!units.length;
    }
    function tick(s, input, dt) {
      if (!enabled(s)) return;
      const h = E.hero(s);
      if (h.care && !h.care.exit && (input.x || input.y || input.dash)) { h.care.exit = true; h.care.retry = 0; }
      for (const u of s.units) {
        const c = u.care;
        if (!c) continue;
        if (u.hp <= 0) { delete u.care; continue; }
        const b = s.units.find((v) => v.id === c.facility);
        if (!facility(b)) c.exit = true;
        c.retry = Math.max(0, c.retry - dt);
        if (c.inside && !c.exit && !c.garrison) {
          u.hp = Math.min(E.C[u.kind].hp, u.hp + rate * dt);
          if (u.hp >= E.C[u.kind].hp) { c.exit = true; c.retry = 0; }
        }
        if (c.exit) {
          if (!c.retry) {
            if (!leave(s, u)) c.retry = .8;
            else if (u.drive && !u.rejoin && b?.hp > 0 && u.hp === E.C.armored.hp) E.development.guardPost(s, u, b);
          }
          continue;
        }
        if (c.inside) continue;
        if (E.dist(u, c.entry) <= 5) {
          E.emit(s, "care-door", b.x, b.y);
          c.inside = true; u.x = b.x; u.y = b.y; u.path = []; u.wind = u.flash = 0; u.think = 0;
        } else {
          if (!u.path.length && !c.retry) { u.path = route(s, u, c.entry) || []; c.retry = .8; }
          const d = E.dist(u, c.entry);
          // Let one body cross the threshold at a time. Two patients
          // targeting the same door must not pin each other outside it.
          if (u.group && d < 56 && E.development.logistics(s) && s.units.some(v => {
            if (v === u || !v.group || v.care?.facility !== c.facility || v.care.inside || v.care.exit) return false;
            const ahead = E.dist(v, v.care.entry);
            return ahead < d || (ahead === d && v.id < u.id);
          })) continue;
          E.follow(u, dt);
        }
      }
    }
    function onDeath(s, u) {
      delete u.care;
      if (["outpost", "bunker"].includes(u.kind)) evacuate(s, u.id);
    }
    function validate(s) {
      const counts = new Map(), slots = new Set();
      for (const u of s.units) {
        if (u.mineId !== undefined && (!enabled(s) || u.kind !== "drone" || u.team ||
          !s.campaign.mines.some((m) => m.id === u.mineId))) return false;
        if (u.miningRetry !== undefined && (u.kind !== "drone" || !Number.isFinite(u.miningRetry) || u.miningRetry < 0 || u.miningRetry > .81)) return false;
        const c = u.care;
        if (c === undefined) continue;
        if (!enabled(s) || !patient(u) || !c || !Number.isInteger(c.facility) ||
          typeof c.inside !== "boolean" || typeof c.exit !== "boolean" ||
          !Number.isFinite(c.retry) || c.retry < 0 || c.retry > .81) return false;
        const b = s.units.find((v) => v.id === c.facility);
        if (!b || b.team || !["outpost", "bunker"].includes(b.kind) || (b.kind === "bunker" && u.drive) || b.build || (!b.hp && !c.exit) ||
          !Number.isFinite(c.entry?.x) || !Number.isFinite(c.entry?.y) ||
          E.dist(c.entry, E.construction.exit(b, E.C[u.kind].r)) > .001 ||
          (b.kind === "bunker" ? c.garrison !== true || !Number.isInteger(c.slot) || c.slot < 0 || c.slot >= capacity : c.garrison !== undefined || c.slot !== undefined) ||
          u.order || (u.target && !(c.garrison && c.inside)) || (c.inside && (E.dist(u, b) > .001 || u.path.length))) return false;
        if (c.garrison) {
          const key = b.id + ":" + c.slot;
          if (slots.has(key)) return false;
          slots.add(key);
        }
        counts.set(b.id, (counts.get(b.id) || 0) + 1);
        if (counts.get(b.id) > capacity) return false;
      }
      return true;
    }
    return { enabled, capacity, rate, facility, patient, occupants, assignResource, admit, fieldCare, fieldTick,
      plate, turnShield, facesBolt, plateContact,
      port, origin, departure, leave, evacuate, tick, onDeath, validate };
  }
  const api = { create };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SignalSupport = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
