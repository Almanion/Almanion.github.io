'use strict';

const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });
test.beforeEach(async ({ page }) => {
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
});

async function homeAccountFixture(page) {
    await page.goto('/');
    await page.waitForFunction(() => window.AlmanionHomeDashboard);
    await page.evaluate(() => {
        window.geographyFixtureUser = null;
        window.AlmanionAccount = {
            getUser: () => window.geographyFixtureUser,
            hasEnglishAccess: () => new Promise(resolve => { window.resolveGeographyEnglish = resolve; })
        };
    });
}

async function setUser(page, user) {
    await page.evaluate(user => {
        window.geographyFixtureUser = user;
        window.dispatchEvent(new CustomEvent('almanion-account-ready', { detail: { user } }));
    }, user);
}

test('homepage geography link belongs only to the requested account and clears on logout', async ({ page }) => {
    await homeAccountFixture(page);
    const card = page.locator('#homeAdditionalGeography');
    await expect(card).toBeHidden();
    await expect(card).not.toHaveAttribute('href');
    for (const user of [
        { uid: 'geography-other', email: 'other@example.com', siteAdmin: true },
        { uid: 'geography-empty' },
        { uid: 'geography-alias', email: 'dmb23930+alias@gmail.com' }
    ]) {
        await setUser(page, user);
        await expect(card).toBeHidden();
        await expect(card).not.toHaveAttribute('href');
    }
    await setUser(page, { uid: 'geography-owner', email: 'DMB23930@gmail.com' });
    await page.getByRole('button', { name: 'Показать все', exact: true }).click();
    await expect(card).toBeVisible();
    await expect(card).toHaveAttribute('href', 'geography/');
    await setUser(page, null);
    await page.evaluate(() => window.resolveGeographyEnglish(true));
    await expect(card).toBeHidden();
    await expect(card).not.toHaveAttribute('href');
    await setUser(page, { uid: 'geography-owner', email: 'dmb23930@gmail.com' });
    await page.getByRole('button', { name: 'Показать все', exact: true }).click();
    await card.click();
    await expect(page).toHaveURL(/\/geography\/$/);
    const homeUrl = new URL('/', page.url()).href;
    await page.getByRole('link', { name: '← На главную' }).click();
    await expect(page).toHaveURL(homeUrl);
    await expect(page.locator('#homeMain')).toBeVisible();
});

test('cached homepage clears the private link and checks the current account when restored', async ({ page }) => {
    await homeAccountFixture(page);
    const card = page.locator('#homeAdditionalGeography');
    await setUser(page, { uid: 'geography-owner', email: 'dmb23930@gmail.com' });
    await page.getByRole('button', { name: 'Показать все', exact: true }).click();
    await expect(card).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
    await expect(card).toBeHidden();
    await expect(card).not.toHaveAttribute('href');
    await page.evaluate(() => {
        window.geographyFixtureUser = { uid: 'geography-other', email: 'other@example.com' };
        window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    });
    await expect(card).toBeHidden();
    await page.reload();
    await expect(card).toBeHidden();
    await expect(card).not.toHaveAttribute('href');
});

const roster = [
    ['IND', 'Индия', 'Нью-Дели', 1477, 78, 20],
    ['CHN', 'Китай', 'Пекин', 1413, 104, 35],
    ['USA', 'США', 'Вашингтон', 349, -100, 38],
    ['IDN', 'Индонезия', 'Джакарта', 288, 114, -1],
    ['PAK', 'Пакистан', 'Исламабад', 259, 68, 28],
    ['NGA', 'Нигерия', 'Абуджа', 242, 8, 9],
    ['BRA', 'Бразилия', 'Бразилиа', 214, -51, -12],
    ['BGD', 'Бангладеш', 'Дакка', 178, 90, 24],
    ['RUS', 'Россия', 'Москва', 143, 85, 60],
    ['ETH', 'Эфиопия', 'Аддис-Абеба', 139, 40, 8],
    ['MEX', 'Мексика', 'Мехико', 133, -103, 23],
    ['JPN', 'Япония', 'Токио', 122, 138, 36]
];

for (const width of [1366, 390, 320]) for (const dark of [false, true]) {
    test(`population ranking and map at ${width}px, dark=${dark}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' });
        await page.addInitScript(() => {
            localStorage.setItem('geopractice:study-state:v3', JSON.stringify({
                privateContent: { version: 3, mode: 'exam', status: 'active', group: 2 }
            }));
        });
        await page.goto('/geography/');
        const key = page.locator('#study-country-key button');
        await expect(key).toHaveCount(12);
        const shown = await key.evaluateAll(items => items.map(button => [
            button.dataset.iso,
            button.querySelector('.study-country-name').textContent.replaceAll('\u0301', ''),
            button.querySelector('.study-country-capital').textContent.replaceAll('\u0301', ''),
            Number(button.querySelector('.study-country-population').textContent.replace(/\D/g, ''))
        ]));
        expect(shown).toEqual(roster.map(row => row.slice(0, 4)));
        await expect(page.locator('#study-main-map .map-study-country')).toHaveCount(12);
        await expect(page.locator('#study-main-map [data-capital] text')).toHaveText(roster.map((_, i) => String(i + 1)));
        await key.nth(4).click();
        const label = page.locator('#study-main-map [data-map-label="PAK"]');
        await expect(label).toContainText('Исламаба́д');
        await expect(label).toContainText('259 млн');
        await page.locator('#study-hide').check();
        await expect(label).not.toContainText('Исламаба́д');
        await page.locator('#study-reveal').click();
        await page.reload();
        await expect(page.locator('#study-selection')).toContainText('Пакиста́н — Исламаба́д');
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    });
}

// Pick an interior point, zooming in for islands and small targets on a phone.
async function markCountry(page, [iso, , , , lon, lat]) {
    const map = page.locator('#study-main-map');
    await map.scrollIntoViewIfNeeded();
    const point = await map.evaluate((svg, coords) => {
        const { width, height } = svg.viewBox.baseVal;
        const projection = d3.geoNaturalEarth1().fitExtent([[5, 5], [width - 5, height - 5]], { type: 'Sphere' });
        const [x, y] = d3.zoomTransform(svg).apply(projection(coords));
        const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM());
        return { x: p.x, y: p.y };
    }, [lon, lat]);
    await page.mouse.move(point.x, point.y);
    await page.mouse.wheel(0, -1800);
    await expect.poll(() => map.evaluate(svg => d3.zoomTransform(svg).k)).toBeGreaterThan(10);
    await page.mouse.click(point.x, point.y);
    await expect(page.locator(`[data-entry="${iso}"]`)).toBeVisible();
    await page.locator('#study-reset').click();
}

for (const [width, format] of [[1366, 'written'], [390, 'oral']]) {
    test(`ordered ${format} exam, correction and reload`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto('/geography/');
        await page.locator('#study-exam-mode').click();
        await page.locator('#study-format').selectOption(format);
        if (format === 'written') await page.locator('#study-test-population').check();
        await page.locator('#study-start').click();
        await expect(page.locator('#study-main-map [data-capital]')).toHaveCount(0);
        const order = [roster[1], roster[0], ...roster.slice(2)];
        for (const row of order) {
            const [iso, country, capital, population] = row;
            await expect(page.locator('#study-check')).toBeDisabled();
            await markCountry(page, row);
            if (format === 'written') {
                const fields = page.locator(`[data-entry="${iso}"]`);
                await fields.locator('[data-answer="countryAnswer"]').fill(country);
                await fields.locator('[data-answer="capitalAnswer"]').fill(capital);
                await fields.locator('[data-answer="populationAnswer"]').fill(String(population));
            }
        }
        await page.reload();
        await expect(page.locator('[data-entry]')).toHaveCount(12);
        if (format === 'written') {
            await page.getByRole('button', { name: 'Переместить отметку 2 выше', exact: true }).click();
            await expect(page.locator('[data-entry]').first().locator('[data-answer="countryAnswer"]')).toHaveValue('Индия');
        }
        await page.locator('#study-check').click();
        if (format === 'oral') {
            await expect(page.locator('[data-metric="map"]')).toHaveText('10/12');
            await expect(page.locator('[data-result-iso="CHN"]')).toContainText('1. И́ндия');
            for (const select of await page.locator('[data-self]').all()) await select.selectOption('yes');
        } else {
            await expect(page.locator('[data-metric="population"]')).toHaveText('12/12');
        }
        await page.reload();
        await expect(page.locator('#study-result-score')).toHaveText(format === 'written' ? '12/12' : '10/12');
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
        await page.locator('#study-again').click();
        await expect(page.locator('[data-entry]')).toHaveCount(0);
        await expect(page.locator('#study-exam-count')).toContainText('0 из 12');
    });
}
