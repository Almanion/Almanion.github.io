const { test, expect } = require('@playwright/test');

test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page }) => {
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    // Exercise the real account UI without reaching Firebase or writing user data.
    await page.addInitScript(() => {
        const snapshot = { val: () => null, exists: () => false, forEach() {} };
        const ref = () => ({
            on() {}, off() {}, child: ref, once: async () => snapshot,
            set: async () => {}, update: async () => {}, remove: async () => {},
            transaction: async () => ({ snapshot, committed: false }),
            push: ref, onDisconnect: () => ({ remove: async () => {}, cancel: async () => {} })
        });
        const auth = {
            currentUser: null, useDeviceLanguage() {}, setPersistence: async () => {},
            onAuthStateChanged: callback => { setTimeout(() => callback(null), 0); return () => {}; },
            signInAnonymously: async () => { throw new Error('Offline test'); }
        };
        const authFactory = () => auth;
        authFactory.Auth = { Persistence: { LOCAL: 'local', SESSION: 'session', NONE: 'none' } };
        const database = () => ({ ref });
        database.ServerValue = { TIMESTAMP: 0 };
        const app = { options: {}, auth: authFactory, database };
        window.firebase = { apps: [app], app: () => app, initializeApp: () => app, auth: authFactory, database };
    });
});

for (const width of [320, 390, 768, 820, 1024, 1440]) {
    test(`home hierarchy, themes and keyboard navigation at ${width}px`, async ({ page }, info) => {
        await page.setViewportSize({ width, height: 900 });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto('/');
        await page.waitForFunction(() => window.AlmanionHomeDashboard && window.AlmanionSettings?.ready);
        await expect(page.locator('#homeControls #accountBtn')).toBeVisible();
        await expect(page.locator('#homeControls #settingsButton')).toBeVisible();
        await expect(page.locator('#homePrivilegedActions')).toBeHidden();
        for (const settings of [
            { experimental: true, expMode: 'prism', expTheme: 'light' },
            { experimental: true, expMode: 'prism', expTheme: 'dark' },
            { experimental: true, expMode: 'graphite', expTheme: 'dark' },
            { experimental: false, theme: 'sepia' }
        ]) {
            await page.evaluate(settings => window.AlmanionSettings.update(settings), settings);

            await page.locator('#gradeTab10').click();

            await page.waitForTimeout(250);
            const geometry = await page.evaluate(() => {
                const r = selector => {
                    const box = document.querySelector(selector).getBoundingClientRect();
                    return { left: box.left, right: box.right, top: box.top, bottom: box.bottom };
                };
                const cards = [...document.querySelectorAll('.subject-card:not([hidden])')]
                    .filter(el => el.getClientRects().length);
                return {
                    overflow: document.documentElement.scrollWidth - innerWidth,
                    title: r('.home-header h1'), controls: r('#homeControls'),
                    account: r('#accountBtn'), settings: r('#settingsButton'),
                    tabs: [...document.querySelectorAll('.grade-tab')].map(el => el.getBoundingClientRect().top),
                    cards: cards.map(el => ({ left: el.getBoundingClientRect().left, right: el.getBoundingClientRect().right })),
                    labels: cards.filter(el => !el.closest('#homePhoneNav')).map(el => el.querySelector('h2')).map(el => el.scrollWidth - el.clientWidth)
                };
            });
            expect(geometry.overflow).toBeLessThan(2);
            expect(geometry.title.right).toBeLessThanOrEqual(geometry.controls.left);
            expect(geometry.settings.right).toBeLessThanOrEqual(geometry.account.left);
            expect(geometry.account.right).toBeLessThanOrEqual(geometry.controls.right);
            expect(Math.max(...geometry.tabs) - Math.min(...geometry.tabs)).toBeLessThan(1);
            expect(geometry.controls.top).toBeLessThan(geometry.title.bottom);
            for (const card of geometry.cards) {
                expect(card.left).toBeGreaterThanOrEqual(0);
                expect(card.right).toBeLessThanOrEqual(width);
            }
            for (const overflow of geometry.labels) expect(overflow).toBeLessThan(2);
            await expect(page.locator('.home-additional-section')).toBeVisible();
            await page.screenshot({ path: info.outputPath(`home-${settings.experimental ? settings.expMode + '-' + settings.expTheme : 'sepia'}.png`), fullPage: true });
        }

        await page.locator('#gradeTab10').focus();
        await page.keyboard.press('ArrowRight');
        await expect(page.locator('#gradeTab11')).toBeFocused();
        await expect(page.locator('#gradePanel11')).toBeVisible();
        await expect(page.locator('#homeDutyCard')).toBeVisible();
        await page.keyboard.press('Home');
        await expect(page.locator('#gradePanelArchive')).toBeVisible();
        await expect(page.locator('#homeTourCard')).toBeVisible();
        await expect(page.locator('.home-additional-section a[href="matcenter.html"]')).toBeVisible();
        await page.reload();
        await expect(page.locator('#gradeTabArchive')).toHaveAttribute('aria-selected', 'true');
        await page.locator('#accountBtn').click();
        await expect(page.locator('#accountOverlay')).toBeVisible();
        await expect(page.locator('#accEmail')).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(page.locator('#accountOverlay')).toBeHidden();
        await page.locator('#settingsButton').click();
        await expect(page.locator('#settingsDoneBtn')).toBeInViewport();
        await page.locator('#settingsDoneBtn').click();
        expect(errors).toEqual([]);
    });
}

for (const width of [390, 1280]) {
    test(`subject symbols stay legible on their visible tiles in each palette at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 844 });
        await page.goto('/');
        await page.waitForFunction(() => window.AlmanionHomeDashboard && window.AlmanionSettings?.ready);
        await page.locator('#gradeTab9').click();
        for (const [mode, theme] of [['prism', 'light'], ['prism', 'dark'], ['graphite', 'dark']]) {
            await page.evaluate(([expMode, expTheme]) => {
                window.AlmanionSettings.update({ experimental: true, expMode, expTheme, animationLevel: 'off' });
            }, [mode, theme]);
            const icons = await page.evaluate(() => {
                const canvas = document.createElement('canvas');
                canvas.width = canvas.height = 1;
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                function paint(color) {
                    ctx.fillStyle = color;
                    ctx.fillRect(0, 0, 1, 1);
                }
                function luminance() {
                    const channels = Array.from(ctx.getImageData(0, 0, 1, 1).data, byte => byte / 255)
                        .map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
                    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
                }
                const tiles = [...document.querySelectorAll('.subject-card .subject-icon')].filter(tile => tile.getClientRects().length);
                return tiles.map(tile => {
                    // A phone icon can be transparent over its subject card or the bottom bar.
                    const layers = [];
                    for (let layer = tile; layer; layer = layer.parentElement) layers.unshift(getComputedStyle(layer).backgroundColor);
                    paint('white');
                    layers.forEach(paint);
                    const background = luminance();
                    const svg = tile.querySelector('svg');
                    const ink = getComputedStyle(svg).color;
                    paint(ink);
                    const foreground = luminance();
                    return { subject: tile.closest('[data-subject]').dataset.subject, ink,
                        glyph: svg.querySelector('use')?.getAttribute('href'),
                        contrast: (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05) };
                });
            });
            for (const icon of icons) expect(icon.contrast, `${mode}/${theme}: ${icon.subject}`).toBeGreaterThanOrEqual(3);
            const physics = icons.find(icon => icon.subject === 'physics');
            const ticket = icons.find(icon => icon.subject === 'physics-exam');
            expect(ticket.ink).toBe(physics.ink);
            expect(ticket.glyph).not.toBe(physics.glyph);
        }
    });
}

test('five starting links save on phones and all five are available on wider screens', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto('/');
    await page.waitForFunction(() => window.AlmanionHomeDashboard && window.AlmanionSettings?.ready);
    const signIn = async () => {
        // Account initialization is asynchronous; its initial guest callback
        // must finish before the fixture announces a signed-in user.
        await expect(page.locator('#accountBtn')).toBeVisible();
        await expect(page.locator('#accountBtn')).not.toHaveClass(/\bis-loading\b/);
        await page.evaluate(() => {
            window.AlmanionAccount = { getUser: () => ({ uid: 'home-fixture' }), hasEnglishAccess: async () => true };
            dispatchEvent(new CustomEvent('almanion-account-ready', { detail: { user: { uid: 'home-fixture' } } }));
        });
    };
    await signIn();
    await expect(page.locator('#homeAdditionalEnglish')).toBeVisible();

    await page.locator('#homeQuickCustomize').click();
    await expect(page.locator('#homeQuickDialog')).toBeVisible();
    await expect(page.locator('#homeQuickSave')).toBeInViewport();
    while (await page.locator('#homeQuickDialog .home-quick-option.is-selected').count()) {
        await page.locator('#homeQuickDialog .home-quick-option.is-selected').first().click();
    }
    for (const id of ['physics-10', 'russian-ege', 'duty-10-1', 'likbez', 'matcenter']) {
        await page.locator(`#homeQuickOptions [data-quick-id="${id}"]`).click();
    }
    await expect(page.locator('#homeQuickCount')).toContainText('5 из 5');
    await page.locator('#homeQuickSave').click();
    await expect(page.locator('#homeQuickGrid a')).toHaveCount(3);
    await page.reload();
    await page.waitForFunction(() => window.AlmanionHomeDashboard && window.AlmanionSettings?.ready);
    await signIn();
    await expect(page.locator('#homeQuickGrid a')).toHaveCount(3);
    await expect(page.locator('.home-additional-section a[href="matcenter.html"]')).toBeVisible();
    await expect(page.locator('.home-additional-section a[href="likbez.html"]')).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(page.locator('#homeQuickGrid a')).toHaveCount(5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThan(2);
});

for (const width of [390, 1280]) {
    test('returns from home to a reading block at ' + width, async ({ page }) => {
        await page.setViewportSize({ width, height: 750 });
        const topic = 'izoprotsessy-gazovye-zakony';
        await page.goto('/physics-10.html#' + topic);
        await expect(page.locator('.topic.exp-reader-current')).toHaveAttribute('id', topic);
        await page.locator('#' + topic + ' [data-note-block]').nth(12).evaluate(el => el.scrollIntoView({ block: 'start' }));
        const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('almanion.reading.physics-10.html')));
        await expect.poll(async () => (await stored())?.block).toBeTruthy();
        const before = await stored();
        await page.goto('/');
        const quick = page.locator('#homeQuickGrid a[data-quick-id="physics-10"]');
        const subject = page.locator('#gradePanel10 a[data-subject="physics"]');
        for (const card of [quick, subject]) {
            await expect(card).toHaveAttribute('href', 'physics-10.html?resume=1#' + topic);
            await expect(card.locator('a, button')).toHaveCount(0);
        }
        await expect(page.getByText(/^Продолжить(?: с §| чтение)/)).toHaveCount(0);
        if (width < 768) await quick.click();
        else await subject.press('Enter');
        await expect(page.locator('.exp-reader-current')).toHaveAttribute('id', topic);
        const box = page.locator('[data-note-block="' + before.block + '"]').first();
        await expect(box).toBeInViewport();
    });
}

test('cards follow progress from another tab and fall back to the start when it is cleared', async ({ page, context }) => {
    await page.route('**/home-dashboard.js*', route => route.abort());
    await page.goto('/');
    const quick = page.locator('#homeQuickGrid a[data-quick-id="physics-10"]');
    const subject = page.locator('#gradePanel10 a[data-subject="physics"]');
    await expect(quick).toHaveAttribute('href', 'physics-10.html');
    const other = await context.newPage();
    await other.goto('/manifest.json');
    const key = 'almanion.reading.physics-10.html';
    await other.evaluate(key => localStorage.setItem(key, JSON.stringify({ topic: 'zakon-daltona' })), key);
    for (const card of [quick, subject]) {
        await expect(card).toHaveAttribute('href', 'physics-10.html?resume=1#zakon-daltona');
    }
    await other.evaluate(key => localStorage.setItem(key, '{'), key);
    await expect(subject).toHaveAttribute('href', 'physics-10.html');
    await other.evaluate(key => localStorage.removeItem(key), key);
    await expect(quick).toHaveAttribute('href', 'physics-10.html');
    await other.close();
    await quick.click();
    await expect(page.locator('.topic.exp-reader-current')).toHaveAttribute('id', await page.locator('.topic[id]').first().getAttribute('id'));
});
