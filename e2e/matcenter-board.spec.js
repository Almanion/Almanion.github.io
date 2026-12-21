'use strict';
const {test,expect}=require('@playwright/test');
const {setup}=require('./helpers/matcenter-fixture.cjs');
const model=require('../matcenter/35-workspace-model.js');
test.use({serviceWorkers:'block'});

const yearTasks=[267,268,279,280,281].map(number=>({
    number,grade:'grade-10',taskId:'g10-2026-t'+number,academicYear:'2026/2027',
    seriesId:number<279?'s20':'s21',seriesTitle:'Серия '+(number<279?20:21),
    description:number===281?'Дано $x^2$.':'Окружность и прямая.',subject:'Г',status:number===280?'Р':'Н'
}));
const first={...yearTasks[2],_endpointIdx:3};
const url='/matcenter.html?grade=grade-10&series='+encodeURIComponent(model.seriesKey(first))+'&view=reading';
const card=(p,n)=>p.locator('#tasksContainer .task-card[data-number="'+n+'"]');
const mark=(p,n)=>card(p,n).locator('.mc-save-task');
async function toggleFavorite(p,n) {
    await card(p,n).locator('.mc-task-more').click();
    await p.locator('#mcTaskPanel button[aria-pressed]').click();
}
const cloud='mc-settings-userSettings/mc-test';
const readRemote=p=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)||'{}'),cloud);
async function open(p,width=1280) {
    await p.setViewportSize({width,height:865});
    const errors=await setup(p,{tasks:[],yearTasks,dark:width>768});
    await p.goto(url);
    await expect(mark(p,279)).toBeAttached();
    await expect(card(p,279).locator('.mc-focus-open')).toBeVisible();
    return errors;
}
async function focus(p,n=279) {
    await card(p,n).locator('.mc-focus-open').click();
    await expect(card(p,n).locator('.mc-board-tools button').first()).toBeVisible();
}
const canvas=p=>p.locator('.mc-board canvas');
const hasInk=p=>canvas(p).evaluate(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(x=>x));
async function draw(p) {
    const {x,y,width,height}=await canvas(p).boundingBox();
    await p.mouse.move(x+width*.2,y+height*.4);
    await p.mouse.down();
    await p.mouse.move(x+width*.7,y+height*.3,{steps:10});
    await p.mouse.up();
}
const saved=p=>expect(p.locator('.mc-board-label')).toHaveText(/На устройстве · [1-9]/);

for (const width of [320,1440]) {
    test('search counts, map and one-tap scope agree at '+width, async({page:p})=>{
        const errors=await open(p,width);
        await toggleFavorite(p,279);
        if (width===320) await p.locator('#mcOpenSearch').click();
        await p.locator('#searchInput').fill('Г окружность');
        await expect(p.locator('#totalTasks')).toHaveText('4');
        await expect(p.locator('#toSolveTasks')).toHaveText('3');
        await expect(p.locator('#mcFavoriteCount')).toHaveText('1');
        await expect(p.locator('#tasksContainer .task-card')).toHaveCount(4);
        await p.getByRole('button',{name:'Только серия 21'}).click();
        await expect(p.locator('#totalTasks')).toHaveText('2');
        await expect(p.locator('#toSolveTasks')).toHaveText('1');
        await expect(p.locator('#tasksContainer .task-card')).toHaveCount(2);
        if (width>768) {
            await expect(p.locator('#mcNumbers button').filter({hasText:'281'})).toBeDisabled();
            await expect(p.locator('#mcNumbers button').filter({hasText:'279'})).toBeEnabled();
        }
        await p.locator('#mcResultSummary button').click();
        await expect(p.locator('#totalTasks')).toHaveText('4');
        await p.locator('#mcFavorites').click();
        await expect(p.locator('#tasksContainer .task-card')).toHaveCount(1);
        await toggleFavorite(p,279);
        await expect(p.locator('#mcFavoriteCount')).toHaveText('0');
        await expect(p.locator('#tasksContainer .task-card')).toHaveCount(0);
        await expect(p.locator('#totalTasks')).toHaveText('4');
        if (width===320) {
            const overflow=await p.locator('#statsContainer').evaluate(bar=>{
                for (const id of ['totalTasks','toSolveTasks','unsolvedTasks','mcFavoriteCount']) {
                    document.getElementById(id).textContent='1888';
                }
                return bar.scrollWidth-bar.clientWidth;
            });
            expect(overflow).toBeLessThanOrEqual(0);
            // Exercise the fallback used on Linux even when Onest is installed locally.
            await p.addStyleTag({content:'#mcPhone #statsContainer :is(.stat-card,.stat-card span) {font-family:Arial,sans-serif !important}'});
            const clipped=await p.locator('#statsContainer').evaluate(bar=>
                [bar,...bar.querySelectorAll('.stat-card')].some(el=>
                    el.scrollWidth>el.clientWidth || el.scrollHeight>el.clientHeight));
            expect(clipped).toBe(false);
        }
        expect(await p.evaluate(()=>document.body.scrollWidth)).toBeLessThanOrEqual(width);
        expect(errors).toEqual([]);
    });
}

test('desktop title stays unclipped and centered beside the grade', async ({page}) => {
    await open(page);
    const header = page.locator('.mc-desk-bar .matcenter-page-header');
    await expect(header).toHaveCSS('overflow','visible');
    const title = await header.getByRole('heading',{name:'Матцентр'}).boundingBox();
    const grade = await page.locator('#mcGradeButton').boundingBox();
    expect(Math.abs(title.y + title.height/2 - grade.y - grade.height/2)).toBeLessThan(1);
});

test('Неразобранное stays beside Решать and includes personally solved tasks', async ({page}) => {
    const errors = await open(page,320);
    await card(page,279).locator('.task-solved-check').click();
    const solve = page.locator('#statsContainer [data-filter="to-solve"]');
    const unreviewed = page.locator('#statsContainer [data-filter="to-solve"] + [data-filter="unsolved"]');
    await expect(solve).toHaveAccessibleName('Решать 1');
    await expect(unreviewed).toHaveAccessibleName('Неразобранное 2');
    await unreviewed.click();
    await expect(page).toHaveURL(/filter=unsolved/);
    await expect(page.locator('#unsolvedContainer .task-number-label')).toHaveText(['Задача 279','Задача 281']);
    for (const width of [320,390,1440,768]) {
        await page.setViewportSize({width,height:800});
        await expect(page.locator('#mcPhone')).toBeVisible({visible:width<=768});
        await expect(unreviewed).toHaveAttribute('aria-pressed','true');
        await expect(page.locator('#mcFilterToggle')).not.toHaveClass(/mc-filtered/);
        await expect(page.locator('#mcActiveFilters button')).toHaveCount(0);
        await solve.click();
        await expect(page.locator('#toSolveContainer .task-number-label')).toHaveText(['Задача 281']);
        await expect(unreviewed).toBeInViewport({ratio:1});
        await expect(unreviewed).toHaveAttribute('aria-pressed','false');
        await unreviewed.click();
    }
    expect(errors).toEqual([]);
});

test('migrates existing favorites and syncs changes and deletions between independent browsers',async({browser,page:p})=>{
    const legacy='matcenter_favorites_v1_mc-test';
    const initial={preferences:{value:{theme:'dark'},updatedAt:7}};
    const seed=async(page,records)=>page.addInitScript(({cloud,records,legacy,task})=>{
        localStorage.setItem(cloud,JSON.stringify(records));
        localStorage.setItem(legacy,JSON.stringify([task]));
    },{cloud,records,legacy,task:model.identity(first)});
    await seed(p,initial);
    const errors=await open(p);
    await expect(mark(p,279)).toHaveAttribute('aria-pressed','true');
    await expect.poll(async()=>Object.keys(await readRemote(p))).toHaveLength(2);
    expect(await p.evaluate(k=>localStorage.getItem(k),legacy)).toBeNull();
    const remote=await readRemote(p);
    expect(remote.preferences).toEqual(initial.preferences);
    expect(JSON.stringify(remote)).not.toContain('Окружность');
    const other=await browser.newPage({serviceWorkers:'block',baseURL:new URL(p.url()).origin});
    try {
        await other.addInitScript(({cloud,remote})=>localStorage.setItem(cloud,JSON.stringify(remote)),{cloud,remote});
        const otherErrors=await open(other);
        await expect(mark(other,279)).toHaveAttribute('aria-pressed','true');
        await toggleFavorite(other,279);
        await toggleFavorite(other,280);
        await expect.poll(async()=>Object.keys(await readRemote(other))).toHaveLength(3);
        const change=await readRemote(other);
        await p.evaluate(({cloud,change})=>{
            localStorage.setItem(cloud,JSON.stringify(change));
            window.dispatchEvent(new StorageEvent('storage',{key:cloud}));
        },{cloud,change});
        await expect(mark(p,279)).toHaveAttribute('aria-pressed','false');
        await expect(mark(p,280)).toHaveAttribute('aria-pressed','true');
        await p.evaluate(()=>handlePersonalSolvedUser({uid:'another-test'}));
        await expect(mark(p,280)).toHaveAttribute('aria-pressed','false');
        await p.evaluate(()=>handlePersonalSolvedUser({uid:'guest-test',isAnonymous:true}));
        await toggleFavorite(p,281);
        expect(await p.evaluate(()=>localStorage.getItem('mc-settings-userSettings/guest-test'))).toBeNull();
        expect(await readRemote(p)).toEqual(change);
        expect([...errors,...otherErrors]).toEqual([]);
    } finally { await other.close(); }
});

test('favorites retry offline edits and a stale local list cannot resurrect a removed bookmark',async({page:p})=>{
    const errors=await open(p);
    await p.evaluate(()=>{ window.__mcFailWrites=true; });
    await toggleFavorite(p,279);
    await expect(mark(p,279)).toHaveAttribute('aria-pressed','true');
    expect(await readRemote(p)).toEqual({});
    await p.evaluate(()=>{ window.__mcFailWrites=false; window.dispatchEvent(new Event('online')); });
    await expect.poll(async()=>Object.keys(await readRemote(p))).toHaveLength(1);
    await toggleFavorite(p,279);
    await expect.poll(async()=>Object.values(await readRemote(p))[0].__sync.deleted).toBe(true);
    await p.evaluate(task=>{
        localStorage.removeItem('matcenter_favorites_sync_v2_mc-test');
        localStorage.setItem('matcenter_favorites_v1_mc-test',JSON.stringify([task]));
    },model.identity(first));
    await p.reload();
    await expect(mark(p,279)).toHaveAttribute('aria-pressed','false');
    expect(Object.values(await readRemote(p))[0].__sync.deleted).toBe(true);
    expect(errors).toEqual([]);
});

test('drawing without consent is temporary, resizes and supports history on a narrow phone',async({page:p})=>{
    const errors=await open(p,320);
    await focus(p);
    const notice=p.locator('.mc-board-consent');
    await expect(notice.locator('.mc-privacy')).toHaveText('Рисунки хранятся только в этом браузере. Очистка данных сайта удалит их.');
    await expect(notice.getByRole('spinbutton')).toHaveValue('50');
    expect(await notice.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(0);
    await notice.getByRole('button',{name:'Не сохранять'}).click();
    await expect(notice).toBeHidden();
    const colours=p.locator('.mc-board-tools .mc-ink-colour');
    await expect(colours.locator('svg circle:first-child')).toHaveCount(3);
    await expect(colours.first().locator('circle:last-child')).toBeVisible();
    await colours.nth(1).click();
    await expect(colours.first()).toHaveAttribute('aria-pressed','false');
    await expect(colours.nth(1)).toHaveAttribute('aria-pressed','true');
    await draw(p);
    expect(await hasInk(p)).toBe(true);
    await p.locator('.mc-board-tools [title="Отменить"]').click();
    expect(await hasInk(p)).toBe(false);
    await p.locator('.mc-board-tools [title="Повторить"]').click();
    expect(await hasInk(p)).toBe(true);
    await p.locator('.mc-board-tools [title="Ластик"]').click();
    await draw(p);
    expect(await hasInk(p)).toBe(false);
    await p.locator('.mc-board-tools [title="Отменить"]').click();
    await p.setViewportSize({width:540,height:865});
    await expect.poll(()=>hasInk(p)).toBe(true);
    await p.keyboard.press('ArrowRight');
    await expect(card(p,280).locator('.mc-board-tools button').first()).toBeVisible();
    expect(await hasInk(p)).toBe(false);
    await p.keyboard.press('ArrowLeft');
    await expect(card(p,279).locator('.mc-board-tools button').first()).toBeVisible();
    expect(await hasInk(p)).toBe(true);
    expect(await p.evaluate(async()=>(await indexedDB.databases()).map(x=>x.name))).not.toContain('almanion-mc-drawings-v1');
    await p.reload();
    await focus(p);
    expect(await hasInk(p)).toBe(false);
    expect(errors).toEqual([]);
});

test('device-only drawings survive reload, are isolated per task and user, and can be individually removed in Settings',async({page:p})=>{
    const errors=await open(p);
    const before=await readRemote(p);
    await focus(p);
    await draw(p);
    await p.getByRole('button',{name:'Сохранять на устройстве'}).click();
    await saved(p);
    await p.keyboard.press('ArrowRight');
    await expect(card(p,280).locator('.mc-board-tools button').first()).toBeVisible();
    expect(await hasInk(p)).toBe(false);
    await draw(p);
    await saved(p);
    expect(await readRemote(p)).toEqual(before);
    await p.reload();
    await focus(p);
    await saved(p);
    expect(await hasInk(p)).toBe(true);
    await p.locator('#settingsButtonSidebar').click();
    await p.locator('#mcBoardSettings').click();
    const dialog=p.locator('#mcBoardManager');
    await expect(dialog.locator('.mc-board-list > div')).toHaveCount(2);
    await dialog.getByRole('button',{name:'Удалить рисунок № 279'}).click();
    await dialog.getByText('Отмена').click();
    await dialog.getByRole('button',{name:'Удалить рисунок № 279'}).click();
    await dialog.getByText('Удалить навсегда').click();
    await expect(dialog.locator('.mc-board-list > div')).toHaveCount(1);
    expect(await hasInk(p)).toBe(false);
    await p.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await p.locator('.mc-focus-pages [aria-label="Следующая задача"]').click();
    await saved(p);
    expect(await hasInk(p)).toBe(true);
    await p.evaluate(()=>handlePersonalSolvedUser({uid:'someone-else'}));
    await expect(p.locator('.mc-board-consent')).toBeVisible();
    expect(await hasInk(p)).toBe(false);
    await p.reload();
    await focus(p);
    expect(await hasInk(p)).toBe(false);
    await p.keyboard.press('ArrowRight');
    await saved(p);
    expect(await hasInk(p)).toBe(true);
    expect(errors).toEqual([]);
});

test('pausing local storage preserves existing drawings without persisting later changes',async({page:p})=>{
    const errors=await open(p,390);
    await focus(p);
    await p.getByRole('button',{name:'Сохранять на устройстве'}).click();
    await draw(p);
    await saved(p);
    await p.locator('.mc-board-label').click();
    await p.locator('#mcBoardManager input[type=checkbox]').uncheck();
    await p.locator('#mcBoardManager [aria-label="Закрыть"]').click();
    await p.locator('.mc-board-tools [title="Очистить доску"]').click();
    expect(await hasInk(p)).toBe(false);
    await p.reload();
    await focus(p);
    expect(await hasInk(p)).toBe(true);
    await expect(p.locator('.mc-board-label')).toHaveText('Не сохранять');
    expect(errors).toEqual([]);
});

test('touch on the drawing surface leaves the focused task in place',async({browser})=>{
    const p=await browser.newPage({hasTouch:true,isMobile:true,serviceWorkers:'block',baseURL:test.info().project.use.baseURL});
    try {
        const errors=await open(p,390);
        await focus(p);
        await p.getByRole('button',{name:'Не сохранять'}).tap();
        await canvas(p).tap();
        expect(await hasInk(p)).toBe(true);
        await canvas(p).evaluate(el=>{
            for (const [type,x] of [['touchstart',280],['touchend',60]]) {
                const list=[new Touch({identifier:1,target:el,clientX:x,clientY:600})];
                el.dispatchEvent(new TouchEvent(type,{bubbles:true,touches:list,changedTouches:list}));
            }
        });
        await expect(card(p,279)).toHaveClass(/mc-focused/);
        expect(errors).toEqual([]);
    } finally { await p.close(); }
});

test('a failed device write keeps a visible warning and does not lose the in-memory draft',async({page:p})=>{
    await p.addInitScript(()=>Object.defineProperty(window,'indexedDB',{value:null}));
    const errors=await open(p);
    await focus(p);
    await p.getByRole('button',{name:'Сохранять на устройстве'}).click();
    await draw(p);
    await expect(p.locator('.mc-board-label')).toContainText('Не сохранено');
    await p.keyboard.press('Escape');
    await focus(p);
    await expect(p.locator('.mc-board-label')).toContainText('Не сохранено');
    expect(await hasInk(p)).toBe(true);
    expect(errors).toEqual([]);
});

test('drawing limit supports direct entry, 10 MB steps and independent profiles',async({page:p})=>{
    const errors=await open(p,390);
    await focus(p);
    const consent=p.locator('.mc-board-consent');
    const input=consent.getByRole('spinbutton');
    await expect(input).toHaveValue('50');
    await consent.getByRole('button',{name:'Увеличить на 10 МБ'}).click();
    await expect(input).toHaveValue('60');
    await consent.getByRole('button',{name:'Уменьшить на 10 МБ'}).click();
    await expect(input).toHaveValue('50');
    await input.fill('75');
    await input.press('Enter');
    await consent.getByRole('button',{name:'Сохранять на устройстве'}).click();
    await p.reload();
    await focus(p);
    await p.locator('.mc-board-label').click();
    const dialog=p.locator('#mcBoardManager');
    const edit=dialog.getByRole('spinbutton');
    await expect(edit).toHaveValue('75');
    await expect(dialog.locator('.mc-privacy')).toHaveText('Рисунки хранятся только в этом браузере. Очистка данных сайта удалит их.');
    await expect(dialog.locator('strong')).toContainText('из 75 МБ');
    await edit.fill('0');
    await edit.press('Enter');
    await expect(edit).toHaveValue('75');
    await expect(dialog.locator('.mc-board-limit small')).toBeVisible();
    await dialog.getByRole('button',{name:'Уменьшить на 10 МБ'}).click();
    await expect(edit).toHaveValue('65');
    await expect(dialog.locator('strong')).toContainText('из 65 МБ');
    await p.keyboard.press('Escape');
    await p.evaluate(()=>handlePersonalSolvedUser({uid:'another-test'}));
    await expect(consent).toBeVisible();
    await expect(input).toHaveValue('50');
    await p.reload();
    await focus(p);
    await p.locator('.mc-board-label').click();
    await expect(edit).toHaveValue('65');
    expect(errors).toEqual([]);
});

test('a reduced profile limit preserves drawings and raising it retries the open draft',async({page:p})=>{
    const errors=await open(p,320);
    await focus(p);
    await p.getByRole('button',{name:'Сохранять на устройстве'}).click();
    await p.evaluate(async()=>{
        const db=await import('/matcenter/73-drawing-store.js');
        await db.write('user-mc-test',{key:'big',number:284,grade:'10 класс'},' '.repeat(2*db.MB-2)+'[]');
    });
    const dialog=p.locator('#mcBoardManager');
    const input=dialog.getByRole('spinbutton');
    await p.locator('.mc-board-label').click();
    await expect(dialog.locator('strong')).toHaveText('Занято 2 МБ из 50 МБ');
    await input.fill('1');
    await input.press('Enter');
    await expect(dialog.locator('strong')).toHaveText('Занято 2 МБ из 1 МБ');
    await expect(dialog.locator('.mc-board-info')).toContainText('рисунки останутся');
    await expect(dialog.getByRole('button',{name:'Уменьшить на 10 МБ'})).toBeDisabled();
    expect(await dialog.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(0);
    await p.keyboard.press('Escape');
    await draw(p);
    await expect(p.locator('.mc-board-label')).toHaveText(/Лимит исчерпан/);
    expect(await hasInk(p)).toBe(true);
    await p.locator('.mc-board-label').click();
    await dialog.getByRole('button',{name:'Увеличить на 10 МБ'}).click();
    await expect(input).toHaveValue('11');
    await saved(p);
    await p.reload();
    await focus(p);
    expect(await hasInk(p)).toBe(true);
    await p.locator('.mc-board-label').click();
    await expect(dialog.locator('.mc-board-list > div')).toHaveCount(2);
    expect(errors).toEqual([]);
});

test('a drawing can use the entire profile budget and concurrent writes cannot overfill it',async({page:p})=>{
    await open(p);
    const stats=await p.evaluate(async()=>{
        const db=await import('/matcenter/73-drawing-store.js');
        const text='x'.repeat(db.MB);
        const save=(key,s=text)=>db.write('test',{key},s).catch(e=>e.message);
        db.setLimitMB('test',3);
        const big=await save(0,text.repeat(3));
        const blocked=await save(0,text.repeat(3)+'x');
        db.setLimitMB('test',1);
        const smaller=await save(0,text.repeat(2));
        await save(0,'');
        db.setLimitMB('test',3);
        const results=await Promise.all(Array.from({length:4},(_,i)=>save(i)));
        const used=db.total(await db.list('test'));
        await save(0,'');
        await save(1,'xx');
        const restored=await save(3);
        return {big,blocked,smaller,errors:results.filter(x=>typeof x==='string'),used,restored,total:db.total(await db.list('test'))};
    });
    const MB=1024**2;
    expect(stats).toEqual({big:3*MB,blocked:'owner-limit',smaller:2*MB,errors:['owner-limit'],used:3*MB,restored:MB,total:2*MB+2});
});

const full=p=>p.getByRole('button',{name:'Развернуть доску'}).click();
const holdOn=async(p,target)=>{
    const box=await target.boundingBox();
    await p.mouse.move(box.x+box.width/2,box.y+box.height/2);
    await p.mouse.down();
    await p.waitForTimeout(540);
    await p.mouse.up();
};
const strokes=p=>p.evaluate(async()=>{
    const db=await import('/matcenter/73-drawing-store.js');
    const [row]=await db.list('user-mc-test');
    return row?db.load('user-mc-test',row.key):[];
});

for (const width of [320,1280]) {
    test('a list bookmark is a separate toggle and removing the last favorite can be undone at '+width,async({page:p})=>{
        const errors=await open(p,width);
        if (width===320) {
            await p.locator('#mcPhoneView').click();
            await p.locator('#mcViewPanel [data-mode=compact]').click();
        } else await p.locator('#mcDesktopModes [data-mode=compact]').click();
        const star=mark(p,279);
        await expect(star).toHaveAttribute('title','Добавить в избранное');
        const more=card(p,279).locator('.mc-task-more');
        const option=p.locator('#mcTaskPanel button[aria-pressed]');
        if (width===320) await more.click();
        else await more.press('Space');
        await expect(option).toHaveText('Добавить в избранное');
        await expect(option.locator('.mc-bookmark-check')).toBeHidden();
        await option.press('Enter');
        await expect(star).toHaveAttribute('aria-pressed','true');
        await expect(star).toHaveAttribute('title','Убрать из избранного');
        await more.click();
        await expect(option).toHaveText('Убрать из избранного');
        await expect(option.locator('.mc-bookmark-check')).toBeVisible();
        await p.keyboard.press('Escape');
        await expect(more).toBeFocused();
        await expect(card(p,279)).not.toHaveClass(/\bopen\b|mc-focused|user-solved/);
        await expect(p.locator('#mcFavoriteCount')).toHaveText('1');
        await p.locator('#mcFavorites').click();
        await toggleFavorite(p,279);
        await expect(star).toHaveCount(0);
        const undo=p.locator('#mcUndo');
        await expect(undo).toContainText('Закладка № 279 снята');
        const note=await undo.boundingBox();
        expect(note.x).toBeGreaterThanOrEqual(0);
        expect(note.x+note.width).toBeLessThanOrEqual(width);
        await undo.getByText('Отменить').click();
        await expect(undo).toBeHidden();
        await expect(star).toHaveAttribute('aria-pressed','true');
        await p.reload();
        await expect(star).toHaveAttribute('aria-pressed','true');
        expect(errors).toEqual([]);
    });

    test('map previews, favorite flags and mixed numeric queries at '+width,async({page:p})=>{
        const errors=await open(p,width);
        await toggleFavorite(p,279);
        if (width===320) await p.locator('#mcChooseNumber').click();
        const grid=p.locator('#mcNumbers');
        await expect(grid.locator('.mc-starred')).toHaveText('279');
        const n=grid.locator('button').filter({hasText:'281'});
        await holdOn(p,n);
        const preview=p.locator('.mc-preview');
        await expect(preview).toBeVisible();
        await expect(preview.locator('strong')).toContainText('281');
        await expect(preview.locator('.katex').first()).toBeVisible();
        await p.keyboard.press('Escape');
        await expect(n).toBeVisible();
        await n.press('Shift+Enter');
        await preview.getByText('Открыть задачу').click();
        await expect(preview).toHaveCount(0);
        await expect(card(p,281)).toBeInViewport();
        if (width===320) await p.locator('#mcOpenSearch').click();
        const input=p.locator('#searchInput');
        await input.fill('Г 267–268, 281');
        await expect(p.locator('#totalTasks')).toHaveText('3');
        await expect(card(p,279)).toHaveCount(0);
        await expect(card(p,267)).toBeVisible();
        await input.fill('279,280, 281,279');
        await expect(p.locator('#totalTasks')).toHaveText('3');
        await expect(card(p,267)).toHaveCount(0);
        await expect(card(p,279)).toBeVisible();
        expect(errors).toEqual([]);
    });

    test('full board preserves task, strokes, dialog order and history at '+width,async({page:p})=>{
        const errors=await open(p,width);
        await focus(p,281);
        await p.locator('.mc-consent-actions button').last().click();
        await draw(p);
        const row=p.locator('.mc-board-tools');
        const expand=row.locator('.mc-ink-clear + .mc-ink-full');
        await expect(expand).toHaveAccessibleName('Развернуть доску');
        await expect(p.locator('.mc-board-head .mc-ink-full')).toHaveCount(0);
        expect(await row.evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
        const trashBox=await row.locator('.mc-ink-clear').boundingBox();
        const expandBox=await expand.boundingBox();
        expect(expandBox.y).toBe(trashBox.y);
        expect(expandBox.x-trashBox.x-trashBox.width).toBeGreaterThanOrEqual(6);
        await full(p);
        const studio=p.locator('.mc-studio');
        await expect(expand).toHaveAccessibleName('Свернуть доску');
        await expect(studio.locator('.katex').first()).toBeVisible();
        const text=studio.locator('.mc-question-text');
        const gap=await text.boundingBox();
        let board=await canvas(p).boundingBox();
        if (width>768) {
            expect(gap.x+gap.width).toBeLessThan(board.x);
            await studio.locator('.mc-board-split').click();
            board=await canvas(p).boundingBox();
            expect((await text.boundingBox()).y).toBeLessThan(board.y);
        }
        expect(await hasInk(p)).toBe(true);
        await studio.locator('.mc-topic').click();
        await expect(text).toBeHidden();
        expect((await canvas(p).boundingBox()).height).toBeGreaterThan(board.height);
        expect(await studio.evaluate(e=>e.scrollWidth-e.clientWidth)).toBe(0);
        await studio.locator('.mc-board-label').click();
        await expect(p.locator('#mcBoardManager')).toBeVisible();
        await p.keyboard.press('Escape');
        await p.keyboard.press('ArrowRight');
        await expect(studio).toBeVisible();
        await p.locator('.mc-ink-undo').click();
        expect(await hasInk(p)).toBe(false);
        await p.keyboard.press('Escape');
        await expect(studio).toHaveCount(0);
        await expect(card(p,281)).toHaveClass(/mc-focused/);
        await p.locator('.mc-ink-redo').click();
        expect(await hasInk(p)).toBe(true);
        await expand.click();
        await expect(expand).toHaveAccessibleName('Свернуть доску');
        await expand.click();
        await expect(expand).toHaveAccessibleName('Развернуть доску');
        await expect(expand).toBeFocused();
        expect(await hasInk(p)).toBe(true);
        await holdOn(p,p.locator('.mc-focus-pages button').filter({hasText:'280'}));
        await expect(p.locator('.mc-preview strong')).toContainText('280');
        await p.keyboard.press('Escape');
        await expect(card(p,281)).toHaveClass(/mc-focused/);
        expect(errors).toEqual([]);
    });
}

test('drawing tools recognize only held lines and circles and remember paper and per-colour width',async({page:p})=>{
    const errors=await open(p,390);
    await focus(p);
    await p.locator('.mc-consent-actions button').first().click();
    await full(p);
    const blue=p.locator('.mc-ink-colour').nth(1);
    await holdOn(p,blue);
    const menu=p.locator('.mc-pen-menu');
    await menu.getByRole('button',{name:'9 пкс'}).click();
    await menu.getByText('Клетка').click();
    await menu.getByText('Клетка').press('Escape');
    await expect(canvas(p)).toHaveAttribute('data-paper','grid');
    const b=await canvas(p).boundingBox();
    async function shape(points,hold=true) {
        for (const [i,[x,y]] of points.entries()) {
            await p.mouse.move(b.x+x,b.y+y);
            if (!i) await p.mouse.down();
        }
        if (hold) await p.waitForTimeout(580);
        await p.mouse.up();
        await saved(p);
    }
    const line=[[48,35],[96,41],[130,43],[225,36]];
    await shape(line);
    await p.locator('.mc-ink-colour').first().click();
    await shape(line,false);
    await shape(Array.from({length:41},(_,i)=>[162+70*Math.cos(i*Math.PI/20),220+72*Math.sin(i*Math.PI/20)]));
    await shape([[40,120],[100,130],[82,90],[52,94],[45,101]]);
    const [straight,free,circle,scribble]=await strokes(p);
    expect(straight[0]).toBe(1);
    expect(straight[1]).toBeGreaterThan(3*free[1]);
    expect(straight).toHaveLength(6);
    expect(free.length).toBeGreaterThan(6);
    expect(circle.length).toBeGreaterThan(100);
    expect(circle.slice(2,4)).toEqual(circle.slice(-2));
    expect(scribble).toHaveLength(12);
    await p.reload();
    await focus(p);
    await expect(canvas(p)).toHaveAttribute('data-paper','grid');
    await blue.press('Shift+Enter');
    await expect(menu.getByRole('button',{name:'9 пкс'})).toHaveAttribute('aria-pressed','true');
    await menu.getByText('Чистый').click();
    await expect(canvas(p)).toHaveAttribute('data-paper','blank');
    expect(errors).toEqual([]);
});

test('pinching cancels ink, real touch panning works, a pen preempts the palm and manual input can override it',async({browser})=>{
    const p=await browser.newPage({hasTouch:true,isMobile:true,serviceWorkers:'block',baseURL:test.info().project.use.baseURL});
    try {
        const errors=await open(p,390);
        const cdp=await p.context().newCDPSession(p);
        async function touchHold(target) {
            const r=await target.boundingBox();
            await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:r.x+r.width/2,y:r.y+r.height/2}]});
            await p.waitForTimeout(570);
            await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        }
        await p.locator('#mcChooseNumber').tap();
        await touchHold(p.locator('#mcNumbers button').last());
        await expect(p.locator('.mc-preview strong')).toContainText('281');
        await p.locator('.mc-preview [aria-label="Закрыть"]').tap({timeout:3000});
        await p.locator('#mcNumbersPanel form button').tap();
        await focus(p);
        await p.locator('.mc-consent-actions button').first().tap();
        await full(p);
        await touchHold(p.locator('.mc-ink-colour').last());
        await p.locator('.mc-pen-menu [aria-label="Готово"]').tap({timeout:3000});
        await expect(p.locator('.mc-ink-colour').last()).toHaveAttribute('aria-pressed','true');
        const box=await canvas(p).boundingBox();
        const gesture=(type,points)=>cdp.send('Input.dispatchTouchEvent',{
            type,touchPoints:points.map(([x,y],id)=>({x:box.x+x,y:box.y+y,id}))
        });
        await gesture('touchStart',[[130,200],[230,200]]);
        await gesture('touchMove',[[80,200],[280,200]]);
        await gesture('touchMove',[[90,260],[290,260]]);
        await gesture('touchEnd',[]);
        const fit=p.locator('[title="Показать весь рисунок"]');
        await expect(fit).toHaveText('200%');
        expect(await hasInk(p)).toBe(false);
        await fit.tap();
        await expect(fit).toHaveText('100%');
        await p.locator('[title="Приблизить"]').tap();
        await expect(fit).toHaveText('125%');
        await p.locator('[title="Отдалить"]').tap();
        await expect(fit).toHaveText('100%');
        await canvas(p).evaluate(el=>{
            const {left,top}=el.getBoundingClientRect();
            const point=(type,id,x)=>el.dispatchEvent(new PointerEvent('pointer'+type,{
                pointerId:id,pointerType:id===2?'pen':'touch',button:0,clientX:left+x,clientY:top+102
            }));
            point('down',1,23);
            point('move',1,61);
            point('down',2,80);
            point('down',3,89);
            point('up',3,110);
            point('move',2,120);
            point('up',2,140);
            point('up',1,61);
        });
        await saved(p);
        await canvas(p).tap();
        await expect(p.locator('.mc-pen-on')).toBeVisible();
        const lines=await strokes(p);
        expect(lines.length).toBe(1);
        expect(lines[0][2]).toBeGreaterThan(180);
        const changeInput=async input=>{
            await p.locator('.mc-board-head [aria-label="Настроить доску"]').tap();
            await p.locator('.mc-pen-menu').getByRole('button',{name:input,exact:true}).tap();
            await p.locator('.mc-pen-menu [aria-label="Готово"]').tap();
        };
        await changeInput('Все');
        await canvas(p).tap();
        await saved(p);
        await expect.poll(async()=>(await strokes(p)).length).toBe(2);
        await changeInput('Стилус');
        await canvas(p).tap();
        await draw(p);
        expect(await strokes(p)).toHaveLength(2);
        await p.setViewportSize({width:800,height:360});
        await expect.poll(async()=>(await canvas(p).boundingBox()).height).toBeGreaterThan(210);
        expect(await hasInk(p)).toBe(true);
        expect(errors).toEqual([]);
    } finally { await p.close(); }
});

test('PNG includes off-screen ink and the ZIP contains both permanent and temporary drawings',async({page:p})=>{
    const errors=await open(p);
    const fs=require('node:fs/promises');
    const {PNG}=require('pngjs');
    const file=async(control,extension)=>{
        const [item]=await Promise.all([p.waitForEvent('download'),control.click()]);
        expect(item.suggestedFilename()).toMatch(extension);
        return fs.readFile(await item.path());
    };
    const before=await readRemote(p);
    await focus(p);
    await p.locator('.mc-consent-actions button').first().click();
    await draw(p);
    await saved(p);
    await full(p);
    const photo=p.locator('.mc-board-head [title="Скачать рисунок в PNG"]');
    const original=await file(photo,/279\.png$/);
    const image=PNG.sync.read(original);
    expect(image.width).toBeGreaterThan(500);
    expect([...image.data.subarray(0,4)]).toEqual([255,255,255,255]);
    expect(image.data.some(value=>value<60)).toBe(true);
    await p.locator('[title="Приблизить"]').click();
    await p.locator('[title="Перемещать холст"]').click();
    await draw(p);
    expect((await file(photo,/279\.png$/)).equals(original)).toBe(true);
    await p.keyboard.press('Escape');
    await p.locator('.mc-board-label').click();
    await p.locator('#mcBoardManager input[type=checkbox]').uncheck();
    await p.keyboard.press('Escape');
    await p.keyboard.press('ArrowRight');
    await expect(card(p,280).locator('.mc-board-tools button').first()).toBeVisible();
    await p.locator('.mc-ink-colour').last().click();
    await draw(p);
    const second=await file(photo,/280\.png$/);
    await p.locator('.mc-board-label').click();
    const manager=p.locator('#mcBoardManager');
    const copy=await file(manager.getByRole('button',{name:'Скачать рисунок № 279 в PNG'}),/279\.png$/);
    expect(copy.equals(original)).toBe(true);
    const zip=await file(manager.locator('.mc-zip'),/\.zip$/);
    const end=zip.length-22;
    expect(zip.readUInt32LE(end)).toBe(0x06054b50);
    expect(zip.readUInt16LE(end+10)).toBe(2);
    let at=zip.readUInt32LE(end+16);
    const names=[];
    for (let i=0;i<2;i++) {
        expect(zip.readUInt32LE(at)).toBe(0x02014b50);
        const len=zip.readUInt16LE(at+28);
        const name=zip.toString('utf8',at+46,at+46+len);
        const offset=zip.readUInt32LE(at+42);
        expect(zip.readUInt32LE(offset)).toBe(0x04034b50);
        const start=offset+30+len;
        const data=zip.subarray(start,start+zip.readUInt32LE(at+20));
        expect(data.equals(name.endsWith('279.png')?original:second)).toBe(true);
        names.push(name.slice(-7));
        at+=46+len;
    }
    expect(names.sort()).toEqual(['279.png','280.png']);
    expect(await readRemote(p)).toEqual(before);
    expect(errors).toEqual([]);
});
