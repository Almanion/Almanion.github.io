'use strict';
const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page }) => {
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    await page.addInitScript(() => {
        let seed = 239;
        Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    });
});

async function home(page) {
    await page.goto('/');
    await page.waitForFunction(() => window.AlmanionHomeStars && window.AlmanionSettings?.ready);
    await page.evaluate(() => AlmanionSettings.update({ animationLevel: 'max', expTheme: 'dark' }));
    await page.waitForTimeout(1000);
}

test('the aurora lights up beside the active flakes and clears on expiry or reduced motion', async ({ page }) => {
    await page.setViewportSize({ width: 1670, height: 940 });
    const time = new Date('2026-12-13T12:00:00Z');
    await page.clock.install({ time });
    await page.clock.pauseAt(new Date(time.getTime() + 1000));
    await page.goto('/');
    await page.clock.runFor(950);
    // Sample the painted canvas. The original flakes and their hairlines
    // cover very few pixels compared with a translucent band of light.
    const lit = x => page.locator('.home-starfield').evaluate((sky, x) => {
        const { data } = sky.getContext('2d').getImageData(x, 120, 265, 426);
        let count = 0;
        for (let i = 3; i < data.length; i += 4) if (data[i] > 8) count++;
        return count;
    }, x);
    expect(await lit(0)).toBeLessThan(1500);
    await page.mouse.move(132, 320);
    await page.clock.runFor(800);
    expect(await lit(0)).toBeGreaterThan(15000);
    expect(await lit(1400)).toBeLessThan(1500);
    await page.mouse.click(132, 320);
    await page.evaluate(() => document.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' })));
    await page.clock.runFor(560);
    expect(await lit(0)).toBeGreaterThan(10000);
    await page.clock.runFor(2600);
    expect(await lit(0)).toBeLessThan(1500);
    await page.mouse.move(135, 320);
    await page.clock.runFor(480);
    expect(await lit(0)).toBeGreaterThan(15000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.runFor(160);
    await expect(page.locator('.home-starfield')).toHaveAttribute('data-motion', 'off');
    expect(await lit(0)).toBeLessThan(1500);
});

test('a click travels over existing edges, fades fully and can be disabled independently', async ({ page }, info) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await home(page);
    await page.mouse.click(8, 120);
    await page.waitForFunction(() => AlmanionHomeStars.getState().waveEdges > 3);
    expect(await page.evaluate(() => AlmanionHomeStars.getState().waveReach)).toBeGreaterThan(100);
    await page.waitForTimeout(220);
    await page.screenshot({ path: info.outputPath('wave-dark.png') });
    await page.mouse.move(1430, 895);
    await page.waitForFunction(() => AlmanionHomeStars.getState().waves === 0);
    expect(await page.evaluate(() => AlmanionHomeStars.getState().waveEdges)).toBe(0);
    await page.evaluate(() => AlmanionHomeStars.setWavesEnabled(false));
    await page.mouse.click(8, 120);
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => AlmanionHomeStars.getState().waves)).toBe(0);
    await page.waitForFunction(() => AlmanionHomeStars.getState().edges > 0);
    await page.evaluate(() => { AlmanionHomeStars.setWavesEnabled(true); AlmanionSettings.update({ expTheme: 'light' }); });
    await page.waitForTimeout(700);
    await page.mouse.click(8, 120);
    await page.waitForFunction(() => AlmanionHomeStars.getState().waveEdges > 0);
    await page.screenshot({ path: info.outputPath('wave-light.png') });
    await page.evaluate(() => AlmanionSettings.update({ animationLevel: 'off' }));
    await page.mouse.click(8, 120);
    expect(await page.evaluate(() => AlmanionHomeStars.getState().waves)).toBe(0);
    await page.evaluate(() => AlmanionSettings.update({ animationLevel: 'max' }));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.mouse.click(8, 120);
    expect(await page.evaluate(() => AlmanionHomeStars.getState().waves)).toBe(0);
});

test('navigation, secondary clicks, dragging and open dialogs do not trigger a wave', async ({ page }) => {
    await home(page);
    await page.locator('#gradeTab9').click();
    await expect(page.locator('#gradePanel9')).toBeVisible();
    expect(await page.evaluate(() => AlmanionHomeStars.getState().waves)).toBe(0);
    await page.mouse.click(8, 120, { button: 'right' });
    await page.mouse.move(8, 120);
    await page.mouse.down();
    await page.mouse.move(8, 170);
    await page.mouse.up();
    expect(await page.evaluate(() => AlmanionHomeStars.getState().waves)).toBe(0);
    await page.locator('#settingsButton').click();
    await page.mouse.click(8, 120);
    expect(await page.evaluate(() => AlmanionHomeStars.getState().waves)).toBe(0);
});

test.describe('touch waves', () => {
    test.use({ isMobile: true, hasTouch: true });
    test('scrolling and browser bar resizes keep the visible stars at the same pixels', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 568 });
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await home(page);
        await page.locator('#gradeTab9').tap();
        const field = page.locator('.home-starfield');
        await expect(field).toHaveAttribute('data-motion', 'off');
        // Compare a fixed patch in screen coordinates, including any CSS scaling of the canvas.
        const sample = () => field.evaluate(canvas => {
            const box = canvas.getBoundingClientRect();
            const crop = document.createElement('canvas');
            crop.width = 390;
            crop.height = 500;
            crop.getContext('2d').drawImage(canvas, box.x, box.y, box.width, box.height);
            return crop.toDataURL();
        });
        const initial = await sample();
        await page.locator('.home-content-grid').evaluate(el => el.scrollTo({ top: el.scrollHeight, behavior: 'instant' }));
        expect(await page.locator('.home-content-grid').evaluate(el => el.scrollTop)).toBeGreaterThan(0);
        expect(await sample()).toBe(initial);
        for (const height of [620, 880, 800]) {
            await page.setViewportSize({ width: 390, height });
            await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
            expect(await sample()).toBe(initial);
        }
    });
    test('a tap launches a wave but a touch scroll cancels it', async ({ page }, info) => {
        await page.setViewportSize({ width: 390, height: 667 });
        await home(page);
        await page.touchscreen.tap(4, 150);
        await page.waitForFunction(() => AlmanionHomeStars.getState().waveEdges > 0);
        await page.waitForTimeout(180);
        await page.screenshot({ path: info.outputPath('wave-phone.png') });
        await page.waitForFunction(() => AlmanionHomeStars.getState().waves === 0);
        await page.evaluate(() => {
            const target = document.body;
            const send = (type, x, y) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, clientX: x, clientY: y }));
            send('pointerdown', 4, 150); send('pointermove', 4, 100); send('pointerup', 4, 100);
        });
        expect(await page.evaluate(() => AlmanionHomeStars.getState().waves)).toBe(0);

        await page.setViewportSize({ width: 320, height: 568 });
        await page.locator('#gradeTab9').tap();
        await expect(page.locator('#gradePanel9')).toBeVisible();
        await page.locator('.home-content-grid').evaluate(el => el.scrollTo({ top: el.scrollHeight, behavior: 'instant' }));
        expect(await page.locator('.home-content-grid').evaluate(el => el.scrollTop)).toBeGreaterThan(0);
    });
});
