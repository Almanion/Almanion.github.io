'use strict';

const { test, expect } = require('@playwright/test');

const physics = '/physics-10.html';
const phrase = 'Универсальная газовая постоянная';
const gasLaws = 'izoprotsessy-gazovye-zakony';
const physicsUrl = id => physics + '#' + id;
const current = page => page.locator('.topic.exp-reader-current');

test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page }) => {
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
});

test('phone bar keeps the current topic in view without adding height', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(physicsUrl(gasLaws));
    const toolbar = page.locator('.note-reader-controls');
    const opener = toolbar.locator('.exp-reader-topic');
    await expect(opener).toHaveJSProperty('innerText', 'Физика · 10 класс');
    const { height } = await toolbar.boundingBox();
    await current(page).locator('.topic-title').evaluate(heading =>
        window.scrollBy({ top: heading.getBoundingClientRect().bottom + 150, behavior: 'instant' }));
    await expect(opener).toHaveJSProperty('innerText', '1.9 Изопроцессы');
    await expect(opener).toHaveAccessibleName(/1.9 Изопроцессы. Газовые законы/);
    expect((await toolbar.boundingBox()).height).toBe(height);
    await opener.click();
    await expect(page.locator('#sidebar .nav-link[aria-current="location"]')).toHaveAttribute('href', '#' + gasLaws);
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await expect(opener).toHaveJSProperty('innerText', 'Физика · 10 класс');
});

for (const width of [820, 1024]) {
    test('rail search starts in the section and restores results without opening contents at ' + width, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(physicsUrl(gasLaws));
        const search = page.locator('#readerRail [data-reader-tool="search"]');
        const dialog = page.locator('#readerSearchDialog');
        const input = dialog.locator('#searchInput');
        const section = dialog.getByRole('button', { name: 'Этот раздел' });
        await search.click();
        await expect(input).toBeFocused();
        await expect(section).toHaveAttribute('aria-pressed', 'true');
        await dialog.getByRole('button', { name: 'Весь сайт' }).click();
        await page.keyboard.press('Escape');
        await expect(search).toBeFocused();
        await search.click();
        await expect(section).toHaveAttribute('aria-pressed', 'true');
        await input.fill('изопроцесс');
        await dialog.getByRole('option').first().click();
        await expect(dialog).toBeHidden();
        await expect(page.locator('#sidebar')).toHaveJSProperty('inert', true);
        await expect(page).toHaveURL(/[?&]find=/);
        await page.goBack();
        await expect(input).toHaveValue('изопроцесс');
        await expect(dialog.locator('[aria-selected="true"]')).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(search).toBeFocused();
        await expect(page.locator('#sidebar #searchInput')).toHaveCount(1);
        await expect(page.locator('#sidebar')).toHaveJSProperty('inert', true);
    });
}

test('returning from another subject restores the search before the tablet rail loads', async ({ page }) => {
    await page.setViewportSize({ width: 820, height: 900 });
    await page.goto(physicsUrl(gasLaws));
    const search = page.locator('#readerRail [data-reader-tool="search"]');
    const dialog = page.locator('#readerSearchDialog');
    await search.click();
    await dialog.getByRole('button', { name: 'Весь сайт' }).click();
    await dialog.locator('#searchInput').fill('закон Ома');
    await dialog.getByRole('option').first().click();
    await expect(page).toHaveURL(/physics-8\.html.*#p8-tsep/);

    let resume;
    const waitForRail = new Promise(resolve => { resume = resolve; });
    await page.route('**/styles/note-filter.css*', async route => {
        await waitForRail;
        await route.continue();
    });
    try {
        await page.goBack({ waitUntil: 'domcontentloaded' });
        await expect(dialog.locator('#searchInput')).toHaveValue('закон Ома');
        await expect(dialog.getByRole('button', { name: 'Весь сайт' })).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('#sidebar')).toHaveJSProperty('inert', true);
    } finally {
        resume();
    }
    await expect(search).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(search).toHaveAttribute('aria-expanded', 'false');
    await expect(search).toBeFocused();
});

for (const origin of ['home', 'section']) {
    test('search ranks the requested passage and opens the same block from ' + origin, async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(origin === 'home' ? '/' : physicsUrl(gasLaws));
        await page.locator(origin === 'home' ? '#homeSearchOpen' : '#expBottomNav [aria-label="Поиск"]').click();
        const input = page.locator('#searchInput');
        const first = page.locator('a.search-result-item').first();
        await input.fill('дифузия');
        await page.getByRole('button', { name: /Искать «диффузия»/i }).click();
        await expect(first).toContainText('Диффузия — явление');
        await input.fill('закон Ома');
        if (origin === 'home') await expect(first).toContainText('Электрическая цепь. Закон Ома');
        else await expect(page.locator('.site-search-count')).toHaveText('Ничего не найдено');
        const formula = origin === 'home';
        const query = formula ? 'формула КПД' : 'определение диффузии';
        const block = formula ? 'thermo-engine-efficiency' : 'diffuziya-definition';
        await input.fill(query);
        await expect(first).toContainText(formula ? 'Вывод формулы КПД' : 'Диффузия — явление');
        await first.click();
        await expect.poll(() => page.evaluate(() => {
            const hit = CSS.highlights.get('note-search-match')?.values().next().value;
            return hit?.startContainer.parentElement.closest('[data-note-block]')?.dataset.noteBlock;
        })).toBe(block);
        expect(new URL(page.url()).searchParams.get('find')).toBe(query);
    });
}

for (const width of [390, 820, 1440]) {
    test('a direct topic link clears the sticky controls at ' + width + 'px', async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(physicsUrl('idealnaya-mashina-teoremy-karno'));
        const title = current(page).locator('.topic-title');
        await expect(title).toContainText('Теоремы Карно');
        // The native fragment jump can occur after DOMContentLoaded and after our own scroll.
        const gap = await title.evaluate(async heading => {
            await document.fonts.ready;
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            const firstLine = document.createRange();
            firstLine.selectNodeContents(heading);
            return firstLine.getClientRects()[0].top - document.querySelector('.note-reader-controls').getBoundingClientRect().bottom;
        });
        expect(gap).toBeGreaterThanOrEqual(4);
    });
}

for (const origin of ['subject', 'home']) {
    test('formula search from ' + origin + ' previews and opens the actual equation', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(origin === 'home' ? '/' : physics);
        await page.locator(origin === 'home' ? '#homeSearchOpen' : '#expBottomNav [aria-label="Поиск"]').click();
        await page.locator('#searchInput').fill('pV = nRT');
        const result = page.getByRole('option').first();
        await expect(result).toContainText('1.6 Температура и уравнение состояния');
        await expect(result.locator('annotation')).toContainText('pV=\\nu RT');
        await result.click();
        const equation = current(page).locator('[data-note-block="mendeleev-clapeyron-derivation"] .katex').filter({
            has: page.locator('annotation').filter({ hasText: '\\boxed{pV=\\nu RT}' })
        });
        await expect(equation).toBeInViewport();
        await expect.poll(() => equation.evaluate(el => {
            const hit = CSS.highlights.get('note-search-match')?.values().next().value;
            return !!hit && hit.intersectsNode(el) && el.getBoundingClientRect().top >= document.querySelector('.note-reader-controls').getBoundingClientRect().bottom - 1;
        })).toBe(true);
    });
}

test('a late fragment scroll cannot override a search hit or fight a reader gesture', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(physics + '?find=' + encodeURIComponent('формула КПД') + '#teplovye-mashiny-kpd');
    const hit = current(page).locator('[data-note-block="thermo-engine-efficiency"]');
    await expect(hit).toBeInViewport();
    const jump = () => current(page).evaluate(el => new Promise(resolve => {
        el.scrollIntoView({ block: 'start', behavior: 'instant' });
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    }));
    await jump();
    await expect(hit).toBeInViewport();
    await page.mouse.wheel(0, -50);
    await page.waitForFunction(() => !CSS.highlights.has('note-search-match'));
    await jump();
    await expect(hit).not.toBeInViewport();
    await expect(current(page).locator('.topic-title')).toBeInViewport();
});

test('a shared formula link opens the equation even when its block type is filtered out', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('note-block-filter:/physics-10.html', '["definition"]'));
    await page.goto(physics + '?find=pV%3DnRT#temperatura-i-uravnenie-sostoyaniya');
    const block = current(page).locator('[data-note-block="mendeleev-clapeyron-derivation"]');
    await expect(block).toBeVisible();
    await expect.poll(() => block.evaluate(el => {
        const range = CSS.highlights.get('note-search-match')?.values().next().value;
        return !!range && range.intersectsNode(el) && range.getBoundingClientRect().top >= document.querySelector('.note-reader-controls').getBoundingClientRect().bottom - 1;
    })).toBe(true);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('note-block-filter:/physics-10.html')))).toEqual(['definition']);
});

test('a direct topic link stays clear in the continuous feed at 125% note scale', async ({ page }) => {
    await page.setViewportSize({ width: 820, height: 900 });
    await page.addInitScript(() => localStorage.setItem('siteSettings', JSON.stringify({ readerLayout: 'feed', noteScale: 1.25 })));
    await page.goto(physicsUrl('idealnaya-mashina-teoremy-karno'));
    await expect(page.locator('body')).toHaveClass(/exp-reader-feed/);
    await expect(page.locator('body')).toHaveAttribute('data-note-scale', '125');
    const title = page.locator('#idealnaya-mashina-teoremy-karno .topic-title');
    await expect(title).toBeInViewport();
    await expect.poll(() => title.evaluate(el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return range.getClientRects()[0].top - document.querySelector('.note-reader-controls').getBoundingClientRect().bottom;
    })).toBeGreaterThanOrEqual(4);
    await expect(page).toHaveURL(/#idealnaya-mashina-teoremy-karno$/);
    await page.mouse.move(410, 600);
    await page.mouse.wheel(0, 650);
    await expect.poll(() => title.evaluate(el => el.getBoundingClientRect().bottom)).toBeLessThan(0);
});

test('chemistry search accepts typed subscripts and can land on a diagram caption', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.locator('#homeSearchOpen').click();
    const input = page.locator('#searchInput');
    await input.fill('h2so4');
    await expect(page.getByRole('option').filter({ hasText: '6. Кислоты' })
        .locator('annotation').filter({ hasText: 'H_2SO_4' }).first()).toBeAttached();
    await input.fill('C₆H₁₄');
    const diagramResult = page.getByRole('option').filter({ hasText: 'Крекинг' }).first();
    await expect(diagramResult.locator('.search-result-formula')).toContainText(/C[₆6]H[₁1][₄4]/);
    await diagramResult.click();
    await expect(current(page)).toHaveAttribute('id', 'kreking-alkanov');
    await expect.poll(() => page.evaluate(() => {
        const range = CSS.highlights.get('note-search-match')?.values().next().value;
        const figure = document.querySelector('#ch10-paper-hexane-desc')?.closest('svg');
        return !!range && !!figure && range.intersectsNode(figure) &&
            figure.getBoundingClientRect().top >= document.querySelector('.note-reader-controls').getBoundingClientRect().bottom - 1;
    })).toBe(true);
});

for (const origin of ['subject', 'home']) {
    test('search lands on the matching words from ' + origin, async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(origin === 'home' ? '/' : physics);
        await page.locator(origin === 'home' ? '#homeSearchOpen' : '#expBottomNav [aria-label="Поиск"]').click();
        await page.locator('#searchInput').fill(phrase);
        const result = page.locator('.search-result-item').filter({ hasText: 'Изопроцессы. Газовые законы' }).first();
        await expect(result).toBeVisible();
        await result.click();
        await expect(current(page)).toHaveAttribute('id', gasLaws);
        await expect.poll(() => page.evaluate(() => {
            const hit = window.CSS.highlights.get('note-search-match')?.values().next().value;
            if (!hit) return null;
            const y = hit.getBoundingClientRect().top;
            const toolbar = document.querySelector('.note-reader-controls').getBoundingClientRect();
            return y >= toolbar.bottom && y < innerHeight * .55 ? hit.toString().toLowerCase() : null;
        })).toBe(phrase.toLowerCase());
    });
}

test('filtered arrows, preview and keyboard skip empty paragraphs in both directions', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('note-block-filter:/physics-10.html', '["experiment"]'));
    await page.clock.install();
    await page.goto(physicsUrl('raspredelenie-molekul-po-skorostyam'));
    const next = page.locator('.exp-reader-footer-next');
    await expect(next).toContainText('Количество теплоты');
    await page.clock.pauseAt(new Date(Date.now() + 2000));
    await page.evaluate(() => scrollTo({ top: document.scrollingElement.scrollHeight, behavior: 'instant' }));
    const box = await current(page).boundingBox();
    await page.mouse.move(box.x + 20, Math.min(500, (await page.viewportSize()).height - 140));
    await page.mouse.wheel(0, 60);
    await expect(page.locator('.reader-pull-preview')).toContainText('Количество теплоты');
    for (let step = 0; step < 4; step++) {
        await page.clock.runFor(16);
        await page.mouse.wheel(0, 100);
    }
    await expect(current(page)).toHaveAttribute('id', 'kolichestvo-teploty-pervoe-nachalo');
    await page.clock.resume();
    await page.keyboard.press('ArrowLeft');
    await expect(current(page)).toHaveAttribute('id', 'raspredelenie-molekul-po-skorostyam');
    await page.locator('.exp-reader-toolbar [data-reader-action="next"]').click();
    await expect(current(page)).toHaveAttribute('id', 'kolichestvo-teploty-pervoe-nachalo');
});

test('a shared search link reveals its words inside an excluded block without changing the saved filter', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('note-block-filter:/physics-10.html', '[]'));
    await page.goto(physics + '?find=' + encodeURIComponent(phrase) + '#' + gasLaws);
    await expect(current(page)).toHaveAttribute('id', gasLaws);
    await expect.poll(() => page.evaluate(() => {
        const hit = CSS.highlights.get('note-search-match')?.values().next().value;
        const rect = hit?.getBoundingClientRect();
        return rect?.height > 0 && rect.top > 0 && rect.top < innerHeight / 2;
    })).toBe(true);
    await expect(page.locator('.note-filter input:checked')).toHaveCount(0);
    await expect(current(page).locator('.note-filter-empty')).toBeHidden();
});

test('back and forward restore the selected topic and reading position', async ({ page }) => {
    await page.goto(physicsUrl(gasLaws));
    await expect(current(page)).toHaveAttribute('id', gasLaws);
    await page.waitForFunction(() => window.AlmanionPersonalNotes);
    await page.mouse.move(850, 450);
    await expect.poll(async () => {
        await page.mouse.wheel(0, 460);
        return page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(scrollY)))));
    }).toBeGreaterThan(1200);
    const position = await page.evaluate(() => scrollY);
    const nav = page.locator('#sidebar .nav-link');
    await nav.filter({ hasText: 'Закон Дальтона' }).click();
    await expect(current(page)).toHaveAttribute('id', 'zakon-daltona');
    await nav.filter({ hasText: 'Энтропия. Закон' }).click();
    await page.goBack();
    await expect(current(page)).toHaveAttribute('id', 'zakon-daltona');
    await page.goBack();
    await expect(current(page)).toHaveAttribute('id', gasLaws);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(position, -1);
    await page.goForward();
    await expect(current(page)).toHaveAttribute('id', 'zakon-daltona');
});

for (const start of ['home', 'subject']) {
    test('Back restores the selected search result and scroll without focusing the keyboard from ' + start, async ({ page }) => {
        await page.setViewportSize({ width: 360, height: 640 });
        await page.goto(start === 'home' ? '/' : physicsUrl('zakon-daltona'));
        await page.locator(start === 'home' ? '#homeSearchOpen' : '#expBottomNav [aria-label="Поиск"]').click();
        const dialog = page.locator(start === 'home' ? '#homeSearchDialog' : '#readerSearchDialog');
        if (start === 'subject') await dialog.getByRole('button', { name: 'Эта страница' }).click();
        await page.locator('#searchInput').fill('давление');
        const results = dialog.getByRole('option');
        const option = results.nth(7);
        await option.scrollIntoViewIfNeeded();
        const href = await option.getAttribute('href');
        const list = page.locator('#siteSearchOptions');
        const before = await list.evaluate(el => el.scrollTop);
        expect(before).toBeGreaterThan(0);
        await option.click();
        await expect(page).toHaveURL(href);
        await page.goBack();
        await expect(dialog).toBeVisible();
        await expect(page.locator('#searchInput')).toHaveValue('давление');
        if (start === 'subject') await expect(dialog.getByRole('button', { name: 'Эта страница' })).toHaveAttribute('aria-pressed', 'true');
        await expect(option).toBeFocused();
        await expect(option).toHaveAttribute('href', href);
        await expect.poll(() => list.evaluate(el => el.scrollTop)).toBeCloseTo(before, -1);
        await page.goForward();
        await expect(dialog).toBeHidden();
        await page.goBack();
        await expect(option).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden();
        await page.reload();
        await expect(dialog).toBeHidden();
    });
}

test('Back also restores a search when the result is the exact current URL', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto('/physics-10.html?find=' + encodeURIComponent('Дальтон') + '#zakon-daltona');
    const url = page.url();
    await page.locator('#expBottomNav [aria-label="Поиск"]').click();
    const dialog = page.locator('#readerSearchDialog');
    await dialog.locator('#searchInput').fill('Дальтон');
    const match = dialog.getByRole('option').filter({ hasText: 'Закон Дальтона' }).first();
    await expect(match).toHaveAttribute('href', url);
    await match.click();
    await expect(dialog).toBeHidden();
    await page.goBack();
    await expect(match).toBeFocused();
});

test('narrow notes wrap equations and open only indivisible wide formulas', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(physicsUrl('razbor-gazovykh-tsiklov'));
    await page.waitForFunction(() => window.AlmanionSettings?.ready && window.AlmanionMath);
    await page.evaluate(() => window.AlmanionSettings.update({ noteScale: 1.25 }));
    const topic = current(page);
    const formulas = topic.locator('.katex-display');
    await expect(formulas).toHaveCount(13);
    await expect.poll(() => formulas.evaluateAll(items => items.filter(el => el.scrollWidth > el.clientWidth + 1).length)).toBe(0);
    await topic.evaluate(el => {
        const p = document.createElement('p');
        p.textContent = '\\[\\frac{12345678901234567890123456789012345678901234567890123456789}{2}\\]';
        el.append(p);
        window.AlmanionMath.render(p);
    });
    const expand = topic.getByRole('button', { name: 'Развернуть формулу' });
    await expect(expand).toHaveCount(1);
    await expand.click();
    const dialog = page.getByRole('dialog', { name: 'Формула', exact: true });
    await expect(dialog).toBeVisible();
    const view = dialog.locator('.reader-formula-scroll');
    expect(await view.evaluate(el => { el.scrollLeft = el.scrollWidth; return el.scrollLeft; })).toBeGreaterThan(0);
    await dialog.getByRole('button', { name: 'Закрыть' }).click();
    await expect(expand).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

for (const width of [390, 820]) {
    test('contents opens at the current topic with three compact tools at ' + width, async ({ page }) => {
        await page.setViewportSize({ width, height: 850 });
        await page.goto(physicsUrl('entropiya'));
        await expect(current(page)).toHaveAttribute('id', 'entropiya');
        const opener = page.locator('.exp-reader-topic');
        await expect(opener.locator('.reader-subject')).toHaveText('Физика · 10 класс');
        await expect(opener).toHaveAccessibleName(/Открыть оглавление.*Энтропия/);
        await opener.click();
        const sidebar = page.locator('#sidebar');
        const entry = sidebar.locator('.nav-link[aria-current="location"]');
        await expect(entry).toHaveAttribute('href', '#entropiya');
        await expect(entry).toBeInViewport({ ratio: .99 });
        const room = await entry.evaluate(el => {
            const menu = el.closest('.nav-menu').getBoundingClientRect(), link = el.getBoundingClientRect();
            return Math.min(link.top - menu.top, menu.bottom - link.bottom);
        });
        expect(room).toBeGreaterThan(25);
        await expect(sidebar.locator('.print-export-menu-slot button')).toHaveCount(3);
        // Measure the whole sheet in one frame, even during the slide-in.
        const { boxes, navTop } = await sidebar.evaluate(el => ({
            boxes: [...el.querySelectorAll('.print-export-menu-slot button')].map(button => button.getBoundingClientRect().toJSON()),
            navTop: el.querySelector('.nav-menu').getBoundingClientRect().top
        }));
        expect(Math.max(...boxes.map(r => r.y)) - Math.min(...boxes.map(r => r.y))).toBeLessThan(2);
        expect(boxes.every(r => r.height >= 40 && r.height < 58)).toBe(true);
        expect(Math.max(...boxes.map(r => r.y + r.height))).toBeLessThanOrEqual(navTop + 1);
        await expect(entry).toHaveAttribute('data-reader-number', /^1\.\d+$/);
        await expect(entry).toHaveCSS('box-shadow', 'none');
        await expect(entry).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    });
}

test('methane headings avoid actions and the entire inline diagram opens and zooms', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto('/chemistry-10.html#stroenie-metana');
    await page.waitForFunction(() => window.AlmanionPersonalNotes);
    const titles = current(page).locator('.chem-block-title');
    for (const heading of await titles.all()) {
        const fits = await heading.evaluate(el => {
            const rect = el.getBoundingClientRect();
            const icons = el.parentElement.querySelectorAll(':scope > :is(.copy-block-btn,.personal-note-btn,.bookmark-btn)');
            return [...icons].every(icon => rect.right <= icon.getBoundingClientRect().left + 1 || rect.top >= icon.getBoundingClientRect().bottom);
        });
        expect(fits).toBe(true);
    }
    const svg = current(page).locator('figure svg').first();
    await expect(svg).toHaveAttribute('aria-haspopup', 'dialog');
    await svg.click();
    const image = page.locator('#lightboxOverlay.open img');
    await expect(image).toBeVisible();
    expect(await image.evaluate(el => el.complete && el.naturalWidth > 0)).toBe(true);
    expect((await image.boundingBox()).width).toBeLessThanOrEqual(360);
    await image.dblclick();
    await expect.poll(() => image.evaluate(el => new DOMMatrix(getComputedStyle(el).transform).a)).toBeGreaterThan(2);
    await page.keyboard.press('Escape');
    await expect(svg).toBeFocused();
});

test('proportional text fits 80 characters per line while diagrams keep their space', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(physics);
    await page.waitForFunction(() => window.AlmanionNoteFilter && document.querySelector('script[src^="reader-measure"]'));
    const sample = current(page).locator('[data-measure-fixture]');
    await current(page).evaluate(topic => {
        const text = document.createElement('p');
        text.dataset.measureFixture = '';
        text.textContent = 'три или пять линий '.repeat(65);
        const wide = document.createElement('p');
        wide.innerHTML = '<svg viewBox="0 0 900 40" aria-label="схема"></svg>';
        topic.append(text, wide);
        window.dispatchEvent(new CustomEvent('almanion:content-ready', { detail: { root: topic } }));
    });
    await sample.scrollIntoViewIfNeeded();
    await expect.poll(() => sample.evaluate(el => {
        const lines = new Map(), text = el.firstChild, range = document.createRange();
        for (let i = 0; i < text.length; i++) {
            range.setStart(text, i); range.setEnd(text, i + 1);
            const y = range.getBoundingClientRect().top;
            lines.set(y, (lines.get(y) || '') + text.data[i]);
        }
        return Math.max(...[...lines.values()].map(line => line.trim().length));
    })).toBeLessThanOrEqual(80);
    expect(await sample.evaluate(el => getComputedStyle(el.nextElementSibling).maxInlineSize)).toBe('none');
});
