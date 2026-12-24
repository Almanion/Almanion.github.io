/* Free construction owns placement, builders and navigation footprints. */
(function (root) {
  "use strict";
  const CELL = 40;
  const ORE = Object.freeze({ radius: 56, gap: 72, setback: 128, range: 320 });
  const SHAPES = Object.freeze({
    barracks: [3, 3],
    foundry: [4, 3],
    arsenal: [3, 2],
    bunker: [3, 3],
    outpost: [4, 4],
    logistics: [2, 2],
    condenser: [3, 3],
  });
  const enabled = (s) => ["frontier-8", "frontier-9", "frontier-10", "frontier-11"].includes(s?.campaign?.id);
  // Existing saves retain their reserved 3x3 area; new extractors reserve 4x4.
  const shape = (u) =>
    u.kind === "outpost" && u.construction?.footprint === undefined
      ? [3, 3]
      : SHAPES[u.kind];
  const DIRECTIONS = [
    { x: 0, y: 1 },
    { x: 1, y: 0 },
    { x: 0, y: -1 },
    { x: -1, y: 0 },
  ];
  const direction = (u) =>
    DIRECTIONS[typeof u === "number" ? u : u.construction.turn];
  function advance(u, p, forward, side = 0) {
    const d = direction(u);
    return {
      x: p.x + d.x * forward + d.y * side,
      y: p.y + d.y * forward - d.x * side,
    };
  }
  function rect(u) {
    const size = Object.hasOwn(SHAPES, u.kind) ? shape(u) : null;
    if (!size || !u.construction) return null;
    const [cols, rows] = u.construction.turn % 2 ? [size[1], size[0]] : size;
    return {
      x: u.x - (cols * CELL) / 2,
      y: u.y - (rows * CELL) / 2,
      w: cols * CELL,
      h: rows * CELL,
      id: u.id,
    };
  }
  const intersects = (a, b, pad = 0) =>
    a.x < b.x + b.w + pad &&
    a.x + a.w > b.x - pad &&
    a.y < b.y + b.h + pad &&
    a.y + a.h > b.y - pad;
  const contains = (b, p, radius = 0) =>
    p.x + radius > b.x &&
    p.x - radius < b.x + b.w &&
    p.y + radius > b.y &&
    p.y - radius < b.y + b.h;
  const SERVICE = Object.freeze({ rate: 12, material: 8, crew: 4, radius: 320, reserve: 20 });
  const oreDistance = (b, p) => Math.hypot(
    Math.max(b.x - p.x, 0, p.x - b.x - b.w),
    Math.max(b.y - p.y, 0, p.y - b.y - b.h),
  );
  const blockedOre = (s, b, kind) => s.campaign.mines.find((m) =>
    !(kind === "condenser" && m.resource === "matter") && oreDistance(b, m) < (kind === "outpost" ? ORE.setback : ORE.radius + 16));
  const repairable = (u) =>
    u && !u.team && u.hp > 0 && !u.build &&
    ["base", "outpost", "barracks", "foundry", "arsenal", "bunker", "logistics", "condenser"].includes(u.kind);
  // The build bakes immutable height/ledge tests. Each run stores one flag for
  // a clear centre and four directed edge bits (east, west, south, north).
  // Standalone sources, new terrain and thin barriers use the exact slow path.
  const TERRAIN_LINKS = null;
  function groundLinks(map, radius, length) {
    const encoded = TERRAIN_LINKS?.[map.id]?.[radius];
    if (!encoded || map.walls.some(b => b.w < CELL || b.h < CELL)) return null;
    const mask = new Uint8Array(length);
    let at = 0;
    for (const [,symbol,run] of encoded.matchAll(/([A-Za-f])([0-9]+)/g)) {
      mask.fill("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef".indexOf(symbol), at, at + Number(run));
      at += Number(run);
    }
    if (at !== length) return null;
    // A one-cell cardinal edge cannot hop a wall at least one cell thick.
    // Apply the same strict centre/box clearance as free(), including gates.
    const cols = map.W / CELL, pad = radius + 3;
    for (const b of map.walls) {
      const firstX = Math.max(0, Math.floor((b.x - pad) / CELL));
      const firstY = Math.max(0, Math.floor((b.y - pad) / CELL));
      const right = Math.min(map.W, b.x + b.w + pad);
      const bottom = Math.min(map.H, b.y + b.h + pad);
      for (let y = firstY; (y + .5) * CELL < bottom; y++)
        for (let x = firstX; (x + .5) * CELL < right; x++) {
          const p = { x: (x + .5) * CELL, y: (y + .5) * CELL };
          if (contains(b, p, pad)) mask[y * cols + x] = 0;
        }
    }
    return mask;
  }
  function placementGrid(E, map, radius) {
    const cols = map.W / CELL, rows = map.H / CELL;
    const points = new Array(cols * rows), edges = new Array(points.length);
    const mask = groundLinks(map, radius, points.length);
    for (let i = 0; i < points.length; i++) {
      const p = { x: (i % cols + .5) * CELL, y: (Math.floor(i / cols) + .5) * CELL };
      if (mask ? mask[i] & 16 : E.free(p.x, p.y, radius + 3, map)) points[i] = p;
    }
    const offsets = [1, -1, cols, -cols];
    const directions = map.id === "districts-front" && radius === 24 ? new Uint8Array(points.length) : null;
    for (let i = 0; i < points.length; i++) if (points[i]) {
      const adjacent = edges[i] = [];
      for (let d = 0; d < offsets.length; d++) {
        const k = i + offsets[d];
        if (!points[k] || (d < 2 && points[i].y !== points[k].y)) continue;
        if (mask ? mask[i] & (1 << d) : E.travelClear(points[i], points[k], radius, map)) {
          adjacent.push(k);
          if (directions) directions[i] |= 1 << d;
        }
      }
    }
    return { points, edges, radius, cols, rows, directions };
  }
  function create(E) {
    const worlds = new WeakMap(),
      graphs = new Map();
    // Automatic service orders preserve scarce-resource crews when another
    // worker can do the job. An explicitly selected worker still obeys.
    const laborPriority = (s, w) => E.development.matter.enabled(s) &&
      (s.campaign.mines.find((m) => m.id === w.mineId)?.resource === "matter" ||
        s.units.some((u) => u.id === w.node && u.kind === "condenser")) ? 1 : 0;
    function resumeWorker(s, u, manual = true) {
      // Moving the repair crew away is an explicit cancellation. Wait for
      // fresh damage or a new order before sending another volunteer.
      if (manual) {
        E.resetOrders(u);
        delete u.eastRepair;
        if (u.workerTask?.kind === "repair") {
          const site = s.units.find((b) => b.id === u.workerTask.targetId);
          if (site?.hp > 0) site.repairHold = site.hp;
        }
      }
      if (u.buildingId) {
        const site = s.units.find((b) => b.id === u.buildingId);
        if (site?.construction?.builderId === u.id)
          site.construction.builderId = null;
      }
      u.buildingId = null;
      delete u.workerTask;
      u.path = [];
      u.order = u.target = null;
      u.work = u.cargo ? "return" : "out";
      u.workTime = 0;
      delete u.workTarget;
    }
    function contact(target, p) {
      const b = rect(target);
      if (b)
        return {
          x: E.clamp(p.x, b.x, b.x + b.w),
          y: E.clamp(p.y, b.y, b.y + b.h),
        };
      const a = Math.atan2(p.y - target.y, p.x - target.x),
        r = E.C[target.kind].r * 0.8;
      return { x: target.x + Math.cos(a) * r, y: target.y + Math.sin(a) * r };
    }
    function servicePoints(target) {
      const b = rect(target), gap = E.C.drone.r + 9, points = [];
      if (b) {
        for (let i = 0; i < 5; i++) {
          const q = (i + 0.5) / 5;
          points.push(
            { x: b.x + b.w * q, y: b.y + b.h + gap },
            { x: b.x - gap, y: b.y + b.h * q },
            { x: b.x + b.w * q, y: b.y - gap },
            { x: b.x + b.w + gap, y: b.y + b.h * q },
          );
        }
      } else {
        const r = E.C[target.kind].r + gap;
        for (let i = 0; i < 12; i++) {
          const a = i * Math.PI / 6;
          points.push({ x: target.x + Math.cos(a) * r, y: target.y + Math.sin(a) * r });
        }
      }
      return points;
    }
    function serviceRoute(s, worker, target, reserved = []) {
      const nav = world(s), radius = E.C.drone.r,
        points = servicePoints(target).sort((a, b) => E.dist(worker, a) - E.dist(worker, b));
      for (const p of points) {
        if (!E.free(p.x, p.y, radius + 2, nav) ||
            reserved.some((q) => E.dist(p, q) < radius * 2 + 6)) continue;
        const path = E.pathTo(worker, p, radius);
        if (E.dist(worker, p) <= 8 || (path.length && E.dist(path.at(-1), p) < 1))
          return { point: p, path };
      }
      return null;
    }
    function repairOffer(s, id, ids = null) {
      const target = s.units.find((u) => u.id === Number(id)),
        fail = (reason) => ({ allowed: false, reason, cost: 0 });
      if (!s.campaign || s.status !== "playing") return fail("ended");
      if (!repairable(target)) return fail("repair-target");
      if (target.hp >= E.C[target.kind].hp) return fail("intact");
      const chosen = ids && new Set(ids),
        assigned = s.units.filter((w) => w.hp > 0 && w.workerTask?.kind === "repair" &&
          w.workerTask.targetId === target.id && !chosen?.has(w.id)),
        reserved = assigned.map((w) => w.workerTask.point),
        workers = s.units.filter((w) => w.kind === "drone" && !w.team && w.hp > 0 &&
          (chosen ? chosen.has(w.id) : !w.buildingId && !w.nextOrders && w.workerTask?.kind !== "repair"))
          .sort((a, b) => laborPriority(s, a) - laborPriority(s, b) || E.dist(a, target) - E.dist(b, target) || a.id - b.id),
        plans = [];
      if (assigned.length >= SERVICE.crew) return fail("repair-crew");
      for (const worker of workers) {
        if (plans.length + assigned.length >= SERVICE.crew) break;
        const route = serviceRoute(s, worker, target, reserved);
        if (!route) continue;
        plans.push({ worker, task: { kind: "repair", targetId: target.id,
          point: route.point, retry: 0, credit: 0 }, path: route.path });
        reserved.push(route.point);
        if (!chosen) break;
      }
      return plans.length
        ? { allowed: true, cost: 0, plans, target, intent: "repair" }
        : fail(workers.length ? "builder-route" : "builder");
    }
    function applyWorkerOrder(s, offer, notify = true) {
      if (offer.construction) {
        const result = assign(s, offer.construction, offer.worker.id);
        if (result.allowed && notify)
          E.emit(s, "order", offer.target.x, offer.target.y, { intent: "build" });
        return result;
      }
      for (const { worker, task, path } of offer.plans) {
        E.resetOrders(worker);
        delete worker.eastRepair;
        const previous = worker.workerTask;
        if (task.kind === "repair" && previous?.kind === "repair") {
          // Repeated right clicks must not throw away already paid material.
          task.credit = previous.credit;
          if (previous.targetId === task.targetId && E.dist(previous.point, task.point) < 0.01) {
            delete previous.automatic;
            delete previous.home;
            continue;
          }
        }
        resumeWorker(s, worker);
        if (task.kind === "repair") delete offer.target.repairHold;
        worker.workerTask = task;
        worker.path = path;
        worker.work = task.kind === "repair" ? "repair" : "move";
      }
      if (notify) E.emit(s, "order", offer.target.x, offer.target.y, { intent: offer.intent });
      return { allowed: true, cost: 0, workers: offer.plans.length };
    }
    function repair(s, id, ids = null) {
      const offer = repairOffer(s, id, ids);
      return offer.allowed ? applyWorkerOrder(s, offer) : offer;
    }
    function stopRepair(s, id) {
      if (s.status !== "playing") return { allowed: false, reason: "ended", cost: 0 };
      const workers = s.units.filter((w) => w.hp > 0 && w.workerTask?.kind === "repair" &&
        w.workerTask.targetId === Number(id));
      if (workers.length) {
        const target = s.units.find((b) => b.id === Number(id));
        if (target) target.repairHold = target.hp;
      }
      for (const w of workers) { E.resetOrders(w); finishRepair(s, w); }
      return { allowed: !!workers.length, reason: workers.length ? null : "order", cost: 0 };
    }
    function workerOrder(s, ids, point, targetId = null, commit = true) {
      const chosen = new Set(ids),
        workers = s.units.filter((u) => chosen.has(u.id) && u.kind === "drone" && !u.team && u.hp > 0),
        target = s.units.find((u) => u.id === targetId && u.hp > 0);
      if (!s.campaign || s.status !== "playing" || !workers.length)
        return { allowed: false, reason: "builder" };
      if (target && repairable(target)) {
        const offer = repairOffer(s, target.id, workers.map((w) => w.id));
        return offer.allowed && commit ? applyWorkerOrder(s, offer) : offer;
      }
      if (target?.construction && target.build > 0 && !target.team) {
        const offer = replacement(s, target.id, workers[0].id);
        if (!offer.allowed || !commit) return { ...offer, construction: target.id, target };
        return assign(s, target.id, workers[0].id);
      }
      if (target?.team) return { allowed: false, reason: "repair-target" };
      const nav = world(s), plans = [], width = Math.ceil(Math.sqrt(workers.length));
      for (let i = 0; i < workers.length; i++) {
        const worker = workers[i], p = {
          x: point.x + (i % width - (width - 1) / 2) * 24,
          y: point.y + (Math.floor(i / width) - (Math.ceil(workers.length / width) - 1) / 2) * 24,
        };
        if (!E.free(p.x, p.y, E.C.drone.r + 2, nav)) continue;
        const path = E.pathTo(worker, p, E.C.drone.r);
        if (E.dist(worker, p) <= 8 || (path.length && E.dist(path.at(-1), p) < 1))
          plans.push({ worker, task: { kind: "move", point: p, retry: 0 }, path });
      }
      const offer = { allowed: !!plans.length, reason: plans.length ? null : "builder-route",
        cost: 0, plans, target: point, intent: "move" };
      return offer.allowed && commit ? applyWorkerOrder(s, offer) : offer;
    }
    function activity(s, worker, lookup = null) {
      if (worker.kind !== "drone" || worker.hp <= 0 || worker.team) return null;
      const task = worker.workerTask, id = worker.buildingId || (task?.kind === "repair" && task.targetId),
        target = id && (lookup ? lookup.get(id) : s.units.find((u) => u.id === id));
      if (!target || target.hp <= 0) return null;
      const building = !!worker.buildingId, p = building ? target.construction?.work : task.point;
      if (!p || (building ? !target.build : !repairable(target) || target.hp >= E.C[target.kind].hp))
        return null;
      const arrived = E.dist(worker, p) <= 12,
        funded = building || task.credit > 1e-8 || s.economy.alloy > (task.automatic ? SERVICE.reserve : 0);
      return { kind: building ? "build" : "repair", target, point: p,
        contact: contact(target, p), arrived, active: arrived && funded, waiting: arrived && !funded };
    }
    // Only probes actually waiting for work (including those parked at a
    // player waypoint) can volunteer. Never take cargo, builders or miners.
    function autoService(s) {
      if (!enabled(s) || s.economy.alloy <= SERVICE.reserve || Math.round(s.t / E.DT) % 48) return;
      const idle = s.units.filter((u) => !u.team && u.kind === "drone" && u.hp > 0 &&
        u.work === "idle" && !u.cargo && !u.fright && !u.buildingId && !u.eastRepair &&
        !u.nextOrders && !u.path.length && !u.manualRepair && (!u.workerTask || u.workerTask.kind === "move"));
      if (!idle.length) return;
      const busy = new Set(), sites = [];
      for (const b of s.units) {
        if (b.workerTask?.kind === "repair") busy.add(b.workerTask.targetId);
        if (repairable(b) && b.hp < (b.repairHold ?? E.C[b.kind].hp)) sites.push(b);
      }
      for (const worker of idle) {
        const near = sites.filter((b) => !busy.has(b.id) && E.dist(worker, b) <= SERVICE.radius)
          .sort((a, b) => a.hp / E.C[a.kind].hp - b.hp / E.C[b.kind].hp ||
            E.dist(worker, a) - E.dist(worker, b) || a.id - b.id);
        for (const b of near) {
          const offer = repairOffer(s, b.id, [worker.id]);
          if (!offer.allowed) continue;
          const { path, task } = offer.plans[0];
          let previous = worker, distance = 0;
          for (const p of path) { distance += E.dist(previous, p); previous = p; }
          if (distance > SERVICE.radius * 1.5) continue;
          task.automatic = true;
          if (worker.workerTask) task.home = { ...worker.workerTask.point };
          applyWorkerOrder(s, offer, false);
          busy.add(b.id);
          break;
        }
      }
    }
    function finishRepair(s, worker) {
      const home = worker.workerTask?.home;
      resumeWorker(s, worker, false);
      if (home && !worker.nextOrders) workerOrder(s, [worker.id], home);
    }
    function setAutoRepair(s, ids, value) {
      if (!enabled(s) || s.status !== "playing") return 0;
      const chosen = new Set(ids);
      let count = 0;
      for (const u of s.units) if (!u.team && u.kind === "drone" && u.hp > 0 && chosen.has(u.id)) {
        if (value) delete u.manualRepair;
        else {
          u.manualRepair = true;
          if (u.workerTask?.automatic) finishRepair(s, u);
        }
        count++;
      }
      return count;
    }
    function serviceTick(s, dt) {
      if (!s.campaign) return;
      autoService(s);
      let lookup;
      for (const worker of s.units) {
        const task = worker.workerTask;
        if (!task || worker.hp <= 0) continue;
        const target = task.kind === "repair" &&
          (lookup ||= new Map(s.units.map((u) => [u.id, u]))).get(task.targetId);
        if (task.kind === "repair" && (!repairable(target) || target.hp >= E.C[target.kind].hp ||
            (task.automatic && task.credit <= 1e-8 && s.economy.alloy <= SERVICE.reserve))) {
          finishRepair(s, worker);
          continue;
        }
        worker.workTime = 0;
        task.retry = Math.max(0, task.retry - dt);
        if (E.dist(worker, task.point) > 8) {
          if (!worker.path.length && task.retry === 0) {
            if (target && !E.free(task.point.x, task.point.y, E.C.drone.r + 2, world(s))) {
              const others = s.units.filter((w) => w !== worker && w.hp > 0 &&
                w.workerTask?.kind === "repair" && w.workerTask.targetId === target.id)
                .map((w) => w.workerTask.point), route = serviceRoute(s, worker, target, others);
              if (route) { task.point = route.point; worker.path = route.path; }
            } else worker.path = E.pathTo(worker, task.point, E.C.drone.r);
            task.retry = 0.8;
          }
          worker.work = task.kind === "repair" ? "repair" : "move";
          E.follow(worker, dt);
          continue;
        }
        worker.path = [];
        if (!target) { worker.work = "idle"; continue; }
        worker.work = "repair";
        worker.angle = Math.atan2(target.y - worker.y, target.x - worker.x);
        if (task.credit <= 1e-8) {
          task.credit = 0;
          if (s.economy.alloy < 1) continue;
          s.economy.alloy--;
          s.economy.spent++;
          task.credit = SERVICE.material;
        }
        const amount = Math.min(SERVICE.rate * dt, task.credit, E.C[target.kind].hp - target.hp);
        target.hp = Math.min(E.C[target.kind].hp, target.hp + amount);
        task.credit = Math.max(0, task.credit - amount);
        if (E.C[target.kind].hp - target.hp < 1e-7) {
          target.hp = E.C[target.kind].hp;
          for (const w of s.units)
            if (w.workerTask?.kind === "repair" && w.workerTask.targetId === target.id)
              finishRepair(s, w);
          E.emit(s, "repair-ready", target.x, target.y);
        }
      }
    }
    function validateWorkers(s) {
      const crews = new Map();
      for (const u of s.units) {
        if (u.manualRepair !== undefined && (!enabled(s) || u.manualRepair !== true || u.kind !== "drone" || u.team))
          return false;
        if (u.repairHold !== undefined && (u.team || E.C[u.kind].speed || !Number.isFinite(u.repairHold) ||
            u.repairHold <= 0 || u.repairHold > E.C[u.kind].hp)) return false;
        const task = u.workerTask;
        if (task?.automatic !== undefined && (task.automatic !== true || !enabled(s) || u.manualRepair ||
            task.kind !== "repair")) return false;
        if (task?.home !== undefined && (!task.automatic || !Number.isFinite(task.home?.x) ||
            !Number.isFinite(task.home.y) || task.home.x < 0 || task.home.x > E.map(s).W ||
            task.home.y < 0 || task.home.y > E.map(s).H)) return false;
        if (!task) {
          if (u.kind === "drone" && ["repair", "move"].includes(u.work)) return false;
          continue;
        }
        if (!s.campaign || u.kind !== "drone" || u.team || u.hp <= 0 || u.buildingId ||
            !["move", "repair"].includes(task.kind) || !task.point ||
            ![task.point.x, task.point.y, task.retry].every(Number.isFinite) ||
            task.point.x < 0 || task.point.y < 0 || task.point.x > E.map(s).W || task.point.y > E.map(s).H ||
            task.retry < 0 || task.retry > 0.81 || u.workTime !== 0) return false;
        if (task.kind === "move") {
          if (!["idle", "move"].includes(u.work) || task.targetId !== undefined || task.credit !== undefined)
            return false;
        } else {
          const target = s.units.find((b) => b.id === task.targetId);
          if (!Number.isInteger(task.targetId) || !repairable(target) ||
              target.hp >= E.C[target.kind].hp || u.work !== "repair" ||
              !Number.isFinite(task.credit) || task.credit < 0 || task.credit > SERVICE.material ||
              !servicePoints(target).some((p) => E.dist(p, task.point) < 0.01)) return false;
          const crew = crews.get(target.id) || [];
          if (crew.length >= SERVICE.crew || crew.some((p) => E.dist(p, task.point) < 22)) return false;
          crew.push(task.point);
          crews.set(target.id, crew);
        }
      }
      return true;
    }
    function world(s) {
      if (!enabled(s)) return E.map(s);
      if (worlds.has(s)) return worlds.get(s);
      const solid = s.units.filter((u) => u.hp > 0 && u.construction),
        key = (E.map(s).revision||"") + solid
          .map((u) =>
            [
              u.id,
              u.x,
              u.y,
              u.construction.turn,
              u.construction.footprint,
            ].join(":"),
          )
          .join(",");
      const value = {
        ...E.map(s),
        navigation: true,
        state: s,
        key,
        walls: [...E.map(s).walls, ...solid.map(rect)],
        connectivity: new Map(),
      };
      worlds.set(s, value);
      return value;
    }
    function snap(kind, x, y, turn = 0) {
      if (
        !Object.hasOwn(SHAPES, kind) ||
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        ![0, 1, 2, 3].includes(turn)
      )
        return null;
      const size = SHAPES[kind],
        [cols, rows] = turn % 2 ? [size[1], size[0]] : size;
      return {
        kind,
        x: Math.round(x / CELL - cols / 2) * CELL + (cols * CELL) / 2,
        y: Math.round(y / CELL - rows / 2) * CELL + (rows * CELL) / 2,
        construction: { turn, resourceSpacing: 1, ...(kind === "outpost" ? { footprint: 4 } : {}) },
      };
    }
    function exit(u, radius = 20) {
      const b = rect(u),
        d = direction(u);
      return advance(u, u, (d.x ? b.w : b.h) / 2 + radius + 16);
    }
    function support(s, b) {
      const map = E.map(s),
        z = E.terrainFor(s).level(b.x + 1, b.y + 1);
      if (z < 0 || !Number.isInteger(z)) return false;
      if (map.links.some((p) => intersects(b, p, 12))) return false;
      for (let y = b.y - 12; y <= b.y + b.h + 12; y += 8)
        for (let x = b.x - 12; x <= b.x + b.w + 12; x += 8)
          if (E.terrainFor(s).level(x, y) !== z) return false;
      return !map.walls.some((w) => intersects(b, w, 12));
    }
    // Two static clearance graphs cover infantry passages and heavy vehicles.
    // Preview checks only remove footprint cells; they do not rebuild terrain.
    function graph(s, radius) {
      const map = E.map(s), key = map.id + ":" + map.revision + ":" + radius;
      if (!graphs.has(key)) graphs.set(key, placementGrid(E, map, radius));
      return graphs.get(key);
    }
    // Placements are snapped to the 40-unit grid. Mark the small rectangle
    // around each footprint instead of testing every cell against every post.
    function blocked(g, boxes) {
      const flags = new Uint8Array(g.points.length), pad = g.radius + 3;
      for (const b of boxes) {
        const left = Math.max(0, Math.floor((b.x - pad) / CELL)),
          right = Math.min(g.cols, Math.ceil((b.x + b.w + pad) / CELL)),
          top = Math.max(0, Math.floor((b.y - pad) / CELL)),
          bottom = Math.min(g.rows, Math.ceil((b.y + b.h + pad) / CELL));
        for (let y = top; y < bottom; y++)
          for (let x = left; x < right; x++) {
            const k = y * g.cols + x;
            if (g.points[k] && contains(b, g.points[k], pad)) flags[k] = 1;
          }
      }
      return flags;
    }
    const routes = new WeakMap();
    function lanes(nav) {
      let grid = routes.get(nav);
      if (!grid) {
        const map = E.map(nav.id), g = graph(map, 24);
        grid = { ...g, blocked: blocked(g, nav.walls.slice(map.walls.length)) };
        routes.set(nav, grid);
      }
      return grid;
    }
    function labels(g, boxes) {
      const result = new Int32Array(g.points.length),
        queue = new Int32Array(g.points.length),
        flags = blocked(g, boxes);
      let group = 0;
      for (let i = 0; i < g.points.length; i++)
        if (!g.points[i] || flags[i]) result[i] = -1;
      for (let i = 0; i < result.length; i++)
        if (result[i] === 0) {
          group++;
          let head = 0,
            tail = 1;
          queue[0] = i;
          result[i] = group;
          while (head < tail)
            for (const k of g.edges[queue[head++]])
              if (result[k] === 0) {
                result[k] = group;
                queue[tail++] = k;
              }
        }
      return result;
    }
    function preserves(g, before, boxes) {
      const after = labels(g, boxes),
        assigned = new Map();
      for (let i = 0; i < after.length; i++)
        if (after[i] > 0 && before[i] > 0) {
          const found = assigned.get(before[i]);
          if (found !== undefined && found !== after[i]) return false;
          assigned.set(before[i], after[i]);
        }
      return true;
    }
    function connected(s, candidate) {
      const nav = world(s),
        boxes = s.units.filter((u) => u.hp > 0 && u.construction).map(rect);
      for (const radius of [8, 24]) {
        const g = graph(s, radius);
        if (!nav.connectivity.has(radius))
          nav.connectivity.set(radius, labels(g, boxes));
        if (!preserves(g, nav.connectivity.get(radius), [...boxes, candidate]))
          return false;
      }
      return true;
    }
    function availability(s, kind) {
      const item = E.development.items(s)[kind],
        fail = (reason) => ({ allowed: false, reason, cost: item?.cost || 0 });
      if (!enabled(s) || !Object.hasOwn(SHAPES, kind) || !item)
        return fail("unknown");
      if (s.status !== "playing") return fail("ended");
      if (["foundry", "arsenal"].includes(kind) && s.campaign.tier < 2)
        return fail("network");
      if (kind === "logistics" && s.units.filter((u) => u.hp > 0 && u.kind === kind).length >= 8)
        return fail("supply-maximum");
      if (E.development.activeCount(s) >= E.development.objectLimit(s) - 6)
        return fail("limit");
      if (
        !s.units.some(
            (u) => u.kind === "drone" && !u.team && u.hp > 0 && !u.buildingId && !u.workerTask && !u.nextOrders,
        )
      )
        return fail("builder");
      if (s.economy.alloy < item.cost) return fail("funds");
      return { allowed: true, reason: null, cost: item.cost, placement: true };
    }
    function protectedPoints(s, ownMine = null) {
      return [
        ...(s.arc ? E.arc.protectedPoints(s) : []),
        ...(s.front ? E.front.protectedPoints(s) : []),
        ...(s.east?[{x:5280,y:2080,r:100},{x:5360,y:2040,r:75},{x:4880,y:3000,r:75}]:[]),
        ...s.campaign.mines.filter((p) => p.id !== ownMine).map((p) => ({ ...p, r: 32 })),
        ...s.caches.filter((p) => !p.taken).map((p) => ({ ...p, r: 18 })),
        { ...s.relay, r: 75 },
        ...E.terminalSites(s).map((p) => ({ ...p, r: 75 })),
        ...(E.map(s).posts || []).map((p) => ({ ...p, r: 40 })),
      ];
    }
    function check(s, kind, point) {
      const available = availability(s, kind),
        preview = snap(kind, point?.x, point?.y, point?.turn ?? 0),
        fail = (reason) => ({ ...available, allowed: false, reason, preview });
      if (!preview) return fail("site");
      if (!available.allowed) return { ...available, preview };
      const b = rect(preview),
        map = E.map(s);
      if (
        b.x < 24 ||
        b.y < 24 ||
        b.x + b.w > map.W - 24 ||
        b.y + b.h > map.H - 24
      )
        return fail("support");
      for (let dy = 0; dy <= b.h; dy += 10)
        for (let dx = 0; dx <= b.w; dx += 10) {
          const x = b.x + Math.max(1, Math.min(b.w - 1, dx)),
            y = b.y + Math.max(1, Math.min(b.h - 1, dy));
          const p = { x, y, map: map.id };
          if (!E.explored(s, 0, p)) return fail("unexplored");
          if (!E.visible(s, 0, p)) return fail("no-vision");
        }
      if (!support(s, b)) return fail("support");
      if (
        s.units.some(
          (u) =>
            u.hp > 0 &&
            (u.construction
              ? intersects(b, rect(u), 16)
              : contains(b, u, E.C[u.kind].r + 12)),
        )
      )
        return fail("occupied");
      if (kind === "condenser") {
        const mine = s.campaign.mines.find((m) => m.resource === "matter" && E.dist(preview, m) <= 40);
        if (!mine) return fail("matter-site");
        if (!mine.remaining) return fail("empty-resource");
        if (s.units.some((u) => u.kind === kind && u.hp > 0 && u.site === mine.id)) return fail("occupied-mine");
        preview.site = mine.id;
      }
      const ore = blockedOre(s, b, kind);
      if (ore) {
        if (kind === "outpost") preview.site = ore.id;
        return fail(kind === "outpost" ? "ore-clearance" : "objective-space");
      }
      if (protectedPoints(s, kind === "condenser" ? preview.site : null).some((p) => contains(b, p, p.r)))
        return fail("objective-space");
      if (kind === "outpost") {
        const mine = s.campaign.mines
          .filter(
            (m) =>
              m.id !== "home" && m.resource !== "matter" &&
              m.remaining > 0 &&
              E.dist(preview, m) <= ORE.range &&
              E.explored(s, 0, m),
          )
          .sort(
            (a, b) =>
              E.dist(preview, a) - E.dist(preview, b) ||
              a.id.localeCompare(b.id),
          )[0];
        if (!mine) return fail("ore-distance");
        if (
          s.units.some(
            (u) => u.kind === "outpost" && u.hp > 0 && u.site === mine.id,
          )
        )
          return fail("occupied-mine");
        preview.site = mine.id;
      }
      const work = exit(preview),
        proposed = { ...world(s), walls: [...world(s).walls, b] },
        beyond = advance(preview, work, 80);
      if (!E.travelClear(work, beyond, 20, proposed)) return fail("exit");
      let oreRoute = [];
      if (preview.site) {
        const source = s.campaign.mines.find((m) => m.id === preview.site),
          mine = kind === "condenser" ? beyond : source;
        oreRoute = E.pathTo({ ...work, map: proposed }, mine, E.C.drone.r);
        if (
          E.dist(work, mine) > 12 &&
          (!oreRoute.length || E.dist(oreRoute.at(-1), mine) > 1)
        )
          return fail("ore-route");
      }
      for (const existing of s.units.filter(
        (u) => u.hp > 0 && u.construction,
      )) {
        const p = exit(existing),
          end = advance(existing, p, 80);
        if (!E.travelClear(p, end, 20, proposed)) return fail("exit");
      }
      if (!connected(s, b)) return fail("passage");
      const workers = s.units
        .filter(
          (u) =>
            u.kind === "drone" &&
            u.hp > 0 &&
            !u.team &&
            !u.buildingId &&
            !u.workerTask && !u.nextOrders &&
            (!point.builderId || u.id === point.builderId),
        )
        .sort((a, b) => laborPriority(s, a) - laborPriority(s, b) || E.dist(a, work) - E.dist(b, work) || a.id - b.id);
      for (const worker of workers) {
        const route = E.pathTo({ ...worker, map: proposed }, work, E.C.drone.r);
        if (
          E.dist(worker, work) <= 12 ||
          (route.length && E.dist(route.at(-1), work) < 1)
        )
          return {
            ...available,
            allowed: true,
            reason: null,
            preview,
            work,
            oreRoute,
            builder: worker,
            route,
          };
      }
      return fail(workers.length ? "builder-route" : "builder");
    }
    function replan(s, change) {
      worlds.delete(s);
      // Removing an obstacle opens new ground but cannot block an active march.
      if (s.front && change === null) return;
      const b = s.front && change && rect(change);
      for (const u of s.units)
        if (u.hp > 0 && E.C[u.kind].speed && u.path.length) {
          const r = E.C[u.kind].r, goal = u.path.at(-1);
          if (b && !u.path.some((p, i) => {
            const a = i ? u.path[i - 1] : u;
            return Math.max(a.x,p.x) + r >= b.x && Math.min(a.x,p.x) - r <= b.x + b.w &&
              Math.max(a.y,p.y) + r >= b.y && Math.min(a.y,p.y) - r <= b.y + b.h &&
              !E.travelClear(a, p, r, world(s));
          })) continue;
          u.path = E.pathTo(u, goal, r);
        }
    }
    function release(s, u) {
      const worker = s.units.find((p) => p.id === u.construction?.builderId);
      if (worker?.buildingId === u.id) {
        worker.buildingId = null;
        worker.path = [];
        worker.work = worker.cargo ? "return" : "out";
        worker.workTime = 0;
        delete worker.workTarget;
      }
      if (u.construction) u.construction.builderId = null;
    }
    function place(s, kind, point) {
      const o = check(s, kind, point);
      if (!o.allowed) return o;
      const item = E.development.items(s)[kind],
        u = E.unit(s, kind, 0, o.preview.x, o.preview.y);
      u.jobs = [];
      u.build = item.time;
      u.hp = E.C[kind].hp * 0.25;
      u.angle = (o.preview.construction.turn * Math.PI) / 2;
      u.construction = {
        turn: o.preview.construction.turn,
        resourceSpacing: 1,
        ...(kind === "outpost" ? { footprint: 4 } : {}),
        paid: item.cost,
        builderId: o.builder.id,
        work: o.work,
        cancelled: false,
      };
      if (["barracks", "foundry"].includes(kind))
        u.rally = advance(u, o.work, 70);
      if (["outpost", "condenser"].includes(kind)) {
        u.site = o.preview.site;
        u.salvaged = false;
      }
      s.economy.alloy -= item.cost;
      s.economy.spent += item.cost;
      E.resetOrders(o.builder);
      o.builder.buildingId = u.id;
      o.builder.work = "build";
      o.builder.workTime = 0;
      o.builder.path = o.route;
      replan(s, u);
      E.emit(s, "build", u.x, u.y);
      return { allowed: true, cost: item.cost, buildingId: u.id };
    }
    function replacement(s, id, workerId = null) {
      const u = s.units.find(
        (u) => u.id === Number(id) && u.hp > 0 && u.build > 0 && u.construction,
      );
      if (!u) return { allowed: false, reason: "construction" };
      const candidates = s.units
        .filter(
          (w) =>
            w.kind === "drone" &&
            w.hp > 0 &&
            (!w.buildingId || w.id === workerId) &&
            ((!w.workerTask && !w.nextOrders) || w.id === workerId) &&
            (!workerId || w.id === workerId),
        )
        .sort(
          (a, b) =>
            laborPriority(s, a) - laborPriority(s, b) ||
            E.dist(a, u.construction.work) - E.dist(b, u.construction.work) ||
            a.id - b.id,
        );
      for (const worker of candidates) {
        const route = E.pathTo(worker, u.construction.work, E.C.drone.r);
        if (
          E.dist(worker, u.construction.work) <= 12 ||
          (route.length && E.dist(route.at(-1), u.construction.work) < 1)
        )
          return { allowed: true, u, worker, route };
      }
      return {
        allowed: false,
        reason: candidates.length ? "builder-route" : "builder",
      };
    }
    function assign(s, id, workerId = null) {
      if (s.status !== "playing") return { allowed: false, reason: "ended" };
      const o = replacement(s, id, workerId);
      if (!o.allowed) return o;
      release(s, o.u);
      resumeWorker(s, o.worker);
      E.resetOrders(o.worker);
      delete o.worker.eastRepair;
      o.u.construction.builderId = o.worker.id;
      o.worker.buildingId = o.u.id;
      o.worker.work = "build";
      o.worker.workTime = 0;
      o.worker.path = o.route;
      return { allowed: true, cost: 0 };
    }
    function cancel(s, id) {
      const u = s.units.find(
        (u) => u.id === Number(id) && u.hp > 0 && u.build > 0 && u.construction,
      );
      if (!u || s.status !== "playing")
        return { allowed: false, reason: "construction" };
      const amount = E.development.matter.buildRefund(s, u, E.development.items(s)[u.kind], E.C[u.kind].hp);
      release(s, u);
      u.hp = 0;
      u.build = 0;
      u.jobs = [];
      u.construction.cancelled = true;
      s.economy.alloy += amount;
      s.economy.recovered += amount;
      s.campaign.refunded += amount;
      replan(s, null);
      E.emit(s, "salvage", u.x, u.y, { amount });
      return { allowed: true, cost: -amount };
    }
    function tick(s, u, dt) {
      const job = u.construction,
        worker = s.units.find(
          (p) =>
            p.id === job.builderId &&
            p.hp > 0 &&
            p.kind === "drone" &&
            p.buildingId === u.id,
        );
      if (!worker) {
        job.builderId = null;
        return;
      }
      worker.work = "build";
      worker.workTime = 0;
      if (E.dist(worker, job.work) > 12) {
        if (!worker.path.length)
          worker.path = E.pathTo(worker, job.work, E.C.drone.r);
        E.follow(worker, dt);
        return;
      }
      worker.path = [];
      worker.angle = Math.atan2(u.y - worker.y, u.x - worker.x);
      const spent = Math.min(dt, u.build);
      u.build = Math.max(0, u.build - dt);
      u.hp = Math.min(
        E.C[u.kind].hp,
        u.hp +
          (E.C[u.kind].hp * 0.75 * spent) / E.development.items(s)[u.kind].time,
      );
      if (!u.build) {
        release(s, u);
        if (u.kind === "condenser") { worker.node = u.id; worker.mineId = u.site; delete worker.workTarget; }
        E.emit(s, "post-ready", u.x, u.y);
      }
    }
    function invalidate(s){worlds.delete(s);}
    function onDeath(s, u) {
      if (s.campaign) {
        if (u.workerTask) resumeWorker(s, u, false);
        for (const worker of s.units)
          if (worker.workerTask?.kind === "repair" && worker.workerTask.targetId === u.id)
            finishRepair(s, worker);
      }
      if (!enabled(s)) return;
      if (u.construction) {
        release(s, u);
        replan(s, null);
      }
      if (u.buildingId) {
        const site = s.units.find((p) => p.id === u.buildingId);
        if (site?.construction?.builderId === u.id)
          site.construction.builderId = null;
        u.buildingId = null;
      }
    }
    function validate(s) {
      if (!validateWorkers(s)) return false;
      if (!enabled(s))
        return !s.units.some(
          (u) => u.construction || u.buildingId || ["arsenal", "bunker", "logistics", "condenser"].includes(u.kind),
        );
      const assigned = new Set(),
        boxes = [],
        map = E.map(s);
      let paid = 0;
      for (const u of s.units) {
        if (Object.hasOwn(SHAPES, u.kind)) {
          const c = u.construction,
            b = rect(u),
            price = E.development.items(s)[u.kind].cost;
          if (
            !c ||
            ![0, 1, 2, 3].includes(c.turn) ||
            (c.resourceSpacing !== undefined && c.resourceSpacing !== 1) ||
            (c.footprint !== undefined &&
              (u.kind !== "outpost" || c.footprint !== 4)) ||
            c.paid !== price ||
            typeof c.cancelled !== "boolean" ||
            !b ||
            b.x % 40 ||
            b.y % 40 ||
            !support(s, b) ||
            b.x < 24 ||
            b.y < 24 ||
            b.x + b.w > map.W - 24 ||
            b.y + b.h > map.H - 24 ||
            !c.work ||
            !Number.isFinite(c.work.x) ||
            !Number.isFinite(c.work.y) ||
            E.dist(c.work, exit(u)) > 0.001 ||
            (c.cancelled && (u.hp > 0 || u.build > 0)) ||
            (c.builderId !== null &&
              (!Number.isInteger(c.builderId) || u.hp <= 0 || u.build <= 0))
          )
            return false;
          if (c.builderId !== null) {
            const w = s.units.find(
              (w) =>
                w.id === c.builderId &&
                w.kind === "drone" &&
                w.hp > 0 &&
                w.buildingId === u.id,
            );
            if (!w || w.work !== "build" || assigned.has(w.id)) return false;
            assigned.add(w.id);
          }
          if (u.hp > 0) {
            if (
              boxes.some((other) => intersects(b, other, 16)) ||
              (c.resourceSpacing === 1 && blockedOre(s, b, u.kind)) ||
              protectedPoints(s, u.kind === "condenser" ? u.site : null).some((p) => contains(b, p, p.r)) ||
              s.units.some(
                (p) =>
                  p.hp > 0 &&
                  !p.construction &&
                  !E.C[p.kind].speed &&
                  contains(b, p, E.C[p.kind].r + 12),
              )
            )
              return false;
            boxes.push(b);
          }
          if (
            u.kind === "outpost" &&
            !s.campaign.mines.some(
              (m) => m.id === u.site && m.id !== "home" && E.dist(u, m) <= 320,
            )
          )
            return false;
          if (u.kind === "condenser" && (!E.development.matter.enabled(s) ||
            !s.campaign.mines.some((m) => m.resource === "matter" && m.id === u.site && E.dist(u, m) <= 40))) return false;
          paid += price;
        } else if (u.construction) return false;
        if (u.buildingId !== undefined && u.buildingId !== null) {
          if (
            u.kind !== "drone" ||
            u.hp <= 0 ||
            !Number.isInteger(u.buildingId) ||
            !s.units.some(
              (b) =>
                b.id === u.buildingId &&
                b.hp > 0 &&
                b.build > 0 &&
                b.construction?.builderId === u.id,
            )
          )
            return false;
        }
      }
      if (paid > s.economy.spent) return false;
      for (const u of s.units.filter((u) => u.hp > 0 && u.construction)) {
        const p = exit(u),
          end = advance(u, p, 80);
        if (!E.travelClear(p, end, 20, world(s))) return false;
      }
      for (const radius of [8, 24]) {
        const g = graph(s, radius);
        if (!preserves(g, labels(g, []), boxes)) return false;
      }
      return s.units.every(
        (u) =>
          u.hp <= 0 ||
          u.construction ||
          !E.C[u.kind].speed ||
          u.care?.inside ||
          E.free(u.x, u.y, E.C[u.kind].r, world(s)),
      );
    }
    return {
      enabled,
      shapes: SHAPES,
      ore: ORE,
      oreDistance,
      shape,
      direction,
      advance,
      rect,
      snap,
      exit,
      world,
      check,
      availability,
      place,
      assign,
      replacement,
      cancel,
      tick,
      onDeath,
      service: SERVICE,
      repairable,
      repairOffer,
      repair,
      stopRepair,
      setAutoRepair,
      workerOrder,
      applyWorkerOrder,
      resumeWorker,
      serviceTick,
      activity,
      validate,
      replan, invalidate, lanes,
    };
  }
  const api = { create };
  if (typeof module !== "undefined" && module.exports) module.exports = { ...api, placementGrid };
  else root.SignalConstruction = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
