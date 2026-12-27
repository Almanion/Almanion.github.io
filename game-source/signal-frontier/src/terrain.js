/* One ground surface per coordinate: bridges never conceal a second walkable floor. */
(function (root) {
  "use strict";
  function createGeometry(options = {}) {
  const CELL = 40,
    STEP = 72,
    W = options.W || 3600,
    H = options.H || 3840;
  // Districts are connected by explicit links, never by a coincident cliff edge.
  const regions = [
    { id: "landing", level: 1, x: 120, y: 1760, w: 1280, h: 1280 },
    { id: "industry", level: 1, x: 120, y: 120, w: 2200, h: 1480 },
    { id: "crossing", level: 1, x: 1520, y: 1600, w: 1000, h: 1040 },
    { id: "relay", level: 1, x: 1440, y: 1080, w: 1680, h: 680 },
    { id: "north", level: 2, x: 2320, y: 120, w: 1200, h: 960 },
    { id: "citadel", level: 2, x: 2560, y: 1440, w: 960, h: 1200 },
    { id: "quarry", level: 0, x: 120, y: 3120, w: 1640, h: 640 },
    { id: "arsenal", level: 1, x: 2000, y: 3120, w: 1360, h: 640 },
  ];
  const links = [
    { id: "west-bridge", x: 720, y: 1480, w: 280, h: 400, from: 1, to: 1 },
    { id: "footbridge", x: 1280, y: 1520, w: 40, h: 320, from: 1, to: 1 },
    { id: "crossing-bridge", x: 1320, y: 1920, w: 280, h: 280, from: 1, to: 1 },
    { id: "lower-bridge", x: 1320, y: 2440, w: 280, h: 160, from: 1, to: 1 },
    {
      id: "north-ramp",
      x: 2120,
      y: 360,
      w: 400,
      h: 280,
      axis: "x",
      from: 1,
      to: 2,
    },
    {
      id: "ridge-ramp",
      x: 2720,
      y: 920,
      w: 280,
      h: 480,
      axis: "y",
      from: 2,
      to: 1,
    },
    {
      id: "citadel-ramp",
      x: 2280,
      y: 1760,
      w: 440,
      h: 280,
      axis: "x",
      from: 1,
      to: 2,
    },
    {
      id: "citadel-flank",
      x: 2280,
      y: 2320,
      w: 440,
      h: 280,
      axis: "x",
      from: 1,
      to: 2,
    },
    { id: "arsenal-bridge", x: 2040, y: 2520, w: 240, h: 720, from: 1, to: 1 },
    {
      id: "quarry-ramp",
      x: 560,
      y: 2880,
      w: 440,
      h: 440,
      axis: "y",
      from: 1,
      to: 0,
    },
    {
      id: "arsenal-ramp",
      x: 1560,
      y: 3360,
      w: 640,
      h: 320,
      axis: "x",
      from: 0,
      to: 1,
    },
  ];
  regions.push(...(options.regions || []));
  // Sloped links must win over overlapping flat approaches.
  links.unshift(...(options.links || []).filter(p=>p.axis));
  links.push(...(options.links || []).filter(p=>!p.axis));
  const inside = (p, x, y) =>
    x >= p.x && y >= p.y && x < p.x + p.w && y < p.y + p.h;
  const cells = new Int8Array(((W / CELL) * H) / CELL).fill(-1);
  for (let y = 0; y < H / CELL; y++)
    for (let x = 0; x < W / CELL; x++) {
      const px = x * CELL + 20,
        py = y * CELL + 20;
      for (const r of regions)
        if (inside(r, px, py)) cells[y * (W / CELL) + x] = r.level;
    }
  // Cut corners and fissures give districts a readable silhouette at overview scale.
  for (const [x, y, w, h] of [
    [120, 120, 240, 160],
    [120, 1440, 200, 160],
    [3320, 120, 200, 160],
    [3320, 2520, 200, 120],
    [120, 3600, 200, 160],
    [3160, 3600, 200, 160],
    [1120, 760, 200, 240],
    ...(options.cuts || []),
  ])
    for (let yy = y; yy < y + h; yy += CELL)
      for (let xx = x; xx < x + w; xx += CELL)
        cells[(yy / CELL) * (W / CELL) + xx / CELL] = -1;
  // Geometry is immutable. Index links by cell once, retaining their original
  // order and exact bounds/interpolation, including partially covered cells.
  const cellLinks = new Array(cells.length);
  for (const p of links)
    for (
      let y = Math.max(0, Math.floor(p.y / CELL));
      y < Math.min(H / CELL, Math.ceil((p.y + p.h) / CELL));
      y++
    )
      for (
        let x = Math.max(0, Math.floor(p.x / CELL));
        x < Math.min(W / CELL, Math.ceil((p.x + p.w) / CELL));
        x++
      )
        (cellLinks[y * (W / CELL) + x] ||= []).push(p);
  // Certify whole flat neighbourhoods once. Links and ledges always keep the
  // exact sampling path; this is a conservative proof, not rounded geometry.
  const flatClearance = new Uint16Array(cells.length);
  for (let cy = 0; cy < H / CELL; cy++)
    for (let cx = 0; cx < W / CELL; cx++) {
      const k = cy * (W / CELL) + cx, z = cells[k];
      if (z < 0 || cellLinks[k]) continue;
      rings: for (let ring = 1; ring <= 4; ring++) {
        if (cx < ring || cy < ring || cx + ring >= W / CELL || cy + ring >= H / CELL) break;
        for (let y = cy - ring; y <= cy + ring; y++)
          for (let x = cx - ring; x <= cx + ring; x++) {
            const i = y * (W / CELL) + x;
            if (cells[i] !== z || cellLinks[i]) break rings;
          }
        flatClearance[k] = ring * CELL;
      }
    }
  const footprintDirections = Array.from({ length: 12 }, (_, i) => {
    const a = (i * Math.PI) / 6;
    return [Math.cos(a), Math.sin(a)];
  });
  // Conservative height bounds for immutable ground, including every ramp
  // crossing a cell. A sparse table proves clear rays with four lookups; it
  // never replaces the sampled test when an obstacle could reach the ray.
  const groundCols = W / CELL, groundRows = H / CELL,
    groundLogs = new Uint8Array(Math.max(groundCols, groundRows) + 1);
  for (let i = 2; i < groundLogs.length; i++) groundLogs[i] = groundLogs[i >> 1] + 1;
  const groundMax = Array.from({ length: groundLogs[groundCols] + 1 }, () => []),
    bounds = new Int16Array(cells.length);
  for (let i = 0; i < bounds.length; i++) {
    let z = cells[i] < 0 ? -48 : cells[i] * STEP;
    for (const ramp of cellLinks[i] || []) z = Math.max(z, ramp.from * STEP, ramp.to * STEP);
    bounds[i] = z;
  }
  groundMax[0][0] = bounds;
  for (let xLevel = 0; xLevel < groundMax.length; xLevel++)
    for (let yLevel = 0; yLevel <= groundLogs[groundRows]; yLevel++) {
      if (!xLevel && !yLevel) continue;
      const previous = yLevel ? groundMax[xLevel][yLevel - 1] : groundMax[xLevel - 1][0],
        offset = yLevel ? (1 << (yLevel - 1)) * groundCols : 1 << (xLevel - 1),
        table = new Int16Array(cells.length);
      for (let y = 0; y <= groundRows - (1 << yLevel); y++)
        for (let x = 0; x <= groundCols - (1 << xLevel); x++) {
          const i = y * groundCols + x;
          table[i] = Math.max(previous[i], previous[i + offset]);
        }
      groundMax[xLevel][yLevel] = table;
    }
  function groundCeiling(a, b) {
    // Interpolation can round an endpoint across a cell boundary by a few
    // floating-point bits. Include its neighbour in this conservative proof.
    const margin = 1e-7,
      x0 = Math.floor((Math.min(a.x, b.x) - margin) / CELL),
      y0 = Math.floor((Math.min(a.y, b.y) - margin) / CELL),
      x1 = Math.floor((Math.max(a.x, b.x) + margin) / CELL),
      y1 = Math.floor((Math.max(a.y, b.y) + margin) / CELL);
    if (!(x0 >= 0 && y0 >= 0 && x1 < groundCols && y1 < groundRows)) return Infinity;
    const xl = groundLogs[x1 - x0 + 1], yl = groundLogs[y1 - y0 + 1],
      right = x1 + 1 - (1 << xl), bottom = y1 + 1 - (1 << yl),
      table = groundMax[xl][yl];
    return Math.max(table[y0 * groundCols + x0], table[y0 * groundCols + right],
      table[bottom * groundCols + x0], table[bottom * groundCols + right]);
  }
  function level(x, y) {
    if (x < 0 || y < 0 || x >= W || y >= H) return -1;
    const index = Math.floor(y / CELL) * (W / CELL) + Math.floor(x / CELL),
      local = cellLinks[index];
    if (local)
      for (const p of local)
        if (inside(p, x, y)) {
          const t =
            p.axis === "x"
              ? (x - p.x) / p.w
              : p.axis === "y"
                ? (y - p.y) / p.h
                : 0;
          return p.from + (p.to - p.from) * t;
        }
    return cells[index];
  }
  const height = (x, y) => {
    const z = level(x, y);
    return z < 0 ? -48 : z * STEP;
  };
  const point = (p) => ({ ...p, x: p.x * 1.5 + 120, y: p.y * 1.5 });
  // A footprint contained by a single plane changes height by at most
  // slope times radius. Preserve the exact checks at joins and steeper ramps.
  const gentle = new Set(links.filter((p, i) =>
    Math.abs(p.to - p.from) * STEP <= .45 * (p.axis === "x" ? p.w : p.h) &&
    !links.slice(0, i).some(q => p.x < q.x + q.w && p.x + p.w > q.x &&
      p.y < q.y + q.h && p.y + p.h > q.y)));
  function free(x, y, r) {
    const base = level(x, y);
    if (base < 0) return false;
    const index = Math.floor(y / CELL) * groundCols + Math.floor(x / CELL);
    if (r >= 0 && flatClearance[index] > 0 && r <= flatClearance[index]) return true;
    const link = cellLinks[index]?.[0];
    if (link && r >= 0 && x - r > link.x && y - r > link.y &&
        x + r < link.x + link.w && y + r < link.y + link.h && gentle.has(link)) return true;
    const z = base * STEP;
    for (let i = 0; i < 12; i++) {
      const d = footprintDirections[i],
        xx = x + d[0] * r,
        yy = y + d[1] * r,
        next = level(xx, yy);
      if (next < 0 || Math.abs(next * STEP - z) > r * 0.45 + 2)
        return false;
    }
    return true;
  }
  function travel(a, b, r) {
    const dx = b.x - a.x, dy = b.y - a.y,
      n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 10));
    let previous = height(a.x, a.y);
    for (let i = 0; i <= n; i++) {
      const x = a.x + (dx * i) / n, y = a.y + (dy * i) / n,
        cell = Math.floor(y / CELL) * groundCols + Math.floor(x / CELL);
      if (x >= 0 && x < W && y >= 0 && y < H && r >= 0 &&
          flatClearance[cell] >= r + 1e-6) {
        const z = cells[cell] * STEP;
        if (Math.abs(z - previous) > 5) return false;
        previous = z;
        // Every step travels at most 10 units. The precomputed square
        // covers the full footprint, including a rounding margin at its rim.
        i += Math.floor((flatClearance[cell] - r - 1e-7) / 10);
        continue;
      }
      const z = height(x, y);
      if (!free(x, y, r) || Math.abs(z - previous) > 5) return false;
      previous = z;
    }
    return true;
  }
  // Sight cannot reveal the top of a higher ledge. Projectiles use their own 3D ray.
  function sight(a, b) {
    const eye = height(a.x, a.y) + 24;
    if (height(b.x, b.y) > eye) return false;
    return ray(a, b, eye, eye, 0);
  }
  function ray(a, b, za, zb, arc = 0) {
    if (arc >= 0 && groundCeiling(a, b) <= Math.min(za, zb) - 1) return true;
    const dx = b.x - a.x, dy = b.y - a.y, dz = zb - za,
      n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 16));
    for (let i = 1; i <= n; i++) {
      const t = i / n,
        x = a.x + dx * t,
        y = a.y + dy * t;
      if (height(x, y) > za + dz * t + (arc === 0 ? 0 : Math.sin(Math.PI * t) * arc) - 1)
        return false;
    }
    return true;
  }
  // A ramp can cross a sight line inside a single rounded height band.
  // Cache only between actual cell heights, independent of observer order
  // or which operation was loaded first. Flat spans are sampled just once.
  const barriers = [], visionRows = [];
  let visionLevels;
  function indexVision() {
    const levels = new Set();
    for (let y = 0; y < groundRows; y++) {
      const row = [];
      for (let x = 0; x < groundCols; x++) {
        const z = height(x * CELL + CELL / 2, y * CELL + CELL / 2);
        if (!row.length || row[row.length - 1].z !== z) {
          levels.add(z);
          row.push({ z, start: x });
        }
      }
      visionRows.push(row);
    }
    visionLevels = [...levels].sort((a, b) => a - b);
  }
  function visionWalls(z) {
    if (!visionLevels) indexVision();
    let threshold = 0, high = visionLevels.length;
    while (threshold < high) {
      const mid = (threshold + high) >> 1;
      if (visionLevels[mid] <= z) threshold = mid + 1;
      else high = mid;
    }
    if (barriers[threshold]) return barriers[threshold];
    const result = [];
    for (let y = 0; y < groundRows; y++) {
      const row = visionRows[y];
      for (let i = 0; i < row.length; ) {
        const span = row[i++];
        if (span.z <= z) continue;
        while (i < row.length && row[i].z > z) i++;
        const start = span.start, x = i < row.length ? row[i].start : groundCols;
        const prev = result.findLast(
          (r) =>
            r.x === start * CELL &&
            r.w === (x - start) * CELL &&
            r.y + r.h === y * CELL,
        );
        if (prev) prev.h += CELL;
        else
          result.push({
            x: start * CELL,
            y: y * CELL,
            w: (x - start) * CELL,
            h: CELL,
          });
      }
    }
    barriers[threshold] = result;
    return result;
  }
  const map = {
    id: "highlands",
    W,
    H,
    regions: regions.filter((r) => r.id !== "relay"),
    links,
    posts: [
      { id: "north", x: 2530, y: 700 },
      { id: "crossing", x: 1710, y: 2030 },
      { id: "south", x: 1530, y: 3360 },
    ],
    walls: [],
  };
  function build(walls) {
    map.walls = walls
      .map((w) => ({ ...point(w), w: w.w * 1.5, h: w.h * 1.5 }))
      .filter((w) => {
        const z = height(w.x + w.w / 2, w.y + w.h / 2);
        return [
          [w.x, w.y],
          [w.x + w.w - 1, w.y],
          [w.x, w.y + w.h - 1],
          [w.x + w.w - 1, w.y + w.h - 1],
        ].every(([x, y]) => level(x, y) >= 0 && Math.abs(height(x, y) - z) < 1);
      });
    return map;
  }
  const API = {
    CELL,
    STEP,
    map,
    links,
    level,
    height,
    point,
    free,
    travel,
    sight,
    ray,
    visionWalls,
    build,
  };
  return API;
  }
  const API = createGeometry();
  API.create = createGeometry;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  else root.SignalTerrain = API;
})(typeof globalThis !== "undefined" ? globalThis : window);
