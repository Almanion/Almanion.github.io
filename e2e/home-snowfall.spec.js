'use strict';
const { test, expect } = require('@playwright/test');
test.use({ viewport: { width: 720, height: 400 }, deviceScaleFactor: 1, serviceWorkers: 'block' });

test('small crystals vary in shape, drift and speed, wrap locally and freeze in place', async ({ page }) => {
    await page.route('**/*', route =>
        new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    await page.addInitScript(() => {
        let seed = 239;
        Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
        const trace = window.snowTrace = { flakes: [], previous: [], wraps: 0, longestLine: 0 };
        const ctx = CanvasRenderingContext2D.prototype;
        const clear = ctx.clearRect, move = ctx.moveTo, line = ctx.lineTo;
        const isSky = c => c.canvas.classList.contains('home-starfield');
        const shapes = new Map();
        let start;
        ctx.clearRect = function (...args) {
            if (isSky(this)) { trace.previous = trace.flakes; trace.flakes = []; }
            return clear.apply(this, args);
        };
        for (const method of ['fill', 'stroke']) {
            const paint = ctx[method];
            ctx[method] = function (...args) {
                const path = args[0];
                if (isSky(this) && path instanceof Path2D) {
                    if (!shapes.has(path)) shapes.set(path, shapes.size);
                    const matrix = this.getTransform();
                    if (trace.previous[trace.flakes.length]?.y > innerHeight && matrix.f < 0) trace.wraps++;
                    trace.flakes.push({ x: matrix.e, y: matrix.f, angle: Math.atan2(matrix.b, matrix.a),
                        diameter: 2 * Math.hypot(matrix.c, matrix.d), shape: shapes.get(path) });
                }
                return paint.apply(this, args);
            };
        }
        ctx.moveTo = function (x, y) {
            if (isSky(this)) start = { x, y };
            return move.call(this, x, y);
        };
        ctx.lineTo = function (x, y) {
            if (isSky(this) && start) trace.longestLine = Math.max(trace.longestLine, Math.hypot(x - start.x, y - start.y));
            return line.call(this, x, y);
        };
    });
    const now = new Date('2026-12-10T12:00:00Z');
    await page.clock.install({ time: now });
    await page.clock.pauseAt(new Date(now.getTime() + 1000));
    await page.goto('/');
    await page.clock.runFor(500);
    const sample = () => page.evaluate(() => window.snowTrace.flakes);
    const first = await sample();
    expect(first.length).toBeGreaterThan(20);
    expect(Math.max(...first.map(p => p.diameter))).toBeLessThan(6);
    expect(Math.min(...first.map(p => p.diameter))).toBeLessThan(2.2);
    expect(new Set(first.map(p => p.shape)).size).toBeGreaterThanOrEqual(4);
    const measure = async () => {
        const start = await sample();
        await page.clock.runFor(1000);
        const end = await sample();
        const fall = end.map((flake, i) => flake.y - start[i].y).filter(y => y >= 0).sort((a, b) => a - b);
        const drift = end.map((flake, i) => flake.x - start[i].x);
        return { fall, drift, median: fall[Math.floor(fall.length / 2)] };
    };
    const normal = await measure();
    expect(normal.median).toBeGreaterThan(6);
    expect(normal.median).toBeLessThan(20);
    expect(normal.fall.at(-1)).toBeGreaterThan(3 * normal.fall[0]);
    expect(Math.max(...normal.drift) - Math.min(...normal.drift)).toBeGreaterThan(4);
    await page.evaluate(() => AlmanionSettings.update({ animationLevel: 'medium' }));
    const gentle = await measure();
    expect(gentle.median / normal.median).toBeGreaterThan(.43);
    expect(gentle.median / normal.median).toBeLessThan(.57);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.runFor(160);
    await expect(page.locator('.home-starfield')).toHaveAttribute('data-motion', 'off');
    const still = await sample();
    await page.clock.runFor(1200);
    expect(await sample()).toEqual(still);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.evaluate(() => AlmanionSettings.update({ animationLevel: 'max' }));
    await page.clock.runFor(160);
    await expect(page.locator('.home-starfield')).toHaveAttribute('data-motion', 'full');
    await page.mouse.move(8, 320);
    await page.mouse.click(8, 320);
    await page.clock.runFor(8500);
    const state = await page.evaluate(() => ({ wraps: snowTrace.wraps, longest: snowTrace.longestLine }));
    expect(state.wraps).toBeGreaterThan(0);
    expect(state.longest).toBeGreaterThan(5);
    expect(state.longest).toBeLessThan(145);
});
