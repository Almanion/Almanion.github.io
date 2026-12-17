'use strict';
const {test, expect} = require('@playwright/test');
const {setup} = require('./helpers/matcenter-fixture.cjs');
const model = require('../matcenter/35-workspace-model.js');

test.use({serviceWorkers:'block', hasTouch:true, isMobile:true});
const expression = String.raw`\lim_{n\to+\infty}\left(\frac{1}{n^2}+\frac{2}{n^2}+\ldots+\frac{n-1}{n^2}\right)`;
const yearTasks = Array.from({length:12}, (_,i) => ({
    grade:'grade-10', academicYear:'2026/2027', number:279+i, taskId:'year-'+i,
    seriesId:'s21', seriesTitle:'Серия 21', status:'Н',
    subject:i===10 ? 'МатАн' : 'Г', parts:i===10 ? ['a','b'] : [],
    description:i===10 ? 'Найдите: a) $'+expression+'$; b) $x^2$.' : 'Точки $A$ и $B$ различны.'
}));
const card = (page,n) => page.locator('#tasksContainer [data-task-key][data-number="'+n+'"]');
async function open(page,width,admin) {
    await page.setViewportSize({width,height:760});
    const errors = await setup(page,{tasks:[],yearTasks,admin,dark:admin});
    await page.goto('/matcenter.html?grade=grade-10&view=compact');
    await expect(card(page,289).locator('.mc-task-more')).toBeVisible();
    await expect(card(page,289).locator('.mc-save-task')).toBeAttached();
    return errors;
}

for (const width of [320,390]) test('phone task actions, copy, focus and scroll at '+width,async ({page})=>{
    const errors = await open(page,width,true);
    await page.evaluate(()=>{ navigator.clipboard.writeText = async s=>{ window.copied=s; }; });
    const task = card(page,289);
    await task.scrollIntoViewIfNeeded();
    const tools = task.locator('.mc-task-tools');
    const more = task.locator('.mc-task-more');
    await expect(tools.locator('.mc-task-actions')).toBeHidden();
    const aligned = () => task.evaluate(el=>{
        const nodes = el.querySelectorAll('.task-number,.mc-task-part,.mc-subject,.task-status-badge,.mc-task-more,.mc-focus-open');
        const centers = Array.from(nodes,n=>{const r=n.getBoundingClientRect();return r.top+r.height/2;});
        return Math.max(...centers)-Math.min(...centers);
    });
    await expect.poll(aligned).toBeLessThan(3);
    await more.tap();
    const sheet = page.locator('#mcTaskPanel');
    await sheet.getByText('Скопировать ссылку').tap();
    await expect(sheet).toBeHidden();
    const copied = new URL(await page.evaluate(()=>window.copied));
    expect(copied.searchParams.get('task')).toBe(model.identity({...yearTasks[10],_endpointIdx:3}));
    await task.locator('.mc-focus-open').tap();
    await expect(task).toHaveClass(/mc-focused/);
    await task.getByLabel('Вернуться к серии').tap();
    await expect(task).not.toHaveClass(/mc-focused/);
    await page.evaluate(()=>window.scrollTo({top:5000,behavior:'instant'}));
    await expect(page.locator('#scrollToTop')).toBeHidden();
    await expect(card(page,290).locator('.task-condition-toggle')).toBeInViewport();
    await expect(page.locator('#mcPhoneTop')).toBeVisible();
    await page.locator('#mcPhoneTop').tap();
    await expect.poll(()=>page.evaluate(()=>scrollY)).toBe(0);
    await card(page,279).locator('.mc-task-more').tap();
    await page.setViewportSize({width:1100,height:800});
    await expect(sheet).toBeHidden();
    await expect(more).toBeVisible();
    await more.click();
    await expect(sheet.getByText('Скопировать ссылку')).toBeVisible();
    expect(errors).toEqual([]);
});

test('one tap reveals the preview without a ring and a double tap opens focus',async ({page})=>{
    const errors = await open(page,390,true);
    const task = card(page,279);
    const text = task.locator('.task-description-inner');
    const tap = () => text.tap({position:{x:12,y:12}});
    await tap();
    await expect(task).toHaveClass(/\bopen\b/);
    await expect(task).not.toHaveClass(/mc-focused/);
    await expect(task).toHaveCSS('outline-style','none');
    await expect(task).toHaveCSS('box-shadow','none');
    await task.locator('.mc-subject').tap();
    await expect(page.locator('.mc-subject-dropdown')).toBeVisible();
    await page.keyboard.press('Escape');
    await task.locator('.task-condition-toggle').tap();
    await expect(task).not.toHaveClass(/\bopen\b/);
    await tap();
    await tap();
    await expect(task).toHaveClass(/mc-focused/);
    await expect(task.locator('.mc-board')).toBeVisible();
    await task.getByLabel('Вернуться к серии').tap();
    await expect(task).not.toHaveClass(/mc-focused/);
    const formula = text.locator('.katex .katex-html .base').first();
    await formula.tap();
    await expect(page.locator('#mcFormulaViewer')).toBeVisible();
    await page.keyboard.press('Escape');
    await formula.tap();
    await formula.tap();
    await expect(task).toHaveClass(/mc-focused/);
    await expect(page.locator('#mcFormulaViewer')).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('mobile search history can recall and delete a range by touch at 320px',async ({page})=>{
    const errors = await open(page,320,false);
    const input = page.locator('#searchInput');
    const menu = page.locator('#mcRecentSearches');
    const choices = menu.locator('.mc-recent-query');
    const cards = page.locator('#tasksContainer .task-card');
    await page.locator('#mcOpenSearch').tap();
    await input.fill('280–282');
    await expect(cards).toHaveCount(3);
    await page.locator('#mcCloseSearch').tap();
    await page.locator('#mcOpenSearch').tap();
    await expect(choices).toHaveText(['280–282']);
    await expect(menu).toBeInViewport({ratio:0.99});
    await choices.first().tap();
    await expect(input).toHaveValue('280–282');
    await expect(cards).toHaveCount(3);
    await expect(menu).toBeHidden();
    await input.fill('Найдите');
    await expect(cards).toHaveCount(1);
    await page.locator('#mcCloseSearch').tap();
    await page.locator('#mcOpenSearch').tap();
    await expect(choices).toHaveText(['Найдите','280–282']);
    await menu.getByLabel('Удалить запрос «280–282»').tap();
    await expect(choices).toHaveText(['Найдите']);
    await menu.getByLabel('Очистить историю поиска').tap();
    await input.tap();
    await expect(menu).toBeVisible();
    await expect(choices).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('closing search restores the original batch, disclosures, hint, filter and pixel offset',async ({page})=>{
    await page.setViewportSize({width:390,height:744});
    const errors = await setup(page);
    await page.goto('/matcenter.html?grade=grade-9&view=compact&status=Н');
    const cards = page.locator('#tasksContainer .task-card');
    await expect(cards.first().locator('.mc-task-more')).toBeVisible();
    await cards.nth(47).scrollIntoViewIfNeeded();
    const target = cards.nth(65);
    await target.locator('.task-condition-toggle').tap();
    await target.locator('.mc-task-more').tap();
    const sheet = page.locator('#mcTaskPanel');
    await expect(sheet.getByText('Изменить подсказку')).toHaveCount(0);
    await sheet.getByText('Показать подсказку').tap();
    await cards.nth(66).locator('.task-condition-toggle').tap();
    await target.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    await expect(target.locator('.task-hint')).toBeVisible();
    const y = (await target.boundingBox()).y;
    const normal = page.locator('#mcOpenSearch');
    const input = page.locator('#searchInput');
    await normal.tap();
    await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
    await page.locator('#mcCloseSearch').tap();
    await expect.poll(async()=>Math.abs((await target.boundingBox()).y-y)).toBeLessThan(2);
    await normal.tap();
    await input.fill('7');
    await expect(cards).toHaveCount(1);
    await page.locator('#mcFilterToggle').tap();
    await page.locator('#statusFilter').selectOption('Р');
    await page.locator('#mcFiltersPanel form button').tap();
    await expect(page.locator('.no-results-message')).toBeVisible();
    await page.locator('#mcCloseSearch').tap();
    await expect(input).toBeHidden();
    await expect(page.locator('#statusFilter')).toHaveValue('Н');
    await expect(target.locator('.task-hint')).toBeVisible();
    await expect(cards.locator('.task-condition-toggle[aria-expanded=true]')).toHaveCount(2);
    await expect.poll(async()=>Math.abs((await target.boundingBox()).y-y)).toBeLessThan(2);
    // Closing within the debounce interval must not dispatch the pending query.
    await normal.tap();
    await input.fill('777');
    await input.press('Escape');
    await expect(normal).toBeVisible();
    await expect(target).toBeInViewport();
    await expect.poll(async()=>Math.abs((await target.boundingBox()).y-y)).toBeLessThan(2);
    expect(errors).toEqual([]);
});

test('phone formulas support pinch, drag, fit, rotation and return to focus',async ({page})=>{
    const errors = await open(page,390,false);
    const task = card(page,289);
    await task.locator('.mc-focus-open').tap();
    const original = task.locator('.task-description .katex').first();
    await expect(original).toBeVisible();
    await original.tap();
    const dialog = page.locator('#mcFormulaViewer');
    const math = dialog.locator('.katex');
    await expect(dialog).toBeVisible();
    await expect(math.locator('annotation')).toHaveText(expression);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type,xs=[])=>cdp.send('Input.dispatchTouchEvent',{
        type,touchPoints:xs.map((x,id)=>({x,id,y:350}))
    });
    const width = (await math.boundingBox()).width;
    await touch('touchStart',[150,240]);
    await touch('touchMove',[80,310]);
    await touch('touchEnd');
    await expect.poll(async()=> (await math.boundingBox()).width).toBeGreaterThan(width*1.6);
    const left = (await math.boundingBox()).x;
    await touch('touchStart',[240]);
    await touch('touchMove',[130]);
    await touch('touchEnd');
    await expect.poll(async()=> (await math.boundingBox()).x).toBeLessThan(left-45);
    await dialog.getByLabel('Вписать в экран').tap();
    await expect(math).toBeInViewport({ratio:1});
    await dialog.getByLabel('Увеличить формулу').tap();
    expect((await math.boundingBox()).width).toBeGreaterThan(width);
    await page.setViewportSize({width:844,height:390});
    await expect(dialog).toBeVisible();
    await expect(math).toBeInViewport({ratio:1});
    await page.setViewportSize({width:320,height:680});
    await expect(math).toBeInViewport({ratio:1});
    await page.setViewportSize({width:390,height:760});
    await dialog.getByLabel('Закрыть формулу').tap();
    await expect(dialog).toHaveCount(0);
    await expect(task).toHaveClass(/mc-focused/);
    await expect(original.locator('annotation')).toHaveText(expression);
    await expect(task.locator('.mc-board')).toBeVisible();
    await task.getByText('Не сохранять',{exact:true}).filter({visible:true}).last().tap();
    await task.locator('.mc-ink-full').tap();
    await page.locator('#mcStudioQuestion .katex .katex-html .base').first().tap();
    await expect(math.locator('annotation')).toHaveText(expression);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.mc-studio')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.mc-studio')).toHaveCount(0);
    await page.locator('#mcOpenSearch').tap();
    await page.locator('#searchInput').fill('280');
    await expect(task).toHaveCount(0);
    await page.locator('#mcCloseSearch').tap();
    await expect(task).toHaveClass(/mc-focused/);
    await task.locator('.mc-focus-open').tap();
    await expect(task.locator('.task-condition-toggle')).toHaveAttribute('aria-expanded','false');
    expect(errors).toEqual([]);
});
