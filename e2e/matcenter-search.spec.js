'use strict';
const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block' });
const {setup} = require('./helpers/matcenter-fixture.cjs');

async function ready(page) {
    await expect(page.locator('#authOverlay')).toBeHidden();
    await expect(page.locator('#tasksContainer .task-card').first()).toBeVisible();
    await expect(page.locator('body')).toHaveClass(/mc-nav-ready/);
}

async function openSearch(page,width = 1280) {
    await page.setViewportSize({width,height:820});
    const description = 'Даны точки $A$ и $B$. ' + 'Внутри треугольника отметили точку. '.repeat(11) + 'Проведите перпендикуляр.';
    const yearTasks = [249,250,267,270,271,284].map(number=>({
        grade:'grade-10', academicYear:'2026/2027', number, taskId:'id'+number, description,
        seriesId:number<268?'s19':'s20',seriesTitle:number<268?'Серия 19':'Серия 20'
    }));
    const errors = await setup(page,{tasks:[],yearTasks,dark:width<500});
    await page.goto('/matcenter.html?grade=grade-10&view=compact');
    await ready(page);
    return errors;
}

for (const width of [320,1280]) test('compact search shows a late match without replacing the typeset condition at '+width,async ({page})=>{
    const errors = await openSearch(page,width);
    if (width<500) await page.locator('#mcOpenSearch').click();
    const input=page.locator('#searchInput');
    const cards=page.locator('#tasksContainer .task-card');
    await input.fill('250–270, 284');
    await expect(cards).toHaveCount(4);
    expect(await cards.evaluateAll(nodes=>nodes.map(c=>+c.dataset.number).sort((a,b)=>a-b))).toEqual([250,267,270,284]);
    await input.fill('перпендикуляр');
    await expect(cards).toHaveCount(6);
    const first=cards.first(), text=first.locator('.task-description-inner');
    await expect(text.locator('.katex')).toHaveCount(2);
    const visibleMatch = (word='перпендикуляр')=>text.evaluate((el,word)=>{
        const hit=[...(CSS.highlights.get('mc-hit') || [])].find(r=>el.contains(r.startContainer));
        if (!hit || hit.toString() !== word) return false;
        const line=el.getBoundingClientRect(), match=hit.getBoundingClientRect();
        if (match.left < line.left - 1 || match.right > line.right + 1) return false;
        if (el.scrollLeft > 0) return getComputedStyle(el).textOverflow === 'clip' && match.left >= line.left + 16;
        return word !== 'перпендикуляр';
    },word);
    await expect.poll(visibleMatch).toBe(true);
    const original=await text.elementHandle();
    await text.click();
    await expect(first).toHaveClass(/\bopen\b/);
    await expect.poll(()=>text.evaluate(el=>el.scrollLeft)).toBe(0);
    await expect(text).toContainText('Даны точки');
    await expect(text.locator('annotation')).toHaveText(['A','B']);
    await first.locator('.task-condition-toggle').click();
    await expect.poll(visibleMatch).toBe(true);
    await input.fill('треугольника');
    // Whether this word needs a horizontal offset depends on the system font.
    await expect.poll(()=>visibleMatch('треугольника')).toBe(true);
    await input.fill('Даны');
    await expect.poll(()=>visibleMatch('Даны')).toBe(true);
    await expect.poll(()=>text.evaluate(el=>el.scrollLeft)).toBe(0);
    expect(await text.evaluate((el,old)=>el===old,original)).toBe(true);
    await input.fill('');
    await expect.poll(()=>page.evaluate(()=>CSS.highlights.has('mc-hit'))).toBe(false);
    expect(errors).toEqual([]);
});

test('recent queries support keyboard recall, removal and separate account histories',async ({page})=>{
    const errors = await openSearch(page);
    const input = page.locator('#searchInput');
    const history = page.locator('#mcRecentSearches');
    const choices = history.locator('.mc-recent-query');
    const enter = async q=>{await input.fill(q); await input.press('Enter');};
    await input.click();
    await expect(history).toContainText('250–270');
    await input.fill('точ');
    await enter('точки');
    await enter('267–270');
    await enter('Точки');
    await page.reload();
    await ready(page);
    await input.fill('');
    await input.click();
    await expect(choices).toHaveText(['Точки','267–270']);
    await input.press('ArrowDown');
    await expect(choices.first()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(input).toHaveValue('267–270');
    await expect(history).toBeHidden();
    await expect(page.locator('#tasksContainer .task-card[data-number="267"]')).toBeVisible();
    await input.fill('');
    await input.click();
    await history.getByLabel('Удалить запрос «Точки»').click();
    await expect(choices).toHaveText(['267–270']);
    await page.evaluate(()=>handlePersonalSolvedUser({uid:'another-test'}));
    await expect(history).toBeHidden();
    await input.click();
    await expect(choices).toHaveCount(0);
    await page.evaluate(()=>handlePersonalSolvedUser({uid:'mc-test'}));
    await input.click();
    await expect(choices).toHaveText(['267–270']);
    await history.getByLabel('Очистить историю поиска').click();
    await expect(choices).toHaveCount(0);
    expect(await page.evaluate(()=>localStorage.getItem('matcenter_queries_v1_mc-test'))).toBeNull();
    expect(errors).toEqual([]);
});

test('guest history keeps five entries in memory only and clears on logout',async ({page})=>{
    const errors = await openSearch(page);
    await page.evaluate(()=>handlePersonalSolvedUser({uid:'guest',isAnonymous:true}));
    const input=page.locator('#searchInput');
    const choices=page.locator('#mcRecentSearches .mc-recent-query');
    for (const q of ['Даны','точки','внутри','треугольника','проведите','перпендикуляр']) {
        await input.fill(q);
        await input.press('Enter');
    }
    await input.fill('');
    await input.click();
    await expect(choices).toHaveText(['перпендикуляр','проведите','треугольника','внутри','точки']);
    expect(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('matcenter_queries_')))).toEqual([]);
    await page.evaluate(()=>MatcenterNavigator.reset());
    await input.click();
    await expect(choices).toHaveCount(0);
    expect(errors).toEqual([]);
});
