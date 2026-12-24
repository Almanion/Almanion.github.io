/* A north-up, read-only view of faction knowledge. Never inspect hidden actors. */
(function (root) {
  "use strict";
  const E =
    typeof module !== "undefined" && module.exports
      ? require("./engine.js")
      : root.SignalEngine;
  const SYMBOLS = Object.freeze({
    carrierBroken:{label:"Носитель требует ремонта",color:"#f0bf91",path:"M0-6 5 0 0 6-5 0Z M-2-2 2 2 M2-2-2 2"},
    carrier:{label:"Носитель архива",color:"#8adff4",path:"M0-6 5 0 0 6-5 0Z M-1-1H1V1H-1Z"},
    hero: { label: "Разведчик", color: "#d6fff0", path: "M0-6 5 5 0 2-5 5Z" },
    ally: {
      label: "Свои бойцы",
      color: "#91dbc0",
      path: "M3 0A3 3 0 1 1-3 0A3 3 0 1 1 3 0",
    },
    building: { label: "Свои здания", color: "#91dbc0", path: "M-4-4H4V4H-4Z" },
    enemy: {
      label: "Видимые враги",
      color: "#ff8277",
      path: "M0-4 4 0 0 4-4 0Z",
    },
    fortress: {
      label: "Укрепления врага",
      color: "#ff8277",
      path: "M-5 5V-4H-3V-1H-1V-4H1V-1H3V-4H5V5Z",
    },
    resource: {
      label: "Сплав и контейнеры",
      color: "#e6c77d",
      path: "M0-5 4-1 2 4H-2L-4-1Z",
    },
    objective: {
      label: "Известная цель",
      color: "#ffe4a1",
      path: "M-3 6V-6H4L2-3 4 0H-3",
      outline: true,
    },
    signal: {
      label: "Дополнительная задача",
      color: "#e1bcff",
      path: "M0-6 6 0 0 6-6 0Z M-1 0H1",
      outline: true,
    },
    memory: {
      label: "Последнее наблюдение",
      color: "#91a09c",
      path: "M-5-4H5V4H-5Z",
      outline: true,
    },
    viewport: {
      label: "Область камеры",
      color: "#e4eee8",
      path: "M-6-4H6V4H-6Z",
      outline: true,
    },
  });
  function geometry(world, width, height, padding = 5, focus = null) {
    // The long operation uses a moving, north-up window. Its isotropic scale
    // also drives inverse pointer projection and the camera rectangle.
    if (world.id === "districts-front" && focus) {
      const w = Math.max(1, width - padding * 2), h = Math.max(1, height - padding * 2),
        scale = Math.max(w / 3300, h / 3200),
        left = E.clamp(focus.x * scale - w / 2, 0, world.W * scale - w),
        top = E.clamp(focus.y * scale - h / 2, 0, world.H * scale - h);
      return { x: padding - Math.round(left), y: padding - Math.round(top), scale,
        W: world.W, H: world.H, width, height, local: true };
    }
    const scale = Math.max(
      0.0001,
      Math.min(
        Math.max(1, width - padding * 2) / world.W,
        Math.max(1, height - padding * 2) / world.H,
      ),
    );
    // A caller asking for the entire theatre gets the old strategic projection.
    const vertical=world.id==="districts-front"
      ? Math.max(scale,Math.min(height-20,width*.78)/world.H) : scale;
    return {
      x: (width - world.W * scale) / 2,
      y: (height - world.H * vertical) / 2,
      scale,...(vertical!==scale?{vertical}:{}),
      W: world.W,
      H: world.H,
      width,
      height,
    };
  }
  const project = (g, p) => ({
    x: g.x + p.x * g.scale,
    y: g.y + p.y * (g.vertical||g.scale),
  });
  const unproject = (g, x, y) => ({
    x: E.clamp((x - g.x) / g.scale, 0, g.W),
    y: E.clamp((y - g.y) / (g.vertical||g.scale), 0, g.H),
  });
  function unitSymbol(u, s) {
    if (u.kind === "carrier") return u.hp > 0 && !s.east?.immobilized ? "carrier" : "carrierBroken";
    if (u.kind === "hero") return "hero";
    if (u.team) return E.C[u.kind].speed ? "enemy" : "fortress";
    return E.C[u.kind].speed ? "ally" : "building";
  }
  function collect(input, selection = [], fieldTask = null) {
    const s = E.fogged(input) && !input.fog ? E.observe(input) : input,
      known = s.fog?.memory,
      selected = new Set(selection),
      found = new Map(),
      world = E.map(s),
      current = new Set(s.units.map((u) => u.id));
    const add = (key, p, item) => {
      if (
        !p ||
        p.unknown ||
        !Number.isFinite(p.x) ||
        !Number.isFinite(p.y) ||
        p.x < 0 ||
        p.y < 0 ||
        p.x > world.W ||
        p.y > world.H
      )
        return;
      found.set(key, { key, x: p.x, y: p.y, ...item });
    };
    const unit = (u, memory) => {
      if ((u.hp <= 0 && u.kind!=="carrier") || u.care?.inside || (memory && (!u.team || E.C[u.kind].speed))) return;
      const building = !E.C[u.kind].speed,
        hero = u.kind === "hero",
        worker = u.kind === "drone";
      add("unit:" + u.id, u, {
        symbol: unitSymbol(u, s),
        unitId: memory ? null : u.id,
        kind: u.kind,
        team: u.team,
        angle: u.angle || 0,
        memory,
        selected: selected.has(u.id),
        scale: worker ? 0.55 : u.kind === "citadel" ? 1.2 : 1,
        priority: hero
          ? 10
          : selected.has(u.id)
            ? 9
            : building
              ? 5
              : worker
                ? 1
                : 6,
        label: hero
          ? "Разведчик"
          : u.team
            ? building
              ? "Укрепление врага"
              : "Враг"
            : building
              ? u.kind === "bunker" ? "Бункер" : "Своё здание"
              : worker
                ? "Дрон"
                : "Свой боец",
      });
    };
    for (const u of known?.units || []) if (!current.has(u.id)) unit(u, true);
    for (const u of s.units) unit(u, false);
    for (const [source, memory] of [
      [known, true],
      [s, false],
    ]) {
      if (!source) continue;
      for (const p of source.campaign?.mines || [])
        add("mine:" + p.id, p, {
          symbol: "resource",
          memory,
          empty: p.remaining === 0,
          priority: 2,
          label:
            p.remaining === 0
              ? "Месторождение исчерпано"
              : (p.resource === "matter" ? "Тёмная материя: " : "Сплав: ") + p.remaining,
        });
      for (const p of source.caches || []) {
        if (p.taken) {
          found.delete("cache:" + p.id);
          continue;
        }
        add("cache:" + p.id, p, {
          symbol: "resource",
          memory,
          scale: 0.75,
          priority: 2,
          label: "Контейнер со сплавом",
        });
      }
    }
    if (s.arc) for (const key of E.arc.names) {
      const tracked=fieldTask===key,complete=E.arc.complete(s,key);
      if (complete&&!tracked) continue;
      for (const [i,p] of E.arc.points(s,key).entries()) {
        if (!tracked && s.fog && !E.explored(s,0,p)) continue;
        add("task:"+key+":"+i,p,{symbol:"signal",label:E.arc.tasks[key].name,complete,
          priority:tracked?10:4,scale:tracked?1.22:.77});
      }
    }
    const task = s.observationTask || (!s.fog ? E.objective(s) : null);
    if (s.front) {
      for (const [i,p] of (task?.points||[]).entries())
        if (p.x!==task.target.x || p.y!==task.target.y)
          add("front:"+i,p,{symbol:"objective",priority:8,label:task.title});
      const r=s.front.radio;
      if(r)add("radio",E.front.bases[r.index],{
        symbol:"fortress",priority:9,scale:1.12,label:"Радиоперехват · "+E.front.bases[r.index].name,
      });
    }
    if (task?.target && !fieldTask)
      add("objective", task.target, {
        symbol: "objective",
        priority: 8,
        label: "Цель операции",
      });
    return [...found.values()].sort((a, b) => a.priority - b.priority);
  }
  function legend() {
    return Object.entries(SYMBOLS)
      .map(
        ([id, item]) =>
          '<span><svg viewBox="-8 -8 16 16" aria-hidden="true" style="color:' +
          item.color +
          '">' +
          '<path d="' +
          item.path +
          '" fill="' +
          (item.outline ? "none" : "currentColor") +
          '" stroke="currentColor" stroke-width="1.2"' +
          (id === "memory" ? ' stroke-dasharray="2 2"' : "") +
          "/></svg>" +
          item.label +
          "</span>",
      )
      .join("");
  }
  class MiniMap {
    constructor(canvas) {
      this.canvas = canvas;
      this.c = canvas.getContext("2d");
      this.terrain = document.createElement("canvas");
      this.layer = document.createElement("canvas");
      this.background = document.createElement("canvas");
      this.mask = document.createElement("canvas");
      this.paths = new Map();
      this.stats = {
        paints: 0,
        terrainBuilds: 0,
        fogBuilds: 0,
        markerBuilds: 0,
      };
      this.reset();
    }
    reset() {
      this.markers = [];
      this.mapId = "";
      this.stamp = "";
      this.selection = "";
      this.fogKey = "";
      this.regions = {};
      this.cameraKey = "";
      this.lastMarkers = -Infinity;
      this.dirty = true;
    }
    invalidate() {
      this.dirty = true;
    }
    point(x, y) {
      return this.g ? unproject(this.g, x, y) : null;
    }
    screen(p) {
      return this.g ? project(this.g, p) : null;
    }
    pick(x, y, radius = 8) {
      if (!this.g) return null;
      let best = null,
        distance = radius;
      for (const item of this.markers) {
        if (!item.unitId || item.memory) continue;
        const p = project(this.g, item),
          d = Math.hypot(p.x - x, p.y - y);
        if (p.x < 0 || p.y < 0 || p.x > this.g.width || p.y > this.g.height) continue;
        if (
          d < distance ||
          (d === distance && item.priority > best?.priority)
        ) {
          best = item;
          distance = d;
        }
      }
      return best;
    }
    // The handheld chart is smaller and lives in the navy command bar.
    // These are display colors only. Fog still masks the entire terrain layer.
    paintTerrain(s) {
      const world = E.map(s),
        c = this.terrain.getContext("2d"),
        g = this.atlas,
        d = this.dpr;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, this.terrain.width, this.terrain.height);
      c.setTransform(g.scale * d, 0, 0, (g.vertical||g.scale) * d, g.x * d, g.y * d);
      const ground = this.touch ? "#2e5364" : "#294447";
      c.fillStyle = ground;
      c.fillRect(0, 0, world.W, world.H);
      if (E.hasRelief(world.id)) {
        for (let y = 0; y < world.H; y += 40)
          for (let x = 0; x < world.W; x += 40) {
            const level = E.terrainFor(world).level(x + 20, y + 20);
            c.fillStyle =
              level < 0
                ? this.voidColor
                : level >= 1.5
                  ? this.touch ? "#719485" : "#53665a"
                  : level >= 0.5
                    ? this.touch ? "#456a76" : "#365653"
                    : ground;
            c.fillRect(x, y, 40, 40);
          }
      }
      c.fillStyle = this.touch ? "#91a5b4" : "#819089";
      for (const wall of world.walls)
        c.fillRect(wall.x, wall.y, wall.w, wall.h);
      this.stats.terrainBuilds++;
    }
    paintFog(s, view) {
      const c = this.background.getContext("2d"),
        g = this.atlas,
        fog = s.fog;
      c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      c.fillStyle = this.voidColor;
      c.fillRect(0, 0, g.width, g.height);
      c.drawImage(this.terrain, 0, 0, g.width, g.height);
      if (fog && view?.fogPaths?.explored?.polygons) {
        c.fillStyle = this.voidColor;
        c.fillRect(0, 0, g.width, g.height);
        for (const kind of ["explored", "visible"]) {
          const region = view.fogPaths[kind];
          let cached = this.regions[kind];
          if (cached?.code !== region.code) {
            const path = new Path2D();
            for (const polygon of region.polygons) {
              polygon.forEach(([x, y], i) =>
                i ? path.lineTo(x, y) : path.moveTo(x, y),
              );
              path.closePath();
            }
            cached = this.regions[kind] = { code: region.code, path };
          }
          c.save();
          c.translate(g.x, g.y);
          c.scale(g.scale, g.vertical||g.scale);
          c.clip(cached.path);
          c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
          c.drawImage(this.terrain, 0, 0, g.width, g.height);
          if (kind === "explored") {
            c.fillStyle = this.touch ? "#09152a9b" : "#050c119b";
            c.fillRect(0, 0, g.width, g.height);
          }
          c.restore();
        }
      } else if (fog) {
        if (this.mask.width !== fog.cols || this.mask.height !== fog.rows) {
          this.mask.width = fog.cols;
          this.mask.height = fog.rows;
        }
        const m = this.mask.getContext("2d"),
          pixels = m.createImageData(fog.cols, fog.rows);
        for (let i = 0; i < fog.count; i++) {
          const k = i * 4;
          pixels.data[k] = this.touch ? 9 : 5;
          pixels.data[k + 1] = this.touch ? 21 : 12;
          pixels.data[k + 2] = this.touch ? 42 : 17;
          pixels.data[k + 3] = !fog.explored[i]
            ? 255
            : !fog.visible[i]
              ? 155
              : 0;
        }
        m.putImageData(pixels, 0, 0);
        c.imageSmoothingEnabled = false;
        c.drawImage(this.mask, g.x, g.y, g.W * g.scale, g.H * (g.vertical||g.scale));
      }
      this.stats.fogBuilds++;
    }
    symbol(c, item) {
      const def = SYMBOLS[item.symbol],
        p = project(this.g, item);
      let path = this.paths.get(item.symbol);
      if (!path) {
        path = new Path2D(def.path);
        this.paths.set(item.symbol, path);
      }
      c.save();
      c.translate(p.x, p.y);
      if (item.symbol === "hero") c.rotate(item.angle + Math.PI / 2);
      // Reduce overlap in the landing cluster, keeping the scout legible.
      const compact = this.mapId === "districts-front";
      const size = (item.scale || 1) * (compact
        ? (item.priority >= 8 ? this.touch ? .88 : 1 : this.touch ? .66 : .8)
        : this.touch && item.symbol !== "hero" ? this.markerScale : 1);
      c.scale(size, size);
      c.lineJoin = "round";
      if (item.selected) {
        c.strokeStyle = "#e4fff2";
        c.lineWidth = 1.1;
        c.beginPath();
        c.arc(0, 0, 7, 0, Math.PI * 2);
        c.stroke();
      }
      c.globalAlpha = item.memory ? 0.72 : item.empty ? 0.55 : 1;
      c.strokeStyle =
        item.memory || item.empty
          ? "#a2aba0"
          : item.symbol === "hero"
            ? "#f0fff7"
            : "#061215";
      c.fillStyle = item.complete ? "#91dbc0" : def.color;
      c.lineWidth = def.outline || item.memory || item.empty ? 1 : 1.3;
      if (item.memory) c.setLineDash([2, 2]);
      if (!def.outline && !item.memory && !item.empty) c.fill(path);
      if (def.outline) c.strokeStyle = c.fillStyle;
      c.stroke(path);
      c.restore();
    }
    // The HUD's ResizeObserver and explicit layout changes own geometry.
    // Reading clientWidth after a HUD write in draw() forces synchronous layout.
    measure() {
      this.width = this.canvas.clientWidth;
      this.height = this.canvas.clientHeight;
      if (this.g?.width !== this.width || this.g?.height !== this.height) this.dirty = true;
    }
    draw(s, ui, view, now) {
      if (this.width === undefined) this.measure();
      const { width, height } = this;
      if (width < 1 || height < 1) return false;
      const world = E.map(s),
        dpr = Math.min(3, Math.max(1, devicePixelRatio || 1)),
        resize =
          !this.g ||
          this.g.width !== width ||
          this.g.height !== height ||
          this.dpr !== dpr || this.touch !== !!ui.touch ||
          this.mapId !== world.id || this.revision !== world.revision;
      const focus = ui.active ? ui.focus || E.hero(s) : view.camera;
      let shifted = false;
      if (resize || (this.g.local && !ui.locked && (!ui.active || now - this.lastMarkers >= 100))) {
        const next = geometry(world, width, height, 5, focus);
        shifted = !this.g || this.g.x !== next.x || this.g.y !== next.y;
        this.g = next;
      }
      if (resize) {
        // Terrain and fog are small fixed-scale atlases. Sliding the window
        // changes only the sampled region, never the relief or visibility.
        this.atlas = this.g.local ? { ...this.g, x: 0, y: 0,
          width: Math.ceil(world.W * this.g.scale),
          height: Math.ceil(world.H * this.g.scale) } : this.g;
        this.touch = !!ui.touch;
        this.voidColor = this.touch ? "#09152a" : "#050c10";
        this.markerScale = E.clamp(this.g.scale * 2700, .66, 1);
        this.dpr = dpr;
        this.mapId = world.id;
        this.revision = world.revision;
        for (const canvas of [this.canvas, this.layer, this.terrain, this.background]) {
          const g = canvas === this.terrain || canvas === this.background ? this.atlas : this.g;
          canvas.width = Math.round(g.width * dpr);
          canvas.height = Math.round(g.height * dpr);
        }
        this.paintTerrain(s);
        this.dirty = true;
      }
      const selection = (ui.selectionIds || []).join(",") + ":" + (ui.fieldTask || ""),
        stamp = [s.t, s.units.length, s.economy?.spent].join(":"),
        fogKey =
          (s.fog ? view.fogPaths?.visible?.code || s.fog.visibleCode : "") +
          "|" +
          (s.fog?.exploredCode || "");
      const content = this.dirty || selection !== this.selection ||
        ((!ui.active || now - this.lastMarkers >= 100) &&
          (stamp !== this.stamp || fogKey !== this.fogKey));
      const refresh = shifted || content;
      if (refresh) {
        if (content) this.markers = collect(s, ui.selectionIds, ui.fieldTask);
        if (this.dirty || fogKey !== this.fogKey) this.paintFog(s, view);
        const c = this.layer.getContext("2d"),
          bins = new Set();
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (this.g.local) {
          c.fillStyle = this.voidColor;
          c.fillRect(0, 0, width, height);
          c.drawImage(this.background, this.g.x, this.g.y, this.atlas.width, this.atlas.height);
        } else c.drawImage(this.background, 0, 0, width, height);
        // A fixed reference grid makes distances legible even before scouting.
        // It depends on the map bounds alone, never on hidden terrain or units.
        const { x, y, W, H, scale, vertical } = this.g;
        const w = W * scale, h = H * (vertical||scale), columns = this.g.local ? 25 : s.front ? 5 : 4;
        c.fillStyle = "#83b4e21c";
        for (let n=1;n<columns;n++) c.fillRect(Math.floor(x+w*n/columns),y,1,h);
        for (let n=1;n<4;n++) c.fillRect(x,Math.floor(y+h*n/4),w,1);
        if (this.touch) {
          c.fillStyle = "#84c5f352";
          for (let i=1;i<columns;i++) for (let j=1;j<4;j++)
            c.fillRect(Math.floor(x+w*i/columns),Math.floor(y+h*j/4),1,1);
        }
        if (s.front) {
          const bar = width - 8;
          for (let i = 0; i < 5; i++) {
            c.fillStyle = i < s.front.stage ? "#86efcf" : i === s.front.stage ? "#ffc681" : "#425773";
            c.fillRect(4 + Math.round(bar * i / 5), height - 4, Math.max(1, bar / 5 - 2), 2);
          }
          if (this.g.local) {
            c.fillStyle = "#dbfff5";
            c.fillRect(4 + Math.round(bar * Math.max(0, -x) / w), height - 7,
              Math.max(2, Math.round(bar * (width - 10) / w)), 2);
          }
          if (s.front.radio) {
            const alert=s.front.radio,a=project(this.g,E.front.bases[alert.index]),b=project(this.g,alert.goal);
            c.save();c.strokeStyle="#ff9575cb";c.setLineDash([3,3]);
            c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke();c.restore();
          }
        }
        c.fillStyle = this.touch ? "#86bbdf99" : "#88afd156";
        for (const i of [x, x + w - 1]) for (const j of [y, y + h - 1]) {
          c.fillRect(i, j, 1, j === y ? 5 : -4);
          c.fillRect(i, j, i === x ? 5 : -4, 1);
        }
        for (const item of this.markers) {
          const p = project(this.g, item),
            key =
              Math.round(p.x / 3) +
              ":" +
              Math.round(p.y / 3) +
              ":" +
              item.symbol;
          if (p.x < 0 || p.x > width || p.y < 0 || p.y > height) {
            if (this.g.local && ["objective", "radio", "unit:" + s.heroId].includes(item.key)) {
              const dx = p.x - width / 2, dy = p.y - height / 2,
                factor = Math.min((width / 2 - 7) / Math.abs(dx), (height / 2 - 11) / Math.abs(dy));
              c.save();
              c.translate(width / 2 + dx * factor, height / 2 + dy * factor);
              c.rotate(Math.atan2(dy, dx));
              c.fillStyle = SYMBOLS[item.symbol].color; c.strokeStyle = "#071325";
              c.beginPath(); c.moveTo(4, 0); c.lineTo(-3, -4); c.lineTo(-2, 0); c.lineTo(-3, 4);
              c.closePath(); c.fill(); c.stroke(); c.restore();
            }
            continue;
          }
          if (item.symbol === "ally" && !item.selected && bins.has(key)) continue;
          bins.add(key);
          this.symbol(c, item);
        }
        this.selection = selection;
        this.stamp = stamp;
        this.fogKey = fogKey;
        this.lastMarkers = now;
        this.stats.markerBuilds++;
      }
      const a = ui.area || {
          x: 0,
          y: 0,
          right: view.width,
          bottom: view.height,
        },
        key = [
          view.camera.x,
          view.camera.y,
          view.camera.scale,
          view.origin.x,
          view.origin.y,
          a.x,
          a.y,
          a.right,
          a.bottom,
        ].join(":"),
        ack = ui.ack,
        ackKey = ack
          ? [ack.x, ack.y, Math.round((ack.t || 0) * 10), ack.intent].join(":")
          : "";
      if (
        !refresh &&
        !this.dirty &&
        key === this.cameraKey &&
        ackKey === this.ackKey
      )
        return false;
      this.cameraKey = key;
      this.ackKey = ackKey;
      this.dirty = false;
      const c = this.c,
        g = this.g;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.drawImage(this.layer, 0, 0, width, height);
      const corners = [
        [a.x, a.y],
        [a.right, a.y],
        [a.right, a.bottom],
        [a.x, a.bottom],
      ].map(([x, y]) => project(g, view.world(x, y)));
      const frame = g.local ? { x: 1, y: 1, right: width - 1, bottom: height - 9 }
        : { x: g.x, y: g.y, right: g.x + g.W * g.scale, bottom: g.y + g.H * (g.vertical || g.scale) };
      const x0 = E.clamp(
          Math.min(...corners.map((p) => p.x)),
          frame.x,
          frame.right,
        ),
        x1 = E.clamp(
          Math.max(...corners.map((p) => p.x)),
          frame.x,
          frame.right,
        ),
        y0 = E.clamp(
          Math.min(...corners.map((p) => p.y)),
          frame.y,
          frame.bottom,
        ),
        y1 = E.clamp(
          Math.max(...corners.map((p) => p.y)),
          frame.y,
          frame.bottom,
        );
      c.fillStyle = "#e4eee80b";
      c.fillRect(x0, y0, x1 - x0, y1 - y0);
      c.strokeStyle = this.touch ? "#a5f5eebb" : "#e4eee8bb";
      c.lineWidth = 1;
      c.strokeRect(x0, y0, x1 - x0, y1 - y0);
      if (this.touch) {
        c.fillStyle = "#c5fff3";
        const mark = Math.min(3, (x1 - x0) / 3, (y1 - y0) / 3);
        for (const x of [x0, x1]) for (const y of [y0, y1]) {
          c.fillRect(x, y, x === x0 ? mark : -mark, y === y0 ? 1 : -1);
          c.fillRect(x, y, x === x0 ? 1 : -1, y === y0 ? mark : -mark);
        }
      }
      if (ack) {
        const p = project(g, ack);
        c.beginPath();
        c.arc(p.x, p.y, 6 + (ack.t || 0) * 4, 0, Math.PI * 2);
        c.strokeStyle = ack.intent === "attack" ? "#ff7771" : ack.intent === "repair" ? "#99e6e2" : "#b2edcf";
        c.lineWidth = 1.5;
        c.stroke();
      }
      c.font = "9px Segoe UI, sans-serif";
      c.textAlign = "right";
      c.fillStyle = "#b1c6bb";
      c.fillText("С ↑", width - 5, 12);
      this.stats.paints++;
      return true;
    }
    diagnostics() {
      return {
        ...this.stats,
        geometry: this.g ? { ...this.g } : null,
        markers: this.markers.map((p) => ({ ...p })),
      };
    }
  }
  const API = {
    SYMBOLS,
    unitSymbol,
    geometry,
    project,
    unproject,
    collect,
    legend,
    MiniMap,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  else root.SignalMiniMap = API;
})(typeof globalThis !== "undefined" ? globalThis : window);
