'use strict';
const fs = require('node:fs/promises');
const { test, expect } = require('@playwright/test');
const { setupAdmin } = require('./helpers/admin-fixture.cjs');
const { sampleStatistics } = require('./helpers/stats-fixture.cjs');
const S = require('../admin-statistics.js');

const opened = page => page.locator('#reportCards [data-metric="views"] .rp-value');
const whenLoaded = page => expect(page.locator('#reportResults')).toHaveAttribute('aria-busy', 'false');

test('overview reuses completed days, rolls over at Moscow midnight and clears on logout', async ({page}) => {
    const time = Date.parse('2026-12-25T20:55:00Z');
    const day = S.dayNo(time);
    const records = sampleStatistics(10, day + 1);
    const range = async () => page.evaluate(() => adminFixture.ranges().filter(row => row.path === 'analyticsSessions'));
    const refresh = async ms => {
        await page.clock.setFixedTime(new Date(time + ms));
        await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    };
    const rate = end => {
        const { metrics } = S.summarize(records, end - 6, end);
        return Math.round(metrics.returning * 100 / metrics.accounts) + '%';
    };
    await page.clock.setFixedTime(new Date(time));
    await setupAdmin(page, { statistics: records });
    await page.goto('/admin.html', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#pagesCount')).toHaveText('132');
    await expect(page.locator('#returningRate')).toHaveText(rate(day));
    expect(await range()).toEqual([{ path: 'analyticsSessions', first: S.isoDay(day - 6), last: S.isoDay(day) }]);
    await refresh(61000);
    expect((await range()).at(-1)).toEqual({ path: 'analyticsSessions', first: S.isoDay(day), last: S.isoDay(day) });
    await expect(page.locator('#returningRate')).toHaveText(rate(day));
    await refresh(300000);
    await expect(page.locator('#pagesCount')).toHaveText('48');
    await expect(page.locator('#returningRate')).toHaveText(rate(day + 1));
    expect((await range()).at(-1)).toEqual({ path: 'analyticsSessions', first: S.isoDay(day - 5), last: S.isoDay(day + 1) });
    await page.evaluate(() => adminFixture.logout());
    await expect(page.locator('#pagesCount')).toHaveText('—');
    await expect(page.locator('#returningRate')).toHaveText('—');
});

test('only the owner can load and export the new reports, with no background reads on overview', async ({page}) => {
    await setupAdmin(page, { statistics: sampleStatistics() });
    await page.goto('/admin.html', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#pagesCount')).toHaveText('48');
    expect(await page.evaluate(() => adminFixture.reads())).not.toContain('usageCounters');
    await page.locator('#tab-analytics').click();
    await expect(opened(page)).toHaveText('582');
    await expect(page.locator('.rp-plot [role=slider]')).toHaveAttribute('aria-valuenow', '7');
    await page.locator('.rp-plot [role=slider]').press('ArrowLeft');
    await expect(page.locator('.rp-plot [role=slider]')).toHaveAttribute('aria-valuenow', '6');
    await page.locator('[data-metric=accounts]').click();
    await expect(page.locator('#reportChart h3')).toHaveText('Аккаунты');
    await page.locator('[data-report=materials]').click();
    await expect(page.locator('#reportPanels a').first()).toHaveAttribute('href', 'physics-10.html#opytnye-obosnovaniya-mkt');
    await expect(page.locator('#reportPanels')).toContainText('Опытные обоснования');
    await page.locator('[data-report=study]').click();
    await expect(page.locator('#reportPanels')).toContainText('Повторение по предметам');
    await page.locator('[data-report=actions]').click();
    await expect(page.locator('#reportPanels')).toContainText('Формулы');
    await page.locator('[data-report=quality]').click();
    await expect(page.locator('#reportPanels')).toContainText('По устройствам');
    expect((await page.evaluate(() => adminFixture.reads())).filter(name => name === 'usageCounters')).toHaveLength(1);
    const received = page.waitForEvent('download');
    await page.locator('#reportsCsv').click();
    const download = await received;
    const csv = await fs.readFile(await download.path(), 'utf8');
    expect(csv).toContain('Начали занятия');
    expect(csv).toContain('Опытные обоснования');
    expect(csv).not.toMatch(/private-uid|Private title|@|visitorId/);
    await page.evaluate(() => adminFixture.admin());
    await expect(page.locator('#view-overview')).toBeVisible();
    await expect(page.locator('#tab-analytics')).toBeHidden();
    await expect(page.locator('#tab-data')).toBeHidden();
    await expect(page.locator('#reportWorkspace')).toBeHidden();
    await expect(page.locator('#reportsCsv')).toBeHidden();
    await expect(page.locator('#reportPanels')).toBeEmpty();
    await expect(page.locator('#onlineTableBody')).toBeEmpty();
    await expect(page.locator('#allVisitorsList')).toBeEmpty();
    await expect(page.locator('#broadcastCount')).toHaveText('0');
    await expect(page.locator('.stats-grid')).toBeHidden();
    expect((await page.evaluate(() => adminFixture.reads())).filter(name => name === 'usageCounters')).toHaveLength(1);
});

test('user-selected dates, hourly chart and comparison share the same aggregate', async ({page}) => {
    const day = S.dayNo(Date.now());
    await setupAdmin(page, { statistics: sampleStatistics(14, day) });
    await page.goto('/admin.html#analytics', { waitUntil: 'domcontentloaded' });
    await expect(opened(page)).toHaveText('582');
    await page.locator('[data-days="1"]').click();
    await expect(opened(page)).toHaveText('48');
    await expect(page.locator('#reportChart .rp-column')).toHaveCount(24);
    await page.locator('.report-compare').click();
    await whenLoaded(page);
    await expect(page.locator('#reportChart .rp-prev')).toHaveCount(0);
    await page.locator('[data-days="0"]').click();
    await page.locator('#reportFrom').fill(S.isoDay(day - 45));
    await page.locator('#reportTo').fill(S.isoDay(day - 1));
    await page.locator('#reportCustomDates button').click();
    await expect(page.locator('#reportRangeHint')).toHaveText('Выберите не более 31 дня');
    await page.locator('#reportFrom').fill(S.isoDay(day - 2));
    await page.locator('#reportCustomDates button').click();
    await expect(opened(page)).toHaveText('199');
    await expect(page.locator('#reportChart .rp-column')).toHaveCount(2);
    await expect(page.locator('#reportCustomDates')).toBeHidden();
    await page.locator('[data-days="30"]').click();
    await page.locator('[data-report=study]').click();
    await whenLoaded(page);
    await expect(page.locator('#reportStatus')).toContainText('14 из 30');
});

test('partial read failures keep other statistics available and distinct from a measured zero', async ({page}) => {
    await setupAdmin(page, { statistics: sampleStatistics(), failStatistics: 'usageCounters' });
    await page.goto('/admin.html#analytics', { waitUntil: 'domcontentloaded' });
    await expect(opened(page)).toHaveText('582');
    await expect(page.locator('#reportStatus')).toContainText('действия');
    await page.locator('[data-report=materials]').click();
    await expect(page.locator('[data-metric=topicViews] .rp-value')).toHaveText('—');
    await expect(page.locator('#reportPanels')).toContainText('Главная');
    await page.locator('[data-report=quality]').click();
    await expect(page.locator('[data-metric=lcp] .rp-value')).not.toHaveText('—');
});

test('today stops at the current Moscow hour and a failed refresh preserves only the same report', async ({page}) => {
    const time = Date.parse('2026-12-26T14:13:00Z');
    await page.clock.setFixedTime(new Date(time));
    await setupAdmin(page, { statistics: sampleStatistics(14, S.dayNo(time)) });
    await page.goto('/admin.html#analytics', { waitUntil: 'domcontentloaded' });
    await expect(opened(page)).toHaveText('582');
    await page.locator('[data-days="1"]').click();
    await expect(opened(page)).toHaveText('48');
    await expect(page.locator('.rp-plot [role=slider]')).toHaveAttribute('aria-valuenow', '18');
    await expect(page.locator('.rp-plot .rp-now.rp-gap')).toHaveCount(6);
    await page.evaluate(() => adminFixture.failStatistics('all'));
    await page.locator('#refreshUsageBtn').click();
    await expect(page.locator('#reportStatus')).toContainText('Показаны данные на 17:13 МСК');
    await expect(opened(page)).toHaveText('48');
    await expect(page.locator('#reportsCsv')).toBeEnabled();
    await page.locator('[data-days="7"]').click();
    await expect(opened(page)).toHaveText('—');
    await expect(page.locator('#reportsCsv')).toBeDisabled();
    await page.evaluate(() => adminFixture.failStatistics(null));
    await page.locator('#refreshUsageBtn').click();
    await expect(opened(page)).toHaveText('582');
    await expect(page.locator('#reportStatus')).toBeEmpty();
});

test('late data does not survive account changes, even with a direct link', async ({page}) => {
    await setupAdmin(page, { statistics: sampleStatistics(), statsDelay: 380 });
    await page.goto('/admin.html#analytics', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.adminFixture.reads().includes('usageCounters'));
    await page.evaluate(() => window.adminFixture.admin());
    await expect(page.locator('#view-overview')).toBeVisible();
    await expect(page.locator('#tab-analytics')).toBeHidden();
    await expect(page.locator('#reportCards')).toBeEmpty();
    await expect(page.locator('#reportWorkspace')).toBeHidden();
    await page.evaluate(() => window.adminFixture.owner());
    await expect(opened(page)).toHaveText('582');
    await page.evaluate(() => window.adminFixture.logout());
    await expect(page.locator('#reportResults')).toBeHidden();
    await expect(page.locator('#reportCards')).toBeEmpty();
    expect(await page.evaluate(() => adminFixture.listenerCount())).toBe(0);
});

test('a delegated administrator cannot open reports or request statistics, even by hash', async ({page}) => {
    await setupAdmin(page, { role: 'admin', statistics: sampleStatistics() });
    await page.goto('/admin.html#analytics', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#view-overview')).toBeVisible();
    await expect(page.locator('#tab-analytics')).toBeHidden();
    await expect(page.locator('#tab-data')).toBeHidden();
    await expect(page.locator('#onlineSection')).toBeHidden();
    await expect(page.locator('.stats-grid')).toBeHidden();
    await page.locator('#tab-users').click();
    await expect(page.locator('#registeredAccountsList')).toBeVisible();
    await page.evaluate(() => { location.hash = 'data'; });
    await expect(page.locator('#view-overview')).toBeVisible();
    await page.evaluate(() => {
        document.querySelector('#tab-analytics').click();
        document.querySelector('#refreshUsageBtn').click();
        document.querySelector('#reportsCsv').click();
    });
    await expect(page.locator('#reportWorkspace')).toBeHidden();
    expect(await page.evaluate(() => adminFixture.reads().filter(path =>
        /^(usageCounters|analyticsSessions|presence|dailyStats|visitors|visitorNames|webVitals)(\/|$)/.test(path)
    ))).toEqual([]);
});

test('English switches in place, keeps graph and range, translates the CSV and persists locally', async ({page}) => {
    await setupAdmin(page, { statistics: sampleStatistics(30) });
    await page.goto('/admin.html#analytics', { waitUntil: 'domcontentloaded' });
    await page.locator('[data-days="14"]').click();
    await whenLoaded(page);
    await page.locator('[data-metric="accounts"]').click();
    await page.locator('.rp-bars').press('Home');
    const reads = await page.evaluate(() => adminFixture.ranges());
    await page.locator('[data-report-language="en"]').click();
    await expect(page.locator('#view-analytics')).toHaveAttribute('lang', 'en');
    await expect(page.locator('#reportChart h3')).toHaveText('Accounts');
    await expect(page.locator('.rp-bars')).toHaveAttribute('aria-valuenow', '1');
    await expect(page.locator('[data-days="14"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#reportDates')).toContainText('MSK');
    for (const key of ['audience', 'materials', 'study', 'actions', 'quality']) {
        await page.locator('[data-report="' + key + '"]').click();
        const content = await page.locator('#view-analytics').evaluate(root => [
            root.textContent,
            ...[...root.querySelectorAll('[aria-label]:not([data-report-language]), [data-label], [title]')].map(e =>
                [e.title, e.dataset.label, e.getAttribute('aria-label')].join(' '))
        ].join(' '));
        expect(content, key).not.toMatch(/[а-яё]/i);
        if (key === 'materials') {
            await expect(page.locator('#reportPanels a').first()).toContainText('Experimental evidence');
            await expect(page.locator('#reportPanels a').first()).toHaveAttribute('href', 'physics-10.html#opytnye-obosnovaniya-mkt');
        }
    }
    const received = page.waitForEvent('download');
    await page.locator('#reportsCsv').click();
    const download = await received;
    expect(download.suggestedFilename()).toMatch(/^Almanion-en-/);
    const csv = await fs.readFile(await download.path(), 'utf8');
    expect(csv).toContain('"From","To","Group","Section","Metric","Value"');
    expect(csv).toContain('Experimental evidence');
    expect(csv).not.toMatch(/[а-яё]|private-uid|Private title|@|visitorId/i);
    expect(await page.evaluate(() => adminFixture.ranges())).toEqual(reads);
    await page.locator('#tab-overview').click();
    await expect(page.locator('.stats-grid')).toContainText('Online now');
    await expect(page.locator('#onlineSection')).not.toContainText(/[а-яё]/i);
    await expect(page.locator('#view-overview h1')).toHaveText('Обзор');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('#tab-analytics').click();
    await expect(page.locator('#reportChart h3')).toHaveText('Page views');
    await page.locator('[data-report-language="ru"]').click();
    await expect(page.locator('#reportChart h3')).toHaveText('Открытия страниц');
    await expect(page.locator('#view-analytics')).toHaveAttribute('lang', 'ru');
});

test('report language works without storage and while a source is unavailable', async ({page}) => {
    await setupAdmin(page, { statistics: sampleStatistics(), failStatistics: 'usageCounters', statsDelay: 500 });
    await page.addInitScript(() => {
        const original = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
            if (key === 'almanion:stats-language') throw new DOMException('Denied', 'SecurityError');
            return original.call(this, key, value);
        };
    });
    await page.goto('/admin.html#analytics', { waitUntil: 'domcontentloaded' });
    await page.locator('[data-report-language="en"]').click();
    await expect(page.locator('#reportStatus')).toContainText('Could not load actions');
    await page.locator('[data-report-language="ru"]').click();
    await expect(page.locator('#reportStatus')).toContainText('действия');
    expect((await page.evaluate(() => adminFixture.reads())).filter(name => name === 'usageCounters')).toHaveLength(1);
});

for (const language of ['ru', 'en']) test('all reports fit narrow phones, tablets and desktop with 30 daily points in ' + language, async ({page}) => {
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await setupAdmin(page, { statistics: sampleStatistics(60) });
    await page.goto('/admin.html#analytics', { waitUntil: 'domcontentloaded' });
    await page.locator('[data-days="30"]').click();
    await whenLoaded(page);
    await page.locator('[data-report-language="' + language + '"]').click();
    for (const width of [320, 390, 768, 840, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        for (const key of ['audience', 'materials', 'study', 'actions', 'quality']) {
            await page.locator('[data-report="' + key + '"]').click();
            const broken = await page.evaluate(() => {
                const selectors = '#view-analytics, #reportWorkspace, .rp-panel, .rp-table, .rp-plot, #allVisitorsList, .rp-card, .report-tabs';
                const overflow = [...document.querySelectorAll(selectors)].filter(e => e.scrollWidth > e.clientWidth + 2);
                const splitTicks = [...document.querySelectorAll('.rp-tick')].filter(e => e.clientHeight > 18);
                return [...overflow, ...splitTicks].map(e => e.id || e.className);
            });
            expect(broken, width + ' ' + key).toEqual([]);
        }
    }
    expect(errors).toEqual([]);
});
