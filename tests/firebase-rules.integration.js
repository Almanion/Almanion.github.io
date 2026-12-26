'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const {
    assertFails,
    assertSucceeds,
    initializeTestEnvironment
} = require('@firebase/rules-unit-testing');

const projectId = 'almanion-rules-test';

function auth(uid, provider, extra) {
    return Object.assign({
        firebase: { sign_in_provider: provider }
    }, extra || {});
}

function meta(uid, provider) {
    return {
        visitorId: uid,
        authProvider: provider,
        browserContext: 'web'
    };
}

function serverTimestamp() {
    return { '.sv': 'timestamp' };
}

(async function () {
    const environment = await initializeTestEnvironment({
        projectId: projectId,
        database: {
            rules: fs.readFileSync(path.join(__dirname, '..', 'firebase', 'database.rules.json'), 'utf8')
        }
    });
    try {
        const anonUid = 'anonymous-browser-1';
        const otherUid = 'anonymous-browser-2';
        const anonDb = environment.authenticatedContext(anonUid, auth(anonUid, 'anonymous')).database();
        const accountUid = 'account-user-1';
        const accountDb = environment.authenticatedContext(accountUid, auth(accountUid, 'password', {
            email: 'reader@example.test'
        })).database();
        const tourEditorUid = 'tour-editor-1';
        const tourEditorDb = environment.authenticatedContext(tourEditorUid, auth(tourEditorUid, 'password', {
            email: 'tour-editor@example.test'
        })).database();
        const ordinaryUid = 'ordinary-user-1';
        const ordinaryDb = environment.authenticatedContext(ordinaryUid, auth(ordinaryUid, 'password', {
            email: 'ordinary@example.test'
        })).database();
        const ownerDb = environment.authenticatedContext('2M2ZdLQcJAhluPjUVFNJ6MyQrdH2', auth(
            '2M2ZdLQcJAhluPjUVFNJ6MyQrdH2',
            'password',
            { email: 'dmb23930@gmail.com' }
        )).database();
        const forgedOwnerDb = environment.authenticatedContext('forged-owner-email', auth(
            'forged-owner-email',
            'password',
            { email: 'dmb23930@gmail.com' }
        )).database();

        const visitorDisplay = environment.unauthenticatedContext().database().ref('singleVisitDec03Repeat');
        for (const lane of ['owner', 'visitor']) {
            const ticket = visitorDisplay.child(lane);
            await assertSucceeds(ticket.child('open').once('value'));
            await assertFails(ticket.once('value'));
            await assertFails(ticket.child('capsule').once('value'));
            await assertFails(ticket.child('key').once('value'));
            await assertFails(ticket.child('open').set(true));
        }

        const profilePath = 'accountProfiles/' + accountUid;
        const profile = accountDb.ref(profilePath);
        const identity = { nickname: 'Лунный Лис', avatar: 'orbit', color: 'iris' };
        await assertSucceeds(profile.update({ identity, telegram: 'moon_reader' }));
        await assertSucceeds(profile.child('identity').update({ color: 'mint' }));
        assert.deepStrictEqual((await assertSucceeds(profile.once('value'))).val(), {
            identity: { ...identity, color: 'mint' }, telegram: 'moon_reader'
        });
        await assertFails(accountDb.ref('accountProfiles').once('value'));
        await assertFails(ordinaryDb.ref(profilePath).once('value'));
        await assertFails(ordinaryDb.ref(profilePath + '/identity/nickname').set('Другой'));
        const sharedIdentity = ordinaryDb.ref(profilePath + '/identity');
        await assertFails(sharedIdentity.once('value'));
        await environment.withSecurityRulesDisabled(async context => {
            await context.database().ref(profilePath + '/identity/shape').set('pebble');
        });
        await assertSucceeds(profile.update({ rankVisible: true, cover: 'waves', 'identity/monogram': 'ЛЛ' }));
        assert.equal((await assertSucceeds(sharedIdentity.once('value'))).val().monogram, 'ЛЛ');
        await assertSucceeds(profile.update({
            'identity/avatar': 'sixseven', 'identity/color': 'terracotta',
            'identity/background': 'plasma', cover: 'fireflies'
        }));
        const customAppearance = (await assertSucceeds(sharedIdentity.once('value'))).val();
        assert.deepStrictEqual(customAppearance, {
            nickname: identity.nickname, monogram: 'ЛЛ', avatar: 'sixseven', color: 'terracotta', shape: 'pebble', background: 'plasma'
        });
        assert.equal((await assertSucceeds(profile.child('cover').once('value'))).val(), 'fireflies');
        await assertFails(ordinaryDb.ref(profilePath + '/cover').once('value'));
        await assertFails(profile.child('identity/shape').set('shield'));
        await assertSucceeds(profile.child('identity/shape').set('tile'));
        const jpegHeader = '/9j/AA==';
        await assertSucceeds(profile.update({ 'identity/avatarImage': jpegHeader, coverImage: jpegHeader }));
        assert.equal((await assertSucceeds(sharedIdentity.once('value'))).val().avatarImage, jpegHeader);
        assert.equal((await assertSucceeds(profile.child('coverImage').once('value'))).val(), jpegHeader);
        await assertFails(ordinaryDb.ref(profilePath + '/coverImage').once('value'));
        await assertFails(ordinaryDb.ref(profilePath).once('value'));
        await assertFails(ordinaryDb.ref(profilePath + '/telegram').once('value'));
        await assertFails(ordinaryDb.ref(profilePath + '/rankVisible').set(false));
        await assertFails(anonDb.ref(profilePath + '/identity').once('value'));
        await assertFails(environment.unauthenticatedContext().database().ref(profilePath + '/identity').once('value'));
        await assertSucceeds(profile.child('rankVisible').remove());
        await assertFails(sharedIdentity.once('value'));
        await assertFails(ownerDb.ref(profilePath + '/telegram').once('value'));
        await assertFails(environment.unauthenticatedContext().database().ref(profilePath).once('value'));
        await assertFails(anonDb.ref('accountProfiles/' + anonUid).set({ identity }));
        await assertFails(anonDb.ref('accountProfiles/' + anonUid).once('value'));
        for (const patch of [
            { 'identity/shape': 'unknown' }, { 'identity/monogram': '123' }, { 'identity/monogram': '<>' }, { cover: 'other' }, { rankVisible: 'true' },
            { 'identity/background': 'url(https://example.test/)' }, { 'identity/background': { type: 'dust' } },
            { 'identity/avatarImage': 'data:image/svg+xml;base64,PHN2Zz4=' }, { coverImage: 'https://elsewhere.test/photo' },
            { 'identity/avatarImage': '/9j/AAA' }, { 'identity/avatarImage': '/9j/' + 'a'.repeat(48000) },
            { coverImage: '/9j/' + 'a'.repeat(145000) },
            { telegram: 'https://elsewhere.test/x' }, { 'identity/avatar': 'other' }, { 'identity/color': 'blue' },
            { 'identity/nickname': '<tag>' }, { 'identity/nickname': '   ' }, { 'identity/nickname': 'я'.repeat(33) },
            { 'identity/nickname': 'Лис\nДруг' }, { extra: 'private' }, { 'identity/role': 'owner' }
        ]) {
            await assert.rejects(profile.update(patch), /permission.denied/i, 'Invalid profile patch: ' + JSON.stringify(patch));
        }
        await assertSucceeds(profile.child('telegram').remove());
        assert.equal((await profile.child('identity/nickname').once('value')).val(), identity.nickname);
        await assertSucceeds(profile.remove());

        await assertSucceeds(anonDb.ref('presence/' + anonUid).set(Object.assign(meta(anonUid, 'anonymous'), {
            page: '/', pageTitle: 'Home', timestamp: serverTimestamp(), userAgent: 'test'
        })));
        await assertFails(anonDb.ref('presence/' + otherUid).set(Object.assign(meta(otherUid, 'anonymous'), {
            page: '/', pageTitle: 'Home', timestamp: serverTimestamp(), userAgent: 'test'
        })));
        await assertSucceeds(ownerDb.ref('presence/' + anonUid).remove());
        await assertFails(anonDb.ref('presence/' + anonUid).update({ page: '/', pageTitle: 'Home', timestamp: serverTimestamp() }));
        await assertSucceeds(anonDb.ref('presence/' + anonUid).set(Object.assign(meta(anonUid, 'anonymous'), {
            page: '/', pageTitle: 'Home', timestamp: serverTimestamp(), userAgent: 'test'
        })));

        await assertSucceeds(accountDb.ref('visitors/' + accountUid).set(Object.assign(meta(accountUid, 'password'), {
            id: accountUid, firstVisit: serverTimestamp(), lastVisit: serverTimestamp(), lastPage: '/', pageViews: 1
        })));
        await assertFails(accountDb.ref('visitors/' + accountUid).update({ authProvider: 'anonymous' }));
        await assertFails(accountDb.ref('visitors/' + accountUid).update({ firstVisit: serverTimestamp(), pageViews: 2 }));
        await assertFails(accountDb.ref('visitors/' + accountUid).update({ lastVisit: serverTimestamp(), pageViews: 3 }));
        await assertSucceeds(accountDb.ref('visitors/' + accountUid).update({
            lastVisit: serverTimestamp(),
            pageViews: 2
        }));
        // Only the immutable registration marker may be read by its author.
        await assertFails(accountDb.ref('visitors').once('value'));
        await assertFails(anonDb.ref('visitors/' + accountUid).once('value'));
        await assertFails(accountDb.ref('visitors/' + accountUid).once('value'));
        await assertFails(accountDb.ref('visitors/' + accountUid + '/pageViews').once('value'));
        await assertFails(anonDb.ref('visitors/' + accountUid + '/firstVisit').once('value'));
        await assertSucceeds(accountDb.ref('visitors/' + accountUid + '/firstVisit').once('value'));
        await Promise.all([1, 2].map(() => assertSucceeds(accountDb.ref('visitors/' + accountUid).update({
            lastVisit: serverTimestamp(), pageViews: { '.sv': { increment: 1 } }
        }))));
        const visitor = await ownerDb.ref('visitors/' + accountUid).once('value');
        assert.strictEqual(visitor.val().pageViews, 4);

        const reportsAdmin = environment.authenticatedContext('stats-admin', auth('stats-admin', 'password')).database();
        await environment.withSecurityRulesDisabled(context => context.database().ref('adminRoles/stats-admin/siteAdmin').set(true));
        const reportDay = 'd' + Math.floor((Date.now() + 10800000) / 86400000);
        const counters = 'usageCounters/' + reportDay + '/physics-10';
        const increment = delta => ({ '.sv': { increment: delta } });
        const noAuth = environment.unauthenticatedContext().database();
        for (const root of ['usageCounters','visitors','dailyStats','presence','visitorNames','analyticsSessions','webVitals']) {
            await assertSucceeds(ownerDb.ref(root).once('value'));
            for (const client of [noAuth, anonDb, accountDb, forgedOwnerDb, reportsAdmin]) {
                await assertFails(client.ref(root).once('value'));
                await assertFails(client.ref(root + '/private').once('value'));
            }
            await assertFails(reportsAdmin.ref(root).remove());
        }
        await assertFails(noAuth.ref(counters + '/samples').set(increment(1)));
        await assertSucceeds(accountDb.ref(counters).update({
            samples: increment(1), studyStart: increment(1), view_gas: increment(1), seconds_gas: increment(45)
        }));
        await Promise.all([accountDb, anonDb].map(client => assertSucceeds(client.ref(counters).update({
            studyAnswer: increment(2), search_page_formula_hit: increment(1)
        }))));
        for (const client of [noAuth, anonDb, accountDb, forgedOwnerDb, reportsAdmin]) {
            await assertFails(client.ref(counters + '/studyAnswer').once('value'));
            await assertFails(client.ref('usageCounters').once('value'));
            await assertFails(client.ref(counters + '/studyAnswer').remove());
        }
        for (const invalid of [-1, 0, 3, 4, 4.5, 105, 'answer', { content: 'text' }]) {
            await assertFails(accountDb.ref(counters + '/studyAnswer').set(invalid));
        }
        await assertFails(accountDb.ref(counters).update({ samples: increment(1), query: 'secret' }));
        await assertFails(anonDb.ref('usageCounters/d1/physics-10/samples').set(1));
        await assertFails(anonDb.ref('usageCounters/' + reportDay + '/planner/samples').set(1));
        await assertSucceeds(anonDb.ref('usageCounters/' + reportDay + '/index/home_quick_physics-10').set(1));
        await assertFails(anonDb.ref(counters + '/home_quick_physics-10').set(1));
        await assertFails(anonDb.ref('usageCounters/' + reportDay + '/index/home_quick_userID').set(1));
        await assertFails(anonDb.ref(counters + '/studyAnswer/child').set(1));
        const totals = (await assertSucceeds(ownerDb.ref(counters).once('value'))).val();
        assert.deepStrictEqual(totals, {
            samples: 1, studyStart: 1, view_gas: 1, seconds_gas: 45, studyAnswer: 4, search_page_formula_hit: 2
        });
        await assertSucceeds(ownerDb.ref('usageCounters').remove());
        await assertSucceeds(accountDb.ref('accountDirectory/' + accountUid).set({
            email: 'reader@example.test',
            displayName: 'Reader',
            lastSeen: serverTimestamp()
        }));
        await assertFails(accountDb.ref('accountDirectory/' + accountUid).update({ lastSeen: 1 }));
        await assertFails(accountDb.ref('accountDirectory/' + otherUid).set({
            email: 'reader@example.test',
            displayName: 'Reader',
            lastSeen: serverTimestamp()
        }));

        await assertSucceeds(anonDb.ref('dailyStats/2026-09-08/' + anonUid).set(Object.assign(meta(anonUid, 'anonymous'), {
            lastVisit: serverTimestamp()
        })));
        await assertSucceeds(anonDb.ref('analyticsSessions/2026-09-08/' + anonUid + '/session-1').set(Object.assign(meta(anonUid, 'anonymous'), {
            page: '/', pageTitle: 'Home', startedAt: serverTimestamp(), lastActive: serverTimestamp(),
            durationSeconds: 1, device: 'desktop', referrerHost: 'direct'
        })));
        await assertSucceeds(anonDb.ref('analyticsSessions/2026-09-08/' + anonUid + '/session-1').update({
            lastActive: serverTimestamp(),
            durationSeconds: 2
        }));
        await assertFails(anonDb.ref('analyticsSessions/2026-09-08/' + anonUid + '/session-1').update({
            lastActive: serverTimestamp(),
            durationSeconds: 1
        }));
        await assertSucceeds(anonDb.ref('webVitals/2026-09-08/' + anonUid + '/session-1').set(Object.assign(meta(anonUid, 'anonymous'), {
            page: '/', deployment: 'test', lcp: 1200, cls: 0.02, inp: 80,
            navigationMs: 400, failedResources: 0, recordedAt: serverTimestamp()
        })));
        const sample = anonDb.ref('webVitals/2026-09-08/' + anonUid + '/session-1');
        await assertSucceeds(sample.update({ cls: 0, clsSupported: false, recordedAt: serverTimestamp() }));
        await assertFails(sample.update({ clsSupported: 'no', recordedAt: serverTimestamp() }));
        await assertFails(accountDb.ref('webVitals/2026-09-08/' + anonUid + '/session-2').set(Object.assign(meta(anonUid, 'password'), {
            page: '/', deployment: 'test', lcp: 1, cls: 0, inp: 0,
            navigationMs: 1, failedResources: 0, recordedAt: serverTimestamp()
        })));
        await assertSucceeds(accountDb.ref('pollResponses/poll-1/' + accountUid).set(Object.assign(meta(accountUid, 'password'), {
            optionIndex: 0,
            optionText: 'Yes',
            timestamp: serverTimestamp(),
            page: '/'
        })));
        await assertFails(accountDb.ref('pollResponses/poll-2/' + accountUid).set(Object.assign(meta(accountUid, 'password'), {
            optionIndex: 0,
            optionText: 'Yes',
            timestamp: 1,
            page: '/'
        })));

        await environment.withSecurityRulesDisabled(async function (context) {
            await context.database().ref('directMessages/' + anonUid + '/message-1').set({
                message: 'test', read: false
            });
        });
        await assertSucceeds(anonDb.ref('directMessages/' + anonUid).once('value'));
        await assertFails(accountDb.ref('directMessages/' + anonUid).once('value'));
        await assertSucceeds(anonDb.ref('directMessages/' + anonUid + '/message-1/read').set(true));
        await assertSucceeds(ownerDb.ref('visitors').once('value'));
        await assertFails(anonDb.ref('visitors').once('value'));
        await assertFails(forgedOwnerDb.ref('visitors').once('value'));
        await assertFails(forgedOwnerDb.ref('adminRoles').once('value'));
        const plannerPayload = {
            meta: { version: 1, createdAt: 1, updatedAt: serverTimestamp() },
            settings: {
                sleepStart: '22:00', sleepEnd: '06:00', weekStartsOn: 1,
                currentProgramWeek: 1, telegramEnabled: false,
                calendarExportName: 'Личный план'
            },
            events: {
                'event-1': {
                    id: 'event-1', title: 'Личное событие', category: 'personal',
                    date: '2026-09-24', startTime: '18:00', endTime: '19:00', allDay: false,
                    recurrence: { frequency: 'none', interval: 1 },
                    reminderMinutes: { 0: 60 }, notes: '', updatedAt: 1
                }
            },
            sport: {
                settings: {
                    programStartedAt: '2026-09-24',
                    preferredDays: { A: 1, B: 3, C: 6, D: 2 }
                }
            }
        };
        await assertSucceeds(ownerDb.ref('plannerUsers/2M2ZdLQcJAhluPjUVFNJ6MyQrdH2').set(plannerPayload));
        await assertSucceeds(ownerDb.ref('plannerUsers/2M2ZdLQcJAhluPjUVFNJ6MyQrdH2').once('value'));
        await assertFails(ordinaryDb.ref('plannerUsers/2M2ZdLQcJAhluPjUVFNJ6MyQrdH2').once('value'));
        await assertFails(forgedOwnerDb.ref('plannerUsers/forged-owner-email').set(plannerPayload));
        // Exercise the real store and payloads against Firebase validation, not a hand-written happy-path fixture.
        const plannerCore = require('../personal-planner-core.js');
        const plannerStore = new plannerCore.Store();
        await plannerStore.connect({ uid: plannerCore.OWNER_UID }, ownerDb);
        const entry = { id: 'new-series', title: 'Серия с заметкой', category: 'math', date: '2026-09-25', notes: 'Проверка сохранения', recurrence: { frequency: 'none', interval: 1 } };
        assert.strictEqual(await plannerStore.upsert('series', Object.assign({}, entry, { total: 12, solved: null })), true);
        assert.strictEqual(await plannerStore.upsert('goals', Object.assign({}, entry, { id: 'new-goal', target: 10, current: null })), true);
        assert.strictEqual(await plannerStore.upsert('tasks', Object.assign({}, entry, { id: 'new-task', done: null })), true);
        const homework = require('../homework-core.js').makeTask({ title: 'Тестовое домашнее задание', subject: 'Физика', date: '2026-11-06', minutes: 30, total: 3, completed: 1, status: 'doing', requiresSubmission: true });
        assert.strictEqual(await plannerStore.upsert('tasks', homework), true);
        const homeworkRef = ownerDb.ref('plannerUsers/' + plannerCore.OWNER_UID + '/tasks/' + homework.id);
        await assertFails(homeworkRef.child('homework/completed').set(4));
        await assertFails(homeworkRef.child('homework/sourceUrl').set('javascript:alert(1)'));
        await assertFails(homeworkRef.child('homework/verified').set(true));
        await assertFails(ordinaryDb.ref('plannerUsers/' + plannerCore.OWNER_UID + '/tasks/' + homework.id).once('value'));
        await assertFails(forgedOwnerDb.ref('plannerUsers/' + plannerCore.OWNER_UID + '/tasks/' + homework.id).once('value'));
        assert.strictEqual(await plannerStore.upsert('events', Object.assign({}, entry, { id: 'new-event', startTime: '', endTime: '', allDay: true, reminderMinutes: [], recurrence: { frequency: 'weekly', interval: 2, days: [3, 6], until: '2026-12-31' } })), true);
        assert.strictEqual(await plannerStore.upsertSport('measurements', { id: 'new-metric', date: '2026-09-25', weight: 70, notes: '' }), true);
        assert.strictEqual(await plannerStore.upsertSport('workouts', { id: 'new-workout', date: '2026-09-25', session: 'A', status: 'completed', programWeek: 1, notes: '', exercises: [] }), true);
        assert.strictEqual(await plannerStore.importState(plannerCore.defaultData()), true);
        plannerStore.disconnect();
        await assertFails(forgedOwnerDb.ref('adminRoles/' + accountUid).set({
            email: 'reader@example.test',
            siteAdmin: true,
            matcenterAdmin: true,
            contentEditor: true,
            dutyEditor: true,
            tourEditor: true,
            englishAccess: true,
            updatedAt: serverTimestamp(),
            updatedBy: 'forged-owner-email'
        }));

        const suggestion = {
            html: '<div class="definition-box">Safe suggestion</div>',
            type: 'definition-box',
            preview: 'Safe suggestion',
            author: 'reader@example.test',
            uid: accountUid,
            createdAt: serverTimestamp()
        };
        await assertSucceeds(accountDb.ref('blockSuggestions/' + accountUid + '/1788796800000').set(suggestion));
        await assertFails(accountDb.ref('blockSuggestions/' + accountUid + '/1788796800000').update({
            preview: 'Overwrite'
        }));
        await assertFails(accountDb.ref('blockSuggestions/' + anonUid + '/1788796800001').set(Object.assign({}, suggestion, {
            author: 'reader@example.test',
            uid: anonUid
        })));
        await assertFails(forgedOwnerDb.ref('blockSuggestions').once('value'));
        await assertSucceeds(ownerDb.ref('blockSuggestions').once('value'));
        await assertSucceeds(ownerDb.ref('blockSuggestions/' + accountUid + '/1788796800000').remove());

        const auditRecord = {
            actorUid: '2M2ZdLQcJAhluPjUVFNJ6MyQrdH2',
            action: 'admin_roles_updated',
            targetUid: accountUid,
            summary: 'contentEditor',
            timestamp: { '.sv': 'timestamp' }
        };
        await assertSucceeds(ownerDb.ref().update({
            ['adminRoles/' + accountUid]: {
                email: 'reader@example.test',
                siteAdmin: false,
                matcenterAdmin: false,
                contentEditor: true,
                dutyEditor: false,
                tourEditor: false,
                englishAccess: false,
                updatedAt: { '.sv': 'timestamp' },
                updatedBy: '2M2ZdLQcJAhluPjUVFNJ6MyQrdH2'
            },
            'auditLog/event-role-atomic': auditRecord
        }));
        await assertSucceeds(ownerDb.ref('auditLog/event-1').set(auditRecord));
        await assertFails(ownerDb.ref('auditLog/event-1').update({ summary: 'changed later' }));
        await assertFails(accountDb.ref('auditLog/event-2').set(Object.assign({}, auditRecord, {
            actorUid: accountUid
        })));

        await assertSucceeds(ownerDb.ref('adminRoles/' + tourEditorUid).set({
            email: 'tour-editor@example.test',
            siteAdmin: false,
            matcenterAdmin: false,
            contentEditor: false,
            dutyEditor: false,
            tourEditor: true,
            englishAccess: false,
            updatedAt: serverTimestamp(),
            updatedBy: '2M2ZdLQcJAhluPjUVFNJ6MyQrdH2'
        }));

        const personA = 'p_0123456789abcdef01234567';
        const personB = 'p_89abcdef0123456701234567';
        const rosterPayload = function (revision, uid) {
            return {
                version: 1,
                className: '10-1',
                revision: revision,
                updatedAt: serverTimestamp(),
                updatedBy: uid,
                members: {
                    [personA]: { displayName: 'Аня Примерова', order: 1, active: true },
                    [personB]: { displayName: 'Борис Примеров', order: 2, active: true }
                }
            };
        };
        await assertSucceeds(ownerDb.ref('classRosters/grade10_1').set(rosterPayload(
            1,
            '2M2ZdLQcJAhluPjUVFNJ6MyQrdH2'
        )));
        await assertSucceeds(ownerDb.ref('classRosters/grade10_1').once('value'));
        await assertSucceeds(tourEditorDb.ref('classRosters/grade10_1').once('value'));
        await assertFails(anonDb.ref('classRosters/grade10_1').once('value'));
        await assertFails(ordinaryDb.ref('classRosters/grade10_1').once('value'));
        await assertFails(forgedOwnerDb.ref('classRosters/grade10_1').once('value'));
        await assertFails(tourEditorDb.ref('classRosters/grade10_1').set(rosterPayload(2, tourEditorUid)));
        await assertFails(ownerDb.ref('classRosters/grade10_1').remove());
        const invalidRoster = rosterPayload(2, '2M2ZdLQcJAhluPjUVFNJ6MyQrdH2');
        invalidRoster.members.person_without_hash = { displayName: 'Ошибка', order: 3, active: true };
        await assertFails(ownerDb.ref('classRosters/grade10_1').set(invalidRoster));

        const tourPayload = function (revision, uid) {
            return {
                version: 1,
                className: '10-1',
                eventKey: 'autumn2026',
                revision: revision,
                updatedAt: serverTimestamp(),
                updatedBy: uid,
                info: {
                    title: 'Туристический слёт 10-1',
                    startDate: '2026-09-17',
                    endDate: '2026-09-19',
                    location: 'Озеро Уловное',
                    route: 'Санкт-Петербург — Колосково',
                    departure: '17 сентября после четвёртого урока',
                    return: '19 сентября, время уточняется',
                    leader: 'Алёна Александровна Лобанова'
                },
                schedule: {
                    departure: {
                        title: 'Отправление', date: '2026-09-17', order: 1,
                        timeLabel: '14:19', startTime: '14:19', location: 'Финляндский вокзал', note: ''
                    }
                },
                activities: {
                    orientation: {
                        title: 'Ориентирование', order: 1,
                        participants: { [personA]: true }
                    }
                },
                meals: {
                    'dinner-day-1': {
                        date: '2026-09-17', type: 'dinner', title: 'Ужин', order: 1, note: '',
                        participants: { [personB]: true }
                    }
                },
                tents: {
                    'tent-1': {
                        title: 'Палатка 1', order: 1, capacity: 4, note: '',
                        participants: { [personA]: true, [personB]: true }
                    }
                },
                people: {
                    [personA]: 'Аня Примерова',
                    [personB]: 'Борис Примеров'
                }
            };
        };

        await assertSucceeds(anonDb.ref('classTour/grade10_1/autumn2026').once('value'));
        await assertFails(anonDb.ref('classTour/grade10_1/autumn2026').set(tourPayload(1, anonUid)));
        await assertFails(ordinaryDb.ref('classTour/grade10_1/autumn2026').set(tourPayload(1, ordinaryUid)));
        await assertFails(forgedOwnerDb.ref('classTour/grade10_1/autumn2026').set(tourPayload(1, 'forged-owner-email')));
        await assertSucceeds(ownerDb.ref('classTour/grade10_1/autumn2026').set(tourPayload(
            1,
            '2M2ZdLQcJAhluPjUVFNJ6MyQrdH2'
        )));
        await assertSucceeds(tourEditorDb.ref('classTour/grade10_1/autumn2026').set(tourPayload(2, tourEditorUid)));
        await assertFails(tourEditorDb.ref('classTour/grade10_1/autumn2026').remove());
        const emptyAssignmentsTour = tourPayload(3, tourEditorUid);
        delete emptyAssignmentsTour.activities.orientation.participants;
        delete emptyAssignmentsTour.meals['dinner-day-1'].participants;
        delete emptyAssignmentsTour.tents['tent-1'].participants;
        delete emptyAssignmentsTour.people;
        await assertSucceeds(tourEditorDb.ref('classTour/grade10_1/autumn2026').set(emptyAssignmentsTour));
        const invalidTour = tourPayload(4, tourEditorUid);
        invalidTour.activities.orientation.participants[personA] = false;
        await assertFails(tourEditorDb.ref('classTour/grade10_1/autumn2026').set(invalidTour));
        const unknownFieldTour = tourPayload(4, tourEditorUid);
        unknownFieldTour.unsafe = true;
        await assertFails(tourEditorDb.ref('classTour/grade10_1/autumn2026').set(unknownFieldTour));
        const unknownPerson = 'p_aaaaaaaaaaaaaaaaaaaaaaaa';
        const unknownPersonTour = tourPayload(4, tourEditorUid);
        unknownPersonTour.activities.orientation.participants[unknownPerson] = true;
        unknownPersonTour.people[unknownPerson] = 'Посторонний участник';
        await assertFails(tourEditorDb.ref('classTour/grade10_1/autumn2026').set(unknownPersonTour));
        const renamedPersonTour = tourPayload(4, tourEditorUid);
        renamedPersonTour.people[personA] = 'Другое имя';
        await assertFails(tourEditorDb.ref('classTour/grade10_1/autumn2026').set(renamedPersonTour));
        const endWithoutStartTour = tourPayload(4, tourEditorUid);
        delete endWithoutStartTour.schedule.departure.startTime;
        endWithoutStartTour.schedule.departure.endTime = '15:00';
        await assertFails(tourEditorDb.ref('classTour/grade10_1/autumn2026').set(endWithoutStartTour));
        await assertFails(tourEditorDb.ref('classTour/grade10_1/autumn2026').set(tourPayload(5, tourEditorUid)));

        const notePath = 'bookmarks/' + accountUid + '/personal-note';
        await assertSucceeds(accountDb.ref(notePath).set({ noteOnly: true, noteText: 'Private explanation', updatedAt: serverTimestamp() }));
        await assertSucceeds(accountDb.ref(notePath).once('value'));
        await assertFails(ordinaryDb.ref(notePath).once('value'));
        await assertFails(ownerDb.ref(notePath).once('value'));
        await assertFails(environment.unauthenticatedContext().database().ref(notePath).once('value'));
        await assertFails(ordinaryDb.ref(notePath).set({ noteText: 'Cannot overwrite another account' }));

        const gamePath = 'gameProgress/' + accountUid + '/orbitalCourier';
        const gameSave = revision => ({ version: 1, revision, save: JSON.stringify({ game: 'orbital-courier', version: 8, credits: 25 }), updatedAt: serverTimestamp() });
        await assertFails(environment.unauthenticatedContext().database().ref(gamePath).once('value'));
        await assertFails(anonDb.ref('gameProgress/' + anonUid + '/orbitalCourier').set(gameSave(1)));
        await assertFails(ordinaryDb.ref(gamePath).set(gameSave(1)));
        await assertSucceeds(accountDb.ref(gamePath).set(gameSave(1)));
        await assertSucceeds(accountDb.ref(gamePath).once('value'));
        await assertFails(ordinaryDb.ref(gamePath).once('value'));
        await assertFails(ownerDb.ref(gamePath).once('value'));
        await assertSucceeds(accountDb.ref(gamePath).set(gameSave(2)));
        await assertFails(accountDb.ref(gamePath).set(gameSave(2)));
        await assertFails(accountDb.ref(gamePath).set(gameSave(4)));
        await assertFails(accountDb.ref(gamePath).set({ ...gameSave(3), updatedAt: 1 }));
        await assertFails(accountDb.ref(gamePath).set({ ...gameSave(3), save: 'x'.repeat(2000001) }));
        await assertFails(accountDb.ref(gamePath).set({ ...gameSave(3), extra: true }));
        await assertFails(accountDb.ref(gamePath).update({ save: '{}', updatedAt: serverTimestamp() }));
        await assertFails(accountDb.ref(gamePath + '/save').set('{}'));
        await assertFails(accountDb.ref(gamePath).remove());

        // Exercise the game's real synchronization state machine against the
        // Firebase emulator and these rules, including server transactions.
        const { CloudSync, encode } = require('../game-source/orbital-courier/src/cloud-core.js');
        const emulatedAuth = {
            currentUser: { uid: accountUid, isAnonymous: false },
            useDeviceLanguage() {}, async setPersistence() {},
            onAuthStateChanged(callback) { callback(this.currentUser); return () => {}; }
        };
        const gameFirebase = { apps: [{}], auth: () => emulatedAuth, database: () => accountDb };
        gameFirebase.auth.Auth = { Persistence: { LOCAL: 'local', SESSION: 'session', NONE: 'none' } };
        gameFirebase.database.ServerValue = { TIMESTAMP: serverTimestamp() };
        const gameContext = { firebase: gameFirebase, firebaseConfig: {}, setTimeout, clearTimeout, Promise, Error };
        gameContext.window = gameContext;
        require('node:vm').runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'orbital-account.js'), 'utf8'), gameContext);
        let gameTransport;
        const stopGameAccount = await gameContext.AlmanionOrbitalAccount.connect((_user, transport) => { gameTransport = transport; });
        function gameClient() {
            let profile = { game: 'orbital-courier', version: 8, credits: 25, xp: 0, records: {} };
            const values = new Map();
            const sync = new CloudSync({
                storage: { getItem: key => values.get(key) || null, setItem: (key, value) => values.set(key, value) },
                getSave: () => encode(profile), isFresh: () => profile.credits === 25,
                canApply: () => true, applySave: text => { profile = JSON.parse(text); },
                validateSave: text => { assert.equal(JSON.parse(text).game, 'orbital-courier'); },
                transport: gameTransport
            });
            return { sync, get profile() { return profile; }, values };
        }
        const gameA = gameClient(), gameB = gameClient();
        await gameA.sync.setUser(accountUid);
        assert.equal(gameA.sync.status, 'synced');
        gameA.profile.credits = 106; gameA.profile.xp = 356;
        gameA.profile.records = { 4: { medals: 7, bestScore: 92 } };
        await gameA.sync.sync(); assert.equal(gameA.sync.status, 'synced');
        await gameB.sync.setUser(accountUid);
        assert.equal(gameB.sync.status, 'synced');
        assert.deepEqual(gameB.profile, gameA.profile, 'a second device restores a complete awarded result');
        gameA.profile.credits += 10; gameB.profile.credits -= 20;
        await gameA.sync.sync(); await gameB.sync.sync();
        assert.equal(gameB.sync.status, 'conflict', 'diverging whole saves cannot overwrite each other');
        await gameB.sync.resolve('cloud');
        assert.equal(gameB.sync.status, 'synced'); assert.deepEqual(gameB.profile, gameA.profile);
        assert.ok(gameB.values.has('orbital-cloud-backups'));
        await assertFails(ordinaryDb.ref(gamePath).once('value'));
        stopGameAccount();

        const signalPath = 'gameProgress/' + accountUid + '/signalFrontier';
        const Engine = require('../game-source/signal-frontier/src/engine');
        const SignalCore = require('../game-source/signal-frontier/src/cloud-core');
        const signalRecord = revision => ({version:1,revision,save:SignalCore.encode(Engine.make()),updatedAt:serverTimestamp()});
        await assertFails(environment.unauthenticatedContext().database().ref(signalPath).once('value'));
        await assertFails(anonDb.ref('gameProgress/'+anonUid+'/signalFrontier').set(signalRecord(1)));
        await assertFails(ordinaryDb.ref(signalPath).set(signalRecord(1)));
        await assertSucceeds(accountDb.ref(signalPath).set(signalRecord(1)));
        await assertFails(ordinaryDb.ref(signalPath).once('value'));
        await assertFails(accountDb.ref(signalPath).set(signalRecord(1)));
        await assertFails(accountDb.ref(signalPath).set(signalRecord(3)));
        await assertFails(accountDb.ref(signalPath).set({...signalRecord(2),extra:true}));
        await assertFails(accountDb.ref(signalPath).set({...signalRecord(2),updatedAt:1}));
        await assertFails(accountDb.ref(signalPath).set({...signalRecord(2),save:'x'.repeat(2000001)}));
        await assertFails(accountDb.ref(signalPath+'/save').set('{}'));
        await assertFails(accountDb.ref(signalPath).remove());
        let signalTransport;
        const stopSignal = await gameContext.AlmanionOrbitalAccount.connect((_u,t)=>{signalTransport=t},'signalFrontier');
        function signalClient(){
          let save=Engine.make();const values=new Map();
          const sync=new SignalCore.CloudSync({storage:{getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)},transport:signalTransport,
            getSave:()=>SignalCore.encode(save),validateSave:text=>assert.ok(Engine.restore(JSON.parse(text))),isFresh:()=>save.t===0&&save.economy.spent===0,
            canApply:()=>true,applySave:text=>{save=JSON.parse(text)}});
          return {sync,get save(){return save},values};
        }
        const signalA=signalClient(),signalB=signalClient();
        await signalA.sync.setUser(accountUid);
        Engine.purchase(signalA.save,'barracks');await signalA.sync.sync();
        await signalB.sync.setUser(accountUid);assert.deepEqual(signalB.save,signalA.save);
        Engine.step(signalA.save);Engine.step(signalB.save);Engine.step(signalB.save);
        await signalA.sync.sync();await signalB.sync.sync();assert.equal(signalB.sync.status,'conflict');
        await signalB.sync.resolve('cloud');assert.deepEqual(signalB.save,signalA.save);
        assert.ok(signalB.values.has('signal-cloud-backups'));
        assert.notEqual((await accountDb.ref(signalPath).once('value')).val().save,(await accountDb.ref(gamePath).once('value')).val().save);
        stopSignal();


        await assertSucceeds(ownerDb.ref('presence').remove());
        await assertSucceeds(ownerDb.ref('visitors').remove());
        await assertSucceeds(ownerDb.ref('dailyStats').remove());
        await assertSucceeds(ownerDb.ref('analyticsSessions').remove());
        await assertSucceeds(ownerDb.ref('webVitals').remove());
        await assertSucceeds(ownerDb.ref('pollResponses').remove());

        const pairCode='0123456789ABCDEF', expiredCode='0123456789ABCDEG';
        const pairPath='watchPairRequests/'+pairCode, devicePath='watchDevices/'+anonUid;
        await assertFails(anonDb.ref(pairPath).set({deviceUid:anonUid,name:'Watch',createdAt:serverTimestamp(),consumedAt:serverTimestamp()}));
        await assertSucceeds(anonDb.ref(pairPath).set({deviceUid:anonUid,name:'Watch',createdAt:serverTimestamp()}));
        await assertFails(anonDb.ref(pairPath).update({name:'Changed'}));
        await assertFails(environment.unauthenticatedContext().database().ref(pairPath).once('value'));
        await assertFails(environment.authenticatedContext(otherUid,auth(otherUid,'anonymous')).database().ref(pairPath).once('value'));
        await assertSucceeds(accountDb.ref(pairPath).once('value'));
        await assertFails(accountDb.ref('watchPairRequests').once('value'));
        const approval={};
        approval[devicePath]={ownerUid:accountUid,requestId:pairCode,createdAt:serverTimestamp(),name:'Samsung Watch'};
        approval[pairPath+'/consumedAt']=serverTimestamp();
        await assertFails(accountDb.ref(devicePath).set(approval[devicePath]));
        await assertFails(accountDb.ref(pairPath+'/consumedAt').set(serverTimestamp()));
        await assertFails(anonDb.ref().update(approval));
        await assertSucceeds(accountDb.ref().update(approval));
        await assertSucceeds(anonDb.ref(devicePath).once('value'));
        await assertFails(ordinaryDb.ref(devicePath).once('value'));
        await assertFails(ordinaryDb.ref(devicePath).remove());
        await assertFails(anonDb.ref(devicePath+'/ownerUid').set(ordinaryUid));
        await assertFails(accountDb.ref('watchDevices').once('value'));
        await assertSucceeds(accountDb.ref('watchDevices').orderByChild('ownerUid').equalTo(accountUid).once('value'));
        await assertFails(ordinaryDb.ref('watchDevices').orderByChild('ownerUid').equalTo(accountUid).once('value'));
        await assertSucceeds(accountDb.ref('bookmarks/'+accountUid+'/watch-test').set({title:'A',updatedAt:Date.now()}));
        await assertSucceeds(anonDb.ref('bookmarks/'+accountUid).once('value'));
        await assertSucceeds(anonDb.ref('bookmarks/'+accountUid+'/watch-test').update({deleted:true,updatedAt:Date.now()}));
        await assertFails(anonDb.ref('bookmarks/'+ordinaryUid).once('value'));
        await assertFails(anonDb.ref('kc/'+accountUid).once('value'));
        await assertFails(anonDb.ref('settings/'+accountUid).once('value'));
        await assertFails(anonDb.ref('adminRoles/'+accountUid).once('value'));
        await assertFails(anonDb.ref('gameProgress/'+accountUid).once('value'));
        await assertSucceeds(accountDb.ref(devicePath).remove());
        await assertFails(anonDb.ref('bookmarks/'+accountUid).once('value'));
        await assertFails(anonDb.ref('bookmarks/'+accountUid+'/watch-test').set({title:'After revoke'}));
        await assertFails(accountDb.ref().update(approval));
        await environment.withSecurityRulesDisabled(async context=>{
            await context.database().ref('watchPairRequests/'+expiredCode).set({deviceUid:otherUid,name:'Old',createdAt:Date.now()-310000});
        });
        const expiredApproval={};
        expiredApproval['watchDevices/'+otherUid]={ownerUid:accountUid,requestId:expiredCode,createdAt:serverTimestamp(),name:'Old'};
        expiredApproval['watchPairRequests/'+expiredCode+'/consumedAt']=serverTimestamp();
        await assertFails(accountDb.ref().update(expiredApproval));
        await assertFails(accountDb.ref('watchPairRequests/'+expiredCode).once('value'));
        console.log('firebase rules integration: all tests passed, including scoped watch approval, expiry, atomic consumption, replay and revocation');
    } finally {
        await environment.cleanup();
    }
})().catch(function (error) {
    console.error(error && error.stack || error);
    process.exitCode = 1;
});
