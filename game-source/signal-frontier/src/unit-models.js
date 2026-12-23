/* Original procedural artwork. This module only reads the observed operation. */
(function (root) {
  "use strict";
  const TYPES = Object.freeze([
    "hero",
    "rifle",
    "medic",
    "shield",
    "grenadier",
    "armored",
    "scout",
    "drone",
    "artillery",
    "sentinel",
    "runner",
    "warden",
    "rocket",
    "flamer",
    "bomber",
    "tank",
    "mortar",
    "base",
    "outpost",
    "barracks",
    "foundry",
    "arsenal",
    "bunker",
    "logistics",
    "condenser",
    "bastion",
    "turret",
    "jammer",
    "citadel",
  ]);
  // Cycle lengths are fitted to the visible limb reach. Phase is distance based;
  // animation state lives in the view and never changes the operation or RNG.
  const GAITS = Object.freeze({
    hero: 48,
    rifle: 42,
    medic: 36,
    shield: 36,
    grenadier: 36,
    armored: 38,
    scout: 36,
    drone: 24,
    artillery: 40,
    sentinel: 32,
    runner: 40,
    warden: 34,
    rocket: 30,
    flamer: 30,
    bomber: 32,
    tank: 18,
    mortar: 16,
  });
  const TAU = Math.PI * 2,
    wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const armoredHull = Object.freeze([[-21,-9],[-17,-12],[8,-12],[22,-7],[25,0],[22,7],[8,12],[-17,12],[-21,9]]);
  const armoredAxles = Object.freeze([-15, 0, 15]);
  // A short impulse followed by a longer, eased return to the rest pose.
  // The animation only samples the shot timer shared by both model views.
  function gunRecoil(remaining = 0) {
    if (remaining <= 1e-6) return 0;
    const t = Math.max(0, 1 - remaining / .1);
    if (t < .18) return 1.4 * Math.sin(t * Math.PI / .36);
    const f = (1 - t) / .82;
    return 1.4 * f * f * (3 - 2 * f);
  }
  function shieldPose(u, reduced = false) {
    const lift = u.guard?.lift || 0;
    return { lift, a: (u.guard?.angle ?? u.angle ?? 0) - (1 - lift) * .85,
      x: 8 + lift * 3 - (reduced ? 0 : (u.guard?.pulse || 0) * 12), y: -5 * (1 - lift), z: 7 - lift * 4 };
  }
  function launcherPose(E, s, u) {
    const aim = u.grenadeAim, round = !aim && u.flash > 0 && s.bullets?.find(b => b.owner === u.id && b.kind === "grenade");
    const brace = aim ? 1 - aim.remaining / E.GRENADE.windup : round ? Math.min(1, u.flash / .1) : 0;
    let pitch = 0;
    if (aim || round) {
      const x = aim?.x ?? round.tx, y = aim?.y ?? round.ty;
      const travel = Math.max(1, Math.hypot(x - u.x, y - u.y) - E.GRENADE.muzzle);
      const rise = E.elevation(x, y, u.map) + 10 - E.elevation(u.x, u.y, u.map) - E.MOUNTS.grenadier;
      pitch = brace * Math.atan2(rise + Math.PI * E.GRENADE.arc, travel);
    }
    const muzzle = 19 + (E.MOUNTS.grenadier - 19) * brace;
    return { brace, muzzle, rear: E.GRENADE.muzzle - 13 * Math.cos(pitch), breech: muzzle - 13 * Math.sin(pitch),
      open: Math.sin(Math.min(1, (u.cool || 0) / E.C.grenadier.rate) * Math.PI) };
  }
  function motion(poses, u, time, reduced = false) {
    let p = poses.get(u.id);
    const cycle = GAITS[u.kind] || 32;
    if (!p || p.kind !== u.kind || time < p.time) {
      p = {
        kind: u.kind,
        x: u.x,
        y: u.y,
        time,
        phase: ((u.id * 0.61803398875) % 1) * TAU,
        angle: u.drive?.heading ?? u.angle ?? 0,
        direction: u.angle || 0,
        move: 0,
        settle: 0,
        turn: 0,
        cycle,
        left: 0,
        right: 0,
      };
      poses.set(u.id, p);
      if (poses.size > 512) poses.delete(poses.keys().next().value);
    }
    const dt = time - p.time;
    if (dt > 0) {
      const dx = u.x - p.x,
        dy = u.y - p.y,
        distance = Math.hypot(dx, dy),
        speed = distance / dt,
        moved = distance > 0.005 && distance < Math.max(96, dt * 700),
        direction = moved ? Math.atan2(dy, dx) : p.direction,
        next =
          u.drive ? u.drive.heading : u.kind === "hero"
            ? (u.angle ?? direction)
            : moved
              ? direction
              : (u.angle ?? p.angle),
        turn = wrap(next - p.angle),
        rotation = moved || u.drive ? turn : Math.max(-dt * 7, Math.min(dt * 7, turn)),
        travel = !moved ? 0 : u.drive ? dx * Math.cos(next) + dy * Math.sin(next) : distance;
      p.phase += moved ? (distance / cycle) * TAU : Math.abs(rotation) * 0.6;
      p.phase %= TAU;
      p.turn = Math.max(-1, Math.min(1, rotation / Math.max(dt * 4, 0.001)));
      if (u.drive?.speed < 0) p.turn = -p.turn;
      const differential = u.drive ? (moved ? -rotation * 13 : 0) : rotation * 13;
      p.left += travel - differential;
      p.right += travel + differential;
      p.translating = moved && speed > 1;
      p.angle = wrap(p.angle + rotation);
      p.direction = direction;
      const lastMove = p.move;
      p.move =
        u.hp <= 0
          ? 0
          : moved
            ? Math.min(1, speed / 12)
            : Math.min(1, Math.abs(rotation) / Math.max(dt * 3, 0.001));
      if (p.move > lastMove) {
        const start = ["artillery", "warden", "tank", "mortar"].includes(u.kind)
          ? 0.14
          : 0.08;
        p.move = Math.min(p.move, lastMove + dt / start);
      }
      // A load, teleport or discontinuity resets the contact, not a long stride.
      if (distance >= Math.max(96, dt * 700)) p.move = 0;
      p.settle =
        p.move || u.hp <= 0
          ? 0
          : Math.max(0, (lastMove || p.settle) - dt / 0.12);
      p.x = u.x;
      p.y = u.y;
      p.time = time;
    }
    if (dt > 0 || !p.output) {
      p.output = {
        phase: p.phase,
        translating: !!p.translating,
        move: p.move,
        settle: p.settle,
        angle: p.angle,
        direction: p.direction,
        turn: p.turn,
        cycle,
        left: p.left,
        right: p.right,
      };
      p.reducedOutput = null;
    }
    if (!reduced) return p.output;
    return (p.reducedOutput ||= {
      ...p.output,
      phase: 0,
      translating: false,
      move: 0,
      settle: 0,
      turn: 0,
      left: 0,
      right: 0,
    });
  }
  function contact(p, offset = 0, duty = 0.64, height = 2) {
    const phase = (((p.phase / TAU + offset) % 1) + 1) % 1,
      stance = phase < duty,
      swing = (phase - duty) / (1 - duty),
      travel = (p.cycle || 32) * duty,
      x = stance
        ? travel * (0.5 - phase / duty)
        : travel * (-0.5 + swing * swing * (3 - 2 * swing));
    return {
      x: x * (p.move || p.settle || 0),
      lift: stance
        ? 0
        : Math.sin(swing * Math.PI) * height * (p.move || p.settle || 0),
      planted: stance || !(p.move || p.settle),
    };
  }
  function create(E, art, options = {}) {
    const { seam, lamp, point, ellipse, poly, line, arc, MAT: M } = art,
      TAU = Math.PI * 2,
      clamp = (n, a = 0, b = 1) => Math.max(a, Math.min(b, n)),
      dark = M.graphite,
      ceramic = {
        top: "#d8e3dc",
        front: "#9bb7af",
        side: "#58736f",
        edge: "#edf1df",
      },
      alloy = {
        top: "#728d8b",
        front: "#4d696b",
        side: "#2f454c",
        edge: "#bad1c9",
      },
      enemy = {
        top: "#aa9b85",
        front: "#786759",
        side: "#514740",
        edge: "#d9c5a7",
      },
      copper = {
        top: "#bd7958",
        front: "#955c49",
        side: "#5c403a",
        edge: "#e3b498",
      },
      enamel = {top:"#347477",front:"#29565c",side:"#203d47",edge:"#82b8b0",rim:false},
      wreck = {
        top: "#485451",
        front: "#303e3d",
        side: "#1d2c30",
        edge: "#64716b",
      };
    const chamfer = (w, h, cut = Math.min(w, h) * 0.22, x = 0, y = 0) => [
      [x - w / 2 + cut, y - h / 2],
      [x + w / 2 - cut, y - h / 2],
      [x + w / 2, y - h / 2 + cut],
      [x + w / 2, y + h / 2 - cut],
      [x + w / 2 - cut, y + h / 2],
      [x - w / 2 + cut, y + h / 2],
      [x - w / 2, y + h / 2 - cut],
      [x - w / 2, y - h / 2 + cut],
    ];
    const disc = (r, x = 0, y = 0, n = 10) =>
      Array.from({ length: n }, (_, i) => [
        x + Math.cos((i * TAU) / n) * r,
        y + Math.sin((i * TAU) / n) * r,
      ]);
    // Five articulated friendly models share more rigid panels than the pilot.
    // Keep a bounded working set large enough for a full formation; paths are
    // still admitted only after reuse, and changing limbs do not allocate them.
    const geometryLimit = 2048,
      plates =
      typeof Path2D !== "undefined" && options.geometryCache !== false
        ? new Map()
        : null;
    let geometryHits = 0;
    function platePath(points, close = true) {
      const path = new Path2D();
      for (let i = 0; i < points.length; i++)
        if (i) path.lineTo(points[i][0], points[i][1]);
        else path.moveTo(points[i][0], points[i][1]);
      if (close) path.closePath();
      return path;
    }
    function cachedPlate(c, geometry, material) {
      c.lineWidth = 0.6;
      for (const face of geometry.faces) {
        c.fillStyle = face.front ? material.front : material.side;
        c.fill(face.path);
      }
      c.fillStyle = material.top;
      c.fill(geometry.top);
      c.strokeStyle = material.edge + "80";
      c.stroke(geometry.top);
      if(material.rim!==false) {
        c.strokeStyle = material.edge + "aa";
        c.lineWidth = 0.7;
        c.stroke(geometry.edge);
      }
    }
    function plate(c, shape, z, depth, angle, material) {
      // Admit a shape only after reuse. Unique animated limbs keep using the
      // direct path, without allocating thousands of throwaway native paths.
      const key = plates ? [z, depth, angle, ...shape.flat()].join(":") : null,
        previous = plates?.get(key);
      if (previous) {
        plates.delete(key);
        plates.set(key, previous);
        if (previous !== 1) {
          geometryHits++;
          cachedPlate(c, previous, material);
          return;
        }
      } else if (plates) {
        plates.set(key, 1);
        if (plates.size > geometryLimit) plates.delete(plates.keys().next().value);
      }
      const co = Math.cos(angle),
        si = Math.sin(angle),
        base = shape.map(([x, y]) => [x * co - y * si, x * si + y * co - z]),
        top = base.map(([x, y]) => [x, y - depth]);
      if (previous === 1) {
        const geometry = {
          faces: [],
          top: platePath(top),
          edge: platePath([top[0], top[1]], false),
        };
        if (depth > 0)
          for (let i = 0; i < base.length; i++) {
            const j = (i + 1) % base.length;
            if (base[j][0] < base[i][0]) {
              const front=base[j][1]<base[i][1];
              let face=geometry.faces.at(-1);
              if(!face||face.front!==front) {
                face={path:new Path2D(),front};geometry.faces.push(face);
              }
              face.path.moveTo(...base[i]);face.path.lineTo(...base[j]);
              face.path.lineTo(...top[j]);face.path.lineTo(...top[i]);face.path.closePath();
            }
          }
        plates.set(key, geometry);
        cachedPlate(c, geometry, material);
        return;
      }
      c.lineWidth = 0.6;
      // Orthographic extrusion: only edges with a normal toward +Y face the
      // camera. Back faces are fully covered by the roof and front faces.
      // Light comes from world -X, so the left-facing side is the lighter one.
      if (depth > 0) {
        // Consecutive faces with the same material form one continuous skin.
        // Preserve painter order, including concave parts, without AA seams
        // or a separate native fill for every small bevel face.
        let front=null, pending=false;
        const flush=()=>{if(pending){c.fillStyle=front?material.front:material.side;c.fill();pending=false;}};
        for (let i = 0; i < base.length; i++) {
          const j = (i + 1) % base.length;
          if (base[j][0] >= base[i][0]) continue;
          const next=base[j][1]<base[i][1];
          if(!pending||next!==front){flush();c.beginPath();front=next;pending=true;}
          c.moveTo(...base[i]);c.lineTo(...base[j]);c.lineTo(...top[j]);c.lineTo(...top[i]);c.closePath();
        }
        flush();
      }
      poly(c, top, material.top, material.edge + "80");
      if(material.rim!==false)line(c, [top[0], top[1]], material.edge + "aa", 0.7);
    }
    function slab(c, x, y, w, h, z, depth, angle, material) {
      plate(
        c,
        [
          [x - w / 2, y - h / 2],
          [x + w / 2, y - h / 2],
          [x + w / 2, y + h / 2],
          [x - w / 2, y + h / 2],
        ],
        z,
        depth,
        angle,
        material,
      );
    }
    function bone(c, a, b, width, angle, material = dark) {
      const co = Math.cos(angle),
        si = Math.sin(angle),
        ends = [a, b].map(([x, y, z]) => [
          x * co - y * si,
          x * si + y * co - z,
        ]),
        cap = c.lineCap;
      c.lineCap = "round";
      line(c, ends, material.side, width + 1.5);
      line(c, ends, material.top, width);
      c.lineCap = cap;
    }
    function cap(c, x, y, w, h, z, depth, a, material) {
      plate(
        c,
        chamfer(w, h, Math.min(w, h) * 0.2, x, y),
        z,
        depth,
        a,
        material,
      );
    }
    function canister(c, x, y, r, z, height, a, material) {
      plate(c, disc(r, x, y), z, height, a, material);
      plate(c, disc(r * 0.76, x, y), z + height, 1, a, dark);
    }
    // Pilot art uses connected cast shells rather than a stack of cuboids.
    // Shared outlines are independent of pose; animated poses keep no raster atlas.
    const contours = new Map(),
      pilotMetal = { top: "#b1a28b", front: "#887863", side: "#524b46", edge: "#dfc9a6" },
      // Ceramic has one continuous satin outline. Avoid a second bright line
      // on every boot, clamp and tiny panel of the same connected shell.
      fieldArmor = { top: "#9ebcb4", front: "#769b95", side: "#4d6b6a", edge: "#dae9df", rim: false },
      pilotCeramic = { ...ceramic, rim: false },
      ceramicReceiver = { ...pilotCeramic, front: "#30464b", side: "#1a3038" },
      fieldReceiver = { ...fieldArmor, front: "#30464b", side: "#1a3038" };
    function rounded(w, h, r, x = 0, y = 0) {
      r = Math.max(.1, Math.min(r, w / 2, h / 2));
      const key = [w,h,r].join(":");
      let shape = contours.get(key);
      if (!shape) {
      shape = [];
      for (const [cx,cy,start] of [[w/2-r,h/2-r,0],[-w/2+r,h/2-r,Math.PI/2],
        [-w/2+r,-h/2+r,Math.PI],[w/2-r,-h/2+r,Math.PI*1.5]])
        for (let i=0;i<=3;i++) {
          const t = start + i * Math.PI / 6;
          shape.push([cx+Math.cos(t)*r,cy+Math.sin(t)*r]);
        }
      if (contours.size >= 96) contours.delete(contours.keys().next().value);
      contours.set(key,shape);
      }
      return x || y ? shape.map(([xx,yy]) => [xx+x,yy+y]) : shape;
    }
    function cast(c, x, y, w, h, r, z, depth, a, material, bevel = 1.2) {
      // Boots, clamps and small access covers are machined parts. The larger
      // receiver and armour shells keep their continuous rounded silhouette.
      if(Math.min(w,h)<10)return cap(c,x,y,w,h,z,depth,a,material);
      // Tiny fasteners and graphite underframes have a satin rim rather than
      // another machined bevel; the large armour shells carry the form.
      bevel = Math.min(w,h)<10 || material===dark ? 0 : Math.min(bevel,depth*.6,w*.12,h*.12);
      // Batch adjacent faces by material. Repeated shells share exact vector
      // paths independently of their position; moving joints allocate no atlas.
      const key=plates?["cast",w,h,r,z,depth,a,bevel].join(":"):null,
        previous=plates?.get(key), origin=point(x,y,0,a);
      let geometry=previous&&previous!==1?previous:null;
      if(previous){plates.delete(key);plates.set(key,previous);}
      else if(plates){plates.set(key,1);if(plates.size>geometryLimit)plates.delete(plates.keys().next().value);}
      if(!geometry) {
        const shape=rounded(w,h,r), inset=rounded(w-bevel*2,h-bevel*2,Math.max(.1,r-bevel)),
          co=Math.cos(a),si=Math.sin(a),
          base=shape.map(([xx,yy])=>[xx*co-yy*si,xx*si+yy*co-z]),
          low=base.map(([xx,yy])=>[xx,yy-depth+bevel]),
          high=inset.map(([xx,yy])=>[xx*co-yy*si,xx*si+yy*co-z-depth]),
          groups=[[],[],[]];
        for(let i=0;i<low.length;i++) {
          const j=(i+1)%low.length,front=low[j][0]<low[i][0];
          if(front)groups[base[j][1]<base[i][1]?0:1].push([base[i],base[j],low[j],low[i]]);
          if(bevel)groups[front?0:2].push([low[i],low[j],high[j],high[i]]);
        }
        geometry={groups,top:high};
        if(previous===1) {
          geometry={paths:groups.map(faces=>{
            const path=new Path2D();
            for(const face of faces){path.moveTo(...face[0]);for(let i=1;i<face.length;i++)path.lineTo(...face[i]);path.closePath();}
            return path;
          }),top:platePath(high)};
          plates.set(key,geometry);
        }
      } else geometryHits++;
      c.save();c.translate(origin[0],origin[1]);
      const colors=[material.front,material.side,material.edge];
      for(const i of bevel?[2,0,1]:[0,1]) {
        c.fillStyle=colors[i];
        if(geometry.paths)c.fill(geometry.paths[i]);
        else {
          c.beginPath();
          for(const face of geometry.groups[i]){c.moveTo(...face[0]);for(let j=1;j<face.length;j++)c.lineTo(...face[j]);c.closePath();}
          c.fill();
        }
      }
      c.fillStyle=material.top;c.strokeStyle=material.edge+"85";c.lineWidth=.6;
      if(geometry.paths){c.fill(geometry.top);c.stroke(geometry.top);}
      else poly(c,geometry.top,material.top,material.edge+"85");
      c.restore();
    }
    function joint(c, v, r, a, material = pilotMetal) {
      const q=point(v[0],v[1],v[2],a);
      ellipse(c,q[0],q[1],r+1,r+1,dark.side);
      ellipse(c,q[0],q[1]-.4,r,r*.84,material.top,material.edge+"85");
    }
    function barrel(c, a, z, length, width, back, material, recoil = 0, y = 0) {
      slab(
        c,
        back + length / 2 - recoil,
        y,
        length,
        width,
        z,
        Math.max(3, width * 0.7),
        a,
        dark,
      );
      slab(
        c,
        back + length * 0.32 - recoil,
        y,
        length * 0.45,
        width + 2,
        z + 2,
        3,
        a,
        material,
      );
      slab(
        c,
        back + length - 2 - recoil,
        y,
        4,
        width + 3,
        z,
        Math.max(4, width * 0.8),
        a,
        material,
      );
      slab(
        c,
        back + length + 0.2 - recoil,
        y,
        1,
        width * 0.65,
        z + 1,
        Math.max(2, width * 0.45),
        a,
        dark,
      );
    }
    function lightStrip(c, coords, z, a, color, width = 1.8) {
      seam(c, coords, z, a, color, width);
    }
    function ground(p, x, y, a = p.angle) {
      if (!p.ground) return 0;
      const co = Math.cos(a),
        si = Math.sin(a);
      return Math.max(
        -7,
        Math.min(
          7,
          (x * co - y * si) * p.ground.x + (x * si + y * co) * p.ground.y,
        ),
      );
    }
    function feet(c, p, wide, stride, material, robotic = false) {
      for (const side of [-1, 1]) {
        const step = contact(
            p,
            side < 0 ? 0 : 0.5,
            robotic ? 0.7 : 0.62,
            robotic ? 2 : 3,
          ),
          direction = (p.direction ?? p.angle) - p.angle,
          x = step.x * Math.cos(direction),
          y = side * wide + step.x * Math.sin(direction),
          lift = step.lift + ground(p, x, y),
          knee = [
            x * 0.45 + stride * 0.45,
            side * wide * 0.85 + (y - side * wide) * 0.4,
            7.5 + lift * 0.4,
          ];
        slab(
          c,
          x + 2,
          y,
          robotic ? 11 : 9,
          robotic ? 6 : 5,
          lift,
          2.5,
          p.angle,
          dark,
        );
        bone(c, [x, y, 3 + lift], knee, 3.2, p.angle, dark);
        bone(
          c,
          knee,
          [0, side * (wide * 0.55), 13],
          robotic ? 3.5 : 4,
          p.angle,
          material,
        );
        slab(c, x - 1, y, 4, 4, 4 + lift, 3, p.angle, material);
      }
    }
    function legs(
      c,
      p,
      spread,
      length,
      z,
      material = dark,
      count = 4,
      gait = "crawl",
    ) {
      for (let i = 0; i < count; i++) {
        const side = i % 2 ? 1 : -1,
          front = i < 2 ? 1 : -1,
          offset = (gait === "trot" ? [0, 0.5, 0.5, 0] : [0, 0.5, 0.75, 0.25])[
            i % 4
          ],
          step = contact(
            p,
            offset,
            gait === "trot" ? 0.6 : 0.78,
            Math.min(2.8, z * 0.28),
          ),
          x = front * length + step.x,
          y = side * spread,
          footZ = step.lift + ground(p, x, y),
          knee = [
            front * length * 0.83 + step.x * 0.35,
            side * spread * 0.9,
            z * 0.52 + step.lift * 0.35,
          ];
        bone(
          c,
          [front * length * 0.48, side * spread * 0.38, z],
          knee,
          3,
          p.angle,
          material,
        );
        bone(c, knee, [x, y, 2 + footZ], 2.7, p.angle, dark);
        slab(c, x + 1, y, 7, 4, footZ, 2, p.angle, material);
      }
    }
    function track(c, p, length, width, material) {
      for (const side of [-1, 1]) {
        cap(c, 0, side * width, length, 9, 1, 6, p.angle, dark);
        slab(c, -1, side * width, length - 5, 7, 7, 3, p.angle, material);
        const pitch = (length - 10) / 5,
          travelled = side < 0 ? p.left : p.right,
          shift =
            (((travelled ?? (p.phase * 18) / TAU) % pitch) + pitch) % pitch;
        for (let i = 0; i < 5; i++)
          lightStrip(
            c,
            [
              [-length / 2 + 4 + i * pitch + shift, side * width - 3],
              [-length / 2 + 4 + i * pitch + shift, side * width + 3],
            ],
            10,
            p.angle,
            "#293b3d",
            1.8,
          );
      }
    }
    function flash(c, ctx, x, y, z, a, size = 1) {
      if (ctx.u.flash > 1e-6 && !ctx.ui.reduced && !ctx.ui.memory)
        ctx.muzzle(c, x, y, z, a, ctx.accent, ctx.u.flash, size);
    }
    function infantryFeet(c, p, hero, brace = 0) {
      const wide = (hero ? 5.5 : 5) + 2 * brace,
        direction = (p.direction ?? p.angle) - p.angle;
      for (const side of [-1, 1]) {
        const step = contact(p, side < 0 ? 0 : .5, .62, 3),
          x = step.x * Math.cos(direction) * (1 - brace * .3) + side * brace * 3,
          y = side * wide + step.x * Math.sin(direction),
          lift = step.lift + ground(p, x, y),
          knee = [x * .45 + 1.65, side * wide * .85 + (y - side * wide) * .4, 7.5 + lift * .4];
        cap(c, x + 2, y, 9.5, 6, lift, 2.5, p.angle, dark);
        bone(c, [x, y, 3 + lift], knee, 3.3, p.angle, hero ? pilotCeramic : fieldArmor);
        bone(c, knee, [0, side * wide * .55, 13], 4, p.angle, dark);
        cap(c, knee[0] + .5, knee[1], 4.8, 4.4, knee[2] - .5, 2.6, p.angle, hero ? pilotCeramic : fieldArmor);
      }
    }
    function medic(c, d) {
      const { u, p, aim: a } = d, pulse = u.flash > 0 && !d.ui.memory,
        tip = pulse ? 15 : 5, lampColor = "#8ed9df";
      infantryFeet(c, p, false);
      c.save(); c.translate(0, -Math.abs(Math.sin(p.phase)) * p.move * .35);
      cast(c, 0, 0, 14, 14, 3.5, 12, 10, a, ceramic);
      cast(c, -8, -1, 8, 14, 2, 13, 19, a, enamel);
      cap(c, -8, -1, 8, 13, 32, 2, a, ceramic);
      seam(c,[[-10.5,-1],[-5.5,-1]],34.3,a,enamel.top,1.8);
      seam(c,[[-8,-4],[-8,2]],34.3,a,enamel.top,1.8);
      cast(c, 2, 0, 11, 10, 3, 23, 8, a, ceramic);
      cap(c, 7, 0, 2.2, 8, 26, 3, a, dark);
      lightStrip(c, [[8, -2.5], [8, 2.5]], 27.8, a, lampColor, 1);
      bone(c, [0, -6, 20], [3, -8, 13], 3.5, a, alloy);
      bone(c, [0, 6, 21], [2, 10, 13], 4, a, dark);
      bone(c, [2, 10, 13], [tip, 8, 19], 3, a, alloy);
      cap(c, tip, 8, 6, 4, 18, 3, a, ceramic);
      for (const side of [-1, 1]) bone(c, [tip + 2, 8, 19], [tip + 5, 8 + side * 2, 20], 1.2, a, alloy);
      if (pulse) lamp(c, tip + 4, 8, 20, a, 1.5, lampColor);
      c.restore();
    }
    function shieldOutline(x, y) {
      return [[-3,-17],[-1,-20],[2,-19],[5,-10],[6,0],[5,10],[2,19],[-1,20],[-3,17]].map(([dx,dy]) => [x+dx,y+dy]);
    }
    function handShield(c, { a, x, y, z }, pulse) {
      bone(c, [0,-6,20], [x,y-3,17], 4, a, alloy);
      plate(c, shieldOutline(x,y), z, 24, a, enamel);
      cap(c, x+4, y, 3, 8, z+1, 24, a, ceramic);
      lightStrip(c, [[x+1,y-12],[x+3,y-8],[x+3,y-4]], z+24.5, a, pulse ? "#efffea" : "#9cd4bd", 1.5);
    }
    function shield(c, d) {
      const { u, p } = d, face = u.guard?.angle ?? d.aim, gun = d.aim,
        pose = shieldPose(u, d.ui.reduced), behind = pose.x * Math.sin(pose.a) + pose.y * Math.cos(pose.a) < 0,
        recoil = d.recoil * .5, mount = E.MOUNTS.shield;
      infantryFeet(c, p, false, pose.lift);
      if (behind) handShield(c, pose, u.guard?.pulse);
      cast(c, -1, 0, 18, 17, 4, 12, 11, face, fieldArmor);
      cap(c, -8, 0, 5, 11, 13, 7, face, dark);
      cast(c, -1, 0, 11, 11, 3, 23, 8, face, ceramic);
      lightStrip(c, [[5,-3],[5,3]], 28, face, "#9cd4bd", 1);
      bone(c, [0,6,21], [5,10,14], 4, gun, alloy);
      bone(c, [5,10,14], [12-recoil,3,mount-1], 3, gun, dark);
      cap(c, 15-recoil, 2, 13, 5, mount-3, 5, gun, fieldArmor);
      slab(c, 22-recoil, 0, 6, 4, mount-1.5, 3, gun, dark);
      flash(c, d, 25-recoil, 0, mount, gun, .6);
      if (!behind) handShield(c, pose, u.guard?.pulse);
    }
    function grenadier(c, d) {
      const { u, aim: a } = d, pose = launcherPose(E, d.s, u);
      const r = d.recoil * .55, rear = pose.rear - r, tip = E.GRENADE.muzzle - r;
      infantryFeet(c, d.p, false, pose.brace);
      cast(c,-1,0,16,15,3,12,10,a,fieldArmor);
      cap(c,-8,0,7,18,14,12,a,alloy);
      for (const side of [-1,1]) cap(c,-8,side*5,8,4,24,3,a,ceramic);
      cast(c,1,0,11,11,3,23,8,a,fieldArmor);
      lightStrip(c,[[6,-3],[6,3]],27,a,"#a4d6ba",1.1);
      for (const side of [-1,1]) {
        const hand = side < 0 ? rear-2-pose.open*3 : rear+4;
        bone(c,[0,side*6,21],[5,side*9,15],3.8,a,alloy);
        bone(c,[5,side*9,15],[hand,side*5,pose.breech],3.1,a,dark);
        bone(c,[rear,side*4,pose.breech],[tip,side*4,pose.muzzle],4.1,a,fieldArmor);
      }
      cap(c,rear-2,-pose.open*4,8,10,pose.breech-3,5,a,alloy);
      cap(c,tip-1,0,3,11,pose.muzzle-2,3,a,ceramic);
      flash(c,d,tip,0,pose.muzzle,a,.65);
    }
    function infantryRifle(c, a, recoil, material, mount) {
      // Keep X=31, Y=5 and the actual bore height of each infantry weapon.
      c.save(); c.translate(0, E.MOUNTS.hero - mount);
      cap(c, 17 - recoil, 5, 18, 5.8, 15.5, 6.3, a, material===pilotCeramic?ceramicReceiver:fieldReceiver);
      slab(c, 26.5 - recoil, 5, 6, 3, 18, 3, a, dark);
      cap(c, 29 - recoil, 5, 4, 5, 17, 5, a, material);
      slab(c, 31.05 - recoil, 5, .3, 2.9, 18.2, 2.6, a, dark);
      slab(c, 14 - recoil, 5, 4.5, 4, 12, 4, a, dark);
      slab(c, 16 - recoil, 5, 4.5, 3.5, 21.5, 2, a, dark);
      lightStrip(c, [[18 - recoil, 7.9], [21 - recoil, 7.9]], 18.5, a, "#a4edd9", 1);
      c.restore();
    }
    function person(c, d, hero) {
      const { u, s, ui, p, aim, recoil, accent } = d,
        material = hero ? pilotCeramic : fieldArmor,
        mount = E.MOUNTS[u.kind] || 18,
        bob = Math.abs(Math.sin(p.phase)) * p.move * (hero ? .75 : .4),
        reload = hero && !ui.memory && s.reload > 0,
        channel = hero && !ui.memory && (s.terminal?.channeling || s.terminals?.some(t => t.channeling)),
        dash = hero && s.dashT > 0 && !ui.memory,
        lean = dash ? 2.5 : 0,
        hand = reload ? Math.sin(clamp(1 - s.reload / 1.1) * Math.PI) : 0;
      infantryFeet(c, dash ? { ...p, move: p.move * .25 } : p, hero);
      // Bob the rigid armour as a whole. Its exact local vector paths can be
      // shared even while walking; the gun and both grips keep their real height.
      c.save(); c.translate(0, -bob);
      cap(c, -1, 0, 12, 12, 10, 5, p.angle, dark);
      // One shaped breastplate connects the neck, waist and shoulder sockets.
      cast(c, -.5, 0, hero ? 15 : 14, hero ? 15 : 14, 4.6, 14,
        hero ? 9.5 : 8.2, aim, material, 1.2);
      cap(c, -8 - lean, 0, 6.5, hero ? 13 : 11, 14, hero ? 14 : 12, aim, enamel);
      if(hero)bone(c,[-9,-4,26],[-11.8,-4,38],1.2,aim,alloy);
      cap(c, -8 - lean, 0, 5.5, 9, hero ? 27 : 25, 2, aim, material);
      lightStrip(c, [[-11 - lean, -3], [-11 - lean, 3]], 21, aim, accent, hero ? 1.8 : 1.3);
      for (const side of [-1, 1]) {
        const command=hero&&side<0;
        cap(c,-.5,side*7.5,command?11:8,command?7.3:5.8,19,command?7:5,aim,command?enamel:material);
        const elbow = [5, side * 8, 16.5],
          grip = side > 0 ? [11 - recoil, 5.5, 17.5 - bob] :
            channel ? [14, -5, 28 - bob] : [21 - hand * 12 - recoil, 3 - hand * 6, 18 - hand * 5 - bob];
        bone(c, [0, side * 6.5, 21], elbow, 3.8, aim, dark);
        bone(c, elbow, grip, 3.2, aim, material);
      }
      c.restore();
      if (channel) {
        cap(c, 9, 6, 12, 4, 15, 3, aim, dark);
        lamp(c, 14, -5, 28, aim, 1.2, accent);
      } else {
        infantryRifle(c, aim, recoil, material, mount);
        if (reload) cap(c, 9, 1 - hand * 6, 4, 3, 12 - hand * 3, 4, aim, material);
        flash(c, d, 31 - recoil, 5, mount, aim, .6);
      }
      // The hero's pearl helmet and taller pack remain distinct at game scale.
      c.save(); c.translate(0, -bob);
      cast(c, 1 + lean, 0, hero ? 12 : 10.5, hero ? 10 : 9.5, 3.4,
        25, hero ? 9 : 7, aim, hero ? pilotCeramic : dark, 1.2);
      cap(c, 5.4 + lean, 0, 3.4, 7, 25.5, 3, aim, material);
      lightStrip(c, [[6.6 + lean, -3], [6.6 + lean, 3]], hero ? 31 : 29, aim, accent, 1.6);
      if(hero)seam(c,[[-2+lean,-2],[1+lean,0],[-2+lean,2]],34.2,aim,enamel.top,1.4);
      c.restore();
      if (dash && !ui.reduced)
        for (const side of [-1, 1]) lightStrip(c, [[-11, side * 6], [-25, side * 6]], 13, p.angle, "#a4edd94d", 1.4);
    }
    function robot(c, d) {
      const { u, p, aim, accent, recoil } = d,
        heavy = u.kind === "warden",
        r = heavy ? 14 : 9,
        bob = Math.abs(Math.sin(p.phase)) * p.move * 0.4;
      feet(c, p, heavy ? 7.5 : 6, heavy ? 2.5 : 4, enemy, true);
      cap(
        c,
        -2,
        0,
        heavy ? 19 : 12,
        heavy ? 22 : 13,
        11 + bob,
        heavy ? 16 : 11,
        aim,
        heavy ? dark : enemy,
      );
      if (heavy) {
        plate(
          c,
          [
            [0, -11],
            [8, -9],
            [11, -4],
            [11, 7],
            [4, 11],
            [-2, 7],
          ],
          16,
          11,
          aim,
          enemy,
        );
        for (const side of [-1, 1]) {
          slab(c, -1, side * 12, 12, 8, 20 + bob, 7, aim, enemy);
          slab(c, -2, side * 12, 8, 6, 27 + bob, 2, aim, copper);
        }
      } else {
        slab(c, -3, -8, 7, 4, 16, 7, aim, dark);
        slab(c, -1, 8, 7, 5, 16, 5, aim, enemy);
      }
      cap(
        c,
        2,
        0,
        heavy ? 14 : 15,
        heavy ? 10 : 9,
        heavy ? 29 : 24,
        heavy ? 7 : 8,
        aim,
        heavy ? enemy : dark,
      );
      lightStrip(
        c,
        [
          [8, -3],
          [8, 3],
        ],
        heavy ? 33 : 29,
        aim,
        accent,
        1.8,
      );
      bone(c, [0, r - 1, 19], [10, r - 2, 18], 4, aim, dark);
      barrel(
        c,
        aim,
        18,
        heavy ? 23 : 21,
        heavy ? 5 : 3.8,
        6,
        heavy ? copper : enemy,
        recoil,
        r - 2,
      );
      flash(
        c,
        d,
        heavy ? 30 - recoil : 28 - recoil,
        r - 2,
        20,
        aim,
        heavy ? 0.8 : 0.55,
      );
      if (u.flash > 0 && heavy)
        lightStrip(
          c,
          [
            [-6, -7],
            [-6, 7],
          ],
          27,
          aim,
          "#efae8c",
          1.6,
        );
    }
    function runner(c, d) {
      const {p,aim,preparing,progress,recoil,accent}=d,
        a=preparing?aim:p.angle, coil=preparing?progress:0,
        strike=recoil*.65, bodyZ=6.8-coil*1.7,
        gait=preparing?{...p,move:0,settle:0}:p;
      // One articulated lower frame carries all four limbs. Contact remains
      // distance based, including the original planted-foot and ramp correction.
      for (const side of [-1,1]) for (const front of [-1,1]) {
        const step=contact(gait,side*front>0?0:.5,.58,2.6),
          hip=[front>0?4:-6,side*4.5,bodyZ+1],
          knee=[front>0?7-step.x*.2:-10-step.x*.2,side*8,4.5+step.lift*.3],
          x=front>0?10+step.x-coil:-11+step.x-coil*2,
          y=side*(front>0?10:9), footZ=1+step.lift+ground(p,x,y,a);
        bone(c,hip,knee,4.2,a,dark);
        bone(c,[hip[0]+.5,hip[1],hip[2]+.5],knee,2.8,a,pilotMetal);
        bone(c,knee,[x,y,footZ+1],2.8,a,dark);
        cast(c,x+1,y,8,4.7,1.7,footZ-.5,1.8,a,pilotMetal,.5);
        joint(c,knee,1.5,a,pilotMetal);
      }
      cast(c,-1.2,0,25,15,5.8,bodyZ,4.1,a,dark,1.3);
      // The rear carapace and tapered prow share one spine and common shoulder.
      cast(c,-3.8,0,19,12.8,4.5,bodyZ+3.6,3.8,a,pilotMetal,1.5);
      plate(c,[[1,-5.4],[7,-4.2],[11.8,-1.8],[12.5,0],[11.8,1.8],[7,4.2],[1,5.4]],
        bodyZ+3.9,2.8,a,pilotMetal);
      cast(c,-4,0,10,3.1,1.1,bodyZ+7.4,.8,a,dark,.2);
      for(const x of [-7,-3])
        seam(c,[[x,-4.3],[x+1.2,-1.8]],bodyZ+7.6,a,"#736e60",.8);
      for(const side of [-1,1]) {
        joint(c,[3.5,side*5.9,bodyZ+3],1.5,a,pilotMetal);
        const jawX=12+strike-coil*1.8, spread=4.8-coil*1.4;
        bone(c,[8,side*3.8,bodyZ+2],[jawX,side*spread,bodyZ-.6],3.1,a,dark);
        plate(c,[[jawX-1.5,side*(spread+1.2)],[jawX+3.3,side*(spread+.5)],
          [jawX+5.1,side*1.25],[jawX+2,side*1.5],[jawX-.7,side*(spread-1)]],
          bodyZ-1.2,1.8,a,pilotMetal);
      }
      // One dark optical slit, with a restrained amber lock signal.
      cast(c,10.2-coil,0,3.4,6.5,1.5,bodyZ+3.1,2,a,dark,.4);
      lightStrip(c,[[11.9-coil,-1.7],[11.9-coil,1.7]],bodyZ+5.4,a,
        preparing?"#f7c592":accent,preparing?1.2+coil*.35:1.2);
    }
    function scout(c, d) {
      const { p, t, accent, ui } = d,
        sensor = p.angle + (ui.memory || ui.reduced ? 0 : Math.sin(t * .75) * .16);
      for (const side of [-1, 1]) for (const front of [-1, 1]) {
        const step = contact(p, side * front > 0 ? 0 : .5, .6, 2.5),
          x = front * 8 + step.x, y = side * 9.5,
          lift = step.lift + ground(p, x, y),
          knee = [front * 7 + step.x * .35, side * 7.5, 5.5 + step.lift * .3];
        bone(c, [front * 4, side * 4, 8], knee, 3.5, p.angle, dark);
        bone(c, knee, [x, y, 2 + lift], 3, p.angle, fieldArmor);
        cap(c, x + 1, y, 8, 5.8, lift, 2.8, p.angle, pilotCeramic);
      }
      plate(c, [[-12,-6],[-6,-9],[5,-8],[14,-1],[14,1],[5,8],[-6,9],[-12,6]], 5.5, 5, p.angle, fieldArmor);
      cast(c, -1.5, 0, 21, 16, 4.5, 10.5, 3.5, p.angle, pilotCeramic, .9);
      lightStrip(c, [[12.5,-2.5],[12.5,2.5]], 10, p.angle, accent, 1.6);
      plate(c, disc(4,-4,0), 14, 2, p.angle, dark);
      bone(c, [-4,0,15], [-4,0,28], 3.2, p.angle, dark);
      seam(c, [[-3.8,0],[-3.8,0]], 23, p.angle, "#72978b", 1.3);
      // Only the sensor head scans: its bearing rotates around the mast joint.
      const anchor = point(-4,0,0,p.angle);
      c.save(); c.translate(anchor[0],anchor[1]);
      cap(c, 0, 0, 14, 10.5, 27, 4, sensor, enamel);
      cap(c, -1.6, 0, 11.5, 9, 30, 4, sensor, pilotCeramic);
      lamp(c,6.6,-2.6,31.5,sensor,2.1,accent);lamp(c,7,2.3,31.5,sensor,1.3,accent);
      c.restore();
    }
    function drone(c, d) {
      const { u, p, accent, ui, t } = d,
        service = d.activity,
        building = !ui.memory && service?.arrived,
        mining = !ui.memory && u.work === "gather" && p.move < .05,
        working = building || mining,
        a = building ? Math.atan2(service.contact.y-u.y,service.contact.x-u.x) : p.angle;
      // Four suspended drive pods carry the common receiver frame.
      for (const side of [-1,1]) for (const front of [-1,1]) {
        const step = contact(p, side*front>0 ? 0 : .5, .78, 1.8),
          x = front*7+step.x, y=side*8,
          lift=step.lift+ground(p,x,y),
          knee=[front*6+step.x*.35,side*6.5,4.5+step.lift*.3];
        bone(c,[front*4,side*4,6],knee,3,p.angle,dark);
        bone(c,knee,[x,y,2+lift],2.7,p.angle,fieldArmor);
        cap(c,x+1,y,7.5,5.5,lift,2.5,p.angle,pilotCeramic);
      }
      cast(c,0,0,22,18,5.5,4,4,a,dark,.9);
      cast(c,-.5,0,21,17,4.8,7,5,a,pilotCeramic,1.1);
      cap(c,-1.5,0,10.5,11,12,1,a,dark);
      for(let i=0;i<Math.min(4,u.cargo||0);i++)
        cap(c,-3.5+(i%2)*4,-2.2+Math.floor(i/2)*4.4,3,3.2,13,2.5,a,u.cargoType === "matter" ? {top:"#b4a1cb",side:"#746983",front:"#635a72",edge:"#d5c3ed"} : copper);
      // The glazing is translucent, so each actual cargo chunk stays visible.
      poly(c,[[-6.3,-4.8],[3.3,-4.8],[3.3,4.8],[-6.3,4.8]].map(([x,y])=>point(x,y,15.7,a)),"#beded318","#b4d0bf90");
      lightStrip(c,[[9.6,-2],[9.6,2]],10,a,accent,1.7);
      for(const side of [-1,1]) {
        const reach=building?Math.max(15,E.dist(u,service.contact)):15,
          sweep=building&&service.active&&!ui.reduced?Math.sin(t*4.5+u.id)*2:0,
          height=building?9+sweep:7,
          elbow=building?Math.min(22,reach*.6):working?11:10,
          endX=working?reach:13, endY=side*(building?1.2:working?3:6),
          endZ=working?height:5,
          elbowY=side*(working?4:7), elbowZ=working?13:7;
        bone(c,[7,side*5,8],[elbow,elbowY,elbowZ],3,a,pilotCeramic);
        bone(c,[elbow,elbowY,elbowZ],[endX,endY,endZ],2,a,dark);
        const aperture=working?.8:1.5;
        for(const finger of [-1,1])
          seam(c,[[endX,endY],[endX+2,endY+finger*aperture],[endX+3.2,endY+finger*.65]],endZ,a,"#425b5b",1.5);
      }
      if(working) {
        const extension=ui.reduced?1:.6+.4*Math.sin(t*12);
        if(building) {
          const reach=Math.max(15,E.dist(u,service.contact)),
            height=9+(service.active&&!ui.reduced?Math.sin(t*4.5+u.id)*2:0);
          lamp(c,reach,0,height,a,1.4,service.waiting?"#c7a777":service.kind==="repair"?"#99e6e2":"#e9d1a1");
          if(service.active)welding(c,point(reach,0,height,a),t,u.id,ui.reduced,service.kind==="repair");
        } else lamp(c,15,0,7,a,extension,accent);
      }
    }
    // Sparks are bounded deterministic strokes, never accumulating particles.
    function welding(c, origin, time, seed, reduced, repair) {
      const color = repair ? "#a7e8e0" : "#f0cb8d";
      ellipse(c, origin[0], origin[1], reduced ? 1.5 : 2.1, 1.1, "#f8f2d7");
      if (reduced) return;
      for (let i = 0; i < 5; i++) {
        const age = (time * 2.6 + seed * 0.37 + i * 0.19) % 1,
          a = seed + i * 2.4, radius = age * (6 + (i % 3) * 3),
          x = origin[0] + Math.cos(a) * radius,
          y = origin[1] + Math.sin(a) * radius * 0.5 - Math.sin(age * Math.PI) * 7;
        c.save();
        c.globalAlpha *= (1 - age) * 0.9;
        line(c, [[x, y], [x + Math.cos(a) * 2.4, y + 1.4]], color, 1);
        c.restore();
      }
    }
    function maintenance(c, d, frame) {
      const crew = d.crew.filter((v) => v.kind === "repair" && v.arrived);
      if (!crew.length) return;
      const active = crew.some((v) => v.active),
        a = frame?.a || 0,
        w = frame?.w || E.C[d.u.kind].r * 1.9,
        h = frame?.h || E.C[d.u.kind].r * 1.6,
        color = active ? "#99e6e2" : "#c9ad7e",
        pulse = d.ui.reduced || !active ? 0.5 : (d.t * 0.75 + d.u.id * 0.17) % 1;
      // Two temporary service clamps make work legible when the probe is behind the building.
      for (const side of [-1, 1]) {
        const x = side * w * 0.32, y = h * 0.37;
        cap(c, x, y, 9, 8, 1, 5, a, dark);
        bone(c, [x, y, 5], [x, y - 5, 17], 1.7, a, alloy);
        lamp(c, x, y - 5, 18, a, 1.3, color);
        lightStrip(c, [[x - 5, y + 2], [x + 5, y + 2]], 6, a, color, 1.3);
      }
      lightStrip(c, [[-w * 0.25, h * 0.37], [w * 0.25, h * 0.37]],
        2, a, "#213f40", 2);
      const x = -w * 0.25 + w * 0.5 * pulse;
      lightStrip(c, [[x - 4, h * 0.37], [x + 4, h * 0.37]], 2, a, color, 1.4);
    }
    function constructionRig(c, d, w, h, a, progress, front = false) {
      const working = d.crew.some((v) => v.active) || (!d.u.construction && d.u.build > 0),
        time = !d.ui.reduced && working ? d.t : 0,
        top = 45, left = -w / 2 + 8, right = w / 2 - 8,
        back = -h / 2 + 10, near = h / 2 - 10,
        ends = front === "carriage" ? [] : front ? [near] : [back],
        material = { ...alloy, top: "#85998c", edge: "#c8c5a1" };
      for (const y of ends) {
        for (const x of [left, right]) {
          slab(c, x, y, 9, 9, 0, 3, a, dark);
          slab(c, x, y, 3, 3, 3, top, a, material);
          for (const z of [14, 28, 42])
            bone(c, [x, y - 3, z], [x, y + 3, z], 1.3, a, copper);
        }
        bone(c, [left, y, top], [right, y, top], 2.3, a, material);
        if (!front)
          for (const side of [left, right])
            bone(c, [side, back, top], [side, near, top], 2, a, alloy);
        for (const side of [-1, 1]) {
          const x = side < 0 ? left : right;
          bone(c, [x, y, 6], [x - side * 13, y, 23], 1.2, a, dark);
          lamp(c, x, y, 4, a, 1, working ? "#dec68e" : "#80775e");
        }
      }
      if (front === true) return;
      if (front === false) {
        c.save();
        c.globalAlpha *= 0.25;
        lightStrip(c, [[left + 5, back + 5], [right - 5, back + 5],
          [right - 5, near - 5], [left + 5, near - 5], [left + 5, back + 5]],
          31, a, "#97c9c1", 0.8);
        c.restore();
        return;
      }
      // A physical carriage carries a panel down to the layer being assembled.
      const cycle = (time * 0.42 + d.u.id * 0.13) % 1,
        slide = back + 8 + (near - back - 16) * (0.5 - Math.cos(cycle * TAU) * 0.5),
        carriage = Math.sin(cycle * TAU) * w * 0.23,
        layer = 5 + progress * 26,
        load = top - 3 - (top - layer - 3) * (0.5 - Math.cos(cycle * TAU * 2) * 0.5);
      bone(c, [left, slide, top + 1], [right, slide, top + 1], 3, a, alloy);
      cap(c, carriage, slide, 13, 10, top + 1, 4, a, copper);
      bone(c, [carriage, slide, top], [carriage, slide, load], 0.8, a, dark);
      if (working) {
        slab(c, carriage, slide, Math.min(26, w * 0.23), 9, load - 2, 2, a, ceramic);
        lamp(c, carriage, slide, load, a, 1.2, "#e6c795");
      }
    }
    function armoredWheels(c, p, broken = false) {
      for (const side of [-1, 1]) for (const axle of armoredAxles) {
        const y = side * 13, yaw = p.angle + (axle === 15 ? (p.turn || 0) * .45 : 0),
          phase = ((side < 0 ? p.left : p.right) || 0) / 6,
          face = Math.cos(yaw) >= 0 ? 1 : -1, hub = face * 3.4;
        c.save();
        c.translate(...point(axle, y, ground(p, axle, y), p.angle));
        const rim = (offset, r) => Array.from({length: 12}, (_, i) => {
          const t = i * TAU / 12;
          return point(Math.cos(t) * r, offset, 6 + Math.sin(t) * r, yaw);
        });
        const back = rim(-hub, 6), front = rim(hub, 6);
        poly(c, back, dark.side);
        for (let i = 0; i < 12; i++) {
          const j = (i + 1) % 12;
          poly(c, [back[i], back[j], front[j], front[i]], i < 6 ? dark.top : dark.side);
        }
        poly(c, front, dark.front);
        poly(c, rim(hub, 3.7), broken ? wreck.front : alloy.top);
        bone(c, [0,hub,6], [2.8*Math.cos(phase),hub,6+2.8*Math.sin(phase)], 1, yaw, broken ? dark : ceramic);
        c.restore();
      }
    }
    function armored(c,d) {
      const {p, aim, recoil, accent} = d, a = p.angle, z = E.MOUNTS.armored;
      armoredWheels(c,p);
      plate(c,armoredHull,6,6,a,pilotCeramic);
      cap(c,-14,0,11,18,12,3,a,enamel);
      for (const x of [-17,-14,-11]) lightStrip(c,[[x,-6],[x,6]],15.2,a,dark.front,1.4);
      plate(c,[[8,-9],[16,-6],[19,0],[16,6],[8,9]],12,2,a,dark);
      for (const side of [-1,1]) lightStrip(c,[[17,side*7],[21,side*4]],12.5,a,accent,1.5);
      plate(c,disc(7),13,3,aim,dark);
      cap(c,-1,0,17,13,16,6,aim,enamel);
      cap(c,-3,-5,8,4,21.5,2,aim,pilotCeramic);
      slab(c,18-recoil,0,24,3.2,z-1.6,3.2,aim,dark);
      cap(c,28-recoil,0,6,5,z-2.5,5,aim,alloy);
      flash(c,d,31-recoil,0,z,aim,.68);
    }
    function artilleryTracks(c,p,material) {
      for(const side of [-1,1]) {
        const y=side*14, lift=ground(p,0,y),
          travelled=side<0?p.left:p.right,
          pitch=5.8,shift=(((travelled??p.phase*18/TAU)%pitch)+pitch)%pitch;
        cap(c,0,y,39,9,1+lift,6,p.angle,dark);
        cap(c,-1,y,32,7,7+lift,3,p.angle,material);
        for(let i=0;i<5;i++) {
          const x=-15+i*pitch+shift;
          lightStrip(c,[[x,y-3.5],[x,y+3.5]],10.2+lift,p.angle,"#3b5150",1.2);
        }
      }
    }
    function artillery(c,d) {
      const {p,aim,recoil,accent}=d;
      artilleryTracks(c,p,pilotCeramic);
      cast(c,-1,0,33,26,6,6,7,p.angle,pilotCeramic,1.3);
      cap(c,-12,0,9,16,13,7,p.angle,dark);
      for(const side of [-1,1])cap(c,-12,side*5,7,4.5,20,2.5,p.angle,pilotCeramic);
      plate(c,disc(8),13,5,aim,dark);
      cast(c,0,0,23,19,5.5,17,7.5,aim,pilotCeramic,1.2);
      // The cradle, breech, barrel and collar share the authoritative bore.
      cap(c,8-recoil,0,14,12,22,7,aim,fieldArmor);
      cap(c,15-recoil,0,12,9,20,6,aim,pilotCeramic);
      slab(c,27-recoil,0,20,5.2,E.MOUNTS.artillery-2.6,5.2,aim,dark);
      cap(c,37.5-recoil,0,5,8,E.MOUNTS.artillery-3.8,7.6,aim,pilotCeramic);
      slab(c,40.05-recoil,0,.3,4,E.MOUNTS.artillery-2,4,aim,dark);
      lightStrip(c,[[-10,-5],[-10,5]],24,aim,accent,1.6);
      seam(c,[[-7,-5],[-5,-7],[0,-7]],24.8,aim,"#a2b8aa",.7);
      flash(c,d,40-recoil,0,E.MOUNTS.artillery,aim,1.1);
    }
    function launcherTube(c, a, shift = 0, z = E.MOUNTS.rocket, material = pilotMetal) {
      const back = -12 - shift,
        front = 25 - shift,
        y = -6.5,
        radius = 4.1,
        ring = (x, r) =>
          Array.from({ length: 8 }, (_, i) => {
            const phi = Math.PI / 8 + (i * TAU) / 8;
            return point(x, y + Math.cos(phi) * r, z + Math.sin(phi) * r, a);
          }),
        skin = (lo, hi, r, material) => {
          const rear = ring(lo, r),
            nose = ring(hi, r);
          for (let i = 0; i < 8; i++) {
            const j = (i + 1) % 8,
              phi = Math.PI / 8 + ((i + 0.5) * TAU) / 8;
            if (Math.cos(a) * Math.cos(phi) + Math.sin(phi) <= 0) continue;
            const fill =
              Math.sin(phi) > 0.45
                ? material.top
                : -Math.sin(a) * Math.cos(phi) < 0
                  ? material.front
                  : material.side;
            poly(c, [rear[i], nose[i], nose[j], rear[j]], fill);
          }
        };
      skin(back, front, radius, material);
      skin(back, back + 2.7, radius + 1, dark);
      skin(front - 2.6, front + 0.6, radius + 0.7, copper);
      // Mouth and exhaust are actual octagons in the YZ plane, so the tube
      // reads as a supported cylinder from every direction, including behind.
      if (Math.sin(a) > 0.015) {
        poly(c, ring(front + 0.6, radius + 0.7), copper.top);
        poly(c, ring(front + 0.65, radius * 0.76), "#0c1a21");
      } else if (Math.sin(a) < -0.015) {
        poly(c, ring(back, radius + 1), dark.top);
        poly(c, ring(back - 0.1, radius * 0.66), "#0c1a21");
        line(
          c,
          [
            point(back - 0.2, y - 2.1, z - 1.1, a),
            point(back - 0.2, y + 2.1, z + 1.1, a),
          ],
          "#747b6e",
          1.1,
        );
      }
      lightStrip(
        c,
        [
          [back + 6, y - 1],
          [front - 7, y - 1],
        ],
        z + radius,
        a,
        "#b9b29a",
        1,
      );
    }
    function rocket(c, d) {
      const {p,aim,preparing,progress,accent,recoil}=d,
        brace=preparing?clamp(progress*3):0,
        gait=preparing?{...p,move:0,settle:0}:p;
      for(const side of [-1,1]) {
        const step=contact(gait,side<0?0:.5,.72,1.8),
          x=step.x+side*brace*2.3, y=side*(6.5+brace),
          lift=step.lift+ground(p,x,y),
          knee=[2+step.x*.25+brace,side*6.1,7.5],
          ankle=[x,y,2.5+lift];
        cast(c,x+2,y,11.5,6.3,2,lift,2.7,p.angle,dark,.65);
        bone(c,[-2,side*4.5,13],knee,4.4,p.angle,pilotMetal);
        bone(c,knee,ankle,3.5,p.angle,pilotMetal);
        joint(c,knee,1.5,p.angle,pilotMetal);
      }
      cast(c,-2,0,14.5,15.5,5,10,5,p.angle,dark,1.5);
      cast(c,-.3,.2,16,17,5.2,14,10.3,aim,pilotMetal,1.8);
      seam(c,[[-4,-4],[1,-5],[4,-2]],24.3,aim,"#d6c7a8",.75);
      cast(c,-8,2,7.7,11.5,2.7,14,11,aim,dark,1.1);
      cast(c,-8,2,5.7,8.5,2,24,2.5,aim,pilotMetal,.7);
      lightStrip(c,[[-9,0],[-9,4]],27,aim,accent,1.1);
      // The load path is visible: shoulder trunnion, elbows and two grips.
      cast(c,-1,-7,12,8,2.5,16,4.5,aim,dark,.8);
      joint(c,[-2,-6.5,20],2.3,aim,pilotMetal);
      bone(c,[-1,-7,20],[-3,-10,16],4,aim,pilotMetal);
      bone(c,[-3,-10,16],[8,-7,20],2.8,aim,dark);
      bone(c,[0,7,21],[7,8,17],4,aim,pilotMetal);
      bone(c,[7,8,17],[11,-4,21],2.8,aim,dark);
      joint(c,[7,8,17],1.5,aim,pilotMetal);
      cast(c,10,-4,4.5,3.5,1.3,20,2.5,aim,pilotMetal,.5);
      launcherTube(c,aim,recoil*.3);
      // A distinct compact sensor faces along the real firing direction.
      cast(c,1,4.5,10.5,10,3,23,2,aim,dark,.5);
      cast(c,2,4.5,8.3,7.5,2.5,25,6.5,aim,pilotMetal,1.2);
      lightStrip(c,[[6,2.7],[6,6.3]],29,aim,accent,1.5);
      if(!d.ui.memory&&!preparing&&d.u.cool>E.C.rocket.rate*.5) {
        cast(c,-4,-10,9,2.3,.8,28,5,aim,pilotMetal,.7);
        cast(c,-4,-7,9,4,1.2,28,1,aim,dark,.25);
      }
      bone(c,[3,8,20],[9,8,24],2.5,aim,dark);
      cast(c,10,8,6.5,4.7,1.9,24,4,aim,dark,.6);
      lamp(c,13,8,27,aim,preparing?1.2+progress*.6:.85,preparing?"#f5c49d":accent);
      if(preparing)for(let i=0;i<3;i++)lamp(c,7+i*2.1,6,29,aim,.65,progress>i/3?"#f1c398":"#4a4d43");
      // All cosmetic recoil stays behind the authoritative muzzle position.
      flash(c,d,26-recoil*.3,-6.5,E.MOUNTS.rocket,aim,.7);
    }
    function flamer(c, d) {
      const { p, aim, preparing, firing, accent, recoil, progress } = d,
        brace = preparing ? progress : firing ? 1 : 0;
      legs(
        c,
        brace ? { ...p, move: 0, settle: 0 } : p,
        13 + brace * 1.3,
        10,
        8 - brace,
        enemy,
      );
      cap(c, -1, 0, 23, 20, 7, 8, p.angle, dark);
      for (const side of [-1, 1]) {
        canister(c, -5, side * 7, 4, 9, 13, p.angle, enemy);
        lightStrip(
          c,
          [
            [-7, side * 7],
            [-3, side * 7],
          ],
          23,
          p.angle,
          copper.edge,
          1.5,
        );
        bone(c, [-5, side * 11, 9], [-5, side * 11, 23], 1.5, p.angle, dark);
      }
      cap(c, 4, 0, 12, 13, 12, 6, aim, enemy);
      barrel(c, aim, 18, 15, 7, 4, copper, recoil);
      for (const side of [-1, 1])
        slab(c, 18, side * (4 + brace * 1.7), 7, 2, 16, 5, aim, dark);
      lamp(c, 15, 0, 21, aim, 2, preparing || firing ? "#f6be88" : "#5b4b3e");
      lamp(c, 5, -3, 19, aim, 1.1, accent);
    }
    function bomber(c, d) {
      const { p, aim, preparing, progress, accent } = d;
      legs(
        c,
        preparing ? { ...p, move: 0, settle: 0 } : p,
        10 + progress * 1.5,
        8,
        6 - progress,
        dark,
        4,
        "trot",
      );
      canister(c, 0, 0, 10, 5, 6, p.angle, enemy);
      canister(c, 0, 0, 7, 11, 4, p.angle, copper);
      for (let i = 0; i < 4; i++)
        slab(c, 7, 0, 3, 4, 12, 4, (i * TAU) / 4, dark);
      slab(c, 0, 0, 3, 3, 15, 6, aim, enemy);
      lightStrip(
        c,
        [
          [0, -3],
          [0, 3],
        ],
        22,
        aim,
        accent,
        2,
      );
      if (preparing)
        arc(
          c,
          0,
          -15,
          7 * (1 - progress * 0.3),
          -Math.PI / 2,
          -Math.PI / 2 + TAU * progress,
          "#f4bc94",
          1.6,
        );
    }
    function tank(c, d) {
      const { p, aim, recoil, accent, preparing } = d;
      track(c, p, 43, 16, enemy);
      plate(
        c,
        [
          [-23, -12],
          [10, -14],
          [24, -8],
          [26, 7],
          [12, 14],
          [-23, 12],
        ],
        6,
        9,
        p.angle,
        enemy,
      );
      plate(
        c,
        [
          [4, -12],
          [20, -8],
          [23, 7],
          [4, 12],
        ],
        15,
        4,
        p.angle,
        copper,
      );
      cap(c, -7, 0, 25, 21, 14, 9, aim, dark);
      cap(c, -8, 0, 20, 17, 23, 4, aim, enemy);
      slab(c, -17, 0, 6, 15, 17, 6, aim, enemy);
      barrel(c, aim, E.MOUNTS.tank, 28, 7, 1, copper, recoil);
      lightStrip(
        c,
        [
          [-13, -6],
          [-13, 6],
        ],
        28,
        aim,
        preparing ? accent : "#756f5d",
        1.8,
      );
      flash(c, d, 30 - recoil, 0, 30, aim, 1.1);
    }
    function mortar(c, d) {
      const { p, aim, preparing, recoil, accent } = d,
        deployed = p.move < 0.1 || preparing,
        height = deployed ? E.MOUNTS.mortar : 22;
      track(c, p, 34, 13, enemy);
      cap(c, -2, 0, 27, 22, 6, 7, p.angle, dark);
      if (deployed) legs(c, { ...p, move: 0, settle: 0 }, 21, 17, 11, enemy);
      slab(c, -6, 0, 12, 17, 13, 10, aim, enemy);
      bone(c, [-6, -6, 16], [2, -6, height], 5, aim, dark);
      bone(c, [-6, 6, 16], [2, 6, height], 5, aim, enemy);
      // The raised muzzle uses the same mount height as ballistic projectiles.
      barrel(c, aim, height, deployed ? 14 : 25, 9, -2, copper, recoil);
      cap(c, -8, 0, 12, 17, 14, 5, p.angle, enemy);
      lamp(c, -8, -5, 20, p.angle, 1.3, accent);
      if (preparing)
        lightStrip(
          c,
          [
            [-6, -5],
            [-6, 5],
          ],
          height - 4,
          aim,
          accent,
          2,
        );
      flash(
        c,
        d,
        deployed ? 13 - recoil : 24 - recoil,
        0,
        height + 3,
        aim,
        1.2,
      );
    }
    function extractor(c, d, frame) {
      const {u,s,ui,accent}=d, a=frame?.a||0,
        w=frame?.w||58, h=frame?.h||58,
        progress=frame?.progress??clamp(1-(u.build||0)/(s.campaign?E.development.items(s).outpost.time:6)),
        assembling=progress<1, stage=clamp((progress-.12)/.68),
        roof=clamp((progress-.42)/.43),
        z=4+19*stage, mainX=-w*.13, mainY=-h*.075,
        mw=w*.69, mh=h*.68, sideX=w*.34,
        portalY=mainY+mh*.5, portalW=w*.43,
        opening=Math.max(d.gate,d.delivery*.75),
        active=!ui.memory&&!assembling&&!!u.jobs?.length,
        running=active&&!ui.reduced?Math.sin(d.t*1.8)*.5+.5:.5,
        patients=d.patients||[];
      if(assembling)constructionRig(c,d,w,h,a,progress);
      cast(c,0,0,w-8,h-8,Math.min(w,h)*.115,0,4,a,dark,1.5);
      // A continuous service apron joins the shell and the real +Y exit.
      cast(c,-w*.08,h*.34,w*.55,h*.28,5,2,2,a,alloy,.6);
      if(progress>.12) {
        cast(c,mainX,mainY,mw,mh,mw*.19,4,z-3,a,alloy,Math.min(3,z*.16));
        cast(c,sideX,-h*.055,w*.24,h*.71,w*.09,4,Math.max(5,z+5),a,dark,2);
        // The gallery between the two masses is part of the common lower frame.
        cast(c,w*.22,-h*.1,w*.12,h*.55,3,6,9,a,dark,1);
        if(roof>0) {
          const roofZ=z+1.5+9*(1-roof), roofW=mw-4;
          cast(c,mainX,mainY,roofW,mh-4,mw*.185,roofZ,4,a,pilotCeramic,2);
          // Large functional seams replace surface noise and remain legible at play scale.
          seam(c,[[mainX-mw*.38,-h*.12],[mainX+mw*.27,-h*.12]],roofZ+4.2,a,"#a8b5aa",.8);
          seam(c,[[mainX-mw*.35,h*.06],[mainX+mw*.32,h*.06]],roofZ+4.2,a,"#a8b5aa",.7);
          const lidR=Math.max(3,w*.115), lidX=w*.02, lidY=-h*.17;
          plate(c,disc(lidR+1.6,lidX,lidY,16),roofZ+4,2,a,dark);
          plate(c,disc(lidR,lidX,lidY,16),roofZ+6,2.5,a,alloy);
          seam(c,[[lidX-lidR*.55,lidY-lidR*.5],[lidX+lidR*.35,lidY-lidR*.5]],roofZ+8.6,a,"#d6e5d7",.8);
          cast(c,sideX,-h*.055,w*.2,h*.66,w*.07,z+9,3,a,pilotCeramic,1.5);
          cast(c,sideX,-h*.055,w*.17,h*.61,w*.055,z+12,2,a,dark,.8);
          for(let i=0;i<4;i++)lightStrip(c,[[sideX-w*.045,h*.1+i*2.7],[sideX+w*.045,h*.1+i*2.7]],z+14.2,a,"#526862",1);
          cast(c,sideX,-h*.12,w*.105,h*.13,2,z+14,1,a,alloy,.4);
          // Short antenna and quiet status lights follow the approved side power unit.
          const mast=clamp((progress-.66)/.28);
          bone(c,[sideX,-h*.25,z+13],[sideX,-h*.25,z+13+mast*12],1.7,a,dark);
          lamp(c,sideX-w*.025,-h*.25,z+15,a,1.5,assembling?"#c6af82":accent);
          for(const side of [-1,1])lightStrip(c,[[sideX+side*w*.075,-h*.04],[sideX+side*w*.075,h*.07]],z+14.4,a,accent,1.2);
        }
        // Curved protected supply pipes physically connect the power unit to the receiver.
        bone(c,[w*.2,-h*.25,8],[w*.24,-h*.2,12],3.5,a,dark);
        bone(c,[w*.24,-h*.2,12],[w*.24,h*.12,12],3.5,a,dark);
        bone(c,[w*.24,h*.12,12],[w*.13,h*.2,8],3.5,a,alloy);
        // One broad portal is split into loading and patient lanes on a common apron.
        cast(c,mainX,portalY+1,portalW+8,7,2.2,3,z+2,a,alloy,1.3);
        slab(c,mainX,portalY+5,portalW,2,5,Math.max(1,z-3),a,dark);
        if(z>8) {
          const shutter=(z-5)*(1-opening);
          if(shutter>.1)slab(c,mainX,portalY+6,portalW-4,1.2,5+(z-5)*opening,shutter,a,dark);
          for(let i=0;i<3;i++)if((5+i*4)>5+(z-5)*opening)
            lightStrip(c,[[mainX-portalW*.4,portalY+6.2],[mainX+portalW*.4,portalY+6.2]],5+i*4,a,"#647c73",.85);
          cast(c,mainX,portalY+5,portalW+4,6,2,z+2,3,a,pilotCeramic,1);
          lightStrip(c,[[mainX-portalW*.3,portalY+8.1],[mainX+portalW*.3,portalY+8.1]],z+3.5,a,accent,1.5);
        }
        for(const side of [-1,1]) {
          cast(c,mainX+side*(portalW*.5+3),portalY+7,5,13,1.5,3,z+1,a,pilotCeramic,1);
          lightStrip(c,[[mainX+side*(portalW*.5+3),portalY+11],[mainX+side*(portalW*.5+3),portalY+11]],z*.52,a,accent,1.6);
        }
        cast(c,mainX,h*.37,portalW,h*.23,3,3,1.5,a,dark,.5);
        for(let i=0;i<3;i++)lightStrip(c,[[mainX-portalW*.36,h*.32+i*h*.047],[mainX+portalW*.36,h*.32+i*h*.047]],4.7,a,"#657c73",1);
        lightStrip(c,[[-w*.34,h*.46],[w*.34,h*.46]],4.6,a,assembling?"#c3ad83":accent,1.7);
        if(d.delivery) {
          const offset=d.delivery*h*.14;
          cast(c,mainX-h*.08,h*.36-offset,7,7,1.7,5,4,a,copper,.6);
        }
        if(active)lightStrip(c,[[sideX-w*.035,-h*.04],[sideX+w*.035,-h*.04]],z+15,a,"#9edfc5",1+running*.6);
        if(patients.some(v=>v.care.inside)) {
          const x=mainX+portalW*.31;
          lightStrip(c,[[x-2,h*.24],[x+2,h*.24]],z+6,a,accent,1.3);
          lightStrip(c,[[x,h*.24-2],[x,h*.24+2]],z+6,a,accent,1.3);
        }
      }
      if(assembling) {
        // The gantry lowers the assembled receiver roof onto the rising frame.
        constructionRig(c,d,w,h,a,progress,"carriage");
        constructionRig(c,d,w,h,a,progress,true);
      }
      if(u.defense&&!assembling)defense(c,d,E.MOUNTS.outpost);
    }
    function building(c, d, frame) {
      if (d.u.kind === "outpost") return extractor(c, d, frame);
      const { u, s, ui, aim, recoil, accent } = d,
        kind = u.kind,
        a = frame?.a || 0,
        w =
          frame?.w ||
          (kind === "foundry"
            ? 76
            : kind === "barracks"
              ? 62
              : kind === "arsenal"
                ? 60
                : 58),
        h =
          frame?.h ||
          (kind === "foundry"
            ? 59
            : kind === "barracks"
              ? 65
              : kind === "arsenal"
                ? 42
                : 58),
        progress =
          frame?.progress ??
          clamp(
            1 -
              (u.build || 0) /
                (kind === "outpost" && !s.campaign
                  ? 6
                  : (s.campaign ? E.development.items(s)[kind]?.time : 1) || 1),
          ),
        assembling = progress < 1,
        active = !ui.memory && !assembling && !!u.jobs?.length,
        job = active && u.jobs[0],
        jobProgress = job ? clamp(1 - job.remaining / job.duration) : 0,
        height = 10 + 20 * clamp((progress - 0.1) / 0.75),
        bw = w - 16,
        bh = h - 28,
        roof = assembling ? clamp((progress - 0.48) / 0.4) : 1;
      if (assembling) constructionRig(c, d, w, h, a, progress);
      slab(c, 0, 0, w - 8, h - 8, 0, 3, a, dark);
      slab(c, 0, h / 2 - 13, Math.min(46, w - 26), 17, 2, 2, a, alloy);
      lightStrip(
        c,
        [
          [-Math.min(25, w * 0.24), h / 2 - 7],
          [Math.min(25, w * 0.24), h / 2 - 7],
        ],
        4,
        a,
        assembling ? "#b7a17e" : accent,
        1.5,
      );
      if (progress > 0.14) {
        if (kind === "barracks") {
          cap(c, -w * 0.1, -8, bw * 0.78, bh, 3, height, a, alloy);
          if (roof)
            slab(c, -w * 0.1 - bw * 0.35 * (1 - roof), -8,
              bw * 0.7 * roof, bh - 7, height + 3, 3, a, ceramic);
          cap(c, w * 0.33, -8, w * 0.16, bh * 0.8, 3, 15, a, dark);
          if(roof){
            cap(c,-w*.1,-8,bw*.12,bh*.70,height+6,1,a,enamel);
            for(const side of [-1,1])for(const row of [-1,0,1]){
              const x=-w*.1+side*bw*.20,y=-8+row*bh*.25;
              cap(c,x,y,bw*.24*roof,bh*.2,height+6,4*roof,a,pilotCeramic);
            }
          }
        } else if (kind === "condenser") {
          plate(c,disc(w*.28,0,0,20),4,8,a,dark);
          plate(c,disc(w*.19,0,0,20),12,height*.5,a,fieldArmor);
          for(const side of [-1,1]){
            cap(c,side*w*.3,-h*.05,w*.15,h*.58,4,height*.85,a,alloy);
            if(roof)cap(c,side*w*.3,-h*.05,w*.16,h*.58,height*.85+4,4,a,ceramic);
            bone(c,[side*w*.3,-h*.23,height],[side*w*.17,-h*.12,height+10],2,a,dark);
          }
          if(roof){
            plate(c,disc(w*.18,0,0,20),height*.5+12,5,a,alloy);
            plate(c,disc(w*.13,0,0,20),height*.5+17,2,a,{top:"#b4a1cb",side:"#746983",front:"#635a72",edge:"#d5c3ed"});
            cap(c,0,-h*.15,w*.37,h*.08,height+8,4,a,ceramic);
          }
        } else if (kind === "logistics") {
          // Two sealed supply racks and a raised signal spine. Construction
          // shares the real scaffold/progress and repair effects of other buildings.
          for (const side of [-1, 1]) {
            cap(c, side * w * .23, 0, w * .3, h * .57, 3, height * .8, a, alloy);
            if (roof) slab(c, side * w * .23, -h * .04 * (1 - roof), w * .3 * roof,
              h * .58, height * .8 + 3, 3, a, ceramic);
            for (let y = -14; y <= 14; y += 14)
              seam(c, [[side * w * .23 - 8, y], [side * w * .23 + 8, y]], height * .8 + 7, a, "#71938a", 1.3);
            lightStrip(c, [[side * w * .23 - 7, h * .24], [side * w * .23 + 7, h * .24]],
              13, a, assembling ? "#b7a17e" : accent, 2);
          }
          slab(c, 0, -h * .22, 9, 10, 3, height + 8, a, dark);
          if (progress > .55) {
            const mast = 38 * clamp((progress - .55) / .4);
            bone(c, [0, -h * .22, 20], [0, -h * .22, 20 + mast], 2.3, a, alloy);
            slab(c, 0, -h * .22, 23, 5, 20 + mast, 4, a, ceramic);
            lamp(c, 0, -h * .22, 26 + mast, a, 1.6, assembling ? "#d9ba85" : accent);
          }
        } else if (kind === "foundry") {
          for (const side of [-1, 1]) {
            slab(
              c,
              side * bw * 0.38,
              -8,
              bw * 0.22,
              bh,
              3,
              height + 4,
              a,
              alloy,
            );
            if (roof) slab(
              c,
              side * bw * 0.38,
              -9 - (bh - 6) * (1 - roof) / 2,
              bw * 0.18,
              (bh - 6) * roof,
              height + 7,
              4,
              a,
              ceramic,
            );
          }
          slab(c, 0, -bh * 0.34, bw * 0.55, bh * 0.2, 3, height, a, alloy);
          slab(c, 0, -7, bw * 0.53, bh * 0.78, height + 3, 4, a, dark);
          for (const side of [-1, 1])
            slab(
              c,
              side * bw * (0.13 + d.gate * 0.16 + (active ? 0.055 : 0)),
              -7,
              bw * 0.23,
              bh * 0.7,
              height + 7 + d.gate * 2,
              3,
              a,
              ceramic,
            );
          if (active) {
            const shift =
              (ui.reduced ? 0.5 : 0.5 + Math.sin(jobProgress * TAU * 3) * 0.4) *
              bw *
              0.25;
            bone(
              c,
              [-bw * 0.32, -6, height + 9],
              [shift, -6, height + 12],
              3,
              a,
              dark,
            );
            bone(
              c,
              [shift, -6, height + 12],
              [shift, 3, height + 5],
              2,
              a,
              alloy,
            );
          }
        } else if (kind === "arsenal") {
          cap(c, 0, -5, bw, bh, 3, height - 3, a, alloy);
          if (roof) slab(c, -(bw - 6) * (1 - roof) / 2, -5,
            (bw - 6) * roof, bh - 4, height, 3, a, ceramic);
          for (let i = 0; i < 3; i++) {
            const x = (i - 1) * bw * 0.29;
            slab(c, x, -6, bw * 0.16, bh * 0.84, height + 3, 5, a, dark);
            lightStrip(
              c,
              [
                [x, -bh * 0.3],
                [x, bh * 0.1],
              ],
              height + 9,
              a,
              active && jobProgress > (i + 1) / 4 ? accent : "#6f8d80",
              1.8,
            );
          }
        }
        if (["barracks", "foundry"].includes(kind)) {
          const gate = kind === "foundry" ? bw * 0.52 : bw * 0.42,
            back = kind === "foundry" ? h * 0.21 : h * 0.24;
          slab(
            c,
            kind === "barracks" ? -w * 0.1 : 0,
            back,
            gate,
            3,
            4 + (height - 5) * d.gate,
            (height - 5) * (1 - d.gate),
            a,
            dark,
          );
          lightStrip(
            c,
            [
              [-gate * 0.43 + (kind === "barracks" ? -w * 0.1 : 0), back + 2],
              [gate * 0.43 + (kind === "barracks" ? -w * 0.1 : 0), back + 2],
            ],
            7,
            a,
            job?.remaining === 0 ? "#e7c797" : accent,
            2.3,
          );
          for (const side of [-1, 1])
            slab(
              c,
              (kind === "barracks" ? -w * 0.1 : 0) + side * gate * 0.5,
              back,
              3,
              6,
              3,
              height,
              a,
              alloy,
            );
        }
      }
      if (assembling) {
        constructionRig(c, d, w, h, a, progress, "carriage");
        constructionRig(c, d, w, h, a, progress, true);
        // Supply panels are fitted in stages instead of a complete roof popping in.
        for (let i = 0; i < 3; i++) {
          const fitted = clamp((progress - 0.5 - i * 0.12) / 0.12);
          if (fitted > 0)
            slab(c, -bw * 0.28 + i * bw * 0.28, -h * 0.31,
              bw * 0.21, 6, height + 6, fitted * 2, a, ceramic);
        }
      }
      if (u.defense && !assembling) defense(c, d, E.MOUNTS.outpost);
    }
    function bunker(c, d, frame) {
      const { u, s, ui, accent } = d, a = frame?.a || 0,
        w = frame?.w || 120, h = frame?.h || 120,
        progress = frame?.progress ?? 1, assembling = progress < 1,
        concrete = { top: "#a3b4ad", front: "#71867c", side: "#495c56", edge: "#ccd5c8" },
        height = 4 + 22 * clamp((progress - .12) / .5),
        crew = d.garrison;
      if (assembling) constructionRig(c, d, w, h, a, progress);
      cap(c, 0, 0, w - 8, h - 8, 0, 4, a, dark);
      // A low, chamfered concrete shell with four reinforced corner buttresses.
      if (progress > .12) {
        cap(c, 0, -2, w - 20, h - 28, 4, height, a, concrete);
        for (const side of [-1, 1]) {
          slab(c, side * (w / 2 - 15), -2, 9, h - 44, 4, height - 1, a, alloy);
          for (const y of [-h * .3, h * .3])
            cap(c, side * (w / 2 - 19), y, 19, 19, 3, height + 3, a, concrete);
        }
        // Recessed blast door: split leaves slide into the jambs on entry/exit.
        slab(c, 0, h / 2 - 17, 30, 4, 4, Math.min(20, height), a, dark);
        if (height > 15) for (const side of [-1, 1]) {
          slab(c, side * (7 + d.gate * 11), h / 2 - 14, 13, 3, 4, 18, a, alloy);
          lightStrip(c, [[side * 2, h / 2 - 12], [side * 2, h / 2 - 12]], 14, a, accent, 2);
        }
        slab(c, 0, h / 2 - 7, 34, 14, 1, 3, a, alloy);
        for (let i = -2; i <= 2; i++)
          lightStrip(c, [[i * 6 - 2, h / 2 - 11], [i * 6 + 2, h / 2 - 5]], 4.2, a, "#d7bd80", 1.8);
        if (height > 20) {
          for (const side of [-1, 1]) {
            slab(c, side * 31, h / 2 - 15, 18, 2, 17, 4, a, dark);
            slab(c, side * 31, h / 2 - 14, 20, 3, 21, 2, a, alloy);
          }
          slab(c, 0, h / 2 - 15, 34, 6, 23, 4, a, concrete);
        }
        // The armored roof is fitted as three separate growing panels.
        for (let i = 0; i < 3; i++) {
          const fitted = clamp((progress - .48 - i * .12) / .12);
          if (fitted) slab(c, (i - 1) * 26, -3 - (1 - fitted) * 33,
            25, 66 * fitted, height + 4, 4, a, concrete);
        }
      }
      if (progress > .75) {
        // Fixed numbered sockets keep occupancy legible even with the guns aimed away.
        for (let i = 0; i < 4; i++) {
          if (progress < .76 + i * .05) continue;
          const member = crew.find((v) => v.care.slot === i), inside = member?.care.inside,
            port = E.support.port(u, i), x = port.x - u.x, y = port.y - u.y,
            lampColor = inside ? accent : member ? "#e3bf79" : "#536c63";
          c.save(); c.translate(x, y);
          cap(c, 0, 0, 24, 24, 30, 3, a, dark);
          if (inside) {
            const aim = member.angle || 0;
            canister(c, 0, 0, 9, 33, 5, aim, alloy);
            cap(c, -2, 0, 13, 14, 38, 3, aim, ceramic);
            if (member.kind === "scout") {
              bone(c, [0, 0, 40], [0, 0, 50], 1.8, aim, dark);
              cap(c, 0, 0, 10, 4, 49, 2, aim, ceramic);
            } else {
              const recoil = ui.reduced ? 0 : gunRecoil(member.flash) * .68;
              barrel(c, aim, 42, 14, member.kind === "artillery" ? 5 : 3, 0, alloy, recoil);
              flash(c, { ...d, u: member }, 14 - recoil, 0, 42, aim, member.kind === "artillery" ? 1.1 : .65);
            }
          } else {
            cap(c, 0, 0, 20, 20, 33, 2, a, alloy);
            lightStrip(c, [[-6, -6], [6, 6]], 35.2, a, "#8ba398", 1);
          }
          lamp(c, 0, 11, 35, a, inside ? 2.4 : 1.7, lampColor);
          c.restore();
        }
        // A second bank on the entrance remains readable at normal play zoom.
        for (let i = 0; i < 4; i++) {
          const member = crew.find((v) => v.care.slot === i);
          lightStrip(c, [[-17 + i * 10, 42], [-11 + i * 10, 42]], 27, a,
            member?.care.inside ? accent : member ? "#e3bf79" : "#3a5049", 3);
        }
      }
      if (assembling) {
        constructionRig(c, d, w, h, a, progress, "carriage");
        constructionRig(c, d, w, h, a, progress, true);
      }
    }
    function defense(c, d, z) {
      const { aim, recoil, accent } = d;
      slab(c, 0, -3, 8, 9, 23, z - 31, 0, dark);
      cap(c, 0, -3, 20, 17, z - 8, 6, aim, dark);
      cap(c, 0, -3, 15, 12, z - 2, 5, aim, alloy);
      barrel(c, aim, z, 24, 4, 4, ceramic, recoil, -3);
      lamp(c, -5, -3, z + 5, aim, 1.2, accent);
      flash(c, d, 29 - recoil, -3, z + 2, aim, 0.7);
    }
    function base(c, d) {
      for (const side of [-1, 1]) {
        cap(c, -9, side * 27, 43, 14, 0, 5, 0, dark);
        cap(c, -12, side * 24, 28, 11, 5, 10, 0, alloy);
      }
      cap(c, -7, -2, 58, 45, 4, 12, 0, alloy);
      cap(c, -12, -5, 38, 33, 16, 17, 0, ceramic);
      cap(c, -12, -5, 29, 23, 33, 4, 0, dark);
      cap(c, -13, -5, 19, 14, 37, 5, 0, alloy);
      bone(c, [-17, -5, 40], [-17, -5, 60], 2, 0, dark);
      cap(c, -14, -5, 13, 5, 58, 3, 0, ceramic);
      lamp(c, -8, -5, 62, 0, 1.6, d.accent);
      for (const side of [-1, 1]) {
        slab(c, 17, side * 23, 20, 10, 4, 7, 0, dark);
        slab(c, 18, side * 23, 15, 8, 11, 3, 0, ceramic);
        lightStrip(
          c,
          [
            [13, side * 23],
            [23, side * 23],
          ],
          15,
          0,
          d.accent,
          1.4,
        );
      }
      slab(c, 14, 8, 21, 18, 4, 4, 0, dark);
      const reach = d.delivery * 7;
      bone(c, [21, -23, 14], [28 + reach, -15, 10], 3, 0, alloy);
      bone(c, [28 + reach, -15, 10], [22 + reach, -8, 5], 2.5, 0, ceramic);
      slab(c, 19, -13, 12, 2, 4, 6, 0, dark);
      // The service arm follows a real delivery; the south bay is a release door.
      slab(c, 20, 18, 13, 2.5, 5 + d.gate * 8, 9 * (1 - d.gate), 0, dark);
      lightStrip(
        c,
        [
          [5, 15],
          [22, 15],
        ],
        9,
        0,
        d.accent,
        1.5,
      );
      if (d.u.defense) defense(c, d, E.MOUNTS.base);
    }
    function turret(c, d) {
      const { aim, recoil, accent, preparing, progress } = d;
      for (let i = 0; i < 3; i++) {
        const a = (i * TAU) / 3;
        cap(c, 13, 0, 26, 9, 0, 4, a, dark);
        slab(c, 13, 0, 16, 7, 4, 5, a, enemy);
      }
      canister(c, 0, 0, 9, 6, 8, 0, dark);
      cap(c, -2, 0, 20, 19, 14, 7, aim, enemy);
      slab(c, -7, 0, 6, 15, 21, 3, aim, copper);
      for (const side of [-1, 1])
        slab(
          c,
          -1,
          side * (8.5 + (preparing ? progress : 0)),
          7,
          2,
          18,
          4,
          aim,
          dark,
        );
      for (const side of [-1, 1])
        barrel(c, aim, 24, 25, 4, 3, enemy, recoil, side * 5);
      lamp(c, 4, 0, 24, aim, 1.5, accent);
      flash(c, d, 29 - recoil, 5, 26, aim, 0.8);
    }
    function jammer(c, d) {
      for (let i = 0; i < 3; i++) {
        const a = (i * TAU) / 3;
        slab(c, 17, 0, 27, 12, 0, 5, a, dark);
        slab(c, 20, 0, 10, 9, 5, 19, a, enemy);
        const damaged = d.u.hp < E.C.jammer.hp * (0.3 + i * 0.2);
        bone(c, [20, -8, 24], [20, -8, 55], 3, a, damaged ? dark : copper);
        bone(c, [20, 8, 24], [20, 8, 55], 3, a, damaged ? dark : copper);
        bone(c, [20, -8, 55], [20, 8, 55], 3, a, damaged ? dark : copper);
        if (!damaged)
          lightStrip(
            c,
            [
              [20, -5],
              [20, 5],
            ],
            54,
            a,
            d.accent,
            1.2,
          );
      }
      cap(c, 0, 0, 22, 22, 5, 13, 0, enemy);
      cap(c, 0, 0, 12, 12, 18, 25, 0, dark);
      lamp(c, 0, 0, 44, 0, 2.3, d.accent);
    }
    function bastion(c, d) {
      const { u, aim, recoil, accent, preparing, progress } = d;
      cap(c, 0, 0, 83, 67, 0, 8, 0, dark);
      cap(c, -5, -3, 59, 45, 8, 20, 0, enemy);
      cap(c, -6, -3, 48, 36, 28, 6, 0, dark);
      if (u.sector === "south") {
        for (const side of [-1, 1])
          for (let i = 0; i < 2; i++)
            cap(c, -18 + i * 15, side * 25, 12, 12, 8, 10 + i * 3, 0, copper);
        bone(c, [-21, -8, 30], [-21, -8, 53], 2, 0, dark);
        slab(c, -20, -8, 10, 4, 50, 4, 0, enemy);
      } else {
        for (const side of [-1, 1]) {
          slab(c, -10, side * 25, 49, 7, 8, 18, 0, dark);
          lightStrip(
            c,
            [
              [-30, side * 25],
              [11, side * 25],
            ],
            27,
            0,
            copper.edge,
            1.8,
          );
          slab(c, -28, side * 25, 5, 8, 27, 13, 0, enemy);
        }
      }
      cap(c, 6, 0, 26, 25, 32, 10, aim, enemy);
      for (const side of [-1, 1])
        slab(
          c,
          0,
          side * (11 + (preparing ? progress * 2 : 0)),
          16,
          3,
          36,
          5,
          aim,
          dark,
        );
      for (const side of [-1, 1])
        barrel(c, aim, 44, 33, 5, 4, copper, recoil, side * 6);
      lamp(c, 9, 0, 44, aim, 2, accent);
      flash(c, d, 38 - recoil, 6, 46, aim, 1);
    }
    function citadel(c, d) {
      const { u, s, aim, recoil, accent } = d,
        shielded = s.fog ? !!u.shielded : E.shielded(s);
      for (let i = 0; i < 3; i++) {
        const a = (i * TAU) / 3 + Math.PI / 2;
        cap(c, 27, 0, 44, 20, 0, 7, a, dark);
        cap(c, 34, 0, 20, 16, 7, 15, a, enemy);
        lightStrip(
          c,
          [
            [17, 0],
            [39, 0],
          ],
          23,
          a,
          shielded ? accent : "#83c1ae",
          2,
        );
        cap(c, 33, 0, 13, 12, 22, 8, a, copper);
      }
      canister(c, 0, 0, 21, 8, 17, 0, dark);
      cap(c, 0, 0, 27, 27, 25, 19, 0, enemy);
      cap(c, 0, 0, 18, 18, 44, 12, 0, dark);
      for (let i = 0; i < 3; i++) {
        const a = (i * TAU) / 3 + Math.PI / 2;
        slab(c, 22, 0, 9, 20, 28, shielded ? 34 : 18, a, copper);
        lightStrip(
          c,
          [
            [19, -6],
            [19, 6],
          ],
          shielded ? 63 : 47,
          a,
          shielded ? accent : "#8edbc3",
          1.8,
        );
      }
      cap(c, 0, 0, 20, 17, 56, 6, aim, enemy);
      barrel(c, aim, E.MOUNTS.citadel, 31, 7, 2, copper, recoil);
      flash(c, d, 34 - recoil, 0, 66, aim, 1.3);
      if (shielded) {
        for (let i = 0; i < 3; i++)
          arc(
            c,
            0,
            0,
            55,
            (i * TAU) / 3 + 0.2,
            (i * TAU) / 3 + 1.85,
            "#efae8c6b",
            1.2,
          );
        ellipse(c, 0, -26, 55, 65, null, "#b6a08235");
      }
    }
    function damage(c, d, frame) {
      const nominal =
        E.C[d.u.kind].hp *
        (frame && d.u.build > 0 ? 0.25 + 0.75 * frame.progress : 1);
      if (d.u.hp >= nominal * 0.66) return;
      const r = E.C[d.u.kind].r,
        a = frame?.a ?? (E.C[d.u.kind].speed ? d.aim : 0),
        height =
          frame && frame.progress <= 0.14 ? 3 : E.C[d.u.kind].speed ? 17 : 22;
      lightStrip(
        c,
        [
          [-r * 0.4, -3],
          [1, 0],
          [r * 0.2, -2],
        ],
        height,
        a,
        "#243333",
        1.8,
      );
      if (d.u.hp < nominal * 0.33) {
        slab(c, -r * 0.35, r * 0.3, r * 0.35, 4, 1, 2, a, wreck);
        lightStrip(
          c,
          [
            [-3, 2],
            [2, 5],
          ],
          height + 4,
          a,
          "#b09b7a",
          1,
        );
      }
    }
    function destroyed(c, d, frame) {
      const { u } = d,
        r = E.C[u.kind].r,
        a = frame?.a ?? (u.angle || 0);
      if (u.kind === "armored") {
        armoredWheels(c,d.p,true);
        plate(c,armoredHull,3,3,d.p.angle,wreck);
        cap(c,-3,1,16,12,6,3,a,wreck);
        bone(c,[3,0,8],[23,4,3],3,a,dark);
        return;
      }
      if (u.kind === "outpost") {
        const w=frame?.w||58,h=frame?.h||58;
        cast(c,0,0,w-8,h-8,Math.min(w,h)*.115,0,3,a,dark,1);
        cast(c,-w*.18,-h*.12,w*.55,h*.55,w*.12,3,7,a,wreck,1.5);
        cast(c,w*.34,-h*.055,w*.24,h*.71,w*.09,3,9,a,dark,1.5);
        plate(c,disc(w*.115,w*.02,-h*.17,16),10,2,a,wreck);
        cast(c,-w*.23,h*.2,w*.34,h*.2,4,3,3,a,alloy,.7);
        cast(c,w*.02,h*.11,w*.25,h*.19,3,3,2,a,wreck,.6);
        seam(c,[[-w*.4,-h*.04],[-w*.15,-h*.03],[-w*.12,h*.08]],10.4,a,"#1a292c",2);
        bone(c,[w*.34,-h*.25,12],[w*.4,-h*.12,5],1.7,a,wreck);
        bone(c,[w*.21,-h*.18,5],[w*.21,h*.12,6],3,a,alloy);
        return;
      }
      if (frame) slab(c, 0, 0, frame.w - 8, frame.h - 8, 0, 3, a, dark);
      if (u.kind === "runner") {
        cast(c,-1.2,0,25,15,5.8,0,3.5,a,dark,.9);
        cast(c,-3.8,0,19,12.8,4.5,3,2,a,wreck,.8);
        seam(c,[[-8,-3],[-4,-2],[-2,3]],5.2,a,"#172c30",1.1);
        for (const side of [-1, 1]) {
          bone(c, [-5, side * 3, 2], [-9, side * 7, 1.5], 2.3, a, dark);
          bone(c, [4, side * 3, 2], [8, side * 7, 1], 2.2, a, wreck);
          bone(c, [10, side * 3, 2], [15, side * 1.8, 1], 1.8, a, wreck);
          for(const x of [-10,9])cast(c,x,side*9,7,4,1.5,0,1.5,a,wreck,.4);
        }
      } else if (u.kind === "rocket") {
        cast(c,-1,2,17.5,18.5,5.5,0,4,a,wreck,1.2);
        cast(c,9,6,8.3,7.5,2.5,0,3,a,dark,.8);
        for(const side of [-1,1]) {
          bone(c,[-5,side*4,2],[-12,side*5,1],3.5,a,wreck);
          cast(c,-13,side*6,10,5,1.5,0,2,a,dark,.5);
        }
        launcherTube(c,a+.16,0,5,wreck);
      } else if (u.kind === "grenadier") {
        cast(c,-2,0,18,13,3,0,4,a,wreck); cap(c,-7,-6,10,16,1,3,a,alloy);
        cap(c,11,7,16,10,1,3,a+.3,wreck); cap(c,15,7,4,12,3,2,a+.3,alloy);
      } else if (u.kind === "shield") {
        cast(c,-2,0,18,13,3,0,4,a,wreck);
        cap(c,8,1,10,9,0,4,a,wreck);
        cap(c,0,-14,24,17,0,3,a+.37,alloy);
        cap(c,0,-14,17,3,3,1,a+.37,wreck);
      } else if (u.kind === "medic") {
        cast(c,-1,0,17,12,3,0,4,a,wreck,1);
        cap(c,-6,-4,15,7,3,4,a+.24,dark);
        cap(c,8,0,8,8,0,4,a,wreck);
        bone(c,[1,5,3],[8,10,1],2.5,a,alloy);
      } else if (["hero", "rifle"].includes(u.kind)) {
        cast(c,-1,0,14.5,14,4,0,4,a,wreck,1);
        cap(c,-8,0,6,u.kind==="hero"?13:11,0,4,a,dark);
        cap(c,9,1,u.kind==="hero"?11:10,8,0,4.5,a,wreck);
        for(const side of [-1,1]) {
          bone(c,[-4,side*4,2],[-11,side*5,1],3,a,dark);
          cap(c,-12,side*6,8,4.5,0,2,a,wreck);
        }
        cap(c,12,7,19,5,1,2.5,a+.12,dark);
        cap(c,11,7,13,4,3,1.2,a+.12,wreck);
      } else if (["sentinel", "warden"].includes(u.kind)) {
        cap(c, -1, 1, r * 1.7, r * 0.72, 0, 4, a, wreck);
        slab(c, -r * 0.7, -r * 0.4, r * 0.7, 4, 0, 3, a, dark);
        slab(c, r * 0.3, r * 0.6, r * 0.9, 3, 0, 2, a, dark);
        cap(c, r * 0.85, 0, 7, 7, 0, 4, a, wreck);
      } else if (u.kind === "drone") {
        cast(c,0,0,22,18,5.5,0,3,a,wreck,.8);
        cap(c,-1.5,0,10.5,11,3,1.5,a,dark);
        for(const side of [-1,1]) {
          for(const x of [-8,8])cap(c,x,side*8,7.5,5.5,0,1.5,a,dark);
          bone(c,[7,side*4,2],[11,side*6,1],2.5,a,wreck);
          bone(c,[11,side*6,1],[16,side*4,1],1.7,a,dark);
        }
        for(let i=0;i<Math.min(4,u.cargo||0);i++)cap(c,-3.5+(i%2)*4,-2.2+Math.floor(i/2)*4.4,3,3.2,4,1,a,wreck);
      } else if (u.kind === "scout") {
        plate(c,[[-12,-6],[-6,-9],[5,-8],[14,0],[5,8],[-6,9],[-12,6]],0,3,a,wreck);
        for(const side of [-1,1])for(const x of [-8,8])cap(c,x,side*9,7,5,0,1.5,a,dark);
        bone(c,[-4,0,4],[6,5,3],3,a,dark);
        cap(c,6,5,14,8.5,2,3,a+.2,wreck);
      } else if (u.kind === "artillery") {
        artilleryTracks(c,{angle:a,phase:0,move:0,left:0,right:0},wreck);
        cast(c,-1,0,33,26,6,4,4,a,wreck,1);
        cap(c,-3,0,23,19,8,4,a+.15,dark);
        cap(c,19,4,30,5.2,3,3,a+.15,wreck);
        cap(c,32,4,5,8,2,5,a+.15,dark);
      } else if (u.kind === "bomber") {
        cap(c, 0, 0, r * 1.6, r * 0.95, 0, 3, a, wreck);
        for (const side of [-1, 1])
          slab(c, side * r * 0.6, side * r * 0.4, 7, 3, 0, 2, a, dark);
        plate(c, disc(r * .6), 3, 2, a, dark);
      } else if (u.kind === "flamer") {
        cap(c, -1, 0, 23, 20, 0, 5, a, wreck);
        for (const side of [-1, 1]) canister(c, -5, side * 7, 4, 4, 5, a, dark);
        bone(c, [3, 0, 4], [15, 4, 2], 5, a, wreck);
      } else if (u.kind === "tank") {
        track(c, { angle: a, phase: 0, move: 0 }, 43, 16, wreck);
        cap(c, 0, 0, 42, 27, 3, 4, a, wreck);
        cap(c, -7, 0, 22, 19, 7, 5, a + 0.14, dark);
        bone(c, [-4, 0, 11], [26, 5, 3], 5, a, wreck);
      } else if (u.kind === "mortar") {
        cap(c, 0, 0, 32, 27, 0, 5, a, dark);
        cap(c, -8, -2, 13, 18, 5, 4, a, wreck);
        bone(c, [-7, -2, 9], [-21, 6, 3], 7, a, wreck);
        for (const side of [-1, 1])
          slab(c, 8, side * 15, 14, 3, 0, 2, a, wreck);
      } else if (E.C[u.kind].speed) {
        cap(c, 0, 0, r * 1.8, r * 1.3, 0, 5, a, wreck);
        slab(c, -2, 0, r, 8, 5, 4, a, dark);
        bone(c, [0, 0, 8], [r + 8, 4, 2], 4, a, wreck);
      } else {
        const w = frame?.w || r * 1.8,
          h = frame?.h || r * 1.5;
        for (let i = 0; i < 4; i++)
          cap(
            c,
            (i % 2 ? 0.22 : -0.22) * w,
            (i < 2 ? -0.2 : 0.2) * h,
            w * 0.32,
            h * 0.28,
            3,
            4 + i * 2,
            a,
            i % 2 ? wreck : dark,
          );
        if (u.kind === "jammer")
          bone(c, [-r * 0.5, 0, 3], [r * 0.6, r * 0.3, 8], 3, 0, wreck);
        else if (u.kind === "base") {
          cap(c, -12, -5, 29, 23, 5, 8, 0, dark);
          bone(c, [-17, -5, 12], [18, -2, 4], 2.5, 0, wreck);
          slab(c, 19, 18, 15, 8, 2, 3, 0, wreck);
        } else if (u.kind === "turret") {
          canister(c, 0, 0, 9, 1, 5, 0, dark);
          cap(c, 4, 4, 19, 16, 2, 4, a, wreck);
          for (const side of [-1, 1])
            bone(c, [5, side * 4, 5], [28, side * 4 + 5, 2], 3, a, wreck);
        } else if (u.kind === "bastion") {
          cap(c, -5, -3, 49, 35, 4, 8, 0, dark);
          bone(c, [5, 0, 10], [36, 7, 3], 6, a, wreck);
          slab(c, -25, 18, 26, 6, 1, 4, 0, wreck);
        } else if (u.kind === "citadel") {
          canister(c, 0, 0, 20, 2, 9, 0, dark);
          for (let i = 0; i < 3; i++) {
            const turn = (i * TAU) / 3 + Math.PI / 2;
            cap(c, 31, 0, 21, 17, 2, 6, turn, wreck);
            bone(c, [17, 0, 7], [39, 5, 3], 5, turn, wreck);
          }
        } else if (u.kind === "foundry") {
          for (const side of [-1, 1])
            slab(c, side * w * 0.3, 0, w * 0.17, h * 0.65, 2, 6, a, wreck);
          bone(c, [-w * 0.3, -5, 8], [w * 0.24, 9, 4], 3, a, dark);
        } else if (u.kind === "bunker") {
          slab(c, 0, h * .42, 34, 12, 1, 2, a, alloy);
          slab(c, -w * .32, 0, 10, h * .65, 3, 14, a, wreck);
          slab(c, w * .3, -h * .24, 12, h * .3, 3, 10, a, wreck);
          cap(c, 5, -4, w * .48, h * .36, 6, 3, a + .23, wreck);
          slab(c, -9, h * .3, 12, 4, 2, 9, a + .3, dark);
          bone(c, [8, 3, 9], [26, 11, 3], 3, a, dark);
          lightStrip(c, [[-12, h * .4], [3, h * .46]], 3, a, "#847a58", 1.6);
        } else if (u.kind === "arsenal") {
          for (let i = 0; i < 3; i++)
            slab(
              c,
              (i - 1) * w * 0.23,
              -4,
              w * 0.14,
              h * 0.55,
              3,
              5 - i,
              a,
              dark,
            );
        } else if (u.kind === "outpost") {
          slab(c, -w * 0.1, h * 0.2, w * 0.45, h * 0.16, 2, 2, a, dark);
          bone(c, [w * 0.25, 0, 5], [w * 0.39, h * 0.21, 3], 2, a, wreck);
        }
      }
    }
    const painters = {
      hero: (c, d) => person(c, d, true),
      rifle: (c, d) => person(c, d, false),
      medic,
      shield,
      grenadier,
      armored,
      sentinel: robot,
      warden: robot,
      runner,
      scout,
      drone,
      artillery,
      rocket,
      flamer,
      bomber,
      tank,
      mortar,
      base,
      barracks: building,
      foundry: building,
      arsenal: building,
      bunker,
      logistics: building,
      condenser: building,
      outpost: building,
      turret,
      jammer,
      bastion,
      citadel,
    };
    function draw(
      c,
      u,
      s,
      ui,
      p,
      muzzle,
      frame = null,
      gate = 0,
      delivery = 0,
      service = null,
    ) {
      p = { cycle: GAITS[u.kind] || 32, ...p };
      const t = ui.memory ? 0 : s.t,
        aim =
          u.kind === "hero" && ui.aim
            ? E.aimAngle(u, ui.aim)
            : u.combat
              ? u.combat.angle
              : u.wind > 0 && u.target
                ? Math.atan2(u.target.y - u.y, u.target.x - u.x)
                : u.angle || 0,
        preparing =
          !ui.memory && (u.combat ? u.combat.mode === "aim" : u.wind > 0),
        d = {
          u,
          s,
          ui,
          p,
          aim,
          t,
          muzzle,
          preparing,
          firing: !ui.memory && u.combat?.mode === "fire",
          progress: preparing
            ? clamp(
                1 -
                  (u.combat?.time ?? u.wind) /
                    (u.combat?.total || (u.kind === "runner" ? 0.22 : 0.65)),
              )
            : 0,
          recoil:
            ui.reduced || ui.memory
              ? 0
              : gunRecoil(u.flash),
          accent: u.team ? "#efae8c" : "#a4edd9",
          gate: ui.memory ? 0 : gate,
          delivery: ui.memory || ui.reduced ? 0 : delivery,
          activity: ui.memory ? null : service ? service.activity : E.construction.activity(s, u),
          patients: ui.memory ? [] : service?.patients || [],
          garrison: ui.memory ? [] : service?.garrison || (u.kind === "bunker" ? E.support.occupants(s, u.id) : []),
          crew: ui.memory ? [] : service?.crew || s.units
            .filter((w) => w.kind === "drone" && (w.buildingId === u.id || w.workerTask?.targetId === u.id))
            .map((w) => E.construction.activity(s, w)).filter(Boolean),
        };
      if (u.hp <= 0) {
        destroyed(c, d, frame);
        return;
      }
      if (frame) (u.kind === "bunker" ? bunker : building)(c, d, frame);
      else painters[u.kind](c, d);
      if (!u.build && d.crew.length) maintenance(c, d, frame);
      damage(c, d, frame);
    }
    // Silhouettes use the same dimensions as artwork; sensors have no gun shadow.
    function shadows(u, p, frame = null) {
      const r = E.C[u.kind].r,
        a = u.angle || 0,
        gunY = { hero: 5, rifle: 5, sentinel: 7, warden: 12, rocket: -7 }[
          u.kind
        ],
        bodyAngle = E.C[u.kind].speed ? p.angle : 0,
        shapes = [],
        add = (shape, height, angle = bodyAngle) =>
          shapes.push({ shape, height, angle });
      if (u.kind === "armored") {
        const alive = u.hp > 0;
        add(armoredHull, alive ? 12 : 6);
        for (const side of [-1,1]) for (const x of armoredAxles) add(chamfer(12,7,2,x,side*13),9);
        add(chamfer(alive ? 32 : 24,5,1,alive ? 15 : 10,0),alive ? E.MOUNTS.armored : 6,a);
        return shapes;
      }
      if (u.kind === "condenser") {
        const w=frame?.w||58,h=frame?.h||58,turn=frame?.a||0;
        add(rounded(w-8,h-8,8),3,turn);
        for(const side of [-1,1])add(rounded(w*.16,h*.58,3,side*w*.3,-h*.05),u.hp>0?32:7,turn);
        add(disc(w*.19,0,0,16),u.hp>0?34:9,turn);
        if(u.hp>0)add(chamfer(w*.37,h*.08,1,0,-h*.15),44,turn);
        return shapes;
      }
      if (u.kind === "outpost") {
        const w=frame?.w||58,h=frame?.h||58,turn=frame?.a||0,
          collapsed=u.hp<=0,assembling=u.build>0;
        add(rounded(w-8,h-8,Math.min(w,h)*.115).map(v=>[...v]),collapsed?3:4,turn);
        add(rounded(w*.69,h*.68,w*.13,-w*.13,-h*.075),collapsed?10:assembling?18:33,turn);
        add(rounded(w*.24,h*.71,w*.09,w*.34,-h*.055),collapsed?12:assembling?21:37,turn);
        if(!collapsed)add([[w*.34-1,-h*.25-1],[w*.34+1,-h*.25-1],
          [w*.34+1,-h*.25+1],[w*.34-1,-h*.25+1]],assembling?26:48,turn);
        if(u.defense&&!collapsed)add(chamfer(35,6,1,15,0),51,u.combat?.angle??a);
        return shapes;
      }
      if (u.hp <= 0) {
        add(chamfer(r * 1.7, r * 1.1), 5, a);
        if (u.kind === "medic") add(rounded(15, 7, 2, -6, -4), 7, a + .24);
        if (u.kind === "shield") add(chamfer(24,17,3,0,-14), 4, a + .37);
        if (u.kind === "grenadier") add(chamfer(17,11,2,11,7), 4, a+.3);
        if (u.kind === "rocket") add(chamfer(32, 7, 1, 4, -7), 4, a + 0.16);
        return shapes;
      }
      if (u.kind === "grenadier") {
        add(rounded(16,15,3,-1,0), 24, a); add(rounded(10,10,3,1,0),31,a);
        add(chamfer(8,18,2,-8,0), 26, a); add(chamfer(16,11,2,16,0),u.grenadeAim ? 25 : 19,a);
        return shapes;
      }
      if (u.kind === "shield") {
        const guard = shieldPose(u);
        add(rounded(18,17,4,-1,0), 23, u.guard?.angle ?? a);
        add(rounded(11,11,3,-1,0), 31, u.guard?.angle ?? a);
        add(shieldOutline(guard.x,guard.y), guard.z+24, guard.a);
        return shapes;
      }
      if (u.kind === "medic") {
        add(rounded(14, 14, 3), 22, a);
        add(rounded(11, 10, 3, 2, 0), 31, a);
        add(rounded(7.5, 11, 2, -8, -1), 35, a);
        add(chamfer(u.flash > 0 ? 19 : 8, 4, 1, u.flash > 0 ? 10 : 4, 8), 19, a);
        return shapes;
      }
      if (u.kind === "rocket") {
        add(rounded(17.5,18.5,5.5),24,u.combat?.angle??a);
        add(chamfer(10, 8, 2, 2, 4.5), 32, u.combat?.angle ?? a);
        add(
          [
            [-14, -11.5],
            [26, -11.5],
            [26, -1.5],
            [-14, -1.5],
          ],
          28,
          u.combat?.angle ?? a,
        );
      } else if (["hero", "rifle"].includes(u.kind)) {
        add(rounded(15,21,4,-.5,0),25,u.combat?.angle??a);
        add(chamfer(u.kind==="hero"?12:10.5,10,2,1,0),u.kind==="hero"?34:32,u.combat?.angle??a);
        add(chamfer(24,6,1,19,5),E.MOUNTS[u.kind]||18,u.combat?.angle??a);
      } else if (["sentinel", "warden"].includes(u.kind)) {
        add(
          chamfer(u.kind === "warden" ? 24 : 15, u.kind === "warden" ? 27 : 16),
          u.kind === "hero" ? 35 : u.kind === "warden" ? 36 : 32,
          a,
        );
        add(
          [
            [4, gunY - 3],
            [30, gunY - 3],
            [30, gunY + 3],
            [4, gunY + 3],
          ],
          E.MOUNTS[u.kind] || 18,
          u.combat?.angle ?? a,
        );
      } else if (u.kind === "runner") {
        add(
          [
            [-14, -8],
            [-11, -10],
            [-6, -6],
            [4, -6],
            [10, -12],
            [14, -11],
            [9, -7],
            [11, -3],
            [18, -3],
            [18, 3],
            [11, 3],
            [9, 7],
            [14, 11],
            [10, 12],
            [4, 6],
            [-6, 6],
            [-11, 10],
            [-14, 8],
            [-8, 3],
            [-8, -3],
          ],
          4,
        );
        add(
          rounded(25,15,5.8,-1.2,0),
          15,
        );
      } else if (u.kind === "scout") {
        add(
          [
            [-11, -6],
            [2, -8],
            [14, 0],
            [2, 8],
            [-11, 6],
          ],
          12,
        );
        add(chamfer(14, 9.5, 2, -4, 0), 34);
      } else if (u.kind === "drone") {
        add(rounded(22,18,5.5),16);
      } else if (u.kind === "artillery") {
        for(const side of [-1,1])add(chamfer(39,9,2,0,side*14),10);
        add(rounded(33,26,6,-1,0),13);
        add(rounded(23,19,5.5),24.5,u.combat?.angle??a);
        add(chamfer(38,8,1,21,0),26.8,u.combat?.angle??a);
      } else if (["tank", "mortar"].includes(u.kind)) {
        add(
          chamfer(u.kind === "tank" ? 46 : 35, u.kind === "tank" ? 37 : 32),
          u.kind === "tank" ? 26 : 18,
        );
        add(
          [
            [0, -4],
            [u.kind === "artillery" ? 41 : 30, -4],
            [u.kind === "artillery" ? 41 : 30, 4],
            [0, 4],
          ],
          u.kind === "mortar" && p.move > 0.1 && u.combat?.mode !== "aim"
            ? 22
            : E.MOUNTS[u.kind],
          u.combat?.angle ?? a,
        );
      } else if (u.kind === "flamer" || u.kind === "bomber") {
        add(
          u.kind === "bomber" ? disc(11) : chamfer(25, 24),
          u.kind === "bomber" ? 20 : 24,
        );
      } else if (u.kind === "citadel") {
        add(chamfer(27, 27), 56, 0);
        for (let i = 0; i < 3; i++) {
          const turn = (i * TAU) / 3 + Math.PI / 2;
          add(chamfer(44, 20, 4, 27, 0), 22, turn);
          add(chamfer(9, 20, 2, 22, 0), 62, turn);
        }
        add(chamfer(32, 7, 1, 18, 0), 64, u.combat?.angle ?? a);
      } else if (u.kind === "jammer") {
        add(chamfer(22, 22), 43, 0);
        for (let i = 0; i < 3; i++) {
          const turn = (i * TAU) / 3;
          add(chamfer(27, 12, 2, 17, 0), 10, turn);
          add(chamfer(4, 16, 1, 20, 0), 55, turn);
        }
      } else if (u.kind === "base") {
        add(chamfer(58, 45, 8, -7, -2), 16, 0);
        add(chamfer(38, 33, 6, -12, -5), 37, 0);
        add(chamfer(13, 5, 1, -14, -5), 62, 0);
        for (const side of [-1, 1])
          add(chamfer(20, 10, 2, 17, side * 23), 14, 0);
        if (u.defense) add(chamfer(30, 6, 1, 15, 0), 51, a);
      } else if (u.kind === "turret") {
        for (let i = 0; i < 3; i++)
          add(chamfer(26, 9, 2, 13, 0), 5, (i * TAU) / 3);
        add(chamfer(20, 19), 21, u.combat?.angle ?? a);
        add(chamfer(25, 12, 1, 16, 0), 28, u.combat?.angle ?? a);
      } else {
        add(
          chamfer(r * 1.8, r * 1.4),
          u.kind === "citadel" ? 56 : u.kind === "jammer" ? 43 : 32,
          0,
        );
        if (["citadel", "bastion", "turret"].includes(u.kind) || u.defense)
          add(
            [
              [0, -4],
              [r + 14, -4],
              [r + 14, 4],
              [0, 4],
            ],
            E.MOUNTS[u.kind] || 32,
            u.combat?.angle ?? a,
          );
      }
      return shapes;
    }
    return {
      draw,
      shadows,
      types: TYPES,
      geometryStats: () => ({ entries: plates?.size || 0, hits: geometryHits, limit: geometryLimit }),
      // Reused by the separate design studio; prototypes are not loaded by the game.
      toolkit: {
        slab,
        plate,
        cap,
        bone,
        canister,
        barrel,
        feet,
        legs,
        track,
        seam,
        lamp,
        point,
        ellipse,
        poly,
        line,
        arc,
        chamfer,
        disc,
        materials: { dark, ceramic, alloy, enemy, copper, wreck },
      },
    };
  }
  const api = { create, types: TYPES, motion, contact, gunRecoil, shieldPose, launcherPose, armoredHull, armoredAxles, gaits: GAITS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SignalUnitModels = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
