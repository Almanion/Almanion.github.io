'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.resolve(__dirname, '../firebase-analytics.js'), 'utf8');
const writes = [];
const listeners = new Set(), intervals = new Map(), timeouts = new Map();
const observers = new Map();
const emit = (target, type, fields) => target.dispatchEvent(Object.assign(new Event(type), fields));
const findWrites = prefix => writes.filter(w => w.key.startsWith(prefix));
let tick = 0, sequence = 0, session = 0, signedIn, modal, changed, denySession;
const midnight = Date.parse('2026-12-25T21:00:00Z');
const base = midnight - 120000;
const database = {
    ref(key) {
        const ref = {
            key: key.split('/').pop(),
            push() { return database.ref(key + '/item-' + (++session)); },
            child(part) { return database.ref(key + '/' + part); },
            async once() {
                assert.match(key, /^visitors\/[^/]+\/firstVisit$/);
                return { exists: () => false };
            },
            set(value) {
                writes.push({ key, value });
                if (denySession && key.startsWith('analyticsSessions/')) return denySession;
                return Promise.resolve();
            },
            update(value) { return ref.set(value); },
            on(_, fn) {
                listeners.add(fn);
                if (key === '.info/connected') fn({ val: () => true });
            },
            off(_, fn) { listeners.delete(fn); },
            orderByChild() { return ref; }, equalTo() { return ref; }
        };
        return ref;
    }
};
const primary = {
    auth: () => ({ onAuthStateChanged(callback) { signedIn = callback; } }),
    database: () => database
};
const firebase = {
    apps: [primary], app: () => primary,
    auth: Object.assign(() => ({}), { Auth: { Persistence: { LOCAL: 'local' } } }),
    database: { ServerValue: { TIMESTAMP: 'server', increment: value => ({ '.sv': { increment: value } }) } },
    initializeApp: () => ({
        auth: () => ({ setPersistence: async () => {}, currentUser: { uid: 'guest', isAnonymous: true } }),
        database: () => database
    })
};
const doc = Object.assign(new EventTarget(), {
    hidden: true, visibilityState: 'hidden', readyState: 'complete',
    title: 'private-title', referrer: 'https://private-host.invalid/user/profile',
    body: { classList: { contains() { return !!modal; } } },
    querySelector(selector) { return selector === '.topic.exp-reader-current' ? currentTopic : null; }
});
let currentTopic = { id: 'molecules', matches: () => true };
const win = Object.assign(new EventTarget(), {
    setTimeout(fn) { timeouts.set(++sequence, fn); return sequence; }, clearTimeout(id) { timeouts.delete(id); },
    performance: { now: () => tick, getEntriesByType: () => [{ duration: 840 }] }
});
const location = { pathname: '/physics-10.html', hostname: 'example.com', hash: '#never-save-me', search: '?private-query' };
const context = {
    window: win, document: doc, location, firebase, firebaseConfig: { apiKey: 'mock' },
    navigator: { userAgent: 'Macintosh PrivateUA', maxTouchPoints: 5 }, URL, console, CustomEvent,
    performance: win.performance, setTimeout: win.setTimeout, clearTimeout: win.clearTimeout,
    setInterval(fn) { intervals.set(++sequence, fn); return sequence; }, clearInterval(id) { intervals.delete(id); },
    localStorage: { setItem() {}, getItem() { return null; } },
    MutationObserver: class {
        constructor(callback) { changed = callback; }
        observe() {} disconnect() { changed = null; }
    },
    PerformanceObserver: class {
        constructor(fn) { this.fn = fn; }
        observe({ type }) { observers.set(type, items => this.fn({ getEntries: () => items })); }
        disconnect() {}
    },
    Date: class extends Date { static now() { return base + tick; } },
    fetch: async () => ({ ok: false })
};
const visibility = hidden => {
    doc.hidden = hidden;
    doc.visibilityState = hidden ? 'hidden' : 'visible';
    emit(doc, 'visibilitychange');
};
function counts() {
    const totals = {};
    for (const { value } of findWrites('usageCounters')) {
        for (const [key, increment] of Object.entries(value)) {
            const metric = key.split('/').pop();
            totals[metric] = (totals[metric] || 0) + increment['.sv'].increment;
        }
    }
    return totals;
}
async function run() {
    // Start the reader first, without running its DOM initialisation. An
    // interaction can happen before Firebase has finished restoring auth.
    doc.readyState = 'loading';
    const reader = fs.readFileSync(path.resolve(__dirname, '../note-runtime.js'), 'utf8');
    vm.runInNewContext(reader, context);
    win.AlmanionCount('bookmarkRemove'); // invisible tab
    visibility(false);
    win.AlmanionCount('bookmarkAdd');
    win.AlmanionCount('bookmarkAdd');
    win.AlmanionCount('unrecognized');
    emit(win, 'almanion:note-filter-changed', { detail: { userChange: true } });
    visibility(true);
    doc.readyState = 'complete';
    vm.runInNewContext(source, context);
    const user = { uid: 'user-id', getIdTokenResult: async () => ({ signInProvider: 'google.com' }), providerData: [{ providerId: 'password' }] };
    await signedIn(user);
    assert.equal(findWrites('analyticsSessions').length, 0, 'background preloads are not visits');
    visibility(false);
    assert.equal(findWrites('presence')[0].value.userAgent, 'tablet');
    const page = findWrites('analyticsSessions')[0];
    assert.equal(page.value.authProvider, 'google.com');
    assert.equal(page.value.referrerHost, 'other');
    assert.equal(page.value.page, '/physics-10.html');
    assert.equal(page.value.device, 'tablet');
    observers.get('layout-shift')([
        { startTime: 50, value: 0.1 }, { startTime: 300, value: 0.04 }, { startTime: 2100, value: 0.06 },
        { startTime: 2550, value: 0.9, hadRecentInput: true }
    ]);
    observers.get('event')([{ duration: 50, interactionId: 1 }, { duration: 86, interactionId: 1 }]);
    tick += 4500;
    emit(win, 'almanion:topic-visible', { detail: { topic: currentTopic } });
    tick += 10600;
    modal = true;
    changed();
    win.AlmanionCount('studyStart');
    win.AlmanionCount('studyAnswer');
    win.AlmanionCount('search_page_formula_hit');
    win.AlmanionCount('search_page_text_secret-query');
    win.AlmanionCount('private-name');
    tick += 12000;
    modal = false;
    changed();
    visibility(true);
    emit(win, 'pagehide');
    assert.equal(findWrites('analyticsSessions').at(-1).value.durationSeconds, 27);
    assert.equal(findWrites('webVitals').at(-1).value.cls, 0.14);
    assert.equal(findWrites('webVitals').at(-1).value.inp, 86);
    assert.deepEqual(counts(), {
        samples: 1, view_molecules: 1, seconds_molecules: 15, engaged_molecules: 1,
        bookmarkAdd: 2, filter: 1,
        studyStart: 1, studyAnswer: 1, search_page_formula_hit: 1
    });
    tick += 3600000;
    intervals.forEach(fn => fn());
    emit(win, 'pageshow', { persisted: true });
    visibility(false);
    assert.ok(findWrites('dailyStats/2026-12-26').length, 'switch daily buckets at Moscow midnight');
    assert.equal(findWrites('analyticsSessions').length, 2, 'bfcache restores the existing opening');
    currentTopic = { id: 'new-topic', matches: () => true };
    emit(win, 'almanion:topic-visible', { detail: { topic: currentTopic } });
    tick += 5600;
    visibility(true);
    assert.equal(findWrites('analyticsSessions').at(-1).value.durationSeconds, 33);
    assert.equal(counts()['seconds_new-topic'], 5);
    assert.equal(counts().samples, 2);
    assert.doesNotMatch(JSON.stringify(writes), /never-save-me|private-|PrivateUA/);
    assert.doesNotMatch(JSON.stringify(findWrites('usageCounters')), /user-id|visitor|authProvider|google\.com|TIMESTAMP/);

    // Reject a previous identity's initial write after the next user logs in.
    let reject;
    denySession = new Promise((_, fail) => { reject = fail; });
    await signedIn(null);
    visibility(false);
    denySession = null;
    await signedIn({ uid: 'new-reader', providerData: [{ providerId: 'password' }] });
    reject(new Error('old credentials'));
    await Promise.resolve();
    tick += 30000;
    intervals.forEach(fn => fn());
    assert.match(findWrites('analyticsSessions').at(-1).key, /new-reader/);
    assert.equal(findWrites('analyticsSessions').at(-1).value.durationSeconds, 30);
    assert.equal(intervals.size, 2, 'only one presence and one usage heartbeat');
    assert.equal(listeners.size, 4, 'only the current identity has subscriptions');
    const limit = findWrites('usageCounters').length;
    visibility(true);
    location.pathname = '/planner.html';
    context.PerformanceObserver.supportedEntryTypes = ['event'];
    await signedIn(user);
    visibility(false);
    const previous = findWrites('usageCounters').length;
    win.AlmanionCount('studyAnswer');
    tick += 30000;
    visibility(true);
    assert.ok(previous >= limit);
    assert.equal(findWrites('usageCounters').length, previous, 'no actions on private pages');
    assert.equal(findWrites('webVitals').at(-1).value.clsSupported, false);
    location.pathname = '/C:/Users/private-name/physics-10.html';
    await signedIn(user);
    visibility(false);
    assert.equal(findWrites('analyticsSessions').at(-1).value.page, '/other');
    visibility(true);
    location.origin = 'https://example.com';
    location.pathname = '/';
    currentTopic = null;
    await signedIn(user);
    visibility(false);
    const homeLink = (path, group, origin = location.origin) => {
        const event = new Event('click');
        const link = { origin, pathname: path, closest: selector => selector === group ? link : null };
        Object.defineProperty(event, 'target', { value: { closest: () => link } });
        doc.dispatchEvent(event);
    };
    homeLink('/physics-10.html', '#homeQuickGrid');
    homeLink('/chemistry-10.html', '.subjects-section');
    homeLink('/games/', '.home-additional-grid');
    homeLink('/planner.html', '#homeQuickGrid');
    homeLink('/physics-10.html', '#homeQuickGrid', 'https://private-origin.invalid');
    visibility(true);
    assert.deepEqual(Object.entries(counts()).filter(([k]) => k.startsWith('home_')), [
        ['home_quick_physics-10', 1], ['home_subjects_chemistry-10', 1], ['home_extra_games', 1]
    ]);
    assert.equal(counts().bookmarkAdd, 2, 'startup buffer is consumed once across account changes');
    assert.doesNotMatch(JSON.stringify(writes), /private-|Users/);
    await new Promise(resolve => setImmediate(resolve));
    const visitorCount = findWrites('visitors/').length;
    const actionCount = findWrites('usageCounters').length;
    const beforeFallback = findWrites('analyticsSessions').length;
    delete firebase.database.ServerValue.increment;
    await signedIn(user);
    visibility(false);
    win.AlmanionCount('bookmarkAdd');
    visibility(true);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(findWrites('visitors/').length, visitorCount, 'private counts cannot fall back to a read-modify-write');
    assert.equal(findWrites('usageCounters').length, actionCount);
    assert.equal(findWrites('analyticsSessions').length, beforeFallback + 1, 'a limited SDK should still record views');
    console.log('telemetry: auth, lifecycle, Moscow dates, performance, privacy and counters passed');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
