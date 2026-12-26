'use strict';
const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block' });

test.beforeEach(async ({ page }) => {
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    await page.addInitScript(() => {
        window.eventsSeen = [];
        window.AlmanionCount = (...args) => window.eventsSeen.push(args);
    });
});
const seen = page => page.evaluate(() => window.eventsSeen);

test('study counters are tied to successful transitions and carry no card content', async ({page}) => {
    await page.goto('/chemistry-10.html');
    await page.locator('#knowledgeCheckBtn').evaluate(e => e.click());
    await page.locator('[data-section="tables"]').click();
    await page.locator('#kcSelectAll').click();
    await page.locator('.kc-deck[data-topic="valentnost-i-stepen-okisleniya"]').click();
    await expect(page.locator('#kcStartCount')).toHaveText('2');
    await page.locator('#kcStart').click();
    const grade = async () => {
        await page.locator('#kcFront').click();
        await page.locator('.kc-grade[data-g="4"]').click();
    };
    await grade();
    await page.locator('#kcUndoBtn').click();
    await grade();
    await grade();
    await expect(page.locator('.kc-final-title')).toBeVisible();
    await page.locator('#kcDone').click();
    expect(await seen(page)).toEqual([
        ['studyStart'], ['studyAnswer'], ['studyUndo'], ['studyAnswer'], ['studyAnswer'], ['studyFinish']
    ]);
});

test('search sends only scope, format and outcome, counts a fast result selection once', async ({page}) => {
    await page.goto('/physics-10.html');
    await page.evaluate(() => window.AlmanionNoteRuntime.ensure('search'));
    const type = value => page.locator('#searchInput').evaluate((input, text) => {
        input.value = text;
        input.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);
    await type('ди');
    await type('диффузия');
    await page.locator('#siteSearchOptions [data-search-index]').first().evaluate(node => node.click());
    await expect.poll(() => seen(page)).toEqual([['search_section_text_hit'], ['search_section_text_open']]);
    await type('несуществующеесловофывафыва');
    await expect.poll(() => seen(page)).toEqual([
        ['search_section_text_hit'], ['search_section_text_open'], ['search_section_text_empty']
    ]);
    await type('pV = νRT');
    await expect.poll(async () => (await seen(page)).at(-1)?.[0]).toMatch(/^search_section_formula_(hit|empty)$/);
    expect(await seen(page)).toHaveLength(4);
});

test('bookmarks and PDF operations log the outcome, not the content or file', async ({page}) => {
    await page.goto('/physics-10.html');
    await page.evaluate(() => Promise.all(['print', 'bookmarks'].map(name => window.AlmanionNoteRuntime.ensure(name))));
    const button = page.locator('.exp-reader-current .bookmark-btn').first();
    await button.click();
    await button.click();
    await page.evaluate(async () => {
        window.AlmanionPrintExport.open();
        window.AlmanionPdfDownload = { generate: async () => new Blob(['test'], { type: 'application/pdf' }) };
        await window.AlmanionPrintExport.download('download');
        window.AlmanionPdfDownload = { generate: async () => { throw new Error('test error'); } };
        await window.AlmanionPrintExport.print();
    });
    expect(await seen(page)).toEqual([['bookmarkAdd'], ['bookmarkRemove'], ['pdfDownload'], ['pdfError']]);
});
