'use strict';

const { test, expect } = require('@playwright/test');
const signalEngine = require('../game-source/signal-frontier/src/engine');
const savedProfile = require('../game-source/orbital-courier/docs/completed-v8-profile.json');
const gameURL = '/games/orbital-courier/offline.html';
const saveKey = 'orbital-courier-save-v8';

test.use({ serviceWorkers: 'block' });

test.beforeEach(async ({ page }) => {
    await page.route('**/*', route => {
        const host = new URL(route.request().url()).hostname;
        return host === '127.0.0.1' || host === 'localhost' ? route.continue() : route.abort();
    });
});

test('home game button opens the catalogue and both games remain reachable', async ({ page }) => {
    await page.goto('/');
    await page.locator('.home-game-link').click();
    await expect(page).toHaveURL(/\/games\/$/);
    await page.locator('a[href="signal-frontier/"]').click();
    await expect(page).toHaveURL(/\/games\/signal-frontier\/$/);
    await expect(page.locator('#start')).toBeVisible();
    await page.waitForFunction(() => window.SignalGame);
    await expect(page.locator('.mission-list button:visible').first()).toHaveId('start-front');
    const expectedVersion = signalEngine.make(signalEngine.front.profile).version;
    const landing = await page.evaluate(() => SignalGame.snapshot());
    expect(landing.version).toBe(expectedVersion);
    expect(landing.campaign.id).toBe(signalEngine.front.profile);
    expect(signalEngine.map(landing).id).toBe(signalEngine.front.id);
    expect(landing.front.stage).toBe(0);
    await page.goBack();
    await page.locator('a[href="orbital-courier/"]').click();
    await expect(page).toHaveURL(/\/games\/orbital-courier\/$/);
    await expect(page).toHaveTitle(/Орбитальный курьер 10/);
    await expect(page.locator('#continueButton')).toBeVisible();
    expect(await page.evaluate(() => Orbital.Campaign.order.length)).toBe(88);
    expect(await page.evaluate(() => Orbital.SECTORS.at(-1).name)).toBe('Приливная линия');
});

for (const [width, height] of [[1366, 768], [320, 568], [390, 844], [844, 390]]) {
    test(`game launches with reachable controls at ${width}x${height}`, async ({ browser }, testInfo) => {
        const context = await browser.newContext({ viewport: { width, height },
            isMobile: width < 900, hasTouch: width < 900, serviceWorkers: 'block' });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        try {
            await page.goto('http://127.0.0.1:4173' + gameURL);
            await page.locator('#continueButton').click();
            await expect(page.locator('#gameCanvas')).toBeVisible();
            await expect.poll(() => page.evaluate(() => Orbital.App.transitioning)).toBeFalsy();
            const launch = page.locator('#launchButton:visible, #mobileLaunch:visible').first();
            await expect(launch).toBeInViewport();
            expect(await page.evaluate(() => document.documentElement.scrollWidth -
                document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
            await page.screenshot({ path: testInfo.outputPath('game.png') });
            await launch.click();
            await expect.poll(() => page.evaluate(() => Orbital.App.state?.status)).toBe('flying');
            const saved = await page.evaluate(() => JSON.stringify([Orbital.App.profile.credits, Orbital.App.profile.xp, Orbital.App.profile.records]));
            await page.locator('[data-action=retry]:visible').first().click();
            expect(await page.evaluate(() => Orbital.App.state)).toBeNull();
            await expect(page.locator('#modal')).not.toBeVisible();
            expect(await page.evaluate(() => JSON.stringify([Orbital.App.profile.credits, Orbital.App.profile.xp, Orbital.App.profile.records]))).toBe(saved);
            await launch.click();
            await page.keyboard.press('r');
            expect(await page.evaluate(() => Orbital.App.state)).toBeNull();
            await expect(page.locator('#modal')).not.toBeVisible();
            expect(errors).toEqual([]);
        } finally {
            await context.close();
        }
    });
}

test('version 8 save retains balances and progress through upgrade and reload', async ({ page }) => {
    // Seed an actual browser storage entry once, not a mocked storage implementation.
    await page.goto('/');
    await page.evaluate(({ key, profile }) => localStorage.setItem(key, JSON.stringify(profile)),
        { key: saveKey, profile: savedProfile });
    await page.goto(gameURL);
    for (let visit = 0; visit < 2; visit++) {
        await expect(page.locator('#continueButton')).toBeVisible();
        const profile = await page.evaluate(() => Orbital.App.profile);
        for (const key of ['credits', 'data', 'xp', 'upgrades', 'records', 'receipts', 'courses', 'skin', 'trail']) {
            expect(profile[key], key).toEqual(savedProfile[key]);
        }
        expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).version, saveKey)).toBe(8);
        if (visit === 0) await page.reload();
    }
});
