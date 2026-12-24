'use strict';
const { test, expect } = require('@playwright/test');
const M = require('../physics-forecast-core');
const { placeOrder, chooseOutcome, mockClass } = require('./helpers/forecast-class.cjs');
test.use({ serviceWorkers: 'block' });

test.describe('event feed', () => {
    const question = 'Какая команда выиграет финал школьного турнира после всех дополнительных раундов?';
    const names = ['Сборная северного учебного корпуса', 'Сборная южного учебного корпуса',
        'Объединённая команда выпускников', 'Гости из соседнего учебного корпуса'];
    async function openFeed(page, firstVisit = false) {
        await page.clock.install({ time:new Date('2026-12-14T08:22:05Z') });
        await mockClass(page, 'classmate', firstVisit);
        await page.goto('/forecast.html?view=events');
        await expect(page.locator('#feedCards a')).toHaveText(M.physics.question);
        const keys = await page.evaluate(async ({ question, names }) => {
            const m = window.PhysicsForecast, at = Date.now(), day = m.dayKey(at);
            const open = (question, time, extra) => forecastFixtureAppend({
                kind:'open', question, at:at - 3600000, endAt:m.deadline(day, time), eventEnd:m.endOfDay(day), ...extra
            });
            const match = await open(question, '14:30', {
                criteria:'Итог по протоколу.', answers:Object.fromEntries(m.SIDE_IDS.map((side, i) => [side, names[i]]))
            });
            const snow = await open('Выпадет ли снег к последнему уроку?', '11:24');
            const school = await open('Начнётся ли концерт вовремя?', '16:00');
            const cancelled = await open('Состоится ли экскурсия?', '16:30');
            await forecastFixtureAppend({ day:school, kind:'lock' });
            await forecastFixtureAppend({ day:school, kind:'no', resultNote:'Начали на пять минут позже.' });
            await forecastFixtureAppend({ day:cancelled, kind:'void' });
            const buy = (day, actor, qty, side, limit = 99) => forecastFixtureAppend({
                kind:'order', action:'buy', mode:limit === 99 ? 'market' : 'limit', day, actor, qty, side, limit
            });
            await buy(match, 'classmate', 4, 'no');
            await buy(match, 'peer', 23, 'fourth');
            await buy(snow, 'classmate', 10, 'yes', 35);
            await buy(day, 'peer', 40, 'yes');
            return { match, snow, school, day };
        }, { question, names });
        await page.goto('/forecast.html');
        await expect(page.locator('#eventFeed')).toBeVisible();
        return keys;
    }

    for (const width of [320, 390, 1280]) test('focus keeps the draft separate from chart and trade filters at ' + width, async ({ page }) => {
        await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
        const { match } = await openFeed(page);
        const el = selector => page.locator(selector);
        const jump = id => el('#forecastJumps a[href="#' + id + '"]').click();
        if (width < 760) {
            await expect(el('#feedFilters')).toBeHidden();
            await el('#feedFilterToggle').click();
            await el('#feedSort').selectOption('closing');
            await el('#feedFilterToggle').click();
            await expect(el('#feedClearFilters')).toContainText('Скоро закроются');
            await el('#feedClearFilters').click();
            await expect(el('#feedSort')).toHaveValue('popular');
        }
        await el('#feedCards [data-event="' + match + '"] a').click();
        await chooseOutcome(page, 'no');
        await expect(el('#marketChart')).toHaveAttribute('data-side', 'no');
        await expect(el('#bookSide')).toHaveValue('no');
        await el('#buyUnit').selectOption('shares');
        await el('#quantity').fill('1');
        await expect(el('#fewerShares')).toBeDisabled();
        await el('#moreShares').click();
        await expect(el('#quantity')).toHaveValue('2');
        await expect(el('#tradeImpact .impact-warning')).toBeVisible();
        await expect(el('#tradeImpact table')).toBeHidden();
        await el('#tradeImpact summary').click();
        await expect(el('#tradeImpact table')).toBeVisible();
        if (width < 760) {
            await expect(el('#submitSummary')).toHaveText('2 доли · −0,56 оч.');
            await expect(el('#submitSummary')).toBeInViewport({ ratio:1 });
            await el('#ticketChart').click();
        } else await jump('marketChart');
        await expect(el('#chartTitle')).toBeInViewport();
        await el('[data-range="hour"]').click();
        await el('button[data-metric="price"]').click();
        await el('#chartSideSelect').selectOption('fourth');
        await expect(el('#tradeForm [name=side]')).toHaveValue('no');
        await jump('marketTape');
        await expect(el('#marketTapeTitle')).toBeInViewport();
        await expect(el('#forecastJumps [href="#marketTape"]')).toHaveAttribute('aria-current','location');
        await expect(el('#tapeSummary')).toHaveText('Показано 3 из 4');
        await el('#tapeSide').selectOption('no');
        await expect(el('#marketTapeList li')).toHaveCount(1);
        await expect(el('#marketTapeList strong')).toHaveText(names[1]);
        await el('#tapeSide').selectOption('third');
        await expect(el('#marketTapeEmpty')).toHaveText('По этому исходу пока нет сделок.');
        await page.evaluate(day => forecastFixtureAppend({ day, kind:'order', action:'buy',
            mode:'market', actor:'peer', side:'third', qty:2, limit:99 }), match);
        await expect(el('#marketTapeList strong')).toHaveText(names[2]);
        await expect(el('#chartSideSelect')).toHaveValue('fourth');
        await jump('marketChart');
        await el('#chartSideSelect').selectOption('no');
        await el('#chartTrade').click();
        await expect(el('#quantity')).toHaveValue('2');
        await expect(el('#ticketOutcome')).toHaveText(names[1]);
        await el('#fewerShares').click();
        await expect(el('#quantity')).toHaveValue('1');
        await expect(el('#tradeImpact table')).toBeVisible();
        await expect(el('[data-range="hour"]')).toHaveAttribute('aria-pressed','true');
        await expect(el('button[data-metric="price"]')).toHaveAttribute('aria-pressed','true');
        if (width < 760) await el('#closeTradeSheet').click();
        await jump('marketTape');
        await page.reload();
        await expect(el('#marketTapeTitle')).toBeInViewport();
        await expect(el('#tapeSide')).toHaveValue('all');
        await expect(el('#walletCash')).toHaveText('95,46 оч.');
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });

    for (const width of [320, 390, 1280]) test('market overview links a fill to its chart and returns to the filtered feed at ' + width, async ({ page }) => {
        await page.setViewportSize({ width, height:width === 320 ? 568 : 844 });
        const { match } = await openFeed(page);
        const el = selector => page.locator(selector);
        const card = el('#feedCards [data-event="' + match + '"] a');
        const tab = id => el('.overview-switch [aria-controls="' + id + '"]');
        if (width < 760) await el('#feedFilterToggle').click();
        await el('#feedCategory').selectOption('sport');
        await el('#feedSort').selectOption('closing');
        await card.click();
        await chooseOutcome(page, 'no');
        await el('#budget').fill('0,56');
        if (width < 760) await el('#closeTradeSheet').click();
        await el('#openOverview').click();
        await expect(el('#overviewQuestion')).toHaveText(question);
        await expect(el('#overviewCount')).toHaveText('4');
        await expect(el('#marketOverview #marketChart')).toBeVisible();
        if (width >= 960) await expect(el('#marketTape')).toBeVisible();
        else await expect(el('#marketTape')).toBeHidden();
        await el('[data-range="hour"]').click();
        await el('#chartExpand').click();
        await expect(el('#chartDialog')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(el('#marketOverview #chartExpand')).toBeFocused();
        await tab('marketTape').click();
        await expect(el('#marketTapeList li')).toHaveCount(4);
        await expect(el('#marketTapeMore')).toBeHidden();
        await el('#tapeSide').selectOption('fourth');
        await expect(el('#marketTapeList li')).toHaveCount(3);
        await el('.forecast-tape-chart').nth(1).click();
        await expect(el('#chartCursor')).toHaveAttribute('aria-valuetext', /Гости из соседнего учебного корпуса.*0,30 оч/);
        await expect(el('#probChart')).toBeInViewport();
        await expect(el('#chartSideSelect')).toHaveValue('fourth');
        await expect(el('#tradeForm [name=side]')).toHaveValue('no');
        await expect(el('#budget')).toHaveValue('0,56');
        await tab('publicOrders').click();
        await expect(el('#marketOverview #publicOrders')).toBeVisible();
        await expect(el('#bookSide')).toHaveValue('no');
        expect(await el('#marketOverview').evaluate(box => box.scrollWidth <= box.clientWidth + 1)).toBe(true);
        await el('#bookTrade').click();
        await expect(el('#marketOverview')).toBeHidden();
        await expect(el('#budget')).toHaveValue('0,56');
        if (width < 760) await el('#closeTradeSheet').click();
        await el('#openOverview').click();
        await expect(el('#marketOverview #publicOrders')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(el('#openOverview')).toBeFocused();
        await expect(el('#roundBody #marketChart')).toHaveCount(1);
        await expect(el('#tapeSide')).toHaveValue('fourth');
        await expect(el('[data-range="hour"]')).toHaveAttribute('aria-pressed','true');
        await page.reload();
        await el('#openOverview').click();
        await tab('marketTape').click();
        await el('#marketOverview [data-return-feed]').click();
        await expect(card).toBeFocused();
        await expect(el('#feedCategory')).toHaveValue('sport');
        await expect(el('#feedSort')).toHaveValue('closing');
        await expect(el('#feedFilters')).toBeVisible();
        await expect(el('#marketOverview')).toBeHidden();
    });

    test('market overview follows the closing bell and restores the tape after inspecting a trade', async ({ page }) => {
        await page.setViewportSize({ width:390, height:844 });
        const { match } = await openFeed(page);
        await page.locator('#feedCards [data-event="' + match + '"] a').click();
        await page.locator('#forecastJumps [href="#marketTape"]').click();
        const inspect = page.locator('.forecast-tape-chart').first();
        await inspect.click();
        await expect(page.locator('#marketOverview #chartState')).toHaveText('История');
        await page.locator('#closeOverview').click();
        await expect(inspect).toBeFocused();
        await expect(inspect).toBeInViewport();
        await inspect.click();
        const prices = page.locator('.overview-switch [aria-controls="publicOrders"]');
        await prices.click();
        await page.evaluate(day => forecastFixtureAppend({ day, kind:'lock' }), match);
        await expect(prices).toBeHidden();
        await expect(page.locator('#marketOverview #marketTape')).toBeVisible();
        await expect(page.locator('#bookTrade')).toBeHidden();
        await page.locator('#closeOverview').click();
        await expect(page.locator('#returnFeed')).toBeInViewport();
        await page.locator('#returnFeed').click();
        await expect(page.locator('#feedCards [data-event="' + match + '"] a')).toBeFocused();
    });

    for (const width of [320, 390, 1280]) test('search finds outcomes, survives return and clears on account change at ' + width, async ({page}) => {
        await page.setViewportSize({width,height:800});
        const {match, snow} = await openFeed(page);
        const search = page.locator('#feedSearch'), picker = page.locator('#pickerSearch');
        const cards = page.locator('#feedCards a');
        await page.locator('#feedSearchToggle').click();
        await expect(search).toBeFocused();
        await search.fill('  СЕВЕРНОГО   финал  ');
        await expect(cards).toHaveText(question);
        await expect(page.locator('#feedMatches')).toHaveText('1');
        await expect(page).not.toHaveURL(/СЕВЕР|%D0%A1/i);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        await search.press('Enter');
        await expect(page.locator('#lessonQuestion')).toHaveText(question);
        await page.locator('#eventPicker').click();
        await expect(page.locator('#forecastEventList [aria-current]')).toBeFocused();
        const dialog = page.locator('#forecastEvents');
        await dialog.evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)));
        const before = await dialog.boundingBox();
        await picker.fill('северного');
        await expect(page.locator('#forecastEventList button')).toContainText('Сборная северного учебного корпуса');
        await picker.fill('ничего нет');
        if (width < 760) {
            expect((await dialog.boundingBox()).y).toBeCloseTo(before.y);
            await page.evaluate(() => {
                Object.defineProperty(visualViewport, 'height', {configurable:true, value:300});
                visualViewport.dispatchEvent(new Event('resize'));
            });
            const rect = await dialog.boundingBox();
            expect(rect.y + rect.height).toBeLessThanOrEqual(301);
            expect(rect.y).toBeGreaterThanOrEqual(0);
            await page.evaluate(() => {
                delete visualViewport.height;
                visualViewport.dispatchEvent(new Event('resize'));
            });
        }
        await expect(page.locator('#forecastEventList')).toContainText('Совпадений нет');
        await picker.press('Escape');
        await expect(picker).toHaveValue('');
        await picker.fill('снег');
        await expect(page.locator('#forecastEventList button')).toHaveAttribute('data-event-id',snow);
        await picker.press('ArrowDown');
        await expect(page.locator('#forecastEventList button')).toBeFocused();
        await page.keyboard.press('ArrowUp');
        await expect(picker).toBeFocused();
        await picker.press('Enter');
        await expect(page.locator('#lessonQuestion')).toContainText('снег');
        await page.locator('#openFeed').click();
        await expect(search).toHaveValue('  СЕВЕРНОГО   финал  ');
        await expect(page.locator('#feedCards [data-event="'+match+'"] a')).toBeFocused();
        await page.locator('#feedSearchClear').click();
        await expect(cards).toHaveCount(3);
        await search.fill('14.12');
        await expect(cards).toHaveCount(3);
        await page.evaluate(() => changeForecastAccount({uid:'another'}));
        await expect(search).toBeHidden();
        await expect(search).toHaveValue('');
        await expect(picker).toHaveValue('');
        await expect(page.locator('#feedSearchToggle')).toHaveAttribute('aria-expanded','false');
    });

    test('empty search results retain the query when broadening a category or switching to results', async ({page}) => {
        await openFeed(page);
        const category = page.locator('#feedCategory'), search = page.locator('#feedSearch');
        await category.selectOption('weather');
        await page.locator('#feedSearchToggle').click();
        await search.fill('финал');
        await expect(page.locator('#feedReset')).toHaveText('Искать во всех темах');
        await page.locator('#feedReset').click();
        await expect(category).toHaveValue('all');
        await expect(page.locator('#feedCards a')).toHaveText(question);
        await search.fill('начнется концерт');
        await expect(page.locator('#feedReset')).toHaveText('Посмотреть итоги');
        await page.locator('#feedReset').click();
        await expect(search).toHaveValue('начнется концерт');
        await expect(page.locator('#feedCards a')).toContainText('концерт');
        await search.fill('нет совпадений');
        await page.locator('#feedReset').click();
        await expect(search).toHaveValue('');
        await expect(search).toBeFocused();
        await search.press('Escape');
        await expect(page.locator('#feedSearchToggle')).toBeFocused();
        await expect(search).toBeHidden();
    });

    for (const width of [320,390,1280]) test('refresh resumes the latest search in this history entry at ' + width, async ({page}) => {
        await page.setViewportSize({width,height:width === 320 ? 568 : 844});
        const {match} = await openFeed(page);
        const search = page.locator('#feedSearch'), category = page.locator('#feedCategory');
        await page.locator('#feedSearchToggle').click();
        await search.fill('финал');
        await search.press('Enter');
        await page.locator('#openFeed').click();
        await expect(page.locator('#feedCards [data-event="'+match+'"] a')).toBeFocused();
        await search.fill('снег');
        if (width < 760) await page.locator('#feedFilterToggle').click();
        await category.selectOption('weather');
        await page.locator('#feedSort').selectOption('closing');
        await page.reload();
        await expect(search).toHaveValue('снег');
        await expect(search).not.toBeFocused();
        await expect(category).toBeVisible();
        await expect(category).toHaveValue('weather');
        await expect(page.locator('#feedSort')).toHaveValue('closing');
        await expect(page.locator('#feedCards a')).toContainText('снег');
        await search.fill('концерт');
        await expect(page.locator('#feedReset')).toHaveText('Посмотреть итоги');
        await page.locator('#feedReset').click();
        await expect(page.locator('#feedCards a')).toContainText('концерт');
        await expect(category).toHaveValue('all');
        await page.reload();
        await expect(page.locator('[data-view="finished"]')).toHaveAttribute('aria-pressed','true');
        await expect(search).toHaveValue('концерт');
        expect(new URL(page.url()).search).toBe('');
        await page.evaluate(() => changeForecastAccount({uid:'another'}));
        await expect(search).toBeHidden();
        await expect(search).toHaveValue('');
        await page.goto('/forecast.html?view=events');
        await expect(page.locator('#feedCards > li')).toHaveCount(3);
        await expect(search).toBeHidden();
    });

    test('refresh preserves the reading position on a later page of the feed', async ({page}) => {
        await page.setViewportSize({width:390,height:720});
        await openFeed(page);
        await page.evaluate(async () => {
            const m = PhysicsForecast, endAt = m.endOfDay(m.dayKey(Date.now()));
            for (let i=0; i<31; i++) await forecastFixtureAppend({kind:'open', endAt, eventEnd:endAt, question:'Вопрос ' + i + '?'});
        });
        await page.locator('#feedMore').click();
        const card = page.locator('#feedCards > li').nth(26);
        await card.evaluate(el => el.scrollIntoView({block:'center',behavior:'instant'}));
        const top = (await card.boundingBox()).y;
        const id = await card.getAttribute('data-event');
        await page.reload();
        await expect(card).toHaveAttribute('data-event',id);
        await expect.poll(async () => Math.abs((await card.boundingBox()).y-top)).toBeLessThan(4);
        await expect(card.locator('a')).not.toBeFocused();
    });

    test('a new quote does not move unrelated card elements or steal search focus', async ({page}) => {
        const {match} = await openFeed(page);
        await page.locator('#feedSearchToggle').click();
        const removed = await page.evaluate(async day => {
            const list = document.getElementById('feedCards'), removed = [];
            const observer = new MutationObserver(changes => {
                for (const change of changes) for (const child of change.removedNodes) removed.push(child.dataset.event);
            });
            observer.observe(list,{childList:true});
            await forecastFixtureAppend({day, kind:'order', action:'buy', mode:'market', actor:'peer', side:'yes', qty:5, limit:99});
            await Promise.resolve();
            observer.disconnect();
            return removed;
        },match);
        expect(removed).toEqual([match]);
        await expect(page.locator('#feedSearch')).toBeFocused();
    });

    test('a live popularity change keeps the visible card at the same reading position', async ({page}) => {
        await page.setViewportSize({width:390,height:760});
        const { day } = await openFeed(page);
        await expect(page.locator('#feedCards [data-event="'+day+'"] time')).toHaveText('До полуночи мск');
        await page.evaluate(async () => {
            const m = PhysicsForecast, at = Date.now(), endAt = m.endOfDay(m.dayKey(at));
            for (let i=0; i<14; i++) await forecastFixtureAppend({kind:'open', endAt, eventEnd:endAt, at, question:'Вопрос ' + i + '?'});
        });
        const cards = page.locator('#feedCards > li');
        const later = await cards.last().getAttribute('data-event');
        const key = await cards.nth(7).getAttribute('data-event');
        const reading = page.locator('#feedCards [data-event="'+key+'"]');
        await reading.evaluate(row => window.scrollBy({top:row.getBoundingClientRect().top -
            document.getElementById('portfolio').getBoundingClientRect().bottom + 8,behavior:'instant'}));
        const top = (await reading.boundingBox()).y;
        await page.evaluate(day => forecastFixtureAppend({ day, kind:'order', action:'buy',
            mode:'market', actor:'peer', side:'yes', qty:2, limit:99 }), later);
        await expect(cards.nth(8)).toHaveAttribute('data-event',key);
        await expect.poll(async () => Math.abs((await reading.boundingBox()).y - top)).toBeLessThan(3);
    });

    test('one Back restores the same card after loading more and a live reorder', async ({ page }) => {
        await page.setViewportSize({ width:390, height:844 });
        await openFeed(page);
        await page.evaluate(async () => {
            const m = PhysicsForecast, at = Date.now(), endAt = m.endOfDay(m.dayKey(at));
            const create = i => forecastFixtureAppend({ kind:'open', endAt, eventEnd:endAt, at, question:'Вопрос ' + i + '?' });
            for (let i = 0; i < 31; i++) await create(i);
        });
        await page.locator('#feedMore').click();
        const id = await page.locator('#feedCards > li').last().getAttribute('data-event');
        const card = page.locator('#feedCards > li').nth(25);
        const key = await card.getAttribute('data-event');
        const target = page.locator('#feedCards [data-event="' + key + '"]');
        await target.evaluate(item => item.scrollIntoView({ block:'center', behavior:'instant' }));
        const top = (await target.boundingBox()).y;
        await target.locator('a').click();
        await page.evaluate(day => forecastFixtureAppend({ day, kind:'order', action:'buy',
            mode:'market', actor:'peer', side:'yes', qty:2, limit:99 }), id);
        for (const hash of ['marketChart','marketTape','publicOrders']) {
            await page.locator('#forecastJumps a[href="#' + hash + '"]').click();
        }
        await expect(page.locator('#returnFeed')).toBeInViewport();
        await page.goBack();
        await expect(target.locator('a')).toBeFocused();
        await expect(page.locator('#feedCards > li')).toHaveCount(34);
        await expect(page.locator('#feedCards > li').nth(26)).toHaveAttribute('data-event', key);
        await expect.poll(async () => Math.abs((await target.boundingBox()).y - top)).toBeLessThan(3);
    });

    test('sorts live assessments, distinguishes waiting, results and cancellations, and releases reserves', async ({ page }) => {
        const { day, match, snow, school } = await openFeed(page);
        const cards = page.locator('#feedCards > li'), first = cards.first(), sort = page.locator('#feedSort');
        await expect(cards).toHaveCount(3);
        await expect(first).toHaveAttribute('data-event', match);
        await expect(first.locator('.forecast-people')).toHaveText('2 участника');
        await expect(first.locator('time')).toHaveText('До 14:30 мск');
        await expect(first.locator('.forecast-card-outcomes svg path')).toHaveCount(4);
        await expect(first.locator('.forecast-card-probability').last()).toContainText('33%');
        await expect(page.locator('#walletHeld')).toHaveText('3,5 оч.');
        await sort.selectOption('change');
        await expect(first).toHaveAttribute('data-event', day);
        await expect(first.locator('.forecast-card-probability').first()).toContainText('+15 п.п.');
        await sort.selectOption('closing');
        await expect(first).toHaveAttribute('data-event', snow);
        await expect(first.locator('.forecast-category')).toHaveText('Погода');
        await page.locator('[data-view="mine"]').click();
        await expect(cards).toHaveCount(2);
        await page.clock.fastForward(120000);
        await expect(cards).toHaveCount(1);
        await expect(page.locator('#walletHeld')).toHaveText('0 оч.');
        await page.locator('[data-view="active"]').click();
        await expect(cards.last().locator('time')).toHaveText('Ждём итог');
        await page.locator('[data-view="finished"]').click();
        await expect(cards).toHaveCount(2);
        await expect(cards.filter({ hasText:'экскурсия' }).locator('time')).toContainText('Отменён');
        const result = page.locator('#feedCards [data-event="' + school + '"]');
        await expect(result.locator('.is-winner')).toContainText('Итог · Нет');
        await result.locator('a').click();
        await expect(page.locator('#eventResultNote')).toHaveText('Начали на пять минут позже.');
        await expect(page.locator('#outcomesAsk')).toBeHidden();
        await expect(page.locator('#outcomeList button')).toHaveCount(0);
        await page.goBack();
        await expect(page.locator('[data-view="finished"]')).toHaveAttribute('aria-pressed', 'true');
        await expect(result.locator('a')).toBeFocused();
    });

    test('the 24-hour change uses the latest observation at the boundary, including in a long list', async ({ page }) => {
        await page.clock.install({ time:new Date('2026-12-14T08:22:05Z') });
        await mockClass(page);
        await page.goto('/forecast.html?view=events');
        const id = await page.evaluate(async () => {
            const m = PhysicsForecast, at = Date.now(), endAt = m.endOfDay(m.dayKey(at));
            const open = { kind:'open', endAt, eventEnd:endAt, at:at - 2 * m.DAY };
            const day = await forecastFixtureAppend({ ...open, question:'Сколько снега выпадет к обеду?' });
            for (const [time, qty] of [[at - m.DAY - 5000,10], [at - m.DAY,25], [at - 600000,1]]) {
                await forecastFixtureAppend({ day, kind:'order', action:'buy', mode:'market', side:'yes', limit:99, qty, actor:'peer', at:time });
            }
            for (let i = 0; i < 24; i++) await forecastFixtureAppend({ ...open, question:'Вопрос ' + i + '?' });
            return day;
        });
        await page.locator('#feedSort').selectOption('change');
        const cards = page.locator('#feedCards > li');
        await expect(cards).toHaveCount(24);
        await expect(cards.first()).toHaveAttribute('data-event', id);
        await expect(cards.first().locator('.forecast-card-probability').first()).toContainText('+10 п.п.');
        await page.locator('#feedMore').click();
        await expect(cards).toHaveCount(26);
        await expect(cards.nth(24).locator('a')).toBeFocused();
        await page.locator('#feedCategory').selectOption('weather');
        await expect(cards).toHaveCount(1);
        await expect(page.locator('#feedMore')).toBeHidden();
    });

    test('the complementary side of my own order is never advertised as a price I can buy at', async ({ page }) => {
        await mockClass(page);
        await page.goto('/forecast.html');
        await expect(page.locator('#outcomeList button')).toHaveCount(2);
        const ask = page.locator('#outcomeList [data-outcome="yes"] .forecast-outcome-ask');
        await expect(ask).toHaveText('0,51 оч.');
        const order = await page.evaluate(() => forecastFixtureAppend({
            kind:'order', actor:'classmate', action:'buy', mode:'limit', limit:50, qty:2, side:'no'
        }));
        await expect(ask).toHaveText('Твоя заявка');
        await expect(page.locator('#ticketBuyPrice')).toHaveText('Твоя заявка');
        await expect(page.locator('#placeOrder')).toBeDisabled();
        await page.evaluate(target => forecastFixtureAppend({ kind:'cancel', actor:'classmate', target }), order);
        await expect(ask).toHaveText('0,51 оч.');
        await expect(page.locator('#ticketBuyPrice')).toContainText('0,51 оч.');
    });

    test('favorites survive a reload, stay private between users and preserve the selected view and topic', async ({ page }) => {
        const { match } = await openFeed(page);
        const card = page.locator('#feedCards [data-event="' + match + '"]');
        const star = card.locator('button'), category = page.locator('#feedCategory');
        await star.click();
        await expect(star).toBeFocused();
        await expect(star).toHaveAttribute('aria-pressed', 'true');
        await page.reload();
        await page.locator('[data-view="saved"]').click();
        await expect(page.locator('#feedCards a')).toHaveText(question);
        await category.selectOption('other');
        await expect(page.locator('#feedEmptyTitle')).toHaveText('В этой теме событий нет');
        await page.locator('#feedReset').click();
        await category.selectOption('sport');
        await card.locator('a').press('Enter');
        await expect(page).toHaveURL(new RegExp('forecast\\.html\\?event=' + match + '$'));
        await expect(page.locator('#favoriteEvent')).toHaveAttribute('aria-pressed', 'true');
        await page.locator('#openFeed').click();
        await expect(category).toHaveValue('sport');
        await expect(card.locator('a')).toBeFocused();
        await page.evaluate(() => changeForecastAccount({ uid:'other' }));
        await expect(category).toHaveValue('all');
        await expect(star).toHaveAttribute('aria-pressed', 'false');
        await page.locator('[data-view="saved"]').click();
        await expect(page.locator('#feedEmptyTitle')).toHaveText('Избранное пока пусто');
        await page.evaluate(() => changeForecastAccount({ uid:'classmate' }));
        await expect(star).toHaveAttribute('aria-pressed', 'true');
        await page.locator('[data-view="saved"]').click();
        await star.click();
        await expect(page.locator('#feedReset')).toBeFocused();
        await page.evaluate(() => changeForecastAccount(null));
        await expect(page.locator('#feedCards > li')).toHaveCount(0);
        await expect(page.locator('#portfolio')).toBeHidden();
    });

    test('the feed offers a first-time tour on opening a market and restores an explicit list with one open event', async ({ page }) => {
        const { day, match, snow } = await openFeed(page, true);
        await expect(page.locator('#marketGuide')).toBeHidden();
        await page.locator('#feedCards a').first().click();
        await expect(page.locator('#marketGuide')).toBeVisible();
        await page.locator('#dismissMarketGuide').click();
        await page.evaluate(async ids => {
            for (const day of ids) await forecastFixtureAppend({ day, kind:'void' });
        }, [snow, day]);
        await page.goto('/forecast.html');
        await expect(page.locator('#lessonQuestion')).toHaveText(question);
        await page.locator('#openFeed').click();
        await page.reload();
        await expect(page.locator('#feedCards > li')).toHaveCount(1);
        await page.goto('/physics-forecast.html?view=events#portfolio');
        await expect(page.locator('#portfolio')).toHaveJSProperty('open', true);
        await page.locator('#walletOtherList [data-wallet-event="' + match + '"]').click();
        await expect(page.locator('#lessonQuestion')).toHaveText(question);
        await expect(page.locator('#portfolio')).toHaveJSProperty('open', false);
        await expect(page).toHaveURL(new RegExp('forecast\\.html\\?event=' + match + '$'));
    });

    test.describe('touch', () => {
        test.use({ isMobile:true, hasTouch:true });
        test('larger type keeps the wallet, filters and prices readable at 320px', async ({ page }) => {
            await page.setViewportSize({ width:320, height:568 });
            await openFeed(page);
            await page.evaluate(() => document.documentElement.style.setProperty('font-size', '150%', 'important'));
            await page.evaluate(() => document.fonts.ready);
            const walletFits = () => page.locator('#walletToggle').evaluate(el => {
                const items = [...el.children].map(node => node.getBoundingClientRect());
                return items.every((rect, i) => !i || rect.left >= items[i - 1].right) &&
                    [...el.children].every(node => node.scrollWidth <= node.clientWidth + 1);
            });
            expect(await walletFits()).toBe(true);
            await page.locator('#feedFilterToggle').tap();
            await expect(page.locator('#feedSort')).toBeVisible();
            await page.locator('#feedCards a').first().tap();
            await expect(page.locator('#outcomeList button')).toHaveCount(4);
            expect(await walletFits()).toBe(true);
            expect(await page.locator('#marketOutcomes').evaluate(el =>
                [...el.querySelectorAll('h2, button, .forecast-outcome-ask')].every(node => node.scrollWidth <= node.clientWidth + 1)
                && document.documentElement.scrollWidth <= innerWidth)).toBe(true);
            await chooseOutcome(page, 'no');
            await page.locator('#budget').fill('0,56');
            await page.locator('#placeOrder').tap();
            await expect(page.locator('#reviewSummary')).toHaveText('2 доли · −0,56 оч.');
            await expect(page.locator('#reviewSummary')).toBeInViewport({ ratio:1 });
            await expect(page.locator('#reviewConfirm')).toBeInViewport({ ratio:1 });
            expect(await page.locator('#tradeReview footer button:visible, .market-modes button').evaluateAll(buttons =>
                buttons.every(button => button.scrollWidth <= button.clientWidth + 1))).toBe(true);
        });

        for (const width of [320, 390]) test('opens a four-outcome market, buys and sells from the feed at ' + width + 'px', async ({ page }) => {
            await page.setViewportSize({ width, height:width === 320 ? 568 : 844 });
            const { match } = await openFeed(page);
            await expect(page.locator('#portfolio')).toBeVisible();
            await expect(page.locator('#roundBody')).toBeHidden();
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
            await page.locator('#feedFilterToggle').tap();
            await page.locator('#feedCategory').selectOption('sport');
            await page.locator('#feedFilterToggle').tap();
            await expect(page.locator('#feedClearFilters')).toContainText('Спорт');
            const row = await page.locator('#feedCards .forecast-card-label').first().boundingBox();
            await page.touchscreen.tap(row.x + row.width / 2, row.y + row.height / 2);
            const rows = page.locator('#outcomeList button'), holding = rows.nth(1).locator('.forecast-outcome-position');
            await expect(rows).toHaveCount(4);
            await expect(rows.locator('.forecast-outcome-name')).toHaveText(names);
            await expect(holding).toHaveText('У тебя 4 доли');
            await expect(rows.nth(1).locator('.forecast-outcome-value')).toHaveText('22,3%');
            await expect(rows.nth(1).locator('.forecast-outcome-ask')).toHaveText('0,26 оч.');
            await expect(rows.last().locator('.forecast-outcome-ask')).toHaveText('0,37 оч.');
            await page.evaluate(() => document.fonts.ready);
            expect(await rows.evaluateAll(items => items.every(item => {
                const rect = item.getBoundingClientRect();
                return rect.height >= 44 && rect.bottom <= document.querySelector('#forecastJumps').getBoundingClientRect().top &&
                    rect.left >= 0 && rect.right <= innerWidth && item.scrollWidth <= item.clientWidth + 1;
            }))).toBe(true);
            await rows.nth(1).tap();
            await expect(page.locator('#ticketBuyPrice')).toContainText('0,26 оч.');
            // Only one share remains at 0.26. The next one costs 0.30.
            await page.locator('#budget').fill('0,56');
            await expect(page.locator('#quotePreview')).toContainText('2 доли');
            await expect(page.locator('#quotePreview')).toContainText('0,56 оч.');
            await placeOrder(page);
            await page.reload();
            await expect(holding).toHaveText('У тебя 6 долей');
            await page.locator('#openFeed').tap();
            await page.locator('#walletToggle').tap();
            await page.locator('[data-market="' + match + '"][data-sell="no"]').tap();
            await expect(page.locator('#ticketOutcome')).toHaveText(names[1]);
            await page.locator('#quantity').fill('2');
            await expect(page.locator('#quotePreview')).toContainText('0,48 оч.');
            await placeOrder(page);
            await page.reload();
            await expect(holding).toHaveText('У тебя 4 доли');
            await expect(page.locator('#walletCash')).toHaveText('95,38 оч.');
            await expect(page.locator('#walletHeld')).toHaveText('3,5 оч.');
            await expect(page.locator('#tradeHistory .forecast-row')).toHaveCount(4);
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        });
    });
});
