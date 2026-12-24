'use strict';
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test, expect } = require('@playwright/test');
const M = require('../physics-forecast-core');
const { mockClass, chooseOutcome } = require('./helpers/forecast-class.cjs');
test.use({ serviceWorkers:'block' });

const question = 'Какая команда пройдёт в следующий раунд школьного турнира после завершения всех дополнительных матчей?';
const answers = ['Сборная северного учебного корпуса', 'Сборная южного учебного корпуса',
    'Объединённая команда выпускников', 'Гости из соседнего учебного корпуса'];
const criteria = 'Учитываем официальный протокол последнего матча.';
const draftKey = 'almanion:forecast:composer:v1';
const readDraft = page => page.evaluate(key => sessionStorage.getItem(key),draftKey);
const answerFields = page => page.locator('#answerEditor').getByRole('textbox');
const start = new Date('2026-12-14T08:22:05Z');
const sizes = [320,390,1280];
const size = width => ({width, height:width === 320 ? 568 : 844});

async function asAuthor(page) {
    await page.clock.install({time:start});
    await mockClass(page,'writer');
    await page.addInitScript(() => document.addEventListener('readystatechange', () => {
        if (document.readyState === 'interactive') {
            window.AlmanionAccount.database.ref('adminRoles/writer').update({forecastCreator:true});
        }
    }));
    await page.goto('/forecast.html?view=events');
    await page.locator('#forecastCreate').click();
}

for (const width of sizes) test('author draft recovers all fields after preview and reload at ' + width, async ({page}) => {
    await page.setViewportSize(size(width));
    await asAuthor(page);
    const form = page.locator('#createRound'), open = page.locator('#forecastCreate');
    const picker = page.locator('#eventTemplate'), title = page.locator('#eventQuestion');
    const fields = answerFields(page), submit = form.locator('[type=submit]');
    await expect(title).toBeInViewport({ratio:1});
    await title.fill(question);
    await page.locator('#newCriteria').fill(criteria);
    await page.locator('#addAnswer').click();
    await page.locator('#addAnswer').click();
    for (let i=0; i<3; i++) await fields.nth(i).fill(answers[i]);
    await form.locator('[data-offset="1"]').click();
    await page.locator('#newTime').fill('13:05');
    await picker.selectOption('Итог матча');
    await page.reload();
    await expect(page.locator('#forecastCreatorDialog')).toBeHidden();
    await expect(open).toHaveText('Продолжить черновик');
    await open.click();
    await expect(picker).toHaveValue('Итог матча');
    await expect(fields).toHaveCount(3);
    await picker.selectOption('');
    await expect(title).toHaveValue(question);
    await expect(page.locator('#newCriteria')).toHaveValue(criteria);
    await expect(page.locator('#newDay')).toHaveValue('2026-12-15');
    await expect(page.locator('#newTime')).toHaveValue('13:05');
    await expect(fields).toHaveCount(4);
    expect(await fields.evaluateAll(nodes => nodes.map(node => node.value))).toEqual([...answers.slice(0,3),'']);
    await submit.click();
    await expect(fields.last()).toBeFocused();
    await fields.last().fill(answers[3]);
    await expect.poll(() => form.evaluate(el => [...el.querySelectorAll('#eventQuestion, #answerEditor textarea')]
        .every(area => area.scrollWidth <= area.clientWidth+1 && area.scrollHeight <= area.clientHeight+1))).toBe(true);
    expect(await page.locator('#forecastCreatorDialog').evaluate(el => el.scrollWidth <= el.clientWidth+1)).toBe(true);
    await submit.click();
    await expect(page.locator('#creatorQuestion')).toHaveText(question);
    await page.reload();
    await open.click();
    await expect(page.locator('#creatorPreview')).toBeHidden();
    await expect(fields.last()).toHaveValue(answers[3]);
    await submit.click();
    await expect(page.locator('#creatorAnswers li')).toHaveText(answers);
    await page.locator('#creatorPublish').click();
    await expect(page.locator('#lessonQuestion')).toHaveText(question);
    expect(await readDraft(page)).toBeNull();
    await page.reload();
    await open.click();
    await expect(title).toHaveValue('');
    await expect(fields).toHaveCount(2);
    const journal = await page.evaluate(() => JSON.parse(sessionStorage.getItem('forecast-test-data')));
    expect(journal.head.n).toBe(2);
    expect(journal.events[journal.head.id]).toMatchObject({kind:'open', actor:'writer', question, criteria,
        endAt:M.deadline('2026-12-15','13:05'), answers:Object.fromEntries(M.SIDE_IDS.map((id,i)=>[id,answers[i]]))});
});

for (const author of [true,false]) for (const width of [320,390]) {
    test((author ? 'author' : 'owner') + ' can reach every question field above a phone keyboard at ' + width, async ({page}) => {
        await page.setViewportSize(size(width));
        if (author) await asAuthor(page);
        else {
            await mockClass(page,'owner');
            await page.goto('/admin.html#forecasts');
            await page.locator('#showCreate').click();
        }
        await page.locator('#eventQuestion').fill(question);
        await page.locator('#addAnswer').click();
        const answer = answerFields(page).last();
        await answer.fill(answers[2]);
        const surface = page.locator(author ? '#forecastCreatorDialog' : '#createRound');
        await page.evaluate(() => {
            Object.defineProperty(visualViewport,'height',{configurable:true,value:260});
            Object.defineProperty(visualViewport,'offsetTop',{configurable:true,value:36});
            visualViewport.dispatchEvent(new Event('resize'));
        });
        await expect(surface).toHaveAttribute('data-keyboard','');
        for (const field of [answer, page.locator('#eventQuestion'), page.locator('#newCriteria'), page.locator('#newDay'), page.locator('#newTime')]) {
            await field.focus();
            await expect.poll(() => field.evaluate(el => {
                const rect = el.getBoundingClientRect(), bar = el.closest('dialog')?.querySelector('.forecast-section-head');
                const top = bar ? bar.getBoundingClientRect().bottom : visualViewport.offsetTop;
                return rect.top >= top - 1 && rect.bottom <= visualViewport.height + visualViewport.offsetTop + 1;
            })).toBe(true);
        }
        await page.evaluate(() => {
            delete visualViewport.height; delete visualViewport.offsetTop;
            visualViewport.dispatchEvent(new Event('resize'));
        });
        await expect(surface).not.toHaveAttribute('data-keyboard','');
        await expect(answer).toHaveValue(answers[2]);
        await expect(page.locator('#eventQuestion')).toHaveValue(question);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });
}

test('clearing, account changes and revoked author access remove private draft data', async ({page}) => {
    await page.setViewportSize(size(320));
    await asAuthor(page);
    const open = page.locator('#forecastCreate'), title = page.locator('#eventQuestion');
    const clear = page.locator('#clearDraft');
    const grant = enabled => page.evaluate(forecastCreator =>
        window.AlmanionAccount.database.ref('adminRoles/writer').update({forecastCreator}),enabled);
    await title.fill(question);
    await clear.click();
    await expect(page.locator('#keepDraft')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(title).toHaveValue(question);
    await expect(clear).toBeFocused();
    await clear.click();
    await clear.click();
    await expect(title).toHaveValue('');
    await expect(clear).toBeHidden();
    expect(await readDraft(page)).toBeNull();
    await title.fill(question);
    await grant(false);
    await expect(open).toBeHidden();
    await expect(title).toHaveValue('');
    expect(await readDraft(page)).toBeNull();
    await grant(true);
    await open.click();
    await title.fill('Приватный вопрос автора');
    await page.locator('#createRound [type=submit]').click();
    await page.evaluate(async () => {
        await window.AlmanionAccount.database.ref('adminRoles/another').update({forecastCreator:true});
        window.changeForecastAccount({uid:'another'});
    });
    await expect(page.locator('#forecastCreatorDialog')).toBeHidden();
    await expect(page.locator('#creatorQuestion')).toBeEmpty();
    await open.click();
    await expect(title).toHaveValue('');
    expect(await readDraft(page)).toBeNull();
    await title.fill('Ещё один вопрос');
    await page.evaluate(() => window.changeForecastAccount(null));
    await expect(open).toBeHidden();
    expect(await readDraft(page)).toBeNull();
});

test('owner can leave the tab, reload, decline or confirm replacing a draft, then sign out', async ({page}) => {
    await page.setViewportSize(size(390));
    await page.clock.install({time:start});
    await mockClass(page,'owner');
    await page.goto('/admin.html#forecasts');
    const create = page.locator('#showCreate'), title = page.locator('#eventQuestion');
    await create.click();
    await title.fill(question);
    await page.locator('#newTime').fill('13:05');
    await page.locator('#tab-users').click();
    await expect(title).toHaveValue('');
    await page.locator('#tab-forecasts').click();
    await expect(create).toHaveText('Черновик');
    await create.click();
    await expect(title).toHaveValue(question);
    await page.reload();
    await page.locator('#repeatEvent').click();
    await expect(page.locator('.admin-dialog')).toContainText('Заменить черновик?');
    await page.locator('.admin-dialog .btn-outline').click();
    await create.click();
    await expect(title).toHaveValue(question);
    await expect(page.locator('#newTime')).toHaveValue('13:05');
    await page.locator('#showManage').click();
    await page.locator('#repeatEvent').click();
    await page.locator('.admin-dialog .btn-danger').click();
    await expect(title).toHaveValue(M.physics.question);
    await expect(page.locator('#newDay')).toHaveValue('2026-12-15');
    await page.reload();
    await create.click();
    await expect(title).toHaveValue(M.physics.question);
    await expect(page.locator('#newDay')).toHaveValue('2026-12-15');
    await page.evaluate(() => window.changeForecastAccount(null));
    await expect(title).toHaveValue('');
    expect(await readDraft(page)).toBeNull();
});

test('an expired or offline draft keeps its date and must be checked again', async ({page}) => {
    await asAuthor(page);
    await page.locator('#eventQuestion').fill(question);
    await page.locator('#newTime').fill('11:23');
    await page.locator('#createRound [type=submit]').click();
    await expect(page.locator('#creatorQuestion')).toHaveText(question);
    await page.clock.fastForward(70000);
    await page.locator('#creatorPublish').click();
    await expect(page.locator('#adminFeedback')).toContainText('Время закрытия прошло');
    await page.locator('#creatorEdit').click();
    await expect(page.locator('#newTime')).toHaveValue('11:23');
    await expect(page.locator('#draftMessage')).toContainText('новую дату');
    await page.evaluate(() => window.setForecastConnection(false));
    await page.locator('#createRound [data-offset="1"]').click();
    await expect(page.locator('#draftMessage')).toContainText('сохранён');
    await expect(page.locator('#createRound [type=submit]')).toBeDisabled();
    await page.reload();
    await page.locator('#forecastCreate').click();
    await expect(page.locator('#newDay')).toHaveValue('2026-12-15');
    await expect(page.locator('#newTime')).toHaveValue('11:23');
    await expect(page.locator('#creatorPreview')).toBeHidden();
    const count = await page.evaluate(() => JSON.parse(sessionStorage.getItem('forecast-test-data')).head.n);
    expect(count).toBe(1);
});

test('unavailable storage and malformed draft data do not block the author form', async ({page}) => {
    await page.addInitScript(key => {
        sessionStorage.setItem(key,JSON.stringify({uid:'writer', day:'2026-12-15', time:'', template:'',
            custom:{question:'Некорректный черновик',criteria:'',answers:['Без второго ответа']}}));
        const put = Storage.prototype.setItem;
        Storage.prototype.setItem = function (name,value) {
            if (name === key) throw new DOMException('Full','QuotaExceededError');
            return put.call(this,name,value);
        };
    },draftKey);
    await asAuthor(page);
    const title = page.locator('#eventQuestion');
    await expect(title).toHaveValue('');
    await title.fill(question);
    await expect(page.locator('#draftMessage')).toContainText('до обновления');
    await page.locator('#creatorClose').click();
    await page.locator('#forecastCreate').click();
    await expect(title).toHaveValue(question);
    await page.locator('#createRound [type=submit]').click();
    await expect(page.locator('#creatorQuestion')).toHaveText(question);
    expect(await readDraft(page)).toBeNull();
});

const readOrders = page => page.evaluate(() => JSON.parse(sessionStorage.getItem('forecast-test-data')).head.n);
const readTicket = page => page.evaluate(() => JSON.parse(sessionStorage.getItem('almanion:forecast:trade-drafts:v1')));
async function openMarket(page, width, choices = answers) {
    await page.setViewportSize(size(width));
    await page.clock.install({time:start});
    await mockClass(page);
    await page.goto('/forecast.html?view=events');
    await expect(page.locator('#eventFeed')).toBeVisible();
    const id = await page.evaluate(({question,answers}) => {
        const m = window.PhysicsForecast, day = m.dayKey(Date.now());
        return forecastFixtureAppend({kind:'open',question, endAt:m.deadline(day,'14:00'),eventEnd:m.endOfDay(day),
            answers:Object.fromEntries(m.SIDE_IDS.map((s,i)=>[s,answers[i]]))});
    },{question,answers:choices});
    const card = page.locator('#feedCards [data-event="'+id+'"]');
    await card.locator('a').click();
    return {id,card};
}

test('both local addresses preserve the event, portfolio, feed search and trade draft on disk', async ({page}) => {
    const errors = [];
    page.on('pageerror',err => errors.push(err.message));
    await page.setViewportSize(size(320));
    await page.clock.install({time:start});
    await page.route(/^https?:\/\//,route=>route.abort());
    await mockClass(page,'classmate',false,{},true);
    const local = name => pathToFileURL(path.resolve(__dirname,'../_site',name)).href;
    const suffix = '?event=' + M.dayKey(start.getTime()) + '#portfolio';
    for (const name of ['forecast.html','physics-forecast.html']) {
        await page.goto(local(name) + suffix);
        await expect(page).toHaveURL(local('forecast.html') + suffix);
        await expect(page.locator('#portfolio')).toHaveJSProperty('open',true);
        await expect(page.locator('#lessonQuestion')).toHaveText('Будет ли работа по физике?');
    }
    await page.goto(local('physics-forecast.html') + '?view=events');
    await page.locator('#feedSearchToggle').click();
    await page.locator('#feedSearch').fill('физике');
    await page.reload();
    await expect(page.locator('#feedSearch')).toHaveValue('физике');
    await page.locator('#feedCards a').click();
    await chooseOutcome(page,'no');
    await page.locator('#budget').fill('3,27');
    await page.locator('#closeTradeSheet').click();
    await page.locator('#openFeed').click();
    await page.locator('#feedCards a').click();
    await page.locator('#resumeTrade').click();
    await expect(page.locator('#budget')).toHaveValue('3,27');
    await expect(page.locator('#ticketOutcome')).toHaveText('Нет');
    await expect(page.locator('#tradeReview')).toBeHidden();
    expect(errors).toEqual([]);
});

test('trade headings, large presets and long outcome labels fit a 320px phone with enlarged text', async ({page}) => {
    const longName = 'ЮжныйШкольноСпортивныйКлубСтаршеклассник';
    const {card} = await openMarket(page,320,[answers[0],longName,...answers.slice(2)]);
    const el = selector => page.locator(selector);
    await chooseOutcome(page,'no');
    await el('#orderMode label:has([value=limit])').click();
    await el('#limitPrice').fill('0,19');
    await el('#budget').fill('4,55');
    await el('#closeTradeSheet').click();
    await el('#openFeed').click();
    await card.locator('a').click();
    await page.evaluate(async () => {
        document.documentElement.style.setProperty('font-size','150%','important');
        document.body.classList.add('exp-dark');
        await document.fonts.ready;
    });
    const fits = selector => expect.poll(() => el(selector).evaluate(node =>
        [node,...node.querySelectorAll('button, span, strong, small, h2, #sizeFields, #sizePresets')]
            .every(child => !child.clientWidth || child.scrollWidth <= child.clientWidth+1))).toBe(true);
    await expect(el('#resumeTrade')).toContainText(longName);
    await fits('#marketOutcomes');
    await el('#resumeTrade').click();
    await expect(el('#ticketOutcome')).toHaveText(longName);
    for (const scale of ['150%','200%']) {
        await page.evaluate(scale => document.documentElement.style.setProperty('font-size',scale,'important'),scale);
        await fits('#tradeSheet');
        await expect.poll(() => el('#ticketTitle').evaluate(node => {
            const range = document.createRange();
            range.selectNodeContents(node);
            return range.getClientRects().length;
        })).toBe(1);
        await expect(el('#closeTradeSheet')).toBeInViewport({ratio:1});
        await expect(el('#submitSummary')).toBeInViewport({ratio:1});
        await expect(el('#placeOrder')).toBeInViewport({ratio:1});
    }
    await el('#placeOrder').click();
    await expect(el('#reviewSummary')).toHaveText('В резерв 4,37 оч. за 23 доли');
    await expect(el('#reviewConfirm')).toBeInViewport({ratio:1});
    await fits('#tradeReview');
    expect(await readOrders(page)).toBe(2);
});

for (const width of sizes) test('a resumed purchase and sale use current offers and free shares at ' + width, async ({page}) => {
    const errors = [];
    page.on('pageerror',err => errors.push(err.message));
    const {id,card} = await openMarket(page,width);
    const el = selector => page.locator(selector), amount = el('#quantity'), submit = el('#placeOrder');
    const resume = el('#resumeTrade'), review = el('#tradeReview');
    await chooseOutcome(page,'fourth');
    await el('#buyUnit').selectOption('shares');
    await amount.fill('7');
    const estimate = await el('#submitSummary').textContent();
    if (width < 760) await el('#closeTradeSheet').click();
    await el('#openFeed').click();
    await el('[data-view="mine"]').click();
    await expect(card.locator('.forecast-exposure')).toHaveText('Черновик');
    await expect(el('#feedCards > li')).toHaveCount(1);
    await expect(el('#walletCash')).toHaveText('100 оч.');
    await expect(el('#walletHeld')).toHaveText('0 оч.');
    expect(await readOrders(page)).toBe(2);
    await page.evaluate(day => forecastFixtureAppend({day, kind:'order', action:'buy', mode:'market',
        actor:'peer', side:'fourth', qty:10, limit:99}),id);
    await card.locator('a').click();
    await expect(resume).toContainText('Покупка · 7 долей');
    await expect(resume).toContainText(answers[3]);
    await expect(review).toBeHidden();
    await expect(el('#tradeSheet')).toBeHidden();
    await expect(el('#tradeForm [name=side]')).toHaveValue('yes');
    if (width < 760) await expect(el('#outcomeList [aria-current]')).toHaveCount(0);
    await page.evaluate(() => setForecastConnection(false));
    await expect(resume).toBeDisabled();
    await page.evaluate(() => setForecastConnection(true));
    await resume.click();
    await expect(resume).toBeHidden();
    await expect(amount).toHaveValue('7');
    await expect(el('#ticketOutcome')).toHaveText(answers[3]);
    await expect(el('#bookSide')).toHaveValue('fourth');
    await expect(el('#marketChart')).toHaveAttribute('data-side','fourth');
    await expect(el('#submitSummary')).not.toHaveText(estimate);
    const updated = await el('#submitSummary').textContent();
    await submit.click();
    await expect(el('#reviewSummary')).toHaveText(updated);
    const saved = await readTicket(page);
    expect(saved.entries).toEqual([{id,openedAt:expect.any(Number),unit:'shares',size:'7',action:'buy',side:'fourth',mode:'market',price:''}]);
    await page.reload();
    await expect(review).toBeHidden();
    await expect(el('#tradeSheet')).toBeHidden();
    expect(await readOrders(page)).toBe(3);
    await resume.click();
    await expect(el('#submitSummary')).toHaveText(updated);
    await submit.click();
    await el('#reviewConfirm').click();
    await expect(el('#reviewTitle')).toHaveText('Сделка принята');
    await el('#reviewBack').click();
    expect(await readTicket(page)).toBeNull();
    expect(await readOrders(page)).toBe(4);
    await chooseOutcome(page,'fourth');
    await el('label:has([name=action][value=sell])').click();
    await el('#orderMode label:has([value=limit])').click();
    await el('#limitPrice').fill('0,79');
    await amount.fill('5');
    await expect(el('#submitSummary')).toHaveText('В резерв 5 долей · при продаже от 3,95 оч.');
    if (width < 760) await expect(el('#submitSummary')).toBeInViewport({ratio:1});
    await page.reload();
    await expect(resume).toContainText('Продажа · 5 долей');
    await expect(resume).toContainText('от 0,79 оч. за долю');
    // Another device has reserved three of the seven shares since our last edit.
    await page.evaluate(day => forecastFixtureAppend({day, kind:'order', action:'sell', mode:'limit',
        actor:'classmate', side:'fourth', qty:3, limit:80}),id);
    await resume.click();
    await expect(el('#ticketOutcome')).toHaveText(answers[3]);
    await expect(el('#sizeAvailable')).toHaveText('Свободно 4 из 7');
    await expect(amount).toHaveValue('5');
    await expect(el('#limitPrice')).toHaveValue('0,79');
    await expect(submit).toBeDisabled();
    await el('#useCapacity').click();
    await expect(amount).toHaveValue('4');
    await submit.click();
    await expect(el('#reviewOrder')).toContainText('Продажа · 4 доли');
    await expect(el('#reviewImpact .forecast-footnote')).toContainText('0,79 оч. Для полного');
    await expect(el('#reviewSummary')).toContainText('при продаже от 3,16 оч.');
    if (width < 760) {
        await el('#tradeReview .forecast-review-body').evaluate(body => { body.scrollTop = body.scrollHeight; });
        await expect(el('#reviewSummary')).toBeInViewport({ratio:1});
        await expect(el('#reviewConfirm')).toBeInViewport({ratio:1});
        await expect(el('#reviewBack')).toBeInViewport({ratio:1});
    }
    expect(await readOrders(page)).toBe(5);
    await el('#reviewConfirm').click();
    await expect(el('#reviewTitle')).toHaveText('Заявка выставлена');
    await expect(el('#reviewSummary')).toHaveText('В резерве 4 доли. При продаже от 3,16 оч.');
    await expect(el('#reviewSummary')).toBeInViewport({ratio:1});
    await expect(el('#reviewStatus')).toBeInViewport({ratio:1});
    await el('#reviewBack').click();
    await page.reload();
    await expect(el('#myOrders button')).toHaveCount(2);
    await expect(el('#walletBalances .forecast-reserve')).toHaveText('В продаже 7 долей');
    await expect(resume).toBeHidden();
    expect(await readTicket(page)).toBeNull();
    expect(await readOrders(page)).toBe(6);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(errors).toEqual([]);
});

test('budgets remain isolated across markets, removal, closing and switching accounts', async ({page}) => {
    const {id,card} = await openMarket(page,390);
    const el = selector => page.locator(selector), resume = el('#resumeTrade');
    const leave = async () => {
        await el('#closeTradeSheet').click();
        await el('#openFeed').click();
        await expect(el('#eventFeed')).toBeVisible();
    };
    const legacy = el('#feedCards [data-event="'+M.dayKey(start.getTime())+'"] a');
    await chooseOutcome(page,'third');
    await el('#orderMode label:has([value=limit])').click();
    await el('#limitPrice').fill('0,19');
    await el('#budget').fill('4,55');
    await leave();
    await legacy.click();
    await expect(resume).toBeHidden();
    await chooseOutcome(page,'no');
    await el('#budget').fill('7.13');
    await leave();
    await el('[data-view=mine]').click();
    await expect(el('#feedCards a')).toHaveCount(2);
    await card.locator('a').click();
    await expect(resume).toContainText('до 4,55 оч.');
    await expect(resume).toContainText(answers[2]);
    await resume.click();
    await expect(el('#budget')).toHaveValue('4,55');
    await expect(el('#limitPrice')).toHaveValue('0,19');
    await expect(el('#submitSummary')).toHaveText('В резерв 4,37 оч. за 23 доли');
    await leave();
    await legacy.click();
    await expect(resume).toContainText('до 7,13 оч.');
    await el('#discardTrade').click();
    await expect(resume).toBeHidden();
    await expect(el('#outcomeList [aria-current]')).toBeFocused();
    await el('#openFeed').click();
    await expect(el('#feedCards a')).toHaveCount(1);
    await card.locator('a').click();
    await page.evaluate(day => forecastFixtureAppend({day,kind:'lock'}),id);
    await expect(resume).toBeHidden();
    expect(await readTicket(page)).toBeNull();
    await el('#openFeed').click();
    await el('[data-view=active]').click();
    await legacy.click();
    await chooseOutcome(page);
    await expect(el('#buyUnit')).toHaveValue('points');
    await el('#sizePresets [data-size="0"]').click();
    await page.reload();
    await expect(resume).toContainText('до 1 оч.');
    await page.evaluate(() => changeForecastAccount({uid:'another'}));
    await expect(resume).toBeHidden();
    await expect(el('#draftTradeSide')).toBeEmpty();
    expect(await readTicket(page)).toBeNull();
    await page.evaluate(() => changeForecastAccount({uid:'classmate'}));
    await expect(resume).toBeHidden();
    expect(await readOrders(page)).toBe(3);
});

test('a disconnect before confirmation removes the obsolete estimate and shows the reason first', async ({page}) => {
    await openMarket(page,320);
    await chooseOutcome(page,'fourth');
    await page.locator('#budget').fill('4,55');
    await page.locator('#placeOrder').click();
    await page.locator('.forecast-review-body').evaluate(node => { node.scrollTop = node.scrollHeight; });
    await page.evaluate(() => setForecastConnection(false));
    await expect(page.locator('#reviewConfirm')).toBeHidden();
    await expect(page.locator('#reviewQuote')).toBeHidden();
    await expect(page.locator('#reviewImpact')).toBeHidden();
    await expect(page.locator('#reviewSummary')).toBeHidden();
    await expect(page.locator('#reviewStatus')).toContainText('Связь потеряна');
    await expect(page.locator('#reviewStatus')).toBeInViewport({ratio:1});
    await page.evaluate(() => setForecastConnection(true));
    await expect(page.locator('#reviewConfirm')).toBeHidden();
    await page.locator('#reviewBack').click();
    await expect(page.locator('#budget')).toHaveValue('4,55');
    await page.locator('#placeOrder').click();
    await expect(page.locator('#reviewStatus')).toBeHidden();
    await expect(page.locator('#reviewQuote')).toBeVisible();
    await expect(page.locator('#reviewConfirm')).toBeEnabled();
    expect(await readOrders(page)).toBe(2);
});

for (const recorded of [true,false]) test('a lost write reply does not resubmit a ' +
        (recorded ? 'recorded' : 'missing') + ' order', async ({page}) => {
    await openMarket(page,320);
    await chooseOutcome(page,'no');
    await page.locator('#budget').fill('3,50');
    await page.locator('#placeOrder').click();
    await page.evaluate(recorded => {
        const db = window.AlmanionAccount.database, ref = db.ref;
        window.writes = 0;
        db.ref = path => {
            const root = ref(path);
            if (path !== 'physicsForecast') return root;
            const update = root.update;
            root.update = async patch => {
                window.writes++;
                if (recorded) await update(patch);
                setForecastConnection(false);
                await new Promise(resolve => { window.finishRequest = resolve; });
                throw Error('Нет ответа');
            };
            return root;
        };
    },recorded);
    await page.locator('#reviewConfirm').click();
    const status = page.locator('#reviewStatus'), retry = page.locator('#reviewRetry');
    await expect(status).toContainText('Связь прервалась');
    await expect(status).toBeInViewport({ratio:1});
    await expect(page.locator('#reviewConfirm')).toBeDisabled();
    await page.evaluate(() => window.finishRequest());
    await expect(page.locator('#reviewTitle')).toHaveText('Статус заявки неизвестен');
    await expect(page.locator('#reviewConfirm')).toBeHidden();
    await expect(retry).toBeDisabled();
    await expect(status).toBeInViewport({ratio:1});
    await page.evaluate(() => setForecastConnection(true));
    await retry.click();
    if (recorded) {
        await expect(page.locator('#reviewTitle')).toHaveText('Сделка принята');
        await expect(status).toContainText(answers[1]);
        await expect(page.locator('#reviewOrder')).toBeHidden();
        await expect(retry).toBeHidden();
    } else {
        await expect(status).toContainText('Подтверждения пока нет');
        await expect(retry).toBeEnabled();
        await expect(page.locator('#walletCash')).toHaveText('100 оч.');
    }
    expect(await readOrders(page)).toBe(recorded ? 3 : 2);
    expect(await page.evaluate(() => window.writes)).toBe(1);
    expect(await readTicket(page)).toBeNull();
});

test('one lost response re-reads the exact receipt without writing a repeat order', async ({page}) => {
    await openMarket(page,390);
    await chooseOutcome(page,'no');
    await page.locator('#budget').fill('2');
    await page.locator('#placeOrder').click();
    expect(await readTicket(page)).toBeTruthy();
    await page.evaluate(() => {
        window.beforeReturningForecastEvents = () => {
            window.draftAtConfirmation = sessionStorage.getItem('almanion:forecast:trade-drafts:v1');
            throw Error('Ответ потерян');
        };
    });
    await page.locator('#reviewConfirm').click();
    await expect(page.locator('#reviewTitle')).toHaveText('Сделка принята');
    await expect(page.locator('#reviewRetry')).toBeHidden();
    expect(await page.evaluate(() => window.draftAtConfirmation)).toBeNull();
    await page.reload();
    await expect(page.locator('#tradeHistory .forecast-row').first()).toBeVisible();
    await expect(page.locator('#tradeReview')).toBeHidden();
    await expect(page.locator('#tradeDraft')).toBeHidden();
    expect(await readOrders(page)).toBe(3);
});

test('manual receipt verification reads only and keeps newer fills after repeated connection loss', async ({page}) => {
    const {id} = await openMarket(page,320);
    await chooseOutcome(page,'no');
    await page.locator('#buyUnit').selectOption('shares');
    await page.locator('#orderMode label:has([value=limit])').click();
    await page.locator('#limitPrice').fill('0,25');
    await page.locator('#quantity').fill('5');
    await page.locator('#placeOrder').click();
    await page.evaluate(() => {
        window.readAttempts = 0;
        window.beforeReturningForecastEvents = function fail() {
            window.readAttempts++;
            window.beforeReturningForecastEvents = fail;
            throw Error('Нет ответа');
        };
    });
    await page.locator('#reviewConfirm').click();
    await expect(page.locator('#reviewTitle')).toHaveText('Заявка отправлена');
    await expect(page.locator('#reviewConfirm')).toBeHidden();
    const retry = page.locator('#reviewRetry');
    await expect(retry).toBeInViewport({ratio:1});
    expect(await page.evaluate(() => window.readAttempts)).toBe(2);
    expect(await readOrders(page)).toBe(3);
    expect(await readTicket(page)).toBeNull();
    await retry.click();
    await expect(page.locator('#reviewStatus')).toContainText('Журнал пока недоступен');
    expect(await readOrders(page)).toBe(3);
    await page.evaluate(() => setForecastConnection(false));
    await expect(retry).toBeDisabled();
    await page.evaluate(async day => {
        // A seller has acquired three shares and sells two into our resting bid
        // while the fresh read is in flight.
        window.setForecastConnection(true);
        await forecastFixtureAppend({day, kind:'order', action:'buy', mode:'market', actor:'peer', side:'no', qty:3, limit:99});
        window.beforeReturningForecastEvents = () =>
            forecastFixtureAppend({day, kind:'order', action:'sell',mode:'limit',actor:'peer',side:'no',qty:2,limit:25});
    },id);
    await retry.click();
    await expect(retry).toBeHidden();
    await expect(page.locator('#reviewTitle')).toHaveText('Заявка выставлена');
    await expect(page.locator('#reviewOrders')).toBeVisible();
    await expect(page.locator('#reviewStatus')).toContainText('Покупка · 2 доли');
    await expect(page.locator('#reviewStatus')).toContainText('В открытой заявке 3 доли');
    await expect(page.locator('#reviewSummary')).toHaveText('Покупка · в резерве 0,75 оч.');
    await expect(page.locator('#reviewSummary')).toBeInViewport({ratio:1});
    await expect(page.locator('#reviewOrder')).toBeHidden();
    await expect(page.locator('#walletHeld')).toHaveText('0,75 оч.');
    await page.locator('#reviewOrders').click();
    await expect(page.locator('#myOrders [data-order]')).toBeFocused();
    expect(await readOrders(page)).toBe(5);
    expect(await page.evaluate(() => Object.values(JSON.parse(sessionStorage.getItem('forecast-test-data')).events)
        .filter(event => event.actor === 'classmate').length)).toBe(1);
});

test('a tampered or foreign trade draft cannot prefill the ticket or create an order', async ({page}) => {
    const {id} = await openMarket(page,320);
    await chooseOutcome(page);
    await page.locator('#budget').fill('3');
    for (const patch of [{size:'<b>1</b>'}, {side:'bogus'}, {action:'sell',unit:'points'}, {openedAt:1}, {mode:'cancel'}]) {
        await page.evaluate(({id,patch}) => {
            const event = JSON.parse(sessionStorage.getItem('forecast-test-data')).events[id];
            const entry = {id, openedAt:event.at, action:'buy',side:'yes',unit:'points',mode:'market',size:'3',price:'',...patch};
            sessionStorage.setItem('almanion:forecast:trade-drafts:v1',JSON.stringify({owner:'classmate',entries:[entry]}));
        }, {id,patch});
        await page.reload();
        await expect(page.locator('#marketOutcomes')).toBeVisible();
        await expect(page.locator('#tradeDraft')).toBeHidden();
        await expect(page.locator('#budget')).toHaveValue('5');
        expect(await readTicket(page)).toBeNull();
    }
    expect(await readOrders(page)).toBe(2);
});
