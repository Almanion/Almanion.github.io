'use strict';
const { test, expect } = require('@playwright/test');
const { mockClass } = require('./helpers/forecast-class.cjs');
const { setupAdmin } = require('./helpers/admin-fixture.cjs');
test.use({ serviceWorkers:'block' });

test('owner grants a creation right, preserves other roles and revokes it from forecasts', async ({page}) => {
    await page.setViewportSize({width:320,height:740});
    await setupAdmin(page);
    await page.goto('/admin.html#forecasts');
    await page.locator('#forecastAuthors summary').click();
    await expect(page.locator('#forecastAuthorsCount')).toHaveText('0');
    await page.locator('#forecastAuthorSearch').fill('editor@');
    const action = page.locator('#forecastAuthorList button');
    await expect(action).toHaveText('Выдать право');
    await action.click();
    await page.locator('.admin-dialog .btn-outline').click();
    await expect(action).toHaveText('Выдать право');
    await action.click();
    await page.locator('.admin-dialog .btn-primary').click();
    await expect(action).toHaveText('Отозвать');
    await expect(page.locator('#forecastAuthorsCount')).toHaveText('1');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.locator('#tab-users').click();
    await page.locator('#adminRolesList .btn', { hasText:'Изменить' }).click();
    await expect(page.locator('#contentEditorRole')).toBeChecked();
    await expect(page.locator('#forecastCreatorRole')).toBeChecked();
    await expect(page.locator('#siteAdminRole')).not.toBeChecked();
    await page.locator('#tab-forecasts').click();
    await page.locator('#forecastAuthors summary').click();
    await action.click();
    await page.locator('.admin-dialog .btn-danger').click();
    await expect(page.locator('#forecastAuthorsCount')).toHaveText('0');
    await expect(page.locator('#forecastCreatorRole')).not.toBeChecked();
    await expect(page.locator('#contentEditorRole')).toBeChecked();
});

const setAccess = (page, enabled) => page.evaluate(value =>
    window.AlmanionAccount.database.ref('adminRoles/writer').update({forecastCreator:value}), enabled);

for (const width of [320,390,1280]) {
    test('author preview, publication, revocation and account switch at ' + width, async ({page}) => {
        await page.setViewportSize({width,height:740});
        await mockClass(page, 'writer');
        await page.goto('/forecast.html?view=events');
        const create = page.locator('#forecastCreate'), dialog = page.locator('#forecastCreatorDialog');
        await expect(page.locator('#eventFeed')).toBeVisible();
        await expect(create).toBeHidden();
        await setAccess(page,true);
        await expect(page.locator('#forecastAdminLink')).toBeHidden();
        await expect(create).toBeVisible();
        if (width <= 390) {
            const heading = await page.locator('#lessonQuestion').boundingBox();
            const rank = await page.locator('#rankOpen').boundingBox();
            expect(heading.x + heading.width).toBeLessThanOrEqual(rank.x);
            expect(heading.y).toBeLessThan(rank.y + rank.height);
        }
        await create.click();
        await expect(page.locator('#eventTemplate optgroup option')).toHaveCount(12);
        await page.locator('#eventTemplate').selectOption({index:2});
        const question = await page.locator('#eventQuestion').inputValue();
        await page.locator('#createRound [data-offset="1"]').click();
        await page.locator('#newTime').fill('15:05');
        await page.locator('#createRound [type=submit]').click();
        await expect(page.locator('#creatorQuestion')).toHaveText(question);
        await expect(page.locator('#creatorTiming')).toContainText('15:05 мск');
        await page.locator('#creatorEdit').click();
        await expect(page.locator('#eventQuestion')).toHaveValue(question);
        await page.locator('#addAnswer').click();
        const extra = 'Вариант с длинным названием';
        await page.locator('#answerEditor').getByRole('textbox').last().fill(extra);
        expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
        await page.locator('#createRound [type=submit]').click();
        await expect(page.locator('#creatorAnswers')).toContainText(extra);
        await page.evaluate(() => window.setForecastConnection(false));
        await expect(page.locator('#creatorPublish')).toBeDisabled();
        await page.evaluate(() => window.setForecastConnection(true));
        await page.locator('#creatorPublish').click();
        await expect(dialog).not.toBeVisible();
        await expect(page.locator('#lessonQuestion')).toHaveText(question);
        const ledger = await page.evaluate(() => JSON.parse(sessionStorage.getItem('forecast-test-data')));
        expect(ledger.head).toMatchObject({v:6,n:2});
        expect(ledger.events[ledger.head.id]).toMatchObject({actor:'writer',kind:'open',delegated:true,question});
        await create.click();
        await page.locator('#createRound [data-offset="1"]').click();
        await page.locator('#eventQuestion').fill(question);
        await page.locator('#createRound [type=submit]').click();
        await expect(page.locator('#creatorExisting')).toBeVisible();
        await expect(page.locator('#adminFeedback')).toContainText('уже есть');
        await page.locator('#eventQuestion').fill('Черновик автора');
        await setAccess(page,false);
        await expect(dialog).toBeHidden();
        await expect(create).toBeHidden();
        await setAccess(page,true);
        await create.click();
        await expect(page.locator('#eventQuestion')).toHaveValue('');
        await page.evaluate(() => window.changeForecastAccount({uid:'someone-else'}));
        await expect(dialog).toBeHidden();
        await setAccess(page,true);
        await expect(create).toBeHidden();
        await page.reload();
        await expect(page.locator('#lessonQuestion')).toHaveText(question);
        await expect(create).toBeHidden();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });
}

test('owner can search by author, filter by phase and manage a delegated event', async ({page}) => {
    await page.setViewportSize({width:390,height:812});
    await mockClass(page,'owner',false,{writer:{displayName:'Тестовый автор',email:'writer@example.test'}});
    await page.goto('/admin.html#forecasts');
    const question = 'Кто победит в эстафете?';
    await page.evaluate(async question => {
        const id = '00000000000000000010';
        const endAt = window.PhysicsForecast.endOfDay(window.PhysicsForecast.dayKey(Date.now()+86400000));
        await window.AlmanionAccount.database.ref('physicsForecast').update({
            ['events/'+id]: {n:2,at:Date.now(),actor:'writer',kind:'open',day:id,delegated:true,liquidity:1,
                question,answers:{yes:'Север',no:'Юг'},endAt,eventEnd:endAt},head:{n:2,id,v:6}
        });
    },question);
    await page.locator('#forecastFind').click();
    await page.locator('#forecastQuery').fill('тестовый');
    await page.locator('#forecastFilters [data-phase=lock]').click();
    await expect(page.locator('#forecastMatchList button')).toHaveCount(0);
    await page.locator('#forecastFilters [data-phase=open]').click();
    await page.locator('#forecastMatchList button').click();
    await expect(page.locator('#manageTitle')).toHaveText(question);
    await expect(page.locator('#manageAuthor')).toContainText('Тестовый автор');
    await expect(page.locator('#forecastFinder')).toBeHidden();
    await expect(page.locator('#ownerTools [data-command=lock]')).toBeVisible();
});

test('owner draft preview follows template, manual edits and dates without touching the old market', async ({page}) => {
    await page.setViewportSize({width:1280,height:840});
    await mockClass(page,'owner');
    await page.goto('/admin.html#forecasts');
    await page.locator('#showCreate').click();
    await expect(page.locator('#forecastEventData')).toBeHidden();
    await page.locator('#eventTemplate').selectOption({index:2});
    const question = await page.locator('#eventQuestion').inputValue();
    await expect(page.locator('#forecastDraft #creatorQuestion')).toHaveText(question);
    await page.locator('#newTime').fill('18:15');
    await expect(page.locator('#creatorTiming')).toContainText('18:15 мск');
    await page.locator('#answerEditor').getByRole('textbox').first().fill('Первый вариант');
    await expect(page.locator('#creatorAnswers')).toContainText('Первый вариант');
    await page.locator('#showManage').click();
    await expect(page.locator('#forecastEventData')).toBeVisible();
    await page.locator('#showCreate').click();
    await expect(page.locator('#eventQuestion')).toHaveValue(question);
});

test('the general account form can assign creation alone without granting administration', async ({page}) => {
    await setupAdmin(page);
    await page.goto('/admin.html#users');
    await page.locator('#adminRolesList .btn', { hasText:'Изменить' }).click();
    await page.locator('#contentEditorRole').uncheck();
    await page.locator('#forecastCreatorRole').check();
    await page.locator('#adminRoleForm button[type=submit]').click();
    const row = page.locator('#adminRolesList .admin-role-row').filter({ hasText:'editor@example.com' });
    await expect(row.locator('.admin-role-badges')).toHaveText('Автор прогнозов');
    await page.locator('#tab-forecasts').click();
    await page.locator('#forecastAuthors summary').click();
    await expect(page.locator('#forecastAuthorList')).toContainText('editor@example.com');
    await expect(page.locator('#forecastAuthorList button')).toHaveText('Отозвать');
    await page.evaluate(() => window.adminFixture.logout());
    await expect(page.locator('#forecastAuthorList')).toBeEmpty();
    await expect(page.locator('#forecastAuthorSearch')).toHaveValue('');
});
