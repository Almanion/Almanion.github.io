'use strict';

const { test, expect } = require('@playwright/test');
const { readFile } = require('node:fs/promises');
test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page }) => {
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
});

test('physics study guide keeps the original wording of the course definitions and laws', async ({ page }) => {
    // Compare the published text and TeX before KaTeX adds its accessibility copies.
    const files = ['physics-zachet.html', 'physics-10.html', 'physics-8.html'];
    const html = await Promise.all(files.map(async file => {
        const response = await page.request.get('/' + file);
        expect(response.ok(), file).toBeTruthy();
        return response.text();
    }));
    const audit = await page.evaluate(sources => {
        const [guide, senior, junior] = sources.map(s => new DOMParser().parseFromString(s, 'text/html'));
        const normalized = value => value.replace(/\s+/g, '');
        const blocks = [...guide.querySelectorAll('[data-part="definitions"] .definition-box')];
        const answers = blocks.map(el => normalized(el.textContent)).join('\n');
        const missing = [];
        function compare(el) {
            const text = normalized(el.textContent);
            if (!text || !answers.includes(text)) missing.push(el.dataset.noteBlock || text.slice(0, 60));
        }
        const lessons = [...senior.querySelectorAll('article.topic')];
        const last = lessons.findIndex(topic => topic.id === 'davlenie-laplasa');
        const definitions = lessons.slice(0, last + 1)
            .filter(topic => !['entropiya', 'statisticheskoe-tolkovanie-entropii'].includes(topic.id))
            .flatMap(topic => [...topic.querySelectorAll('.definition-box')]);
        for (const el of definitions) {
            // The methods and states lists are separate answers in the guide.
            if (['molekulyarnaya-fizika-definition', 'teplovoe-dvizhenie'].includes(el.dataset.noteBlock)) {
                const copy = el.cloneNode(true);
                copy.querySelectorAll('p, ul').forEach(child => {
                    compare(child);
                    child.remove();
                });
                compare(copy);
            } else compare(el);
        }
        function checkNamed(doc, names) {
            for (const id of names) {
                const el = doc.querySelector('[data-note-block="' + id + '"]');
                if (el) compare(el);
                else missing.push(id);
            }
        }
        checkNamed(senior, [
            'polozheniya-mkt-list', 'teplovoe-dvizhenie-states', 'zakon-kratnyh-otnosheniy', 'zakon-avogadro', 'avogadro-law',
            'zakon-daltona-definition', 'boyle-mariotte-law', 'gay-lussac-law', 'charles-law',
            'thermo-postulates', 'thermo-equipartition', 'thermo-first-law', 'thermo-second-law-clausius',
            'thermo-second-law-thomson', 'thermo-carnot-first-theorem', 'thermo-carnot-second-theorem',
            'surface-energy-definition', 'surface-force-definition', 'surface-capillary-definition',
            'surface-energy-coefficient', 'surface-pressure-comparison',
        ]);
        checkNamed(junior, [
            'p8-temperatura-1', 'p8-temperatura-2', 'p8-temperatura-10', 'p8-teplovoy-balans-2',
            'p8-teplovoy-balans-6', 'p8-teplovoy-balans-9', 'p8-teplovoy-balans-11', 'p8-teploprovodnost-1',
            'p8-teploprovodnost-7', 'p8-teploprovodnost-9', 'p8-konvektsiya-1', 'p8-izluchenie-1',
            'p8-par-1', 'p8-par-3', 'p8-par-6', 'p8-par-12', 'p8-par-15', 'p8-vlazhnost-1',
            'p8-par-centry', 'p8-par-mehanizm', 'p8-vlazhnost-2', 'p8-vlazhnost-nasyschenie', 'p8-teplovoy-dvigatel-8',
            ...[2, 4, 6, 45, 48, 49, 69, 70, 81, 84, 93, 95, 96, 99, 101, 102, 106, 108, 110, 126, 128, 135]
                .map(n => 'p8-term-' + n),
        ]);
        // These sentences are part of longer explanations in the course.
        for (const [id, sentence] of [
            ['vdw-gas-and-vapour', 'Под газом понимают газообразное состояние, которое не может сконденсироваться.'],
            ['vdw-gas-and-vapour', 'Под паром понимают газ, который может сконденсироваться.'],
            ['thermo-clausius-inequality', 'Для обратимого цикла получается равенство, для необратимого — строгое неравенство.'],
        ]) {
            const source = senior.querySelector('[data-note-block="' + id + '"]');
            const text = normalized(sentence);
            if (!source || !normalized(source.textContent).includes(text) || !answers.includes(text)) missing.push(sentence);
        }
        const macro = guide.querySelector('[data-note-block="study-p2-block-3"]');
        const original = senior.querySelector('[data-note-block="macroscopic-system"]');
        return { missing, count: definitions.length, macro: normalized(macro.textContent) === normalized(original.textContent) };
    }, html);
    expect(audit.missing).toEqual([]);
    expect(audit.count).toBeGreaterThanOrEqual(76);
    expect(audit.macro).toBe(true);
});

test('guide downloads are available midway through the guide on the phone, rail and desktop', async ({ page }) => {
    const files = ['physics-zachet.pdf', 'physics-zachet-definitions.pdf', 'physics-zachet-experiments.pdf', 'physics-zachet-derivations.pdf'];
    const dialog = page.locator('#guideDownloads');
    for (const width of [320, 820, 1440]) {
        await page.setViewportSize({ width, height: 650 });
        await page.goto('/physics-zachet.html#study-p40');
        await expect(page.locator('#study-p40')).toBeVisible();
        await expect(page.locator('article .guide-downloads')).toHaveCount(0);
        if (width === 320) await page.locator('#expBottomNav').getByRole('button', { name: 'Меню' }).click();
        const pdf = page.locator(width === 820 ? '#readerRail [data-reader-tool="pdf"]' : '#printExportButton');
        await pdf.click();
        await expect(dialog).toBeInViewport({ ratio: 1 });
        await expect(dialog.locator('a[download]')).toHaveCount(4);
        expect(await dialog.locator('a[download]').evaluateAll(links => links.map(a => a.getAttribute('href')))).toEqual(files);
        expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
        if (width === 820) {
            for (const file of files) {
                const link = dialog.locator('a[href="' + file + '"]');
                const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);
                expect(download.suggestedFilename()).toBe(await link.getAttribute('download'));
                expect(await download.failure()).toBeNull();
                const bytes = await readFile(await download.path());
                expect(bytes.equals(await readFile(file)), file).toBe(true);
            }
        }
        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden();
        await expect(pdf).toBeFocused();
        await expect(page).toHaveURL(/#study-p40$/);
        expect(await page.evaluate(() => Boolean(window.AlmanionPrintExport))).toBe(false);
    }
});

test('chapter toggles and numeric ranges keep manual choices outside the filter', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/physics-10.html');
    const launch = page.locator('#expBottomNav').getByRole('button', { name: 'Учить' });
    await launch.click();
    const search = page.locator('#kcTopicSearch');
    const first = page.locator('#kcDeckList .kc-group-toggle').first();
    const selected = page.locator('#kcDeckList .kc-deck.selected');
    const chapters = page.locator('#kcDeckList .kc-topic-group');
    const otherChapter = chapters.nth(1).locator('.kc-deck');
    await expect(first).toHaveAttribute('aria-pressed', 'true');
    const otherCount = await otherChapter.count();
    expect(otherCount).toBeGreaterThan(0);
    await first.click();
    await expect(selected).toHaveCount(otherCount);
    await expect(first).toHaveAttribute('aria-pressed', 'false');
    await search.fill('1.7–1.14');
    await expect(page.locator('.kc-deck-name')).toHaveCount(8);
    await page.locator('#kcSelectAll').click();
    await expect(selected).toHaveCount(8);
    await search.fill('1.14 — 1.7');
    await expect(first).toHaveText('8 / 8');
    await first.press('Space');
    await expect(selected).toHaveCount(0);
    await search.fill('1.7-14');
    await first.click();
    await search.fill('1.1');
    await expect(page.locator('.kc-deck-name')).toHaveCount(1);
    await expect(selected).toHaveCount(0);
    await search.fill('изопроцесс');
    await page.locator('.kc-deck').first().click();
    await search.clear();
    await expect(first).toHaveAttribute('aria-pressed', 'mixed');
    await expect(selected).toHaveCount(7 + otherCount);
    await expect(chapters.nth(1).locator('.kc-group-toggle')).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await launch.click();
    await expect(selected).toHaveCount(7 + otherCount);
    await first.click();
    await expect(first).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#kcDeckList .kc-deck:not(.selected)')).toHaveCount(0);
});

test.describe('touch selection in the study list', () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
    test('a hold paints a reversible range and scrolls, a quick swipe just scrolls', async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium', 'The touch sequence uses the Chromium input protocol.');
        await page.goto('/physics-10.html');
        await page.locator('#expBottomNav').getByRole('button', { name: 'Учить' }).tap();
        await page.locator('#kcSelectAll').tap();
        const list = page.locator('#kcDeckList');
        const scroll = page.locator('#kcSelectModal .kc-select-scroll');
        const chosen = list.locator('.kc-deck.selected');
        const client = await page.context().newCDPSession(page);
        const touch = (type, y) => client.send('Input.dispatchTouchEvent', {
            type, touchPoints: y == null ? [] : [{ x: 118, y: Math.round(y) }]
        });
        await scroll.evaluate(el => { el.scrollTop = 295; });
        const centers = await list.locator('.kc-deck').evaluateAll(cards =>
            cards.map(b => b.getBoundingClientRect().top + b.offsetHeight / 2));
        await touch('touchStart', centers[1]);
        await expect(chosen).toHaveCount(1);
        await touch('touchMove', centers[5]);
        await expect(chosen).toHaveCount(5);
        await touch('touchMove', centers[3]);
        await expect(chosen).toHaveCount(3);
        await touch('touchEnd');
        await expect(chosen).toHaveCount(3);
        await touch('touchStart', centers[3]);
        await expect(chosen).toHaveCount(2);
        await touch('touchMove', centers[1]);
        await expect(chosen).toHaveCount(0);
        await touch('touchCancel');
        await expect(chosen).toHaveCount(3);
        const bounds = await scroll.boundingBox();
        await touch('touchStart', centers[4]);
        await expect(chosen).toHaveCount(4);
        await touch('touchMove', bounds.y + bounds.height - 4);
        await expect.poll(() => scroll.evaluate(el => el.scrollTop)).toBeGreaterThan(410);
        await touch('touchEnd');
        const count = await chosen.count();
        expect(count).toBeGreaterThan(7);
        const before = await scroll.evaluate(el => el.scrollTop);
        await touch('touchStart', 490);
        await touch('touchMove', 420);
        await touch('touchMove', 310);
        await touch('touchEnd');
        await expect.poll(() => scroll.evaluate(el => el.scrollTop)).toBeGreaterThan(before + 40);
        await expect(chosen).toHaveCount(count);
        await page.reload();
        await page.locator('#expBottomNav').getByRole('button', { name: 'Учить' }).tap();
        await expect(chosen).toHaveCount(count);
    });
});

test('physics study guide keeps experiments, definitions and derivations independently reviewable', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/physics-zachet.html');
    await expect(page.locator('a[download]')).toHaveCount(4);
    await expect(page.locator('main')).not.toContainText(/энтропи|Раул[ьяю]|ДВС|карбюратор|паровая (машина|турбина)|Стирлинг|погрешност|коэффициент Стьюдента/i);
    await expect(page.locator('main')).not.toContainText(/1\.42\b|капиллярный метод|Ребиндера|сталагмометр|отрыв[а]? кольца/i);
    await expect(page.locator('main')).not.toContainText(/распределени[еяюи]\s+Больцмана|тройной интеграл|полярн[а-я]* координат/i);
    await expect(page.locator('[data-note-block="study-p7-block-4"]')).toHaveCount(0);
    await expect(page.locator('#study-p40')).toContainText('шаровой слой');
    await expect(page.locator('#study-p40 figure')).toHaveCount(2);
    const phases = page.locator('[data-note-block="study-p56-block-1"] figure');
    await expect(phases.locator('img[src$="/phase-pressure-temperature-types.svg"]')).toHaveCount(1);
    await expect(phases.locator('img[src$="/phase-water-pressure-temperature.svg"]')).toHaveCount(1);
    await expect(page.locator('main')).toContainText('Постоянная Больцмана');
    await expect(page.locator('a[href*="metody-opredeleniya-poverkhnostnogo-natyazheniya"]')).toHaveCount(0);
    await expect(page.locator('article.topic .topic-title').last()).toContainText('Подъём жидкости в капилляре');
    await expect(page.locator('main a[href*="physics-10.html#teplovye-mashiny-kpd"]').first()).toBeAttached();
    await page.locator('#expBottomNav').getByRole('button', { name: 'Учить' }).click();
    const kinds = page.locator('#kcPrimaryTypeList [data-kind]');
    await expect(kinds).toHaveCount(4);
    const stats = await page.evaluate(() => {
        const topics = Array.from(document.querySelectorAll('article.topic'), el => el.id);
        const cards = window.__kcFSRS.extractCards(topics, ['definition', 'experiment', 'derivation', 'formula']);
        return {
            covered: new Set(cards.map(card => card.topicId)).size,
            unique: new Set(cards.map(card => card.id)).size === cards.length,
            complete: cards.every(card => card.term && card.backHTML && !card.term.includes('\\(') && !card.term.includes('\\boxed{')),
            laws: cards.filter(card => card.kind === 'formula' && card.topicId === 'study-p6b').map(card => card.term),
            experiments: cards.filter(card => card.kind === 'experiment').length,
            definitions: cards.filter(card => card.kind === 'definition').length,
            figures: cards.filter(card => card.kind !== 'formula').reduce((n, card) => n + (card.backHTML.match(/<figure/g) || []).length, 0)
        };
    });
    expect(stats).toEqual({
        covered: 56, unique: true, complete: true, experiments: 37, definitions: 136, figures: 48,
        laws: ['Закон Дальтона', 'Закон Бойля — Мариотта', 'Закон Гей-Люссака', 'Закон Шарля'],
    });
    for (const kind of ['definition', 'formula', 'derivation']) {
        await page.locator('#kcPrimaryTypeList [data-kind="' + kind + '"]').click();
    }
    await expect(page.locator('#kcStartCount')).toHaveText('37');
    await expect(page.locator('#kcDeckList .kc-topic-group')).toHaveCount(1);
    await page.locator('#kcSelectAll').click();
    await page.locator('[data-topic="study-p25"]').click();
    await expect(page.locator('#kcStartCount')).toHaveText('2');
    await page.locator('#kcStart').click();
    await expect(page.locator('#kcQuestionTitle')).toHaveText(/Опыт (Штерна|Ламмерта)/);
    await expect(page.locator('#kcBack')).toBeHidden();
    await page.locator('#kcFront').click();
    await page.locator('#kcBack figure img').first().click();
    await expect(page.locator('#lightboxOverlay .lightbox-img')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.locator('#kcGrades [data-g="3"]').click();
    await expect(page.locator('#kcFront')).toBeVisible();
    await page.reload();
    await page.locator('#expBottomNav').getByRole('button', { name: 'Учить' }).click();
    await expect(page.locator('#kcResumeSession')).toContainText('Осталось 1');
});

test('physics study guide reset clears grades and unfinished work only after confirmation', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/physics-zachet.html');
    const launch = page.locator('#expBottomNav').getByRole('button', { name: 'Учить' });
    const reset = page.getByRole('button', { name: 'Сбросить повторения' });
    const read = () => page.evaluate(() => ({
        session: AlmanionKCStorage.get('kc_session_v3_' + location.pathname),
        grades: JSON.parse(AlmanionKCStorage.get('kc_fsrs_' + location.pathname)),
        prefs: AlmanionKCStorage.get('kc_preferences_v3_' + location.pathname),
        other: AlmanionKCStorage.get('kc_fsrs_/physics-10.html')
    }));
    await page.evaluate(() => AlmanionKCStorage.set('kc_fsrs_/physics-10.html', '{"other":{"reps":4}}'));
    await launch.click();
    await expect(page.locator('#kcStartCount')).toHaveText('255');
    const box = await reset.boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual((await page.locator('#kcSelectClose').boundingBox()).x);
    for (const kind of ['definition', 'formula', 'derivation']) {
        await page.locator('#kcPrimaryTypeList [data-kind="' + kind + '"]').click();
    }
    await page.locator('#kcStart').click();
    await page.locator('#kcFront').click();
    await page.locator('#kcGrades [data-g="4"]').click();
    await page.locator('#kcPauseBtn').click();
    const before = await read();
    expect(JSON.parse(before.session).reviewed).toBe(1);
    await expect(page.locator('#kcStartCount')).toHaveText('36');
    await reset.click();
    await page.locator('#kcCancelStart').click();
    expect(await read()).toEqual(before);
    await reset.click();
    await page.getByRole('button', { name: 'Сбросить', exact: true }).click();
    await expect(page.locator('#kcStartCount')).toHaveText('37');
    await expect(page.locator('#kcSessionResume')).toBeHidden();
    const after = await read();
    expect(after.session).toBeNull();
    expect(Object.keys(after.grades)).toEqual(['__meta']);
    expect(after.grades.__meta.resetAt).toBeGreaterThan(0);
    expect(after.prefs).toBe(before.prefs);
    expect(after.other).toBe(before.other);
    await page.reload();
    await launch.click();
    await expect(page.locator('#kcStartCount')).toHaveText('37');
    await page.locator('#kcStart').click();
    await expect(page.locator('#kcFront')).toBeVisible();
    expect(JSON.parse((await read()).session).queue).toHaveLength(37);
});

test('long topic headings keep the whole number on the first line in both reading styles', async ({ page }) => {
    await page.goto('/physics-10.html#davlenie-laplasa');
    const heading = page.locator('#davlenie-laplasa .topic-title');
    await expect(heading.locator('.reader-topic-number')).toHaveText('1.41');
    await page.waitForFunction(() => window.AlmanionSettings?.ready);
    for (const quietBlocks of [false, true]) {
        await page.evaluate(value => window.AlmanionSettings.update({ quietBlocks: value }), quietBlocks);
        if (quietBlocks) await expect(page.locator('body')).toHaveAttribute('data-quiet-blocks', '');
        for (const width of [320, 390, 820, 1366]) {
            await page.setViewportSize({ width, height: 844 });
            const layout = await heading.evaluate(async title => {
                await document.fonts.ready;
                const number = title.querySelector('.reader-topic-number');
                const range = document.createRange();
                range.selectNodeContents(number);
                const parts = range.getClientRects();
                range.selectNodeContents(title);
                range.setStartAfter(number);
                const firstLine = range.getClientRects()[0];
                return {
                    numberLines: parts.length,
                    sharesLine: parts[0].top < firstLine.bottom && parts[0].bottom > firstLine.top,
                    overflow: title.scrollWidth - title.clientWidth
                };
            });
            expect(layout, `width=${width}, quietBlocks=${quietBlocks}`).toEqual({ numberLines: 1, sharesLine: true, overflow: 0 });
        }
    }
});

test('tablet contents overlay preserves reading width and the desktop preference', async ({ page }) => {
    await page.setViewportSize({ width: 820, height: 1000 });
    await page.goto('/physics-10.html');
    const topic = page.locator('article.exp-reader-current');
    const opener = page.getByRole('button', { name: 'Развернуть меню навигации' });
    const sidebar = page.locator('#sidebar');
    for (const width of [769, 820, 1024]) {
        await page.setViewportSize({ width, height: 1000 });
        await expect(opener).toBeVisible();
        const before = await topic.boundingBox();
        expect(before.width).toBeGreaterThan(570);
        await opener.click();
        await expect(sidebar).toHaveJSProperty('inert', false);
        expect(Math.abs((await topic.boundingBox()).width - before.width)).toBeLessThan(2);
        await page.keyboard.press('Escape');
        await expect(opener).toBeFocused();
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(sidebar).toHaveJSProperty('inert', false);
    await page.getByRole('button', { name: 'Свернуть меню навигации' }).click();
    await page.setViewportSize({ width: 820, height: 1000 });
    await opener.click();
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(sidebar).toHaveJSProperty('inert', true);
});

test('reader header follows the note when the sidebar is collapsed and reopened', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/physics-10.html');
    const gear = page.locator('#settingsButtonSidebar');
    const collapse = page.getByRole('button', { name: 'Свернуть меню навигации' });
    const expand = page.locator('#readerRail .sidebar-expand-btn');
    const controls = page.locator('.main-content > .note-reader-controls');
    const topic = page.locator('article.exp-reader-current');
    await expect(gear.locator('svg circle[r="3"]')).toBeVisible();
    await expect(collapse.locator('svg polyline')).toBeVisible();
    await gear.click();
    await page.locator('#settingsDoneBtn').click();
    for (const toggle of [collapse, expand]) {
        await toggle.click();
        await expect(page.locator('#sidebar')).toHaveJSProperty('inert', toggle === collapse);
        await expect(toggle === collapse ? expand : gear).toBeInViewport();
        await expect.poll(async () => {
            const [bar, note] = await Promise.all([controls.boundingBox(), topic.boundingBox()]);
            return Math.max(Math.abs(bar.x - note.x), Math.abs(bar.width - note.width));
        }).toBeLessThan(2);
    }
    await expect(gear).toBeVisible();
});

test('menu numbers follow unnumbered sections without changing text or duplicating existing labels', async ({ page }) => {
    await page.goto('/chemistry-10.html');
    const links = page.locator('#sidebar .nav-link[data-reader-number]');
    await expect(links.first()).toHaveAttribute('data-reader-number', '1.1');
    await expect(links.first()).toHaveText('Электронная конфигурация атома');
    await expect(page.locator('#sidebar [data-reader-number="2.1"]')).toHaveCount(1);
    await expect(page.locator('article.exp-reader-current .topic-title')).toHaveText('Электронная конфигурация атома');
    await page.goto('/likbez.html');
    await expect(page.locator('article.exp-reader-current')).toBeVisible();
    await expect(page.locator('#sidebar .nav-link').filter({ hasText: /^1\.1\s/ }).first()).toBeVisible();
    await expect(page.locator('#sidebar .nav-link[data-reader-number]')).toHaveCount(0);
});

test('collapsed reader shortcuts have a consistent size and leave room for the note', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('sidebarCollapsed', 'true'));
    await page.goto('/physics-10.html#opytnye-obosnovaniya-mkt');
    await page.waitForFunction(() => window.AlmanionSettings?.ready);
    await page.evaluate(() => AlmanionSettings.update({ noteScale: 1.25 }));
    const rail = page.locator('#readerRail');
    const arrow = rail.getByRole('button', { name: 'Развернуть меню навигации' });
    for (const width of [769, 985, 1050, 1051, 1280, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        await expect(rail).toBeVisible();
        await expect(arrow).toHaveAttribute('aria-expanded', 'false');
        await expect(rail.locator('button > svg')).toHaveCount(6);
        const layout = await rail.evaluate(element => {
            const panel = element.getBoundingClientRect();
            const note = document.querySelector('article.exp-reader-current').getBoundingClientRect();
            const bar = document.querySelector('.main-content > .note-reader-controls').getBoundingClientRect();
            const actions = element.querySelector('.reader-rail-actions');
            return {
                clearance: Math.min(note.left, bar.left) - panel.right,
                rightInset: document.documentElement.clientWidth - bar.right,
                divider: getComputedStyle(actions).borderBlockStartWidth,
                buttons: [...element.querySelectorAll('button')].map(button => ({
                    width: button.getBoundingClientRect().width,
                    height: button.getBoundingClientRect().height,
                    icon: button.querySelector('svg').getBoundingClientRect().width,
                    text: button.textContent.trim()
                }))
            };
        });
        expect(layout.clearance).toBeGreaterThanOrEqual(8);
        expect(layout.rightInset).toBeGreaterThanOrEqual(8);
        expect(layout.divider).toBe('1px');
        expect(layout.buttons).toEqual(Array(6).fill({ width: 44, height: 44, icon: 18, text: '' }));
    }
    await arrow.focus();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(rail).toBeHidden();
    await expect(page.locator('#expBottomNav').getByRole('button', { name: 'Меню' })).toBeFocused();
    await page.setViewportSize({ width: 985, height: 900 });
    await expect(rail).toBeVisible();
    await page.emulateMedia({ media: 'print' });
    await expect(rail).toBeHidden();
});

test('collapsed reader shortcuts open the existing dialogs and reclaim focus', async ({ page }) => {
    await page.setViewportSize({ width: 985, height: 893 });
    await page.goto('/physics-10.html');
    const rail = page.locator('#readerRail');
    await expect(page.locator('#sidebar')).toHaveJSProperty('inert', true);
    for (const [name, selector] of [
        ['Поиск', '#readerSearchDialog'],
        ['Учить', '#kcSelectModal'],
        ['Закладки', '#bookmarksModal'],
        ['Скачать PDF', '#printExportDialog'],
        ['Личные пометки', '.personal-notes-dialog']
    ]) {
        const button = rail.getByRole('button', { name, exact: true });
        await expect(button).toBeInViewport();
        await button.click();
        const dialog = page.locator(selector);
        await expect(dialog).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden();
        await expect(button).toBeFocused();
    }
});

test('bookmarks change subject with one click and share the mobile reading breakpoint', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('sidebarCollapsed', 'true'));
    await page.setViewportSize({ width: 985, height: 893 });
    await page.goto('/physics-10.html#opytnye-obosnovaniya-mkt');
    await page.locator('.topic:visible .bookmark-btn').first().click();
    await page.goto('/chemistry-10.html');
    await page.locator('#readerRail [data-reader-tool="bookmarks"]').click();
    await expect(page.locator('#sidebar #bookmarksModal')).toBeVisible();
    await expect(page.locator('.bm-card')).toHaveCount(0);
    await page.getByRole('button', { name: /Все предметы/ }).click();
    await expect(page.locator('.bm-topic h3')).toContainText('Физика');
    await page.setViewportSize({ width: 740, height: 820 });
    await expect(page.locator('body > #bookmarksOverlay [aria-modal="true"]')).toBeVisible();
    await page.locator('.bm-card-main').click();
    await expect(page).toHaveURL(/physics-10\.html#opytnye-obosnovaniya-mkt/);
    await expect(page.locator('.nav-highlight')).toBeInViewport();
});

test('a saved equation has a readable label and an expandable preview offline', async ({ page }) => {
    await page.goto('/physics-10.html');
    await page.evaluate(async () => {
        await AlmanionNoteRuntime.ensure('bookmarks');
        window.dispatchEvent(new CustomEvent('almanion:content-ready', { detail: {root: document} }));
        document.querySelector('[data-note-block="maxwell-characteristic-speeds"] > .bookmark-btn').click();
        AlmanionBookmarks.open();
    });
    const card = page.locator('.bm-card[data-bm-type="formula"]');
    await expect(card.locator('strong .katex-html')).toContainText('наиболее');
    await card.locator('summary').click();
    await expect(card.locator('.bm-preview .katex-display annotation')).toContainText('\\begin{aligned}');
    await expect(card.locator('.katex-error')).toHaveCount(0);
});

test('bookmarks keep mixed text and complete TeX on a phone in another subject', async ({ page }) => {
    await page.setViewportSize({ width: 350, height: 800 });
    await page.goto('/physics-10.html');
    const equation = await page.evaluate(async () => {
        await AlmanionNoteRuntime.ensure('bookmarks');
        const box = document.createElement('div');
        box.className = 'definition-box';
        box.dataset.noteBlock = 'bookmark-tex-test';
        box.innerHTML = '<strong>Давление <i></i></strong><p></p>';
        document.querySelector('.topic').append(box);
        katex.render('p_0', box.querySelector('i'));
        const equation = Array.from({ length: 40 }, (_, i) => 'x_{' + i + '}').join('+');
        box.querySelector('p').textContent = 'Сумма $a^2$ и ' + '\\(\\frac{b}{c}\\)' + '. $$' + equation + '$$';
        window.dispatchEvent(new CustomEvent('almanion:content-ready', { detail: {root: box.parentElement} }));
        box.querySelector('.bookmark-btn').click();
        return equation;
    });
    await page.goto('/russian-ege.html');
    await expect(page.locator('script[src*="katex.min.js"]')).toHaveCount(0);
    await page.evaluate(async () => { await AlmanionNoteRuntime.ensure('bookmarks'); AlmanionBookmarks.open(); });
    await page.getByRole('button', { name: /Все предметы/ }).click();
    const card = page.locator('.bm-card');
    await expect(card.locator('strong annotation')).toHaveText('p_0');
    await card.locator('summary').click();
    await expect(card.locator('.bm-preview annotation')).toHaveText(['a^2', '\\frac{b}{c}', equation]);
    const display = card.locator('.bm-math-display');
    await expect.poll(() => display.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
    expect(await page.locator('#bookmarksList').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await expect(card.locator('.bm-preview')).toContainText('Сумма');
    await expect(card.locator('.katex-error')).toHaveCount(0);
});

test('old cross-subject bookmarks recover missing TeX from their original block', async ({ page }) => {
    const id = 'physics-10__b__maxwell-characteristic-speeds';
    await page.addInitScript(id => localStorage.setItem('almanion_bookmarks_guest', JSON.stringify({
        [id]: { page: '/physics-10.html', blockKey: 'maxwell-characteristic-speeds', topicId: 'speeds',
            title: 'Скорости', excerpt: 'vсредняя', type: 'formula', timestamp: 10 }
    })), id);
    await page.goto('/russian-ege.html');
    await page.evaluate(async () => { await AlmanionNoteRuntime.ensure('bookmarks'); AlmanionBookmarks.open(); });
    await page.getByRole('button', { name: /Все предметы/ }).click();
    const card = page.locator('.bm-card');
    await card.locator('summary').click();
    await expect(card.locator('.bm-preview .katex-display annotation')).toContainText('\\end{aligned}');
    await expect(card.locator('strong .katex-html')).toContainText('наиболее');
});

test('home searches across subjects on demand, restores focus and opens the exact paragraph', async ({ page }) => {
    const indices = [];
    page.on('request', request => { if (request.url().endsWith('/search-index.json')) indices.push(request.url()); });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const quick = page.getByRole('button', { name: 'Поиск по конспектам' });
    await quick.click();
    await expect(page.locator('#searchInput')).toBeFocused();
    expect(indices).toHaveLength(0);
    await page.keyboard.press('Escape');
    await expect(quick).toBeFocused();
    await page.keyboard.press('Control+k');
    await page.locator('#searchInput').fill('Дальтона');
    const result = page.locator('.search-result-item').filter({ hasText: 'Закон Дальтона' }).first();
    await expect(result).toBeVisible();
    expect(await result.innerText()).not.toMatch(/\\[()[\]]|Дальтонадавление/);
    await page.locator('#searchInput').fill('Дальтон');
    const target = new URL('/physics-10.html#zakon-daltona', page.url());
    target.searchParams.set('find', 'Дальтон');
    await expect(result).toHaveAttribute('href', target.href);
    expect(indices).toHaveLength(1);
    await result.click();
    await expect(page).toHaveURL(target.href);
});

test('broad searches reveal additional matches without another download', async ({ page }) => {
    let downloads = 0;
    const entries = Array.from({ length: 42 }, (_, i) => ({
        page: 'physics-10.html', id: 'law-' + i, subject: 'Физика', title: 'Закон ' + i, text: 'Закон давления ' + i
    }));
    await page.route('**/search-index.json', route => {
        downloads++;
        return route.fulfill({ json: { schemaVersion: 1, version: 'sample', entries } });
    });
    await page.goto('/');
    await page.locator('#homeSearchOpen').click();
    await page.locator('#searchInput').fill('закон');
    await expect(page.getByRole('option')).toHaveCount(36);
    await page.getByRole('button', { name: 'Показать ещё' }).click();
    await expect(page.getByRole('option')).toHaveCount(42);
    await expect(page.locator('#searchInput')).toHaveAttribute('aria-activedescendant', 'siteSearchOption36');
    expect(downloads).toBe(1);
});

test('homepage search keeps its results while closing and can be reopened mid-fade', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    const dialog = page.locator('#homeSearchDialog');
    const input = dialog.locator('input');
    const open = page.locator('#homeSearchOpen');
    await open.click();
    await input.fill('давление');
    await expect(dialog.getByRole('option').first()).toBeVisible();
    await dialog.evaluate(element => Promise.all(element.getAnimations().map(effect => effect.finished)));

    const stayedOpen = await dialog.evaluate(element => {
        const height = element.offsetHeight;
        document.getElementById('homeSearchClose').click();
        const keptResults = element.matches(':modal[data-closing]') && element.offsetHeight === height;
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
        return keptResults && !element.hasAttribute('data-closing');
    });
    expect(stayedOpen).toBe(true);
    await expect(input).toBeFocused();
    await expect(dialog.getByRole('option').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(open).toBeFocused();
    await expect(input).toHaveValue('');

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.keyboard.press('Control+k');
    await expect(input).toBeFocused();
    expect(await dialog.evaluate(element => {
        document.getElementById('homeSearchClose').click();
        return element.open;
    })).toBe(false);
});

async function selectCurrentTopic(page) {
    const topicId = await page.locator('article.exp-reader-current').getAttribute('id');
    await page.locator('#kcSelectAll').click();
    await page.locator('.kc-deck[data-topic="' + topicId + '"]').click();
    return topicId;
}

async function startCurrentTopic(page, kind) {
    await selectCurrentTopic(page);
    if (kind) {
        const active = await page.locator('#kcPrimaryTypeList [aria-pressed="true"]').evaluateAll(buttons => buttons.map(button => button.dataset.kind));
        for (const name of active.filter(name => name !== kind)) {
            await page.locator('#kcPrimaryTypeList [data-kind="' + name + '"]').click();
        }
    }
    await page.locator('#kcStart').click();
}

test('choosing a topic preserves the scope, preferences and resumable session', async ({ page }) => {
    await page.goto('/physics-10.html');
    const launch = page.locator('#knowledgeCheckBtn');
    await launch.click();
    await expect(page.locator('#kcReviewOverlay')).toBeHidden();
    const paragraph = await selectCurrentTopic(page);
    await page.locator('#kcSizeOptions > summary').click();
    await page.locator('[data-limit="15"]').click();
    await page.locator('#kcStart').click();
    const saved = await page.evaluate(() => JSON.parse(AlmanionKCStorage.get('kc_session_v3_' + location.pathname)));
    expect(saved.selectedTopicIds).toEqual([paragraph]);
    await page.locator('#kcChooseTopics').click();
    await page.locator('#kcResumeSession').click();
    await expect(page.locator('#kcQuestionTitle')).toBeFocused();
    await page.reload();
    await launch.click();
    await expect(page.locator('#kcResumeSession')).toBeVisible();
    await expect(page.locator('[data-limit="15"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.kc-deck[aria-pressed="true"]')).toHaveCount(1);
});

const cyclePage = '/physics-10.html#razbor-gazovykh-tsiklov';
const cycleSource = '[data-kc-id="thermo-lesson-rectangle-cycle-calculation"]';

test('tablet learning opens from the rail and topic search keeps the selection scoped', async ({ page }) => {
    await page.setViewportSize({ width: 820, height: 1000 });
    await page.goto(cyclePage);
    const learn = page.locator('#readerRail').getByRole('button', { name: 'Учить', exact: true });
    await expect(learn).toBeInViewport();
    await expect(page.locator('#sidebar')).toHaveJSProperty('inert', true);
    await expect(page.locator('#knowledgeCheckBtn')).not.toBeInViewport();
    await expect(page.locator('.note-reader-controls .note-reader-learn')).toHaveCount(0);
    await learn.click();
    await expect(page.locator('#kcReviewOverlay')).toBeHidden();
    await expect(page.locator('#kcTypeOptions')).toBeVisible();
    expect(await page.locator('#kcDeckList .kc-topic-group').count()).toBeGreaterThan(1);
    await expect(page.locator('#kcTopicOptions details')).toHaveCount(0);
    await expect(page.locator('#kcExtraTypeList')).toBeHidden();
    await page.locator('#kcSelectAll').click();
    const search = page.getByRole('searchbox', { name: 'Поиск тем' });
    await search.fill('неизвестная тема');
    await expect(page.getByText('Темы не найдены')).toBeVisible();
    await search.fill('теплота кпд циклов');
    await expect(page.locator('#kcDeckList .kc-deck')).toHaveCount(1);
    await page.locator('#kcSelectAll').click();
    await expect(page.locator('#kcDeckList .kc-deck')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#kcPrimaryTypeList [data-kind="derivation"]')).toHaveAttribute('aria-pressed', 'true');
    const count = Number(await page.locator('#kcStartCount').textContent());
    expect(count).toBeGreaterThan(0);
    await page.locator('#kcStart').click();
    await expect(page.locator('#kcProgressCopy')).toHaveText('Закреплено 0 из ' + count);
    await page.keyboard.press('Escape');
    await expect(learn).toBeFocused();
});

test('starting again needs confirmation and cancelling preserves the saved answers and queue', async ({ page }) => {
    await page.goto(cyclePage);
    const launch = page.locator('#knowledgeCheckBtn');
    const session = () => page.evaluate(() => JSON.parse(AlmanionKCStorage.get('kc_session_v3_' + location.pathname)));
    await launch.click();
    await expect(page.locator('#kcResetReviews')).toHaveCount(0);
    await startCurrentTopic(page);
    await expect(page.locator('#kcFront')).toBeVisible();
    const firstId = (await session()).queue[0].cardId;
    await page.locator('#kcFront').click();
    await page.locator('#kcGrades [data-g="1"]').click();
    await page.locator('#kcPauseBtn').click();
    const saved = await session();
    expect(saved.reviewed).toBe(1);
    await expect(page.locator('#kcResumeSession')).toContainText('Осталось ' + saved.queue.length);
    await page.locator('#kcRestartSession').click();
    await expect(page.locator('#kcStartConfirmation')).toBeVisible();
    expect(await session()).toEqual(saved);
    await page.keyboard.press('Escape');
    await expect(page.locator('#kcRestartSession')).toBeFocused();
    expect(await session()).toEqual(saved);
    await page.reload();
    await launch.click();
    await page.locator('#kcResumeSession').click();
    await expect(page.locator('#kcReviewOverlay')).toBeVisible();
    expect((await session()).queue).toEqual(saved.queue);
    await page.locator('#kcPauseBtn').click();
    await page.locator('#kcRestartSession').click();
    await page.locator('#kcConfirmStart').click();
    await expect(page.locator('#kcReviewOverlay')).toBeVisible();
    expect((await session()).reviewed).toBe(0);
    const progress = await page.evaluate(() => JSON.parse(AlmanionKCStorage.get('kc_fsrs_' + location.pathname)));
    expect(progress[firstId].reviewEvents).toHaveLength(1);
});

test('Enter opens the note source, then Return to card resumes the same question', async ({ page }) => {
    await page.goto(cyclePage);
    await page.locator('#knowledgeCheckBtn').click();
    await startCurrentTopic(page, 'derivation');
    const question = page.locator('#kcQuestion');
    await expect(question).toContainText('Прямоугольный цикл');
    await expect(question).toContainText('Теплота на каждом участке и КПД');
    await expect(page.locator('#kcPromptContext img')).toHaveJSProperty('complete', true);
    await expect(page.locator('#kcBack')).toBeHidden();
    await page.locator('#kcGoToSource').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#kcReviewOverlay')).toBeHidden();
    await expect(page.locator(cycleSource)).toBeFocused();
    await expect(page.locator(cycleSource)).toBeInViewport();
    await page.getByRole('button', { name: 'Вернуться к карточке' }).click();
    await expect(question).toContainText('Прямоугольный цикл');
    await expect(page.locator('#kcBack')).toBeHidden();
    await page.keyboard.press('Space');
    await expect(page.locator('#kcBack')).toBeVisible();
    await expect(page.locator('#kcPromptContext')).toHaveJSProperty('open', false);
});

test.describe('touch study', () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 568 } });
    test('bookmarks start on the dialog and only focus search when tapped', async ({ page }) => {
        await page.goto('/physics-10.html');
        const open = page.locator('#expBottomNav').getByRole('button', { name: 'Закладки' });
        await open.tap();
        await expect(page.locator('#bookmarksModal')).toBeFocused();
        const input = page.locator('#bookmarksSearch');
        await expect(input).not.toBeFocused();
        await expect(input).toBeHidden();
        await page.getByRole('button', { name: 'Поиск по закладкам' }).tap();
        await expect(input).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(page.locator('#bookmarksModal')).toBeHidden();
    });

    test('long bookmark lists expand and organize through the header on a small phone', async ({ page }) => {
        await page.goto('/physics-10.html#opytnye-obosnovaniya-mkt');
        const save = page.locator('.exp-reader-current .bookmark-btn');
        for (let i = 0; i < 5; i++) await save.nth(i).tap();
        await page.locator('#expBottomNav').getByRole('button', { name: 'Закладки' }).tap();
        const sheet = page.locator('#bookmarksModal');
        await expect(page.locator('#bookmarksOverlay')).toHaveClass(/sheet-expanded/);
        const cards = sheet.locator('.bm-card-main');
        await expect(cards).toHaveCount(5);
        await expect(cards.nth(2)).toBeInViewport({ ratio: 1 });
        await sheet.locator('.bookmarks-actions summary').tap();
        await sheet.getByRole('button', { name: 'Упорядочить' }).tap();
        await expect(sheet.locator('.bm-drag-handle')).toHaveCount(5);
        await sheet.getByRole('button', { name: 'Готово' }).tap();
        await expect(sheet.locator('.bm-drag-handle')).toHaveCount(0);
        await cards.first().tap();
        await expect(sheet).toBeHidden();
        await expect(page.locator('.nav-highlight')).toBeInViewport();
    });

    test('a landscape phone keeps bookmarks in a bottom sheet', async ({ page }) => {
        await page.setViewportSize({ width: 844, height: 390 });
        await page.goto('/physics-10.html');
        await page.locator('#readerRail [data-reader-tool="bookmarks"]').tap();
        await expect(page.locator('body > #bookmarksOverlay [aria-modal="true"]')).toBeVisible();
        const bounds = await page.locator('#bookmarksModal').boundingBox();
        expect(bounds.width).toBe(844);
        expect(bounds.height).toBeCloseTo(351, 0);
        await expect.poll(async () => {
            const box = await page.locator('#bookmarksModal').boundingBox();
            return box.y + box.height;
        }).toBeCloseTo(390, 0);
    });

    test('a finger draft can be compared, resumed, erased with a pen and undone', async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium', 'The hardware pen protocol is exercised in Chromium.');
        await page.goto('/physics-10.html');
        const learn = page.locator('#expBottomNav').getByRole('button', { name: 'Учить' });
        await learn.tap();
        await startCurrentTopic(page);
        const sheet = page.locator('#kcSketch canvas');
        const pad = page.locator('#kcSketch');
        await expect(sheet).toBeVisible();
        await pad.getByRole('button', { name: 'Коралловый' }).tap();
        await sheet.scrollIntoViewIfNeeded();
        const box = await sheet.boundingBox();
        const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        const client = await page.context().newCDPSession(page);
        // Real browser touch and barrel button events exercise pointer capture and compositing.
        await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...center, x: center.x - 25 }] });
        await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...center, x: center.x + 25 }] });
        await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        const pixel = () => sheet.evaluate(el => [...el.getContext('2d').getImageData(el.width >> 1, el.height >> 1, 1, 1).data]);
        const first = await pixel();
        expect(first[3]).toBeGreaterThan(160);
        expect(first[0]).toBeGreaterThan(first[1]);
        for (const [type, button, buttons, offset, force] of [
            ['mousePressed', 'right', 2, -10, 0], ['mousePressed', 'left', 3, -10, .6],
            ['mouseMoved', 'none', 3, 10, .6], ['mouseReleased', 'left', 2, 10, 0], ['mouseReleased', 'right', 0, 10, 0]
        ]) {
            await client.send('Input.dispatchMouseEvent', { type, button, buttons, x: center.x, y: center.y + offset, pointerType: 'pen', force });
        }
        expect((await pixel())[3]).toBe(0);
        await pad.getByRole('button', { name: 'Отменить штрих' }).tap();
        expect(await pixel()).toEqual(first);
        await pad.getByRole('button', { name: 'Вернуть штрих' }).tap();
        expect((await pixel())[3]).toBe(0);
        await pad.getByRole('button', { name: 'Отменить штрих' }).tap();
        await page.setViewportSize({ width: 568, height: 320 });
        await expect.poll(async () => (await pixel())[3]).toBeGreaterThan(160);
        await page.setViewportSize({ width: 320, height: 568 });
        await page.locator('#kcFront').tap();
        await expect(sheet).toBeHidden();
        await pad.getByRole('button', { name: 'Черновик' }).tap();
        expect(await pixel()).toEqual(first);
        await page.locator('#kcPauseBtn').tap();
        await page.reload();
        await learn.tap();
        await page.locator('#kcResumeSession').tap();
        await expect(page.locator('#kcBack')).toBeVisible();
        await pad.getByRole('button', { name: 'Черновик' }).tap();
        expect(await pixel()).toEqual(first);
        await pad.getByRole('button', { name: 'Очистить черновик' }).tap();
        expect((await pixel())[3]).toBe(0);
        await pad.getByRole('button', { name: 'Отменить штрих' }).tap();
        expect(await pixel()).toEqual(first);
        await page.locator('#kcGrades [data-g="2"]').tap();
        await page.locator('#kcRepeatNow').tap();
        await expect(sheet).toBeVisible();
        expect((await pixel())[3]).toBe(0);
    });

    test('two fingers move and zoom the paper without drawing, scrolling the card or losing ink', async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium', 'Native multi-touch input is sent through Chromium.');
        await page.goto('/physics-10.html');
        const learn = page.locator('#expBottomNav').getByRole('button', { name: 'Учить' });
        await learn.tap();
        await startCurrentTopic(page);
        const pad = page.locator('#kcSketch');
        const canvas = pad.locator('canvas');
        const reset = pad.getByRole('button', { name: 'Вернуть исходный вид черновика' });
        const undo = pad.getByRole('button', { name: 'Отменить штрих' });
        let center;
        async function locatePaper() {
            await canvas.scrollIntoViewIfNeeded();
            const box = await canvas.boundingBox();
            center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        }
        await locatePaper();
        const client = await page.context().newCDPSession(page);
        const point = (x, y, id = 1) => ({ x: center.x + x, y: center.y + y, id });
        const touch = (type, ...points) => client.send('Input.dispatchTouchEvent', { type, touchPoints: points });
        async function dot(x, y) {
            await touch('touchStart', point(x, y));
            await touch('touchEnd');
        }
        async function movePair(start, end) {
            await touch('touchStart', ...start);
            await touch('touchMove', ...end);
            await touch('touchEnd');
        }
        const opacity = (x, y) => canvas.evaluate((node, offset) => {
            const rect = node.getBoundingClientRect();
            const px = Math.round((.5 + offset.x / rect.width) * node.width);
            const py = Math.round((.5 + offset.y / rect.height) * node.height);
            const pixels = node.getContext('2d').getImageData(px - 1, py - 1, 3, 3).data;
            return Math.max(...pixels.filter((_, index) => index % 4 === 3));
        }, { x, y });
        const scroll = () => page.locator('#kcContent').evaluate(el => [el.scrollTop, window.visualViewport.scale]);
        const initialScroll = await scroll();
        await dot(-14, -12);
        // The original dot sits between the two fingers, off centre.
        await movePair([point(-34, -12), point(6, -12, 2)], [point(-23, 15), point(57, 15, 2)]);
        await expect(reset).toHaveText('200%');
        await expect.poll(() => opacity(17, 15)).toBeGreaterThan(160);
        expect(await opacity(-14, -12)).toBe(0);
        expect(await scroll()).toEqual(initialScroll);
        // Draw on fresh paper beyond the original phone screen.
        const from = [point(-25, 34), point(25, 34, 2)];
        const to = [point(-25, -42), point(25, -42, 2)];
        for (let i = 0; i < 4; i++) await movePair(from, to);
        await dot(0, 0);
        await page.locator('#kcPauseBtn').tap();
        await page.reload();
        await learn.tap();
        await page.locator('#kcResumeSession').tap();
        await expect(reset).toHaveText('200%');
        await expect.poll(() => opacity(0, 0)).toBeGreaterThan(160);
        await reset.tap();
        await expect(reset).toBeDisabled();
        await expect.poll(() => opacity(-14, -12)).toBeGreaterThan(160);
        // Centring and navigation are not part of the drawing's undo history.
        await undo.tap();
        await expect.poll(() => opacity(-14, -12)).toBeGreaterThan(160);
        await undo.tap();
        await expect(undo).toBeDisabled();
        expect(await opacity(-14, -12)).toBe(0);
        await locatePaper();
        const close = [point(-3, 0), point(3, 0, 2)];
        const wide = [point(-60, 0), point(60, 0, 2)];
        await movePair(close, wide);
        await expect(reset).toHaveText('400%');
        await movePair(wide, close);
        await expect(reset).toHaveText('25%');
        await expect(undo).toBeDisabled();
        await expect(pad.getByRole('button', { name: 'Вернуть штрих' })).toBeEnabled();
        await reset.tap();
        await locatePaper();
        await touch('touchStart', point(-22, 0));
        await touch('touchMove', point(-20, 0));
        await touch('touchStart', point(-20, 0), point(20, 0, 2));
        await touch('touchCancel');
        await expect(undo).toBeDisabled();
        await touch('touchStart', point(-35, 18));
        await touch('touchMove', point(3, 18));
        await touch('touchStart', point(3, 18), point(50, 18, 2));
        await touch('touchEnd');
        await expect.poll(() => opacity(-14, 18)).toBeGreaterThan(160);
        await undo.tap();
        await expect(undo).toBeDisabled();
    });

    test('each pause has its own bubble paths and phases at the faster tempo', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await page.goto('/physics-10.html');
        await page.locator('#expBottomNav').getByRole('button', { name: 'Учить' }).tap();
        await startCurrentTopic(page);
        const art = page.locator('#kcManualPause .kc-pause-art');
        const paths = () => art.locator('.kc-bubble-orbit').evaluateAll(els => els.map(el => el.getAttribute('style')));
        await page.locator('#kcPauseBtn').tap();
        await expect(art.locator('.kc-bubble').first()).toHaveCSS('animation-duration', '5s');
        const first = await paths();
        expect(first).toHaveLength(4);
        await page.locator('#kcResumeSession').tap();
        await page.locator('#kcPauseBtn').tap();
        expect(await paths()).not.toEqual(first);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await expect(art.locator('.kc-bubble-orbit').first()).toHaveCSS('animation-name', 'none');
        await expect(art.locator('.kc-bubble').first()).toHaveCSS('animation-name', 'none');
    });

    test('timed confirmations honour the chosen interval and can be turned off during a wait', async ({ page }) => {
        await page.clock.install();
        await page.goto('/physics-10.html');
        const learn = page.locator('#expBottomNav').getByRole('button', { name: 'Учить' });
        await learn.tap();
        await startCurrentTopic(page);
        await page.locator('#kcPauseBtn').tap();
        await expect(page.locator('#kcPauseValue')).toHaveText('1 мин');
        await page.locator('#kcPauseToggle').tap();
        await page.getByRole('button', { name: '15 с', exact: true }).tap();
        await page.locator('#kcResumeSession').tap();
        await page.locator('#kcFront').tap();
        await page.locator('#kcGrades [data-g="1"]').tap();
        await expect(page.locator('#kcWaitTime')).toBeVisible();
        await expect(page.locator('#kcWaitTime')).toHaveText(/0:1[45]/);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await expect(page.locator('.kc-intermission .kc-bubble').first()).toHaveCSS('animation-name', 'none');
        await page.clock.fastForward(16_000);
        await expect(page.locator('#kcFront')).toBeVisible();
        await page.locator('#kcFront').tap();
        await page.locator('#kcGrades [data-g="2"]').tap();
        await page.locator('#kcDisablePauses').tap();
        await expect(page.locator('#kcFront')).toBeVisible();
        await page.locator('#kcFront').tap();
        await page.locator('#kcGrades [data-g="1"]').tap();
        await expect(page.locator('#kcFront')).toBeVisible();
        await expect(page.locator('#kcWaitTime')).toHaveCount(0);
        await page.goto('/chemistry-10.html');
        await learn.tap();
        await startCurrentTopic(page);
        await page.locator('#kcPauseBtn').tap();
        await expect(page.locator('#kcPauseValue')).toHaveText('Без пауз');
        await page.locator('#kcPauseToggle').tap();
        await page.getByRole('button', { name: '1 мин', exact: true }).tap();
        await expect(page.locator('#kcPauseValue')).toHaveText('1 мин');
    });
    test('a long answer scrolls under fixed ratings, and a wide equation pans independently', async ({ page }) => {
        await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
        await page.goto(cyclePage);
        // A single TeX line deliberately wider than even a landscape handset.
        await page.locator(cycleSource + ' .derivation-content').evaluate(block => {
            const line = document.createElement('p');
            line.textContent = '\\[\\overbrace{a_1+a_2+a_3+a_4+a_5+a_6+a_7+a_8+a_9+a_{10}+a_{11}+a_{12}+a_{13}+a_{14}+a_{15}}^{S}=0\\]';
            block.append(line);
        });
        const launch = page.locator('#expBottomNav').getByRole('button', { name: 'Учить' });
        await launch.tap();
        await startCurrentTopic(page, 'derivation');
        await expect(page.locator('#kcPromptContext img')).toBeVisible();
        await page.locator('#kcFront').tap();
        const content = page.locator('#kcContent');
        const answer = page.locator('#kcBack');
        const equation = answer.locator('[data-kc-scrollable]').last();
        const ratings = page.locator('#kcGrades');
        await expect(answer).toBeVisible();
        await expect(page.locator('#kcQuestion')).toBeHidden();
        await expect(answer.locator('.katex-error')).toHaveCount(0);
        await expect(ratings.getByRole('button')).toHaveCount(4);
        await expect(ratings).toBeInViewport({ ratio: 1 });
        const colors = await ratings.evaluate(row => ({
            panel: getComputedStyle(row.closest('#kcReviewModal')).backgroundColor,
            footer: getComputedStyle(row.closest('.kc-review-actions')).backgroundColor,
            buttons: Array.from(row.querySelectorAll('button'), button => getComputedStyle(button).backgroundColor),
        }));
        expect(['rgba(0, 0, 0, 0)', colors.panel]).toContain(colors.footer);
        expect(new Set(colors.buttons).size).toBe(4);
        await expect(equation).toHaveAttribute('tabindex', '0');
        await equation.scrollIntoViewIfNeeded();
        const offset = await content.evaluate(node => node.scrollTop);
        expect(offset).toBeGreaterThan(200);
        expect(await equation.evaluate(node => {
            node.scrollLeft = node.scrollWidth;
            return node.scrollLeft;
        })).toBeGreaterThan(200);
        expect(await content.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
        await page.locator('#kcPauseBtn').tap();
        await page.locator('#kcResumeSession').tap();
        await expect(answer).toBeVisible();
        await expect.poll(() => content.evaluate(node => node.scrollTop)).toBeGreaterThan(offset - 25);
        await expect(ratings).toBeInViewport({ ratio: 1 });
        await ratings.getByRole('button', { name: /Легко/ }).tap();
        await expect(answer).toBeHidden();
        await expect(content).toHaveJSProperty('scrollTop', 0);
    });
});

test('course navigation follows published sections and browser history', async ({ page }) => {
    await page.goto('/likbez.html');
    const courses = page.getByRole('combobox', { name: 'Курс ликбеза' });
    const names = await courses.locator('option').allTextContents();
    expect(names).toEqual(expect.arrayContaining(['Интеграл Римана', 'Линейная алгебра', 'Теория чисел']));
    await courses.selectOption({ label: 'Линейная алгебра' });
    const algebra = await courses.inputValue();
    await expect(page.locator('article.exp-reader-current')).toHaveAttribute('id', algebra);
    await courses.selectOption({ label: 'Теория чисел' });
    await expect(page.locator('article.exp-reader-current')).toHaveAttribute('id', await courses.inputValue());
    await page.goBack();
    await expect(courses).toHaveValue(algebra);
    await expect(page.locator('article.exp-reader-current')).toHaveAttribute('id', algebra);
});

test('the alphabet jumps to the first matching stress word, above the fold and clear of the toolbar', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/russian-ege.html#stress-all');
    const words = page.locator('#stress-all [data-stress-all-grid] > .accent-word-card');
    const alphabet = page.getByRole('combobox', { name: 'Перейти к словам на букву' });
    const actual = await words.evaluateAll(cards => [...new Set(cards.map(c => c.dataset.searchWord[0].toUpperCase()))].sort((a,b) => a.localeCompare(b,'ru')));
    expect(await alphabet.locator('option').allTextContents()).toEqual(['Выбрать букву', ...actual]);
    const count = await words.count();
    await alphabet.selectOption('Ш');
    const first = page.locator('#stress-all [data-search-word^="ш"]').first();
    await expect(first).toBeFocused();
    await expect(first).toBeInViewport();
    expect((await first.boundingBox()).y).toBeGreaterThanOrEqual((await page.locator('.note-reader-controls').boundingBox()).height);
    expect(await words.count()).toBe(count);
});

async function scrollToBottom(page, offset = 0) {
    return page.evaluate(px => {
        const root = document.scrollingElement;
        window.scrollTo({ top: root.scrollHeight - root.clientHeight - px, behavior: 'instant' });
        return window.scrollY;
    }, offset);
}

test('the wheel eases into the next title and needs five steps after reaching the bottom', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.clock.install();
    await page.goto('/physics-10.html#izoprotsessy-gazovye-zakony');
    const current = page.locator('article.exp-reader-current');
    const preview = page.locator('.reader-pull-preview');
    const nextTitle = await page.locator('.exp-reader-footer-next strong').innerText();
    await page.evaluate(() => document.fonts.ready);
    // Keep native wheel events in the same gesture even when trace capture delays input.
    await page.clock.pauseAt(new Date(Date.now() + 2000));
    await scrollToBottom(page, 45);
    await page.mouse.move(850, 845);
    await page.mouse.wheel(0, 120);
    await expect.poll(() => page.evaluate(() => {
        const root = document.scrollingElement;
        return root.scrollHeight - root.scrollTop - root.clientHeight;
    })).toBeLessThanOrEqual(4);
    for (let step = 0; step < 2; step++) {
        await page.clock.runFor(16);
        await page.mouse.wheel(0, 120);
    }
    await expect(preview).toBeHidden();
    await expect(current).toHaveAttribute('id', 'izoprotsessy-gazovye-zakony');

    const origin = await scrollToBottom(page);
    await page.clock.runFor(300); // A new wheel gesture, after the scroll that reached the bottom.
    await page.evaluate(() => {
        const scroll = window.scrollTo.bind(window);
        window.scrollTo = (...args) => {
            window.readerPullScrollBehavior = args[0]?.behavior;
            scroll(...args);
        };
    });
    await page.mouse.wheel(0, 120);
    await expect(preview).toBeVisible();
    const scrollRange = await page.evaluate(() => document.scrollingElement.scrollHeight);
    await page.clock.runFor(32);
    const firstFrame = await page.evaluate(() => scrollY);
    await page.clock.runFor(96);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(origin + 20);
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(firstFrame);
    expect(await page.evaluate(() => document.scrollingElement.scrollHeight)).toBe(scrollRange);
    expect(await page.evaluate(() => window.readerPullScrollBehavior)).toBe('instant');
    await expect(preview).toHaveText(nextTitle);
    await expect(current).toHaveAttribute('id', 'izoprotsessy-gazovye-zakony');
    await page.clock.runFor(1510);
    await expect(preview).toBeHidden();
    expect(await page.evaluate(() => window.scrollY)).toBeCloseTo(origin, 0);

    for (let step = 0; step < 4; step++) {
        await page.mouse.wheel(0, 120);
        await page.clock.runFor(32);
    }
    await expect(preview).toBeVisible();
    await expect(current).toHaveAttribute('id', 'izoprotsessy-gazovye-zakony');
    await page.evaluate(() => {
        window.addEventListener('wheel', event => {
            // Deliver the momentum tail in the same burst even when CI is recording a heavy page.
            const target = document.elementFromPoint(event.clientX, event.clientY);
            const tail = new WheelEvent('wheel', { deltaY: 24, bubbles: true, cancelable: true });
            window.readerConsumedMomentum = !target.dispatchEvent(tail);
        }, { once: true, passive: true });
    });
    await page.mouse.wheel(0, 120);
    await expect(current.locator('.topic-title')).toHaveText(nextTitle);
    expect(await page.evaluate(() => window.readerConsumedMomentum)).toBe(true);
    await page.clock.resume();
    await expect(page.locator('html')).not.toHaveAttribute('data-reader-turn');
});

test('a short tablet topic reveals its successor from the bottom margin with reduced motion', async ({ page }) => {
    await page.setViewportSize({ width: 820, height: 1180 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/physics-10.html');
    const preview = page.locator('.reader-pull-preview');
    const current = page.locator('article.exp-reader-current');
    await expect(current).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect.poll(() => page.evaluate(() => {
        const root = document.scrollingElement;
        return root.scrollHeight - root.clientHeight;
    })).toBeLessThanOrEqual(4);
    const origin = await scrollToBottom(page);
    const nextTitle = await page.locator('.exp-reader-footer-next strong').innerText();
    await page.clock.install();
    await page.clock.pauseAt(new Date(Date.now() + 2000));
    await page.mouse.move(410, 1130);
    await page.mouse.wheel(0, 65);
    await expect(preview).toHaveText(nextTitle);
    await page.clock.runFor(32);
    // Settings can finish loading during the pull and reapply the current reader mode.
    await page.evaluate(() => window.dispatchEvent(new Event('experimental-mode-changed')));
    await expect(preview.locator('strong')).toBeInViewport();
    await expect(preview.locator('strong')).toHaveCSS('transform', 'none');
    await expect(current).toHaveCSS('scale', 'none');
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(origin + 10);
    for (let step = 0; step < 4; step++) {
        await page.clock.runFor(16);
        await page.mouse.wheel(0, 80);
    }
    await expect(current.locator('.topic-title')).toHaveText(nextTitle);
});

test.describe('touch reader', () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
    test('the menu follows the finger both ways and settles from its last position', async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium', 'Uses native Chromium touch input.');
        await page.goto('/physics-10.html');
        const opener = page.locator('#expBottomNav [aria-controls="sidebar"]');
        const sheet = page.locator('#sidebar');
        await opener.tap();
        await expect(sheet).toHaveClass(/open/);
        await sheet.evaluate(el => Promise.all(el.getAnimations().map(anim => anim.finished.catch(() => {}))));
        const origin = (await sheet.boundingBox()).y;
        const client = await page.context().newCDPSession(page);
        const touch = (type, dy) => client.send('Input.dispatchTouchEvent', {
            type, touchPoints: dy == null ? [] : [{ x: 150, y: origin + 12 + dy }]
        });
        await touch('touchStart', 0);
        for (const dy of [28, 72, 9]) {
            await touch('touchMove', dy);
            await expect.poll(async () => Math.abs((await sheet.boundingBox()).y - origin - dy)).toBeLessThan(2);
        }
        await touch('touchCancel');
        await expect.poll(() => sheet.evaluate(el => el.style.translate)).toBe('');
        await expect(sheet).toHaveClass(/open/);
        expect(Math.abs((await sheet.boundingBox()).y - origin)).toBeLessThan(2);
        await touch('touchStart', 0);
        await touch('touchMove', 80);
        await touch('touchEnd');
        await expect(sheet).toHaveJSProperty('inert', true);
        await expect(opener).toBeFocused();
        await opener.tap();
        await expect(sheet).toHaveJSProperty('inert', false);
        await expect(page.locator('.sidebar-overlay')).toHaveCSS('opacity', '1');
    });

    for (const quietBlocks of [false, true]) {
        const style = quietBlocks ? 'experimental' : 'standard';
        test(`a fresh upward pull at the bottom advances exactly once in the ${style} reading style`, async ({ page, browserName }) => {
            test.skip(browserName !== 'chromium', 'Native touch input below uses the Chromium debugging protocol');
            // Both layouts need room for a scroll that starts above the bottom.
            await page.setViewportSize({ width: 390, height: 640 });
            await page.goto('/physics-10.html');
            await page.waitForFunction(() => window.AlmanionSettings?.ready);
            if (quietBlocks) {
                await page.evaluate(() => window.AlmanionSettings.update({ quietBlocks: true }));
                await expect(page.locator('body')).toHaveAttribute('data-quiet-blocks', '');
            }
            await page.evaluate(() => document.fonts.ready);
            const current = page.locator('article.exp-reader-current');
            const ids = await page.locator('.main-content .content-section > .topic[id]').evaluateAll(nodes => nodes.map(n => n.id));
            const client = await page.context().newCDPSession(page);
            async function start() {
                const point = await page.evaluate(() => {
                    for (let y = innerHeight - 100; y > 180; y -= 12) {
                        for (const x of [40, 120, innerWidth / 2]) {
                            const el = document.elementFromPoint(x, y);
                            if (el?.closest('.main-content') && !el.closest('a,button,input,textarea,select,label,img,table,pre,code,.katex-display')) return { x, y };
                        }
                    }
                    throw Error('There is no reading area for the touch');
                });
                await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
                return {
                    move: dy => client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: point.x, y: point.y - dy }] }),
                    end: () => client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }),
                    cancel: () => client.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
                };
            }
            async function pull(distance) {
                const drag = await start();
                for (let i = 1; i <= 6; i++) await drag.move(distance * i / 6);
                await drag.end();
            }
            const preview = page.locator('.reader-pull-preview');
            const title = preview.locator('strong');
            await expect(current).toHaveAttribute('id', ids[0]);
            expect(await scrollToBottom(page, 65)).toBeGreaterThan(0);
            await pull(285);
            await expect(current).toHaveAttribute('id', ids[0]);
            const origin = await scrollToBottom(page);
            const partial = await start();
            await partial.move(45);
            await expect(title).toHaveText(await page.locator('.exp-reader-footer-next strong').innerText());
            const small = await title.boundingBox();
            await partial.move(150);
            await expect.poll(async () => (await title.boundingBox()).width).toBeGreaterThan(small.width);
            expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(origin + 30);
            await expect(current).toHaveAttribute('id', ids[0]);
            await partial.cancel();
            await expect(preview).toBeHidden();
            expect(Math.abs(await page.evaluate(() => window.scrollY) - origin)).toBeLessThan(3);

            const full = await start();
            await full.move(48);
            await full.move(110);
            await full.move(240);
            await expect(current).toHaveAttribute('id', ids[0]);
            await full.move(255);
            await expect(current).toHaveAttribute('id', ids[1]);
            await full.move(315);
            await full.end();
            await expect(current).toHaveAttribute('id', ids[1]);
            await page.evaluate(last => window.experimentalReader.goToId(last), ids.at(-1));
            await scrollToBottom(page);
            await pull(280);
            await expect(preview).toBeHidden();
            await expect(current).toHaveAttribute('id', ids.at(-1));
        });
    }
});
