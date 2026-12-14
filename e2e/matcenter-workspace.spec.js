'use strict';
const { test, expect } = require('@playwright/test');
const model = require('../matcenter/35-workspace-model.js');
test.use({ serviceWorkers: 'block' });
const legacy = Array.from({ length: 130 }, (_, i) => ({ number: i + 1, grade: 'grade-9',
    description: `Условие задачи ${i + 1}: найдите радиус окружности. $x^2=4$.`, hint: 'Закрытая подсказка', status: 'Н' }));
const future = [1, 2].flatMap(s => [1, 2, 12].map(number => ({ number, grade: 'grade-10',
    description: `Будущая задача ${number}: две окружности радиуса $r=2$.`, hint: 'Не открывать автоматически', status: 'Н',
    taskId: `new-${s}-${number}`, seriesId: `2026-${s}`, seriesTitle: `Серия ${s}. Геометрия`, seriesDate: `2026-09-${25 + s}` })));
const summer = [{ number: 1, description: 'Летняя задача', grade: 'grade-summer-9-10' }];
const camp = [1, 134].map(number => ({ number, description: `Лагерная задача ${number}: $x^2+1$.`, grade: 'grade-camp-2026',
    taskId: `camp-2026-t${String(number).padStart(3,'0')}`, seriesId: number === 1 ? 'camp-2026-add-01' : 'camp-2026-add-17',
    seriesTitle: number === 1 ? 'Добавка №1. 8 августа 2026 года.' : 'Добавка №17. 27 августа 2026 года.',
    seriesDate: number === 1 ? '2026-08-08' : '2026-08-27' }));

async function setup(page, options = {}) {
    const errors = [];
    let accessGranted = options.allowed !== false;
    if (options.signedOut) accessGranted = false;
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.hostname === 'script.google.com') {
            const data = JSON.parse(route.request().postData() || '{}');
            if (data.action === 'authorizeAccount') {
                accessGranted = data.password === 'guest-test-password';
                return route.fulfill({json: {success: accessGranted, allowed: accessGranted, isAdmin: false,
                    ...(accessGranted ? {} : {error: 'Неверный пароль'})}});
            }
            const tasks = url.pathname.includes('AKfycbw_') ? summer : (options.tasks || [...legacy, ...future]);
            return route.fulfill({ json: data.action === 'capabilities' ? { success: true, authVersion: options.authVersion || 3 }
                : data.action === 'accessStatus' ? { success: true, allowed: accessGranted, isAdmin: !!options.admin }
                : { success: true, tasks: data.action === 'campTasks' ? (options.campTasks || camp)
                    : data.action === 'academicYearTasks' ? (options.yearTasks || []) : tasks, isAdmin: !!options.admin } });
        }
        if (['127.0.0.1', 'localhost'].includes(url.hostname)) {
            if (/\/(firebase-analytics|analytics)\.js$/.test(url.pathname) || (/\/account\.js$/.test(url.pathname) && !options.realAccount)) return route.fulfill({ contentType: 'application/javascript', body: '' });
            return route.continue();
        }
        return route.abort();
    });
    await page.addInitScript(({ home, dark, old, signedOut }) => {
        if (!sessionStorage.getItem('mc-test-initialized')) {
            localStorage.setItem('almanion:visual-defaults:2026-09-05-v1', '1');
            localStorage.setItem('siteSettings', JSON.stringify({ experimental: !old, theme: dark ? 'dark' : 'light', expTheme: dark ? 'dark' : 'light', expMode: 'prism', expDark: !!dark, animationLevel: 'off' }));
            if (home) localStorage.setItem('homeGrade', home);
            sessionStorage.setItem('mc-test-initialized', '1');
        }
        const user = { uid: 'mc-test', email: 'test@example.com', getIdToken: async () => 'test-token' };
        const guest = { uid: 'mc-guest', isAnonymous: true, getIdToken: async () => 'guest-token' };
        const authListeners = new Set();
        const notify = () => authListeners.forEach(callback => callback(auth.currentUser));
        const auth = { currentUser: signedOut ? (localStorage.getItem('mc-test-guest') ? guest : null) : user,
            async signInAnonymously() { auth.currentUser = guest; localStorage.setItem('mc-test-guest', '1'); notify(); return {user:guest}; },
            async signOut() { auth.currentUser = null; localStorage.removeItem('mc-test-guest'); notify(); },
            onAuthStateChanged(callback) { authListeners.add(callback); setTimeout(() => callback(auth.currentUser), 0); return () => authListeners.delete(callback); } };
        let data = JSON.parse(localStorage.getItem('mc-test-remote') || '{"grade-9__12":{"solved":true,"updatedAt":1}}');
        const callbacks = new Set();
        const snapshot = () => ({ val: () => data });
        const ref = { once: async () => snapshot(), on(_event, callback) { callbacks.add(callback); setTimeout(() => callback(snapshot()), 0); },
            off() { callbacks.clear(); }, async update(patch) { if(window.__mcFailWrites) throw new Error('Test offline'); Object.assign(data, patch); localStorage.setItem('mc-test-remote', JSON.stringify(data)); callbacks.forEach(c => c(snapshot())); },
            child(key) { return { once: async () => ({ val: () => data[key] }), set: async value => ref.update({ [key]: value }) }; } };
        const database = () => ({ ref: () => ref });
        database.ServerValue = { TIMESTAMP: 1 };
        const authFactory = () => auth;
        authFactory.Auth = { Persistence: { LOCAL: 'local', SESSION: 'session', NONE: 'none' } };
        auth.setPersistence = async () => {};
        window.firebase = { apps: [{}], app: () => ({ options: {} }), initializeApp() {}, auth: authFactory, database };
    }, options);
    return errors;
}
async function ready(page) {
    await expect(page.locator('#authOverlay')).toBeHidden();
    await expect(page.locator('#tasksContainer .task-card').first()).toBeVisible();
    await expect(page.locator('body')).toHaveClass(/mc-nav-ready/);
}

const mobileMenuToggle = page => page.locator('#expBottomNav [aria-controls="sidebar"]:visible, #menuToggle:visible').first();

async function openMatcenterMenu(page) {
    if (page.viewportSize().width <= 768) {
        await mobileMenuToggle(page).click();
        await expect(page.locator('#sidebar')).toHaveClass(/\bopen\b/);
    }
}

for (const width of [1280, 375]) {
    test(`password entry without registration, rejection and session restore at ${width}px`, async ({page}) => {
        await page.setViewportSize({width,height:800});
        const errors = await setup(page,{signedOut:true});
        const sent = [];
        page.on('request', request => {
            if (new URL(request.url()).hostname === 'script.google.com') sent.push({url:request.url(),data:JSON.parse(request.postData() || '{}')});
        });
        await page.goto('/matcenter.html?grade=grade-10');
        await expect(page.locator('#authTitle')).toHaveText('Введите пароль');
        await expect(page.locator('#passwordInput')).toBeVisible();
        await expect(page.locator('#matcenterAccountLogin')).toBeVisible();
        await expect(page.locator('#matcenterAccountNote')).toBeHidden();
        expect(await page.evaluate(() => firebase.auth().currentUser)).toBeNull();
        await page.locator('#passwordInput').fill('wrong-password');
        await page.locator('#authSubmit').click();
        await expect(page.locator('#authError')).toContainText('Неверный пароль');
        await expect(page.locator('#authOverlay')).toBeVisible();
        await expect(page.locator('#authTitle')).toHaveText('Введите пароль');
        await page.locator('#passwordInput').fill('guest-test-password');
        await page.locator('#authSubmit').click();
        await ready(page);
        expect(await page.evaluate(() => firebase.auth().currentUser.isAnonymous)).toBe(true);
        await expect.poll(() => sent.some(r => r.data.action === 'authorizeAccount' && r.data.idToken === 'guest-token')).toBe(true);
        expect(sent.every(r=>!r.url.includes('password') && !r.url.includes('token='))).toBe(true);
        expect(await page.evaluate(() => JSON.stringify({...localStorage}))).not.toContain('guest-test-password');
        const authorizations = sent.filter(r=>r.data.action==='authorizeAccount').length;
        await page.reload(); await ready(page);
        expect(sent.filter(r=>r.data.action==='authorizeAccount')).toHaveLength(authorizations);
        expect(errors).toEqual([]);
    });
}

test('password entry preserves an existing registered account', async ({page}) => {
    const errors = await setup(page,{allowed:false});
    await page.goto('/matcenter.html?grade=grade-10');
    await expect(page.locator('#authTitle')).toHaveText('Подтвердите доступ');
    await page.locator('#passwordInput').fill('guest-test-password');
    await page.locator('#authSubmit').click(); await ready(page);
    expect(await page.evaluate(() => firebase.auth().currentUser.uid)).toBe('mc-test');
    expect(await page.evaluate(() => localStorage.getItem('mc-test-guest'))).toBeNull();
    expect(errors).toEqual([]);
});

test('guest password session keeps the real account sign-in available', async ({page}) => {
    const errors = await setup(page,{signedOut:true,realAccount:true});
    await page.goto('/matcenter.html?grade=grade-10');
    await expect(page.locator('#passwordInput')).toBeVisible();
    await page.locator('#passwordInput').fill('guest-test-password');
    await page.locator('#authSubmit').click(); await ready(page);
    await expect(page.locator('#accountBtn')).toHaveAttribute('aria-label', 'Войти в аккаунт');
    await page.locator('#accountBtn').click();
    await expect(page.locator('#accForm')).toBeVisible();
    expect(errors).toEqual([]);
});

test('published HTML must not reuse the old cached Matcenter runtime for printing',async({page})=>{
    const errors=await setup(page);
    await page.route('**/matcenter/runtime.js?v=20261206-2',route=>route.fulfill({contentType:'application/javascript',
        body:'window.MatcenterRuntime={ensure:()=>Promise.reject(new Error("Stale cached runtime"))};'}));
    await page.goto('/matcenter.html?grade=grade-10'); await ready(page);
    await expect(page.locator('script[src^="matcenter/runtime.js"]')).toHaveAttribute('src','matcenter/runtime.js?v=20261214-2');
    await page.locator('#mcPrintButton').click();
    await expect(page.locator('#mcPrintDialog')).toBeVisible();
    await expect(page.locator('script[data-matcenter-feature="print"]')).toHaveAttribute('src','matcenter/75-print.js?v=20261129-1');
    expect(errors).toEqual([]);
});

test('series printing keeps every original condition and number, ignores filters and does not alter marks', async ({page}) => {
    const yearTasks = [25,16,19].map(number => ({number,numberText:String(number),grade:'grade-10',academicYear:'2026/2027',
        taskId:`print-${number}`,seriesId:'print-series',seriesTitle:'Серия 2',description:`Условие ${number}: $x^2=4$.`,hint:'СЕКРЕТНАЯ ПОДСКАЗКА',status:number===19?'Н':'Р'}));
    const errors = await setup(page,{tasks:[],yearTasks});
    await page.goto('/matcenter.html?grade=grade-10'); await ready(page);
    expect(await page.evaluate(() => !!window.MatcenterSeriesPrint)).toBe(false);
    await page.locator('#mcSeriesSelect').selectOption({label:'Серия 2'});
    await page.locator('#searchInput').fill('16');
    await expect(page.locator('#tasksContainer .task-card')).toHaveCount(1);
    const marks = await page.evaluate(() => localStorage.getItem('mc-test-remote'));
    await page.locator('#mcPrintButton').click();
    await expect(page.locator('#mcPrintDialog')).toBeVisible();
    await expect(page.locator('#mcPrintCount')).toContainText('3 задачи');
    await page.evaluate(() => { window.AlmanionPdfDownload = {generateHandouts:async(handouts,title,options)=>{
        window.__printSnapshot={handouts,title,options}; return new Blob(['%PDF-fixture'],{type:'application/pdf'});
    }}; });
    await page.locator('[data-mc-print-action="preview"]').click();
    await expect(page.locator('#mcPrintPreview')).toBeVisible();
    const snapshot = await page.evaluate(() => window.__printSnapshot);
    expect(snapshot.handouts).toEqual([{heading:'',tasks:yearTasks.slice().sort((a,b)=>a.number-b.number).map(({number,numberText,description})=>({number,numberText,description}))}]);
    expect(snapshot.options).toEqual({autoPrint:false});
    expect(JSON.stringify(snapshot)).not.toContain('СЕКРЕТНАЯ');
    await page.keyboard.press('Escape');
    await expect(page.locator('#mcPrintDialog')).toBeHidden();
    await expect(page.locator('#mcPrintFrame')).toHaveAttribute('src','about:blank');
    await expect(page.locator('#tasksContainer .task-card')).toHaveCount(1);
    expect(await page.evaluate(() => localStorage.getItem('mc-test-remote'))).toBe(marks);
    await expect(page.locator('#mcPrintButton')).toBeFocused();
    expect(errors).toEqual([]);
});

test('multiple series print in list order and unreviewed tasks can be excluded individually',async({page})=>{
    const yearTasks = [
        {number:16,seriesId:'s2',seriesTitle:'Серия 2',status:'Н'},
        {number:17,seriesId:'s2',seriesTitle:'Серия 2',status:'Р'},
        {number:110,seriesId:'s12',seriesTitle:'Серия 12',status:'От'},
        {number:111,seriesId:'s12',seriesTitle:'Серия 12',status:'П'},
        {number:112,seriesId:'s12',seriesTitle:'Серия 12',status:'Р'}
    ].map(t=>({...t,numberText:String(t.number),taskId:'print-'+t.number,grade:'grade-10',academicYear:'2026/2027',description:'Условие '+t.number+'.',hint:'НЕ ПЕЧАТАТЬ'}));
    const errors=await setup(page,{tasks:[],yearTasks});
    await page.goto('/matcenter.html?grade=grade-10');await ready(page);
    await page.locator('.task-card').filter({has:page.getByText('Задача 16',{exact:true})}).locator('.task-solved-check').click();
    const marks=await page.evaluate(()=>localStorage.getItem('mc-test-remote'));
    await page.locator('#mcSeriesSelect').selectOption({label:'Серия 2'});
    await page.locator('#searchInput').fill('16');
    await page.locator('#mcPrintButton').click();
    await expect(page.getByRole('checkbox',{name:'Серия 2',exact:true})).toBeChecked();
    await page.locator('#mcPrintClear').click();
    await expect(page.locator('[data-mc-print-action="preview"]')).toBeDisabled();
    await page.locator('#mcPrintSelectAll').click();
    await expect(page.locator('#mcPrintSeries input:checked')).toHaveCount(2);
    await page.getByRole('checkbox',{name:'Серия 12',exact:true}).check();
    await page.evaluate(()=>{window.AlmanionPdfDownload={generateHandouts:async(handouts,title,options)=>{
        window.__printSnapshot={handouts,title,options};return new Blob(['test'],{type:'application/pdf'});
    }}});
    await page.locator('[data-mc-print-action="preview"]').click();
    await expect(page.locator('#mcPrintPreview')).toBeVisible();
    expect(await page.evaluate(()=>window.__printSnapshot.handouts.map(h=>h.tasks.map(t=>t.number)))).toEqual([[110,111,112],[16,17]]);
    await page.getByRole('button',{name:'Назад',exact:true}).click();

    const newerSeries = page.getByRole('checkbox', {name:'Серия 12', exact:true});
    await page.getByRole('button',{name:'Состав — Серия 12',exact:true}).click();
    await page.getByRole('checkbox',{name:'Задача 111',exact:true}).uncheck();
    await expect(newerSeries).toHaveJSProperty('indeterminate',true);
    await page.getByRole('button',{name:'Состав — Серия 2',exact:true}).click();
    await expect(page.getByRole('group',{name:'Задачи — Серия 12',exact:true})).toBeHidden();
    await page.getByRole('checkbox',{name:'Задача 17',exact:true}).uncheck();
    await page.getByRole('checkbox',{name:'Задача 16',exact:true}).uncheck();
    await expect(page.getByRole('checkbox',{name:'Серия 2',exact:true})).not.toBeChecked();
    await expect(page.locator('#mcPrintCount')).toHaveText('2 задачи');
    await page.locator('[data-mc-print-action="preview"]').click();
    await expect(page.locator('#mcPrintPreview')).toBeVisible();
    expect(await page.evaluate(()=>window.__printSnapshot.handouts.map(h=>h.tasks.map(t=>t.number)))).toEqual([[110,112]]);
    await page.getByRole('button',{name:'Назад',exact:true}).click();
    await page.locator('#mcPrintSelectAll').click();
    await expect(newerSeries).toBeChecked();
    await expect(newerSeries).toHaveJSProperty('indeterminate',false);
    await expect(page.getByRole('checkbox',{name:'Задача 16',exact:true})).toBeChecked();

    await page.getByRole('radio',{name:'Неразобранные',exact:true}).check();
    await expect(page.locator('#mcPrintSeriesSelection')).toBeHidden();
    await expect(page.locator('#mcPrintTaskList input:checked')).toHaveCount(3);
    await expect(page.locator('#mcPrintCount')).toHaveText('3 задачи');
    const search = page.getByRole('searchbox',{name:'Номера задач'});
    const excluded = page.getByRole('checkbox',{name:'Задача 110 · Серия 12',exact:true});
    await search.fill('110–112');
    await expect(page.locator('#mcPrintTaskList input')).toHaveCount(2);
    await excluded.uncheck();
    await expect(page.locator('#mcPrintCount')).toHaveText('2 задачи');
    await page.getByRole('radio',{name:'Задачи',exact:true}).check();
    await excluded.check();
    await page.getByRole('radio',{name:'Неразобранные',exact:true}).check();
    await expect(excluded).not.toBeChecked();
    await expect(page.locator('#mcPrintCount')).toHaveText('2 задачи');
    await page.locator('[data-mc-print-action="preview"]').click();
    await expect(page.locator('#mcPrintPreview')).toBeVisible();
    const snapshot=await page.evaluate(()=>window.__printSnapshot);
    expect(snapshot.handouts[0].tasks.map(t=>t.number)).toEqual([16,111]);
    expect(snapshot.handouts[0].tasks.every(t=>Object.keys(t).sort().join(',')==='description,number,numberText')).toBe(true);
    expect(JSON.stringify(snapshot)).not.toContain('НЕ ПЕЧАТАТЬ');
    expect(await page.evaluate(()=>localStorage.getItem('mc-test-remote'))).toBe(marks);
    await page.getByRole('button',{name:'Назад',exact:true}).click();
    await page.locator('#mcPrintClearPicked').click();
    await expect(page.locator('[data-mc-print-action="preview"]')).toBeDisabled();
    await expect(page.locator('#mcPrintCount')).toHaveText('Выберите задачи для печати.');
    await page.getByRole('button',{name:'Выбрать все',exact:true}).click();
    await expect(page.locator('#mcPrintTaskList input:checked')).toHaveCount(3);
    await page.keyboard.press('Escape');expect(errors).toEqual([]);
});

test('selected tasks print together across series and from the legacy archive',async({page})=>{
    const archiveTask = {number:25,numberText:'25*',grade:'grade-10',description:'Условие из архива. $x^2=4$.'};
    const seriesTasks = future.map(task=>({...task,description:task.seriesTitle+' — '+task.description}));
    const errors = await setup(page,{tasks:[archiveTask,...seriesTasks]});
    await page.goto('/matcenter.html?grade=grade-10'); await ready(page);
    await page.locator('#mcPrintButton').click();
    await page.getByRole('radio',{name:'Задачи',exact:true}).check();
    const search = page.getByRole('searchbox',{name:'Номера задач'});
    await search.fill('12');
    const first = page.getByRole('checkbox',{name:'Задача 12 · Серия 1. Геометрия',exact:true});
    await expect(first).toBeVisible();
    await page.getByRole('checkbox',{name:'Задача 12 · Серия 2. Геометрия',exact:true}).check();
    await expect(first).not.toBeChecked();
    await search.fill('№ 25, 40–42');
    await expect(page.getByRole('checkbox',{name:'Задача 25*',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Выбрать найденные',exact:true}).click();
    await search.clear();
    await page.getByRole('checkbox',{name:'Только выбранные',exact:true}).check();
    await expect(page.locator('#mcPrintTaskList input')).toHaveCount(2);
    await expect(page.locator('#mcPrintCount')).toHaveText('2 задачи');

    await page.getByRole('radio',{name:'Серии',exact:true}).check();
    await expect(page.locator('[data-mc-print-action="preview"]')).toBeDisabled();
    await page.getByRole('radio',{name:'Задачи',exact:true}).check();
    await expect(page.locator('#mcPrintCount')).toHaveText('2 задачи');
    await page.evaluate(()=>{window.AlmanionPdfDownload={generateHandouts:async(handouts,title)=>{
        window.__printSnapshot={handouts,title}; return new Blob(['test'],{type:'application/pdf'});
    }};});
    await page.locator('[data-mc-print-action="preview"]').click();
    await expect(page.locator('#mcPrintPreview')).toBeVisible();
    const snapshot = await page.evaluate(()=>window.__printSnapshot);
    expect(snapshot.title).toContain('Выбранные задачи');
    expect(snapshot.handouts).toEqual([{heading:'',tasks:[
        {number:12,numberText:'12',description:seriesTasks.find(task=>task.taskId==='new-2-12').description},
        {number:25,numberText:'25*',description:archiveTask.description}
    ]}]);
    await page.getByRole('button',{name:'Назад',exact:true}).click();
    await page.getByRole('checkbox',{name:'Задача 25*',exact:true}).click();
    await expect(page.getByRole('checkbox',{name:'Задача 12 · Серия 2. Геометрия',exact:true})).toBeFocused();
    await page.locator('#mcPrintClearPicked').click();
    await expect(page.locator('[data-mc-print-action="preview"]')).toBeDisabled();
    expect(errors).toEqual([]);
});

test('legacy archives can print unreviewed tasks without invented series',async({page})=>{
    const errors=await setup(page);
    await page.goto('/matcenter.html?grade=grade-9');await ready(page);
    await page.keyboard.press('Control+p');
    await expect(page.getByRole('radio',{name:'Серии',exact:true})).toBeDisabled();
    await expect(page.getByRole('radio',{name:'Неразобранные',exact:true})).toBeChecked();
    await expect(page.locator('#mcPrintCount')).toContainText('130 задач');
    await page.getByRole('searchbox',{name:'Номера задач'}).fill('130');
    await page.getByRole('checkbox',{name:'Задача 130',exact:true}).uncheck();
    await expect(page.locator('#mcPrintCount')).toHaveText('129 задач');
    await expect(page.locator('[data-mc-print-action="print"]')).toBeEnabled();
    await page.keyboard.press('Escape');expect(errors).toEqual([]);
});

test('vector handouts share exact text/math baselines and pack two halves per A4 without clipping',async({page},info)=>{
    test.setTimeout(90000);
    const errors=await setup(page);
    await page.goto('/matcenter.html?grade=grade-10');await ready(page);
    await page.addScriptTag({url:'/pdf-download.js'});
    const result=await page.evaluate(async()=>{
        const handout={tasks:[{number:116,description:'Пересекаются в точках $A$ и $E$. Прямая $AB$ проходит через точку $M$.'}]};
        await AlmanionPdfDownload.generateHandout(handout.tasks,'Загрузка шрифтов');
        let definition; const create=pdfMake.createPdf.bind(pdfMake);
        pdfMake.createPdf=d=>{definition=d;return create(d)};
        const pair=await AlmanionPdfDownload.generateHandouts([handout,{tasks:[{number:99,description:'Неизменённое условие.'}]}],'Две серии');
        const pairDefinition=definition;
        const svg=new DOMParser().parseFromString(pairDefinition.content[0].stack[0].svg,'image/svg+xml').documentElement;
        const baseline=Number(svg.querySelector('text').getAttribute('y'));
        const math=[...svg.children].filter(node=>node.tagName==='g').map(node=>{
            const inner=node.querySelector('svg'),y=Number(node.getAttribute('transform').match(/translate\([^,]+,([\d.]+)\)/)[1]);
            const [,top,,height]=inner.getAttribute('viewBox').split(' ').map(Number);
            return y-top/height*Number(inner.getAttribute('height'));
        });
        const three=await AlmanionPdfDownload.generateHandouts([handout,handout,handout],'Три серии');
        const threeDefinition=definition;
        const long=await AlmanionPdfDownload.generateHandout([{number:88,description:'Неизменённая длинная задача. '.repeat(350)}],'Продолжение');
        const longDefinition=definition;
        let headingCenters=[];
        pdfMake.createPdf=d=>{
            const doc=create(d), getStream=doc.getStream.bind(doc);
            doc.getStream=options=>{
                const stream=getStream(options);
                headingCenters=stream._pdfMakePages.flatMap(p=>p.items.filter(i=>i.type==='line').map(i=>i.item.x+i.item.getWidth()/2));
                return stream;
            };
            return doc;
        };
        await AlmanionPdfDownload.generateHandouts([1,2].map(n=>({...handout,heading:'Добавка №'+n+'. 8 августа 2026 года.'})),'Лагерь');
        return {baselineError:Math.max(...math.map(y=>Math.abs(y-baseline))),
            headingCenters,
            pair:[...new Uint8Array(await pair.arrayBuffer())],three:[...new Uint8Array(await three.arrayBuffer())],long:[...new Uint8Array(await long.arrayBuffer())],
            pairPositions:pairDefinition.content[0].stack.map(node=>node.absolutePosition.y),
            thirdPositions:threeDefinition.content[1].stack.map(node=>node.absolutePosition.y),
            longBounds:longDefinition.content.flatMap(page=>page.stack.map(node=>({y:node.absolutePosition.y,h:Number(node.svg.match(/height="([\d.]+)"/)[1])*.75})))};
    });
    expect(result.baselineError).toBeLessThan(.15);
    expect(result.headingCenters).toHaveLength(2);
    result.headingCenters.forEach(center=>expect(center).toBeCloseTo(297.64));
    const pages=bytes=>(Buffer.from(bytes).toString('latin1').match(/\/Type\s+\/Page\s/g)||[]).length;
    expect(pages(result.pair)).toBe(1);expect(pages(result.three)).toBe(2);expect(pages(result.long)).toBeGreaterThan(1);
    expect(result.pairPositions[0]).toBeCloseTo(22.68);expect(result.pairPositions[1]).toBeCloseTo(443.625);
    expect(result.thirdPositions.every(y=>y<420.945)).toBe(true);
    result.longBounds.forEach(({y,h})=>{const slot=y>=420.945?420.945:0;expect(y).toBeGreaterThanOrEqual(slot+22.68-.01);expect(y+h).toBeLessThanOrEqual(slot+420.945-22.68+.01);});
    require('node:fs').writeFileSync(info.outputPath('two-up.pdf'),Buffer.from(result.pair));
    expect(errors).toEqual([]);
});

test('handout sums put limits above and below without changing source text or note exports',async({page},info)=>{
    test.setTimeout(90000);
    const errors=await setup(page);
    await page.goto('/matcenter.html?grade=grade-10');await ready(page);
    await page.addScriptTag({url:'/pdf-download.js'});
    const result=await page.evaluate(async()=>{
        const warmup=document.createElement('article');warmup.textContent='Загрузка шрифтов.';
        await AlmanionPdfDownload.generate([{element:warmup}],'Загрузка');
        const tasks=[
            {number:1,description:'Сумма в строке: $\\sum_{i=1}^{n} \\frac{a_i}{2-a_i}$. Индексы над и под знаком.'},
            {number:2,description:'Только нижний индекс: $\\sum_i a_i$.'},
            {number:3,description:'Явное расположение: $\\sum\\limits_{k=0}^{m} k^2$.'},
            {number:4,description:'Явное исключение в исходном TeX: $\\sum\\nolimits_{k=0}^{m} k^2$.'},
            {number:5,description:'Имя команды не обрезается: $\\newcommand{\\summary}{q}\\summary + \\sum_j a_j$.'}
        ];
        const original=JSON.stringify(tasks),texCalls=[];
        const render=MathJax.tex2svgPromise.bind(MathJax);
        MathJax.tex2svgPromise=(tex,options)=>{texCalls.push(tex);return render(tex,options)};
        let definition;const create=pdfMake.createPdf.bind(pdfMake);
        pdfMake.createPdf=d=>{definition=d;return create(d)};
        const noteSource='\\sum_{i=1}^{n} a_i';
        const note=document.createElement('article');note.textContent='Формула в конспекте: $'+noteSource+'$.';
        await AlmanionPdfDownload.generate([{element:note}],'Конспект');
        const noteTex=texCalls.pop();
        const blob=await AlmanionPdfDownload.generateHandout(tasks,'Расположение индексов суммы');
        const vectors=definition.content.flatMap(p=>p.stack.map(node=>node.svg));
        const docs=vectors.map(svg=>new DOMParser().parseFromString(svg,'image/svg+xml'));
        const limits=docs.flatMap(doc=>[...doc.querySelectorAll('path[data-c="2211"]')].map(path=>
            path.closest('[data-mml-node="munderover"],[data-mml-node="munder"],[data-mml-node="msubsup"],[data-mml-node="msub"]').getAttribute('data-mml-node')));
        const fontSizes=docs.flatMap(doc=>[...doc.querySelectorAll('text[font-size]')].map(node=>Number(node.getAttribute('font-size'))*.75));
        return {bytes:[...new Uint8Array(await blob.arrayBuffer())],limits,fontSizes,
            unchanged:JSON.stringify(tasks)===original,texCalls,noteSource,noteTex};
    });
    expect(result.unchanged).toBe(true);
    expect(result.limits).toEqual(['munderover','munder','munderover','msubsup','munder']);
    expect(result.fontSizes.length).toBeGreaterThan(10);
    result.fontSizes.forEach(size=>expect(size).toBeCloseTo(10,4));
    expect(result.texCalls[0]).toContain('\\sum\\limits_{i=1}');
    expect(result.texCalls[2]).not.toContain('\\limits\\limits');
    expect(result.texCalls[3]).toContain('\\sum\\nolimits');
    expect(result.texCalls[4]).toContain('\\summary + \\sum\\limits_j');
    expect(result.noteTex).toBe(result.noteSource);
    require('node:fs').writeFileSync(info.outputPath('sum-limits.pdf'),Buffer.from(result.bytes));
    expect(errors).toEqual([]);
});

for (const old of [false,true]) test(`series print dialog is usable at 320px, old=${old}`,async({page},info)=>{
    const errors=await setup(page,{old,dark:true});
    await page.setViewportSize({width:320,height:760});
    await page.goto('/matcenter.html?grade=grade-10'); await ready(page);
    await expect(page.locator('#sidebar')).toHaveJSProperty('inert',true);
    await page.keyboard.press('Control+p');
    await expect(page.getByRole('radio',{name:'Серии',exact:true})).toBeFocused();
    await expect(page.locator('[data-mc-print-action="print"]')).toBeDisabled();
    await page.getByRole('checkbox',{name:'Серия 1. Геометрия',exact:true}).check();
    await expect(page.locator('[data-mc-print-action="print"]')).toBeEnabled();
    await page.getByRole('button',{name:'Состав — Серия 1. Геометрия',exact:true}).click();
    await page.getByRole('checkbox',{name:'Задача 2',exact:true}).uncheck();
    await expect(page.locator('#mcPrintCount')).toHaveText('2 задачи');
    const bounds=await page.locator('#mcPrintDialog .print-export-dialog').boundingBox();
    expect(bounds.x).toBeGreaterThanOrEqual(0); expect(bounds.x+bounds.width).toBeLessThanOrEqual(320);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.screenshot({path:info.outputPath(`print-dialog-320-${old}.png`)});
    await page.getByRole('radio',{name:'Задачи',exact:true}).check();
    await page.getByRole('searchbox',{name:'Номера задач'}).fill('1, 12');
    await page.getByRole('checkbox',{name:'Задача 12 · Серия 2. Геометрия',exact:true}).check();
    expect(await page.locator('.mc-print-footer-actions').evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true);
    await page.screenshot({path:info.outputPath(`print-task-picker-320-${old}.png`)});
    await page.getByRole('radio',{name:'Неразобранные',exact:true}).check();
    await page.getByRole('checkbox',{name:'Задача 12 · Серия 2. Геометрия',exact:true}).uncheck();
    await expect(page.locator('#mcPrintCount')).toHaveText('5 задач');
    await page.screenshot({path:info.outputPath(`print-unreviewed-320-${old}.png`)});
    await page.keyboard.press('Escape'); expect(errors).toEqual([]);
});

test('real PDF prints two edited series in A4 halves with original Cyrillic, math and numbers',async({page},info)=>{
    test.setTimeout(90000);
    const descriptions = {
        16:'Даны числа $a,b>0$. Докажите, что $\\frac{a^2+b^2}{2} \\geq ab$.',
        19:'Исключённое условие с некорректной формулой $\\frac{1}$.',
        25:'Найдите $x \\in \\mathbb{R}$.\n$$\\left[\\begin{aligned}x^2&=4\\\\y&=1.\\end{aligned}\\right.$$\nСохраните условие.',
        31:'Верхняя серия. Вычислите $\\sum_{i=1}^n i$.'
    };
    const yearTasks = [16,19,25,31].map(number => ({number,grade:'grade-10',taskId:`pdf-${number}`,
        seriesId:number===31?'pdf-newer':'pdf-older',seriesTitle:number===31?'Серия 3':'Серия 2',
        academicYear:'2026/2027',description:descriptions[number]}));
    const errors=await setup(page,{tasks:[],yearTasks});
    await page.goto('/matcenter.html?grade=grade-10'); await ready(page);
    await page.locator('#mcPrintButton').click();
    await page.locator('#mcPrintSelectAll').click();
    await page.getByRole('button',{name:'Состав — Серия 2',exact:true}).click();
    await page.getByRole('checkbox',{name:'Задача 19',exact:true}).uncheck();
    await expect(page.locator('#mcPrintCount')).toHaveText('3 задачи');
    await page.evaluate(()=>{window.print=()=>{throw Error('Do not print cards')};});
    await page.locator('[data-mc-print-action="print"]').click();
    await expect(page.locator('#mcPrintPreview')).toBeVisible({timeout:80000});
    const result=await page.evaluate(async()=>({bytes:Array.from(new Uint8Array(await(await fetch(document.getElementById('mcPrintFrame').src)).arrayBuffer()))}));
    const bytes=require('node:buffer').Buffer.from(result.bytes), source=bytes.toString('latin1');
    require('node:fs').writeFileSync(info.outputPath('series-print.pdf'),bytes);
    expect(source).toMatch(/^%PDF-/); expect(source).toMatch(/CMUSerif/);
    expect(source).toMatch(/\/S\s+\/Named\s+\/N\s+\/Print/);
    expect(source.match(/\/Type\s+\/Page\b/g)).toHaveLength(1);
    expect(bytes.length).toBeGreaterThan(10000);
    await page.evaluate(()=>logout());
    await expect(page.locator('#mcPrintDialog')).toBeHidden();
    await expect(page.locator('#mcPrintFrame')).toHaveAttribute('src','about:blank');
    await expect(page.locator('#mcPrintButton')).toBeDisabled();
    expect(errors).toEqual([]);
});

test('exiting during PDF preparation cancels delivery',async({page})=>{
    const errors=await setup(page);
    await page.goto('/matcenter.html?grade=grade-10'); await ready(page);
    await page.locator('#mcPrintButton').click();
    await page.getByRole('checkbox',{name:'Серия 1. Геометрия',exact:true}).check();
    await page.evaluate(()=>{window.AlmanionPdfDownload={generateHandouts:()=>new Promise(resolve=>{window.__finishPrint=resolve;})};});
    await page.locator('[data-mc-print-action="preview"]').click();
    await expect.poll(()=>page.evaluate(()=>typeof window.__finishPrint)).toBe('function');
    await page.evaluate(()=>{logout();window.__finishPrint(new Blob(['late'],{type:'application/pdf'}));});
    await expect(page.locator('#mcPrintDialog')).toBeHidden();
    await expect(page.locator('#mcPrintFrame')).toHaveAttribute('src','about:blank');
    expect(errors).toEqual([]);
});

test('handout export handles multiple pages, preserves camp heading and rejects malformed math',async({page},info)=>{
    test.setTimeout(90000);
    const errors=await setup(page);
    await page.goto('/matcenter.html?grade=grade-camp-2026'); await ready(page);
    await page.locator('#mcSeriesSelect').selectOption({label:'Добавка №1. 8 августа 2026 года. · 08.08.2026'});
    await page.locator('#mcPrintButton').click();
    await page.evaluate(()=>{window.AlmanionPdfDownload={generateHandouts:async(handouts)=>{
        window.__campHeading=handouts[0].heading; return new Blob(['test'],{type:'application/pdf'});
    }};});
    await page.locator('[data-mc-print-action="preview"]').click();
    await expect(page.locator('#mcPrintPreview')).toBeVisible();
    expect(await page.evaluate(()=>window.__campHeading)).toBe('Добавка №1. 8 августа 2026 года.');
    await page.keyboard.press('Escape');
    await page.addScriptTag({url:'/pdf-download.js'});
    const result=await page.evaluate(async()=>{
        let error='';
        try{await AlmanionPdfDownload.generateHandout([{number:1,description:'$\\frac{1}$'}],'Опечатка');}catch(e){error=e.message;}
        const tasks=Array.from({length:80},(_,i)=>({number:16+i,description:'Проверка длинной серии. Исходные номера не меняются. $x^2=4$.'}));
        const blob=await AlmanionPdfDownload.generateHandout(tasks,'Длинная серия');
        return {error,bytes:Array.from(new Uint8Array(await blob.arrayBuffer())),leftover:document.querySelectorAll('body > div[style*="-10000px"]').length};
    });
    const bytes=Buffer.from(result.bytes),source=bytes.toString('latin1');
    require('node:fs').writeFileSync(info.outputPath('long-series.pdf'),bytes);
    expect((source.match(/\/Type\s+\/Page\s/g)||[]).length).toBeGreaterThan(1);
    expect(result.error).toContain('Не удалось оформить одну из формул');
    expect(result.leftover).toBe(0); expect(errors).toEqual([]);
});

for (const dark of [false,true]) test(`new-year series and independent part progress persist, dark=${dark}`, async ({page},info) => {
    const yearTasks = [
        {number:50,taskId:'g10-2026-t050',seriesId:'g10-2026-s05',seriesTitle:'Серия 5',parts:['a','b','c'],status:'Р'},
        {number:53,taskId:'g10-2026-t053',seriesId:'g10-2026-s05',seriesTitle:'Серия 5',parts:'["a","b"]',status:'От'},
        {number:110,taskId:'g10-2026-t110',seriesId:'g10-2026-s12',seriesTitle:'Серия 12',parts:['a','b'],status:'Н'}
    ].map(task=>({...task,grade:'grade-10',academicYear:'2026/2027',description:'Сохранённый текст: a) $x^2$; b) $y^2$; c) $z^2$.'}));
    const errors = await setup(page,{dark,tasks:[],yearTasks});
    await page.setViewportSize({width:1440,height:1000});
    await page.goto('/matcenter.html?grade=grade-10&view=reading');
    await ready(page);
    await expect(page.locator('.mc-series-divider')).toHaveText(['Серия 12','Серия 5']);
    expect(await page.locator('#mcSeriesSelect option').allTextContents()).toEqual(['Все задачи','Серия 12','Серия 5']);
    await expect(page.locator('.mc-task-context, .mc-task-parts-label, .mc-task-parts-count, #personalSolvedPartsCount')).toHaveCount(0);
    await expect(page.locator('#shareSolvedTasksBtn svg circle')).toHaveCount(3);
    const card = page.locator('.task-card').filter({has:page.getByText('Задача 50',{exact:true})});
    const a = card.locator('[data-part="a"]'), b = card.locator('[data-part="b"]'), c = card.locator('[data-part="c"]');
    await a.click();
    await expect(a).toHaveAttribute('aria-pressed','true');
    await expect(b).toHaveAttribute('aria-pressed','false');
    await expect(card.locator('.task-number-wrap .mc-task-parts')).toBeVisible();
    await expect(card.locator('.mc-task-part')).toHaveText(['a','b','c']);
    await expect(page.locator('#solvedCount')).toHaveText('0,33');
    await expect(page.locator('#solvedProgressPercent')).toHaveText('11,11%');
    await expect(page.locator('#solvedProgressPercent')).toBeVisible();
    await page.reload();
    await expect(a).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('#solvedCount')).toHaveText('0,33');
    await b.click(); await c.click();
    await expect(card.locator('.task-solved-check')).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('#solvedCount')).toHaveText('1');
    await expect(page.locator('#solvedProgressPercent')).toHaveText('33,33%');
    await b.click();
    await expect(card.locator('.task-solved-check')).toHaveAttribute('aria-pressed','false');
    await expect(a).toHaveAttribute('aria-pressed','true');
    await expect(c).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('#solvedCount')).toHaveText('0,67');
    await card.locator('.task-solved-check').click();
    await expect(card.locator('.mc-task-part[aria-pressed="true"]')).toHaveCount(3);
    await card.locator('.task-solved-check').click();
    await expect(card.locator('.mc-task-part[aria-pressed="false"]')).toHaveCount(3);
    await page.evaluate(()=>window.__mcFailWrites=true);
    await a.click();
    await expect(a).toHaveAttribute('aria-pressed','true');
    await page.reload();
    await expect(a).toHaveAttribute('aria-pressed','true');
    await expect.poll(()=>page.evaluate(()=>Object.values(JSON.parse(localStorage.getItem('mc-test-remote'))).some(e=>e.partId==='a'&&e.solved))).toBe(true);
    await expect(page.locator('#personalSolvedPartsCount')).toHaveCount(0);
    await expect(page.locator('#solvedCount')).toHaveText('0,33');
    // Selecting a series changes the denominator, not the stored point marks.
    await page.locator('#mcSeriesSelect').selectOption(model.seriesKey({...yearTasks[0],_endpointIdx:3}));
    await expect(page.locator('#solvedProgressPercent')).toHaveText('16,67%');
    await page.locator('#mcSeriesSelect').selectOption('');
    expect(await page.evaluate(()=>allTasks.find(t=>t.number===50).description)).toBe(yearTasks[0].description);
    for (const width of [1440,320]) {
        await page.setViewportSize({width,height:1000});
        expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
        const letters = await a.boundingBox(), number = await card.locator('.task-number-label').boundingBox();
        expect(letters.height).toBeLessThanOrEqual(30);
        expect(Math.abs(letters.y-number.y)).toBeLessThan(12);
        expect(letters.x-(number.x+number.width)).toBeLessThan(20);
        expect(await a.evaluate(el=>getComputedStyle(el).borderRadius)).toBe('50%');
        expect((await page.locator('#shareSolvedTasksBtn').boundingBox()).width).toBeLessThanOrEqual(32);
        for (const view of ['compact','reading']) {
            await page.evaluate(view=>setMatcenterReadingMode(view),view);
            for (const [status,color] of [['solved',dark?'rgb(74, 222, 128)':'rgb(20, 117, 56)'],['postponed','rgb(239, 68, 68)'],['current-series',dark?'rgb(251, 146, 60)':'rgb(180, 64, 8)']]) {
                const sample = page.locator('.task-card.'+status);
                await expect.poll(()=>sample.evaluate(el=>getComputedStyle(el).borderLeftColor)).toBe(color);
                expect(await sample.evaluate(el=>getComputedStyle(el).backgroundImage)).not.toBe('none');
            }
        }
        await page.screenshot({path:info.outputPath(`year-series-parts-${width}.png`)});
    }
    await page.goto('/matcenter.html?grade=grade-camp-2026');
    await ready(page);
    await expect(page.locator('.mc-task-parts')).toHaveCount(0);
    expect(errors).toEqual([]);
});

for (const dark of [false,true]) test(`all four status accents survive compact and open reading cards, dark=${dark}`, async ({page}) => {
    const tasks = ['Р','Н','П','От'].map((status,index)=>({number:index+1,grade:'grade-10',description:'Неизменённое условие.',status}));
    const errors=await setup(page,{dark,tasks});
    await page.goto('/matcenter.html?grade=grade-10');
    await ready(page);
    const colors=[dark?'rgb(74, 222, 128)':'rgb(20, 117, 56)',dark?'rgb(251, 146, 60)':'rgb(180, 64, 8)',dark?'rgb(167, 139, 250)':'rgb(124, 58, 237)','rgb(239, 68, 68)'];
    for (const width of [1440,320]) {
        await page.setViewportSize({width,height:1000});
        for (const view of ['compact','reading']) {
            await page.evaluate(view=>setMatcenterReadingMode(view),view);
            for (const [index,status] of ['solved','current-series','with-hint','postponed'].entries()) {
                const card=page.locator('.task-card.'+status);
                await expect.poll(()=>card.evaluate(el=>getComputedStyle(el).borderLeftColor)).toBe(colors[index]);
                expect(await card.evaluate(el=>getComputedStyle(el).borderLeftWidth)).toBe('3px');
                expect(await card.evaluate(el=>getComputedStyle(el).backgroundImage)).not.toBe('none');
            }
        }
    }
    expect(errors).toEqual([]);
});

for (const dark of [false,true]) test(`real KaTeX renders legacy indices and delimited formulas without altering source, dark=${dark}`, async ({page},info) => {
    const raw = 'Рассмотрите a_{n+1}, na_{n+1}, a_n. Обычное a1 остаётся прежним.';
    const tasks = [{number:854,grade:'grade-9',description:raw,status:'Н'},
        {number:855,grade:'grade-9',description:'Формула $\\frac{1}{2}+x^2$ и текст <img src=x onerror=alert(1)>.',status:'Н'}];
    const errors = await setup(page,{dark,tasks});
    for (const width of [1440,320]) {
        await page.setViewportSize({width,height:844});
        await page.goto('/matcenter.html?grade=grade-9&view=reading');
        await ready(page);
        const legacyCard = page.locator('#tasksContainer .task-card').filter({has:page.getByText('Задача 854',{exact:true})});
        const explicitCard = page.locator('#tasksContainer .task-card').filter({has:page.getByText('Задача 855',{exact:true})});
        await expect(legacyCard.locator('.katex')).toHaveCount(3);
        await expect(explicitCard.locator('.katex')).toHaveCount(1);
        await expect(page.locator('.katex-error')).toHaveCount(0);
        await expect(legacyCard.locator('.task-description-inner')).toContainText('Обычное a1 остаётся прежним.');
        await expect(explicitCard.locator('img')).toHaveCount(0);
        expect(await legacyCard.locator('annotation[encoding="application/x-tex"]').allTextContents()).toEqual(['a_{n+1}','na_{n+1}','a_n']);
        expect(await page.evaluate(()=>allTasks.find(t=>t.number===854).description)).toBe(raw);
        expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('matcenter_tasks_cache')).tasks.find(t=>t.number===854).description)).toBe(raw);
        expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
        await page.screenshot({path:info.outputPath(`real-math-${width}.png`)});
        await openMatcenterMenu(page);
        await page.locator(width>768?'#mcDesktopModes [data-mode=compact]':'[data-mc-view="compact"]').click();
        await legacyCard.locator('.task-condition-toggle').click();
        await expect(legacyCard.locator('.katex')).toHaveCount(3);
    }
    expect(errors).toEqual([]);
});

for (const dark of [false,true]) test(`extreme archive tabs remain visible after direct links, reload and layout changes, dark=${dark}`, async ({page},info) => {
    const errors = await setup(page,{dark});
    await page.setViewportSize({width:320,height:844});
    async function visibleSelected(grade) {
        await expect(page.locator('#gradeSwitcher [data-grade="'+grade+'"]').locator('.mc-count')).not.toHaveText('—');
        await expect(page.locator('#mcPhoneGrade')).toHaveValue(grade);
        await expect(page.locator('#mcGradeLabel')).toBeInViewport({ratio:1});
        await expect(page.locator('#mcGradeLabel')).toHaveText(grade==='grade-9'?'9 класс':'11 класс');
    }
    for (const grade of ['grade-11','grade-9']) {
        await page.goto('/matcenter.html?grade='+grade);
        await expect(page.locator('#authOverlay')).toBeHidden();
        await visibleSelected(grade);
        await page.reload();
        await visibleSelected(grade);
        await page.addStyleTag({content:'#mcGradeLabel{font-size:1.15rem !important}'});
        await visibleSelected(grade);
        await page.screenshot({path:info.outputPath(`edge-tab-${grade}.png`)});
    }
    expect(errors).toEqual([]);
});

test('outdated authentication is reported visibly, without falling back to password-only access', async ({page}) => {
    await setup(page,{authVersion:2});
    await page.goto('/matcenter.html?grade=grade-9');
    await ready(page);
    await expect(page.locator('#matcenterAuthVersionWarning')).toContainText('до v3');
    await expect(page.locator('#matcenterAuthVersionWarning')).toHaveAttribute('role','status');
    expect(await page.evaluate(()=>localStorage.getItem('matcenter_auth_mode'))).toBe('account');
});

test('loading is not mistaken for an empty archive or zero progress', async ({ page }) => {
    await setup(page);
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    let pending = 0;
    await page.route('https://script.google.com/**', async route => {
        if (route.request().postDataJSON().action) return route.fallback();
        pending++;
        await gate;
        return route.fallback();
    });
    await page.goto('/matcenter.html?grade=grade-10');
    await expect.poll(() => pending).toBeGreaterThan(0);
    await expect(page.locator('#totalTasks')).toHaveText('—');
    await expect(page.locator('#matcenterProgress')).toBeHidden();
    await expect(page.locator('.no-results-message')).toHaveCount(0);
    const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
    expect(csp.match(/font-src[^;]+/)[0]).toContain('https://fonts.gstatic.com');
    release();
    await ready(page);
    await expect(page.locator('#solvedTotal')).toHaveText('6');
});

test('transient table failures retry only failed source, preserve cache and clear warning on recovery', async ({ page }) => {
    await setup(page);
    let mainCalls = 0;
    let summerCalls = 0;
    let outage = false;
    await page.route('https://script.google.com/**', async route => {
        const data = route.request().postDataJSON();
        if (data.action) return route.fallback();
        if (route.request().url().includes('AKfycbw_')) { summerCalls++; return route.fallback(); }
        mainCalls++;
        if (outage || mainCalls === 1) return route.fulfill({ status: 503, body: 'Temporary outage' });
        return route.fallback();
    });
    await page.goto('/matcenter.html?grade=grade-10');
    await ready(page);
    expect(mainCalls).toBe(2);
    expect(summerCalls).toBe(1);
    await expect(page.locator('.matcenter-data-warning')).toHaveCount(0);
    const before = await page.locator('#tasksContainer .task-number-label').allTextContents();
    outage = true;
    await page.evaluate(() => loadTasksFromGoogleSheets(false, true));
    await expect(page.locator('.matcenter-data-warning')).toContainText('основная таблица');
    expect(await page.locator('#tasksContainer .task-number-label').allTextContents()).toEqual(before);
    expect(mainCalls).toBe(4);
    outage = false;
    await page.locator('#matcenterDataWarning').getByRole('button',{name:'Попробовать снова'}).click();
    await expect(page.locator('.matcenter-data-warning')).toHaveCount(0);
    expect(mainCalls).toBe(5);
});

test('dropdowns have themed pickers, keyboard selection and fit mobile viewport', async ({ page }, info) => {
    const errors = await setup(page, { dark: true });
    for (const width of [1440, 320]) {
        await page.setViewportSize({ width, height: 850 });
        await page.goto('/matcenter.html?grade=grade-10');
        await ready(page);
        const select = page.locator('#mcSearchScope');
        await page.locator('#mcFilterToggle').click();
        await select.click();
        await expect(select).toHaveJSProperty('value', 'section');
        expect(await select.evaluate(el => el.matches(':open'))).toBe(true);
        const styles = await select.evaluate(el => {
            const picker = getComputedStyle(el, '::picker(select)');
            const option = el.options[1].getBoundingClientRect();
            return { radius: picker.borderRadius, background: picker.backgroundColor, left: option.left, right: option.right };
        });
        expect(styles.radius).toBe('12px');
        expect(styles.background).not.toBe('rgba(0, 0, 0, 0)');
        expect(styles.left).toBeGreaterThanOrEqual(0);
        expect(styles.right).toBeLessThanOrEqual(width);
        await page.screenshot({ path: info.outputPath(`dropdown-${width}.png`) });
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('Enter');
        await expect(select).toHaveValue('archive');
        await select.click();
        await page.keyboard.press('Escape');
        expect(await select.evaluate(el => el.matches(':open'))).toBe(false);
        await select.selectOption('section');
    }
    expect(errors).toEqual([]);
});

for (const old of [false, true]) test(`series pickers are compact, newest first and keyboard usable, old=${old}`, async ({ page }, info) => {
    const yearTasks = [2, 12, 10].map(series => ({ number: series * 10, grade: 'grade-10',
        taskId: 'picker-' + series, seriesId: 'picker-' + series, seriesTitle: 'Серия ' + series,
        academicYear: '2026/2027', description: 'Исходное условие.' }));
    const errors = await setup(page, { tasks: [], yearTasks, old, dark: old });
    for (const width of [1440, 320]) {
        await page.setViewportSize({ width, height: 850 });
        await page.goto('/matcenter.html?grade=grade-10'); await ready(page);
        const select = page.locator('#mcSeriesSelect');
        expect(await select.locator('option').allTextContents()).toEqual(['Все задачи', 'Серия 12', 'Серия 10', 'Серия 2']);
        await expect(select.locator('option').nth(1)).toHaveAttribute('data-detail', '№ 120');
        await select.click();
        const bounds = await select.evaluate(el => ({
            options: [...el.options].map(option => { const rect = option.getBoundingClientRect(); return { left: rect.left, right: rect.right }; }),
            radius: getComputedStyle(el, '::picker(select)').borderRadius,
            range: getComputedStyle(el.options[1], '::after').content,
            background: getComputedStyle(el, '::picker(select)').backgroundColor,
            color: getComputedStyle(el.options[1]).color
        }));
        expect(bounds.radius).toBe('14px'); expect(bounds.range).toBe('"№ 120"');
        const luminance = rgb => {
            const channels = rgb.match(/\d+/g).slice(0, 3).map(n => Number(n) / 255).map(n => n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4);
            return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
        };
        const values = [luminance(bounds.background), luminance(bounds.color)].sort((a, b) => a - b);
        expect((values[1] + .05) / (values[0] + .05)).toBeGreaterThanOrEqual(4.5);
        bounds.options.forEach(rect => { expect(rect.left).toBeGreaterThanOrEqual(0); expect(rect.right).toBeLessThanOrEqual(width); });
        await page.screenshot({ path: info.outputPath(`series-picker-${width}-${old}.png`) });
        await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
        await expect(select).toHaveValue(model.seriesKey({ ...yearTasks[1], _endpointIdx: 3 }));
        await expect(page.locator('#tasksContainer .task-number-label')).toHaveText('Задача 120');
        await openMatcenterMenu(page);
        await page.locator('#mcPrintButton').click();
        const printSelect = page.locator('#mcPrintSeries');
        await expect(printSelect).toBeVisible();
        expect(await printSelect.locator('input').evaluateAll(inputs=>inputs.map(input=>input.getAttribute('aria-label')))).toEqual(['Серия 12', 'Серия 10', 'Серия 2']);
        await expect(page.getByRole('checkbox',{name:'Серия 12',exact:true})).toBeChecked();
        await expect(page.locator('#mcPrintDescription')).toContainText('сверху и снизу');
        await page.getByRole('checkbox',{name:'Серия 10',exact:true}).check();
        await page.screenshot({ path: info.outputPath(`series-print-picker-${width}-${old}.png`) });
        await page.keyboard.press('Escape');
        await expect(page.locator('#mcPrintDialog')).toBeHidden();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    expect(errors).toEqual([]);
});

test('compact layout, opt-in series, legacy progress, reading and exact archive search', async ({ page }, info) => {
    const errors = await setup(page);
    await page.setViewportSize({ width: 1440, height: 950 });
    await page.goto('/matcenter.html');
    await ready(page);
    await expect(page.locator('h1')).toHaveText('Матцентр');
    await expect(page.locator('#gradeSwitcher [data-grade="grade-10"]')).toHaveClass(/active/);
    await expect(page.locator('#mcSeriesRow')).toBeVisible();
    await expect(page.locator('#mcSeriesSelect option')).toHaveCount(3);
    await page.locator('#mcSeriesSelect').selectOption(JSON.stringify(['grade-10', 0, '2026-1']));
    await expect(page.locator('#tasksContainer .task-card')).toHaveCount(3);
    await expect(page.locator('#solvedTotal')).toHaveText('3');
    await page.locator('#mcDesktopModes [data-mode=reading]').click();
    await expect(page.locator('#tasksContainer .task-card.open')).toHaveCount(3);
    const firstFormula = page.locator('#tasksContainer .task-description').first().locator('.katex');
    await expect(firstFormula).toBeVisible();
    await expect(firstFormula.locator('annotation')).toHaveText('r=2');
    const firstTask = page.locator('#tasksContainer .task-card').first();
    const hintButton = firstTask.getByRole('button', { name: 'Показать подсказку' });
    await expect(hintButton).toHaveAttribute('aria-expanded', 'false');
    await expect(firstTask.locator('.task-hint')).toBeHidden();
    await expect(firstTask.locator('.mc-task-hint-toggle + .mc-task-link')).toHaveCount(1);
    await hintButton.press('Enter');
    await expect(firstTask.locator('.task-hint')).toHaveText('Не открывать автоматически');
    await expect(firstTask.locator('.task-hint')).toBeVisible();
    await page.locator('#mcDesktopModes [data-mode=compact]').click();
    await expect(page.locator('#tasksContainer .task-card.open')).toHaveCount(0);
    await firstTask.getByRole('button', { name: 'Скрыть подсказку' }).click();
    await expect(firstTask.locator('.task-hint')).toBeHidden();
    await page.locator('#searchInput').fill('№12');
    await page.locator('#mcFilterToggle').click();
    await page.locator('#mcSearchScope').selectOption('archive');
    await expect(page.locator('#tasksContainer .task-card')).toHaveCount(3);
    await expect(page.locator('#tasksContainer .mc-task-context')).toHaveCount(0);
    expect(await page.locator('#tasksContainer .task-number-label').allTextContents()).toEqual(['Задача 12', 'Задача 12', 'Задача 12']);
    expect(await page.locator('#tasksContainer [id]').evaluateAll(nodes => new Set(nodes.map(n => n.id)).size === nodes.length)).toBe(true);
    await page.locator('#searchInput').fill('неттакогословавзадачах');
    await expect(page.locator('#tasksContainer .task-card')).toHaveCount(0);
    await expect(page.locator('.no-results-message')).toBeVisible();
    await page.locator('.no-results-clear').click();
    await expect(page.locator('#tasksContainer .task-card')).toHaveCount(3);
    await page.locator('#mcGradeButton').click();
    await page.locator('#gradeSwitcher [data-grade="grade-9"]').click();
    await expect(page.locator('#mcSeriesSelect')).toBeHidden();
    await expect(page.locator('#mcPrintButton')).toBeEnabled();
    await page.locator('#searchInput').fill('12');
    await expect(page.locator('#tasksContainer .task-card')).toHaveCount(3); // archive scope persists
    await page.locator('#mcSearchScope').selectOption('section');
    await expect(page.locator('#tasksContainer .task-card')).toHaveCount(1);
    await expect(page.locator('#tasksContainer .task-solved-check')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#tasksContainer .task-solved-check').click();
    await expect(page.locator('#tasksContainer .task-solved-check')).toHaveAttribute('aria-pressed', 'false');
    await page.locator('#searchInput').fill('окружность');
    await expect(page.locator('#mcResultSummary')).toContainText('130');
    await page.locator('#mcGradeButton').click();
    await page.locator('#gradeSwitcher [data-grade="grade-10"]').click();
    await page.screenshot({ path: info.outputPath('desktop.png') });
    expect(errors).toEqual([]);
});

test('mobile task header gives admins compact hint editing next to the link', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    const errors = await setup(page, { admin: true, dark: true, tasks: [
        { ...legacy[0], hint: '' },
        { ...legacy[1], status: 'П', hint: 'Проверьте рисунок' }
    ] });
    await page.goto('/matcenter.html?grade=grade-9&view=compact');
    await ready(page);

    const firstTask = page.locator('#tasksContainer .task-card').first();
    const edit = firstTask.getByRole('button', { name: 'Изменить подсказку' });
    const link = firstTask.getByRole('button', { name: 'Скопировать ссылку на задачу 2' });
    await expect(firstTask.locator('.mc-task-hint-toggle + .mc-task-hint-edit + .mc-task-link')).toHaveCount(1);
    await expect(firstTask.locator('.mc-task-actions > *')).toHaveCount(3);
    await expect(firstTask.locator('.mc-task-actions')).toHaveText('');
    await expect(edit.locator('svg')).toBeVisible();
    // The task's entrance can briefly scale every control in the card.
    await expect.poll(() => edit.boundingBox()).toMatchObject({ width: 32, height: 32 });
    const linkBox = await link.boundingBox();
    expect(linkBox.x + linkBox.width).toBeLessThanOrEqual(320);
    const status = firstTask.getByRole('button', { name: 'Изменить статус задачи 2' });
    await status.press('Enter');
    await expect(page.locator('.status-dropdown')).toBeVisible();
    await page.locator('.mc-phone-top').click({position:{x:4,y:2}});
    await expect(page.locator('.status-dropdown')).toBeHidden();
    await edit.click();
    await expect(page.getByRole('dialog', { name: 'Подсказка к задаче №2' })).toBeVisible();
    await expect(page.locator('#hintTextarea')).toHaveValue('Проверьте рисунок');
    await page.locator('#hintCancelBtn').click();
    const secondTask = page.locator('#tasksContainer .task-card').nth(1);
    await expect(secondTask.getByRole('button', { name: 'Показать подсказку' })).toHaveCount(0);
    await secondTask.getByRole('button', { name: 'Добавить подсказку' }).click();
    await expect(page.locator('#hintTextarea')).toHaveValue('');
    expect(errors).toEqual([]);
});

// Hold writes until the assertions have inspected the UI, without timing assumptions.
test('admin subject menu persists manual types independently of status and restores automatic classification', async ({page},info) => {
    const task = {...future[0],sourceSheet:'10 класс 2026-2027',number:257,taskId:'g10-2026-t257',
        parts:['a','b','c'],academicYear:'2026/2027'};
    await page.setViewportSize({width:320,height:640});
    const errors = await setup(page,{admin:true,tasks:[],yearTasks:[task,future[1]]});
    const statuses = await interceptStatuses(page);
    const writes = [];
    await page.route('https://script.google.com/**', async route => {
        const data = route.request().postDataJSON();
        if (data.action !== 'changeSubject') return route.fallback();
        const success = await new Promise(resolve => writes.push({data,resolve}));
        if (success) task.subject = data.newSubject;
        await route.fulfill({json:{success,subject:task.subject}});
    });
    await page.goto('/matcenter.html?grade=grade-10&view=reading');
    await ready(page);
    const tag = page.getByRole('button',{name:/Изменить тип задачи 257/});
    const menu = page.locator('.mc-subject-dropdown');
    const cached = () => page.evaluate(() => readTasksCache().tasks.find(t=>t.number===257).subject);
    await expect(tag).toHaveText('Г');
    await tag.click();
    await expect(menu.getByRole('menuitemradio')).toHaveCount(8);
    await expect(menu.locator('[aria-checked=true]')).toContainText('Автоматически');
    for (const width of [320,1280]) {
        await page.setViewportSize({width,height:640});
        await expect.poll(async () => {
            const box = await menu.boundingBox();
            return box.x>=0 && box.width>=290 && box.x+box.width<=width && box.y>=0 && box.y+box.height<=640;
        }).toBe(true);
        expect(await menu.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
        await page.screenshot({path:info.outputPath('subject-'+width+'.png')});
    }
    await menu.getByText('Комбогеометрия').click();
    await expect(tag).toHaveText('КГ');
    await expect(tag).toHaveAttribute('aria-busy','true');
    await expect.poll(()=>writes.length).toBe(1);
    expect(writes[0].data).toMatchObject({grade:'grade-10',taskNumber:'257',taskId:task.taskId,
        source:'academicYearTasks',sourceSheet:task.sourceSheet,newSubject:'КГ'});
    expect(await cached()).toBe('');
    await pickStatus(page,257,'Разобрано');
    await expect.poll(()=>statuses.length).toBe(1);
    statuses[0].resolve(true);
    await tag.click();
    await menu.getByText('Математический анализ').click();
    await expect(tag).toHaveText('МатАн');
    writes[0].resolve(true);
    await expect.poll(()=>writes.length).toBe(2);
    writes[1].resolve(false);
    await expect(tag).toHaveText('КГ');
    await expect(tag).toHaveAttribute('aria-busy','false');
    await expect.poll(cached).toBe('КГ');
    await expect(page.locator('.task-card[data-number="257"]')).toHaveClass(/solved/);
    await page.reload();
    await ready(page);
    await expect(tag).toHaveText('КГ');
    await page.locator('#mcSubject').evaluate(el=>{el.value='КГ';el.dispatchEvent(new Event('change'));});
    await expect(page.locator('#tasksContainer .task-card')).toHaveCount(1);
    await tag.click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await expect(tag).toHaveCount(0);
    await expect.poll(()=>writes.length).toBe(3);
    expect(writes[2].data.newSubject).toBe('');
    writes[2].resolve(true);
    await expect.poll(cached).toBe('');
    await page.locator('#mcSubject').evaluate(el=>{el.value='';el.dispatchEvent(new Event('change'));});
    await expect(tag).toHaveText('Г');
    expect(errors).toEqual([]);
});

test('saved subject is visible but read-only for a regular user',async ({page})=>{
    const errors = await setup(page,{tasks:[{...legacy[0],subject:'МатАн'},legacy[1]]});
    await page.goto('/matcenter.html?grade=grade-9&subject=МатАн');
    await ready(page);
    await expect(page.locator('#tasksContainer abbr.mc-subject')).toHaveText('МатАн');
    await expect(page.locator('button.mc-subject')).toHaveCount(0);
    expect(errors).toEqual([]);
});

async function interceptStatuses(page) {
    const writes = [];
    await page.route('https://script.google.com/**', async route => {
        const data = route.request().postDataJSON();
        if (data.action !== 'changeStatus') return route.fallback();
        const success = await new Promise(resolve => writes.push({ data, resolve }));
        await route.fulfill({ json: { success } });
    });
    return writes;
}

async function pickStatus(page, number, label) {
    await page.getByRole('button', { name: 'Изменить статус задачи ' + number, exact: true }).click();
    await page.getByRole('menuitemradio', { name: label }).click();
    await expect(page.locator('.status-dropdown')).toHaveCount(0);
}

test('Решать combines classroom status with personal progress and keeps unfinished parts', async ({page}) => {
    const yearTasks = ['Р','От','П','','Н','Н'].map((status,i) => ({
        number:279+i, grade:'grade-10', academicYear:'2026/2027', status,
        taskId:'g10-2026-t'+(279+i), seriesId:'g10-2026-s21', seriesTitle:'Серия 21',
        description:'Условие ' + (279+i), parts:i === 5 ? ['a','b'] : []
    }));
    const errors = await setup(page, {admin:true, tasks:[], yearTasks});
    const writes = await interceptStatuses(page);
    await page.goto('/matcenter.html?grade=grade-10&view=reading');
    await ready(page);
    const counter = page.locator('#toSolveTasks');
    await expect(counter).toHaveText('5');
    await page.locator('#tasksContainer .task-card').filter({hasText:'Условие 280'}).locator('.task-solved-check').click();
    await expect(counter).toHaveText('4');
    await openMatcenterMenu(page);
    await page.locator('#statsContainer [data-filter="to-solve"]').click();
    await expect(page).toHaveURL(/filter=to-solve/);
    const cards = page.locator('#toSolveContainer .task-card');
    const numbers = cards.locator('.task-number-label');
    await expect(numbers).toHaveText(['Задача 281','Задача 282','Задача 283','Задача 284']);
    const parts = cards.filter({hasText:'Условие 284'});
    await parts.locator('[data-part="a"]').click();
    await expect(parts.locator('[data-part="a"]')).toHaveAttribute('aria-pressed','true');
    await expect(counter).toHaveText('4');
    await parts.locator('[data-part="b"]').click();
    await expect(parts).toHaveCount(0);
    await expect(counter).toHaveText('3');
    await cards.first().locator('.task-solved-check').click();
    await expect(numbers).toHaveText(['Задача 282','Задача 283']);
    await expect(counter).toHaveText('2');
    await page.reload();
    await expect(numbers).toHaveText(['Задача 282','Задача 283']);
    await pickStatus(page,283,'Разобрано');
    await expect(counter).toHaveText('1');
    await expect(numbers).toHaveText(['Задача 282']);
    await expect.poll(() => writes.length).toBe(1);
    writes[0].resolve(true);
    await page.locator('[data-filter="all-tasks"]').click();
    await page.locator('#tasksContainer .task-card').filter({hasText:'Условие 280'}).locator('.task-solved-check').click();
    await page.locator('[data-filter="to-solve"]').click();
    await expect(numbers).toHaveText(['Задача 280','Задача 282']);
    await expect(counter).toHaveText('2');
    expect(errors).toEqual([]);
});

test('Решать works on a phone for one series, remote marks and the last remaining task', async ({page}) => {
    const yearTasks = [277,279,280].map(number => ({
        number, grade:'grade-10', academicYear:'2026/2027', status:'Н',
        taskId:'g10-2026-t'+number, seriesId:number === 277 ? 'g10-2026-s20' : 'g10-2026-s21',
        seriesTitle:number === 277 ? 'Серия 20' : 'Серия 21', description:'Условие '+number
    }));
    const errors = await setup(page, {tasks:[], yearTasks});
    await page.setViewportSize({width:320,height:740});
    const series = model.seriesKey({...yearTasks[1],_endpointIdx:3});
    await page.goto('/matcenter.html?grade=grade-10&view=reading&filter=to-solve&series='+encodeURIComponent(series));
    const tasks = page.locator('#toSolveContainer .task-card');
    await expect(tasks).toHaveCount(2);
    await expect(page.locator('#toSolveTasks')).toHaveText('2');
    await page.evaluate(async () => {
        const key = getSolvedTaskKey(allTasks.find(t=>t.number===279));
        await firebase.database().ref().update({[key]:{solved:true,updatedAt:Date.now()}});
    });
    await expect(tasks.locator('.task-number-label')).toHaveText(['Задача 280']);
    await tasks.locator('.task-solved-check').click();
    await expect(page.locator('#toSolveTasks')).toHaveText('0');
    await expect(page.locator('#toSolveContainer')).toContainText('Все задачи решены или разобраны');
    await page.locator('#toSolveContainer .empty-grade-reset').click();
    await expect(page).toHaveURL(/filter=all-tasks/);
    await expect(page.locator('#tasksContainer .task-card.user-solved')).toHaveCount(2);
    expect(errors).toEqual([]);
});

test('admin status buttons stay visible for every status and the menu fits a phone', async ({ page }, info) => {
    const tasks = ['Р','От','Н','','П'].map((status,i) => ({...legacy[i], number: 264+i, status}));
    const errors = await setup(page, {admin:true, tasks});
    for (const [width,view] of [[320,'compact'],[1280,'reading']]) {
        await page.setViewportSize({width,height:640});
        await page.goto('/matcenter.html?grade=grade-9&view='+view);
        await ready(page);
        const buttons = page.locator('#tasksContainer button.task-status-badge');
        await expect(buttons).toHaveCount(tasks.length);
        const header = page.locator('#tasksContainer .task-header').first();
        await expect.poll(() => header.evaluate(node => {
            const number = node.querySelector('.task-number').getBoundingClientRect();
            const button = node.querySelector('.task-status-badge').getBoundingClientRect();
            return number.top < button.bottom && button.top < number.bottom;
        })).toBe(true);
        for (const button of await buttons.all()) {
            await expect(button).toBeVisible();
            await button.scrollIntoViewIfNeeded();
            await button.click();
            const menu = page.locator('.status-dropdown');
            await expect(menu.locator('[aria-checked=true]')).toBeFocused();
            const box = await menu.boundingBox();
            expect(box.x).toBeGreaterThanOrEqual(0);
            expect(box.x + box.width).toBeLessThanOrEqual(width);
            expect(box.y + box.height).toBeLessThanOrEqual(640);
            await page.keyboard.press('Escape');
            await expect(button).toBeFocused();
        }
        await page.locator('#tasksContainer .task-card').first().evaluate(node => node.scrollIntoView({block:'center',behavior:'instant'}));
        await page.screenshot({path: info.outputPath('statuses-'+width+'.png')});
    }
    await page.goto('/matcenter.html?grade=grade-summer-9-10');
    await ready(page);
    await expect(page.locator('#tasksContainer button.task-status-badge')).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('admin status changes immediately, coalesces choices and rolls back only the failed write', async ({page}) => {
    const tasks = [{...future[0],status:'П',academicYear:'2026/2027',parts:['a','b']},future[1]];
    const errors = await setup(page, {admin:true, tasks:[], yearTasks:tasks});
    const writes = await interceptStatuses(page);
    await page.goto('/matcenter.html?grade=grade-10&view=reading');
    await ready(page);
    const card = page.locator('#tasksContainer .task-card').first();
    await card.locator('.mc-task-hint-toggle').click();
    const original = await card.elementHandle();
    const status = card.locator('button.task-status-badge');
    const cached = () => page.evaluate(() => readTasksCache().tasks.find(t => t.taskId === 'new-1-1').status);
    await pickStatus(page,1,'Разобрано');
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0].data).toMatchObject({grade:'grade-10',taskNumber:'1',taskId:'new-1-1',newStatus:'Р'});
    await expect(card).toHaveClass(/\bsolved\b/);
    await expect(status).toHaveAttribute('aria-busy','true');
    await expect(page.locator('#postponedTasks')).toHaveText('0');
    expect(await cached()).toBe('П');
    await pickStatus(page,1,'Серия');
    await pickStatus(page,1,'Отложена');
    await expect(card).toHaveClass(/postponed/);
    expect(writes).toHaveLength(1);
    writes[0].resolve(true);
    await expect.poll(() => writes.length).toBe(2);
    expect(writes[1].data.newStatus).toBe('От');
    expect(await cached()).toBe('Р');
    await expect(card).toHaveClass(/postponed/);
    writes[1].resolve(false);
    await expect(page.locator('.site-toast-error')).toContainText('статус задачи №1');
    await expect(card).toHaveClass(/\bsolved\b/);
    await expect(status).toHaveAttribute('aria-busy','false');
    await expect(page.locator('#postponedTasks')).toHaveText('0');
    await expect(card.locator('.task-hint')).toBeVisible();
    await expect(card.locator('.mc-task-part')).toHaveCount(2);
    expect(await original.evaluate(node => node.isConnected)).toBe(true);
    expect(await cached()).toBe('Р');
    await pickStatus(page,1,'Разобрано');
    expect(writes).toHaveLength(2);
    expect(errors).toEqual([]);
});

test('admin status keeps later batches and open cards in a filtered list', async ({page}) => {
    const errors = await setup(page, {admin:true, tasks:legacy});
    const writes = await interceptStatuses(page);
    await page.goto('/matcenter.html?grade=grade-9&filter=unsolved&view=compact');
    const cards = page.locator('#unsolvedContainer .task-card');
    await cards.first().waitFor();
    // Scrolling into view already loads the next batch. Its sentinel is
    // removed by the observer before a pointer click on it can finish.
    await cards.last().scrollIntoViewIfNeeded();
    const next = cards.nth(61);
    await expect(next).toBeAttached();
    await next.locator('.task-condition-toggle').click();
    await expect(next).toHaveClass(/\bopen\b/);
    const original = await next.elementHandle();
    await pickStatus(page,70,'Разобрано');
    await expect(page.locator('#unsolvedTasks')).toHaveText('129');
    await expect(cards.nth(60).locator('.task-number-label')).toHaveText('Задача 69');
    await expect(cards.nth(60)).toHaveClass(/\bopen\b/);
    await expect(cards.nth(60).locator('.task-description')).toBeVisible();
    expect(await original.evaluate(node => node.isConnected)).toBe(true);
    await expect.poll(() => writes.length).toBe(1);
    writes[0].resolve(true);
    await expect.poll(() => page.evaluate(() => matcenterStatusWrites.size)).toBe(0);
    expect(await original.evaluate(node => node.isConnected)).toBe(true);
    expect(errors).toEqual([]);
});

test('admin status updates are independent across series and restore filtered results on failure', async ({page}) => {
    const errors = await setup(page, {admin:true, tasks:[future[0],future[3]]});
    const writes = await interceptStatuses(page);
    await page.goto('/matcenter.html?grade=grade-10&status=Н&view=reading');
    await ready(page);
    const list = page.locator('#tasksContainer');
    const cards = list.locator('.task-card');
    await expect(cards).toHaveCount(2);
    for (let i=0; i<2; i++) {
        await cards.first().locator('.task-status-badge').click();
        await page.getByRole('menuitemradio', { name:'Разобрано' }).click();
        await expect(list.locator('.mc-series-divider')).toHaveCount(1-i);
        await expect(page.locator('#mcResultSummary')).toContainText('Найдено: '+(1-i));
    }
    await expect.poll(() => writes.length).toBe(2);
    expect(writes.map(item => item.data.taskId).sort()).toEqual(['new-1-1','new-2-1']);
    writes.find(item => item.data.taskId === 'new-1-1').resolve(true);
    writes.find(item => item.data.taskId === 'new-2-1').resolve(false);
    await expect.poll(() => page.evaluate(() => matcenterStatusWrites.size)).toBe(0);
    await expect(cards).toHaveCount(1);
    await expect(list.locator('.mc-series-divider')).toHaveText('Серия 2. Геометрия');
    await expect(page.locator('#mcResultSummary')).toContainText('Найдено: 1');
    await expect(page.locator('#currentSeries')).toHaveText('1');
    expect(errors).toEqual([]);
});

test('admin status survives a pending refresh and a stale read arriving after save', async ({page}) => {
    const errors = await setup(page, {admin:true, tasks:legacy.slice(0,2)});
    const writes = await interceptStatuses(page);
    await page.goto('/matcenter.html?grade=grade-9');
    await ready(page);
    await pickStatus(page,2,'Без статуса');
    await expect.poll(() => writes.length).toBe(1);
    await page.evaluate(() => loadTasksFromGoogleSheets());
    const button = page.locator('#tasksContainer button.task-status-badge').first();
    await expect(button).toHaveClass(/empty/);
    await expect(button).toHaveAttribute('aria-busy','true');
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await page.route('https://script.google.com/**', async route => {
        await gate;
        return route.fallback();
    });
    const refresh = page.evaluate(() => loadTasksFromGoogleSheets(false,true));
    await expect.poll(() => page.evaluate(() => !!matcenterTasksLoadController)).toBe(true);
    writes[0].resolve(true);
    await expect(button).toHaveAttribute('aria-busy','false');
    release();
    await refresh;
    await expect(button).toHaveClass(/empty/);
    expect(await page.evaluate(() => readTasksCache().tasks.find(t => t.grade==='grade-9' && t.number===2).status)).toBe('');
    expect(errors).toEqual([]);
});

test('deep link loads paginated task and restores position after reload', async ({ page }) => {
    const errors = await setup(page);
    const target = model.identity({ ...legacy[0], numberText: '1' });
    await page.goto('/matcenter.html?' + new URLSearchParams({ grade: 'grade-9', task: target, view: 'reading' }));
    const card = page.locator('.task-card').filter({ has: page.locator('.task-number-label', { hasText: /^Задача 1$/ }) });
    await expect(card).toBeFocused();
    await expect(card).toBeInViewport();
    await page.evaluate(() => { rememberMatcenterRoute(false); saveMatcenterReadingPlace(); });
    const offset = (await card.boundingBox()).y;
    await page.reload();
    await expect(card).toBeInViewport();
    await expect.poll(async () => Math.abs((await card.boundingBox()).y - offset)).toBeLessThan(40);
    expect(errors).toEqual([]);
});

for (const width of [320,390,1440]) test('series, types, previews, progress and focus at '+width, async ({page},info) => {
    const yearTasks = [256,257,258,259,260].map(number => ({
        grade:'grade-10',taskId:'g10-2026-t'+number,number,status:'Н',
        academicYear:'2026/2027',seriesId:'g10-2026-s19',seriesTitle:'Серия 19',
        description:number===257 ? 'Три пункта: a) $x$; b) $y$; c) $z$.' : 'Условие $x^2$ задачи '+number+'.',
        parts:number===257?['a','b','c']:[]
    }));
    await page.setViewportSize({width,height:844});
    const errors = await setup(page,{dark:width===320,admin:true,tasks:[],yearTasks});
    await page.goto('/matcenter.html?grade=grade-10');
    await ready(page);
    const root=page.locator('#tasksContainer');
    const head=root.locator('.mc-sheet-head'), cards=root.locator('.task-card');
    await expect(cards.locator('.mc-subject')).toHaveText(['Г','Г','Г','АТЧ','АТЧ']);
    await expect(page.locator('#mcDesktopModes [data-mode=reading]')).toHaveAttribute('aria-pressed','true');
    await expect(cards.nth(1).locator('.mc-part-start')).toHaveCount(3);
    await cards.nth(1).locator('.mc-task-part').first().click();
    await expect(head.locator('output')).toHaveText('0,33 из 5 · 6,67%');
    const desktop = width > 768;
    if (desktop) {
        const title=await head.locator('.mc-series-divider').boundingBox();
        const modes=await page.locator('#mcDesktopModes').boundingBox();
        const progress=await head.locator('output').boundingBox();
        expect(modes.y+modes.height).toBeLessThan(title.y);
        expect(progress.x).toBeGreaterThan(title.x+title.width);
        const row = await head.boundingBox();
        expect(progress.x+progress.width).toBeLessThanOrEqual(row.x+row.width+1);
        await expect(page.locator('#mcDesktopModes svg:visible')).toHaveCount(3);
        await expect(cards.first().locator('.mc-status-text')).toHaveText('Серия');
        await expect(cards.first().locator('.mc-status-flag')).toBeVisible();
        const first=await cards.first().boundingBox(), second=await cards.nth(1).boundingBox();
        expect(first.x).toBe(second.x);
        expect(first.y+first.height).toBeCloseTo(second.y,0);
    }
    async function setMode(mode) {
        if (!desktop) await page.locator('#mcPhoneView').click();
        await page.locator(desktop?'#mcDesktopModes':'#mcViewPanel').locator('[data-mode='+mode+']').click();
    }
    await setMode('compact');
    const preview=cards.first().locator('.task-description-inner');
    await expect(preview).toBeVisible();
    await expect(preview.locator('.katex')).toHaveCount(1);
    expect(await cards.first().locator('.task-condition-toggle').evaluate(el=>getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
    if (desktop) {
        const expand=await cards.first().locator('.mc-focus-open').boundingBox();
        const disclosure=await cards.first().locator('.task-condition-toggle').boundingBox();
        expect(Math.abs(expand.y-disclosure.y)).toBeLessThan(2);
        expect(disclosure.x).toBeGreaterThanOrEqual(expand.x+expand.width);
        await preview.click();
        await expect(cards.first()).toHaveClass(/\bopen\b/);
        await cards.first().locator('.task-condition-toggle').click();
        await expect(cards.first()).not.toHaveClass(/\bopen\b/);
    }
    await cards.first().locator('.task-condition-toggle').click();
    await expect(cards.first()).toHaveClass(/\bopen\b/);
    await head.locator('.mc-series-divider button').click();
    await expect(root.locator('.task-card:visible')).toHaveCount(0);
    await head.locator('.mc-series-divider button').click();
    await cards.nth(1).locator(desktop ? '.mc-focus-open' : '.mc-number-focus').click();
    await expect(root.locator('.task-card:visible')).toHaveCount(1);
    await expect(cards.nth(1)).toBeVisible();
    await expect(cards.nth(1).locator('.mc-task-part').first()).toHaveAttribute('aria-pressed','true');
    if (desktop) {
        await page.keyboard.press('ArrowLeft');
        await expect(cards.first()).toBeVisible();
        await page.keyboard.press('ArrowRight');
        await expect(cards.nth(1)).toBeVisible();
        await page.setViewportSize({width:390,height:844});
        await expect(cards.nth(1)).toBeVisible();
        await expect(cards.nth(1).locator('.mc-task-part').first()).toHaveAttribute('aria-pressed','true');
        await page.setViewportSize({width,height:844});
    }
    await head.getByRole('button',{name:'Следующая задача'}).click();
    await expect(cards.nth(2)).toBeVisible();
    await page.screenshot({path:info.outputPath('focus-'+width+'.png')});
    await setMode('reading');
    await expect(root.locator('.task-card:visible')).toHaveCount(5);
    if (await page.locator('#mcFilterToggle').isVisible()) await page.locator('#mcFilterToggle').click();
    await page.locator('#mcSubject').selectOption('АТЧ');
    await expect(cards).toHaveCount(2);
    await expect(head.locator('output')).toHaveText('0,33 из 5 · 6,67%');
    await page.reload();
    await ready(page);
    await expect(page.locator('#mcSubject')).toHaveValue('АТЧ');
    await expect(cards).toHaveCount(2);
    await setMode('focus');
    await page.setViewportSize({width:1100,height:840});
    await expect(root.locator('.task-card:visible')).toHaveCount(1);
    await expect(page.locator('#mcDesktopModes [data-mode=focus]')).toHaveAttribute('aria-pressed','true');
    await expect(cards.first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(root.locator('.task-card:visible')).toHaveCount(2);
    await expect(page.locator('#mcDesktopModes [data-mode=reading]')).toHaveAttribute('aria-pressed','true');
    expect(errors).toEqual([]);
});

test('phone assets load only on demand and a failed fetch retains the original navigation', async ({page}) => {
    const errors = await setup(page);
    const requests = [];
    page.on('request', request => {
        const path = new URL(request.url()).pathname;
        if (path.endsWith('/67-phone.js') || path.endsWith('/matcenter-phone.css')) requests.push(path);
    });
    await page.setViewportSize({width:1280,height:850});
    await page.goto('/matcenter.html?grade=grade-10');
    await ready(page);
    expect(requests).toEqual([]);
    await page.setViewportSize({width:390,height:850});
    await expect(page.locator('#mcPhoneGrade')).toBeVisible();
    expect(requests.sort()).toEqual(['/matcenter/67-phone.js','/styles/matcenter-phone.css']);
    await page.route('**/67-phone.js*',route=>route.abort());
    await page.reload();
    await ready(page);
    await expect(page.locator('#mcPhone')).toBeHidden();
    await expect(page.locator('#gradeSwitcher')).toBeVisible();
    await page.locator('#searchInput').fill('12');
    await expect(page.locator('#tasksContainer .task-card')).toHaveCount(2);
    expect(errors).toEqual([]);
});

test('phone series header, numeric jump, search history and filters use the same live controls', async ({page},info) => {
    const yearTasks=Array.from({length:24},(_,i)=>{
        const number=267+i, series=number<279?20:21;
        return { number, grade:'grade-10', academicYear:'2026/2027', status:series===20?'Р':'Н',
            taskId:'g10-2026-t'+number, seriesId:'g10-2026-s'+series, seriesTitle:'Серия '+series,
            description:'Докажите, что $x^2 + 1 > 0$. Условие задачи '+number+'.' };
    });
    const errors=await setup(page,{tasks:[],yearTasks,dark:true});
    const key=model.seriesKey({...yearTasks[12],_endpointIdx:3});
    for (const width of [320,390]) {
        await page.setViewportSize({width,height:844});
        await page.goto('/matcenter.html?grade=grade-10&series='+encodeURIComponent(key)+'&view=reading');
        await ready(page);
        const first=page.locator('#tasksContainer .task-description').first();
        const header=page.locator('#mcPhone');
        await expect(header).toBeInViewport({ratio:1});
        await expect(page.locator('#expBottomNav')).toBeHidden();
        await expect(header.locator('#mcSeriesRow label')).toHaveText('Серия 21');
        await expect(page.locator('#tasksContainer .mc-series-divider button')).toHaveAttribute('data-range','№ 279–290');
        await expect(header.locator('#totalTasks')).toHaveText('12');
        await expect(header.locator('#toSolveTasks')).toHaveText('12');
        await expect.poll(async()=> (await first.boundingBox()).y).toBeLessThanOrEqual(210);
        await expect(page.locator('#tasksContainer .mc-sheet-modes')).toBeHidden();
        await page.screenshot({path:info.outputPath('compact-header-'+width+'.png')});
    }
    const input=page.locator('#searchInput');
    await page.locator('#mcOpenSearch').click();
    await expect(input).toBeFocused();
    await input.fill('№ 277');
    const jump=page.locator('.mc-number-jump');
    await expect(jump).toContainText('Серия 20 · № 277');
    await expect(jump.locator('.katex')).toBeVisible();
    await jump.click();
    await expect(page.locator('#mcSeriesRow label')).toHaveText('Серия 20');
    await expect(page.locator('[data-task-key][data-number="277"]')).toBeFocused();
    await expect(input).toBeHidden();
    await page.goBack();
    await expect(input).toHaveValue('№ 277');
    await expect(jump).toBeVisible();
    await page.locator('#mcCloseSearch').click();
    await expect(page.locator('#tasksContainer .task-card')).toHaveCount(12);
    await page.keyboard.press('Control+k');
    await expect(input).toBeFocused();
    await input.fill('284');
    await input.press('Enter');
    await expect(page.locator('[data-task-key][data-number="284"]')).toBeFocused();
    await expect(input).toBeHidden();
    await page.keyboard.press('/');
    await expect(input).toBeFocused();
    await input.press('Escape');
    await page.locator('#mcFilterToggle').click();
    await page.locator('#mcFiltersPanel [data-filter="current-series"]').click();
    await expect(page.locator('#mcFiltersPanel')).toBeHidden();
    await expect(page.locator('#currentSeriesContainer .task-card')).toHaveCount(12);
    await page.locator('#mcActiveFilters button').click();
    await page.locator('#mcFilterToggle').click();
    await page.locator('#statusFilter').selectOption('Р');
    await page.locator('#mcFiltersPanel form button').click();
    await expect(page.locator('.no-results-message')).toBeVisible();
    await page.locator('#mcActiveFilters button').click();
    await expect(page.locator('#tasksContainer .task-card')).toHaveCount(12);
    await page.locator('#mcFilterToggle').click();
    await page.locator('#mcSubject').selectOption('Г');
    await page.setViewportSize({width:1100,height:850});
    await expect(page.locator('#mcFiltersPanel')).toBeHidden();
    await expect(page.locator('.mc-toolbar #mcSubject')).toHaveValue('Г');
    await expect(page.locator('#mcSeriesSelect')).toHaveValue(key);
    await expect(page.locator('#statsContainer button')).toHaveCount(6);
    await expect(page.locator('#mcSeriesRow label')).toHaveText('Серия');
    await page.setViewportSize({width:320,height:844});
    await expect(page.locator('#mcActiveFilters button')).toHaveCount(1);
    await page.locator('#mcFilterToggle').click();
    await page.locator('#mcResetFilters').click();
    await expect(page.locator('#tasksContainer .task-card')).toHaveCount(12);
    await page.locator('#mcPhoneGrade').selectOption('grade-summer-9-10');
    await expect(page.locator('#statsContainer')).toBeHidden();
    await expect(page.locator('#mcSeriesRow')).toBeHidden();
    await expect(page.locator('#mcGradeLabel')).toHaveText('Лето 9–10');
    await page.locator('#mcFilterToggle').click();
    await page.locator('#statusFilter').selectOption('topic-mayskie');
    await page.keyboard.press('Escape');
    await expect(page.locator('#mcActiveFilters button')).toContainText('Майские сборы');
    expect(errors).toEqual([]);
});

test('mobile compact controls fit and keep one task column in both themes', async ({ page }, info) => {
    const errors = await setup(page, { dark: true });
    for (const width of [320, 390, 768]) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto('/matcenter.html?grade=grade-10');
        await ready(page);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
        const cards = await page.locator('#tasksContainer .task-card').evaluateAll(nodes => nodes.slice(0, 2).map(n => { const r = n.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width }; }));
        expect(cards[0].x).toBe(cards[1].x);
        expect(cards[1].y).toBeGreaterThan(cards[0].y);
        expect(cards[0].y).toBeLessThan(195);
        expect(await page.locator('.mc-series-divider').first().evaluate(el=>el.getBoundingClientRect().height)).toBeLessThan(40);
        await expect(page.locator('#mcSearchScope')).toBeHidden();
        await page.locator('#mcFilterToggle').click();
        for (const button of ['#mcSearchScope', '#statusFilter']) {
            const r = await page.locator(button).boundingBox();
            expect(r.x).toBeGreaterThanOrEqual(0);
            expect(r.x + r.width).toBeLessThanOrEqual(width + 1);
        }
        await expect(page.locator('#sidebar .mc-view-switch')).toHaveCount(1);
        await page.screenshot({ path: info.outputPath(`mobile-${width}.png`) });
    }
    expect(errors).toEqual([]);
});

test('home grade default, previous section, browser back and unchanged summer topics', async ({ page }) => {
    const errors = await setup(page, { home: '9' });
    await page.goto('/matcenter.html');
    await ready(page);
    await expect(page.locator('#gradeSwitcher [data-grade="grade-9"]')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#mcGradeButton').click();
    await page.locator('#gradeSwitcher [data-grade="grade-10"]').click();
    await page.locator('#mcGradeButton').click();
    await page.locator('#gradeSwitcher [data-grade="grade-summer-9-10"]').click();
    await expect(page.locator('#statsContainer [data-filter=postponed]')).toBeHidden();
    await page.locator('#mcFilterToggle').click();
    await expect(page.locator('#mcSeriesSelect')).toBeHidden();
    await expect(page.locator('#mcPrintButton')).toBeEnabled();
    await page.locator('#statusFilter').selectOption('topic-mayskie');
    await expect(page.locator('#tasksContainer .task-card')).toHaveCount(1);
    await expect(page.locator('#allTasksTitle')).toContainText('Майские сборы');
    await page.goBack();
    await expect(page.locator('#statusFilter')).toHaveValue('');
    await page.goBack();
    await expect(page.locator('#gradeSwitcher [data-grade="grade-10"]')).toHaveAttribute('aria-pressed', 'true');
    await page.goto('/matcenter.html');
    await ready(page);
    await expect(page.locator('#gradeSwitcher [data-grade="grade-10"]')).toHaveAttribute('aria-pressed', 'true');
    expect(errors).toEqual([]);
});

test('a saved feed preference preserves the Matcenter toolbar and reading mode', async ({ page }, info) => {
    const errors = await setup(page, { old: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/matcenter.html');
    await ready(page);
    await expect(page.locator('body')).toHaveClass(/exp-prism/);
    await expect(page.locator('body')).not.toHaveAttribute('data-reader-layout', /.+/);
    await openMatcenterMenu(page);
    await page.locator('[data-mc-view="reading"]').click();
    await expect(page.locator('#tasksContainer .task-card.open')).toHaveCount(6);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: info.outputPath('legacy-mobile.png') });
    expect(errors).toEqual([]);
});

test('direct task links do not bypass access checks', async ({ page }) => {
    await setup(page, { allowed: false });
    await page.goto('/matcenter.html?grade=grade-9&task=1&view=reading');
    await expect(page.locator('#authOverlay')).toBeVisible();
    await expect(page.locator('.task-card')).toHaveCount(0);
});

for (const dark of [false, true]) test(`camp menu order and proportional three-digit counter, dark=${dark}`, async ({page}, info) => {
    const fullCamp = Array.from({length:134}, (_, i) => ({...camp[0], number:i+1,
        taskId:`camp-2026-t${String(i+1).padStart(3,'0')}`, status:i+1 === 120 ? '' : 'Р'}));
    const errors = await setup(page, {dark, campTasks:fullCamp});
    const order = ['grade-9','grade-summer-9-10','grade-camp-2026','grade-10','grade-summer-10-11','grade-11'];
    for (const width of [1440, 320]) {
        await page.setViewportSize({width,height:844});
        await page.goto('/matcenter.html?grade=grade-camp-2026');
        await ready(page);
        await expect(page.locator('link[href*="styles/matcenter-refresh.css"]')).toHaveAttribute('href', 'styles/matcenter-refresh.css?v=20261214-1');
        expect(await page.locator('#gradeSwitcher [data-grade]').evaluateAll(els=>els.map(el=>el.dataset.grade))).toEqual(order);
        expect(await page.locator('#mcSidebarGrade option').evaluateAll(els=>els.map(el=>el.value))).toEqual(order);
        const active = page.locator('#gradeSwitcher [data-grade="grade-camp-2026"]');
        await expect(active.locator('.grade-card-title')).toHaveText('Лагерь 9');
        const counter = active.locator('.mc-count');
        await expect(counter).toHaveText('134');
        const typography = await counter.evaluate(el=>({numeric:getComputedStyle(el).fontVariantNumeric,
            spacing:getComputedStyle(el).letterSpacing, whitespace:getComputedStyle(el).whiteSpace}));
        expect(typography.numeric).toContain('proportional-nums');
        expect(typography.numeric).not.toContain('tabular-nums');
        expect(typography.spacing).toBe('normal');
        expect(typography.whitespace).toBe('nowrap');
        if (width > 768) await page.locator('#mcGradeButton').click();
        const box = await (width <= 768 ? page.locator('#mcPhoneGrade') : active).boundingBox();
        if (width <= 768) {
            await expect(page.locator('#mcGradeLabel')).toHaveText('Лагерь 9');
            expect(await page.locator('#mcPhoneGrade option').evaluateAll(els=>els.map(el=>el.value))).toEqual(order);
        }
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x+box.width).toBeLessThanOrEqual(width);
        expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
        expect(await page.evaluate(()=>allTasks.filter(t=>t.grade==='grade-camp-2026'&&t.status==='Р').length)).toBe(133);
        await page.screenshot({path:info.outputPath(`camp-menu-${width}.png`)});
        if (width <= 768) await page.locator('#mcOpenSearch').click();
        await page.locator('#searchInput').fill('120');
        await expect(page.locator('#tasksContainer .task-card')).toHaveCount(1);
        await expect(page.locator('#tasksContainer .task-number-label')).toHaveText('Задача 120');
        await expect(page.locator('#tasksContainer .task-status-badge')).toHaveCount(0);
        await page.locator('#searchInput').fill('121');
        await expect(page.locator('#tasksContainer .task-number-label')).toHaveText('Задача 121');
        await expect(page.locator('#tasksContainer .task-status-badge')).toHaveText('Разобрано');
        await page.locator('#searchInput').fill('');
    }
    expect(errors).toEqual([]);
});

test('camp is a separate archive with original ascending numbers, additions and independent progress', async ({page}) => {
    const errors = await setup(page);
    await page.setViewportSize({width:320,height:844});
    await page.goto('/matcenter.html?grade=grade-camp-2026');
    await ready(page);
    await expect(page.locator('#mcSidebarGrade')).toHaveValue('grade-camp-2026');
    await expect(page.locator('#allTasksTitle')).toHaveText('Лагерь 9 — все задачи');
    expect(await page.locator('#tasksContainer .task-number-label').allTextContents()).toEqual(['Задача 1','Задача 134']);
    const active = await page.locator('#mcPhoneGrade').boundingBox();
    expect(active.x).toBeGreaterThanOrEqual(0);
    expect(active.x+active.width).toBeLessThanOrEqual(320);
    await expect(page.locator('#mcSeriesSelect option')).toHaveCount(3);
    await page.locator('#mcSeriesSelect').selectOption(JSON.stringify(['grade-camp-2026',2,'camp-2026-add-01']));
    await expect(page.locator('#tasksContainer .task-card')).toHaveCount(1);
    await page.locator('#tasksContainer .task-solved-check').click();
    await expect(page.locator('#solvedCount')).toHaveText('1');
    const key = await page.locator('#tasksContainer .task-card').getAttribute('data-solved-key');
    expect(key).toMatch(/^series__/);
    await page.locator('#mcSeriesSelect').selectOption('');
    await page.locator('#mcOpenSearch').click();
    await page.locator('#searchInput').fill('134');
    await expect(page.locator('#tasksContainer .task-card')).toHaveCount(1);
    await expect(page.locator('#tasksContainer .task-number-label')).toHaveText('Задача 134');
    await page.reload();
    await ready(page);
    await expect(page.locator('#gradeSwitcher [data-grade="grade-camp-2026"]')).toHaveAttribute('aria-pressed','true');
    expect(errors).toEqual([]);
});

for (const old of [false, true]) test(`mobile header keeps navigation and reveals tools on upward scroll, legacy=${old}`, async ({ page }, info) => {
    const errors = await setup(page, { dark: true, old });
    for (const width of [320, 390, 768]) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto('/matcenter.html?grade=grade-9&view=reading');
        await ready(page);
        const header = page.locator('#mcPhone .mc-phone-top');
        const tools = page.locator('#mcPhone .mc-phone-tools');
        await expect(page.locator('#all-tasks .part-title-row')).toBeHidden();
        for (const top of [1000, 1600, 1100]) {
            await page.evaluate(y => window.scrollTo(0, y), top);
            await expect.poll(async () => Math.abs((await header.boundingBox()).y)).toBeLessThanOrEqual(1);
            await expect(tools).toHaveCSS('opacity',top===1100?'1':'0');
            const box = await header.boundingBox();
            expect(box.x).toBeGreaterThanOrEqual(0);
            expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
            expect(box.height).toBeLessThan(100);
        }
        await page.screenshot({ path: info.outputPath(`sticky-${width}.png`) });
        await page.evaluate(() => openMobileMenu());
        await expect(page.locator('#mcSidebarGrade')).toBeVisible();
        await page.evaluate(() => closeMobileMenu());
        await page.evaluate(() => window.scrollTo(0, 0));
        await expect(tools).toHaveCSS('opacity','1');
        await expect(header).toBeInViewport({ratio:1});
    }
    expect(errors).toEqual([]);
});

test('phone drawer retains categories, compact grade selection and search', async ({ page }, info) => {
    const errors = await setup(page, { dark: true });
    for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto('/matcenter.html?grade=grade-10');
        await ready(page);
        await openMatcenterMenu(page);
        await expect(page.locator('#mcSidebarGrade')).toHaveValue('grade-10');
        await expect(page.locator('#sidebar .nav-link')).toHaveCount(5);
        await page.locator('#sidebar a[href="#current-series"]').click();
        await expect(page.locator('#current-series')).toBeVisible();
        await expect(page.locator('#sidebar a[href="#current-series"]')).toHaveAttribute('aria-current', 'page');
        await openMatcenterMenu(page);
        await page.locator('#mcSidebarGrade').selectOption('grade-summer-9-10');
        await expect(page.locator('#sidebar .nav-link')).toHaveCount(10);
        await expect(page.locator('#mcSidebarGrade')).toBeFocused();
        await page.screenshot({ path: info.outputPath(`sidebar-${width}.png`) });
        const bounds = await page.locator('#mcSidebarGrade').boundingBox();
        expect(bounds.x).toBeGreaterThanOrEqual(0);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
        await page.locator('#sidebar a[href="#topic-mayskie"]').click();
        await expect(page.locator('#allTasksTitle')).toContainText('Майские сборы');
        await openMatcenterMenu(page);
        await page.locator('#mcSidebarSearch').click();
        await expect(page.locator('#searchInput')).toBeFocused();
        if (width < 769) await expect(page.locator('#sidebar')).not.toHaveClass(/open/);
    }
    expect(errors).toEqual([]);
});

test('Matcenter actions and personal progress live in the shared desktop and mobile menu', async ({ page }, info) => {
    const errors = await setup(page, { dark: true });
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
        Object.defineProperty(navigator, 'clipboard', {
            configurable: true, value: { writeText: async value => { window.mcCopiedProgress = value; } }
        });
    });
    for (const width of [1440, 320]) {
        await page.setViewportSize({ width, height: 820 });
        await page.goto('/matcenter.html?grade=grade-9&view=compact');
        await ready(page);
        const sidebar = page.locator('#sidebar');
        const main = page.locator('main');
        const print = sidebar.locator('#mcPrintButton');
        const share = sidebar.locator('#shareSolvedTasksBtn');
        await expect(main.locator('#mcPrintButton, [data-refresh], .mc-view-switch, #matcenterProgress')).toHaveCount(0);
        await expect(main.locator('#gradeSwitcher, #searchInput, #statsContainer')).toHaveCount(3);
        await expect(main.locator('#mcSeriesRow')).toBeHidden();
        await page.screenshot({ path: info.outputPath(`main-${width}.png`) });
        await openMatcenterMenu(page);
        await expect(sidebar.locator('#solvedCount')).toHaveText('1');
        await expect(sidebar.locator('#solvedTotal')).toHaveText('130');
        await expect(share).toBeVisible();
        await page.screenshot({ path: info.outputPath(`menu-${width}.png`) });

        const refresh = sidebar.getByRole('button', { name: 'Обновить данные' });
        const reloadRequest = page.waitForRequest(request => request.url().includes('script.google.com') &&
            JSON.parse(request.postData() || '{}').action === 'academicYearTasks');
        await refresh.click();
        await reloadRequest;
        await expect(refresh).toBeEnabled();

        await print.click();
        await expect(page.locator('#mcPrintDialog')).toBeVisible();
        await expect(page.getByRole('radio',{name:'Неразобранные',exact:true})).toBeFocused();
        if (width <= 768) await expect(sidebar).toHaveJSProperty('inert',true);
        await page.keyboard.press('Escape');
        await expect(width <= 768 ? mobileMenuToggle(page) : print).toBeFocused();

        await openMatcenterMenu(page);
        await share.click();
        const shareMenu = page.locator('#matcenterSolvedShareMenu');
        await expect(shareMenu).toBeVisible();
        await expect(shareMenu.getByRole('button', { name: 'Telegram' })).toBeFocused();
        await shareMenu.getByRole('button', { name: 'Скопировать текст' }).click();
        await expect.poll(() => page.evaluate(() => window.mcCopiedProgress)).toBe('1: 12');
        await expect(shareMenu).toBeHidden();
        await expect(width <= 768 ? mobileMenuToggle(page) : share).toBeFocused();

        await openMatcenterMenu(page);
        await (width <= 768 ? sidebar : page.locator('#mcDesktopModes')).getByRole('button', { name: 'Чтение' }).click();
        await expect(main.locator('.task-card').first()).toHaveClass(/\bopen\b/);
        if (width <= 768) await expect(sidebar).toHaveJSProperty('inert',true);
    }
    expect(errors).toEqual([]);
});

async function openNavigator(page, width = 1440) {
    const yearTasks = Array.from({length:24}, (_,i) => {
        const number = 267+i, series = number < 279 ? 20 : 21;
        return {number,grade:'grade-10',taskId:'g10-2026-t'+number,academicYear:'2026/2027',
            seriesId:'g10-2026-s'+series,seriesTitle:'Серия '+series,status:number===280?'Р':'Н',
            parts:number===284?['a','b']:[],description:[267,279,284].includes(number)
                ? 'Окружность и $x^2$.' : 'Условие задачи '+number+'.'};
    });
    await page.setViewportSize({width,height:844});
    const errors = await setup(page,{tasks:[],yearTasks,dark:width>768});
    const key = model.seriesKey({...yearTasks[12],_endpointIdx:3});
    await page.goto('/matcenter.html?grade=grade-10&series='+encodeURIComponent(key)+'&view=reading');
    await ready(page);
    return errors;
}

test('navigator jumps within the series, skips reviewed tasks and preserves local favorites', async ({page}) => {
    const errors = await openNavigator(page);
    await expect(page.locator('#mcNumbers button')).toHaveCount(12);
    await expect(page.locator('#mcNext')).toHaveText(/281/);
    const first = page.locator('#tasksContainer .task-description').first();
    expect((await first.boundingBox()).y).toBeLessThan(220);
    await page.locator('#mcNext').click();
    await expect(page.locator('.task-card[data-number="281"]')).toBeFocused();
    await page.locator('#mcNumbers button').last().click();
    await expect(page.locator('.task-card[data-number="290"]')).toBeFocused();
    await page.locator('#mcDesktopModes [data-mode=focus]').click();
    await expect(page.locator('.task-card.mc-focused')).toHaveAttribute('data-number','290');
    await page.keyboard.press('Escape');
    const card = page.locator('#tasksContainer .task-card[data-number="284"]');
    const target = page.locator('#mcNumbers button').filter({hasText:'284'});
    await target.click();
    await expect(card).toBeFocused();
    await card.locator('.mc-task-part').first().click();
    await expect(target).toHaveClass(/mc-partial/);
    await expect(target).toHaveAccessibleName(/50%/);
    await card.locator('.mc-save-task').click();
    await page.locator('#mcFavorites').click();
    await expect(page.locator('#tasksContainer .task-card')).toHaveCount(1);
    await expect(card.locator('.mc-save-task')).toHaveAttribute('aria-pressed','true');
    await page.reload();
    await ready(page);
    await expect(page.locator('#mcFavorites')).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('#tasksContainer .task-card')).toHaveCount(1);
    await card.locator('.mc-save-task').click();
    await expect(page.locator('#tasksContainer .task-card')).toHaveCount(0);
    await expect(page.locator('#tasksContainer')).toContainText('нет избранных задач');
    expect(errors).toEqual([]);
});

test('navigator continues from the last active card after switching series', async ({page}) => {
    const errors = await openNavigator(page);
    await page.locator('#mcNumbers button').evaluateAll(buttons=>{
        buttons[1].click();
        buttons[5].click();
    });
    const card = page.locator('#tasksContainer .task-card[data-number="284"]');
    await expect(card).toBeFocused();
    await card.locator('.mc-task-part').first().click();
    await expect.poll(()=>page.evaluate(()=>localStorage.getItem('matcenter_resume_v1_mc-test'))).toContain('g10-2026-t284');
    await page.locator('#mcSeriesLinks button').filter({hasText:'Серия 20'}).click();
    const resume = page.locator('#mcContinue');
    await expect(resume).toHaveText('Продолжить · № 284');
    await resume.click();
    await expect(card).toBeFocused();
    await expect(card.locator('.mc-task-part').first()).toHaveAttribute('aria-pressed','true');
    expect(errors).toEqual([]);
});

test('navigator restores previously solved parts after removal from the to-solve list', async ({page}) => {
    const errors = await openNavigator(page);
    await page.locator('#statsContainer [data-filter=to-solve]').click();
    const card = page.locator('#toSolveContainer .task-card[data-number="284"]');
    await card.locator('.mc-task-part').first().click();
    await card.locator('.task-solved-check').click();
    await expect(card).toHaveCount(0);
    await expect(page.locator('#mcUndo')).toContainText('284');
    await page.locator('#mcUndo button').click();
    await expect(card.locator('.mc-task-part').first()).toHaveAttribute('aria-pressed','true');
    await expect(card.locator('.mc-task-part').last()).toHaveAttribute('aria-pressed','false');
    await expect(page.locator('#mcUndo')).toBeHidden();
    await page.reload();
    await expect(card.locator('.mc-task-part').first()).toHaveAttribute('aria-pressed','true');
    await expect(card.locator('.mc-task-part').last()).toHaveAttribute('aria-pressed','false');
    expect(errors).toEqual([]);
});

test('navigator searches by subject across series, highlights text outside math and jumps by number', async ({page}) => {
    const errors = await openNavigator(page);
    await page.keyboard.press('/');
    const input = page.locator('#searchInput');
    await expect(input).toBeFocused();
    await input.fill('Г окружность');
    const results = page.locator('#tasksContainer .task-card');
    await expect(results).toHaveCount(2);
    await expect(results.locator('.katex')).toHaveCount(2);
    await expect.poll(()=>page.evaluate(()=>CSS.highlights.get('mc-hit')?.size)).toBe(2);
    await page.locator('#mcFilterToggle').click();
    await page.locator('#mcSearchScope').selectOption('series');
    await expect(results).toHaveCount(1);
    await expect(results).toHaveAttribute('data-number','279');
    await page.locator('#mcSearchScope').selectOption('section');
    await input.fill('№ 267');
    await input.press('Enter');
    await expect(page.locator('#tasksContainer .task-card[data-number="267"]')).toBeFocused();
    await expect(input).toHaveValue('');
    await expect(page.locator('#mcSeriesSelect option:checked')).toHaveText('Серия 20');
    await expect.poll(()=>page.evaluate(()=>CSS.highlights.has('mc-hit'))).toBe(false);
    expect(errors).toEqual([]);
});

test('navigator phone map, type size and focus swipes work together', async ({page}) => {
    const errors = await openNavigator(page,390);
    const panel = page.locator('#mcNumbersPanel');
    await page.locator('#tasksContainer .mc-series-divider button').click();
    await expect(panel).toBeVisible();
    await expect(panel.locator('#mcNumbers button').first()).toHaveCSS('justify-content','center');
    await page.keyboard.press('Escape');
    await page.locator('#mcChooseNumber').click();
    await panel.locator('#mcNumbers button').filter({hasText:'284'}).click();
    await expect(panel).toBeHidden();
    const card = page.locator('#tasksContainer .task-card[data-number="284"]');
    await expect(card).toBeFocused();
    await page.locator('#mcPhoneView').click();
    await page.locator('#mcViewPanel .mc-type-scale button').last().click();
    await expect(page.locator('#mcViewPanel .mc-type-scale')).toContainText('105%');
    await page.keyboard.press('Escape');
    await card.locator('.mc-number-focus').click();
    await card.locator('.task-description-inner').evaluate(el=>{
        for (const [type,x] of [['touchstart',245],['touchend',60]]) {
            const event = new Event(type,{bubbles:true});
            const touches = [{clientX:x,clientY:100}];
            Object.assign(event,{touches,changedTouches:touches});
            el.dispatchEvent(event);
        }
    });
    await expect(page.locator('.task-card.mc-focused')).toHaveAttribute('data-number','285');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(errors).toEqual([]);
});

test('navigator network failure leaves standard grade and reading controls functional', async ({page}) => {
    const errors = await setup(page);
    await page.route('**/68-navigator.js*',route=>route.abort());
    await page.goto('/matcenter.html?grade=grade-10');
    const head = page.locator('#tasksContainer .mc-sheet-head').first();
    await expect(page.locator('#gradeSwitcher')).toBeVisible();
    await head.locator('[data-mode=compact]').click();
    await expect(head.locator('[data-mode=compact]')).toHaveAttribute('aria-pressed','true');
    expect(errors).toEqual([]);
});
