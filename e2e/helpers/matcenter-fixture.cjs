'use strict';

// Keep account, remote writes and archive data isolated from the real services.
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
        const settingsRef = key => {
            const name = 'mc-settings-'+key;
            const read = () => JSON.parse(localStorage.getItem(name) || '{}');
            const listeners = new Set();
            const notify = () => listeners.forEach(fn=>fn({val:read}));
            window.addEventListener('storage',e=>{ if (e.key===name) notify(); });
            return {
                once: async()=>({val:read}),
                on(_event,fn) { listeners.add(fn); notify(); },
                off(_event,fn) { listeners.delete(fn); },
                child(id) {
                    return { transaction:async fn=>{
                        const next=fn(read()[id] ?? null);
                        await this.update({[id]:next});
                        return {snapshot:{val:()=>next}};
                    }};
                },
                async update(patch) {
                    if (window.__mcFailWrites) throw new Error('Test offline');
                    localStorage.setItem(name,JSON.stringify({...read(),...patch}));
                    notify();
                }
            };
        };
        const database = () => ({ ref: path => path?.startsWith('userSettings/') ? settingsRef(path) : ref });
        database.ServerValue = { TIMESTAMP: 1 };
        const authFactory = () => auth;
        authFactory.Auth = { Persistence: { LOCAL: 'local', SESSION: 'session', NONE: 'none' } };
        auth.setPersistence = async () => {};
        window.firebase = { apps: [{}], app: () => ({ options: {} }), initializeApp() {}, auth: authFactory, database };
    }, options);
    return errors;
}

module.exports = {setup, legacy, future, summer, camp};
