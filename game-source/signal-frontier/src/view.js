/* A shared projection keeps terrain, aim, orders and touch input in the same space. */
(function (root) {
  "use strict";
  const E = root.SignalEngine,
    Y = 0.73,
    TAU = Math.PI * 2;
  const MOUNTS = E.MOUNTS;
  const cliffPatterns = new WeakMap();
  const ORE_ROCK = [[-8,-5],[1,-8],[9,-2],[6,6],[-6,7]],
    LARGE_ORE_ROCK = ORE_ROCK.map(([x,y]) => [x * 1.8, y * 1.8]);
  function poly(c, p, fill, stroke) {
    c.beginPath();
    p.forEach((v, i) => (i ? c.lineTo(v[0], v[1]) : c.moveTo(v[0], v[1])));
    c.closePath();
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    if (stroke) {
      c.strokeStyle = stroke;
      c.stroke();
    }
  }
  function line(c, p, color, width = 1) {
    c.beginPath();
    p.forEach((v, i) => (i ? c.lineTo(v[0], v[1]) : c.moveTo(v[0], v[1])));
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }
  function ellipse(c, x, y, rx, ry, fill, stroke) {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, TAU);
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    if (stroke) {
      c.strokeStyle = stroke;
      c.stroke();
    }
  }
  function ring(c, x, y, r, color, width = 1) {
    c.lineWidth = width;
    ellipse(c, x, y, r, r, null, color);
  }
  function box(c, x, y, w, h, z, top, side = "#263538") {
    poly(
      c,
      [
        [x, y + h],
        [x + w, y + h],
        [x + w, y + h - z],
        [x, y + h - z],
      ],
      side,
    );
    poly(
      c,
      [
        [x + w, y],
        [x + w, y + h],
        [x + w, y + h - z],
        [x + w, y - z],
      ],
      "#1d2c2e",
    );
    poly(
      c,
      [
        [x, y - z],
        [x + w, y - z],
        [x + w, y + h - z],
        [x, y + h - z],
      ],
      top,
      "#899a8c25",
    );
  }
  const MAT = {
    ceramic: {
      top: "#c9d7ce",
      front: "#829b91",
      side: "#3e5c58",
      edge: "#e1eee4",
    },
    ally: {
      top: "#819e94",
      front: "#4a6d65",
      side: "#263f40",
      edge: "#bad0bd",
    },
    graphite: {
      top: "#263d43",
      front: "#182a32",
      side: "#101e26",
      edge: "#58716e",
    },
    enemy: {
      top: "#716c62",
      front: "#4b4540",
      side: "#282f33",
      edge: "#a69a83",
    },
    copper: {
      top: "#ac8b73",
      front: "#6e5146",
      side: "#403b36",
      edge: "#d4b49a",
    },
    dark: {
      top: "#34474b",
      front: "#203138",
      side: "#14252c",
      edge: "#657a74",
    },
    deck: {
      top: "#4b6060",
      front: "#2b4046",
      side: "#1a2d35",
      edge: "#6a807a",
    },
  };
  const rectangle = (x, y, w, h) => [
    [x - w / 2, y - h / 2],
    [x + w / 2, y - h / 2],
    [x + w / 2, y + h / 2],
    [x - w / 2, y + h / 2],
  ];
  function point(x, y, z, a = 0) {
    const co = Math.cos(a),
      si = Math.sin(a);
    return [x * co - y * si, x * si + y * co - z];
  }
  function plate(c, shape, z, depth, a, mat) {
    const base = shape.map((p) => point(p[0], p[1], z, a)),
      top = shape.map((p) => point(p[0], p[1], z + depth, a));
    const faces = base
      .map((p, i) => ({ i, y: (p[1] + base[(i + 1) % base.length][1]) / 2 }))
      .sort((a, b) => a.y - b.y);
    c.lineWidth = 0.6;
    for (const { i } of faces) {
      const j = (i + 1) % base.length;
      poly(
        c,
        [base[i], base[j], top[j], top[i]],
        base[j][0] < base[i][0] ? mat.front : mat.side,
      );
    }
    poly(c, top, mat.top, mat.edge + "80");
    line(c, [top[0], top[1]], mat.edge + "aa", 0.7);
  }
  function slab(c, x, y, w, h, z, depth, a, mat) {
    plate(c, rectangle(x, y, w, h), z, depth, a, mat);
  }
  function lamp(c, x, y, z, a, r, color) {
    const p = point(x, y, z, a);
    ellipse(c, p[0], p[1], r + 1, r * 0.65 + 1, "#09171c");
    ellipse(c, p[0], p[1], r, r * 0.65, color);
  }
  function seam(c, coords, z, a, color, width = 1) {
    line(
      c,
      coords.map((p) => point(p[0], p[1], z, a)),
      color,
      width,
    );
  }
  function arc(c, x, y, r, start, end, color, width = 1) {
    c.beginPath();
    c.arc(x, y, r, start, end);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }
  function sky(w, h) {
    const a = document.createElement("canvas");
    a.width = w;
    a.height = h;
    const c = a.getContext("2d");
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, "#07121c");
    g.addColorStop(0.55, "#16303b");
    g.addColorStop(1, "#08151f");
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 170; i++) {
      const x = (i * 719.27) % w,
        y = (i * 311.37) % h;
      c.fillStyle = i % 9 === 0 ? "#c0d9ce65" : "#a0c2c52c";
      c.fillRect(x, y, i % 17 === 0 ? 2 : 1, 1);
    }
    const x = w * 0.83,
      y = h * 0.06,
      r = Math.min(w * 0.38, h * 0.48);
    const halo = c.createRadialGradient(x, y, r * 0.8, x, y, r * 1.12);
    halo.addColorStop(0, "#719cab00");
    halo.addColorStop(0.78, "#7099a61e");
    halo.addColorStop(1, "#7099a600");
    c.fillStyle = halo;
    c.fillRect(x - r * 1.2, y - r * 1.2, r * 2.4, r * 2.4);
    c.save();
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.clip();
    const planet = c.createRadialGradient(
      x - r * 0.6,
      y - r * 0.6,
      0,
      x,
      y,
      r * 1.2,
    );
    planet.addColorStop(0, "#66817e");
    planet.addColorStop(0.5, "#2c4a54");
    planet.addColorStop(0.85, "#142b38");
    planet.addColorStop(1, "#0a1825");
    c.fillStyle = planet;
    c.fillRect(x - r, y - r, r * 2, r * 2);
    c.translate(x, y);
    c.rotate(-0.28);
    for (let i = 0; i < 65; i++) {
      const yy = -r + (i * r) / 32,
        span = Math.sqrt(Math.max(0, r * r - yy * yy));
      c.beginPath();
      c.moveTo(-span, yy);
      for (let j = 0; j <= 12; j++) {
        const xx = -span + (j * span) / 6;
        c.lineTo(xx, yy + Math.sin(j * 0.87 + i * 2.7) * r * 0.014);
      }
      c.strokeStyle = i % 3 ? "#afc1ae08" : "#0a24381a";
      c.lineWidth = 1 + (i % 5) * 0.65;
      c.stroke();
    }
    c.restore();
    arc(c, x, y, r, 0.08, Math.PI * 0.92, "#a8c8bd3a", 1.5);
    c.save();
    c.translate(w * 0.63, h * 0.12);
    c.rotate(-0.28);
    c.scale(1, 0.26);
    for (let i = 0; i < 3; i++) {
      const rr = w * (0.47 + i * 0.13);
      arc(
        c,
        0,
        0,
        rr,
        0.08,
        Math.PI * 1.72,
        i === 1 ? "#59717631" : "#82958d32",
        i === 1 ? 22 : 3,
      );
      arc(c, 0, 0, rr + 12, 0.08, Math.PI * 1.72, "#071721a0", 4);
      for (let j = 0; j < 36; j++) {
        const t = j * 0.17;
        line(
          c,
          [
            [Math.cos(t) * (rr - 9), Math.sin(t) * (rr - 9)],
            [Math.cos(t) * (rr + 9), Math.sin(t) * (rr + 9)],
          ],
          "#9bb7a82d",
          1.6,
        );
      }
    }
    c.restore();
    return a;
  }
  // Shared, static markings: both renderers show the same traversable ramps.
  function heightAccents(world) {
    const marks=[],add=(points,color,width)=>marks.push({points,color,width});
    for(const r of world.links||[]){
      const alongY=r.axis?r.axis==="y":r.h>r.w,
        length=alongY?r.h:r.w,span=alongY?r.w:r.h,
        point=(t,side=0)=>alongY?[r.x+r.w/2+side,r.y+length*t]:[r.x+length*t,r.y+r.h/2+side];
      for(const side of [-1,1]){
        const p=[point(.025,side*(span/2-11)),point(.975,side*(span/2-11))];
        add(p,"#24343e",10);add(p,r.axis?"#7796a8":"#607985",3);
      }
      if(!r.axis)continue;
      for(const t of [.035,.965])add([point(t,-span/2+23),point(t,span/2-23)],"#849ba7",4);
      const sign=Math.sign(r.to-r.from),half=Math.min(32,span*.13);
      for(const t of [.25,.5,.75]){
        const points=[point(t-sign*12/length,-half),point(t+sign*12/length),point(t-sign*12/length,half)];
        add(points,"#263c49",8);add(points,"#81b3c9",3.5);
      }
    }
    return marks;
  }
  function highlandGround(world) {
    const surface = root.SignalTerrainArt?.peek(world.id);
    // Keep the Canvas fallback within a 4096-pixel texture even on the long front.
    const folded = world.id === E.front?.id, density = Math.min(.5,4096/world.W);
    const a = document.createElement("canvas");
    a.width = Math.round(world.W*density);
    a.height = Math.round((world.H+160)*density);
    a.offsetY = -160;
    a.worldW = world.W;
    a.worldH = world.H + 160;
    const c = a.getContext("2d");
    c.scale(a.width/world.W,a.height/(world.H+160));
    c.translate(0, 160);
    const T = E.terrainFor(world);
    const faces = [];
    for (let y = 0; y < world.H; y += 40)
      for (let x = 0; x < world.W; x += 40) {
        if (T.level(x + 20, y + 20) < 0) continue;
        const z = T.height(x + 20, y + 20),
          south = T.height(x + 20, y + 40.01);
        if (z > south + 4)
          faces.push({
            x,
            y: y + 40,
            z,
            za:T.height(x+.01,y+39.99),
            zb:T.height(x+39.99,y+39.99),
            low: Math.max(-36, south),
            sort: y + 40,
          });
      }
    // Back-to-front top surfaces and south-facing escarpments share one light direction.
    for (let y = 0; y < world.H; y += 40) {
      for (let x = 0; x < world.W; x += 40) {
        const l = T.level(x + 20, y + 20);
        if (l < 0) continue;
        const z = T.height(x + 20, y + 20),
          tone = Math.floor(l),
          color =
            "rgb(" +
            [
              [41, 61, 67],
              [59, 81, 81],
              [88, 103, 99],
            ][tone]
              .map((v, i) =>
                Math.round(
                  v +
                    ([
                      [41, 61, 67],
                      [59, 81, 81],
                      [88, 103, 99],
                    ][Math.min(2, tone + 1)][i] -
                      v) *
                      (l - tone),
                ),
              )
              .join(",") +
            ")",
          p = [
            [x, y - T.height(x + 0.01, y + 0.01)],
            [x + 40, y - T.height(x + 39.99, y + 0.01)],
            [x + 40, y + 40 - T.height(x + 39.99, y + 39.99)],
            [x, y + 40 - T.height(x + 0.01, y + 39.99)],
          ];
        poly(c, p, color);
        if (surface) {
          // One-time terrain cache: world-anchored sampling also follows ramps.
          // Subpixel overlap prevents hairline cracks between adjacent cells.
          const sx=surface.width/world.W*(folded?2:1), sy=surface.height/world.H/(folded?2:1),
            east=folded && x>=world.W/2;
          c.save();
          c.transform((p[1][0]-p[0][0])/40,(p[1][1]-p[0][1])/40,
            (p[3][0]-p[0][0])/40,(p[3][1]-p[0][1])/40,p[0][0],p[0][1]);
          c.drawImage(surface,(x-.1-(east?world.W/2:0))*sx,(y-.1+(east?world.H:0))*sy,40.2*sx,40.2*sy,-.1,-.1,40.2,40.2);
          c.restore();
        }
        if (
          T.level(x - 0.01, y + 20) < 0 ||
          T.height(x - 0.01, y + 20) < z - 30
        )
          line(
            c,
            [
              p[0],
              p[3],
            ],
            "#8ba2af",
            4,
          );
        if (
          T.level(x + 20, y - 0.01) < 0 ||
          T.height(x + 20, y - 0.01) < z - 30
        )
          line(
            c,
            [
              p[0],
              p[1],
            ],
            "#9cb3bf",
            4,
          );
      }
      for (const f of faces) if (f.y === y + 40) cliffFace(c, f);
    }
    for(const mark of heightAccents(world))line(c,mark.points.map(([x,y])=>[x,y-T.height(x,y)]),mark.color,mark.width);
    if (world.roads) {
      c.save();
      c.lineCap = "round";
      c.lineJoin = "round";
      for (const route of surface ? [] : world.roads) {
        line(
          c,
          route.map(([x, y]) => [x, y - T.height(x, y)]),
          "#bfd1b51c",
          44,
        );
        line(
          c,
          route.map(([x, y]) => [x, y - T.height(x, y)]),
          "#202f321f",
          4,
        );
      }
      for (const r of world.districts) {
        const x = r.x + r.w / 2,
          y = r.y + r.h / 2;
        if (T.level(x, y) < 0) continue;
        c.font = "bold 34px sans-serif";
        c.fillStyle = "#d3d8b615";
        c.textAlign = "center";
        c.fillText(r.id, x, y - T.height(x, y));
      }
      c.restore();
    }
    a.faces = faces;
    return a;
  }
  function cliffFace(c, f) {
    const texture=root.SignalTerrainArt?.peek("cliff"),za=f.za??f.z,zb=f.zb??f.z;
    if(texture){
      c.save();
      let pattern=cliffPatterns.get(c);
      if(!pattern){pattern=c.createPattern(texture,"repeat");pattern.setTransform(new DOMMatrix([.5,0,0,.5,0,0]));cliffPatterns.set(c,pattern);}
      c.translate(0,f.y);
      const face=[[f.x,-za],[f.x+40,-zb],[f.x+40,-f.low],[f.x,-f.low]];
      poly(c,face,pattern);poly(c,face,"#10252b42");
      poly(c,[[f.x,-za],[f.x+40,-zb],[f.x+40,-Math.max(f.low,zb-6)],[f.x,-Math.max(f.low,za-6)]],"#657f8c");
      line(c,[[f.x,-za],[f.x+40,-zb]],"#a2bac6",2);
      c.restore();return;
    }
    poly(
      c,
      [
        [f.x, f.y - za],
        [f.x + 40, f.y - zb],
        [f.x + 40, f.y - f.low],
        [f.x, f.y - f.low],
      ],
      "#1c3037",
      "#0d242c70",
      0.8,
    );
    line(
      c,
      [
        [f.x + 2, f.y - za],
        [f.x + 38, f.y - zb],
      ],
      "#b6c3a58c",
      2,
    );
    line(
      c,
      [
        [f.x + 8, f.y - f.z + 7],
        [f.x + 11, f.y - f.low - 5],
      ],
      "#81938128",
      2,
    );
    line(
      c,
      [
        [f.x, f.y - (f.z + f.low) / 2],
        [f.x + 40, f.y - (f.z + f.low) / 2],
      ],
      "#081e2638",
      2,
    );
  }
  function terrain(world = E.map(null)) {
    if (E.hasRelief(world.id))
      return highlandGround(world);
    const a = document.createElement("canvas");
    a.width = world.W;
    a.height = world.H;
    const c = a.getContext("2d");
    let seed = 71;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const outline = [
      [24, 36],
      [36, 24],
      [world.W - 36, 24],
      [world.W - 24, 36],
      [world.W - 24, world.H - 36],
      [world.W - 36, world.H - 24],
      [36, world.H - 24],
      [24, world.H - 36],
    ];
    poly(
      c,
      outline.map(([x, y]) => [x + 4, y + 20]),
      "#10262e",
      "#4d737341",
    );
    const g = c.createLinearGradient(30, 30, world.W, world.H);
    g.addColorStop(0, "#354b50");
    g.addColorStop(0.5, "#3d5251");
    g.addColorStop(1, "#253d44");
    poly(c, outline, g, "#8caaa060");
    c.save();
    c.beginPath();
    outline.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p)));
    c.closePath();
    c.clip();
    const surface=root.SignalTerrainArt?.peek(world.id);
    if(surface)c.drawImage(surface,0,0,world.W,world.H);
    // Keep the seeded decoration stream stable without a permanent floor grid.
    for (let y = 24; y < world.H - 20; y += 80)
      for (let x = 24; x < world.W - 20; x += 100) rnd();
    for (const lane of world.id === "expedition"
      ? [
          [
            [135, 1700],
            [535, 1700],
            [535, 1210],
            [1020, 1210],
            [1020, 850],
            [1470, 850],
          ],
          [
            [535, 1210],
            [535, 650],
            [1000, 650],
            [1000, 300],
            [1810, 300],
          ],
          [
            [535, 1700],
            [535, 1990],
            [1160, 1990],
            [1160, 2300],
            [1750, 2300],
          ],
          [
            [1340, 1370],
            [1770, 1370],
            [1770, 1250],
            [2020, 1250],
          ],
          [
            [2020, 1250],
            [2120, 1250],
            [2120, 1530],
          ],
        ]
      : world.id === "frontier"
        ? [
            [
              [135, 1140],
              [535, 1140],
              [535, 650],
              [1020, 650],
              [1020, 290],
              [1470, 290],
            ],
            [
              [535, 1140],
              [780, 1140],
              [780, 1010],
              [1340, 1010],
              [1340, 810],
              [1770, 810],
            ],
            [
              [1340, 810],
              [1340, 390],
              [1780, 390],
            ],
          ]
        : [
            [
              [135, 820],
              [265, 820],
              [265, 650],
              [520, 650],
              [520, 180],
              [1015, 180],
            ],
            [
              [520, 650],
              [790, 650],
              [790, 490],
              [1250, 490],
            ],
            [
              [1015, 215],
              [1015, 280],
              [1280, 280],
              [1280, 200],
            ],
          ]) {
      line(c, lane, "#142f38", 22);
      line(c, lane, "#5c77705c", 1);
      c.save();
      c.setLineDash([15, 12]);
      line(c, lane, "#c1c2a016", 3);
      c.restore();
    }
    for (let i = 0; i < 1300; i++) {
      const x = rnd() * (world.W - 50) + 25,
        y = rnd() * (world.H - 50) + 25;
      c.fillStyle = i % 3 ? "#ced6bd09" : "#051c2720";
      c.fillRect(x, y, 1 + rnd() * 3, 1 + rnd() * 2);
    }
    for (const [x, y, rx, ry] of [
      [380, 560, 62, 23],
      [940, 750, 80, 36],
      [1100, 395, 48, 23],
      [690, 210, 35, 16],
    ]) {
      ellipse(c, x, y, rx, ry, "#0d252e36");
      ellipse(c, x + 8, y - 3, rx * 0.62, ry * 0.7, "#0a202b2b");
      for (let i = 0; i < 9; i++) {
        const t = i * 2.4;
        line(
          c,
          [
            [x + Math.cos(t) * rx * 0.7, y + Math.sin(t) * ry * 0.7],
            [x + Math.cos(t) * rx * 1.3, y + Math.sin(t) * ry * 1.3],
          ],
          "#0e2c352a",
          2,
        );
      }
    }
    for (const [x, y, w, h] of [
      [80, 730, 180, 180],
      [730, 385, 240, 210],
      [1155, 360, 190, 230],
      [935, 135, 160, 160],
    ]) {
      c.strokeStyle = "#adbd9c25";
      c.lineWidth = 1;
      c.strokeRect(x, y, w, h);
      for (const [xx, yy, sx, sy] of [
        [x, y, 1, 1],
        [x + w, y, -1, 1],
        [x, y + h, 1, -1],
        [x + w, y + h, -1, -1],
      ])
        line(
          c,
          [
            [xx, yy + sy * 20],
            [xx, yy],
            [xx + sx * 20, yy],
          ],
          "#b7c2a54a",
          2,
        );
    }
    for (const [x, y] of [
      [90, 365],
      [550, 905],
      [950, 80],
      [1330, 770],
    ]) {
      c.fillStyle = "#1e353d";
      c.fillRect(x, y, 70, 28);
      for (let i = 0; i < 9; i++) {
        line(
          c,
          [
            [x + 5 + i * 7, y + 4],
            [x + 5 + i * 7, y + 24],
          ],
          "#75908a38",
          2,
        );
      }
      line(
        c,
        [
          [x, y],
          [x + 70, y],
        ],
        "#b0bfa638",
      );
    }
    c.restore();
    for (let x = 60; x < world.W - 40; x += 112) {
      slab(c, x, 14, 80, 10, 0, 7, 0, MAT.deck);
      slab(c, x, world.H - 12, 80, 10, 0, 9, 0, MAT.deck);
      lamp(c, x + 28, 14, 8, 0, 1.8, "#9dbbad");
      lamp(c, x - 28, world.H - 12, 10, 0, 1.8, "#9dbbad");
    }
    for (let y = 85; y < world.H - 50; y += 112) {
      slab(c, 14, y, 10, 70, 0, 6, 0, MAT.deck);
      slab(c, world.W - 13, y, 10, 70, 0, 6, 0, MAT.deck);
    }
    return a;
  }

  // Clip in map coordinates before projecting onto a single ground plane.
  function clipPolygon(points, rect) {
    for (const [axis, limit, sign] of [
      [0, rect.x, 1],
      [0, rect.x + rect.w, -1],
      [1, rect.y, 1],
      [1, rect.y + rect.h, -1],
    ]) {
      const output = [];
      for (let i = 0; i < points.length; i++) {
        const a = points[i],
          b = points[(i + 1) % points.length],
          insideA = (a[axis] - limit) * sign >= 0,
          insideB = (b[axis] - limit) * sign >= 0;
        if (insideA) output.push(a);
        if (insideA !== insideB) {
          const t = (limit - a[axis]) / (b[axis] - a[axis]);
          output.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
        }
      }
      points = output;
      if (!points.length) break;
    }
    return points;
  }
  function fogContours(fog, history) {
    const { cols, rows, cell, explored } = fog,
      saved = history?.last,
      previous = saved?.cols === cols && saved.rows === rows && saved.cell === cell ? saved : null,
      current = history && { cols, rows, cell, spans: new Map(), curves: new Map() };
    // Keep only the preceding outline. A changed cell can invalidate a rejected
    // chord too, so validate every cell read and every input vertex before reuse.
    let samples;
    const known = (x, y) => {
      if (x < 0 || y < 0 || x >= cols || y >= rows) return false;
      const i = y * cols + x, bit = explored[i];
      // Sign encodes the explored bit, one-based indices distinguish cell zero.
      if (samples) samples.push(bit ? i + 1 : -i - 1);
      return bit;
    };
    function unchanged(entry, points, start, count) {
      if (!entry || entry.vertices.length !== count) return false;
      for (let i = 0; i < count; i++) {
        const a = entry.vertices[i], b = points[(start + i) % points.length];
        if (a[0] !== b[0] || a[1] !== b[1]) return false;
      }
      for (const k of entry.cells)
        if (!!explored[Math.abs(k) - 1] !== (k > 0)) return false;
      return true;
    }
    function reuse(table, points, start, count, compute) {
      if (!current) return compute();
      // Inset corners lie in separate half-cells. The number only locates
      // a candidate. Its vertices and sampled cells must still match exactly.
      const p = points[start],
        key = Math.floor(2 * p[0] / cell) + (2 * cols + 2) * Math.floor(2 * p[1] / cell),
        entry = previous?.[table].get(key);
      if (unchanged(entry, points, start, count)) {
        current[table].set(key, entry);
        return entry.value;
      }
      samples = [];
      const value = compute();
      const vertices = new Array(count);
      for (let i = 0; i < count; i++) vertices[i] = points[(start + i) % points.length];
      current[table].set(key, { value, cells: samples, vertices });
      samples = null;
      return value;
    }
    // One bit per outgoing edge. Keep the first edge at each vertex in
    // scan order so that diagonal contacts and holes start on the same side.
    const stride = cols + 1, edges = new Uint8Array((rows + 1) * stride), starts = [];
    function add(key, direction) {
      if (!edges[key]) starts.push(key * 4 + direction);
      edges[key] |= 1 << direction;
    }
    for (let y = 0; y < rows; y++) {
      for (let x = 0, i = y * cols, key = y * stride; x < cols; x++, i++, key++) {
        if (!explored[i]) continue;
        if (!y || !explored[i - cols]) add(key, 0);
        if (x + 1 === cols || !explored[i + 1]) add(key + 1, 1);
        if (y + 1 === rows || !explored[i + cols]) add(key + 1 + stride, 2);
        if (!x || !explored[i - 1]) add(key + stride, 3);
      }
    }
    // Preserve holes, interior knowledge and narrow passages. Boundary cells
    // of a wide region may be trimmed: keeping every stair-step centre would
    // force the display to retain the square sampling grid.
    // A polygon's bounds stay constant throughout its cell scan.
    const boundsOf = (points) => {
      const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
      return {left:Math.min(...xs),top:Math.min(...ys),right:Math.max(...xs),bottom:Math.max(...ys)};
    };
    const cutsCenter = (points) => {
      const bounds=boundsOf(points);
      for (
        let y =
          Math.floor(bounds.top / fog.cell) * fog.cell + fog.cell / 2;
        y <= bounds.bottom;
        y += fog.cell
      )
        for (
          let x =
            Math.floor(bounds.left / fog.cell) * fog.cell + fog.cell / 2;
          x <= bounds.right;
          x += fog.cell
        ) {
          const xx = Math.floor(x / fog.cell), yy = Math.floor(y / fog.cell),
            interior = known(xx-1,yy)&&known(xx+1,yy)&&known(xx,yy-1)&&known(xx,yy+1),
            wide = [-1,1].some(dx=>[-1,1].some(dy=>known(xx+dx,yy)&&known(xx,yy+dy)&&known(xx+dx,yy+dy)));
          if(known(xx,yy)&&wide&&!interior)continue;
          let inside = false;
          for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
            const a = points[j],
              b = points[i],
              dx = b[0] - a[0],
              dy = b[1] - a[1],
              t = E.clamp(
                ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1),
                0,
                1,
              );
            if (Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy) < 0.01)
              return true;
            if (a[1] > y !== b[1] > y && x < a[0] + ((y - a[1]) * dx) / dy)
              inside = !inside;
          }
          if (inside) return true;
        }
      return false;
    };
    const loops = [], steps = [1, stride, -1, -stride];
    for (let i = 0; i < starts.length;) {
      const start = Math.floor(starts[i] / 4);
      if (!edges[start]) { i++; continue; }
      // Only a change of axis creates a corner. On long straight facades
      // keep walking the grid without allocating a vertex for each cell.
      const turns = [];
      let key = start, direction = starts[i] % 4, first;
      do {
        const incoming = direction;
        // Try right, straight, left and back at a diagonal contact.
        direction = (direction + 1) % 4;
        while (!(edges[key] & (1 << direction))) direction = (direction + 3) % 4;
        if (key === start) first = direction;
        else if ((direction ^ incoming) & 1) turns.push(key);
        edges[key] ^= 1 << direction;
        key += steps[direction];
      } while (key !== start);
      if ((direction ^ first) & 1) turns.unshift(start);
      // The adjacent edges are perpendicular. Move a little into explored
      // ground on both axes to preserve narrow corridors and isolated islands.
      const inset = cell * (turns.length > 6 ? 0.35 : 0.22), smooth = [],
        corners = turns.map((k, i) => {
          const a = turns[(i + turns.length - 1) % turns.length], b = turns[(i + 1) % turns.length];
          return [
            (k % stride) * cell - inset * Math.sign(Math.floor(b / stride) - Math.floor(a / stride)),
            Math.floor(k / stride) * cell + inset * Math.sign((b % stride) - (a % stride)),
          ];
        });
      // Replace a run of cell steps with a conservative chord. Check every
      // crossed cell interval, not sparse samples: even a tiny unknown corner
      // must remain black. The inset also lets concave stair steps straighten.
      const chord = (start, end) => {
        if (corners.length <= 6) return false;
        const a = corners[start],
          b = corners[end % corners.length],
          dx = b[0] - a[0],
          dy = b[1] - a[1],
          length = Math.hypot(dx, dy);
        if (!length) return false;
        for (let i = start; i < end; i++) {
          const p = corners[i % corners.length],
            t = E.clamp(
              ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (length * length),
              0,
              1,
            );
          if (
            Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t) >
            fog.cell * 0.8
          )
            return false;
        }
        const cuts = [0, 1];
        for (const axis of [0, 1]) {
          const delta = b[axis] - a[axis];
          if (!delta) continue;
          for (
            let edge =
              (Math.floor(Math.min(a[axis], b[axis]) / fog.cell) + 1) *
              fog.cell;
            edge < Math.max(a[axis], b[axis]);
            edge += fog.cell
          )
            cuts.push((edge - a[axis]) / delta);
        }
        cuts.sort((a, b) => a - b);
        for (let i = 1; i < cuts.length; i++) {
          if (cuts[i] - cuts[i - 1] < 1e-8) continue;
          const t = (cuts[i] + cuts[i - 1]) / 2,
            x = a[0] + dx * t - (dy / length) * 0.001,
            y = a[1] + dy * t + (dx / length) * 0.001;
          if (!known(Math.floor(x / fog.cell), Math.floor(y / fog.cell)))
            return false;
        }
        if (
          cutsCenter(
            Array.from(
              { length: end - start + 1 },
              (_, i) => corners[(start + i) % corners.length],
            ),
          )
        )
          return false;
        return true;
      };
      for (let i = 0; i < corners.length; ) {
        smooth.push(corners[i]);
        const last = Math.min(corners.length, i + 24);
        if (corners.length <= 6 || i + 1 === last) { i++; continue; }
        i += reuse("spans", corners, i, last - i + 1, () => {
          for (let j = last; j >= i + 2; j--) if (chord(i, j)) return j - i;
          return 1;
        });
      }
      // Join the simplified boundary with continuous tangents rather than tiny
      // corner fillets: long circular arcs must not retain horizontal cell steps.
      // Every added strip is checked against entire unknown cells, not samples.
      const crossesUnknown = (points) => {
        const bounds=boundsOf(points);
        for (
          let y = Math.floor(bounds.top / fog.cell);
          y <= Math.floor(bounds.bottom / fog.cell);
          y++
        )
          for (
            let x = Math.floor(bounds.left / fog.cell);
            x <= Math.floor(bounds.right / fog.cell);
            x++
          ) {
            if (known(x, y)) continue;
            const cut = clipPolygon(points, {
              x: x * fog.cell,
              y: y * fog.cell,
              w: fog.cell,
              h: fog.cell,
            });
            let area = 0;
            for (let i = 0, j = cut.length - 1; i < cut.length; j = i++)
              area += cut[j][0] * cut[i][1] - cut[i][0] * cut[j][1];
            if (Math.abs(area) > 1e-6) return true;
          }
        return false;
      };
      const rounded = [];
      const roundCorner = (i) => {
        const p = smooth[i],
          a = smooth[(i + smooth.length - 1) % smooth.length],
          b = smooth[(i + 1) % smooth.length],
          da = Math.hypot(a[0] - p[0], a[1] - p[1]),
          db = Math.hypot(b[0] - p[0], b[1] - p[1]);
        let chosen = [p];
        for (const radius of [
          Math.max(da, db) / 2,
          Math.min(da, db) / 2,
          fog.cell,
          fog.cell / 2,
          fog.cell / 4,
        ]) {
          const from = p.map(
              (n, k) => n + (a[k] - n) * Math.min(0.5, radius / da),
            ),
            to = p.map((n, k) => n + (b[k] - n) * Math.min(0.5, radius / db)),
            curve = [];
          for (let j = 0; j <= 12; j++) {
            const t = j / 12;
            curve.push(
              p.map(
                (n, k) =>
                  (1 - t) ** 2 * from[k] + 2 * (1 - t) * t * n + t * t * to[k],
              ),
            );
          }
          const strip = [from, p, to, ...curve.slice().reverse()];
          if (!crossesUnknown(strip) && !cutsCenter(strip)) {
            chosen = curve;
            break;
          }
        }
        return chosen;
      };
      for (let i = 0; i < smooth.length; i++) {
        const first = (i + smooth.length - 1) % smooth.length;
        rounded.push(...reuse("curves", smooth, first, 3, () => roundCorner(i)));
      }
      loops.push(rounded);
    }
    if (history) history.last = current;
    return loops;
  }
  function fogIntervals(polygons, y) {
    const cuts = [];
    for (const polygon of polygons)
      for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const a = polygon[j],
          b = polygon[i];
        if (a[1] > y !== b[1] > y)
          cuts.push({
            x: a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]),
            sign: b[1] > a[1] ? 1 : -1,
          });
      }
    cuts.sort((a, b) => a.x - b.x);
    const ranges = [];
    let winding = 0,
      start = 0;
    for (let i = 0; i < cuts.length; ) {
      const x = cuts[i].x,
        before = winding;
      do {
        winding += cuts[i++].sign;
      } while (i < cuts.length && Math.abs(cuts[i].x - x) < 1e-7);
      if (!before && winding) start = x;
      else if (before && !winding && x > start) ranges.push([start, x]);
    }
    return ranges;
  }
  const unitModels = root.SignalUnitModels.create(E, {
    slab,
    plate,
    seam,
    lamp,
    point,
    ellipse,
    poly,
    line,
    arc,
    MAT,
  });
  class View {
    constructor(canvas, options = {}) {
      this.canvas = canvas;
      this.c = canvas.getContext("2d", { alpha: options.alpha === true });
      this.ground = null;
      this.mapId = null;
      this.tactical = { overview: true, x: 720, y: 500, zoom: 0.95 };
      this.fx = [];
      this.poses = new Map();
      this.modelDeaths = new Map();
      this.modelExits = new Map();
      this.modelCargo = new Map();
      this.modelDeliveries = new Map();
      this.workerActivity = new Map();
      this.buildingActivity = new Map();
      this.garrisonActivity = new Map();
      this.infirmaryActivity = new Map();
      this.memoryCanvas = document.createElement("canvas");
      this.memoryNeedsRefine = false;
      // Retain the composite path as an independent visual reference for QA.
      this.groundCanvas = options.compositeGround
        ? document.createElement("canvas")
        : null;
      this.cacheFloor = options.cacheFloor !== false;
      this.floorImages = new Map();
      this.floorPixels = 0;
      this.unitSprites = new Map();
      this.shadowShapes = options.cacheShadows === false ? null : new Map();
      this.spritePixels = 0;
      this.fogPaths = {};
      this.scars = [];
      this.effectSerial = 0;
      this.camera = { x: 720, y: 500, scale: 1 };
      this.time = 0;
      this.width = 1;
      this.height = 1;
      this.shake = 0;
      this.resize();
    }
    z(x, y) {
      return E.elevation(x, y, this.mapId);
    }
    p(x, y, z = 0) {
      return [x, y - this.z(x, y) - z];
    }
    floor(c) {
      const limit = 4 * 1024 * 1024,
        pixels = c.canvas.width * c.canvas.height;
      // Cache only the two presented passes (surface and offset shadow).
      // Memory painting and very large viewports use the direct path, avoiding
      // eviction/rebuild thrashing when both images cannot fit in the budget.
      if (!this.cacheFloor || c !== this.c || pixels * 2 > limit)
        return this.paintFloor(c);
      const m = c.getTransform(),
        key = [
          this.mapId,
          c.canvas.width,
          c.canvas.height,
          m.a,
          m.b,
          m.c,
          m.d,
          m.e,
          m.f,
        ].join(":");
      let entry = this.floorImages.get(key);
      const evict = () => {
        const oldest = this.floorImages.keys().next().value,
          image = this.floorImages.get(oldest);
        this.floorPixels -= image.pixels;
        if (image.canvas) image.canvas.width = image.canvas.height = 0;
        this.floorImages.delete(oldest);
      };
      if (!entry) {
        this.floorImages.set(key, { pixels: 0 });
        while (this.floorImages.size > 3) evict();
        // A moving camera uses the original texture directly. Only repeated
        // exact projections justify a viewport-sized raster image.
        return this.paintFloor(c);
      }
      this.floorImages.delete(key);
      this.floorImages.set(key, entry);
      if (!entry.canvas) {
        while (this.floorPixels + pixels > limit) evict();
        const canvas = document.createElement("canvas");
        canvas.width = c.canvas.width;
        canvas.height = c.canvas.height;
        const b = canvas.getContext("2d");
        b.setTransform(m);
        this.paintFloor(b);
        entry.canvas = canvas;
        entry.pixels = pixels;
        this.floorPixels += pixels;
      }
      // Preserve the destination clip, opacity and exact physical pixel phase.
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.drawImage(entry.canvas, 0, 0);
      c.restore();
    }
    paintFloor(c) {
      const a = this.ground;
      c.drawImage(
        a,
        0,
        a.offsetY || 0,
        a.worldW || a.width,
        a.worldH || a.height,
      );
    }
    groundPoints(points) {
      if (!E.hasRelief(this.mapId)) return points;
      const out = [];
      for (let i = 0; i < points.length; i++) {
        const a = points[Math.max(0, i - 1)],
          b = points[i],
          n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 16));
        for (let k = i ? 1 : 0; k <= n; k++)
          out.push(
            this.p(
              a[0] + ((b[0] - a[0]) * k) / n,
              a[1] + ((b[1] - a[1]) * k) / n,
            ),
          );
      }
      return out;
    }
    groundLine(c, points, ...style) {
      line(c, this.groundPoints(points), ...style);
    }
    groundRing(c, x, y, r, color, width = 1) {
      if (!E.hasRelief(this.mapId))
        return ring(c, x, y, r, color, width);
      // Only the camera transform changes during a pan. Reuse the precise
      // world-space path, including every sample across ramps and cliffs.
      const key = this.ringPaths && x + ":" + y + ":" + r;
      let path = this.ringPaths?.get(key);
      if (!path) {
        const p = [];
        for (let i = 0; i <= 48; i++) {
          const a = (i * TAU) / 48;
          p.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
        }
        if (!this.ringPaths) return this.groundLine(c, p, color, width);
        path = new Path2D();
        this.groundPoints(p).forEach(([px, py], i) => i ? path.lineTo(px, py) : path.moveTo(px, py));
        if (this.ringPaths.size >= 512) this.ringPaths.clear();
        this.ringPaths.set(key, path);
      }
      c.strokeStyle = color;
      c.lineWidth = width;
      c.stroke(path);
    }
    shieldArc(c, u) {
      if (u.guard?.lift !== 1) return;
      const arc = [], half = E.support.plate.halfAngle, r = E.C.shield.r + 13;
      for (let i = 0; i <= 12; i++) {
        const a = u.guard.angle + (i / 6 - 1) * half;
        arc.push([u.x + Math.cos(a) * r, u.y + Math.sin(a) * r]);
      }
      this.groundLine(c, arc, "#b9edd2", 3);
    }
    grenadeMark(c, s, point, remaining, inFlight = false) {
      const r = E.GRENADE.radius;
      if (!this.inView(point.x, point.y, r) || !E.visible(s, 0, point)) return;
      const area = E.impactArea(s, point, r), [x,y] = this.p(point.x, point.y), scale = this.camera.scale;
      c.save();
      if (!inFlight) c.setLineDash([5/scale,3/scale]);
      c.lineWidth = 1.5 / scale;
      poly(c, this.groundPoints(area.points.map(p => [p.x,p.y])), "#9acbb81a", "#a4d6be");
      c.setLineDash([]);
      c.translate(x,y);
      const size = Math.min(1, r * scale * Y / 18);
      c.scale(size / scale, size / (scale * Y));
      const gap = 2 + 5 * Math.max(0, Math.min(1, remaining));
      for (const side of [-1,1]) {
        line(c, [[side*gap,0],[side*(gap+4),0]], "#d4e8d3", 2);
        line(c, [[0,side*gap],[0,side*(gap+4)]], "#d4e8d3", 2);
      }
      c.restore();
    }
    shadow(c, x, y, shape, height, angle = 0) {
      if (!E.hasRelief(this.mapId)) return;
      const T = E.terrainFor(this.mapId),
        base = T.height(x, y),
        co = Math.cos(angle),
        si = Math.sin(angle),
        footprint = shape.map(([a, b]) => [
          x + a * co - b * si,
          y + a * si + b * co,
        ]),
        bounds = footprint.reduce(
          (b, p) => [
            Math.min(b[0], p[0]),
            Math.min(b[1], p[1]),
            Math.max(b[2], p[0]),
            Math.max(b[3], p[1]),
          ],
          [x, y, x, y],
        ),
        reach = height + Math.max(0, base),
        x0 = Math.floor(bounds[0] / 40) * 40,
        y0 = Math.floor(bounds[1] / 40) * 40,
        x1 = Math.ceil((bounds[2] + reach * 0.7) / 40) * 40,
        y1 = Math.ceil((bounds[3] + reach * 0.5) / 40) * 40,
        key = [x0, y0, x1, y1].join(":"),
        cache = (this.shadowCells ||= new Map());
      let groups = cache.get(key);
      if (!groups) {
        groups = new Map();
        groups.complete = true;
        // Equal-height cells receive exactly the same silhouette. One compound
        // clip preserves the tiny cell seams without redrawing it in every cell.
        for (let yy = y0; yy < y1; yy += 40)
          for (let xx = x0; xx < x1; xx += 40) {
            if (T.level(xx + 20, yy + 20) < 0) {
              groups.complete = false;
              continue;
            }
            const z = T.height(xx + 20, yy + 20);
            if (
              [
                T.height(xx + 0.01, yy + 0.01),
                T.height(xx + 39.99, yy + 0.01),
                T.height(xx + 39.99, yy + 39.99),
                T.height(xx + 0.01, yy + 39.99),
              ].some((height) => height !== z)
            )
              groups.complete = false;
            if (!groups.has(z)) groups.set(z, new Path2D());
            const cells = groups.get(z);
            cells.moveTo(...this.p(xx + 0.01, yy + 0.01));
            cells.lineTo(...this.p(xx + 39.99, yy + 0.01));
            cells.lineTo(...this.p(xx + 39.99, yy + 39.99));
            cells.lineTo(...this.p(xx + 0.01, yy + 39.99));
            cells.closePath();
          }
        if (cache.size >= 512) cache.delete(cache.keys().next().value);
        cache.set(key, groups);
      }
      for (const [z, cells] of groups) {
        const drop = base + height - z;
        if (drop < 0) continue;
        c.save();
        // On uninterrupted flat ground the whole shadow already fits this
        // plane. Avoid a separate GPU clip for every soldier and weapon.
        if (!groups.complete || groups.size !== 1) c.clip(cells);
        if (this.shadowShapes) {
          // World position and the receiving plane change only the translation.
          // Keep the exact silhouette, height and angle; moving a tank need not
          // rebuild every polygon of its otherwise unchanged shadow.
          const key = [angle, drop, ...shape.flat()].join(":"),
            cached = this.shadowShapes.get(key);
          if (cached && cached !== 1) {
            c.translate(x, y - z);
            for (let i = 0; i < cached.length; i++) {
              c.fillStyle = i === 0 ? "#06141b4d" : i === 1 ? "#06141b28" : "#06141b24";
              c.fill(cached[i]);
            }
            c.restore();
            continue;
          }
          if (cached === 1) {
            const local = shape.map(([a, b]) => [a * co - b * si, a * si + b * co]),
              cast = local.map(([a, b]) => [a + drop * 0.7, b + drop * 0.45]),
              polygon = (points) => {
                const p = new Path2D();
                for (let i = 0; i < points.length; i++)
                  if (i) p.lineTo(...points[i]); else p.moveTo(...points[i]);
                p.closePath(); return p;
              };
            this.shadowShapes.set(key, [polygon(cast), polygon(local), ...local.map((p, i) => {
              const j = (i + 1) % local.length;
              return polygon([p, local[j], cast[j], cast[i]]);
            })]);
          } else {
            this.shadowShapes.set(key, 1);
            if (this.shadowShapes.size > 512) this.shadowShapes.delete(this.shadowShapes.keys().next().value);
          }
        }
        const p = footprint.map(([a, b]) => [
          a + drop * 0.7,
          b + drop * 0.45 - z,
        ]);
        // The extrusion connects the silhouette to its contact footprint.
        poly(c, p, "#06141b4d");
        poly(
          c,
          footprint.map(([a, b]) => [a, b - z]),
          "#06141b28",
        );
        for (let i = 0; i < p.length; i++) {
          const j = (i + 1) % p.length;
          poly(
            c,
            [
              [footprint[i][0], footprint[i][1] - z],
              [footprint[j][0], footprint[j][1] - z],
              p[j],
              p[i],
            ],
            "#06141b24",
          );
        }
        c.restore();
      }
    }
    surface(x, y, pad = 0.3) {
      return [
        [x - pad, y - this.z(x + 0.01, y + 0.01) - pad],
        [x + 40 + pad, y - this.z(x + 39.99, y + 0.01) - pad],
        [x + 40 + pad, y + 40 - this.z(x + 39.99, y + 39.99) + pad],
        [x - pad, y + 40 - this.z(x + 0.01, y + 39.99) + pad],
      ];
    }
    occlude(c, x, y, z, r = 90) {
      if (!E.hasRelief(this.mapId)) return;
      const T = E.terrainFor(this.mapId);
      for (let yy = Math.ceil(y / 40) * 40; yy < y + 200; yy += 40)
        for (let xx = Math.floor((x - r) / 40) * 40; xx < x + r; xx += 40) {
          if (T.height(xx + 20, yy + 20) <= z + 24) continue;
          const cut = new Path2D();
          cut.rect(-500, -500, T.map.W + 1000, T.map.H + 1000);
          const p = this.surface(xx, yy);
          cut.moveTo(...p[0]);
          for (let i = 1; i < 4; i++) cut.lineTo(...p[i]);
          cut.closePath();
          c.clip(cut, "evenodd");
        }
    }
    covered(u) {
      if (!E.hasRelief(this.mapId)) return false;
      const p = this.screen(u.x, u.y),
        q = this.world(p.x, p.y - 30 * this.camera.scale * Y);
      return q.y > u.y + 1 && this.z(q.x, q.y) > this.z(u.x, u.y) + 30;
    }
    wreckOpacity(u, s) {
      if(u.kind==='carrier')return 1;
      if (u.hp > 0 || !E.C[u.kind].speed || u.kind === "hero") return 1;
      if (!this.modelDeaths.has(u.id)) this.modelDeaths.set(u.id, s.t);
      return Math.max(
        0,
        Math.min(1, (12 - (s.t - this.modelDeaths.get(u.id))) / 3),
      );
    }
    objectShadow(c, u, s) {
      if(u.kind==='archive-gate')return;
      const opacity = s ? this.wreckOpacity(u, s) : 1;
      if (!opacity) return;
      c.save();
      c.globalAlpha *= opacity;
      this.occlude(c, u.x, u.y, this.z(u.x, u.y), E.C[u.kind].r + 100);
      if (u.construction) {
        const b = E.construction.rect(u),
          w = b.w * 0.43,
          h = b.h * 0.4;
        if(u.kind === "outpost") {
          for(const part of unitModels.shadows(u,{angle:u.angle||0},{w:b.w,h:b.h,a:-u.construction.turn*Math.PI/2}))
            this.shadow(c,u.x,u.y,part.shape,part.height,part.angle);
        } else this.shadow(
          c,
          u.x,
          u.y,
          [
            [-w, -h],
            [w, -h],
            [w, h],
            [-w, h],
          ],
          u.hp <= 0 ? 5 : u.build > 0 ? 18 : 34,
        );
      } else {
        const pose = s
          ? this.pose(u, s, { reduced: false })
          : this.poses.get(u.id) || { angle: u.angle || 0 };
        for (const part of unitModels.shadows(u, pose))
          this.shadow(c, u.x, u.y, part.shape, part.height, part.angle);
      }
      c.restore();
    }
    resize() {
      this.width = innerWidth;
      this.height = innerHeight;
      this.origin = { x: this.width / 2, y: this.height * 0.49 };
      this.dpr = Math.min(devicePixelRatio || 1, 2);
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.sky = sky(this.width, this.height);
    }
    world(x, y) {
      const a = this.camera;
      const wx = (x - this.origin.x) / a.scale + a.x,
        flat = (y - this.origin.y) / (a.scale * Y) + a.y;
      if (!E.hasRelief(this.mapId))
        return { x: wx, y: flat };
      let best = null,
        error = Infinity;
      for (let yy = flat - 48; yy <= flat + 144; yy += 2) {
        if (E.terrainFor(this.mapId).level(wx, yy) < 0) continue;
        const d = Math.abs(yy - this.z(wx, yy) - flat);
        if (d < error || (d === error && yy > best)) {
          best = yy;
          error = d;
        }
      }
      if (best !== null && error < 3) {
        for (let i = 0; i < 4; i++) best = flat + this.z(wx, best);
        return { x: wx, y: best };
      }
      return { x: wx, y: flat };
    }
    aim(x, y, hero) {
      const height = E.MOUNTS.hero,
        p = this.world(x, y + height * this.camera.scale * Y),
        z =
          E.terrainFor(this.mapId).level(p.x, p.y) < 0
            ? this.z(hero.x, hero.y)
            : this.z(p.x, p.y);
      // In a void use the hero's firing plane; do not tilt a flat shot into
      // the platform just because its cursor is outside walkable terrain.
      if (E.terrainFor(this.mapId).level(p.x, p.y) < 0)
        p.y =
          (y - this.origin.y) / (this.camera.scale * Y) +
          this.camera.y +
          z +
          height;
      return { ...p, z: z + height };
    }
    screen(x, y, height = 0) {
      const a = this.camera;
      return {
        x: (x - a.x) * a.scale + this.origin.x,
        y: (y - this.z(x, y) - height - a.y) * a.scale * Y + this.origin.y,
      };
    }
    // Include model height, shadows and weapon tips beyond the unit's ground position.
    inView(x, y, rx = 160, ry = rx) {
      // Memory is drawn into an oversized world-aligned window. Include its
      // margin too, otherwise newly exposed edges would contain missing objects.
      if (this.memoryBounds) {
        const b = this.memoryBounds,
          yy = y - this.z(x, y);
        return (
          x + rx >= b.left &&
          x - rx <= b.right &&
          yy + ry >= b.top &&
          yy - ry <= b.bottom
        );
      }
      const p = this.screen(x, y),
        a = this.camera;
      return (
        p.x + rx * a.scale >= 0 &&
        p.x - rx * a.scale <= this.width &&
        p.y + ry * a.scale * Y >= 0 &&
        p.y - ry * a.scale * Y <= this.height
      );
    }
    add(events, reduced) {
      for (const e of events) {
        if (
          e.type === "care-door" || (e.type === "reinforce" &&
          ["rifle", "medic", "shield", "grenadier", "scout", "armored", "artillery", "drone"].includes(e.action))
        ) {
          this.modelExits.set(e.x + ":" + e.y, this.modelClock || 0);
          if (this.modelExits.size > 128)
            this.modelExits.delete(this.modelExits.keys().next().value);
        }
        const seed = this.effectSerial++ * 1.618;
        if (["destroy", "blast"].includes(e.type))
          this.scars.push({
            x: e.x,
            y: e.y,
            r: e.type === "blast" ? 36 : (E.C[e.kind]?.r || 16) * 0.9,
            seed,
          });
        if (
          (!reduced || e.type === "order") &&
          [
            "hit",
            "spark",
            "destroy",
            "blast",
            "dash",
            "online",
            "order",
            "shield",
            "collect",
            "build",
            "post-ready",
            "repair-ready",
            "field-heal",
            "shield-block",
            "salvage",
            "breach",
          ].includes(e.type)
        ) {
          this.fx.push({
            ...e,
            seed,
            life: 0,
            max: e.type === "shield-block" ? E.support.plate.pulse : e.type === "field-heal" ? E.support.fieldCare.pulse : ["destroy", "blast"].includes(e.type)
              ? 1.1
              : e.type === "order"
                ? 0.8
                : ["hit", "spark", "dash"].includes(e.type)
                  ? 0.28
                  : 0.65,
          });
          if (["blast", "destroy"].includes(e.type))
            this.shake = Math.min(1, this.shake + 0.38);
        }
      }
      this.scars = this.scars.slice(-40);
      this.fx = this.fx.slice(-96);
    }
    prepareFrame(s, ui, dt, cameraDt = dt) {
      this.spriteFrame = (this.spriteFrame || 0) + 1;
      for (const [id, sprite] of this.unitSprites)
        if ((sprite.lastUsed || 0) < this.spriteFrame - 120) {
          this.spritePixels -= sprite.pixels;
          this.unitSprites.delete(id);
        }
      if (E.fogged(s)) {
        if (ui.mode === "menu") {
          this.preview ||= E.make("frontier-5");
          s = this.preview;
        } else if (!s.fog) s = E.observe(s);
      }
      if (!s.fog) {
        this.memoryNeedsRefine = false;
        this.memoryTransform = null;
      }
      const world = s.fog?.world || E.map(s);
      if (ui.mode !== "tactical") this.ringPaths = null;
      else if (!this.ringPaths || this.mapId !== world.id || this.modelClock !== s.t)
        this.ringPaths = new Map();
      this.modelClock = s.t;
      this.deliveryActivity(s);
      this.serviceActivity(s);
      if (this.mapId !== world.id) {
        this.ground = this.makeGround(world);
        this.mapId = world.id;
        this.networkRoute = null;
      }
      if(this.groundArtPending===world.id){
        this.groundArtPending=null;
        this.ground=terrain(world);
        this.floorImages.clear();this.floorPixels=0;
        this.memoryKey=null;this.memoryTransform=null;this.memoryNeedsRefine=true;
      }
      this.frameDt = dt;
      if (ui.reduced) {
        this.fx = this.fx.filter((f) => f.type === "order");
        this.shake = 0;
      }
      const active = ui.mode === "playing" && s.status === "playing";
      if (!ui.reduced && (active || ui.mode === "menu")) this.time += dt;

      const w = this.width,
        h = this.height,
        hero = E.hero(s),
        mobile = w < 700,
        overview = ui.mode === "tactical",
        menu = ui.mode === "menu";
      const landscape = overview && w > h && h <= 500;
      const inspecting = !overview && !menu && ui.combatFocus;
      const bounds = !menu && ui.mapArea;
      const areaW = bounds
          ? Math.max(80, bounds.right - bounds.x)
          : landscape
            ? w - 240
            : w - 30,
        areaH = bounds
          ? Math.max(80, bounds.bottom - bounds.y)
          : h - (landscape ? 120 : mobile ? 295 : 230);
      this.fitScale = Math.max(
        s.front ? .006 : 0.04,
        Math.min((areaW-(s.front?28:0)) / world.W, areaH / (world.H * Y)),
      );
      this.origin = {
        x: landscape ? (w - 230) / 2 : w / 2,
        y: landscape
          ? (h + 45) / 2
          : overview && mobile
            ? h * 0.49 - 14
            : h * 0.49,
      };
      if (
        E.hasRelief(world.id) &&
        !overview &&
        !menu &&
        w > h &&
        h < 500
      )
        this.origin.y = h * 0.52;
      if (bounds) {
        this.origin.x = (bounds.x + bounds.right) / 2;
        this.origin.y = (bounds.y + bounds.bottom) / 2;
        // A shorter selection strip reveals more of the map below, but must
        // not move units under the pointer during a drag or a Shift-click.
        if (overview && !this.tactical.overview && !ui.placement) {
          this.origin.y = this.tactical.anchorY =
            Math.min(this.origin.y, this.tactical.anchorY ?? this.origin.y);
        }
      }
      let scale = overview
        ? this.tactical.overview
          ? this.fitScale
          : this.tactical.zoom
        : menu
          ? Math.max(w / (world.W * 1.25), h / world.H)
          : E.hasRelief(world.id)
            ? w < h
              ? Math.min(0.72, Math.max(0.52, w / 600))
              : h < 500
                ? Math.min(0.65, (h - 145) / (540 * Y))
                : Math.min(1.05, Math.max(0.86, h / 1000))
            : Math.min(1.32, Math.max(0.95, h / 660));
      scale = Math.max(
        overview && s.front ? .006 :
        overview && this.tactical.frameZoom ? 0.014 :
          overview && (this.tactical.overview || s.arc) ? 0.04 : overview ? 0.1 : 0.22,
        scale,
      );
      let tx = overview
        ? this.tactical.overview
          ? world.W / 2
          : this.tactical.x
        : menu
          ? world.W * 0.54
          : inspecting
            ? inspecting.x
            : hero.x;
      let ty = overview
        ? this.tactical.overview
          ? world.H / 2
          : this.tactical.y
        : menu
          ? world.H * 0.48
          : inspecting
            ? inspecting.y - this.z(inspecting.x, inspecting.y)
            : hero.y - this.z(hero.x, hero.y);
      if (overview && !this.tactical.overview) {
        // Let every edge reach the usable viewport centre, plus a small margin.
        // Keep the limit bounded so panning cannot lose the map in empty space.
        const padX = Math.min(320, areaW * .15 / scale),
          padY = Math.min(320, areaH * .15 / (scale * Y));
        tx = E.clamp(tx, -padX, world.W + padX);
        ty = E.clamp(ty, -padY - 144, world.H + padY);
        this.tactical.x = tx;
        this.tactical.y = ty;
      } else if (!overview && !menu) {
        const high = E.hasRelief(world.id),
          portrait = w < h,
          short = w > h && h < 500;
        // Aim changes the weapon, not the camera. Follow the hero while keeping
        // tactical pan/zoom and the safe area around mobile controls independent.
        tx = E.clamp(tx, 0, world.W);
        ty = E.clamp(ty, -144, world.H);
        if (high && !inspecting) {
          // The projected scout takes priority over rectangular world bounds:
          // high ledges and edge paths must not put it behind phone controls.
          const side = short ? 154 : 24,
            top = bounds ? bounds.y : short ? 75 : portrait ? 126 : 96,
            bottom = bounds ? bounds.bottom : h - (portrait ? 220 : short ? 70 : 100),
            groundY = hero.y - this.z(hero.x, hero.y);
          tx = E.clamp(
            tx,
            hero.x - (w - side - this.origin.x) / scale,
            hero.x - (side - this.origin.x) / scale,
          );
          ty = E.clamp(
            ty,
            groundY - (bottom - this.origin.y) / (scale * Y),
            groundY - (top - this.origin.y) / (scale * Y),
          );
          const mini = ui.minimapRect,
            sx = (hero.x - tx) * scale + this.origin.x,
            sy = (groundY - ty) * scale * Y + this.origin.y;
          if (
            mini &&
            sx > mini.left - 18 &&
            sx < mini.right + 18 &&
            sy > mini.top - 18 &&
            sy < mini.bottom + 18 &&
            mini.right + 18 < w - side
          )
            tx = hero.x - (mini.right + 18 - this.origin.x) / scale;
        }
      }
      if (ui.selecting && !menu && ui.mode !== "playing") {
        tx = this.camera.x;
        ty = this.camera.y;
        scale = this.camera.scale;
      }
      // Placement coordinates must stay under the pointer while confirming a footprint.
      const blend = ui.placement ? 1 : 1 - Math.exp(-cameraDt * 8);
      // Direct assignment avoids subpixel cancellation on the first still frame.
      this.camera.x = ui.reduced
        ? tx
        : this.camera.x + (tx - this.camera.x) * blend;
      this.camera.y = ui.reduced
        ? ty
        : this.camera.y + (ty - this.camera.y) * blend;
      this.camera.scale = ui.reduced
        ? scale
        : this.camera.scale + (scale - this.camera.scale) * blend;
      this.cameraSettled = true;
      for (const [key, target] of [
        ["x", tx],
        ["y", ty],
        ["scale", scale],
      ]) {
        // Stop easing once its remaining screen displacement is under 1/64
        // physical pixel, rather than repainting seconds of invisible motion.
        const epsilon =
          key === "scale"
            ? 1 / (64 * this.dpr * Math.max(world.W, world.H))
            : 1 / (64 * this.dpr * scale * (key === "y" ? Y : 1));
        if (Math.abs(this.camera[key] - target) < epsilon)
          this.camera[key] = target;
        else this.cameraSettled = false;
      }
      return { s, world, w, h, hero, mobile, overview, menu, active };
    }
    makeGround(world) {
      if(root.SignalTerrainArt){
        const requests=[root.SignalTerrainArt.request(world.id),root.SignalTerrainArt.request("cliff")];
        if(world.id===E.arc.id || world.id===E.front?.id)requests.push(root.SignalTerrainArt.request("sites"));
        if(requests.some(r=>r.state==="loading"))Promise.all(requests.map(r=>r.ready)).then(()=>{
          if(this.mapId===world.id&&requests.some(r=>r.image)){
            this.groundArtPending=world.id;this.memoryNeedsRefine=true;
          }
        });
      }
      return terrain(world);
    }
    render(s, ui, dt) {
      const frame = this.prepareFrame(s, ui, dt),
        { world, w, h, hero, mobile, overview, menu, active } = frame;
      s = frame.s;
      let c = this.c;
      c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      c.fillStyle = "#0b171d";
      c.fillRect(0, 0, w, h);
      c.drawImage(this.sky, 0, 0);
      if (!ui.reduced) {
        for (let i = 0; i < 8; i++) {
          const x = (i * 277.1 + this.time * 2) % w,
            y = (i * 173.7 + this.time * 0.4) % h;
          c.fillStyle = "#b9d7c321";
          c.fillRect(x, y, 1.2, 1.2);
        }
      }
      const cam = this.camera;
      c.save();
      c.translate(this.origin.x, this.origin.y);
      if (this.shake && active && !ui.touch && !ui.reduced && !ui.selecting)
        c.translate(
          Math.sin(this.time * 54) * this.shake,
          Math.cos(this.time * 48) * this.shake,
        );
      this.shake = Math.max(0, this.shake - dt * 8);
      c.scale(cam.scale, cam.scale * Y);
      c.translate(-cam.x, -cam.y);
      if (s.fog) {
        // Prepare each mask once. All ground passes and cliff batches in this
        // frame share it, including the separately observed memory layer.
        this.fogPath(s.fog, "visible");
        this.fogPath(s.fog, "explored");
        this.frameFog = s.fog;
        this.frameWalls = { visible: new Map(), explored: new Map() };
        this.memory(c, s, ui);
        if (this.groundCanvas) c = this.beginLayer(this.groundCanvas, c);
        else {
          // Clip once on the destination. Copying a freshly painted full-screen
          // canvas forced a raster flush/transfer on every frame, even at rest.
          c.save();
          this.fogClip(c, s.fog, "visible");
        }
      }
      c.save();
      c.translate(8, 30);
      c.globalAlpha = 0.45;
      this.floor(c);
      c.restore();
      this.floor(c);
      this.debris(c);
      if (s.relay.online) {
        const offset = E.development.expedition(s) ? 560 : 0;
        c.save();
        c.setLineDash([12, 8]);
        c.lineDashOffset = ui.reduced ? 0 : -this.time * 15;
        line(
          c,
          E.hasRelief(this.mapId)
            ? (this.networkRoute ||= E.pathTo(
                s.units.find((u) => u.kind === "base"),
                { ...s.relay, map: this.mapId },
                8,
              ).map((p) => this.p(p.x, p.y)))
            : s.campaign
              ? [
                  [135, 1140 + offset],
                  [535, 1140 + offset],
                  [780, 1010 + offset],
                  [1340, 1010 + offset],
                  [s.relay.x, s.relay.y],
                ]
              : [
                  [135, 820],
                  [265, 820],
                  [265, 650],
                  [790, 650],
                  [790, 490],
                  [850, 490],
                ],
          "#9edcc655",
          2,
        );
        c.restore();
        this.groundRing(c, s.relay.x, s.relay.y, 140, "#9edcc615", 1);
      }
      this.industry(c, s, ui);
      this.strategy(c, s, ui);
      this.relay(c, s, ui);
      this.watch(c, s, ui);
      if (E.hasRelief(this.mapId)) {
        for (const b of world.walls)
          if (
            this.inView(b.x + b.w / 2, b.y + b.h / 2, b.w + 120, b.h + 120) &&
            this.wallKnown(b, s.fog, "visible")
          )
            this.shadow(
              c,
              b.x + b.w / 2,
              b.y + b.h / 2,
              [
                [-b.w / 2, -b.h / 2],
                [b.w / 2, -b.h / 2],
                [b.w / 2, b.h / 2],
                [-b.w / 2, b.h / 2],
              ],
              54,
            );
        for (const u of s.units)
          if (!u.care?.inside && this.inView(u.x, u.y)) this.objectShadow(c, u, s);
      }
      if (overview || (ui.mode === "playing" && ui.selectionIds != null)) {
        for (const u of s.units.filter(
          (u) =>
            u.team === 0 && !u.care?.inside &&
            u.hp > 0 &&
            (ui.selectionIds != null
              ? ui.selectionIds.includes(u.id)
              : u.group === ui.group),
        )) {
          this.groundRing(c, u.x, u.y, E.C[u.kind].r + 10, "#c8edda", 2);
          if (u.guard) this.shieldArc(c, u);
          if (overview && u.path.length && !(u.patrol || u.advance || u.nextOrders)) {
            c.save();
            c.setLineDash([5, 7]);
            this.groundLine(
              c,
              [[u.x, u.y], ...u.path.map((p) => [p.x, p.y])],
              "#b6e6d17a",
              2,
            );
            c.restore();
            const p = u.path[u.path.length - 1];
            this.groundRing(c, p.x, p.y, 12, "#c8edda", 2);
          }
        }
      }
      let grenadeMarks;
      for (const u of s.units) {
        if (u.grenadeAim) (grenadeMarks ||= []).push(u.grenadeAim);
        if (u.care?.inside) continue;
        const area = E.dangerArea(s, u);
        if (area)
          this.danger(
            c,
            area,
            u.combat.time / Math.max(0.01, u.combat.total),
            ui.reduced,
            s.t,
          );
        if (
          u.hp > 0 &&
          u.wind > 0 &&
          u.target &&
          !["runner", "flamer", "bomber", "mortar"].includes(u.kind) &&
          !(u.kind === "bastion" && area)
        ) {
          c.save();
          c.globalAlpha =
            0.3 +
            0.4 *
              (u.combat
                ? 1 - u.combat.time / u.combat.total
                : Math.max(0, 0.65 - u.wind));
          line(
            c,
            [
              this.p(u.x, u.y, MOUNTS[u.kind] || 19),
              this.p(u.target.x, u.target.y),
            ],
            "#f4ae89",
            1.4,
          );
          this.groundRing(
            c,
            u.target.x,
            u.target.y,
            u.kind === "rocket" ? 20 : 13,
            "#f4ae89",
            u.kind === "rocket" ? 2 : 1,
          );
          if (u.kind === "rocket") {
            c.setLineDash([3, 5]);
            this.groundRing(c, u.target.x, u.target.y, 27, "#f4ae89", 1);
          }
          c.restore();
        }
      }
      const objects = [];
      if(s.arc||s.front)this.collectFieldSites(objects,s,ui);
      if(s.east)for(const p of [{x:5280,y:2080,dock:true},{x:4880,y:3000}])if(this.inView(p.x,p.y,180)&&E.visible(s,0,p))objects.push({...p,archiveFacility:true,sort:p.y+80});
      for (const b of world.walls.filter(w=>!w.unitId))
        if (
          this.wallKnown(b, s.fog, "visible") &&
          this.inView(
            b.x + b.w / 2,
            b.y + b.h / 2,
            b.w * 0.65 + 80,
            b.h * 0.65 + 100,
          )
        )
          objects.push({ ...b, wall: true, sort: b.y + b.h });
      for (const u of s.units) {
        if (u.care?.inside) continue;
        if (this.inView(u.x, u.y))
          objects.push({
            ...u,
            sort: u.y + (u.construction ? E.construction.rect(u).h / 2 : 0),
          });
        else this.pose(u, s, ui); // Keep travel animation continuous when the camera returns.
      }
      for (const f of this.ground.faces || [])
        if (this.inView(f.x, f.y, 80, 200)) objects.push({ ...f, cliff: true });
      objects.sort((a, b) => a.sort - b.sort);
      // Knowledge selects whole models; the ground mask must not cut off roofs.
      if (s.fog) {
        c.restore();
        if (this.groundCanvas) {
          c = this.c;
          c.save();
          this.fogClip(c, s.fog, "visible");
          this.drawLayer(c, this.groundCanvas);
          c.restore();
        }
      }
      this.drawObjects(c, objects, s, ui, "visible");
      if (overview && ui.placement) this.placementOverlay(c, s, ui.placement);
      if (s.fog) {
        c.save();
        this.fogClip(c, s.fog, "visible");
      }
      if (grenadeMarks) for (const mark of grenadeMarks)
        this.grenadeMark(c, s, mark, mark.remaining / E.GRENADE.windup);
      // Elevated flights share their height with collision tests; legacy flights keep their visual arc.
      for (const b of s.bullets) {
        const owner = s.units.find((u) => u.id === b.owner),
          mount = MOUNTS[owner?.kind] || 16;
        const speed = Math.hypot(b.vx, b.vy),
          start = { x: b.x - b.vx * b.age, y: b.y - b.vy * b.age };
        const duration = Math.max(
            0.01,
            Math.hypot(b.tx - start.x, b.ty - start.y) / speed,
          ),
          progress = Math.min(1, b.age / duration),
          z =
            E.projectileHeight(b) ??
            (owner?.kind === "hero"
              ? MOUNTS.hero
              : mount * (1 - progress) + 10 * progress);
        if (b.kind === "missile") {
          const a = Math.atan2(b.vy, b.vx);
          c.save();
          c.translate(b.x, b.y - z);
          c.rotate(a);
          line(
            c,
            [
              [-28, 0],
              [-6, 0],
            ],
            "#efae8c35",
            5,
          );
          line(
            c,
            [
              [-17, 0],
              [-5, 0],
            ],
            "#f1d4a8b0",
            2,
          );
          poly(
            c,
            [
              [8, 0],
              [0, -3],
              [-7, -3],
              [-9, -6],
              [-8, 0],
              [-9, 6],
              [-7, 3],
              [0, 3],
            ],
            "#d4bca2",
            "#7c6658",
          );
          c.restore();
        } else if (b.kind === "grenade") {
          this.grenadeMark(c, s, { x:b.tx, y:b.ty }, b.life / b.duration, true);
          line(c, [[b.x-b.vx*.018,b.y-z-b.vy*.018],[b.x,b.y-z]], "#acd6bd", 2.5);
          ellipse(c, b.x, b.y-z, 3.6, 3.6, "#dce6bc", "#405e56");
        } else if (b.kind === "shell") {
          const arcHeight =
            (b.z0 === undefined ? Math.sin(progress * Math.PI) * 55 : 0) + z;
          if (!E.hasRelief(this.mapId))
            ellipse(c, b.x, b.y, 5, 3, "#0004");
          line(
            c,
            [
              [b.x - b.vx * 0.025, b.y - arcHeight - b.vy * 0.025],
              [b.x, b.y - arcHeight],
            ],
            "#d4e4bd9c",
            2.5,
          );
          ellipse(c, b.x, b.y - arcHeight, 3, 3, "#e5efd0");
          if (b.team && b.radius)
            this.danger(
              c,
              E.impactArea(s, { x: b.tx, y: b.ty }, b.radius),
              0,
              ui.reduced,
              s.t,
            );
          else this.groundRing(c, b.tx, b.ty, 30, "#c5dbab3a");
        } else {
          const len = b.team ? 11 : 18,
            color = b.team ? "#f1b596" : "#c7efdc";
          line(
            c,
            [
              [b.x - (b.vx / 800) * len, b.y - z - (b.vy / 800) * len],
              [b.x, b.y - z],
            ],
            color,
            b.team ? 2.2 : 1.7,
          );
        }
      }
      // A small outline keeps the scout locatable when a tall cover piece hides the body.
      if (
        !overview &&
        !menu && !hero.care?.inside &&
        (this.covered(hero) ||
          world.walls.some(
            (b) =>
              hero.x > b.x - 12 &&
              hero.x < b.x + b.w + 12 &&
              hero.y > b.y - 55 &&
              hero.y < b.y + 12,
          ))
      ) {
        c.save();
        c.translate(0, -this.z(hero.x, hero.y));
        arc(c, hero.x, hero.y, 18, 0, Math.PI * 2, "#c4e8dbad", 1.4);
        ellipse(c, hero.x, hero.y - 17, 2, 2, "#d3f1e4");
        c.restore();
      }
      this.effects(c, dt, ui, active, s);
      const task = s.observationTask || E.objective(s),
        objective = task.target;
      if (!s.front && objective && !ui.fieldTask && s.status === "playing") {
        const radius = task.radius;
        const pulse = ui.reduced ? 0 : Math.sin(this.time * 2) * 3;
        this.groundRing(
          c,
          objective.x,
          objective.y,
          radius + pulse,
          "#d5dab078",
          1.4,
        );
        const yy = objective.y - this.z(objective.x, objective.y) - radius - 25;
        poly(
          c,
          [
            [objective.x, yy + 9],
            [objective.x - 5, yy],
            [objective.x + 5, yy],
          ],
          "#e2dfb1",
        );
      }
      if (s.fog) {
        c.restore();
        // Acknowledgement of the player's own requested point reveals no route or terrain.
        for (const f of this.fx)
          if (f.type === "order" && f.life <= f.max) {
            c.save();
            c.globalAlpha = (1 - f.life / f.max) * 0.65;
            ring(
              c,
              f.x,
              f.y - this.z(f.x, f.y),
              14 + (f.life / f.max) * 22,
              f.intent === "attack" ? "#ff7771" : f.intent === "repair" ? "#99e6e2" : "#afe1cc",
              1.3,
            );
            c.restore();
          }
      }
      c.restore();
      if (!menu && !ui.fieldTask && s.status === "playing" && objective) {
        const p = this.screen(objective.x, objective.y),
          pad = mobile ? 35 : 55;
        if (p.x < pad || p.x > w - pad || p.y < 105 || p.y > h - 140) {
          const ox = E.clamp(p.x, pad, w - pad),
            oy = E.clamp(p.y, 110, h - 155),
            a = Math.atan2(p.y - oy, p.x - ox);
          c.save();
          c.translate(ox, oy);
          c.rotate(a);
          poly(
            c,
            [
              [9, 0],
              [-4, -5],
              [-4, 5],
            ],
            "#d5dab0",
          );
          c.restore();
        }
      }
      if (!menu) this.productionBars(s, ui);
      if (overview && (!s.campaign || cam.scale >= .25)) {
        c.font = "9px Segoe UI";
        c.textAlign = "center";
        c.textBaseline = "middle";
        for (const [i, pad] of (E.construction.enabled(s)
          ? []
          : E.pads(s)
        ).entries()) {
          const p = this.screen(pad.x, pad.y);
          ellipse(c, p.x, p.y + 12, 7, 7, "#112522", "#b8d4bc88");
          c.fillStyle = "#c9e0ca";
          c.fillText(String(i + 1), p.x, p.y + 12);
        }
        for (const cache of s.caches.filter((c) => !c.taken)) {
          const p = this.screen(cache.x, cache.y);
          c.fillStyle = "#dfd3a7";
          c.fillText(
            String(s.campaign ? E.development.rules(s).cache : 40),
            p.x + 13,
            p.y + 6,
          );
        }
        c.textBaseline = "alphabetic";
        const labels = [
          [s.units.find((u) => u.kind === "jammer"), "ГЛУШИТЕЛЬ"],
          [s.relay, "УЗЕЛ СВЯЗИ"],
          [s.units.find((u) => u.kind === "citadel"), "ЦИТАДЕЛЬ"],
          [s.units.find((u) => u.kind === "base"), "ПОСАДОЧНЫЙ УЗЕЛ"],
          ...(s.terminals || [s.terminal]).map((p) => [p, "ТЕРМИНАЛ"]),
          ...s.units
            .filter((u) => u.kind === "bastion")
            .map((u) => [
              u,
              (u.sector === "north" ? "БАСТИОН" : "АРСЕНАЛ") +
                (u.hp <= 0 ? " · ПОДАВЛЕН" : ""),
            ]),
        ];
        for (const [object, label] of labels) {
          if (!object || object.unknown || !E.explored(s, 0, object)) continue;
          const { x, y } = object;
          const p = this.screen(x, y);
          if (p.x < 20 || p.x > w - 20 || p.y < 85 || p.y > h - 120) continue;
          c.font = "9px Segoe UI, sans-serif";
          c.textAlign = "center";
          c.fillStyle = "#bacac0";
          const half = c.measureText(label).width / 2;
          c.fillText(
            label,
            E.clamp(p.x, half + 8, w - half - 8),
            p.y - 38 * cam.scale - 12,
          );
        }
      }
    }
    fogClip(c, fog, kind) {
      const prepared =
        this.frameFog === fog || this.frameFog?.memory?.fog === fog;
      c.clip(prepared ? this.fogPaths[kind].path : this.fogPath(fog, kind));
      for (const cut of this.fogPaths[kind].blockers || [])
        c.clip(cut, "evenodd");
    }
    beginLayer(canvas, target) {
      if (
        canvas.width !== this.canvas.width ||
        canvas.height !== this.canvas.height
      ) {
        canvas.width = this.canvas.width;
        canvas.height = this.canvas.height;
      }
      const c = canvas.getContext("2d");
      c.clearRect(0, 0, canvas.width, canvas.height);
      c.save();
      c.setTransform(target.getTransform());
      return c;
    }
    drawLayer(c, canvas) {
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.drawImage(canvas, 0, 0);
      c.restore();
    }
    fogPlanes() {
      if (this.planes?.map === this.mapId) return this.planes.list;
      const world = E.map(this.mapId),
        list = [];
      if (!E.hasRelief(this.mapId))
        list.push({ x: 0, y: 0, w: world.W, h: world.H, a: 0, b: 0, z: 0 });
      else
        for (let y = 0; y < world.H; y += 40) {
          const row = [];
          for (let x = 0; x < world.W; x += 40) {
            const link = world.links.find(
                (p) =>
                  x + 20 >= p.x &&
                  x + 20 < p.x + p.w &&
                  y + 20 >= p.y &&
                  y + 20 < p.y + p.h,
              ),
              a =
                link?.axis === "x" ? ((link.to - link.from) * 72) / link.w : 0,
              b =
                link?.axis === "y" ? ((link.to - link.from) * 72) / link.h : 0,
              z = link
                ? link.from * 72 - a * link.x - b * link.y
                : this.z(x + 20, y + 20),
              previous = row[row.length - 1];
            if (
              previous &&
              previous.a === a &&
              previous.b === b &&
              previous.z === z
            )
              previous.w += 40;
            else row.push({ x, y, w: 40, h: 40, a, b, z });
          }
          for (const p of row) {
            const previous = list.findLast(
              (q) =>
                q.y + q.h === y &&
                q.x === p.x &&
                q.w === p.w &&
                q.a === p.a &&
                q.b === p.b &&
                q.z === p.z,
            );
            if (previous) previous.h += 40;
            else list.push(p);
          }
        }
      this.planes = { map: this.mapId, list };
      return list;
    }
    projectFog(polygons) {
      const path = new Path2D();
      for (const polygon of polygons) {
        const bounds = polygon.reduce(
          (b, [x, y]) => [
            Math.min(b[0], x),
            Math.min(b[1], y),
            Math.max(b[2], x),
            Math.max(b[3], y),
          ],
          [Infinity, Infinity, -Infinity, -Infinity],
        );
        for (const plane of this.fogPlanes()) {
          if (
            plane.x > bounds[2] ||
            plane.x + plane.w < bounds[0] ||
            plane.y > bounds[3] ||
            plane.y + plane.h < bounds[1]
          )
            continue;
          const points = clipPolygon(polygon, plane);
          points.forEach(([x, y], i) => {
            const yy = y - plane.a * x - plane.b * y - plane.z;
            if (i) path.lineTo(x, yy);
            else path.moveTo(x, yy);
          });
          if (points.length) path.closePath();
        }
      }
      return path;
    }
    wallKnown(w, fog, kind) {
      if (!fog) return true;
      const cached =
        this.frameFog === fog || this.frameFog?.memory?.fog === fog
          ? this.frameWalls?.[kind]
          : null;
      if (cached?.has(w)) return cached.get(w);
      // Most observers are many screens away on the long front. Reject
      // those before measuring the exact distance to a facade or tracing rays.
      let observers;
      if (kind === "visible") {
        const left = w.x - 1, right = w.x + w.w + 1,
          top = w.y - 1, bottom = w.y + w.h + 1;
        for (const u of fog.observers) {
          const dx = u.x - E.clamp(u.x, left, right);
          if (Math.abs(dx) > u.radius) continue;
          const dy = u.y - E.clamp(u.y, top, bottom);
          if (Math.abs(dy) <= u.radius && Math.hypot(dx, dy) <= u.radius)
            (observers ||= []).push(u);
        }
        if (!observers) {
          cached?.set(w, false);
          return false;
        }
      }
      for (let side = 0; side < 4; side++) {
        const horizontal = side % 2 === 0,
          length = horizontal ? w.w : w.h,
          count = Math.ceil(length / 20);
        for (let i = 0; i <= count; i++) {
          const p = {
            map: this.mapId,
            x: horizontal
              ? w.x + (length * i) / count
              : w.x + (side === 1 ? w.w + 1 : -1),
            y: horizontal
              ? w.y + (side === 0 ? -1 : w.h + 1)
              : w.y + (length * i) / count,
          };
          if (
            kind === "visible"
              ? observers.some((u) => E.dist(u, p) <= u.radius && E.clear(u, p))
              : fog.explored[
                  Math.floor(p.y / fog.cell) * fog.cols +
                    Math.floor(p.x / fog.cell)
                ]
          ) {
            cached?.set(w, true);
            return true;
          }
        }
      }
      cached?.set(w, false);
      return false;
    }
    collectFieldSites(objects,s,ui) {
      const A=E.arc, t=ui.reduced||ui.memory ? 0 : s.t;
      const seen=ui.memory?E.explored:E.visible;
      const add=(p,row,count=1,hz=0)=>{
        if(!this.inView(p.x,p.y,150)||s.fog&&!seen(s,0,p))return;
        objects.push({x:p.x,y:p.y,sort:p.y+16,site:true,row,frame:Math.floor(t*hz*count)%count});
      };
      if(s.front){
        for(const p of E.front.array)add(p,s.front.stage>2?3:2,14,.42);
        add(E.front.beacon,3,14,.42);
        return;
      }
      if(s.arc.rescue)add(A.capsule,1);
      else add(A.capsule,0,8,1.6);
      for(const p of A.antennae)add(p,s.arc.sync===A.SYNC?3:2,14,.42);
      for(const side of [-1,1]){
        const p={x:A.ring.x+side*102,y:A.ring.y},row=side<0?4:6;
        if(s.arc.hold===A.HOLD)add(p,row+1,10,.86);
        else add(p,row);
      }
    }
    fieldSite(c,p) {
      const sheet=root.SignalTerrainArt?.peek("sites");
      c.save();
      c.translate(p.x,p.y-this.z(p.x,p.y));
      if(sheet){
        c.imageSmoothingEnabled=false;
        c.drawImage(sheet,p.frame*80,p.row*80,80,80,-40,-58/Y,80,80/Y);
      }else{
        // Keep a physical beacon if the classic renderer is offline.
        slab(c,0,0,34,21,0,8,0,MAT.graphite);
        slab(c,0,0,18,14,8,10,0,MAT.ceramic);
        lamp(c,0,0,19,0,4,p.row===0?"#ffaa67":"#a4edd9");
      }
      c.restore();
    }
    fogObject(c, object, s, ui, kind) {
      if(object.site){this.fieldSite(c,object);return;}
      if(object.archiveFacility){this.archiveFacility(c,object,s);return;}
      if (object.cliff) {
        c.save();
        if (s.fog) this.fogClip(c, s.fog, kind);
        cliffFace(c, object);
        c.restore();
      } else if (object.wall) this.wall(c, object, s.fog, kind);
      else this.unit(c, object, s, ui);
    }
    drawObjects(c, objects, s, ui, kind) {
      let cliffs = false;
      for (const object of objects) {
        if (object.cliff) {
          if (!cliffs) {
            c.save();
            if (s.fog) this.fogClip(c, s.fog, kind);
            cliffs = true;
          }
          cliffFace(c, object);
        } else {
          if (cliffs) c.restore();
          cliffs = false;
          this.fogObject(c, object, s, ui, kind);
        }
      }
      if (cliffs) c.restore();
    }
    fogPath(fog, kind) {
      const sources = kind === "visible" && fog.observers.map((u) =>
          [u.id, u.x, u.y, u.radius].join(":"),
        ),
        maskCode = this.mapId + ":" + (fog.geometryRevision||"") + ":" + fog[kind + "Code"],
        code = maskCode + (kind === "visible" ? ":" + sources.join(",") : ""),
        cached = this.fogPaths[kind];
      if (cached?.code === code) return cached.path;
      let path,
        polygons = [];
      if (kind === "visible") {
        const old = this.sightPaths || new Map();
        this.sightPaths = new Map();
        path = new Path2D();
        fog.observers.forEach((u, i) => {
          const key = this.mapId + ":" + (fog.geometryRevision||"") + ":" + sources[i],
            previous = old.get(key),
            polygon =
              previous?.polygon ||
              E.visionArea(fog.world || this.mapId, u, u.radius).points.map((p) => [
                p.x,
                p.y,
              ]),
            projected = previous?.path || this.projectFog([polygon]);
          this.sightPaths.set(key, { path: projected, polygon });
          polygons.push(polygon);
          path.addPath(projected);
        });
      } else {
        polygons = fogContours(fog, this.contourMemo ||= {});
        path = this.projectFog(polygons);
      }
      const mask = fog[kind];
      if (E.hasRelief(this.mapId)) {
        const terrain = this.fogTerrain(fog),
          faces = new Path2D(),
          rows = new Map();
        for (const edge of terrain.faces) {
          if (!mask[edge.index]) continue;
          if (!rows.has(edge.y))
            rows.set(edge.y, fogIntervals(polygons, edge.y - 0.01));
          for (const [a, b] of rows.get(edge.y)) {
            const left = Math.max(a, edge.x),
              right = Math.min(b, edge.x + fog.cell);
            if (right > left)
              faces.rect(
                left,
                edge.y - edge.z,
                right - left,
                edge.z - edge.low,
              );
          }
        }
        const blockers =
          cached?.maskCode === maskCode
            ? cached.blockers
            : terrain.blockers
                .filter(
                  (cell) =>
                    !mask[cell.index] && cell.behind.some((i) => mask[i]),
                )
                .map((cell) => {
                  if (!cell.cut) {
                    const cut = (cell.cut = new Path2D()),
                      p = this.surface(cell.x, cell.y),
                      world = E.map(this.mapId);
                    cut.rect(-500, -500, world.W + 1000, world.H + 1000);
                    cut.moveTo(...p[0]);
                    for (let i = 1; i < 4; i++) cut.lineTo(...p[i]);
                    cut.closePath();
                  }
                  return cell.cut;
                });
        path.addPath(faces);
        this.fogPaths[kind] = {
          code,
          path,
          polygons,
          blockers,
          faces,
          maskCode,
        };
        return path;
      }
      this.fogPaths[kind] = { code, path, polygons };
      return path;
    }
    fogTerrain(fog) {
      const key = [this.mapId, fog.cols, fog.rows, fog.cell].join(":");
      if (this.fogTerrainCache?.key === key) return this.fogTerrainCache;
      const heights = Float64Array.from(
          { length: fog.cols * fog.rows },
          (_, i) =>
            this.z(
              (i % fog.cols) * fog.cell + fog.cell / 2,
              Math.floor(i / fog.cols) * fog.cell + fog.cell / 2,
            ),
        ),
        faces = [],
        blockers = [];
      for (let y = 0; y < fog.rows; y++)
        for (let x = 0; x < fog.cols; x++) {
          const index = y * fog.cols + x,
            xx = x * fog.cell,
            yy = y * fog.cell,
            z = heights[index],
            low = this.z(xx + fog.cell / 2, yy + fog.cell + 0.01),
            behind = [];
          if (z > low + 4)
            faces.push({ index, x: xx, y: yy + fog.cell, z, low });
          if (z < 0) continue;
          for (let d = 1; d <= Math.min(5, y); d++)
            if (
              z >
              heights[(y - d) * fog.cols + x] +
                Math.max(1, (d - 1) * fog.cell - 8)
            )
              behind.push((y - d) * fog.cols + x);
          if (behind.length)
            blockers.push({ index, x: xx, y: yy, behind, cut: null });
        }
      return (this.fogTerrainCache = { key, faces, blockers });
    }
    memory(c, s, ui) {
      const canvas = this.memoryCanvas,
        transform = c.getTransform(),
        width = this.canvas.width,
        height = this.canvas.height,
        // Bound the extra raster area to about 25%, including narrow phones.
        // A large fixed margin made rapidly changing exploration too costly.
        padding =
          this.memoryPadding ??
          Math.min(96, Math.floor(Math.min(width, height) * 0.06));
      if (
        canvas.width !== width + padding * 2 ||
        canvas.height !== height + padding * 2
      ) {
        canvas.width = width + padding * 2;
        canvas.height = height + padding * 2;
        this.memoryKey = null;
      }
      const known = s.fog.memory,
        key = JSON.stringify(
          [
            this.mapId,
            canvas.width,
            canvas.height,
            transform.a,
            transform.b,
            transform.c,
            transform.d,
            s.fog.exploredCode, s.fog.geometryRevision,
            known.units,
            known.caches,
            known.watch,
            known.relay,
            known.terminal,
            known.terminals,
            known.campaign?.mines,
            known.campaign?.id,
            known.phase,
            s.arc && [!!s.arc.rescue,s.arc.sync===E.arc.SYNC,s.arc.hold===E.arc.HOLD],
            E.pads(known),
          ],
          (name, value) => (name === "seenAt" ? undefined : value),
        );
      const anchor = this.memoryAnchor,
        dx = anchor ? transform.e - anchor.e : Infinity,
        dy = anchor ? transform.f - anchor.f : Infinity,
        previous = this.memoryTransform,
        stable =
          previous &&
          previous.a === transform.a &&
          previous.d === transform.d &&
          previous.e === transform.e &&
          previous.f === transform.f;
      this.memoryTransform = transform;
      if (
        this.memoryKey !== key ||
        Math.abs(dx) > padding ||
        Math.abs(dy) > padding ||
        (stable && (dx !== 0 || dy !== 0))
      ) {
        this.memoryNeedsRefine = false;
        this.memoryKey = key;
        this.memoryAnchor = { e: transform.e, f: transform.f };
        this.memoryBounds = {
          left: (-padding - transform.e) / transform.a,
          right: (width + padding - transform.e) / transform.a,
          top: (-padding - transform.f) / transform.d,
          bottom: (height + padding - transform.f) / transform.d,
        };
        try {
          this.paintMemory(canvas.getContext("2d"), s, ui, transform, padding);
        } catch (error) {
          this.memoryKey = null;
          throw error;
        } finally {
          this.memoryBounds = null;
        }
      } else this.memoryNeedsRefine = dx !== 0 || dy !== 0;
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.drawImage(
        canvas,
        padding - (transform.e - this.memoryAnchor.e),
        padding - (transform.f - this.memoryAnchor.f),
        width,
        height,
        0,
        0,
        width,
        height,
      );
      c.restore();
    }
    paintMemory(m, s, ui, transform, padding) {
      const canvas = m.canvas,
        known = s.fog.memory,
        world = E.map(s),
        still = {
          ...ui,
          mode: "paused",
          reduced: true,
          memory: true,
          selectedBuilding: null,
          selectionIds: [],
        };
      m.setTransform(1, 0, 0, 1, 0, 0);
      m.clearRect(0, 0, canvas.width, canvas.height);
      m.setTransform(
        transform.a,
        transform.b,
        transform.c,
        transform.d,
        transform.e + padding,
        transform.f + padding,
      );
      m.fillStyle = "#000";
      if (!s.front) m.fillRect(-100, -140, world.W + 200, world.H + 280);
      m.save();
      this.fogClip(m, s.fog, "explored");
      this.floor(m);
      this.industry(m, known, still);
      this.strategy(m, known, still);
      this.relay(m, known, still);
      this.watch(m, known, still);
      const objects = [
        ...world.walls.filter(w=>!w.unitId)
          .filter(
            (w) =>
              this.wallKnown(w, s.fog, "explored") &&
              this.inView(
                w.x + w.w / 2,
                w.y + w.h / 2,
                w.w * 0.65 + 80,
                w.h * 0.65 + 100,
              ),
          )
          .map((w) => ({ ...w, wall: true, sort: w.y + w.h })),
        ...known.units
          .filter((u) => this.inView(u.x, u.y))
          .map((u) => ({
            ...u,
            sort: u.y + (u.construction ? E.construction.rect(u).h / 2 : 0),
          })),
      ].sort((a, b) => a.sort - b.sort);
      for (const o of objects)
        if (o.wall)
          this.shadow(
            m,
            o.x + o.w / 2,
            o.y + o.h / 2,
            [
              [-o.w / 2, -o.h / 2],
              [o.w / 2, -o.h / 2],
              [o.w / 2, o.h / 2],
              [-o.w / 2, o.h / 2],
            ],
            54,
          );
        else this.objectShadow(m, o);
      if(s.arc||s.front)this.collectFieldSites(objects,s,still);
      for (const f of this.ground.faces || [])
        if (this.inView(f.x, f.y, 80, 200)) objects.push({ ...f, cliff: true });
      objects.sort((a, b) => a.sort - b.sort);
      m.restore();
      this.drawObjects(m, objects, known, still, "explored");
      // Blend modes work on mobile WebKit too, where canvas filters may be absent.
      m.save();
      if (s.front) this.fogClip(m, s.fog, "explored");
      m.globalCompositeOperation = "saturation";
      m.fillStyle = "#000";
      m.fillRect(-100, -140, world.W + 200, world.H + 280);
      // The front crosses open space between decks. Saturation fills
      // transparent pixels too, so restore the deck silhouette in this pass.
      if (s.front) {
        m.globalCompositeOperation = "destination-in";
        this.floor(m);
      }
      m.globalCompositeOperation = "source-atop";
      m.fillStyle = "rgba(0,0,0,.52)";
      m.fillRect(-100, -140, world.W + 200, world.H + 280);
      m.restore();
    }
    watch(c, s, ui) {
      for (const p of s.watch || []) {
        if (!this.inView(p.x, p.y)) continue;
        const color =
          p.side === 0
            ? "#a4edd9"
            : p.side === 1
              ? "#efae8c"
              : p.side === 2
                ? "#e0c393"
                : "#7c918b";
        c.save();
        this.shadow(
          c,
          p.x,
          p.y,
          [
            [-15, -9],
            [15, -9],
            [15, 9],
            [-15, 9],
          ],
          37,
        );
        c.translate(p.x, p.y - this.z(p.x, p.y));
        if (!E.hasRelief(this.mapId))
          ellipse(c, 3, 6, 25, 16, "#06192280");
        for (let i = 0; i < 3; i++)
          slab(c, 12, 0, 22, 10, 0, 5, (i * TAU) / 3, MAT.graphite);
        slab(c, 0, 0, 13, 13, 5, 15, 0, MAT.dark);
        slab(c, 0, 0, 5, 5, 20, 13, 0, MAT.ally);
        plate(
          c,
          [
            [-13, -5],
            [0, -11],
            [13, -5],
            [10, 6],
            [-10, 6],
          ],
          31,
          4,
          0,
          MAT.ceramic,
        );
        for (const side of [-1, 1]) lamp(c, side * 8, 0, 37, 0, 2, color);
        seam(
          c,
          [
            [-6, 0],
            [6, 0],
          ],
          37,
          0,
          color,
          1.5,
        );
        if (p.side !== -1) ring(c, 0, 0, 28, color + "65", 1.2);
        c.restore();
      }
    }
    industry(c, s, ui) {
      if (!s.campaign) return;
      const large = E.construction.enabled(s), scale = large ? 1.8 : 1,
        rock = large ? LARGE_ORE_ROCK : ORE_ROCK;
      for (const m of s.campaign.mines) {
        if(m.resource === "matter") {
          c.save();c.translate(m.x,m.y-this.z(m.x,m.y));
          ellipse(c,0,0,48,30,"#1c2735");ellipse(c,0,0,33,21,"#60586f");
          for(let i=0;i<6;i++){const a=i*Math.PI/3,x=Math.cos(a)*26,y=Math.sin(a)*17;
            c.save();c.translate(x,y);plate(c,rock,0,7+(i%3)*3,a,{top:m.remaining?"#b4a1cb":"#6f687b",side:"#635a72",front:"#4d485b",edge:"#d5c3ed50"});c.restore();}
          if(ui.mode === "tactical"){c.font="10px Segoe UI";c.textAlign="center";c.fillStyle="#c6b8d9";
            c.fillText(m.remaining+" ◇ · "+E.development.miningStatus(s,m).used+"/2",0,54);}
          c.restore();continue;
        }
        if (!E.hasRelief(this.mapId))
          ellipse(c, m.x, m.y + 5, 34, 21, "#071b2866");
        else
          this.shadow(
            c,
            m.x,
            m.y,
            [
              [-24 * scale, -16 * scale],
              [24 * scale, -16 * scale],
              [30 * scale, 10 * scale],
              [0, 22 * scale],
              [-24 * scale, 14 * scale],
            ],
            14 * scale,
          );
        const left = m.remaining / m.stock;
        for (let i = 0; i < 7; i++) {
          const a = i * 2.4,
            x = m.x + Math.cos(a) * 22 * scale,
            y = m.y + Math.sin(a) * 13 * scale,
            height = (3 + left * (7 + (i % 3) * 5)) * (large ? 1.4 : 1);
          c.save();
          this.shadow(
            c,
            x,
            y,
            rock,
            height,
            a,
          );
          c.translate(x, y - this.z(x, y));
          plate(
            c,
            rock,
            0,
            height,
            a,
            {
              top: left ? "#b0b8a0" : "#526964",
              side: "#718b7d",
              front: "#526e67",
              edge: "#cfdbbd50",
            },
          );
          c.restore();
        }
        if (ui.mode === "tactical") {
          c.font = "10px Segoe UI";
          c.textAlign = "center";
          c.fillStyle = "#b1c8b8";
          const crew = E.development.logistics(s) ? E.development.miningStatus(s, m).used : null;
          c.fillText(String(m.remaining) + (crew !== null ? " · " + crew + "/6" : ""), m.x, m.y - this.z(m.x, m.y) + (large ? 54 : 34));
        }
      }
      for (const u of s.units) {
        if (
          u.hp <= 0 ||
          !u.rally ||
          ui.mode !== "tactical" ||
          (u.id !== ui.selectedBuilding && !ui.selectionIds?.includes(u.id))
        )
          continue;
        c.save();
        c.setLineDash([5, 8]);
        this.groundLine(
          c,
          [
            [u.x, u.y],
            [u.rally.x, u.rally.y],
          ],
          "#b2d6bf65",
          1,
        );
        c.restore();
        this.groundRing(c, u.rally.x, u.rally.y, 14, "#b2d6bf", 1.5);
      }
      const selectedBuilding = s.units.find(
        (u) => u.id === ui.selectedBuilding && u.hp > 0,
      );
      if (selectedBuilding?.construction && ui.mode === "tactical") {
        const b = E.construction.rect(selectedBuilding);
        this.groundLine(
          c,
          [
            [b.x, b.y],
            [b.x + b.w, b.y],
            [b.x + b.w, b.y + b.h],
            [b.x, b.y + b.h],
            [b.x, b.y],
          ],
          "#c8edda",
          2,
        );
      } else if (selectedBuilding && ui.mode === "tactical")
        this.groundRing(
          c,
          selectedBuilding.x,
          selectedBuilding.y,
          E.C[selectedBuilding.kind].r + 10,
          "#c8edda",
          2,
        );
      if (s.front) return;
      for (const camp of s.campaign.camps) {
        const source = s.units.find((u) => u.id === camp.source);
        if (!source || source.hp <= 0) continue;
        if (camp.warning > 0) {
          const pulse = ui.reduced ? 0 : Math.sin(s.t * 5) * 4;
          ring(c, source.x, source.y, 65 + pulse, "#e4a57a99", 2);
        }
        if (
          ui.mode === "tactical" &&
          this.camera.scale > 0.5 &&
          camp.reserve > 0
        ) {
          c.font = "10px Segoe UI";
          c.textAlign = "center";
          c.fillStyle = "#cca58c";
          c.fillText(
            "Резерв " + camp.reserve,
            source.x,
            source.y + E.C[source.kind].r + 33,
          );
        }
      }
    }
    strategy(c, s, ui) {
      const overview = ui.mode === "tactical",
        t = ui.reduced ? 0 : s.t;
      const posts = E.construction.enabled(s)
        ? s.units
            .filter((u) => u.kind === "outpost" && u.hp > 0)
            .map((u) => ({ x: u.x, y: u.y, id: u.site }))
        : E.pads(s);
      for (const p of posts) {
        c.save();
        c.translate(0, -this.z(p.x, p.y));
        const post = s.units.find(
          (u) => u.kind === "outpost" && u.site === p.id && u.hp > 0,
        );
        if (!post) {
          for (let i = 0; i < 4; i++)
            arc(
              c,
              p.x,
              p.y,
              32,
              (i * Math.PI) / 2 + 0.15,
              ((i + 1) * Math.PI) / 2 - 0.15,
              "#abcbb64a",
            );
          line(
            c,
            [
              [p.x - 7, p.y],
              [p.x + 7, p.y],
            ],
            "#abcbb65a",
          );
          line(
            c,
            [
              [p.x, p.y - 7],
              [p.x, p.y + 7],
            ],
            "#abcbb65a",
          );
        }
        if (post?.build === 0 && !E.support.enabled(s)) {
          if (overview) ring(c, p.x, p.y, 145, "#a9d9bb20");
          for (const u of s.units)
            if (
              u.team === 0 &&
              u.hp > 0 &&
              u.hp < E.C[u.kind].hp &&
              !["outpost", "base", "barracks", "foundry", "arsenal", "bunker", "logistics", "condenser"].includes(
                u.kind,
              ) &&
              u.repair === 0 &&
              E.dist(u, post) < 145 &&
              E.clear(u, post)
            ) {
              const start = [post.x, post.y - 35],
                end = [u.x, u.y - 15 - this.z(u.x, u.y) + this.z(p.x, p.y)],
                middle = [
                  (start[0] + end[0]) / 2,
                  (start[1] + end[1]) / 2 - 14,
                ];
              c.beginPath();
              c.moveTo(...start);
              c.quadraticCurveTo(...middle, ...end);
              c.strokeStyle = "#9adcc650";
              c.lineWidth = 1;
              c.stroke();
              const a = ui.reduced ? 0.5 : (t * 1.1 + u.id * 0.17) % 1,
                b = 1 - a;
              ellipse(
                c,
                b * b * start[0] + 2 * b * a * middle[0] + a * a * end[0],
                b * b * start[1] + 2 * b * a * middle[1] + a * a * end[1],
                1.5,
                1.2,
                "#b1edcf",
              );
            }
        }
        c.restore();
      }
      for (const cache of s.caches) {
        c.save();
        this.shadow(
          c,
          cache.x,
          cache.y,
          [
            [-14, -10],
            [14, -10],
            [14, 10],
            [-14, 10],
          ],
          12,
        );
        c.translate(cache.x, cache.y - this.z(cache.x, cache.y));
        if (!E.hasRelief(this.mapId))
          ellipse(c, 3, 4, 16, 11, "#0b202970");
        slab(c, 0, 0, 28, 20, 0, 3, 0, MAT.graphite);
        const gold = {
            top: "#b4ae88",
            front: "#7b8167",
            side: "#455e55",
            edge: "#d4d0a5",
          },
          open = cache.taken ? 1 : cache.charge;
        for (const side of [-1, 1]) {
          slab(
            c,
            side * (7 + open * 5),
            0,
            12,
            19,
            3 + open * 2,
            cache.taken ? 2 : 7,
            side * open * 0.15,
            gold,
          );
          seam(
            c,
            [
              [side * (7 + open * 5), -6],
              [side * (7 + open * 5), 6],
            ],
            11 + open * 2,
            0,
            "#e4d8ae",
            1.4,
          );
        }
        if (!cache.taken) {
          for (let i = 0; i < 3; i++)
            slab(c, -5 + i * 5, 0, 3, 12, 3, 3, 0, gold);
          lamp(c, 0, -1, 11, 0, 2, "#e0dcb6");
          if (cache.charge > 0)
            arc(
              c,
              0,
              0,
              22,
              -Math.PI / 2,
              -Math.PI / 2 + cache.charge * TAU,
              "#e3dcba",
              2,
            );
        }
        c.restore();
      }
      for (const terminal of s.terminals || [s.terminal])
        this.terminalPanel(c, { ...s, terminal }, ui);
    }
    terminalPanel(c, s, ui) {
      if (s.terminal.unknown) return;
      const t = s.t,
        terminal = s.terminal,
        { x, y } = terminal;
      c.save();
      this.shadow(
        c,
        x,
        y,
        [
          [-24, -18],
          [24, -18],
          [24, 18],
          [-24, 18],
        ],
        36,
      );
      c.translate(x, y - this.z(x, y));
      if (!E.hasRelief(this.mapId))
        ellipse(c, 3, 5, 27, 18, "#071d2670");
      slab(c, 0, 0, 48, 32, 0, 5, 0, MAT.dark);
      slab(c, 0, 0, 31, 24, 5, 10, 0, MAT.enemy);
      for (const side of [-1, 1]) {
        slab(c, side * 21, 0, 7, 28, 5, 19, 0, MAT.copper);
        seam(
          c,
          [
            [side * 21, -8],
            [side * 21, 8],
          ],
          25,
          0,
          "#3e4b47",
          2,
        );
      }
      plate(
        c,
        [
          [-13, -12],
          [13, -12],
          [16, 7],
          [-16, 7],
        ],
        15,
        5,
        0,
        MAT.graphite,
      );
      const color = terminal.window > 0 ? "#b6ebd2" : "#c6ab88";
      seam(
        c,
        [
          [-10, -8],
          [10, -8],
          [12, 3],
          [-12, 3],
          [-10, -8],
        ],
        21,
        0,
        "#6f999084",
      );
      for (let i = 0; i < 3; i++)
        seam(
          c,
          [
            [-7, -5 + i * 3],
            [5 - i * 2, -5 + i * 3],
          ],
          21,
          0,
          i === 0 ? color : "#6c9587",
          1,
        );
      if (terminal.channeling) {
        const scan = -7 + ((t * 12) % 10);
        seam(
          c,
          [
            [-10, scan],
            [10, scan],
          ],
          22,
          0,
          "#bef2d4",
          1.4,
        );
      }
      lamp(c, 0, 10, 16, 0, 1.8, color);
      if (terminal.charge || terminal.window)
        arc(
          c,
          0,
          0,
          36,
          -Math.PI / 2,
          -Math.PI / 2 +
            (terminal.channeling ? terminal.charge : terminal.window / 7) * TAU,
          "#bce4bb",
          2,
        );
      c.restore();
      if (terminal.window > 0 && s.units.some((u) => u.kind === "citadel")) {
        c.save();
        c.setLineDash([5, 13]);
        c.lineDashOffset = ui.reduced ? 0 : -t * 18;
        line(
          c,
          E.hasRelief(this.mapId)
            ? [
                this.p(x, y),
                this.p(
                  s.units.find((u) => u.kind === "citadel").x,
                  s.units.find((u) => u.kind === "citadel").y,
                ),
              ]
            : [
                [x, y],
                s.campaign
                  ? [1820, E.development.expedition(s) ? 1080 : 520]
                  : [1320, 320],
                [
                  s.units.find((u) => u.kind === "citadel").x,
                  s.units.find((u) => u.kind === "citadel").y,
                ],
              ],
          "#a9d8c057",
          1.2,
        );
        c.restore();
      }
    }
    relay(c, s, ui) {
      if (s.relay.unknown) return;
      const { x, y, online, charge } = s.relay,
        progress =
          s.relay.progress ??
          (online ? 1 : s.phase === 2 ? s.relay.stability : charge);
      c.save();
      this.shadow(
        c,
        x,
        y,
        [
          [-24, -18],
          [24, -18],
          [24, 18],
          [-24, 18],
        ],
        36,
      );
      c.translate(x, y - this.z(x, y));
      if (!E.hasRelief(this.mapId))
        ellipse(c, 4, 6, 43, 30, "#061d2770");
      ring(c, 0, 0, 43, online ? "#a3d9c947" : "#869a8a29");
      for (let i = 0; i < 3; i++) {
        const a = (i * TAU) / 3;
        slab(c, 24, 0, 26, 13, 0, 5, a, MAT.dark);
        slab(
          c,
          19 + progress * 5,
          0,
          15,
          11,
          5,
          11 + progress * 3,
          a,
          MAT.ally,
        );
        plate(
          c,
          [
            [11, -5],
            [29 + progress * 5, -9],
            [33 + progress * 5, 0],
            [29 + progress * 5, 9],
            [11, 5],
          ],
          18,
          4,
          a,
          MAT.ceramic,
        );
        seam(
          c,
          [
            [18, 0],
            [28 + progress * 5, 0],
          ],
          23,
          a,
          online ? "#b2edd2" : "#5b7d74",
          2,
        );
      }
      slab(c, 0, 0, 21, 21, 5, 23 + progress * 8, 0, MAT.ally);
      slab(c, 0, 0, 11, 11, 28 + progress * 8, 8, 0, MAT.graphite);
      ellipse(c, 0, -37 - progress * 8, 7, 4, "#192f36", "#a8bdb384");
      ellipse(
        c,
        0,
        -38 - progress * 8,
        3.5,
        2.5,
        online ? "#b9efda" : "#c6ad88",
      );
      if (charge)
        arc(
          c,
          0,
          0,
          51,
          -Math.PI / 2,
          -Math.PI / 2 + progress * TAU,
          "#b6f0d7",
          2,
        );
      c.restore();
    }
    effects(c, dt, ui, active, s) {
      for (const f of this.fx) {
        f.life += f.type === "order" ? dt : active ? dt : 0;
        const t = f.life / f.max;
        if (t > 1) continue;
        const color =
          f.intent === "attack" ? "#ff7771" : f.intent === "repair" || f.type === "repair-ready"
            ? "#99e6e2" : f.team ? "#e7aa87" : "#afe1cc";
        c.save();
        c.translate(0, -this.z(f.x, f.y));
        if (f.type === "shield-block") {
          c.globalAlpha = 1 - t;
          for (let i = 0; i < 3; i++) {
            const a = f.seed + i * TAU / 3, dx = Math.cos(a), dy = Math.sin(a), r = 2 + 7 * t;
            line(c, [[f.x+dx*r,f.y-19+dy*r],[f.x+dx*(r+3),f.y-19+dy*(r+3)]], "#e0f5d8", 1.3);
          }
        } else if (f.type === "field-heal") {
          const medic = s.units.find((u) => u.id === f.medic), patient = s.units.find((u) => u.id === f.patient);
          if (medic?.hp > 0 && medic.flash > 0 && patient?.hp > 0 && !medic.care && !patient.care &&
              E.dist(medic, patient) <= E.support.fieldCare.range) {
            const a = Math.atan2(patient.y-medic.y, patient.x-medic.x),
              x = medic.x + 19*Math.cos(a) - 8*Math.sin(a),
              y = medic.y + 19*Math.sin(a) + 8*Math.cos(a) - 20,
              endY = patient.y - 16 + this.z(f.x, f.y) - this.z(patient.x, patient.y);
            c.globalAlpha = (1 - t) * .85; c.setLineDash([4, 6]);
            line(c, [[x, y], [patient.x, endY]], "#a4e6e8", 1.7);
            c.setLineDash([]); ring(c, patient.x, endY, 3 + t * 5, "#a4e6e8", 1.2);
          }
        } else if (f.type === "destroy" || f.type === "blast") {
          const heavy =
              f.type === "blast" ||
              ["citadel", "base", "jammer"].includes(f.kind),
            r = f.kind === "grenade" ? f.radius - 7 : heavy ? 65 : 34;
          c.globalAlpha = (1 - t) * 0.32;
          ellipse(
            c,
            f.x + 7 * t,
            f.y - 9 - 22 * t,
            r * (0.2 + t * 0.65),
            r * (0.12 + t * 0.3),
            "#182c33",
          );
          c.globalAlpha = (1 - t) ** 2 * 0.65;
          ring(c, f.x, f.y, 7 + t * r, "#c5ac87", 1.2);
          if (t < 0.17) {
            c.globalAlpha = (0.17 - t) * 3;
            ellipse(c, f.x, f.y - 8, 8 + t * 55, 5 + t * 32, "#f0d7aa");
          }
          for (let i = 0; i < 7; i++) {
            const a = i * 2.4 + f.seed,
              d = (14 + (i % 3) * 12) * t,
              xx = f.x + Math.cos(a) * d,
              yy = f.y + Math.sin(a) * d - Math.sin(t * Math.PI) * 18;
            c.globalAlpha = (1 - t) * 0.7;
            line(
              c,
              [
                [xx, yy],
                [
                  xx + Math.cos(a) * 5 * (1 - t),
                  yy + Math.sin(a) * 5 * (1 - t),
                ],
              ],
              i % 2 ? "#bac0a9" : "#e8b994",
              1.2,
            );
          }
        } else if (f.type === "hit" || f.type === "spark") {
          c.globalAlpha = (1 - t) * 0.8;
          for (let i = 0; i < 4; i++) {
            const a = i * 2.1 + f.seed;
            line(
              c,
              [
                [f.x + Math.cos(a) * t * 4, f.y - 12 + Math.sin(a) * t * 4],
                [f.x + Math.cos(a) * t * 19, f.y - 12 + Math.sin(a) * t * 19],
              ],
              color,
              i === 0 ? 1.8 : 1,
            );
          }
        } else if (f.type === "dash") {
          c.translate(f.x, f.y - 10);
          c.rotate(f.angle || 0);
          c.globalAlpha = (1 - t) * 0.22;
          poly(
            c,
            [
              [-8, -7],
              [-16 - t * 40, -3],
              [-16 - t * 40, 3],
              [-8, 7],
            ],
            "#b3e7d6",
          );
        } else if (f.type === "collect" || f.type === "salvage") {
          c.globalAlpha = (1 - t) * 0.8;
          for (let i = 0; i < 3; i++)
            poly(
              c,
              [
                [f.x - 7 + i * 7, f.y - 12 - t * 24],
                [f.x - 4 + i * 7, f.y - 15 - t * 24],
                [f.x - 1 + i * 7, f.y - 12 - t * 24],
                [f.x - 4 + i * 7, f.y - 9 - t * 24],
              ],
              "#ddd5ad",
            );
        } else if (f.type === "repair-ready") {
          c.globalAlpha = (1 - t) * 0.7;
          ring(c, f.x, f.y, 18 + t * 22, color, 1.2);
          line(c, [[f.x - 5, f.y - 3], [f.x - 1, f.y + 1], [f.x + 7, f.y - 7]], color, 2);
        } else if (f.type === "shield") {
          c.globalAlpha = (1 - t) * 0.55;
          arc(c, f.x, f.y, 65, f.seed, f.seed + Math.PI * 0.7, "#e7bc95", 2);
        } else {
          c.globalAlpha = (1 - t) * 0.65;
          const r =
            f.type === "order"
              ? 14 + t * 22
              : f.type === "breach"
                ? 24 + t * 50
                : 20 + t * 70;
          for (let i = 0; i < 3; i++)
            arc(
              c,
              f.x,
              f.y,
              r,
              (i * TAU) / 3 + 0.1,
              (i * TAU) / 3 + 1.8,
              color,
              1.4,
            );
          if (f.type === "order")
            line(
              c,
              [
                [f.x - 6, f.y],
                [f.x + 6, f.y],
              ],
              "#d1eee0",
              1.5,
            );
        }
        c.restore();
      }
      this.fx = this.fx.filter((f) => f.life < f.max);
    }
    debris(c) {
      for (const scar of this.scars) {
        c.save();
        c.translate(0, -this.z(scar.x, scar.y));
        ellipse(c, scar.x, scar.y, scar.r, scar.r * 0.5, "#071b2524");
        for (let i = 0; i < 3; i++) {
          const a = scar.seed + i * 2.4,
            r = scar.r * (0.3 + i * 0.15);
          line(
            c,
            [
              [scar.x + Math.cos(a) * r, scar.y + Math.sin(a) * r * 0.6],
              [
                scar.x + Math.cos(a) * (r + 4),
                scar.y + Math.sin(a) * (r + 4) * 0.6,
              ],
            ],
            "#71837c40",
            1.5,
          );
        }
        c.restore();
      }
    }
    reset(s) {
      this.contourMemo = null;
      this.ringPaths = null;
      this.floorImages.clear();
      this.floorPixels = 0;
      this.memoryKey = null;
      this.memoryAnchor = null;
      this.memoryTransform = null;
      this.memoryNeedsRefine = false;
      this.fx = [];
      this.poses.clear();
      this.modelDeaths.clear();
      this.modelExits.clear();
      this.modelCargo.clear();
      this.modelDeliveries.clear();
      this.modelClock = s?.t || 0;
      this.unitSprites.clear();
      this.shadowShapes?.clear();
      this.spritePixels = 0;
      this.scars = [];
      this.effectSerial = 0;
      this.shake = 0;
      if (s) {
        const h = E.hero(s);
        this.camera.x = h.x;
        this.camera.y = h.y - E.elevation(h.x, h.y, E.map(s));
        this.tactical = {
          overview: !s.campaign,
          x: h.x,
          y: h.y - E.elevation(h.x, h.y, E.map(s)),
          zoom: 0.95,
        };
      }
    }
    focus(x, y) {
      delete this.tactical.anchorY;
      delete this.tactical.frameIds;
      this.tactical.overview = false;
      this.tactical.x = x;
      this.tactical.y = y - this.z(x, y);
    }
    pan(x, y) {
      if (x || y) delete this.tactical.frameIds;
      if (this.tactical.overview) {
        this.tactical.overview = false;
        this.tactical.x = this.camera.x;
        this.tactical.y = this.camera.y;
      }
      this.tactical.x += x;
      this.tactical.y += y;
      this.camera.x += x;
      this.camera.y += y;
    }
    // A group can require more room than the full-map fit accounts for
    // (notably the floating minimap). Zooming out must never zoom back in.
    zoomFloor() {
      return Math.min(this.fitScale || .1, this.tactical.frameZoom || Infinity);
    }
    // A touch gesture pins the projected terrain under the midpoint. Both
    // fingers are dispatched separately and several events can arrive before
    // the next draw, so measure from the original span, never a partial frame.
    beginPinch(a, b) {
      return {
        span: Math.max(12, Math.hypot(a.x - b.x, a.y - b.y)),
        scale: this.camera.scale,
        x: this.camera.x + ((a.x + b.x) / 2 - this.origin.x) / this.camera.scale,
        y: this.camera.y + ((a.y + b.y) / 2 - this.origin.y) / (this.camera.scale * Y),
      };
    }
    pinchAt(anchor, a, b) {
      const span = Math.max(12, Math.hypot(a.x - b.x, a.y - b.y)),
        scale = E.clamp(anchor.scale * span / anchor.span, this.zoomFloor(), 1.7);
      delete this.tactical.frameIds;
      this.tactical.overview = false;
      this.camera.scale = this.tactical.zoom = scale;
      this.camera.x = this.tactical.x = anchor.x - ((a.x + b.x) / 2 - this.origin.x) / scale;
      this.camera.y = this.tactical.y = anchor.y - ((a.y + b.y) / 2 - this.origin.y) / (scale * Y);
    }
    zoomAt(factor, x, y) {
      const anchor = this.world(x, y),
        next = E.clamp(this.camera.scale * factor, this.zoomFloor(), 1.7);
      if (!this.tactical.overview && next === this.tactical.zoom) return;
      delete this.tactical.frameIds;
      this.tactical.overview = false;
      this.tactical.zoom = next;
      this.tactical.x = anchor.x - (x - this.origin.x) / next;
      this.tactical.y =
        anchor.y -
        this.z(anchor.x, anchor.y) -
        (y - this.origin.y) / (next * Y);
    }
    pose(u, s, ui) {
      return root.SignalUnitModels.motion(this.poses, u, s.t, ui.reduced);
    }
    wall(c, b, fog, kind) {
      c.save();
      this.occlude(
        c,
        b.x + b.w / 2,
        b.y + b.h / 2,
        this.z(b.x + b.w / 2, b.y + b.h / 2),
        b.w / 2 + 80,
      );
      if (!E.hasRelief(this.mapId)) {
        c.save();
        if (fog) this.fogClip(c, fog, kind);
        ellipse(
          c,
          b.x + b.w / 2 + 13,
          b.y + b.h / 2 + 20,
          b.w * 0.63,
          b.h * 0.55,
          "#06192270",
        );
        c.restore();
      }
      c.translate(
        b.x + b.w / 2,
        b.y + b.h / 2 - this.z(b.x + b.w / 2, b.y + b.h / 2),
      );
      const tall = b.h > b.w;
      slab(c, 0, 0, b.w, b.h, 0, 13, 0, MAT.graphite);
      slab(c, 0, 0, b.w - 6, b.h - 6, 13, 28, 0, MAT.deck);
      slab(c, 0, 0, b.w - 20, b.h - 18, 41, 7, 0, {
        ...MAT.deck,
        top: "#627771",
      });
      if (tall) {
        for (let y = -b.h / 2 + 24; y < b.h / 2 - 14; y += 25) {
          slab(c, 0, y, b.w - 34, 11, 48, 5, 0, MAT.dark);
          seam(
            c,
            [
              [-b.w / 2 + 19, y - 4],
              [b.w / 2 - 19, y - 4],
            ],
            54,
            0,
            "#8a9c8748",
          );
        }
        for (const x of [-b.w / 2 + 7, b.w / 2 - 7])
          slab(c, x, 0, 6, b.h - 12, 20, 32, 0, MAT.ally);
      } else {
        for (const x of [-b.w * 0.26, b.w * 0.26]) {
          slab(c, x, 0, b.w * 0.34, b.h - 36, 48, 5, 0, MAT.graphite);
          for (let y = -b.h / 2 + 23; y < b.h / 2 - 20; y += 8)
            seam(
              c,
              [
                [x - b.w * 0.14, y],
                [x + b.w * 0.14, y],
              ],
              54,
              0,
              "#74877d70",
            );
        }
      }
      for (const x of [-b.w / 2 + 14, b.w / 2 - 14]) {
        slab(c, x, b.h / 2 - 3, 9, 6, 8, 19, 0, MAT.dark);
        lamp(c, x, b.h / 2 + 1, 22, 0, 1.5, "#b9b99a");
      }
      seam(
        c,
        [
          [-b.w / 2 + 10, -b.h / 2 + 8],
          [-b.w / 2 + 34, -b.h / 2 + 8],
        ],
        49,
        0,
        "#cfcca067",
        2,
      );
      c.restore();
    }
    danger(c, area, remaining, reduced, time) {
      c.save();
      const active = area.active,
        color = active ? "#f5bd85" : "#efa686";
      c.lineWidth = 1.8;
      c.strokeStyle = color;
      c.fillStyle = active ? "#efa15d38" : "#eea08216";
      if (area.kind === "sector") {
        poly(
          c,
          this.groundPoints(area.points.map((p) => [p.x, p.y])),
          c.fillStyle,
          color,
        );
        if (active) {
          c.globalAlpha = 0.4;
          for (let i = 2; i < area.points.length - 1; i += 3) {
            const o = area.points[0],
              p = area.points[i],
              phase = reduced ? 0.7 : (time * 2 + i / 24) % 1;
            line(
              c,
              [
                this.p(
                  o.x + (p.x - o.x) * phase * 0.4,
                  o.y + (p.y - o.y) * phase * 0.4,
                ),
                this.p(o.x + (p.x - o.x) * phase, o.y + (p.y - o.y) * phase),
              ],
              "#f6cf93",
              3,
            );
          }
        }
      } else {
        if (area.points)
          poly(
            c,
            this.groundPoints(area.points.map((p) => [p.x, p.y])),
            c.fillStyle,
            color,
          );
        else
          ellipse(
            c,
            area.x,
            area.y,
            area.radius,
            area.radius,
            c.fillStyle,
            color,
          );
        c.translate(0, -this.z(area.x, area.y));
        c.setLineDash([5, 6]);
        ring(
          c,
          area.x,
          area.y,
          Math.max(5, area.radius * (1 - remaining)),
          "#f4c09c",
          1,
        );
        c.setLineDash([]);
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2;
          line(
            c,
            [
              [
                area.x + Math.cos(a) * (area.radius - 9),
                area.y + Math.sin(a) * (area.radius - 9),
              ],
              [
                area.x + Math.cos(a) * (area.radius + 4),
                area.y + Math.sin(a) * (area.radius + 4),
              ],
            ],
            color,
            2,
          );
        }
      }
      c.restore();
    }
    placementOverlay(c, s, placement) {
      const preview = placement.result?.preview;
      if (!preview) return;
      const b = E.construction.rect(preview),
        good = placement.result.allowed,
        color = good ? "#8ff6e4" : "#ffad92",
        fill = good ? "#6ee9d829" : "#e16b5954";
      c.save();
      if (s.fog) this.fogClip(c, s.fog, "visible");
      const world = E.map(s),
        corners = [
          [0, 0],
          [innerWidth, 0],
          [0, innerHeight],
          [innerWidth, innerHeight],
        ].map(([x, y]) => this.world(x, y)),
        minX = Math.max(
          0,
          Math.floor(Math.min(...corners.map((p) => p.x)) / 40) * 40 - 80,
        ),
        maxX = Math.min(world.W, Math.max(...corners.map((p) => p.x)) + 80),
        minY = Math.max(
          0,
          Math.floor(Math.min(...corners.map((p) => p.y)) / 40) * 40 - 200,
        ),
        maxY = Math.min(world.H, Math.max(...corners.map((p) => p.y)) + 200);
      c.beginPath();
      for (let y = minY; y < maxY; y += 40)
        for (let x = minX; x < maxX; x += 40) {
          const z = this.z(x + 20, y + 20);
          if (
            E.terrainFor(this.mapId).level(x + 20, y + 20) < 0 ||
            [
              [1, 1],
              [39, 1],
              [39, 39],
              [1, 39],
            ].some(([dx, dy]) => this.z(x + dx, y + dy) !== z)
          )
            continue;
          c.rect(x, y - z, 40, 40);
        }
      c.strokeStyle = "#bbdae62c";
      c.lineWidth = 1 / Math.max(0.6, this.camera.scale);
      c.stroke();
      for (let y = b.y; y < b.y + b.h; y += 40)
        for (let x = b.x; x < b.x + b.w; x += 40) {
          const z = this.z(x + 20, y + 20);
          c.fillStyle = fill;
          c.fillRect(x + 1, y - z + 1, 38, 38);
        }
      this.groundLine(
        c,
        [
          [b.x, b.y],
          [b.x + b.w, b.y],
          [b.x + b.w, b.y + b.h],
          [b.x, b.y + b.h],
          [b.x, b.y],
        ],
        color,
        2.5,
      );
      const e = E.construction.exit(preview),
        dir = E.construction.direction(preview),
        tip = { x: e.x + dir.x * 25, y: e.y + dir.y * 25 };
      if (preview.kind === "outpost" && preview.site) {
        const mine =
          s.campaign.mines.find((m) => m.id === preview.site) ||
          s.fog?.memory.campaign.mines.find((m) => m.id === preview.site);
        if (mine) {
          c.setLineDash([5, 5]);
          this.groundLine(
            c,
            [
              [e.x, e.y],
              ...(placement.result.oreRoute?.length
                ? placement.result.oreRoute.map((p) => [p.x, p.y])
                : [[mine.x, mine.y]]),
            ],
            "#e6c77dbb",
            1.5,
          );
          c.setLineDash([]);
          this.groundRing(c, mine.x, mine.y, E.construction.ore.radius + 5, "#e6c77d", 2);
          c.setLineDash([5, 6]);
          this.groundRing(c, mine.x, mine.y, E.construction.ore.setback,
            placement.result.reason === "ore-clearance" ? "#ef9b84" : "#e6c77d88", 1.5);
          c.setLineDash([]);
        }
      }
      this.groundLine(
        c,
        [
          [e.x - dir.x * 20, e.y - dir.y * 20],
          [tip.x, tip.y],
          [tip.x - dir.x * 12 - dir.y * 9, tip.y - dir.y * 12 + dir.x * 9],
        ],
        color,
        2,
      );
      this.groundLine(
        c,
        [
          [tip.x, tip.y],
          [tip.x - dir.x * 12 + dir.y * 9, tip.y - dir.y * 12 - dir.x * 9],
        ],
        color,
        2,
      );
      if (good) {
        const worker = placement.result.builder,
          route = placement.result.route;
        c.setLineDash([5, 7]);
        this.groundLine(
          c,
          [[worker.x, worker.y], ...route.map((p) => [p.x, p.y])],
          "#b8edce90",
          1.5,
        );
      }
      c.restore();
    }
    constructionModel(c, u, s, ui) {
      const shape = E.construction.shape(u),
        frame = {
          w: shape[0] * 40,
          h: shape[1] * 40,
          // Local +Y is the service apron; a quarter turn points it east.
          a: (-u.construction.turn * Math.PI) / 2,
          progress:
            u.hp <= 0
              ? 0
              : Math.max(
                  0,
                  Math.min(
                    1,
                    1 - (u.build || 0) / E.development.items(s)[u.kind].time,
                  ),
                ),
        },
        box = E.construction.rect(u);
      c.save();
      c.translate(u.x, u.y - this.z(u.x, u.y));
      unitModels.draw(
        c,
        u,
        s,
        ui,
        { phase: 0, move: 0, angle: u.angle || 0 },
        this.muzzle,
        frame,
        this.doorOpening(u, s),
        this.deliveryOpening(u, s),
        { activity: this.workerActivity.get(u.id), crew: this.buildingActivity.get(u.id) || [], garrison: this.garrisonActivity.get(u.id) || [], patients: this.infirmaryActivity.get(u.id) || [] },
      );
      if (u.hit > 0 && !ui.reduced && !ui.memory && u.hp > 0)
        seam(
          c,
          [
            [-frame.w * 0.24, frame.h * 0.2],
            [frame.w * 0.24, frame.h * 0.2],
          ],
          7,
          frame.a,
          "#d5efdb90",
          1.5,
        );
      c.restore();
      if (u.hp > 0 && (u.hp < E.C[u.kind].hp || ui.mode === "tactical")) {
        const x = u.x - 27,
          y = box.y + box.h - this.z(u.x, u.y) + 9;
        c.fillStyle = "#132e32";
        c.fillRect(x, y, 54, 4);
        c.fillStyle = u.build > 0 ? "#dbb190" : "#a9d9bf";
        c.fillRect(
          x,
          y,
          54 * (u.build > 0 ? frame.progress : u.hp / E.C[u.kind].hp),
          4,
        );
      }
    }
    unit(c, u, s, ui) {
      const opacity = this.wreckOpacity(u, s);
      if (!opacity) return;
      c.save();
      c.globalAlpha *= opacity;
      try {
        this.occlude(c, u.x, u.y, this.z(u.x, u.y), E.C[u.kind].r + 70);
        const pose = ui.memory
          ? { phase: 0, move: 0, angle: u.angle }
          : this.pose(u, s, ui);
        if (
          E.hasRelief(this.mapId) &&
          (E.C[u.kind].speed > 0 || u.kind === "outpost") &&
          u.hp > 0 &&
          u.kind !== "drone"
        )
          this.unitSprite(c, u, s, ui, pose);
        else this.unitModel(c, u, s, ui, pose);
      } finally {
        c.restore();
      }
    }
    unitSprite(c, u, s, ui, pose) {
      // A completed idle extractor can reuse its exact image. Real delivery,
      // production, construction and repair keep the articulated vector path.
      if(u.kind === "outpost" && (u.build>0 || u.jobs?.length ||
        this.buildingActivity.get(u.id)?.length || this.doorOpening(u,s)>0 ||
        this.deliveryOpening(u,s)>0))return this.unitModel(c,u,s,ui,pose);
      const footprint = u.construction ? E.construction.rect(u) : null,
        halfWidth = footprint ? footprint.w/2+24 : 100,
        upper = footprint ? footprint.h/2+70 : 128,
        lower = footprint ? footprint.h/2+32 : 64,
        m = c.getTransform(),
        x = u.x * m.a + m.e,
        y = (u.y - this.z(u.x, u.y)) * m.d + m.f,
        left = Math.floor(x - halfWidth * m.a),
        top = Math.floor(y - upper * m.d),
        width = Math.ceil(x + halfWidth * m.a) - left,
        height = Math.ceil(y + lower * m.d) - top,
        key = JSON.stringify([
          u.kind,
          u.kind === "outpost" ? [u.construction?.turn,ui.memory,
            !ui.memory && this.infirmaryActivity.get(u.id)?.some(v=>v.care.inside)] : null,
          u.team,
          u.angle,
          [
            pose.phase,
            pose.move,
            pose.settle,
            pose.angle,
            pose.direction,
            pose.cycle,
            ["tank", "mortar", "armored", "artillery"].includes(u.kind)
              ? [pose.left, pose.right, pose.turn]
              : null,
          ],
          u.hp,
          u.defense,
          u.guard ? [u.guard.angle, u.guard.lift, u.guard.pulse > 0] : null,
          u.kind === "grenadier" ? [u.grenadeAim?.remaining ?? 0, u.cool] : null,
          u.kind === "medic" ? u.flash > 0 : ui.reduced ? 0 : u.flash,
          !ui.reduced && u.hit > 0,
          u.wind > 0,
          ["runner", "rocket", "flamer", "bomber"].includes(u.kind) &&
          (u.wind > 0 || u.combat?.mode === "aim")
            ? [u.combat?.time ?? u.wind, u.combat?.total]
            : null,
          u.wind > 0 && u.target
            ? Math.atan2(u.target.y - u.y, u.target.x - u.x)
            : null,
          u.combat?.angle,
          u.combat?.mode,
          ui.mode === "tactical",
          ui.reduced,
          u.kind === "hero"
            ? [
                ui.aim && Math.atan2(ui.aim.y - u.y, ui.aim.x - u.x),
                s.dashT > 0,
                s.reload,
                s.terminal?.channeling,
                s.terminals?.some((p) => p.channeling),
              ]
            : null,
          u.kind === "scout" && !ui.reduced ? s.t : null,
          u.kind === "rocket" ? u.cool > E.C.rocket.rate * 0.5 : null,
          m.a,
          m.d,
          x - left,
          y - top,
          width,
          height,
        ]);
      let sprite = this.unitSprites.get(u.id);
      if (!sprite) {
        sprite = { canvas: null, pixels: 0 };
        this.unitSprites.set(u.id, sprite);
      }
      sprite.lastUsed = this.spriteFrame;
      if (sprite.key !== key && sprite.pending !== key) {
        // A walking/turning model normally changes every frame. Rasterizing it
        // into a new image only to copy it once adds work and GPU synchronisation.
        // Admit exact poses after a repeat; draw changing poses as the same vectors.
        sprite.pending = key;
        // Retain the previous exact pose for a quick camera return. Its raster
        // is expendable under memory pressure, unlike a stable visible model.
        this.unitModel(c, u, s, ui, pose);
      } else {
        if (sprite.key !== key) {
          if (this.spritePixels + width * height - sprite.pixels > 8 * 1024 * 1024)
            for (const [id, old] of this.unitSprites) {
              if (old === sprite || (!old.pixels) ||
                  (old.lastUsed >= (this.spriteFrame || 0) - 1 && old.key === old.pending)) continue;
              this.spritePixels -= old.pixels;
              this.unitSprites.delete(id);
              if (this.spritePixels + width * height - sprite.pixels <= 8 * 1024 * 1024) break;
            }
          if (this.spritePixels + width * height - sprite.pixels > 8 * 1024 * 1024) {
            this.unitModel(c, u, s, ui, pose);
            return;
          }
          const canvas = (sprite.canvas ||= document.createElement("canvas"));
          if (canvas.width !== width || canvas.height !== height) {
            this.spritePixels -= sprite.pixels;
            canvas.width = width;
            canvas.height = height;
            sprite.pixels = width * height;
            this.spritePixels += sprite.pixels;
          }
          const b = canvas.getContext("2d");
          b.setTransform(1, 0, 0, 1, 0, 0);
          b.clearRect(0, 0, width, height);
          b.setTransform(m.a, 0, 0, m.d, m.e - left, m.f - top);
          this.unitModel(b, u, s, ui, pose);
          sprite.key = key;
        }
        // Rasterize at the current physical pixel scale and fractional position;
        // the final integer blit does not rescale or blur the original artwork.
        c.save();
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.drawImage(sprite.canvas, left, top);
        c.restore();
      }
      this.unitSprites.delete(u.id);
      this.unitSprites.set(u.id, sprite);
      while (
        this.spritePixels > 8 * 1024 * 1024 ||
        this.unitSprites.size > 1024
      ) {
        const id = this.unitSprites.keys().next().value;
        this.spritePixels -= this.unitSprites.get(id).pixels;
        this.unitSprites.delete(id);
      }
    }
    unitModel(c, u, s, ui, pose) {
      if(['carrier','archive-gate','power-node','archive-depot'].includes(u.kind))return this.archiveModel(c,u,s);
      if (u.construction) return this.constructionModel(c, u, s, ui);
      const def = E.C[u.kind],
        r = def.r,
        rawPose =
          pose ||
          (ui.memory
            ? { phase: 0, move: 0, angle: u.angle || 0 }
            : this.pose(u, s, ui)),
        onRamp =
          E.hasRelief(this.mapId) &&
          def.speed &&
          !Number.isInteger(E.terrainFor(this.mapId).level(u.x, u.y)),
        p = onRamp
          ? {
              ...rawPose,
              ground: {
                x: (this.z(u.x + 8, u.y) - this.z(u.x - 8, u.y)) / 16,
                y: (this.z(u.x, u.y + 8) - this.z(u.x, u.y - 8)) / 16,
              },
            }
          : rawPose;
      c.save();
      if (!E.hasRelief(this.mapId)) {
        c.save();
        if (s.fog) this.fogClip(c, s.fog, ui.memory ? "explored" : "visible");
        ellipse(c, u.x + 4, u.y + 7, r * 1.25, r * 0.85, "#07192270");
        ellipse(c, u.x + 1, u.y + 3, r * 0.86, r * 0.63, "#06141c70");
        c.restore();
      }
      c.translate(u.x, u.y - this.z(u.x, u.y));
      unitModels.draw(
        c,
        u,
        s,
        ui,
        p,
        this.muzzle,
        null,
        this.doorOpening(u, s),
        this.deliveryOpening(u, s),
        { activity: this.workerActivity.get(u.id), crew: this.buildingActivity.get(u.id) || [], garrison: this.garrisonActivity.get(u.id) || [], patients: this.infirmaryActivity.get(u.id) || [] },
      );
      if (u.hp > 0 && u.hit > 0 && !ui.reduced && !ui.memory)
        ring(c, 0, 0, r + 3, u.team ? "#f0c9a780" : "#c1f2d980", 1.5);
      c.restore();
      if (u.hp > 0 && (u.hp < def.hp || ui.mode === "tactical")) {
        c.save();
        c.translate(u.x, u.y - this.z(u.x, u.y) + r + 11);
        c.fillStyle = "#102832";
        c.fillRect(-r, 0, r * 2, 3);
        c.fillStyle = u.team ? "#d29c83" : "#9cd8c7";
        c.fillRect(-r, 0, (r * 2 * Math.max(0, u.hp)) / def.hp, 3);
        c.restore();
      }
    }
    archiveFacility(c,p,s){
      c.save();if(s.fog)this.fogClip(c,s.fog,'visible');c.translate(p.x,p.y-this.z(p.x,p.y));
      if(p.dock){
        c.fillStyle='#213a47';c.fillRect(-50,-65,100,130);
        for(const side of [-1,1]){c.fillStyle='#7694a3';c.fillRect(side*43-4,-65,8,130);c.fillStyle=s.east.upload===1?'#a4edd9':'#89c5e2';c.fillRect(side*43-1,-45,2,90);}
        c.fillStyle='#90afbb';c.fillRect(60,-40,16,18);
      }else {c.fillStyle='#263e4d';c.fillRect(-11,-11,22,22);c.fillStyle=s.east.service?'#a4edd9':'#dbad88';c.fillRect(-7,-8,14,5);}
      c.restore();
    }
    archiveModel(c,u,s){
      if(u.hp<=0&&u.kind==='archive-gate')return;
      c.save();c.translate(u.x,u.y-this.z(u.x,u.y));
      const shell=MAT.ceramic,dark=MAT.graphite,a=u.angle||0,live=u.hp>0;
      if(u.kind==='carrier'){
        for(const side of [-1,1])slab(c,0,side*18,48,9,2,7,a,dark);
        slab(c,0,0,46,31,7,8,a,dark);slab(c,-5,0,33,27,15,12,a,live?shell:MAT.deck);
        for(const x of [-16,5])slab(c,x,0,4,31,16,13,a,MAT.ally);
        plate(c,[[10,-13],[19,-9],[24,-4],[24,4],[19,9],[10,13]],14,9,a,shell);
        slab(c,17,0,6,14,23,1,a,dark);
        seam(c,[[-5,-5],[-5,5]],28,a,live?'#83d9f0':'#dca785',3.5);
      }else if(u.kind==='archive-gate'){
        for(const side of [-1,1]){
          slab(c,0,side*58,24,114,0,36,0,MAT.enemy);
          for(const y of [-38,0,38])slab(c,0,side*58+y,27,9,31,8,0,MAT.copper);
        }
      }else if(u.kind==='power-node'){
        const z=live?24:11;
        slab(c,0,0,72,72,0,8,0,dark);slab(c,0,0,53,53,8,z-8,0,MAT.enemy);
        for(const side of [-1,1])slab(c,side*22,0,12,49,z-3,live?15:5,0,MAT.copper);
        lamp(c,0,0,z+1,0,8,s.east?.power?dark.top:'#83d9f0');
      }else{
        const z=live?41:16;
        slab(c,0,0,148,148,0,8,0,dark);slab(c,0,-10,133,115,8,z-8,0,MAT.enemy);
        for(const side of [-1,1])slab(c,side*42,-10,24,70,z,live?7:3,0,MAT.copper);
        slab(c,0,-8,40,62,z,5,0,dark);
        for(const y of [-22,-8,6])slab(c,0,y,32,6,z+5,2,0,MAT.enemy);
      }
      c.fillStyle='#12232e';c.fillRect(-28,32,56,4);c.fillStyle=u.hp<=0?'#e2ae83':'#8cdbec';c.fillRect(-28,32,56*Math.max(0,u.hp)/E.C[u.kind].hp,4);
      c.restore();
    }
    // Keep signal waypoints legible at tactical zoom without drawing a
    // single hidden unit, building or contour underneath a reported position.
    frontMarkers(s,ui){
      if(ui.mode==="menu" || ui.placement || ui.modelPreview || s.status!=="playing")return;
      const c=this.c,F=E.front,f=s.front,scale=this.camera.scale,
        task=s.observationTask||E.objective(s),
        area=ui.mapArea||{x:0,y:0,right:this.width,bottom:this.height},
        mini=ui.minimapRect, chart=ui.mode==="tactical"&&scale<.125,
        tight=this.width<560, gold="#ffcf83", mint="#8af2d4", ice="#aac1e4", coral="#ff997e";
      c.save();
      c.setTransform(this.dpr,0,0,this.dpr,0,0);
      c.font="600 "+(tight?10:11)+"px Segoe UI, sans-serif";
      c.textAlign="center";c.textBaseline="middle";
      const inArea=(x,y,r=8)=>x>=area.x+r&&x<=area.right-r&&y>=area.y+r&&y<=area.bottom-r&&
        !(mini&&x>mini.left-r&&x<mini.right+r&&y>mini.top-r&&y<mini.bottom+r);
      const label=(x,y,title,color,amount)=>{
        const w=Math.ceil(c.measureText(title).width)+14;
        x=Math.round(E.clamp(x,area.x+w/2+2,area.right-w/2-2));
        y=Math.round(E.clamp(y,area.y+11,area.bottom-11));
        if(!inArea(x,y))return;
        c.fillStyle="#09152bef";c.fillRect(x-w/2,y-10,w,20);
        c.fillStyle=color;c.fillText(title,x,y);
        if(Number.isFinite(amount)){
          c.fillStyle="#455477";c.fillRect(x-w/2,y+9,w,2);
          c.fillStyle=color;c.fillRect(x-w/2,y+9,Math.ceil(w*amount),2);
        }
      };
      const pin=(x,y,tint,index)=>{
        c.save();c.translate(Math.round(x),Math.round(y));
        c.strokeStyle=tint;c.fillStyle="#101e39";c.lineWidth=1.6;
        c.beginPath();c.moveTo(0,-10);c.lineTo(10,0);c.lineTo(0,10);c.lineTo(-10,0);
        c.closePath();c.fill();c.stroke();c.fillStyle=tint;
        if(index)c.fillText(String(index),0,.5);else c.fillRect(-2,-2,4,4);
        c.restore();
      };
      const at=p=>this.screen(p.x,p.y);
      // Radio coordinates are public. The schematic never draws terrain,
      // shortcuts, production or unit positions from the unobserved world.
      if(chart){
        const nodes=F.stops.map(at);
        c.lineWidth=1.5;
        let last=at({x:320,y:2560});
        for(const [i,n] of nodes.entries()){
          const color=i<f.stage?mint:i===f.stage?gold:ice;
          c.strokeStyle=color;c.globalAlpha=i<=f.stage ? .82 : .48;
          c.setLineDash(i<f.stage?[]:[4,5]);c.beginPath();c.moveTo(last.x,last.y);
          c.lineTo(n.x,n.y);c.stroke();c.globalAlpha=1;c.setLineDash([]);
          if(inArea(n.x,n.y)){
            pin(n.x,n.y,color,i+1);
            label(n.x,n.y+(i%2?25:-25),F.stages[i].name,color);
          }
          last=n;
        }
        c.restore();
        return;
      }
      const same=(a,b)=>a.x===b.x&&a.y===b.y;
      const locations=task.points||[task.target], links=F.destinations(s,task);
      const marked=links.slice();
      if(f.radio){
        const origin=F.bases[f.radio.index];
        marked.push({...origin,name:origin.name},{...f.radio.goal,name:"Цель атаки"});
      }
      const focus=this.tactical.signal;
      if(focus && !marked.some(p=>same(p,focus)))marked.push(focus);
      if(ui.mode==="tactical")for(const p of marked){
        if(!p.name || locations.some(t=>same(t,p)) || F.stops.some(t=>same(t,p)))continue;
        const {x,y}=at(p);
        if(!inArea(x,y,12) || s.units.some(u=>u.hp>0 && same(u,p)))continue;
        const color=links.includes(p)?gold:coral;
        pin(x,y,color);
        label(x,y-24,p.name,color);
      }
      for(const [i,p] of F.stops.entries()){
        if(locations.some(t=>same(t,p)))continue;
        const {x,y}=at(p);
        if(ui.mode!=="tactical"||!inArea(x,y,15))continue;
        if(!E.explored(s,0,p))pin(x,y,i===f.stage?gold:ice,i+1);
        label(x,y-(E.explored(s,0,p)?Math.max(28,78*scale):24),F.stages[i].name,i<f.stage?mint:ice);
      }
      for(const [i,p] of locations.entries()){
        const {x,y}=at(p), known=!s.fog||E.explored(s,0,p), active=same(p,task.target),
          zone=F.rings[f.stage]?.find(q=>same(q,p)), held=zone&&task.held?.[i],
          tint=held?.contested?coral:held?.ready?mint:gold;
        if(!inArea(x,y,12)){
          if(active){
            let ex=E.clamp(x,area.x+14,area.right-14),ey=E.clamp(y,area.y+14,area.bottom-14);
            if(mini&&ex>mini.left-13&&ex<mini.right+13&&ey>mini.top-13&&ey<mini.bottom+13){
              if(mini.top-15>area.y+12)ey=mini.top-15;else ex=mini.right+15;
            }
            c.save();c.translate(ex,ey);c.rotate(Math.atan2(y-ey,x-ex));
            poly(c,[[10,0],[-6,-7],[-3,0],[-6,7]],tint,"#101932");c.restore();
          }
          continue;
        }
        if(!known)pin(x,y,tint,locations.length>1?i+1:null);
        if(zone&&scale>.2&&(!s.fog||E.visible(s,0,p))){
          c.beginPath();c.ellipse(x,y,zone.r*scale,zone.r*scale*Y,0,0,TAU);
          c.setLineDash([9,5]);c.strokeStyle=tint;c.lineWidth=1.6;c.stroke();c.setLineDash([]);
          c.beginPath();c.ellipse(x,y,zone.r*scale,zone.r*scale*Y,0,-Math.PI/2,-Math.PI/2+TAU*task.progress);
          c.strokeStyle=mint;c.lineWidth=3;c.stroke();
        }
        const dy=known?Math.max(22,(zone?zone.r*Y+12:82)*scale):24;
        if(held)label(x,y-dy,(held.contested?"Бой":F.stages[f.stage].name)+" · "+Math.min(zone.need,held.count)+"/"+zone.need,tint,task.progress);
        else if((!known||locations.length>1) && !(scale>.34 &&
            s.units.some(u=>u.team && u.hp>0 && same(u,p) && (u.kind==="bastion"||u.kind==="citadel")))){
          const name=links.find(t=>same(t,p))?.name;
          label(x,y-dy,locations.length===1?F.stages[f.stage].name:name||task.title,tint);
        }
      }
      for(const camp of s.campaign.camps){
        const u=s.units.find(v=>v.id===camp.source&&v.hp>0);
        if(!u)continue;
        const {x,y}=at(u);
        if(!inArea(x,y,12))continue;
        const level=camp.modules.length,site=F.bases.find(b=>same(b,u));
        if(!site)continue;
        const next=camp.warning?"Выход "+Math.ceil(camp.warning)+" с":
          level<3?"Строится · "+F.Bases.names[level+1]:"Резерв · "+Math.floor(camp.reserve);
        if(scale>.34)label(x,y-Math.max(44,100*scale),site.name+" · "+next,coral,
          camp.warning?1-camp.warning/F.Bases.WARNING:level<3?camp.work/F.Bases.moduleTimes[level]:null);
        if(ui.mode==="tactical" && scale>.52){
          for(const [j,id] of camp.modules.entries()){
            const module=s.units.find(v=>v.id===id && v.hp>0);
            if(!module) continue;
            const p=at(module);
            if(inArea(p.x,p.y,14))label(p.x,p.y+Math.max(28,49*scale),F.Bases.names[j+1],coral);
          }
        }
      }
      c.restore();
    }
    fieldMarkers(s, ui) {
      if (!s.arc || ui.mode==="menu" || ui.placement || ui.modelPreview || s.status!=="playing") return;
      const c=this.c, A=E.arc, scale=this.camera.scale, pinned=ui.fieldTask;
      const area=ui.mapArea||{x:0,y:0,right:this.width,bottom:this.height};
      c.save();
      c.setTransform(this.dpr,0,0,this.dpr,0,0);
      c.lineJoin="round";
      for(const key of A.names){
        const complete=A.complete(s,key),active=pinned===key;
        if(complete && !active && key!=="ring")continue;
        const points=A.points(s,key);
        let edge=null,distance=Infinity;
        for(const [index,p] of points.entries()){
          const known=!s.fog||E.explored(s,0,p);
          if(!active&&!known)continue;
          const spot=this.screen(p.x,p.y);
          const r=key==="array"?82:key==="ring"?(complete?175:136):key==="rescue"?(s.arc.rescue?128:76):0;
          // Keep the flag outside the dish, service crew and recovery circle
          // at close zoom. An on-screen target must not turn into an edge arrow
          // just because the space above it is under the HUD.
          const offset=key==="rim"?(complete?0:78):key==="glass"?63:Math.max(58,r*Y+8);
          const x=spot.x;
          let y=spot.y-(known?offset*scale:0);
          if(y<area.y+13&&spot.y>=area.y+13&&spot.y<=area.bottom-13)
            y=Math.min(area.bottom-13,spot.y+Math.max(19,r*scale*Y+8));
          if(known&&r&&scale>.23&&(!s.fog||E.visible(s,0,p))){
            c.beginPath();c.ellipse(x,spot.y,r*scale,r*scale*Y,0,0,Math.PI*2);
            c.strokeStyle=complete?"#78e9bcac":active?"#d4b8ffbd":"#cab0fa6e";
            c.lineWidth=1.5;c.setLineDash([6,5]);c.stroke();c.setLineDash([]);
          }
          if(complete&&!active)continue;
          const mini=ui.minimapRect;
          const boundedX=E.clamp(x,area.x+13,area.right-13),
            boundedY=E.clamp(y,area.y+13,area.bottom-13);
          let ex=boundedX,ey=boundedY;
          if(mini&&ex>mini.left-12&&ex<mini.right+12&&ey>mini.top-12&&ey<mini.bottom+12){
            if(mini.top-15>area.y+12)ey=mini.top-15;else ex=mini.right+15;
          }
          if(x!==ex||y!==ey){
            if(active){
              const d=Math.hypot(x-ex,y-ey);
              if(d<distance){edge={x:ex,y:ey,angle:Math.atan2(y-ey,x-ex)};distance=d;}
            }
            continue;
          }
          if(active)distance=0;
          const size=active?10:scale<.14?4:7;
          c.save();c.translate(Math.round(x),Math.round(y));
          c.rotate(Math.PI/4);c.fillStyle=complete?"#142d29":"#201e36";c.fillRect(-size*.72,-size*.72,size*1.44,size*1.44);
          c.strokeStyle=complete?"#91dbc0":active?"#ead6ff":"#c5a1f2";c.lineWidth=1.7;c.strokeRect(-size*.72,-size*.72,size*1.44,size*1.44);
          c.rotate(-Math.PI/4);c.fillStyle="#e5ceff";
          if(complete){
            c.beginPath();c.moveTo(-4,0);c.lineTo(-1,3);c.lineTo(4,-3);c.stroke();
          }else if(active&&points.length>1){
            c.font="bold 10px sans-serif";c.textAlign="center";c.fillText(String(index+1),0,3.5);
          }else c.fillRect(-1.5,-1.5,3,3);
          const progress=key==="array"?s.arc.sync/A.SYNC:key==="ring"?s.arc.hold/A.HOLD:key==="rescue"&&!s.arc.rescue?s.arc.charge:0;
          if(progress&&!complete)arc(c,0,0,size+3,-Math.PI/2,-Math.PI/2+progress*TAU,"#b8f4dc",2);
          c.restore();
        }
        if(edge&&distance>0){
          c.save();c.translate(edge.x,edge.y);c.rotate(edge.angle);
          poly(c,[[10,0],[-6,-7],[-3,0],[-6,7]],"#debfff","#37284e");
          c.restore();
        }
      }
      c.restore();
    }
    // At full-map scale a soldier can be narrower than a CSS pixel. Use
    // the minimap legend on the observed frame, never the live enemy list.
    // Paint the selection last and leave each centre at its real hit point.
    tacticalSignals(s, ui) {
      const map = root.SignalMiniMap, c = this.c, zoom = this.camera.scale;
      if (!map || !map.unitSymbol || typeof Path2D === "undefined") return;
      const selected = new Set(ui.selectionIds), top = [], paths = this.signalPaths ||= new Map();
      const mark = (u, focus) => {
        const pos = this.screen(u.x, u.y);
        if (pos.x < -14 || pos.x > this.width + 14 || pos.y < -14 || pos.y > this.height + 14) return;
        const name = map.unitSymbol(u, s), style = map.SYMBOLS[name];
        if (!paths.has(name)) paths.set(name, new Path2D(style.path));
        const icon = paths.get(name), hero = name === "hero";
        c.save();
        c.translate(Math.round(pos.x), Math.round(pos.y));
        c.globalAlpha = E.clamp(((focus ? .38 : .25) - zoom) / .1, 0, 1);
        c.strokeStyle = "#071325";
        c.lineJoin = "round";
        if (focus) {
          c.beginPath();
          c.arc(0, 0, 8.5, 0, TAU);
          c.fillStyle = "#071325d9";
          c.fill();
          c.lineWidth = 4;
          c.stroke();
          c.strokeStyle = "#95fff1";
          c.lineWidth = 2;
          c.stroke();
        }
        if (hero) c.rotate((u.angle || 0) + Math.PI / 2);
        if (!focus && zoom < .09 && !hero) c.scale(.75,.75);
        c.lineWidth = 1.5;
        c.strokeStyle = "#071325";
        c.stroke(icon);
        c.fillStyle = focus ? "#edfffa" : style.color;
        c.fill(icon);
        c.restore();
      };
      let scout;
      for (const u of s.units) {
        if (u.hp <= 0 && u.kind !== "carrier") continue;
        if (!u.team && selected.has(u.id)) top.push(u);
        else if (zoom < .25 && !u.care?.inside && u.kind !== "drone") {
          if (u.kind === "hero") scout = u;
          else mark(u, false);
        }
      }
      if (scout) mark(scout, false);
      for (const u of top) mark(u, true);
    }
    // Plot only the points the player gave us. Hidden targets must not update
    // these coordinates. One chain per shared order keeps a platoon legible.
    planOverlay(s, ui) {
      if (!ui.selectionIds?.length || ui.placement) return;
      const selected = new Set(ui.selectionIds), c = this.c, zoom = this.camera.scale;
      let chains;
      c.save();
      c.lineJoin = "round";
      for (const u of s.units) {
        if (u.team || u.hp <= 0 || !selected.has(u.id)) continue;
        if (u.construction && zoom >= .24 && this.inView(u.x, u.y)) {
          const box = E.construction.rect(u);
          if (!box) continue;
          c.beginPath();
          const side = Math.min(24, Math.min(box.w, box.h) / 3);
          for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
            const x = box.x + (dx > 0 ? box.w : 0), y = box.y + (dy > 0 ? box.h : 0),
              a = this.screen(x - dx * side, y), b = this.screen(x, y), d = this.screen(x, y - dy * side);
            c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.lineTo(d.x, d.y);
          }
          c.lineWidth = 4; c.strokeStyle = "#071325dc"; c.stroke();
          c.lineWidth = 2; c.strokeStyle = "#88f4df"; c.stroke();
        }
        const route = u.patrol, advance = u.advance, tasks = u.nextOrders;
        if (!route && !tasks && !advance) continue;
        chains ||= new Map();
        // A shared first step need not imply a shared route. Preserve forks
        // made by issuing different Shift orders to parts of the formation.
        let key = advance ? "a" + advance.tag : route ? "p" + route.tag : "q" + tasks[0].tag + "/" + (u.target?.id || u.order?.followId || "");
        if (route) for (let i = 2; i < route.stops.length; i++) {
          const p = route.stops[i];
          key += "/" + p.x + "," + p.y;
        }
        let chain = chains.get(key);
        if (!chain) {
          chain = { route, advance, x: 0, y: 0, size: 0 };
          chains.set(key, chain);
        }
        let tip = chain;
        if (tasks) for (const task of tasks) {
          const links = tip.links ||= new Map();
          if (!links.has(task.tag)) links.set(task.tag, { task });
          tip = links.get(task.tag);
        }
        if (tasks && ui.controlGroups?.size) (tip.ids ||= []).push(u.id);
        const goal = advance ? u : u.rejoin || u.target || u.order || u;
        chain.x += goal.x; chain.y += goal.y; chain.size++;
      }
      if (!chains) { c.restore(); return; }
      c.font = "600 11px Segoe UI, sans-serif";
      c.textAlign = "center"; c.textBaseline = "middle";
      const tiny = zoom < .26, markers = [];
      const groupLabel = (ids) => {
        if (tiny || !ids || ids.length === selected.size) return "";
        for (const [key, list] of ui.controlGroups)
          if (ids.length === list.length && ids.every((id) => list.includes(id)))
            return key + "  ×" + ids.length;
        return "";
      };
      const assaultColor = "#ffb17c";
      const draw = (from, p, color, label, active, group) => {
        if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return from;
        const to = this.screen(p.x, p.y);
        if (from && Math.hypot(to.x - from.x, to.y - from.y) >= 5) {
          c.beginPath(); c.moveTo(from.x, from.y); c.lineTo(to.x, to.y);
          c.setLineDash(tiny ? [3, 5] : [7, 5]);
          c.lineWidth = 3.5; c.strokeStyle = "#071325b8"; c.stroke();
          c.lineWidth = 1.5; c.strokeStyle = color; c.stroke();
          c.setLineDash([]);
        }
        if (to.x >= -14 && to.y >= -14 && to.x < this.width + 14 && to.y < this.height + 14)
          markers.push({ ...to, color, active, label, group,
            left: to.x > this.width - 72 || (to.x > 72 && from?.x > to.x + 10) });
        return to;
      };
      // Depth is bounded by the order queue. Draw a shared segment once,
      // then continue numbering independently at each fork.
      const trace = (links, from, number) => {
        if (!links) return;
        for (const { task, links: next, ids } of links.values()) {
          const color = task.kind === "advance" ? assaultColor : task.kind === "attack" ? "#ff9d87" : task.kind === "patrol" ? "#ffd195" : "#8ff1e3";
          const to = draw(from, task, color, task.kind === "patrol" ? "↔" : String(number), false,
            !next && groupLabel(ids));
          trace(next, to, number + 1);
        }
      };
      for (const chain of chains.values()) {
        const { route } = chain;
        let from, number = 1;
        if (route) {
          for (let i = 0; i < route.stops.length; i++) {
            from = draw(from, route.stops[i], "#ffd195", i ? String(i + 1) : "↔", i === route.index);
          }
          from = this.screen(route.stops[route.index].x, route.stops[route.index].y);
          number = route.stops.length;
        } else if (chain.advance) {
          const start = this.screen(chain.x / chain.size, chain.y / chain.size);
          from = draw(start, chain.advance, assaultColor, "1", true);
        } else {
          from = draw(null, { x: chain.x / chain.size, y: chain.y / chain.size }, "#8ff1e3", "1", true);
        }
        trace(chain.links, from, number + 1);
      }
      for (const p of markers) {
        c.beginPath(); c.arc(p.x, p.y, tiny ? 3.5 : 10, 0, TAU);
        c.fillStyle = p.active ? p.color : "#0b172cef"; c.fill();
        c.lineWidth = 1.5; c.strokeStyle = p.active ? "#0a1830" : p.color; c.stroke();
        if (!tiny) {
          c.fillStyle = p.active ? "#0a1830" : p.color;
          c.fillText(p.label, p.x, p.y + .5);
          if (p.color === assaultColor) {
            c.beginPath();
            for (const y of [p.y - 17, p.y - 13]) {
              c.moveTo(p.x - 6, y); c.lineTo(p.x, y - 3); c.lineTo(p.x + 6, y);
            }
            c.lineWidth = 4; c.strokeStyle = "#071325dc"; c.stroke();
            c.lineWidth = 2; c.strokeStyle = p.color; c.stroke();
          }
          if (p.group) {
            const x = Math.round(p.x) + (p.left ? -40 : 40), y = Math.round(p.y);
            c.fillStyle = "#0b172cef";
            c.fillRect(x - 24, y - 10, 48, 20);
            c.strokeStyle = "#526a8e"; c.lineWidth = 1;
            c.strokeRect(x - 23.5, y - 9.5, 47, 19);
            c.fillStyle = "#d5e6f9";
            c.fillText(p.group, x, y + .5);
          }
        }
      }
      c.restore();
    }
    productionBars(s, ui) {
      this.planOverlay(s, ui);
      if (!s.campaign) return;
      const distant = ui.mode === "tactical" && this.camera.scale < .38 && !ui.placement;
      if (distant && this.camera.scale < .25) {
        if (s.arc) this.fieldMarkers(s, ui);
        if (s.front) this.frontMarkers(s,ui);
        this.tacticalSignals(s, ui);
        return;
      }
      const c = this.c,
        items = E.development.items(s),
        hero = s.arc && ui.mode==="playing" ? E.hero(s) : null,
        scout = hero && !hero.care?.inside ? this.screen(hero.x,hero.y) : null;
      c.save();
      c.font = "10px Segoe UI, sans-serif";
      c.textAlign = "center";
      for (const u of s.units) {
        if (
          u.team ||
          u.hp <= 0 ||
          !["base", "outpost", "barracks", "foundry", "arsenal", "bunker", "logistics", "condenser"].includes(
            u.kind,
          ) ||
          !this.inView(u.x, u.y)
        )
          continue;
        const box = u.construction && E.construction.rect(u),
          p = this.screen(u.x, u.y),
          width = Math.max(
            36,
            Math.min(156, (box?.w || E.C[u.kind].r * 3) * this.camera.scale),
          ),
          job = u.jobs?.[0],
          depth = ((box?.h / 2 || E.C[u.kind].r) + 16) * this.camera.scale * Y;
        let y = p.y + depth;
        const crew = this.buildingActivity.get(u.id)?.filter((v) => v.kind === "repair") || [];
        if (hero && ui.selectedBuilding !== u.id && !job && !u.build && !crew.length &&
            ["barracks","foundry","arsenal","logistics"].includes(u.kind)) continue;
        let progress = 0,
          label = "Очередь пуста",
          labelColor = "#d0e2d6",
          color = "#9edcc6";
        if (u.build > 0) {
          progress = 1 - u.build / items[u.kind].time;
          label =
            (u.construction?.builderId === null
              ? "Ожидает дрона · "
              : "Стройка · ") +
            Math.floor(progress * 100) +
            "%";
          color = "#d5c491";
        } else if (crew.length) {
          progress = u.hp / E.C[u.kind].hp;
          const active = crew.filter((v) => v.active).length;
          label = active ? "Ремонт · " + Math.ceil(progress * 100) + "%" :
            crew.some((v) => v.waiting) ? "Ремонт: нет сплава" : "Зонд в пути";
          if (job) label += " · очередь " + u.jobs.length;
          color = active ? "#a7e8e0" : "#d5c491";
        } else if (job) {
          progress = 1 - job.remaining / job.duration;
          label =
            (items[job.action]?.label || job.action) +
            " · " +
            (job.remaining ? Math.ceil(job.remaining) + " с" : "Выход занят");
        } else if (["base", "outpost", "condenser"].includes(u.kind)) {
          const mine = E.development.mineFor(s, u),
            { used, capacity, empty } = E.development.miningStatus(s, mine, u);
          // Keep the landing pad clear of labels while the scout crosses it.
          if (!used && hero && u.kind === "base" && ui.selectedBuilding !== u.id) continue;
          label = empty ? "Истощено" : (u.kind === "condenser" ? "Материя" : "Добыча") +
            " · " + used + "/" + capacity;
          if (empty) labelColor = "#e9c696";
          progress = used / capacity;
        } else if (u.kind === "arsenal") label = "Нет исследований";
        else if (u.kind === "logistics") { label = "+12 · +4"; progress = 1; }
        else if (u.kind === "bunker") {
          const crew = this.garrisonActivity.get(u.id) || [], inside = crew.filter((v) => v.care.inside).length;
          progress = inside / 4;
          label = "Гарнизон " + inside + "/4" + (crew.length > inside ? " · в пути " + (crew.length - inside) : "");
        }
        const patients = this.infirmaryActivity.get(u.id);
        // A scout can walk along a hangar or carry the crew past its door.
        // Keep the silhouette clear of labels while crossing the apron.
        if (scout && Math.abs(scout.x-p.x)<width/2+18*this.camera.scale &&
            scout.y>y-12 && scout.y<y+22+34*this.camera.scale) {
          if (!job && !u.build && !crew.length && !patients?.length && ui.selectedBuilding !== u.id) continue;
          y = p.y - depth - 32*this.camera.scale - (patients?.length ? 52 : 24);
        }
        c.fillStyle = "#07171ee8";
        c.fillRect(p.x - width / 2 - 3, y - 3, width + 6, width >= 66 ? 23 : 9);
        c.fillStyle = "#334b4b";
        c.fillRect(p.x - width / 2, y, width, 4);
        c.fillStyle = color;
        c.fillRect(
          p.x - width / 2,
          y,
          width * Math.max(0, Math.min(1, progress)),
          4,
        );
        if (width >= 66) {
          while (label.length > 2 && c.measureText(label).width > width)
            label = label.slice(0, -2) + "…";
          c.fillStyle = labelColor;
          c.fillText(label, p.x, y + 16);
        }
        if (patients?.length) this.infirmaryBar(c, patients, p.x, y + (width >= 66 ? 24 : 10), width + 6);
      }
      c.restore();
      if (s.arc) this.fieldMarkers(s,ui);
      if (s.front) this.frontMarkers(s,ui);
      if (distant) this.tacticalSignals(s, ui);
    }
    infirmaryBar(c, patients, x, y, width) {
      // Screen-space artwork stays crisp at any zoom. No blur, gradients or per-patient DOM.
      const detailed = width >= 104, height = detailed ? 28 : 18, left = x - width / 2,
        inside = patients.filter((u) => u.care.inside).length,
        waiting = patients.some((u) => u.care.inside && u.care.exit),
        color = waiting ? "#e5c28b" : "#9ce0c1";
      c.save();
      const rect = (x, y, w, h, r, fill, stroke) => {
        c.beginPath(); c.roundRect(x, y, w, h, r);
        if (fill) { c.fillStyle = fill; c.fill(); }
        if (stroke) { c.strokeStyle = stroke; c.lineWidth = 1; c.stroke(); }
      };
      rect(left + .5, y + .5, width - 1, height - 1, 5, "#0d2425f2", "#638d7966");
      // A small medical cross; four separate tracks avoid an average dropping as patients leave.
      const cx = left + 9, cy = y + 9;
      c.fillStyle = color; c.fillRect(cx - 1, cy - 4, 2, 8); c.fillRect(cx - 4, cy - 1, 8, 2);
      if (detailed) {
        c.font = "9px Segoe UI, sans-serif"; c.textAlign = "left";
        const label = waiting ? "Выход занят" : inside ? "Лечение" : "В пути";
        c.fillText(label, left + 17, y + 12);
        c.textAlign = "right"; c.fillStyle = "#bdd2c9";
        c.fillText(inside + "/4", left + width - 6, y + 12);
      }
      const start = left + (detailed ? 6 : 17), gap = 3,
        slotWidth = (left + width - 6 - start - gap * 3) / 4, top = y + (detailed ? 18 : 6);
      for (let i = 0; i < 4; i++) {
        const u = patients[i], px = start + i * (slotWidth + gap);
        rect(px, top, slotWidth, 4, 2, "#344b48", null);
        if (!u) continue;
        if (u.care.inside) {
          const health = Math.max(0, Math.min(1, u.hp / E.C[u.kind].hp));
          if (health) rect(px, top, Math.max(1, slotWidth * health), 4, Math.min(2, slotWidth * health / 2),
            u.care.exit ? "#e5c28b" : "#8fdaba", null);
        } else {
          // An outlined slot is reserved by a soldier still approaching the door.
          rect(px, top, slotWidth, 4, 2, null, "#91b6b1");
        }
      }
      c.restore();
    }
    serviceActivity(s) {
      this.workerActivity.clear();
      this.buildingActivity.clear();
      this.garrisonActivity.clear();
      this.infirmaryActivity.clear();
      if (!s.campaign) return;
      let lookup;
      for (const worker of s.units) {
        if (worker.hp > 0 && worker.care) {
          const activity = worker.care.garrison ? this.garrisonActivity : this.infirmaryActivity,
            occupants = activity.get(worker.care.facility) || [];
          occupants.push(worker); activity.set(worker.care.facility, occupants);
        }
        if(worker.eastRepair){
          const target=(lookup ||= new Map(s.units.map(u=>[u.id,u]))).get(worker.eastRepair);
          if(target){const distance=Math.hypot(worker.x-target.x,worker.y-target.y)||1,
            activity={kind:'repair',target,point:worker,contact:{x:target.x+(worker.x-target.x)*24/distance,y:target.y+(worker.y-target.y)*24/distance},arrived:distance<=75,active:distance<=75&&target.hp<900,waiting:false};
            this.workerActivity.set(worker.id,activity);const crew=this.buildingActivity.get(target.id)||[];crew.push(activity);this.buildingActivity.set(target.id,crew);}
          continue;
        }
        if (!worker.buildingId && worker.workerTask?.kind !== "repair") continue;
        const activity = E.construction.activity(s, worker,
          lookup ||= new Map(s.units.map((u) => [u.id, u])));
        if (!activity) continue;
        this.workerActivity.set(worker.id, activity);
        const crew = this.buildingActivity.get(activity.target.id) || [];
        crew.push(activity);
        this.buildingActivity.set(activity.target.id, crew);
      }
    }
    deliveryActivity(s) {
      const seen = new Set();
      for (const u of s.units) {
        if (u.kind !== "drone" || u.hp <= 0) continue;
        seen.add(u.id);
        const previous = this.modelCargo.get(u.id);
        if (
          previous?.cargo > 0 &&
          u.cargo === 0 &&
          previous.node === u.node &&
          s.t > previous.time &&
          s.t - previous.time < 0.5
        ) {
          const node = s.units.find(
            (n) =>
              n.id === u.node &&
              n.hp > 0 &&
              ["base", "outpost"].includes(n.kind),
          );
          if (node && E.dist(node, u) < 180)
            this.modelDeliveries.set(node.id, s.t);
        }
        this.modelCargo.set(u.id, { cargo: u.cargo, node: u.node, time: s.t });
      }
      for (const id of this.modelCargo.keys())
        if (!seen.has(id)) this.modelCargo.delete(id);
      for (const [id, at] of this.modelDeliveries)
        if (s.t < at || s.t - at > 0.8) this.modelDeliveries.delete(id);
    }
    deliveryOpening(u, s) {
      const at = this.modelDeliveries.get(u.id);
      return at === undefined
        ? 0
        : Math.sin(Math.max(0, 1 - (s.t - at) / 0.8) * Math.PI);
    }
    doorOpening(u, s) {
      const key = u.x + ":" + u.y,
        at = this.modelExits.get(key);
      if (at === undefined) return 0;
      const remaining = 1 - (s.t - at) / 0.85;
      if (remaining <= 0) {
        this.modelExits.delete(key);
        return 0;
      }
      return Math.sin((Math.min(1, remaining) * Math.PI) / 2);
    }
    muzzle(c, x, y, z, a, color, flash, size = 1) {
      const p = point(x, y, z, a);
      c.save();
      c.translate(...p);
      c.rotate(a);
      const k = (0.27 + flash * 4.8) * size;
      poly(
        c,
        [
          [0, -3 * k],
          [14 * k, 0],
          [0, 3 * k],
          [4 * k, 0],
        ],
        color,
      );
      line(
        c,
        [
          [0, 0],
          [19 * k, 0],
        ],
        "#eef2d9",
        1,
      );
      c.restore();
    }
  }
  View.artwork = unitModels;
  View.fogContours = fogContours;
  View.heightAccents = heightAccents;
  root.SignalView = View;
})(window);
