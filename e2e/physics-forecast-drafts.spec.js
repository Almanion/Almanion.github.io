'use strict';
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
