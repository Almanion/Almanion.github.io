(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root?.document) {
        root.AlmanionHomeStars = api;
        api.init(root);
    }
})(typeof window !== 'undefined' ? window : null, function () {
    'use strict';
    let readState = () => null;
    // Click waves and hover links can be enabled independently.
    const CLICK_WAVES_ENABLED = true;
    let configureWaves = () => {};
    function createStars(width, height, random) {
        const count = Math.max(24, Math.min(180, Math.round(width * height / 9000)));
        const rand = random || Math.random;
        const groupCount = Math.max(3, Math.min(6, Math.round(count / 28)));
        // Loose, rotated elliptical clusters, with some centres near the outer
        // margins so the cards don't conceal the whole star field.
        const groups = Array.from({ length: groupCount }, (_, i) => ({
            x: width * (i === groupCount - 1 ? .25 + rand() * .5
                : i % 2 ? .88 + rand() * .08 : .04 + rand() * .08),
            y: height * (i + .2 + rand() * .6) / groupCount,
            spread: Math.min(width, height) * (.055 + rand() * .045),
            stretch: 1.15 + rand() * .7,
            angle: rand() * Math.PI * 2
        }));
        const stars = [];
        for (let i = 0; i < count; i++) {
            const group = i < Math.round(count * .58) ? groups[i % groupCount] : null;
            let point;
            for (let attempt = 0; attempt < 16; attempt++) {
                let x = width * (.015 + rand() * .97), y = height * (.015 + rand() * .97);
                if (group) {
                    // Box–Muller gives soft cores and sparse outskirts, not rings.
                    const distance = Math.sqrt(-2 * Math.log(Math.max(.000001, rand())));
                    const angle = rand() * Math.PI * 2;
                    const gx = Math.cos(angle) * distance * group.spread;
                    const gy = Math.sin(angle) * distance * group.spread * group.stretch;
                    x = group.x + gx * Math.cos(group.angle) - gy * Math.sin(group.angle);
                    y = group.y + gx * Math.sin(group.angle) + gy * Math.cos(group.angle);
                }
                if (x < 4 || y < 4 || x > width - 4 || y > height - 4) continue;
                if (stars.some(star => (star.u * width - x) ** 2 + (star.v * height - y) ** 2 < 81)) continue;
                point = { x, y }; break;
            }
            point ||= { x: width * (.015 + rand() * .97), y: height * (.015 + rand() * .97) };
            const depth = rand() ** 1.35, phase = rand() * Math.PI * 2;
            stars.push({
                u: point.x / width, v: point.y / height,
                radius: .95 + depth * 1.75,
                alpha: .44 + depth * .31,
                depth, phase,
                sparkle: false,
                dx: 0, dy: 0
            });
        }
        // Distant grains resolve to a point. Only larger crystals have visible arms.
        for (const flake of stars) {
            const variety = rand();
            if (flake.radius < 1.35) flake.shape = variety < .76 ? 'grain' : 'needle';
            else if (variety < .20) flake.shape = 'needle';
            else if (variety < .43) flake.shape = 'plate';
            else flake.shape = flake.radius > 1.9 && variety > .65 ? 'fern' : 'star';
            flake.fallSpeed = (5 + 21 * flake.depth) * (.7 + rand() * .72);
            flake.swaySpeed = 1 + rand() * (3 + 6 * flake.depth);
            flake.flutterRate = .48 + rand() * .95;
            flake.spin = (rand() - .5) * .75;
        }
        stars.filter(star => star.alpha > .70).sort((a, b) => b.alpha - a.alpha)
            .slice(0, Math.max(1, Math.round(count * .025))).forEach(star => { star.sparkle = true; });
        return stars;
    }
    function influence(x, y, pointer, radius) {
        if (!pointer.active) return { x: 0, y: 0, glow: 0 };
        const dx = x - pointer.x, dy = y - pointer.y;
        const distance = Math.hypot(dx, dy);
        const strength = Math.max(0, 1 - distance / radius);
        const eased = strength * strength;
        return { x: dx / Math.max(1, distance) * eased * 12, y: dy / Math.max(1, distance) * eased * 12, glow: eased };
    }
    function createConnections(stars, width, height, maxLength) {
        // Prefer short edges and bound each star's degree to avoid dense tangles.
        const candidates = [], degree = new Uint8Array(stars.length), edges = [];
        for (let a = 0; a < stars.length; a++) for (let b = a + 1; b < stars.length; b++) {
            const distance = Math.hypot((stars[a].u - stars[b].u) * width, (stars[a].v - stars[b].v) * height);
            if (distance >= 5 && distance <= maxLength) candidates.push({ a, b, distance });
        }
        candidates.sort((a, b) => a.distance - b.distance);
        candidates.forEach(edge => {
            if (degree[edge.a] >= 5 || degree[edge.b] >= 5) return;
            degree[edge.a]++; degree[edge.b]++;
            edges.push(edge);
        });
        return edges;
    }
    function connectionOpacity(a, b, pointer, radius) {
        if (!pointer.active || radius <= 0) return 0;
        const distance = Math.max(Math.hypot(a.x - pointer.x, a.y - pointer.y), Math.hypot(b.x - pointer.x, b.y - pointer.y));
        const strength = Math.max(0, 1 - distance / radius);
        // Both ends stay within the interaction circle; its rim fades to zero.
        return strength * strength * (3 - 2 * strength) * .42;
    }
    function createWavePlan(stars, edges, width, height, x, y, radius) {
        const neighbours = stars.map(() => []);
        edges.forEach(edge => {
            neighbours[edge.a].push({ node: edge.b, length: edge.distance });
            neighbours[edge.b].push({ node: edge.a, length: edge.distance });
        });
        let source = -1, nearest = radius;
        stars.forEach((star, i) => {
            const distance = Math.hypot(star.u * width - x, star.v * height - y);
            if (neighbours[i].length && distance <= nearest) { nearest = distance; source = i; }
        });
        if (source < 0) return null;
        // Weighted shortest paths: a wave can reach only this component, and
        // a long edge takes longer than a short one. Cycles never restart it.
        const distances = stars.map(() => Infinity), visited = stars.map(() => false);
        distances[source] = 0;
        for (let step = 0; step < stars.length; step++) {
            let next = -1;
            for (let i = 0; i < stars.length; i++) {
                if (!visited[i] && Number.isFinite(distances[i]) && (next < 0 || distances[i] < distances[next])) next = i;
            }
            if (next < 0) break;
            visited[next] = true;
            neighbours[next].forEach(edge => {
                distances[edge.node] = Math.min(distances[edge.node], distances[next] + edge.length);
            });
        }
        let reach = 0;
        edges.forEach(edge => {
            if (!Number.isFinite(distances[edge.a])) return;
            // The two fronts may meet inside a cycle's edge, beyond either end.
            reach = Math.max(reach, (distances[edge.a] + distances[edge.b] + edge.distance) / 2);
        });
        return { source, distances, reach };
    }
    function waveIntensity(distance, travelled) {
        if (!Number.isFinite(distance) || travelled < 0) return 0;
        const age = travelled - distance;
        const strength = age < 0 ? Math.max(0, 1 + age / 22) : Math.max(0, 1 - age / 100);
        return strength * strength * (3 - 2 * strength);
    }
    // The light follows the same flakes as the existing hover and click effects.
    // Fade more slowly than a travelling glint, so nearby glints merge into a veil.
    function auroraLight(previous, hover, wave, elapsed) {
        const target = Math.max(.47 * Math.sqrt(hover), wave);
        const tau = target < previous ? .27 : wave > 0 ? .07 : .18;
        return previous + (target - previous) * (1 - Math.exp(-elapsed / tau));
    }
    function createAurora(doc) {
        // Work at low resolution, independent of DPR. Only the area around
        // illuminated flakes needs shading or copying to the main canvas.
        const level = 276, spacing = 216;
        let layer, surface, pixels, mask, green, violet;
        // Project a gently folded sheet of light into the sky. Each ray has
        // a soft lower edge, a longer plume and a cool, diffuse upper fringe.
        function ribbon(left, right, top, bottom, step, band, time) {
            const w = layer.width;
            const phase = band * 2.37;
            const base = level + band * spacing + 16 * Math.sin(phase + .23 * time);
            const lean = (.09 + .055 * Math.sin(phase - .29 * time)) / step;
            // Two samples per column keep compressed folds smooth as they drift.
            const margin = Math.ceil(55 / step) + 2;
            for (let u = left - margin; u < right + margin; u += .5) {
                const x = u * step;
                const bend = .012 * x + phase + .28 * time;
                const ripple = .031 * x - .32 * time + .71 * phase;
                const curl = Math.sin(ripple + .8 * Math.sin(bend));
                const foot = base + 40 * Math.sin(bend + .27 * curl) + 19 * curl;
                const offset = u + (14 * curl + 9 * Math.sin(bend * 1.7)) / step;
                const grain = .057 * x + phase + .76 * Math.sin(ripple) - .59 * time;
                const veil = Math.sin(grain + .46 * Math.sin(2.8 * grain + time));
                const fine = Math.sin(5.2 * grain + .83 * Math.sin(1.7 * grain + time));
                const length = 143 + 34 * veil + 22 * Math.cos(bend) + 16 * fine;
                const glint = .91 + .2 * veil + .19 * fine + .09 * Math.sin(8.9 * grain);
                const back = 43 + 29 * Math.sin(bend - .43 * time) - 16 * curl;
                const lilac = .72 + .18 * Math.sin(bend) + .07 * veil;
                const y0 = Math.max(top, Math.floor((foot - Math.max(length, back + 125)) / step));
                const y1 = Math.min(bottom, Math.ceil((foot + 46) / step));
                for (let j = y0; j < y1; j++) {
                    const d = foot - j * step;
                    const pos = offset - lean * d;
                    const i = Math.floor(pos + .5);
                    if (i < left - 1 || i > right) continue;
                    const k = j * w + i;
                    if (i > 0 && i < w - 1 && !(mask[k] || mask[k - 1] || mask[k + 1])) continue;
                    const tail = Math.max(0, 1 - (d / (d > 0 ? length : 25)) ** 2);
                    const rim = Math.max(0, 1 - (d / (d > 0 ? 21 : 12)) ** 2);
                    const mist = Math.max(0, 1 - ((d - back) / (d > back ? 125 : 40)) ** 2);
                    const a = glint * (.55 * tail * tail * tail + .45 * rim * rim);
                    const v = lilac * mist * mist * mist;
                    // Quadratic weights suppress shimmer as a tilted ray crosses a pixel.
                    const t = pos - i, lo = .5 * (.5 - t) ** 2, hi = .5 * (.5 + t) ** 2;
                    if (i > 0) { green[k - 1] += a * lo; violet[k - 1] += v * lo; }
                    if (i >= 0 && i < w) {
                        green[k] += a * (1 - lo - hi);
                        violet[k] += v * (1 - lo - hi);
                    }
                    if (i + 1 < w) { green[k + 1] += a * hi; violet[k + 1] += v * hi; }
                }
            }
        }
        return function drawAurora(ctx, points, width, height, time, coarse, strength) {
            if (!points.some(p => p.light > .012)) return;
            const step = Math.max(3, Math.ceil(Math.max(width, height) / 720));
            const w = Math.ceil(width / step), h = Math.ceil(height / step);
            if (!layer || layer.width !== w || layer.height !== h) {
                layer = doc.createElement('canvas');
                layer.width = w; layer.height = h;
                surface = layer.getContext('2d');
                if (!surface) return;
                pixels = surface.createImageData(w, h);
                mask = new Float32Array(w * h);
                green = new Float32Array(w * h);
                violet = new Float32Array(w * h);
            }
            if (!surface) return;
            const r = (coarse ? 108 : 144) / step;
            let left = w, top = h, right = 0, bottom = 0;
            mask.fill(0);
            for (const p of points) {
                if (p.light <= .012) continue;
                const x = p.x / step, y = p.y / step;
                const x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(w, Math.ceil(x + r));
                const y0 = Math.max(0, Math.floor(y - r)), y1 = Math.min(h, Math.ceil(y + r));
                left = Math.min(left, x0); right = Math.max(right, x1);
                top = Math.min(top, y0); bottom = Math.max(bottom, y1);
                for (let j = y0; j < y1; j++) {
                    const row = 1 - ((j - y) / r) ** 2;
                    for (let i = x0; i < x1; i++) {
                        const t = row - ((i - x) / r) ** 2;
                        if (t <= 0) continue;
                        const k = j * w + i;
                        mask[k] += p.light * t * t;
                    }
                }
            }
            const dark = doc.body.matches('.exp-dark, .dark-theme, .midnight-theme');
            if (doc.body.matches('.exp-graphite, .exp-sepia')) strength *= .55;
            const data = pixels.data;
            green.fill(0); violet.fill(0);
            // Include the full sweep of each fold, even at the edge of the mask.
            const first = Math.ceil((top * step - level - 125) / spacing);
            const last = Math.floor((bottom * step - level + 290) / spacing);
            for (let band = first; band <= last; band++) {
                ribbon(left, right, top, bottom, step, band, time);
            }
            for (let j = top; j < bottom; j++) {
                for (let i = left; i < right; i++) {
                    const k = j * w + i, a = mask[k] / (.84 + mask[k]);
                    const n = 4 * k;
                    if (a < .008) { data[n + 3] = 0; continue; }
                    // Compress bright overlaps, then grade from mint through blue to lilac.
                    const glow = green[k] / (1.36 + .42 * green[k]);
                    const haze = violet[k] / (1.36 + .42 * violet[k]);
                    const tint = (haze + .05) / (glow + haze + .1);
                    data[n] = (dark ? 43 : 30) + 129 * tint * tint;
                    data[n + 1] = (dark ? 248 : 191) - 121 * tint;
                    data[n + 2] = (dark ? 195 : 196) + 60 * tint * (2 - tint);
                    data[n + 3] = strength * a * (5 + 81 * glow + 49 * haze);
                }
            }
            const dw = right - left, dh = bottom - top;
            if (dw <= 0 || dh <= 0) return;
            surface.putImageData(pixels, 0, 0, left, top, dw, dh);
            ctx.drawImage(layer, left, top, dw, dh, left * step, top * step, dw * step, dh * step);
        };
    }
    function snowShapes(win) {
        const grain = new win.Path2D();
        grain.ellipse(0, 0, .79, 1, 0, 0, 2 * Math.PI);
        const needle = new win.Path2D('M0 -1Q.42 -.28 .22 .35L0 1Q-.38 .32 -.22 -.3Z');
        const plate = new win.Path2D('M0 -1 .87 -.5 .87 .5 0 1 -.87 .5 -.87 -.5Z M0 -.88V0L.75 .43 M0 0 -.75 .43');
        const star = new win.Path2D(), fern = new win.Path2D();
        const spoke = new win.Path2D('M0 0V-1');
        const branch = new win.Path2D('M0 0V-1 M-.32 -.86 0 -.50 .32 -.86');
        for (let arm = 0; arm < 6; arm++) {
            const rotation = new win.DOMMatrix().rotate(arm * 60);
            star.addPath(spoke, rotation);
            fern.addPath(branch, rotation);
        }
        return { grain, needle, plate, star, fern };
    }
    function init(win) {
        const doc = win.document;
        if (!doc.body.classList.contains('home-page') || doc.querySelector('.home-starfield')) return;
        const canvas = doc.createElement('canvas');
        canvas.className = 'home-starfield';
        canvas.setAttribute('aria-hidden', 'true');
        doc.body.prepend(canvas);
        const ctx = canvas.getContext('2d');
        if (!ctx) { canvas.remove(); return; }
        const shapes = snowShapes(win);
        const drawAurora = createAurora(doc);
        const garlandBand = doc.querySelector('.home-garland-band');
        let width = 0, height = 0, flakes = [], points = [], frame = 0, last = 0, color = '', paused = false;
        let mode = 'full', time = 0, touchUntil = 0, edges = [], edgeFade = 0, visibleEdges = 0;
        let linksAt = -Infinity;
        let waves = [], wavesEnabled = CLICK_WAVES_ENABLED, lastWave = -Infinity, visibleWaveEdges = 0, press = null;
        const pointer = { active: false, x: 0, y: 0 };
        readState = () => ({ mode, count: flakes.length, edges: visibleEdges, touchActive: pointer.active && touchUntil > win.performance.now(),
            wavesEnabled, waves: waves.length, waveEdges: visibleWaveEdges, waveReach: Math.max(0, ...waves.map(wave => wave.reach)) });
        configureWaves = enabled => {
            wavesEnabled = CLICK_WAVES_ENABLED && enabled !== false;
            if (!wavesEnabled) { waves = []; visibleWaveEdges = 0; }
        };
        const reduced = win.matchMedia('(prefers-reduced-motion: reduce)');
        const coarse = win.matchMedia('(pointer: coarse)');
        let touchLayout = false;
        function stop() { if (frame) win.cancelAnimationFrame(frame); frame = 0; }
        function refreshLinks(timestamp) {
            // Sample the flakes that are actually on screen, including their pointer offsets.
            const layout = points.map(p => ({ u: p.x / width, v: p.y / height }));
            edges = createConnections(layout, width, height, coarse.matches ? 90 : 120);
            linksAt = timestamp;
            return layout;
        }
        function draw(timestamp, moving, elapsed = 0) {
            ctx.clearRect(0, 0, width, height);
            ctx.strokeStyle = color;
            if (touchUntil && timestamp > touchUntil) { pointer.active = false; touchUntil = 0; }
            const touchFade = touchUntil ? Math.min(1, Math.max(0, (touchUntil - timestamp) / 650)) : 1;
            if (!moving) waves = [];
            waves = waves.filter(wave => timestamp - wave.start < (wave.reach + 100) / wave.speed * 1000);
            const travelling = waves.map(wave => ({ ...wave, travelled: Math.max(0, timestamp - wave.start) * wave.speed / 1000 }));
            // A slow breeze moves the field together. Each flake also slips from
            // side to side and changes its descent slightly as it turns in the air.
            const wind = 1.4 + 3.8 * Math.sin(time * .27) + 1.6 * Math.sin(time * .63);
            points = flakes.map((flake, i) => {
                const flutter = Math.sin(time * flake.flutterRate + flake.phase);
                let x = flake.u * width + (wind * (.5 + flake.depth) + flake.swaySpeed * flutter) * elapsed;
                let y = flake.v * height + flake.fallSpeed * (1 - .12 * flutter * flutter) * elapsed;
                if (y > height + 24 || x > width + 24 || x < -24) {
                    if (y > height + 24) {
                        y -= height + 48;
                        x = Math.random() * width;
                    } else {
                        x += x < 0 ? width + 48 : -(width + 48);
                    }
                    // Sever links at the edge before the flake re-enters elsewhere.
                    flake.dx = 0; flake.dy = 0; flake.light = 0;
                    for (const wave of travelling) wave.distances[i] = Infinity;
                    linksAt = -Infinity;
                }
                flake.u = x / width;
                flake.v = y / height;
                const target = moving ? influence(x, y, pointer, coarse.matches ? 100 : 155) : { x: 0, y: 0, glow: 0 };
                if (moving) {
                    flake.dx += (target.x * touchFade - flake.dx) * .13;
                    flake.dy += (target.y * touchFade - flake.dy) * .13;
                }
                const waveGlow = Math.min(1, travelling.reduce((sum, wave) => sum + waveIntensity(wave.distances[i], wave.travelled), 0));
                const glow = target.glow * touchFade;
                flake.light = moving ? auroraLight(flake.light || 0, touchUntil ? 0 : glow, waveGlow, elapsed) : 0;
                return { x: x + flake.dx, y: y + flake.dy, light: flake.light,
                    alpha: flake.alpha + glow * .22 + waveGlow * .24, glow, waveGlow, flutter };
            });
            if (moving) drawAurora(ctx, points, width, height, time, coarse.matches, mode === 'medium' ? .6 : 1);
            edgeFade = moving ? edgeFade + ((pointer.active ? touchFade : 0) - edgeFade) * .14 : 0;
            visibleEdges = 0;
            if (edgeFade > .005) {
                if (timestamp - linksAt >= 600) refreshLinks(timestamp);
                const centre = { x: pointer.x, y: pointer.y, active: true };
                ctx.lineWidth = .65;
                edges.forEach(edge => {
                    const a = points[edge.a], b = points[edge.b];
                    const opacity = connectionOpacity(a, b, centre, coarse.matches ? 140 : 220) * edgeFade;
                    if (opacity < .003) return;
                    ctx.globalAlpha = opacity;
                    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
                    visibleEdges++;
                });
            }
            visibleWaveEdges = 0;
            travelling.forEach(wave => {
                ctx.lineWidth = .85;
                wave.edges.forEach(edge => {
                    const da = wave.distances[edge.a], db = wave.distances[edge.b];
                    if (!Number.isFinite(da) || !Number.isFinite(db)) return;
                    const a = points[edge.a], b = points[edge.b];
                    const slices = Math.max(1, Math.ceil(edge.distance / 20));
                    let lit = false;
                    for (let i = 0; i < slices; i++) {
                        const from = i / slices, to = (i + 1) / slices, middle = (from + to) / 2;
                        const glow = waveIntensity(Math.min(da + middle * edge.distance, db + (1 - middle) * edge.distance), wave.travelled);
                        if (glow < .015) continue;
                        ctx.globalAlpha = glow * (mode === 'medium' ? .15 : .22);
                        ctx.beginPath();
                        ctx.moveTo(a.x + (b.x - a.x) * from, a.y + (b.y - a.y) * from);
                        ctx.lineTo(a.x + (b.x - a.x) * to, a.y + (b.y - a.y) * to);
                        ctx.stroke(); lit = true;
                    }
                    if (lit) visibleWaveEdges++;
                });
            });
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.fillStyle = color;
            flakes.forEach((flake, i) => {
                const p = points[i], size = flake.radius + (flake.sparkle ? .17 : 0) + p.glow * .22 + p.waveGlow * .32;
                ctx.save();
                ctx.translate(p.x, p.y);
                ctx.rotate(flake.phase + time * flake.spin + .18 * p.flutter);
                ctx.scale(size * (.86 + .14 * p.flutter), size);
                ctx.globalAlpha = Math.min(1, p.alpha);
                if (flake.shape === 'grain' || flake.shape === 'needle') {
                    ctx.fill(shapes[flake.shape]);
                } else {
                    ctx.lineWidth = (.56 + .18 * flake.depth) / size;
                    ctx.stroke(shapes[flake.shape]);
                }
                ctx.restore();
            });
            ctx.globalAlpha = 1;
        }
        function tick(timestamp) {
            frame = 0;
            if (paused || doc.hidden || mode === 'off') return;
            const delta = timestamp - last;
            if (delta >= (coarse.matches ? 1000 / 24 : 1000 / 30)) {
                const elapsed = last ? Math.min(delta, 70) / 1000 * (mode === 'medium' ? .5 : 1) : 0;
                time += elapsed;
                last = timestamp;
                draw(timestamp, true, elapsed);
            }
            frame = win.requestAnimationFrame(tick);
        }
        function resume() {
            stop(); last = 0;
            const active = !paused && !doc.hidden && mode !== 'off';
            if (!active || !points.length) draw(win.performance.now(), false);
            if (active) frame = win.requestAnimationFrame(tick);
            canvas.dataset.motion = mode;
        }
        function settings() {
            color = win.getComputedStyle(canvas).color;
            mode = reduced.matches || doc.body.classList.contains('animations-off') ? 'off'
                : doc.body.classList.contains('animations-medium') ? 'medium' : 'full';
            if (mode === 'off') { pointer.active = false; touchUntil = 0; waves = []; press = null; }
            resume();
        }
        function resize() {
            const keepSky = touchLayout && coarse.matches && width === win.innerWidth;
            const oldHeight = height;
            touchLayout = coarse.matches;
            width = win.innerWidth;
            // The address bar and keyboard change the visible area of the same sky.
            height = touchLayout ? Math.max(win.innerHeight, win.screen.height, keepSky ? oldHeight : 0) : win.innerHeight;
            const dpr = Math.min(1.75, win.devicePixelRatio || 1);
            if (keepSky && height === oldHeight && canvas.width === Math.round(width * dpr) && canvas.height === Math.round(height * dpr)) return;
            canvas.style.height = touchLayout ? height + 'px' : '';
            canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            if (!keepSky) {
                flakes = createStars(width, height);
            } else if (height > oldHeight) {
                // A larger display may expose a new strip. Preserve existing pixel positions.
                flakes.forEach(flake => { flake.v *= oldHeight / height; });
                const extra = createStars(width, height).filter(star => star.v * height >= oldHeight);
                flakes.push(...extra.slice(0, 180 - flakes.length));
            }
            points = []; edges = []; linksAt = -Infinity;
            waves = []; visibleWaveEdges = 0; press = null;
            canvas.dataset.count = String(flakes.length);
            settings();
        }
        doc.addEventListener('pointermove', event => {
            if (press && event.pointerId === press.id && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) press = null;
            if (event.pointerType === 'touch' || mode === 'off') return;
            pointer.x = event.clientX; pointer.y = event.clientY; pointer.active = !garlandBand?.contains(event.target);
        }, { passive: true });
        doc.addEventListener('pointerdown', event => {
            if (garlandBand?.contains(event.target)) { press = null; pointer.active = false; touchUntil = 0; return; }
            if (mode !== 'off' && wavesEnabled && !doc.body.classList.contains('modal-open') && event.isPrimary !== false && event.button === 0 &&
                !event.target.closest('a, button, input, textarea, select, label, summary, [role="dialog"], [contenteditable="true"]')) {
                press = { id: event.pointerId, x: event.clientX, y: event.clientY, start: win.performance.now() };
            } else press = null;
            if (event.pointerType !== 'touch' || mode === 'off') return;
            pointer.x = event.clientX; pointer.y = event.clientY; pointer.active = true;
            touchUntil = win.performance.now() + 1000;
        }, { passive: true });
        doc.addEventListener('pointerup', event => {
            const tap = press; press = null;
            const now = win.performance.now();
            if (!tap || tap.id !== event.pointerId || mode === 'off' || !wavesEnabled || waves.length >= 3 || now - tap.start > 700 ||
                now - lastWave < 240 || Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > 10) return;
            const layout = refreshLinks(now);
            const plan = createWavePlan(layout, edges, width, height, tap.x, tap.y, coarse.matches ? 140 : 220);
            if (!plan) return;
            lastWave = now;
            // A wave keeps its paths while the hover graph finds new neighbours.
            waves.push({ ...plan, edges, start: now, speed: coarse.matches ? 400 : 520 });
        }, { passive: true });
        // A touch pointer leaves the document on finger-up: let its soft pulse finish.
        doc.addEventListener('pointerleave', event => { if (event.pointerType !== 'touch') pointer.active = false; });
        doc.addEventListener('pointercancel', () => { pointer.active = false; press = null; });
        doc.addEventListener('scroll', () => { press = null; }, { passive: true, capture: true });
        doc.addEventListener('visibilitychange', () => { waves = []; press = null; resume(); });
        win.addEventListener('resize', resize, { passive: true });
        win.addEventListener('almanion-settings-applied', settings);
        // Local settings announce their save before applying body classes.
        win.addEventListener('almanion-settings-changed', () => Promise.resolve().then(settings));
        win.addEventListener('pagehide', () => { paused = true; waves = []; press = null; stop(); });
        win.addEventListener('pageshow', () => { paused = false; settings(); });
        reduced.addEventListener?.('change', settings);
        coarse.addEventListener?.('change', resize);
        resize();
    }
    return { createStars, createConnections, connectionOpacity, createWavePlan, waveIntensity, influence, init,
        setWavesEnabled: enabled => configureWaves(enabled), getState: () => readState() };
});
