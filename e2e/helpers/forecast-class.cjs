'use strict';
const { expect } = require('@playwright/test');
const M = require('../../physics-forecast-core');

async function placeOrder(page) {
    await page.locator('#placeOrder').click();
    await page.locator('#reviewConfirm').click();
    await expect(page.locator('#reviewTitle')).toHaveText(/Сделка принята|Заявка выставлена/);
    await page.locator('#reviewBack').click();
    await expect(page.locator('#tradeSheet')).toBeHidden();
}

async function chooseOutcome(page, side = 'yes') {
    await page.locator('#outcomeList button[data-outcome="' + side + '"]').click();
}

async function mockClass(page, who = 'classmate', firstVisit = false, accounts = {}, withAccount = false) {
    await page.route('https://www.gstatic.com/firebasejs/**', route => route.fulfill({ contentType:'application/javascript', body:'' }));
    if (!withAccount) await page.route('**/account.js*', route => route.fulfill({ contentType:'application/javascript', body:'' }));
    await page.addInitScript(fixture, { who, owner: M.OWNER, firstVisit, accounts, withAccount });
}
function fixture({ who, owner, firstVisit, accounts, withAccount }) {
    if (!firstVisit) localStorage.setItem('almanion:forecast:guide-seen:v1', '1');
    const clock = Date.now(), d = new Date(clock + 10800000).toISOString().slice(0,10);
    const id = '00000000000000000000';
    const saved = sessionStorage.getItem('forecast-test-data');
    const data = { accountDirectory: accounts, '.info': { connected:true, serverTimeOffset:0 }, physicsForecast: saved ? JSON.parse(saved) : {
        events:{[id]:{day:d,n:1,at:clock-160000,actor:owner,kind:'open',endAt:Date.parse(d+'T00:00:00+03:00')+86400000}},
        rounds:{[d]:{last:id,phase:'open',endAt:Date.parse(d+'T00:00:00+03:00')+86400000}},head:{id,n:1}} };
    const listeners = new Map(), sessions = new Set();
    function value(path) {
        if (path.startsWith('accountDirectory') && auth.currentUser?.uid !== owner) return null;
        return path.split('/').filter(Boolean).reduce((obj,k)=>obj?.[k],data) ?? null;
    }
    function snap(path) { const val = structuredClone(value(path)); return { val:()=>val, exists:()=>val!==null,
        hasChild:key=>val?.[key] != null,
        numChildren:()=>val && typeof val === 'object' ? Object.keys(val).length : 0,
        forEach:cb=>Object.entries(val || {}).sort((a,b)=>a[1].n-b[1].n).forEach(([key,v])=>cb({key,val:()=>v})) }; }
    function emit(path) { listeners.get(path)?.forEach(cb => cb(snap(path))); }
    let serial = data.physicsForecast.head?.n || 1;
    function ref(path='') { return {
        child:key=>ref([path,key].filter(Boolean).join('/')), orderByChild:()=>ref(path), get:async()=>{
            const result = snap(path);
            if (path === 'physicsForecast/events' && window.beforeReturningForecastEvents) {
                const update = window.beforeReturningForecastEvents;
                delete window.beforeReturningForecastEvents;
                await update();
            }
            return result;
        }, once:async()=>snap(path),
        push:()=>({key:String(serial++).padStart(20,'0')}), on:(_type,cb)=>{
            if (!listeners.has(path)) listeners.set(path,new Set());
            listeners.get(path).add(cb); queueMicrotask(()=>{ if(listeners.get(path)?.has(cb)) cb(snap(path)); });
        }, off:(_type,cb)=>listeners.get(path)?.delete(cb),
        set:async record=>{
            const uid = auth.currentUser?.uid;
            if (!uid || path !== 'accountDirectory/' + uid) throw Error('Unexpected fixture write to ' + path);
            data.accountDirectory[uid] = {...record, lastSeen:Date.now()};
            emit('accountDirectory');
            emit(path);
        },
        update:async patches=>{
            for(const [key,original] of Object.entries(patches)) {
                const val=JSON.parse(JSON.stringify(original,(_key,x)=>x?.['.sv']==='timestamp'?Date.now():x));
                const keys=(path+'/'+key).split('/').filter(Boolean), last=keys.pop();
                const parent=keys.reduce((o,k)=>o[k]||(o[k]={}),data);parent[last]=val;
            }
            sessionStorage.setItem('forecast-test-data', JSON.stringify(data.physicsForecast)); emit('physicsForecast/events');
            const updated = Object.keys(patches).map(key => [path, key].filter(Boolean).join('/'));
            for (const key of updated) if (key.startsWith('physicsForecast/lastBy/') || key.startsWith('adminRoles/')) emit(key);
        } }; }
    const database = () => ({ref});
    database.ServerValue = {TIMESTAMP:{'.sv':'timestamp'}};
    const auth = {
        currentUser: who === 'guest' ? null : { uid:who === 'owner' ? owner : who, email:who+'@example.test', isAnonymous:who === 'anonymous' },
        onAuthStateChanged(cb) { sessions.add(cb); queueMicrotask(()=>cb(auth.currentUser)); return () => sessions.delete(cb); },
        useDeviceLanguage() {}, setPersistence: async () => {},
        async signOut() { window.changeForecastAccount(null); }
    };
    const authFactory = () => auth;
    authFactory.Auth = { Persistence:{ LOCAL:'local', SESSION:'session', NONE:'none' } };
    const app = { auth:authFactory, database, options:{} };
    window.firebase = { initializeApp: () => app, apps:[app], app:() => app, database, auth:authFactory };
    window.changeForecastAccount = user => { auth.currentUser = user; sessions.forEach(cb=>cb(user)); };
    window.setForecastConnection = connected => { data['.info'].connected = connected; emit('.info/connected'); };
    window.setRankProfile = (uid, identity, visible) => {
        data.accountProfiles ||= {};
        data.accountProfiles[uid] = { identity, rankVisible: visible };
        emit('accountProfiles/' + uid + '/rankVisible');
        emit('accountProfiles/' + uid + '/identity');
    };
    window.forecastFixtureAppend = async ({ kind, day, actor, ...fields }) => {
        const ledger = ref('physicsForecast'), key = ledger.child('events').push().key;
        const eventDay = day || (kind === 'open' ? key : d);
        const e = { day:eventDay, kind, actor:actor || owner, n:data.physicsForecast.head.n + 1, at:Date.now(), ...fields };
        const patch = { head:{ id:key, n:e.n, v:3 }, ['events/' + key]:e, ['lastBy/' + e.actor]:key };
        if (kind === 'open') patch['rounds/' + eventDay] = { last:key, phase:'open', endAt:e.endAt, eventEnd:e.eventEnd };
        await ledger.update(patch);
        return key;
    };
    if (!withAccount) window.AlmanionAccount = { database:database(), auth, profile: { avatarMarkup: () => '' },
        openLogin:()=>{document.body.dataset.loginOpened='true';} };
}

module.exports = { placeOrder, chooseOutcome, mockClass };
