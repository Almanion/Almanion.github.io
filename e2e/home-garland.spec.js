'use strict';
const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page }) => {
    await page.route('**/*', route =>
        new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
});

async function wirePoint(path, fraction) {
    return path.evaluate((el, f) => {
        const point = el.getPointAtLength(el.getTotalLength() * f).matrixTransform(el.getScreenCTM());
        return { x: point.x, y: point.y };
    }, fraction);
}

async function expectDecorFits(page) {
    const sky = page.locator('.home-garland');
    await expect.poll(() => sky.evaluate(svg => {
        const band = svg.getBoundingClientRect(), main = document.querySelector('#homeMain').getBoundingClientRect();
        const artwork = [...svg.querySelectorAll('.garland-ornament, .garland-halo, .garland-clasp, [href="#garland-crystal"]')];
        return artwork.length > 0 && artwork.every(el => {
            const b = el.getBoundingClientRect();
            return b.width > 0 && b.height > 0 && b.left >= band.left && b.right <= band.right &&
                b.top >= band.top && b.bottom <= band.bottom;
        }) && band.left === 0 && Math.abs(band.right - document.documentElement.clientWidth) < .1 &&
            band.bottom <= main.top + .1;
    })).toBe(true);
    const digits = sky.locator('.garland-span:last-child .garland-pendant > use:is([href="#garland-six"], [href="#garland-seven"])');
    await expect(digits).toHaveCount(2);
    await expect(digits.first()).toHaveAttribute('href', '#garland-six');
    await expect(digits.last()).toHaveAttribute('href', '#garland-seven');
    const [six, seven, halo] = await Promise.all([
        digits.first().boundingBox(), digits.last().boundingBox(), sky.locator('.garland-halo').last().boundingBox()
    ]);
    expect(six.x).toBeGreaterThan(halo.x + halo.width);
    const gap = seven.x - (six.x + six.width);
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThan(six.width);
    expect(Math.abs(six.y + six.height - seven.y - seven.height)).toBeLessThan(six.height * .1);
    const paths = sky.locator('.garland-core');
    expect((await wirePoint(paths.first(), 0)).x).toBeCloseTo(0, 0);
    expect((await wirePoint(paths.last(), 1)).x).toBeCloseTo(await sky.evaluate(el => el.getBoundingClientRect().right), 0);
}

test('67 reads as a pair and all the lights fit the strip across breakpoints', async ({ page }) => {
    await page.goto('/');
    for (const width of [320, 390, 600, 601, 768, 1000, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        await expect(page.locator('.garland-core')).toHaveCount(width <= 600 ? 2 : 3);
        await expectDecorFits(page);
    }
});

test('crossing or clicking the cord leaves its strands and pendants still', async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 800 });
    await page.goto('/');
    const paths = page.locator('.garland-core');
    await expect(paths).toHaveCount(3);
    const p = await wirePoint(paths.nth(1), .6);
    const drawing = page.locator('.home-garland-strands');
    const before = await drawing.innerHTML();
    expect(await page.evaluate(p => document.elementFromPoint(p.x, p.y).matches('.home-garland-band'), p)).toBe(true);
    await page.mouse.move(p.x, p.y - 7);
    await page.mouse.move(p.x, p.y + 7, { steps: 4 });
    await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(150);
    expect(await drawing.innerHTML()).toBe(before);
    expect(await page.evaluate(() => AlmanionHomeStars.getState().waves)).toBe(0);
    const moving = await drawing.evaluate(el => el.getAnimations({ subtree: true })
        .filter(a => !a.effect.target.classList.contains('garland-halo')).length);
    expect(moving).toBe(0);
});

test.describe('phone garland', () => {
    test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });
    test('the full-width decoration stays above the controls in both orientations and ignores taps', async ({ page }) => {
        await page.goto('/');
        for (const [width, height] of [[390, 844], [844, 390]]) {
            await page.setViewportSize({ width, height });
            const nav = page.locator('#homePhoneNav');
            await expect(nav).toBeVisible();
            const paths = page.locator('.garland-core');
            await expect(paths).toHaveCount(width <= 600 ? 2 : 3);
            await expectDecorFits(page);
            const drawing = page.locator('.home-garland-strands');
            const rest = await drawing.innerHTML(), p = await wirePoint(paths.first(), .6);
            await page.touchscreen.tap(p.x, p.y);
            await page.waitForTimeout(150);
            expect(await drawing.innerHTML()).toBe(rest);
            expect(await page.evaluate(() => AlmanionHomeStars.getState().waves)).toBe(0);
            const bar = await nav.boundingBox();
            expect(bar.y + bar.height).toBeCloseTo(height, 0);
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        }
        await page.locator('#homeSearchOpen').tap();
        await expect(page.locator('#homeSearchDialog')).toBeVisible();
    });
});

test('header lights follow motion settings, system theme and viewport changes', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'no-preference' });
    await page.goto('/');
    const sky = page.locator('.home-garland');
    const lights = sky.locator('.garland-halo');
    await expect(lights).toHaveCount(3);
    await expect(sky).toHaveCSS('pointer-events', 'none');
    await expect(lights.first()).toHaveCSS('animation-name', 'garland-glow');
    const gold = () => sky.evaluate(el => getComputedStyle(el).getPropertyValue('--garland-gold'));
    const darkGold = await gold();
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await expect.poll(gold).not.toBe(darkGold);
    await expect(lights.first()).toHaveCSS('animation-name', 'none');
    await expect(page.locator('.home-starfield')).toHaveAttribute('data-motion', 'off');
    await page.setViewportSize({ width: 320, height: 740 });
    await expect(lights).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    for (const level of ['off', 'medium', 'max']) {
        await page.evaluate(level => window.AlmanionSettings.update({ animationLevel: level }), level);
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await expect(lights.first()).toHaveCSS('animation-name', level === 'max' ? 'garland-glow' : 'none');
    }
    await page.locator('#homeSearchOpen').click();
    await expect(page.locator('#homeSearchDialog')).toBeVisible();
});

test('a saved drawing or photo takes precedence over the garland', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.garland-halo').first()).toBeVisible();
    const headerTop = () => page.locator('.home-header').evaluate(el => el.getBoundingClientRect().top);
    const firstTop = await headerTop();
    const photo = await page.evaluate(() => document.createElement('canvas').toDataURL('image/jpeg').split(',')[1]);
    const drawing = JSON.stringify([{ color: '#78d8b7', size: 15, erase: false, points: [3500, 5000, 6500, 5000] }]);
    for (const [selector, record] of [
        ['#homeArtBackground', { drawing }],
        ['#homeArtBackgroundPhoto', { drawing: '[]', photo }]
    ]) {
        await page.evaluate(record => localStorage.setItem('almanion:home-art:published', JSON.stringify(record)), record);
        await page.reload();
        await expect(page.locator(selector)).toBeVisible();
        await expect(page.locator('.home-garland')).toBeHidden();
        await expect(page.locator('.home-starfield')).toBeVisible();
        expect(await headerTop()).toBe(firstTop);
    }
    await page.evaluate(() => localStorage.removeItem('almanion:home-art:published'));
    await page.reload();
    await expect(page.locator('.garland-halo').first()).toBeVisible();
});

test('an old snow preference leaves notes and formula sheets clear', async ({ page }) => {
    await page.addInitScript(() => {
        localStorage.setItem('siteSettings', JSON.stringify({ newYearMode: true }));
        localStorage.setItem('newYearMode', 'true');
    });
    const decor = page.locator('.home-garland, .home-starfield, .snowflake, .ny-decorated, .new-year-mode, #nySettingsModal');
    for (const file of ['physics-10.html', 'geometry-formulas.html', 'physics-exam.html', 'matcenter.html']) {
        await page.goto('/' + file);
        expect(await page.evaluate(() => localStorage.getItem('newYearMode'))).toBe('true');
        expect(await page.locator('script[src*="newyear.js"]').count()).toBe(0);
        // Old clients may still request the optional script on demand.
        await page.addScriptTag({ url: '/newyear.js' });
        await expect(decor).toHaveCount(0);
        if (file === 'geometry-formulas.html') await expect(page.locator('.katex:visible').first()).toBeVisible();
    }
});
