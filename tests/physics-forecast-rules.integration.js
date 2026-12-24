'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const M = require('../physics-forecast-core');
const firebase = require('firebase/compat/app');
require('firebase/compat/database');

async function verifyReceipt(database, day) {
    const window = { PhysicsForecast:M };
    require('node:vm').runInNewContext(fs.readFileSync('physics-forecast-ledger.js','utf8'), {window,firebase,setTimeout});
    const ledger = window.ForecastLedger, read = ledger.createReader();
    const actor = 'receipt-player', active = () => true;
    const append = command => ledger.append({database,actor,now:Date.now,active,command});
    const order = await append({kind:'order',day,action:'buy',mode:'limit',side:'yes',qty:3,limit:1});
    const before = read(order.snapshot), n = before.n;
    assert.equal(before.receipts.get(order.id).left,3);
    assert.equal(M.available(before,actor,day,Date.now()),M.INITIAL-3);
    const verified = read(await ledger.readConfirmation(database,order.id,active));
    assert.equal(verified.n,n);
    assert.equal(M.held(verified.markets.get(day),actor,Date.now()).cash,3);
    await assert.rejects(ledger.readConfirmation(database,'nonexistent-event',active), e => e.receiptId === 'nonexistent-event');
    await new Promise(resolve => setTimeout(resolve,550));
    const cancel = await append({kind:'cancel',day,target:order.id});
    const after = read(cancel.snapshot);
    assert.equal(after.n,n+1);
    assert.equal(after.receipts.get(cancel.id).error,undefined);
    assert.equal(M.held(after.markets.get(day),actor,Date.now()).cash,0);
    assert.equal(M.available(after,actor,day,Date.now()),M.INITIAL);

    // Let the emulator accept the update, but drop the reply before it reaches
    // the client. A later check must use the original key, without another update.
    await new Promise(resolve => setTimeout(resolve,550));
    let connected = true, writes = 0, key;
    const interrupted = { ref(path) {
        const root = database.ref(path);
        if (path !== 'physicsForecast') return root;
        return {
            child: name => root.child(name),
            async update(patch) {
                writes++;
                key = patch.head.id;
                await root.update(patch);
                connected = false;
                throw Error('Connection lost after write');
            }
        };
    } };
    await assert.rejects(ledger.append({database:interrupted,actor,now:Date.now,active:()=>connected,
        command:{kind:'order',day,action:'buy',mode:'limit',side:'yes',qty:2,limit:1}}),
        error => error.unverified && error.receiptId === key);
    connected = true;
    const recovered = read(await ledger.readConfirmation(database,key,()=>connected));
    assert.equal(writes,1);
    assert.equal(recovered.n,n+2);
    assert.equal(recovered.receipts.get(key).left,2);
    assert.equal(M.held(recovered.markets.get(day),actor,Date.now()).cash,2);
    assert.equal(M.available(recovered,actor,day,Date.now()),M.INITIAL-2);
    return () => ledger.readConfirmation(database,key,active).then(read);
}

(async function () {
    const env = await initializeTestEnvironment({ projectId:'almanion-rules-test', database:{ rules:fs.readFileSync('firebase/database.rules.json','utf8') } });
    try {
        const db = (uid, provider = 'password') => env.authenticatedContext(uid, { firebase:{ sign_in_provider:provider } }).database();
        const owner = db(M.OWNER), a = db('a'), b = db('b', 'google.com');
        const siteAdmin = db('site-admin'), player = db('new-player');
        const guests = [env.unauthenticatedContext().database(), db('guest', 'anonymous')];
        const day = M.dayKey(Date.now()), endAt = M.endOfDay(day);
        await env.withSecurityRulesDisabled(async context => {
            await context.database().ref('physicsForecast').remove();
            await context.database().ref('adminRoles').update({
                a:null, b:{forecastAccess:false}, 'site-admin':{siteAdmin:true, forecastAccess:true}
            });
            await context.database().ref('accountDirectory/balance-player').set({
                email:'balance-player@example.test', displayName:'Balance player', lastSeen:Date.now()
            });
        });
        let idCounter = 0;
        function patch(actor, n, kind, overrides = {}) {
            const id = String(++idCounter).padStart(20,'0');
            const e = { actor, n, day, kind, at:{'.sv':'timestamp'}, ...overrides };
            const updates = {head:{n,id}, ['lastBy/' + actor]:id, ['events/' + id]:e};
            if (kind === 'order') Object.assign(e,{ action:'buy',side:'yes',mode:'market',qty:3,limit:51,totalLimit:153,expires:Date.now()+30000 },overrides);
            else if (kind !== 'cancel') {
                updates['rounds/' + e.day] = {last:id,phase:kind,endAt};
                if (kind === 'open') e.endAt=endAt;
            }
            return updates;
        }
        const at = source => source.ref('physicsForecast');
        for (const db of guests) await assertFails(at(db).once('value'));
        await assertFails(at(a).update(patch('a',1,'open')));
        await assertFails(at(siteAdmin).update(patch('site-admin',1,'open')));
        await assertSucceeds(at(owner).update(patch(M.OWNER,1,'open')));
        for (const db of [a, b, siteAdmin]) await assertSucceeds(at(db).child('events').orderByChild('n').once('value'));
        for (const db of guests) await assertFails(at(db).update(patch('guest',2,'order')));
        await assertFails(at(a).child('wallet/a').set(1000000));
        await assertFails(at(a).update(patch('b',2,'order')));
        await assertFails(at(a).update(patch('a',2,'order',{qty:-1})));
        await assertFails(at(a).update(patch('a',2,'order',{expires:Date.now()-1000})));
        await assertFails(at(a).update(patch('a',2,'order',{totalLimit:0})));
        await assertFails(at(a).update(patch('a',2,'order',{resultNote:'Обоснование для чужого итога'})));
        const missing = patch('a',2,'order');
        delete missing.head; await assertFails(at(a).update(missing));
        const spoof = patch('a',2,'order'); spoof.wallet = {a:99999}; await assertFails(at(a).update(spoof));
        const x = patch('a',2,'order'), y = patch('b',2,'order');
        const concurrent = await Promise.allSettled([at(a).update(x),at(b).update(y)]);
        assert.equal(concurrent.filter(r=>r.status==='fulfilled').length,1);
        const loser = concurrent[0].status === 'rejected' ? 'a' : 'b';
        await assertSucceeds(at(loser === 'a'?a:b).update(patch(loser,3,'order')));
        await assertFails(at(a).child('events/' + x.head.id + '/limit').set(1));
        const order = patch('new-player',4,'order',{mode:'limit',limit:25});
        delete order['events/' + order.head.id].totalLimit;
        await assertSucceeds(at(player).update(order));
        await new Promise(resolve => setTimeout(resolve, 550)); // The ledger limits each player to two writes per second.
        const cancel = {target:order.head.id, expires:Date.now()+30000};
        await assertFails(at(a).update(patch('a',5,'cancel',cancel)));
        await assertSucceeds(at(player).update(patch('new-player',5,'cancel',cancel)));
        await assertFails(at(a).update(patch('a',6,'lock')));
        await assertFails(at(siteAdmin).update(patch('site-admin',6,'void')));
        await assertFails(at(owner).update(patch(M.OWNER,6,'yes')));
        await assertFails(at(owner).update(patch(M.OWNER,6,'lock',{resultNote:'Слишком рано объявлять итог'})));
        await assertSucceeds(at(owner).update(patch(M.OWNER,6,'lock')));
        await assertFails(at(owner).update(patch(M.OWNER,7,'order')));
        for (const kind of ['yes','no','void']) await assertFails(at(siteAdmin).update(patch('site-admin',7,kind)));
        await assertSucceeds(at(owner).update(patch(M.OWNER,7,'yes')));
        await assertFails(at(owner).update(patch(M.OWNER,8,'void')));
        await assertFails(at(owner).child('events').remove());
        function newMarket(actor, n, question, criteria) {
            const next = patch(actor, n, 'open'), id = next.head.id;
            next.head.v = 2;
            const event = next['events/' + id];
            event.day = id;
            if (question !== undefined) event.question = question;
            if (criteria !== undefined) event.criteria = criteria;
            next['rounds/' + id] = next['rounds/' + day];
            delete next['rounds/' + day];
            return next;
        }
        const question = 'Выиграет ли класс матч?';
        for (const title of [undefined, '', '  ', 'тема\nвторая', 'а'.repeat(M.QUESTION_LIMIT + 1)]) {
            await assertFails(at(owner).update(newMarket(M.OWNER, 8, title))).catch(error => {
                throw new Error('Invalid event question accepted: ' + JSON.stringify(title), { cause: error });
            });
        }
        await assertFails(at(owner).update(newMarket(M.OWNER, 8, question, 'а'.repeat(M.CRITERIA_LIMIT + 1))));
        await assertFails(at(siteAdmin).update(newMarket('site-admin', 8, question)));
        const first = newMarket(M.OWNER, 8, question, 'Победа в основное время.');
        await assertSucceeds(at(owner).update(first));
        const second = newMarket(M.OWNER, 9, 'Пройдёт ли open tournament?', 'По расписанию на сайте турнира.');
        await assertSucceeds(at(owner).update(second));
        await assertFails(at(owner).child('events/' + first.head.id + '/question').set('Другой вопрос?'));
        const deal = patch('a', 10, 'order', { day: first.head.id });
        await assertFails(at(a).update(deal)); // Outdated writers cannot ignore the other markets' balances.
        deal.head.v = 2;
        await assertSucceeds(at(a).update(deal));
        const other = patch('b', 11, 'order', { day: second.head.id, question: 'Дописать?' });
        other.head.v = 2;
        await assertFails(at(b).update(other));
        for (const [n, kind] of [[11, 'lock'], [12, 'yes']]) {
            const evidence = { resultNote:'Класс выиграл со счётом 3:1.', resultUrl:'https://example.test/match?date=nov#results' };
            if (kind === 'yes') {
                const invalid = [
                    { resultUrl:evidence.resultUrl }, { resultNote:'  ' }, { resultNote:'а'.repeat(M.RESULT_NOTE_LIMIT + 1) },
                    { ...evidence, resultUrl:'javascript:alert(1)' }, { ...evidence, resultUrl:'https://owner@host.test/' },
                    { ...evidence, resultUrl:'https://host.test/a b' }, { ...evidence, resultUrl:'https:///result' }
                ];
                for (const fields of invalid) {
                    const attempt = patch(M.OWNER, n, kind, { day:first.head.id, ...fields });
                    attempt.head.v = 2;
                    await assertFails(at(owner).update(attempt));
                }
            }
            const action = patch(M.OWNER, n, kind, { day: first.head.id, ...(kind === 'yes' ? evidence : {}) });
            action.head.v = 2;
            await assertFails(at(siteAdmin).update(action));
            await assertSucceeds(at(owner).update(action));
            if (kind === 'yes') {
                const result = (await at(a).child('events/' + action.head.id).once('value')).val();
                assert.equal(result.resultNote, evidence.resultNote);
                assert.equal(result.resultUrl, evidence.resultUrl);
            }
        }
        assert.equal((await at(b).child('rounds/' + second.head.id + '/phase').once('value')).val(), 'open');
        const book = at(owner);
        async function acceptMarketChange(ref, change) {
            const { kind, day } = change['events/' + change.head.id];
            await assertSucceeds(ref.update(change)).catch(cause => {
                throw new Error('Expected acceptance: ' + kind + ' for ' + day + ', entry ' + change.head.n, { cause });
            });
        }
        const close = Math.ceil((Date.now() + 5000) / 60000) * 60000;
        const eventEnd = M.endOfDay(M.dayKey(close + 120000));
        const names = { yes:'Север', no:'Юг', third:'Восток', fourth:'Запад' };
        async function advanced(actor, kind, fields = {}) {
            const head = (await book.child('head').get()).val(), next = book.child('events').push().key;
            const day = fields.day || next, n = head.n + 1;
            const event = { n, at:{'.sv':'timestamp'}, day, actor, kind, ...fields };
            const changes = { head:{ id:next, n, v:3 }, ['events/'+next]:event, ['lastBy/'+actor]:next };
            if (kind === 'order') Object.assign(event, { mode:'market', side:'fourth', action:'buy', qty:1, limit:99, totalLimit:99, expires:Date.now()+30000 }, fields);
            else {
                const previous = (await book.child('rounds/'+day).get()).val();
                changes['rounds/'+day] = { phase:kind === 'deadline' ? 'open' : kind, last:next,
                    endAt:event.endAt ?? previous.endAt, eventEnd:event.eventEnd ?? previous.eventEnd ?? previous.endAt };
            }
            return changes;
        }
        const open = { question:'Какой вариант победит?', eventEnd, endAt:close+120000, answers:names };
        for (const answers of [{yes:'А'}, {yes:'a', no:'A'}, {...names, third:'Запад'}, {...names, no:'  '},
            {...names, no:'два\nслова'}, {...names, extra:'Пятый'}, {yes:'А',no:'Б',fourth:'Г'}]) {
            await assertFails(book.update(await advanced(M.OWNER, 'open', {...open, answers})));
        }
        await assertFails(book.update(await advanced(M.OWNER, 'open', {...open, endAt:close+1})));
        await assertFails(book.update(await advanced(M.OWNER, 'open', {...open, endAt:eventEnd+60000})));
        const four = await advanced(M.OWNER, 'open', open), fourId = four.head.id;
        await acceptMarketChange(book, four);
        const order4 = await advanced('b', 'order', {day:fourId});
        await assertFails(at(b).update({...order4, head:{...order4.head, v:2}}));
        await acceptMarketChange(at(b), order4);
        await assertFails(at(siteAdmin).update(await advanced('site-admin','deadline',{day:fourId,endAt:close})));
        const modify = await advanced(M.OWNER, 'deadline', {day:fourId,endAt:close});
        const altered = structuredClone(modify); altered['rounds/'+fourId].endAt += 60000;
        await assertFails(book.update(altered));
        await acceptMarketChange(book, modify);
        const three = await advanced(M.OWNER,'open',{...open, answers:{yes:'Первый',no:'Второй',third:'Третий'}});
        await acceptMarketChange(book, three);
        const voter = at(db('three-player'));
        await assertFails(voter.update(await advanced('three-player','order',{day:three.head.id,side:'fourth'})));
        await acceptMarketChange(voter, await advanced('three-player','order',{day:three.head.id,side:'third'}));
        await acceptMarketChange(book, await advanced(M.OWNER,'lock',{day:three.head.id}));
        await assertFails(book.update(await advanced(M.OWNER,'fourth',{day:three.head.id})));
        // Leave every client idle until the actual emulator clock passes the cutoff.
        await new Promise(resolve => setTimeout(resolve, Math.max(0, close + 100 - Date.now())));
        await assertFails(at(b).update(await advanced('b','order',{day:fourId})));
        await assertFails(book.update(await advanced(M.OWNER,'deadline',{day:fourId,endAt:eventEnd})));
        if (M.dayKey(Date.now()) === M.dayKey(eventEnd-1)) {
            await assertSucceeds(book.update(await advanced(M.OWNER,'fourth',{day:fourId})));
            await assertFails(book.update(await advanced(M.OWNER,'yes',{day:fourId})));
        }
        async function balanceChange(actor, fields = {}) {
            const next = book.child('events').push().key;
            const { n: previous } = (await book.child('head').get()).val();
            const n = previous + 1;
            const event = { n, at:{'.sv':'timestamp'}, actor, kind:'balance', uid:'balance-player',
                amount:0, expected:M.INITIAL, expires:Date.now()+30000, ...fields };
            return { head:{ id:next, n, v:4 }, ['events/'+next]:event, ['lastBy/'+actor]:next };
        }
        for (const [source, uid] of [[a,'a'], [siteAdmin,'site-admin'], [db(M.OWNER,'anonymous'), M.OWNER]]) {
            await assertFails(at(source).update(await balanceChange(uid)));
        }
        for (const fields of [
            { uid:'@liquidity' }, { uid:'not-registered' }, { uid:null },
            { amount:-1 }, { amount:100000001 }, { amount:2.5 }, { amount:null },
            { expected:-1 }, { expected:1.5 }, { expected:null },
            { expires:null }, { expires:Date.now()-1000 }, { expires:Date.now()+120000 }, { day:fourId }
        ]) {
            await assertFails(book.update(await balanceChange(M.OWNER, fields)));
        }
        const rounds = (await book.child('rounds').get()).val();
        const adjustment = await balanceChange(M.OWNER);
        await assertFails(book.update({ ...adjustment, head:{ ...adjustment.head, v:3 } }));
        await assertSucceeds(book.update(adjustment));
        assert.equal((await book.child('events/'+adjustment.head.id+'/amount').get()).val(), 0);
        assert.deepEqual((await book.child('rounds').get()).val(), rounds);
        await assertFails(book.child('events/'+adjustment.head.id+'/amount').set(2000));
        await assertFails(book.child('events/'+adjustment.head.id).remove());
        // Trading participants can predate the account directory.
        await assertSucceeds(book.update(await balanceChange(M.OWNER,{uid:'a', amount:100000000})));
        await assertSucceeds(book.update(await balanceChange(M.OWNER,{uid:M.OWNER, amount:50})));
        const after = await advanced(M.OWNER,'open',open);
        await assertFails(book.update(after));
        after.head.v = 4;
        await assertSucceeds(book.update(after));
        const newOrder = await advanced('balance-player','order',{day:after.head.id});
        await assertFails(at(db('balance-player')).update(newOrder));
        newOrder.head.v = 4;
        await assertSucceeds(at(db('balance-player')).update(newOrder));

        async function liquidityChange(actor, day, fields = {}) {
            const id = book.child('events').push().key;
            const { n: previous } = (await book.child('head').get()).val();
            const n = previous + 1;
            const event = { n, at:{'.sv':'timestamp'}, actor, day, kind:'liquidity', expires:Date.now()+30000, ...fields };
            return { head:{ id, n, v:5 }, ['events/'+id]:event, ['lastBy/'+actor]:id };
        }
        for (const [source, actor] of [[a,'a'], [siteAdmin,'site-admin'], [db(M.OWNER,'anonymous'), M.OWNER]]) {
            await assertFails(at(source).update(await liquidityChange(actor, after.head.id)));
        }
        for (const day of [first.head.id, three.head.id, fourId, '00000000000000000999']) {
            await assertFails(book.update(await liquidityChange(M.OWNER, day)));
        }
        for (const fields of [
            { liquidity:1 }, { amount:M.INITIAL }, { endAt:eventEnd },
            { expires:null }, { expires:Date.now()-1000 }, { expires:Date.now()+120000 }
        ]) {
            await assertFails(book.update(await liquidityChange(M.OWNER, after.head.id, fields)));
        }
        const activation = await liquidityChange(M.OWNER, after.head.id);
        const roundsBeforeActivation = (await book.child('rounds').get()).val();
        await assertFails(book.update({ ...activation, head:{ ...activation.head, v:4 } }));
        await assertFails(book.update({ ...activation, ['rounds/'+after.head.id]:{
            ...roundsBeforeActivation[after.head.id], last:activation.head.id
        } }));
        await assertSucceeds(book.update(activation));
        assert.deepEqual((await book.child('rounds').get()).val(), roundsBeforeActivation);
        await assertFails(book.child('events/'+activation.head.id+'/day').set(second.head.id));

        const futureEnd = M.endOfDay(M.dayKey(Date.now() + M.DAY));
        const upgradedOpen = { question:'Ликвидный рынок', eventEnd:futureEnd, endAt:futureEnd, answers:names };
        for (const liquidity of [false, true, '1', 0, 2]) {
            const invalid = await advanced(M.OWNER, 'open', { ...upgradedOpen, liquidity });
            invalid.head.v = 5;
            await assertFails(book.update(invalid));
        }
        for (const [source, actor] of [[a,'a'], [siteAdmin,'site-admin']]) {
            const denied = await advanced(actor, 'open', { ...upgradedOpen, liquidity:1 });
            denied.head.v = 5;
            await assertFails(at(source).update(denied));
        }
        const upgraded = await advanced(M.OWNER, 'open', { ...upgradedOpen, liquidity:1 });
        upgraded.head.v = 4;
        await assertFails(book.update(upgraded));
        upgraded.head.v = 5;
        await assertSucceeds(book.update(upgraded));
        assert.equal((await book.child('events/'+upgraded.head.id+'/liquidity').get()).val(), 1);
        await assertFails(book.child('events/'+upgraded.head.id+'/liquidity').remove());
        await assertFails(book.update(await liquidityChange(M.OWNER, upgraded.head.id)));
        const nextOrder = await advanced('liquidity-player', 'order', { day:upgraded.head.id });
        const lastPlayer = at(db('liquidity-player'));
        nextOrder.head.v = 4;
        await assertFails(lastPlayer.update(nextOrder));
        nextOrder.head.v = 5;
        await assertSucceeds(lastPlayer.update(nextOrder));
        const writer = db('writer'), rolePath = 'adminRoles/writer';
        const role = { email:'writer@example.test', siteAdmin:false, matcenterAdmin:false, contentEditor:false,
            dutyEditor:false, tourEditor:false, englishAccess:false, forecastCreator:true, updatedAt:Date.now(), updatedBy:M.OWNER };
        const proposed = { ...upgradedOpen, liquidity:1, delegated:true };
        async function v6(actor, kind, fields) {
            const change = await advanced(actor, kind, fields);
            change.head.v = 6;
            return change;
        }
        for (const [source, uid] of [[writer,'writer'],[siteAdmin,'site-admin']]) {
            await assertFails(source.ref(rolePath).set({...role,updatedBy:uid}));
            await assertFails(at(source).update(await v6(uid, 'open', proposed)));
        }
        await assertFails(owner.ref(rolePath).set({...role, forecastCreator:'true'}));
        const grant = Object.fromEntries(Object.entries(role).map(([field,value]) => [rolePath + '/' + field, value]));
        grant['auditLog/' + owner.ref('auditLog').push().key] = {
            actorUid:M.OWNER, action:'admin_roles_updated', targetUid:'writer',
            summary:'forecastCreator granted', timestamp:{'.sv':'timestamp'}
        };
        await assertSucceeds(owner.ref().update(grant));
        await assertSucceeds(writer.ref(rolePath+'/forecastCreator').get());
        await assertFails(writer.ref('adminRoles').get());
        await assertFails(writer.ref('accountDirectory').get());
        await assertFails(writer.ref('adminRoles/a').set(role));
        await assertFails(at(db('writer', 'anonymous')).update(await v6('writer', 'open', proposed)));
        await assertFails(at(writer).update(await v6('writer', 'open', {...proposed, answers:{yes:'Да'}})));
        await assertFails(at(writer).update(await v6('writer', 'open', {...proposed, day:upgraded.head.id})));
        const asOwner = await v6('writer','open',proposed);
        asOwner['events/' + asOwner.head.id].actor = M.OWNER;
        await assertFails(at(writer).update(asOwner));
        const unmarked = await advanced('writer', 'open', {...upgradedOpen, liquidity:1});
        unmarked.head.v = 5;
        await assertFails(at(writer).update(unmarked));
        const delegate = await v6('writer','open',proposed);
        const topic = delegate.head.id;
        delegate.head.v = 5;
        await assertFails(at(writer).update(delegate));
        delegate.head.v = 6;
        await assertSucceeds(at(writer).update(delegate));
        const play = await v6('topic-player','order',{ day:topic });
        const participant = at(db('topic-player'));
        play.head.v = 5;
        await assertFails(participant.update(play));
        play.head.v = 6;
        await assertSucceeds(participant.update(play));
        await new Promise(resolve => setTimeout(resolve, 520));
        for (const target of [topic,upgraded.head.id]) {
            for (const kind of ['lock','void','yes','deadline']) {
                await assertFails(at(writer).update(await v6('writer',kind,{day:target})));
            }
        }
        const bonus = await balanceChange('writer');
        bonus.head.v = 6;
        await assertFails(at(writer).update(bonus));
        await assertFails(at(writer).child('events/'+topic+'/delegated').remove());
        await assertSucceeds(owner.ref(rolePath+'/forecastCreator').set(false));
        await assertFails(at(writer).update(await v6('writer','open',proposed)));
        const journal = (await book.child('events').orderByChild('n').get());
        const replayed = M.create();
        journal.forEach(item => { M.apply(replayed,item.val(),item.key); });
        assert.equal(replayed.markets.get(topic).creator, 'writer');
        assert.equal(replayed.markets.get(topic).trades.length, 1);
        const readAfterVoid = await verifyReceipt(db('receipt-player'),topic);
        await assertSucceeds(book.update(await v6(M.OWNER,'void',{day:topic})));
        const voided = await readAfterVoid();
        assert.equal(M.held(voided.markets.get(topic),'receipt-player',Date.now()).cash,0);
        assert.equal(M.available(voided,'receipt-player',topic,Date.now()),M.INITIAL);
        console.log('Forecast rules passed owner controls, delegated creation, revocation, receipt recovery, replay and version checks.');
    } finally { await env.cleanup(); }
})().catch(e => { console.error(e); process.exitCode=1; });
