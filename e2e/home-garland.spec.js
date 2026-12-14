'use strict';
const { test, expect } = require('@playwright/test');
const { PNG } = require('pngjs');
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
    // ResizeObserver replaces the spans together. Measure all three in the same frame.
    const [six, seven, halo] = await sky.evaluate(svg => [
        svg.querySelector('[href="#garland-six"]'), svg.querySelector('[href="#garland-seven"]'),
        [...svg.querySelectorAll('.garland-halo')].at(-1)
    ].map(el => el.getBoundingClientRect().toJSON()));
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

test('only consecutive 6 and 7 clicks send a single gold wave down the wire', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 1200, height: 800 });
    await page.clock.install({ time: new Date('2026-12-14T12:00:00Z') });
    await page.clock.pauseAt(new Date('2026-12-14T12:00:01Z'));
    await page.goto('/');
    await page.clock.runFor(300);
    const six = page.locator('.home-garland-code [data-digit="6"]');
    const seven = page.locator('.home-garland-code [data-digit="7"]');
    const wave = page.locator('.garland-wave');
    const spark = wave.locator('.garland-spark');
    const pair = page.locator('.garland-pendant:has([href="#garland-six"], [href="#garland-seven"]) .garland-bright');
    const wire = page.locator('.garland-core');
    const paths = () => wire.evaluateAll(els => els.map(el => el.getAttribute('d')));
    const original = await paths();
    await seven.click();
    await six.click();
    await expect(wave).toHaveCount(0);
    await page.mouse.click(100, 10);
    await seven.click();
    await expect(wave).toHaveCount(0);
    await six.click();
    await seven.click();
    await expect(pair).toHaveCount(2);
    await expect(wave).toHaveCount(1);
    expect(await wave.locator('#garland-trace').getAttribute('d')).toBe(original.join(' '));
    await page.clock.runFor(180);
    const x = async () => (await spark.boundingBox()).x;
    expect(await x()).toBeGreaterThan(900);
    await page.clock.runFor(700);
    expect(await x()).toBeLessThan(400);
    await six.click();
    await seven.click();
    await expect(wave).toHaveCount(1);
    await page.clock.runFor(2100);
    await expect(wave).toHaveCount(0);
    await expect(pair).toHaveCount(0);
    expect(await paths()).toEqual(original);
    expect(await page.evaluate(() => AlmanionHomeStars.getState().waves)).toBe(0);
});

test('keyboard activation gives a stationary glow with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.getByRole('button', { name: 'Цифра 6 на гирлянде' }).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Цифра 7 на гирлянде' })).toBeFocused();
    await page.keyboard.press('Space');
    await expect(page.locator('.garland-wave')).toHaveCount(1);
    await expect(page.locator('.garland-spark')).toHaveCount(0);
    await expect(page.locator('.garland-flare').first()).toHaveCSS('opacity', '1');
    await expect(page.locator('.garland-wave')).toHaveCount(0);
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

test('the street spans the desktop only and leaves the header actions free', async ({ page }) => {
    await page.goto('/');
    const street = page.locator('.home-skyline');
    await expect(street).toHaveAttribute('aria-hidden', 'true');
    await expect(street).toHaveCSS('background-size', 'auto 100%');
    await expect(street).toHaveCSS('pointer-events', 'none');
    for (const [width, height] of [[1920, 1080], [1440, 900], [1280, 720], [960, 600], [768, 1024], [600, 800], [390, 844], [320, 568], [568, 320], [601, 800]]) {
        await page.setViewportSize({ width, height });
        if (width <= 600) await expect(street).toBeHidden();
        else await expect(street).toBeVisible();
        await expect.poll(() => street.evaluate(el => {
            const box = s => document.querySelector(s).getBoundingClientRect();
            const image = el.getBoundingClientRect(), content = box('.home-content-grid');
            const phone = !document.querySelector('#homePhoneNav').hidden;
            const fits = phone
                ? image.height === 0 && Math.abs(content.bottom - box('#homePhoneNav').top) < 1
                : image.height > 0 && image.height <= 76 && image.left === 0 &&
                  Math.abs(image.right - document.documentElement.clientWidth) < 1 &&
                  content.bottom <= image.top + 1 && Math.abs(image.bottom - box('#homeMain').bottom) < 1;
            const actions = document.querySelectorAll('#homeControls > button, #homeSearchOpen');
            return fits && box('.home-header').bottom <= content.top + 1 &&
                [...actions].every(button => {
                    const { x, y, width, height } = button.getBoundingClientRect();
                    const hit = document.elementFromPoint(x + width / 2, y + height / 2);
                    return width >= 44 && height >= 44 && button.contains(hit);
                });
        })).toBe(true);
    }
});

test.describe('phone garland', () => {
    test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });
    test('a tap on each painted digit works without a frost wave on a small phone', async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 568 });
        await page.goto('/');
        for (const digit of ['six', 'seven']) {
            const icon = page.locator('.garland-ornament[href="#garland-' + digit + '"]');
            await expect(icon).toBeVisible();
            const b = await icon.boundingBox();
            await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
        }
        await expect(page.locator('.garland-wave')).toHaveCount(1);
        expect(await page.evaluate(() => AlmanionHomeStars.getState())).toMatchObject({ waves: 0, touchActive: false });
        await page.setViewportSize({ width: 844, height: 390 });
        await expect(page.locator('.garland-wave')).toHaveCount(0);
        await expectDecorFits(page);
    });
    test('the full-width decoration stays above the controls in both orientations and ignores taps', async ({ page }) => {
        await page.goto('/');
        for (const [width, height] of [[390, 844], [844, 390]]) {
            await page.setViewportSize({ width, height });
            const nav = page.locator('#homePhoneNav');
            await expect(nav).toBeVisible();
            const paths = page.locator('.garland-core');
            await expect(paths).toHaveCount(width <= 600 ? 2 : 3);
            await expectDecorFits(page);
            await expect(page.locator('.home-skyline')).toBeHidden();
            expect(await page.locator('#homeMain').evaluate(el => getComputedStyle(el, '::before').display)).toBe('none');
            const drawing = page.locator('.home-garland-strands');
            const rest = await drawing.innerHTML(), p = await wirePoint(paths.first(), .6);
            await page.touchscreen.tap(p.x, p.y);
            await page.waitForTimeout(150);
            expect(await drawing.innerHTML()).toBe(rest);
            expect(await page.evaluate(() => AlmanionHomeStars.getState().waves)).toBe(0);
            const bar = await nav.boundingBox();
            expect(bar.y + bar.height).toBeCloseTo(height, 0);
            const grid = page.locator('.home-content-grid');
            await grid.evaluate(el => { el.scrollTop = el.scrollHeight; });
            const directory = await grid.boundingBox();
            expect(directory.y + directory.height).toBeCloseTo(bar.y, 0);
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        }
        await page.locator('#homeSearchOpen').tap();
        await expect(page.locator('#homeSearchDialog')).toBeVisible();
    });
    test('a wide landscape phone keeps the street hidden until resized to a tablet', async ({ page }) => {
        await page.setViewportSize({ width: 956, height: 440 });
        await page.goto('/');
        const street = page.locator('.home-skyline');
        await expect(street).toBeHidden();
        await page.setViewportSize({ width: 1024, height: 768 });
        await expect(street).toBeVisible();
    });
});

test.describe('tower clock', () => {
    // A half-hour offset catches clocks using the server or UTC minute.
    test.use({ timezoneId: 'Asia/Kolkata', reducedMotion: 'reduce' });
    test('tracks local minutes across midnight and resyncs on return', async ({ page }) => {
        await page.clock.install({ time: new Date('2026-12-13T18:29:58Z') });
        await page.clock.pauseAt(new Date('2026-12-13T18:29:59.500Z'));
        await page.goto('/');
        const angles = () => page.locator('#homeClock path[transform]').evaluateAll(hands =>
            hands.map(hand => hand.getAttribute('transform')));
        expect(await angles()).toEqual(['rotate(359.5)', 'rotate(354)']);
        await page.clock.runFor(500);
        expect(await angles()).toEqual(['rotate(0)', 'rotate(0)']);
        await page.clock.fastForward(90 * 60000);
        expect(await angles()).toEqual(['rotate(45)', 'rotate(180)']);
        await page.clock.setSystemTime(new Date('2026-12-14T02:50:23Z'));
        await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
        expect(await angles()).toEqual(['rotate(250)', 'rotate(120)']);
    });
});

test('the distant streets keep separate lots and fixed windows while the fair moves', async ({ page }) => {
    await page.setViewportSize({ width: 1536, height: 64 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/images/winter-skyline.svg#night-live');
    for (const id of ['distant-hill', 'back-street']) {
        const overlaps = await page.locator('#' + id).evaluate(row => {
            const tile = row.ownerSVGElement.getBoundingClientRect();
            const lots = Array.from(row.querySelectorAll(':scope > use'), lot => lot.getBoundingClientRect());
            if (!lots.length) throw Error('Empty skyline');
            return lots.filter((lot, i) => lot.width <= 0 || lot.right > tile.right ||
                lot.left < (i ? lots[i - 1].right : tile.left)).map(lot => lot.left);
        });
        expect(overlaps, id).toEqual([]);
    }

    // Isolate the hills so passing cabins and smoke cannot mask a moving window.
    await page.locator('#town-distance ~ *').evaluateAll(nodes => nodes.forEach(node => node.remove()));
    const background = async () => PNG.sync.read(await page.screenshot({ scale: 'css' })).data;
    const initial = await background();
    await page.waitForTimeout(600);
    expect(initial.equals(await background())).toBe(true);
});

test('the winter street moves around a still bridge and stops for reduced motion', async ({ page }) => {
    // At this width one CSS pixel corresponds to one unit of the street artwork.
    await page.setViewportSize({ width: 1536, height: 960 });
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'no-preference' });
    await page.clock.setFixedTime(new Date('2026-12-13T18:15:00Z'));
    await page.goto('/');
    await page.addStyleTag({ content: '.home-starfield { visibility: hidden }' });
    const street = page.locator('.home-skyline');
    await expect(street).toHaveCSS('background-image', /#night-live/);
    // The entrance animations temporarily put the page on different compositor
    // layers. Sample the static bridge only after that one-time change settles.
    await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.allSettled(document.getAnimations()
            .filter(animation => animation.effect.getComputedTiming().endTime < Infinity)
            .map(animation => animation.finished));
    });
    const frame = async () => PNG.sync.read(await street.screenshot({ scale: 'css' })).data;
    const initial = await frame();
    await expect.poll(async () => {
        const next = await frame();
        const changed = (left, right, top = 0, bottom = 64) => {
            for (let y = top; y < bottom; y++) {
                const start = (y * 1536 + left) * 4, end = start + (right - left) * 4;
                if (!initial.subarray(start, end).equals(next.subarray(start, end))) return true;
            }
            return false;
        };
        return {
            trees: [188, 845, 1326].map(x => changed(x - 18, x + 18)),
            wheel: changed(1106, 1164),
            smoke: changed(897, 914, 0, 20),
            scarf: changed(879, 886, 42, 51),
            flag: changed(411, 420, 18, 29),
            bridge: changed(596, 690, 0, 42),
            water: changed(596, 690, 44)
        };
    }).toEqual({
        trees: [true, true, true], wheel: true, smoke: true, scarf: true,
        flag: true, bridge: false, water: true
    });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(street).toHaveCSS('background-image', /#night"\)$/);
    const still = await frame();
    await page.waitForTimeout(500);
    expect(still.equals(await frame())).toBe(true);
});

test('header and waterfront follow motion settings, system theme and viewport changes', async ({ page }) => {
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
    const street = page.locator('.home-skyline');
    await expect(street).toHaveCSS('background-image', /winter-skyline\.svg.*#night-live/);
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await expect(street).toHaveCSS('background-image', /winter-skyline\.svg[^#]*$/);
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
        await expect(street).toBeHidden();
        await page.setViewportSize({ width: 1440, height: 900 });
        await expect(street).toBeVisible();
        await expect(street).toHaveCSS('background-image', level === 'max' ? /#day-live/ : /winter-skyline\.svg[^#]*$/);
        await page.setViewportSize({ width: 320, height: 740 });
    }
    await page.locator('#homeSearchOpen').click();
    await expect(page.locator('#homeSearchDialog')).toBeVisible();
});

test('a saved drawing or photo takes precedence over the garland and skyline', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.garland-halo').first()).toBeVisible();
    await expect(page.locator('.home-skyline')).toBeVisible();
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
        await expect(page.locator('.home-skyline')).toBeHidden();
        await expect(page.locator('.home-starfield')).toBeVisible();
        expect(await headerTop()).toBe(firstTop);
    }
    await page.evaluate(() => localStorage.removeItem('almanion:home-art:published'));
    await page.reload();
    await expect(page.locator('.garland-halo').first()).toBeVisible();
    await expect(page.locator('.home-skyline')).toBeVisible();
});

test('an old snow preference leaves notes and formula sheets clear', async ({ page }) => {
    await page.addInitScript(() => {
        localStorage.setItem('siteSettings', JSON.stringify({ newYearMode: true }));
        localStorage.setItem('newYearMode', 'true');
    });
    const decor = page.locator('.home-garland, .home-skyline, .home-starfield, .snowflake, .ny-decorated, .new-year-mode, #nySettingsModal');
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
