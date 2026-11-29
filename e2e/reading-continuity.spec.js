'use strict';
const { test, expect } = require('@playwright/test');

test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page }) => {
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
});

test('search corrects a missing soft sign, restores math and expands МКТ', async ({ page }) => {
    await page.goto('/');
    await page.locator('#homeSearchOpen').click();
    const input = page.locator('#searchInput');
    await input.fill('закон Далтона');
    await page.getByRole('button', { name: /Искать «закон Дальтона»/i }).click();
    const result = page.locator('.search-result-item').filter({ hasText: 'Закон Дальтона' }).first();
    await expect(result.locator('.katex')).not.toHaveCount(0);
    await input.fill('МКТ');
    await expect(page.locator('.search-result-item strong').first()).toContainText(/Основные положения молекулярно-кинетической теории/i);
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
        const link = page.locator('.home-reading-resume[href*="physics-10"]').first();
        await expect(link).toHaveAttribute('href', /resume=1#izoprotsessy/);
        await expect(page.locator('a.home-reading-start[href="physics-10.html"]').first()).toBeVisible();
        await link.click();
        await expect(page.locator('.exp-reader-current')).toHaveAttribute('id', topic);
        const box = page.locator('[data-note-block="' + before.block + '"]').first();
        await expect(box).toBeInViewport();
    });
}

test('a quoted correction reaches the owner inbox model and opens its original block', async ({ page }) => {
    const user = { uid: 'test-reader', email: 'reader@example.test' };
    await page.goto('/physics-10.html');
    await expect(page.locator('.exp-reader-current')).toBeVisible();
    const selected = await page.evaluate(user => {
        window.AlmanionAccount = { getUser: () => user };
        const database = () => ({ ref: () => ({ push: () => ({ key: '-1234567890123456789' }),
            update: async data => { window.reportWrite = data; } }) });
        database.ServerValue = { TIMESTAMP: 1234 };
        window.firebase = { database };
        const el = document.querySelector('.exp-reader-current .definition-box strong');
        const range = document.createRange(); range.selectNodeContents(el);
        el.scrollIntoView({ block: 'center' }); getSelection().removeAllRanges(); getSelection().addRange(range);
        return { quote: range.toString(), block: AlmanionReading.address(el).block };
    }, user);
    await page.getByRole('button', { name: 'Сообщить об ошибке' }).click();
    await page.getByLabel('Что исправить?').fill('Уточните обозначение <p>.');
    await page.getByRole('button', { name: 'Отправить', exact: true }).click();
    await expect(page.getByText('Сообщение отправлено.')).toBeVisible();
    const item = await page.evaluate(() => window.reportWrite['noteErrorReports/-1234567890123456789']);
    expect(item).toMatchObject({ quote: selected.quote, block: selected.block, status: 'pending', authorUid: user.uid });
    await page.addScriptTag({ url: '/account-notifications.js' });
    await page.evaluate(item => {
        const href = new URL(item.page, location.href);
        href.searchParams.set('block', item.block); href.hash = item.topic;
        const panel = window.AlmanionAccountNotifications.create({baseUrl: location.href, resolveReport: async () => {}});
        document.body.append(panel.bell);
        panel.update({ reports: { status: 'ready', count: 1, entries: [{ id: 'sample', kind: 'reports', at: 1234,
            context: item.title, title: item.comment, description: item.quote, href: href.href }] } });
        panel.show(panel.bell);
    }, item);
    const entry = page.locator('.account-notifications-entry[data-kind=reports]');
    await expect(entry).toContainText(selected.quote);
    await entry.click();
    await expect(page.locator('[data-note-block="' + selected.block + '"]').first()).toBeInViewport();
});
