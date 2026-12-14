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
const cloud='mc-settings-userSettings/mc-test';
const readRemote=p=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)||'{}'),cloud);
async function open(p,width=1280) {
    await p.setViewportSize({width,height:865});
    const errors=await setup(p,{tasks:[],yearTasks,dark:width>768});
    await p.goto(url);
    await expect(mark(p,279)).toBeVisible();
    return errors;
}
async function focus(p,n=279) {
    await card(p,n).locator(p.viewportSize().width<=768?'.mc-number-focus':'.mc-focus-open').click();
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
        await mark(p,279).click();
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
        await mark(p,279).click();
        await expect(p.locator('#mcFavoriteCount')).toHaveText('0');
        await expect(p.locator('#tasksContainer .task-card')).toHaveCount(0);
        await expect(p.locator('#totalTasks')).toHaveText('4');
        if (width===320) {
            const overflow=await p.locator('#statsContainer').evaluate(bar=>{
                for (const id of ['totalTasks','toSolveTasks','mcFavoriteCount']) {
                    document.getElementById(id).textContent='1888';
                }
                return bar.scrollWidth-bar.clientWidth;
            });
            expect(overflow).toBeLessThanOrEqual(0);
        }
        expect(await p.evaluate(()=>document.body.scrollWidth)).toBeLessThanOrEqual(width);
        expect(errors).toEqual([]);
    });
}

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
        await mark(other,279).click();
        await mark(other,280).click();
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
        await mark(p,281).click();
        expect(await p.evaluate(()=>localStorage.getItem('mc-settings-userSettings/guest-test'))).toBeNull();
        expect(await readRemote(p)).toEqual(change);
        expect([...errors,...otherErrors]).toEqual([]);
    } finally { await other.close(); }
});

test('favorites retry offline edits and a stale local list cannot resurrect a removed bookmark',async({page:p})=>{
    const errors=await open(p);
    await p.evaluate(()=>{ window.__mcFailWrites=true; });
    await mark(p,279).click();
    await expect(mark(p,279)).toHaveAttribute('aria-pressed','true');
    expect(await readRemote(p)).toEqual({});
    await p.evaluate(()=>{ window.__mcFailWrites=false; window.dispatchEvent(new Event('online')); });
    await expect.poll(async()=>Object.keys(await readRemote(p))).toHaveLength(1);
    await mark(p,279).click();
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
