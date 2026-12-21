'use strict';

const { test, expect } = require('@playwright/test');

test('catalogue keeps every game and both editions reachable without loading the games', async ({ page }) => {
    const runtimes = [];
    page.on('request', request => {
        if (['document', 'script'].includes(request.resourceType()) &&
            /\/games\/(lumen|signal-frontier|orbital-courier)\//.test(request.url())) {
            runtimes.push(request.url());
        }
    });
    await page.goto('/games/');
    const actions = page.locator('article .actions a');
    await expect(page.getByRole('article')).toHaveCount(3);
    await expect(actions).toHaveCount(4);
    expect(await actions.evaluateAll(links => links.map(link => link.getAttribute('href')))).toEqual([
        'lumen/', 'signal-frontier/?renderer=canvas', 'signal-frontier/?renderer=babylon', 'orbital-courier/'
    ]);
    for (const width of [320, 390, 720, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        for (const action of await actions.all()) {
            await action.scrollIntoViewIfNeeded();
            expect(await action.evaluate(link => {
                const rect = link.getBoundingClientRect();
                const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
                return rect.height >= 44 && hit?.closest('a') === link;
            })).toBe(true);
        }
    }
    expect(runtimes).toEqual([]);
    await page.locator('.orbital .launch').click();
    await expect(page).toHaveURL(/\/games\/orbital-courier\/$/);
    await expect(page).toHaveTitle(/Орбитальный курьер/);
});

test('catalogue pauses CSS and SVG motion together and remembers the switch', async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 1300 });
    await page.goto('/games/');
    const toggle = page.getByRole('switch', { name: 'Анимация' });
    const ship = page.locator('.chart');
    const expectMotion = async running => {
        await expect(toggle).toHaveAttribute('aria-checked', String(running));
        for (const selector of ['.vega', '.relay']) {
            await expect(page.locator(selector)).toHaveCSS('animation-play-state', running ? 'running' : 'paused');
        }
        await expect.poll(() => ship.evaluate(element => element.animationsPaused())).toBe(!running);
    };
    await expectMotion(true);
    await toggle.press('Space');
    await expectMotion(false);
    await page.reload();
    await expectMotion(false);
    await toggle.click();
    await expectMotion(true);
    await page.setViewportSize({ width: 390, height: 640 });
    await expect.poll(() => ship.evaluate(element => element.animationsPaused())).toBe(true);
    await ship.scrollIntoViewIfNeeded();
    await expect.poll(() => ship.evaluate(element => element.animationsPaused())).toBe(false);
    await expect(page.locator('.vega')).toHaveCSS('animation-play-state', 'paused');
});

test('catalogue respects reduced motion and site preferences', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/games/');
    const hidden = async () => {
        await expect(page.locator('.motion')).toBeHidden();
        await expect(page.locator('.vega')).toHaveCSS('animation-name', 'none');
        expect(await page.locator('.chart').evaluate(svg => svg.animationsPaused())).toBe(true);
    };
    await hidden();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(page.locator('.motion')).toBeVisible();
    for (const animationLevel of ['medium', 'off']) {
        await page.evaluate(level => localStorage.setItem('siteSettings', JSON.stringify({ animationLevel: level })), animationLevel);
        await page.reload();
        if (animationLevel === 'off') await hidden();
        else {
            await expect(page.locator('.vega')).toHaveCSS('animation-play-state', 'running');
            await expect(page.locator('.shuttle')).toHaveCSS('animation-name', 'none');
        }
    }
});
