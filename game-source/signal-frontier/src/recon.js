/* Knowledge is separate from the authoritative world. No canvas or audio state is saved. */
(function (root) {
  "use strict";
  const CELL = 40,
    POSTS = Object.freeze([
      Object.freeze({ id: "north", x: 1050, y: 300 }),
      Object.freeze({ id: "crossing", x: 900, y: 1210 }),
      Object.freeze({ id: "south", x: 1160, y: 1920 }),
    ]);
  const enabled = (s) =>
    ["frontier-6", "frontier-7", "frontier-8", "frontier-9", "frontier-10", "frontier-11"].includes(
      s?.campaign?.id,
    );
  function create(E) {
    const caches = new WeakMap();
    const size = (s) => {
      const w = E.map(s);
      return {
        cols: w.W / CELL,
        rows: w.H / CELL,
        count: (w.W * w.H) / (CELL * CELL),
      };
    };
    const hex = Uint8Array.from("0123456789abcdef",c=>c.charCodeAt(0));
    // Preserve the exact save wire format. On the extended front, building
    // 17,050 one-character strings per mask makes fog updates GC-heavy.
    let encoded, decoder;
    const encode = (bits) => {
      if (bits.length>20000) {
        const size=bits.length/4;
        if (encoded?.length!==size) encoded=new Uint8Array(size);
        for (let j=0,i=0;j<size;j++,i+=4)
          encoded[j]=hex[bits[i]|bits[i+1]<<1|bits[i+2]<<2|bits[i+3]<<3];
        return (decoder ||= new TextDecoder()).decode(encoded);
      }
      let code = "";
      for (let i = 0; i < bits.length; i += 4)
        code += (
          bits[i] |
          (bits[i + 1] << 1) |
          (bits[i + 2] << 2) |
          (bits[i + 3] << 3)
        ).toString(16);
      return code;
    };
    const decode = (code) => {
      const bits = new Uint8Array(code.length * 4);
      for (let i = 0; i < code.length; i++) {
        const n = parseInt(code[i], 16);
        for (let k = 0; k < 4; k++) bits[i * 4 + k] = (n >> k) & 1;
      }
      return bits;
    };
    function radius(u, s) {
      return E.sightRange(s, u);
    }
    const captureKinds = new Set([
      "hero", "rifle", "medic", "shield", "grenadier", "armored", "scout", "artillery",
      "runner", "sentinel", "warden", "rocket", "flamer", "bomber", "tank", "mortar",
    ]);
    function posts(s) {
      const world = E.map(s);
      return (world.posts || POSTS).map((p) => {
        const owners = [false, false];
        for (const u of s.units) {
          if (owners[u.team] !== false || !(u.hp > 0) || u.care?.inside ||
              !within(u, p, 72) || !captureKinds.has(u.kind) ||
              !E.clear(u, { ...p, map: world.id })) continue;
          owners[u.team] = true;
          if (owners[0] && owners[1]) break;
        }
        return {
          ...p,
          side: owners[0] ? (owners[1] ? 2 : 0) : owners[1] ? 1 : -1,
          owners,
        };
      });
    }
    function observers(s, team, watch = posts(s)) {
      const units = [], map = E.map(s).id;
      for (const u of s.units) {
        if (u.team !== team || !(u.hp > 0)) continue;
        const range = radius(u, s);
        if (range > 0) units.push({ id: u.id, x: u.x, y: u.y, radius: range, map });
      }
      for (const p of watch)
        if (p.owners[team])
          units.push({
            id: "post-" + p.id,
            x: p.x,
            y: p.y,
            radius: E.balance.enabled(s) ? 1080 : 780,
            map: E.map(s).id,
          });
      if (s.arc) {
        units.push(...E.arc.radar(s,team));
        // Descriptors have no owner. Give their LOS tests the open bridge too.
        if (s.arc.open) for (const u of units) u.map=E.map(s);
      }
      return units;
    }
    const signature = (list) =>
      list.map((u) => u.id + ":" + u.radius).join(",");
    function cache(s) {
      let c = caches.get(s);
      if (c && c.codes.visible0 === s.recon.visible[0] && c.codes.visible1 === s.recon.visible[1] &&
          c.codes.explored0 === s.recon.explored[0] && c.codes.explored1 === s.recon.explored[1]) return c;
      if (!c) {
        c = {
          visible: [null, null],
          explored: [null, null],
          codes: {},
          paths: new Map(),
        };
        caches.set(s, c);
      }
      for (const key of ["visible", "explored"])
        for (let t = 0; t < 2; t++)
          if (c.codes[key + t] !== s.recon[key][t]) {
            c.paths.clear();
            c.codes[key + t] = s.recon[key][t];
            c[key][t] = decode(s.recon[key][t]);
          }
      return c;
    }
    function index(s, p, { cols, rows } = size(s)) {
      const x = Math.floor(p.x / CELL),
        y = Math.floor(p.y / CELL);
      return x >= 0 && y >= 0 && x < cols && y < rows ? y * cols + x : -1;
    }
    function within(u, p, range) {
      // Reject distant observers cheaply, then retain the exact circular test
      // at its boundary before consulting cover and terrain.
      return Math.abs(u.x - p.x) <= range && Math.abs(u.y - p.y) <= range &&
        E.dist(u, p) <= range;
    }
    function sees(list, p) {
      return list.some(
        (u) => within(u, p, u.radius) && E.clear(u, p),
      );
    }
    function visible(s, team, p, witness) {
      if (!p || p.care?.inside || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
      if (!enabled(s)) return true;
      if (p.eastRole && E.east.visibleFace(E.map(s),p,q=>visible(s,team,q,witness))) return true;
      if (s.fog) {
        const k = index(s, p);
        return k >= 0 && !!s.fog.visible[k] && sees(s.fog.observers, p);
      }
      const k = index(s, p);
      if (k < 0 || !cache(s).visible[team][k]) return false;
      // Enemy perception already has a local observer. A valid witness proves
      // the same faction-wide result without searching that faction again.
      // Keep the mask and live cover checks, and fall back for every other case.
      if (witness && witness.team === team && witness.hp > 0) {
        const range = radius(witness, s);
        if (range > 0 && within(witness, p, range) && s.units.includes(witness) && E.clear(witness, p))
          return true;
      }
      for (const u of s.units) {
        if (u.team !== team || !(u.hp > 0)) continue;
        const range = radius(u, s);
        if (range > 0 && within(u, p, range) && E.clear(u, p)) return true;
      }
      return (
        posts(s).some(
          (u) =>
            u.owners[team] &&
            within(u, p, E.balance.enabled(s) ? 1080 : 780) &&
            E.clear({ ...u, map: s.arc?.open ? E.map(s) : E.map(s).id }, p),
        ) || !!s.arc && E.arc.radar(s, team).some(u => within(u, p, u.radius) && E.clear(u, p))
      );
    }
    function explored(s, team, p) {
      if (!p) return false;
      if (!enabled(s)) return true;
      const k = index(s, p);
      return k >= 0 && !!(s.fog ? s.fog.explored : cache(s).explored[team])[k];
    }
    const teamKey = (u) => u.id + ":" + u.radius;
    // The scanline intersections are temporary. Keep one small array per
    // world row instead of allocating a new row set for every moving unit.
    const crossings = [];
    function raster(s, list, cached, changed) {
      const { cols, rows, count } = size(s),
        layers = [], revision = E.map(s).revision;
      for (const u of list) {
        const key = teamKey(u),
          stored = cached.paths.get(key);
        if (
          stored &&
          stored.revision === revision &&
          stored.x === u.x &&
          stored.y === u.y &&
          stored.radius === u.radius
        ) {
          layers.push(stored.runs);
          continue;
        }
        changed = true;
        const runs = stored?.runs || [];
        runs.length = 0;
        const polygon = E.visionArea(s, u, u.radius).points;
        const first = Math.max(0, Math.floor((u.y - u.radius) / CELL)),
          last = Math.min(rows - 1, Math.floor((u.y + u.radius) / CELL));
        // Visit only rows crossed by an edge. This is the same scan conversion
        // and arithmetic as the reference, without rows × all polygon edges.
        for (let y = first; y <= last; y++) (crossings[y] ||= []).length = 0;
        let row = Math.ceil((polygon[polygon.length - 1].y - CELL / 2) / CELL);
        for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
          const a = polygon[i], b = polygon[j], previous = row;
          row = Math.ceil((a.y - CELL / 2) / CELL);
          if (previous === row) continue;
          const lo = Math.max(first, Math.min(row, previous)),
            hi = Math.min(last, Math.max(row, previous) - 1);
          for (let y = lo; y <= hi; y++) {
            const yy = y * CELL + CELL / 2;
            if (a.y > yy !== b.y > yy)
              crossings[y].push(a.x + ((yy - a.y) * (b.x - a.x)) / (b.y - a.y));
          }
        }
        for (let y = first; y <= last; y++) {
          const edges = crossings[y];
          if (edges.length < 2) continue;
          // Most rows cross the outline exactly twice. Only cover can
          // split that span and require a general sort.
          if (edges.length > 2) edges.sort((a, b) => a - b);
          else if (edges[0] > edges[1]) {
            const x = edges[0];
            edges[0] = edges[1];
            edges[1] = x;
          }
          for (let i = 0; i + 1 < edges.length; i += 2) {
            const left = Math.max(0, Math.ceil((edges[i] - CELL / 2) / CELL)),
              right = Math.min(
                cols - 1,
                Math.floor((edges[i + 1] - CELL / 2) / CELL),
              );
            if (right >= left) runs.push(y * cols + left, y * cols + right + 1);
          }
        }
        const k = index(s, u);
        if (k >= 0) runs.push(k, k + 1);
        cached.paths.set(key, {
          revision,
          x: u.x,
          y: u.y,
          radius: u.radius,
          runs,
        });
        layers.push(runs);
      }
      if (!changed) return null;
      const mask = new Uint8Array(count);
      for (const runs of layers)
        for (let i = 0; i < runs.length; i += 2)
          mask.fill(1, runs[i], runs[i + 1]);
      return mask;
    }
    function updateMasks(s, team, list, cached, changed) {
      const mask = raster(s, list, cached, changed);
      if (!mask) return;
      // Each hex digit stores four cells. Compare and union four bytes at
      // once, keeping the byte masks, the save strings and the LOS cadence.
      // A moving source often changes its outline without crossing a cell.
      const now = new Uint32Array(mask.buffer),
        old = new Uint32Array(cached.visible[team].buffer),
        known = new Uint32Array(cached.explored[team].buffer);
      let moved = false, discovered = false;
      for (let i = 0; i < now.length; i++) {
        const cells = now[i];
        if (cells !== old[i]) moved = true;
        if (cells & ~known[i]) {
          known[i] |= cells;
          discovered = true;
        }
      }
      if (moved) {
        cached.visible[team] = mask;
        cached.codes["visible" + team] = s.recon.visible[team] = encode(mask);
      }
      if (discovered)
        cached.codes["explored" + team] = s.recon.explored[team] = encode(cached.explored[team]);
    }
    function records(s, watch = posts(s)) {
      const units = s.units
        .filter((u) => E.C[u.kind].speed === 0)
        .map((u) => ({
          key: "u:" + u.id,
          type: "unit",
          id: u.id,
          kind: u.kind,
          team: u.team,
          x: u.x,
          y: u.y,
          hp: u.hp,
          angle: u.angle,
          build: u.build || 0,
          ...(u.construction
            ? {
                construction: {
                  turn: u.construction.turn,
                  ...(u.construction.footprint === undefined
                    ? {}
                    : { footprint: u.construction.footprint }),
                },
              }
            : {}),
          defense: !!u.defense,
          sector: u.sector || null,
          shielded: u.kind === "citadel" && E.shielded(s),
        }));
      return [
        ...units,
        ...s.campaign.mines.map((m) => ({
          key: "mine:" + m.id,
          type: "mine",
          ...m,
        })),
        ...s.caches.map((p) => ({ key: "cache:" + p.id, type: "cache", ...p })),
        ...E.pads(s).map((p) => ({
          key: "pad:" + p.id,
          type: "pad",
          id: p.id,
          x: p.x,
          y: p.y,
        })),
        ...watch.map((p) => ({
          key: "post:" + p.id,
          type: "post",
          id: p.id,
          x: p.x,
          y: p.y,
          side: p.side,
        })),
        {
          key: "relay",
          type: "relay",
          ...s.relay,
          progress: s.relay.online
            ? 1
            : s.phase === 2
              ? s.relay.stability
              : s.relay.charge,
        },
        ...E.terminalSites(s).map((p, i) => ({
          key: E.map(s).terminals ? "terminal:" + i : "terminal",
          type: "terminal",
          ...p,
        })),
      ];
    }
    function init(s) {
      if (!enabled(s)) return;
      caches.delete(s);
      const blank = "0".repeat(size(s).count / 4);
      s.recon = {
        version: 1,
        cell: CELL,
        explored: [blank, blank],
        visible: [blank, blank],
        sources: ["", ""],
        memory: [[], []],
      };
      update(s, true);
    }
    function update(s, force = false) {
      if (!enabled(s)) return;
      // Both factions and their memory see the very same capture state
      // during this update. Recompute on the next step or explicit refresh.
      const watch = posts(s),
        lists = [observers(s, 0, watch), observers(s, 1, watch)],
        keys = lists.map(signature), cached = cache(s);
      // A moving observer updates its path in place. Only a change of sources
      // or radii can leave unused keys behind.
      if (force || keys.some((key, team) => key !== s.recon.sources[team])) {
        const active = new Set(lists.flat().map(teamKey));
        for (const key of cached.paths.keys())
          if (!active.has(key)) cached.paths.delete(key);
      }
      const current = records(s, watch), present = new Set(current.map((p) => p.key)),
        frame = Math.round(s.t / E.DT);
      for (let team = 0; team < 2; team++) {
        const list = lists[team],
          key = keys[team];
        const changed = force || s.recon.sources[team] !== key;
        if (changed || frame % 3 === 0) {
          updateMasks(s, team, list, cached, changed);
          s.recon.sources[team] = key;
        }
        const mask = cached.visible[team],
          known = new Map(s.recon.memory[team].map((p) => [p.key, p])),
          can = visibilityTest(s, mask, list);
        for (const [key, p] of known)
          if (!present.has(key) && can(p)) known.delete(key);
        for (const p of current)
          if ((p.type === "unit" && p.team === team) || can(p))
            known.set(p.key, { ...p, seenAt: s.t });
        s.recon.memory[team] = [...known.values()];
      }
    }
    function events(s, team = 0, list = s.events) {
      if (!enabled(s)) return list;
      const global = new Set([
        "order",
        "upgrade",
        "post-ready",
        "build",
        "collect",
        "salvage",
        "reload",
        "end",
        "online",
        "objective",
        "breach",
        "field-task",
        "front-link",
        "front-warning",
      ]);
      return list.flatMap((e) =>
        visible(s, team, { x: e.x, y: e.y, map: E.map(s).id })
          ? [e]
          : global.has(e.type) && e.team !== 1
            ? [{ ...e, radio: true }]
            : [],
      );
    }
    function remembered(p, s) {
      return {
        ...p,
        map: E.map(s).id,
        group: 0,
        flash: 0,
        hit: 0,
        wind: 0,
        cool: 0,
        think: 0,
        repair: 0,
        target: null,
        order: null,
        path: [],
        jobs: [],
      };
    }
    function visibilityTest(s, mask, list) {
      const bounds = size(s),
        point = p => !!p && mask[index(s, p, bounds)] && sees(list, p);
      if (!s.east) return point;
      const world = E.map(s);
      return p => point(p) || E.east.visibleFace(world,p,point);
    }
    function observe(s, team = 0) {
      if (!enabled(s)) return s;
      const mem = s.recon.memory[team],
        c = cache(s),
        watch = posts(s),
        list = observers(s, team, watch),
        can = visibilityTest(s, c.visible[team], list),
        get = (type) => mem.filter((p) => p.type === type),
        neutral = (live) => (can(live) ? live : { unknown: true });
      const fog = {
        world:E.map(s), geometryRevision:E.map(s).revision||"",
        team,
        cell: CELL,
        ...size(s),
        visible: c.visible[team],
        explored: c.explored[team],
        visibleCode: s.recon.visible[team],
        exploredCode: s.recon.explored[team],
        observers: list,
      };
      const memory = {
        ...s,
        recon: undefined,
        units: get("unit").map((p) => remembered(p, s)),
        bullets: [],
        events: [],
        caches: get("cache"),
        watch: get("post"),
        relay: get("relay")[0] || neutral({}),
        terminal: get("terminal")[0] || neutral({}),
        ...(E.map(s).terminals ? { terminals: get("terminal") } : {}),
        campaign: { ...s.campaign, mines: get("mine"), camps: [], intel: [] },
        fog: { ...fog },
      };
      fog.memory = memory;
      const task = E.objective(s),
        target = task.target,
        rememberedTarget =
          target &&
          mem.find((p) =>
            p.type === "unit"
              ? p.id === target.id
              : p.x === target.x && p.y === target.y,
          );
      const observationTask = {
        ...task,
        target:
          target && (can(target)||task.intel===true)
            ? { x: target.x, y: target.y }
            : rememberedTarget
              ? { x: rememberedTarget.x, y: rememberedTarget.y }
              : null,
      };
      return {
        ...s,
        observationTask,
        recon: undefined,
        units: s.units
          .filter(
            (u) =>
              (u.team === team && !(u.kind==='carrier'&&!s.east?.claimed) && (u.hp > 0 || u.kind === "hero" || u.kind === "carrier")) || can(u),
          )
          .map((u) =>
            u.kind === "citadel" ? { ...u, shielded: E.shielded(s) } : u,
          ),
        bullets: s.bullets.filter(can),
        events: events(s, team),
        caches: s.caches.filter(can),
        watch: watch
          .filter(can)
          .map(({ owners, ...p }) => p),
        relay: neutral(s.relay),
        terminal: neutral(s.terminal),
        ...(E.map(s).terminals
          ? { terminals: E.terminalSites(s).filter(can) }
          : {}),
        campaign: {
          ...s.campaign,
          mines: s.campaign.mines.filter(can),
          camps: s.campaign.camps.filter((p) => {
            const u = s.units.find((u) => u.id === p.source);
            return u && can(u);
          }),
          intel: [],
        },
        fog,
      };
    }
    function validate(s) {
      if (!enabled(s)) return s.recon === undefined;
      const f = s.recon,
        { count } = size(s),
        length = count / 4,
        num = (v, a, b) => Number.isFinite(v) && v >= a && v <= b,
        point = (p) => num(p?.x, 0, E.map(s).W) && num(p?.y, 0, E.map(s).H);
      if (
        !f ||
        f.version !== 1 ||
        f.cell !== CELL ||
        !Array.isArray(f.memory) ||
        f.memory.length !== 2
      )
        return false;
      for (const key of ["visible", "explored", "sources"])
        if (!Array.isArray(f[key]) || f[key].length !== 2) return false;
      const templates = new Map(
        records(s)
          .filter((p) => p.type !== "unit")
          .map((p) => [p.key, p]),
      );
      for (let t = 0; t < 2; t++) {
        if (
          ![f.visible[t], f.explored[t]].every(
            (code) =>
              typeof code === "string" &&
              code.length === length &&
              /^[0-9a-f]+$/.test(code),
          ) ||
          f.sources[t] !== signature(observers(s, t)) ||
          !Array.isArray(f.memory[t]) ||
          f.memory[t].length >
            (["frontier-8", "frontier-9", "frontier-10", "frontier-11"].includes(s.campaign.id) ? 512 : 128)
        )
          return false;
        const v = decode(f.visible[t]),
          known = decode(f.explored[t]),
          keys = new Set();
        if (v.some((x, i) => x && !known[i])) return false;
        for (const p of f.memory[t]) {
          if (
            !point(p) ||
            typeof p.key !== "string" ||
            keys.has(p.key) ||
            !num(p.seenAt, 0, s.t) ||
            (!known[index(s, p)] && !(s.east && p.type === "unit" &&
              E.east.visibleFace(E.map(s),p,q=>known[index(s,q)])))
          )
            return false;
          keys.add(p.key);
          if (p.type === "unit") {
            if (
              p.construction &&
              (!["frontier-8", "frontier-9", "frontier-10", "frontier-11"].includes(s.campaign.id) ||
                !["barracks", "foundry", "arsenal", "outpost", "bunker", "logistics", "condenser"].includes(
                  p.kind,
                ) ||
                ![0, 1, 2, 3].includes(p.construction.turn) ||
                (p.construction.footprint !== undefined &&
                  (p.kind !== "outpost" || p.construction.footprint !== 4)))
            )
              return false;
            const def = E.C[p.kind];
            if (
              !def ||
              def.speed !== 0 ||
              !Number.isInteger(p.id) ||
              p.id < 1 ||
              p.id > s.seq ||
              p.key !== "u:" + p.id ||
              ![0, 1].includes(p.team) ||
              !num(p.hp, 0, def.hp) ||
              !num(p.angle, -100, 100) ||
              !num(p.build, 0, 60) ||
              typeof p.defense !== "boolean" ||
              typeof p.shielded !== "boolean" ||
              ![null, "north", "south"].includes(p.sector)
            )
              return false;
          } else {
            const template = templates.get(p.key);
            if (
              !template ||
              p.type !== template.type ||
              p.x !== template.x ||
              p.y !== template.y ||
              p.id !== template.id
            )
              return false;
            if (
              p.type === "mine" &&
              (!Number.isInteger(p.remaining) ||
                !num(p.remaining, 0, template.stock) ||
                p.stock !== template.stock || p.resource !== template.resource)
            )
              return false;
            if (
              p.type === "cache" &&
              (typeof p.taken !== "boolean" || !num(p.charge, 0, 1))
            )
              return false;
            if (p.type === "post" && ![-1, 0, 1, 2].includes(p.side))
              return false;
            if (
              p.type === "relay" &&
              (!num(p.charge, 0, 1) ||
                !num(p.progress, 0, 1) ||
                typeof p.online !== "boolean" ||
                !num(p.stability, 0, 1) ||
                !num(p.started, 0, s.t))
            )
              return false;
            if (
              p.type === "terminal" &&
              (!num(p.charge, 0, 1) ||
                !num(p.window, 0, 7) ||
                typeof p.alarm !== "boolean" ||
                typeof p.channeling !== "boolean")
            )
              return false;
          }
        }
      }
      return true;
    }
    return {
      enabled,
      init,
      update,
      visible,
      explored,
      events,
      observe,
      validate,
      posts,
      radius,
    };
  }
  const api = { create, CELL, POSTS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SignalRecon = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
