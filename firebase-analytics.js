// ============================================
// АНАЛИТИКА И ОПРОСЫ (для всех страниц)
// ============================================

(function() {
    'use strict';

    // Проверяем, что Firebase загружен и конфиг заполнен
    // Analytics uses the signed-in account UID when one exists. Signed-out
    // visitors receive a Firebase Anonymous Auth UID in a secondary app, so
    // analytics authentication never changes the site's account session.
    if (typeof firebase === 'undefined') return;
    if (typeof firebaseConfig === 'undefined' || !firebaseConfig || firebaseConfig.apiKey === "ВСТАВЬ_СВОЙ_API_KEY") {
        console.warn('⚠️ Firebase конфиг не настроен. Аналитика отключена.');
        return;
    }

    // Инициализация Firebase (только если ещё не инициализирован)
    if (!firebase.apps.length) {
        firebase.initializeApp(firebaseConfig);
    }

    const primaryApp = firebase.app();
    const primaryAuth = typeof firebase.auth === 'function' ? primaryApp.auth() : null;
    let db = null;
    let identityProvider = '';
    let identityContext = 'web';
    let visitorId = '';
    let identityGeneration = 0;
    let identityCleanup = [];
    const VISITOR_ID_KEY = 'almanion_visitor_id';

    // ============================================
    // УНИКАЛЬНЫЙ ID ПОСЕТИТЕЛЯ
    // ============================================

    function safeGet(key) {
        try { return localStorage.getItem(key); } catch (_) { return null; }
    }
    function safeSet(key, value) {
        try { localStorage.setItem(key, value); } catch (_) { /* приватный режим / quota */ }
    }

    function getBrowserContext() {
        const ua = String(navigator.userAgent || '');
        const referrer = String(document.referrer || '');
        let referrerHost = '';
        try { referrerHost = new URL(referrer).hostname; } catch (_) {}
        return /Telegram|TelegramBot|\bTG\//i.test(ua) || /(^|\.)t\.me$/i.test(referrerHost)
            ? 'telegram'
            : 'web';
    }

    function providerFor(user) {
        if (!user) return '';
        if (user.isAnonymous) return 'anonymous';
        const providers = Array.isArray(user.providerData) ? user.providerData : [];
        return String(providers[0] && providers[0].providerId || 'account');
    }

    function getTelemetryApp() {
        const existing = firebase.apps.find(function (app) { return app.name === 'almanion-telemetry'; });
        return existing || firebase.initializeApp(firebaseConfig, 'almanion-telemetry');
    }

    async function getAnonymousIdentity() {
        const app = getTelemetryApp();
        const auth = app.auth();
        try {
            await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
        } catch (_) {
            await auth.setPersistence(firebase.auth.Auth.Persistence.SESSION).catch(function () {});
        }
        let account = auth.currentUser;
        if (!account) account = (await auth.signInAnonymously()).user;
        return { user: account, database: app.database(), provider: 'anonymous' };
    }

    function identityMeta() {
        return {
            visitorId: visitorId,
            authProvider: identityProvider,
            browserContext: identityContext
        };
    }

    // ============================================
    // ТРЕКИНГ ПРИСУТСТВИЯ (КТО ОНЛАЙН)
    // ============================================

    let presenceIntervalId = null;
    let stopPresenceTracking = null;
    let usageIntervalId = null;
    let usageSessionRef = null;
    let clockOffset = 0;

    // All reports use the same calendar, even on a phone in another time zone.
    const MOSCOW_OFFSET = 3 * 3600000;
    const reportTime = () => Date.now() + clockOffset + MOSCOW_OFFSET;
    const reportDate = () => new Date(reportTime()).toISOString().slice(0, 10);
    const counterDay = () => 'd' + Math.floor(reportTime() / 86400000);

    // Never send a local folder name or a dynamic title (for example during
    // printing). Old clients still expect a string in the pageTitle field.
    function pagePath() {
        const path = location.pathname || '/';
        return path === '/' || /^\/[a-z0-9_-]{1,80}\.html$/.test(path) ? path : '/other';
    }

    function trackPresence() {
        cleanupPresence();
        const presenceRef = db.ref('presence/' + visitorId);
        const connectedRef = db.ref('.info/connected');
        const meta = identityMeta();
        let connected = false;
        let stopped = false;
        let reportedError = false;
        const heartbeat = () => {
            if (stopped || !connected || document.visibilityState === 'hidden') return;
            // Complete records restore presence after an admin reset too.
            // Partial updates cannot recreate a rule-valid deleted record.
            presenceRef.set(Object.assign({}, meta, {
                page: pagePath(),
                pageTitle: 'Almanion',
                timestamp: firebase.database.ServerValue.TIMESTAMP,
                // Older admin clients expect this field. Do not retain the full UA.
                userAgent: getUsageDevice()
            })).then(() => { reportedError = false; }).catch((error) => {
                if (!reportedError && !stopped) console.warn('Almanion presence: heartbeat deferred.', error);
                reportedError = true;
            });
        };
        const onConnected = (snap) => {
            connected = snap.val() === true;
            if (connected) heartbeat();
        };
        const onVisible = () => { if (document.visibilityState !== 'hidden') heartbeat(); };
        const stop = () => {
            if (stopped) return;
            stopped = true;
            connectedRef.off('value', onConnected);
            document.removeEventListener('visibilitychange', onVisible);
            clearInterval(timer);
        };
        const timer = setInterval(heartbeat, 30000);
        presenceIntervalId = timer;
        stopPresenceTracking = stop;
        identityCleanup.push(stop);
        document.addEventListener('visibilitychange', onVisible);
        // All tabs with this UID share a record. One tab must not delete the
        // other tabs' presence on disconnect; the admin expires it after 90s.
        connectedRef.on('value', onConnected);
    }

    // Очищаем interval при выходе со страницы (и pagehide для мобильного Safari/iOS).
    function cleanupPresence() {
        if (stopPresenceTracking) stopPresenceTracking();
        stopPresenceTracking = null;
        if (presenceIntervalId) {
            clearInterval(presenceIntervalId);
            presenceIntervalId = null;
        }
    }
    window.addEventListener('beforeunload', cleanupPresence);
    window.addEventListener('pagehide', cleanupPresence);
    window.addEventListener('pageshow', (event) => {
        if (event.persisted && db && visitorId) trackPresence();
    });

    // ============================================
    // РЕГИСТРАЦИЯ УНИКАЛЬНОГО ПОСЕТИТЕЛЯ
    // ============================================

    async function registerVisitor() {
        // A partial SDK can still record sessions. Never substitute a
        // read/modify/write of private totals for a server-side increment.
        const increment = firebase.database.ServerValue.increment;
        if (typeof increment !== 'function') return;
        const meta = identityMeta();
        const visitorRef = db.ref('visitors/' + meta.visitorId);
        const generation = identityGeneration;
        const timestamp = firebase.database.ServerValue.TIMESTAMP;
        const entry = {
            ...meta, id: meta.visitorId, lastVisit: timestamp, lastPage: pagePath(),
            pageViews: increment(1)
        };
        try {
            // Only this immutable marker is readable by its author. Increment
            // on the server so the client never reads a page count or history.
            const first = await visitorRef.child('firstVisit').once('value');
            if (generation !== identityGeneration) return;
            if (first.exists()) return await visitorRef.update(entry);
            try {
                await visitorRef.update({ ...entry, firstVisit: timestamp });
            } catch (error) {
                // A concurrent first tab may have set firstVisit already.
                if (error?.code !== 'PERMISSION_DENIED' || generation !== identityGeneration) throw error;
                await visitorRef.update(entry);
            }
        } catch (error) {
            console.warn('Almanion analytics: visitor registration deferred.', error);
        }
    }

    function getUsageDevice() {
        const ua = navigator.userAgent || '';
        if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))
            || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return 'tablet';
        if (/Mobile|Android|iPhone|iPod/i.test(ua)) return 'mobile';
        return 'desktop';
    }

    function getReferrerHost() {
        if (!document.referrer) return 'direct';
        try {
            const host = new URL(document.referrer).hostname;
            if (host === location.hostname) return 'internal';
            if (/(^|\.)google\.[a-z.]+$/.test(host)) return 'google';
            if (/(^|\.)(yandex|ya)\.[a-z.]+$/.test(host)) return 'yandex';
            if (/(^|\.)(t\.me|telegram\.org)$/.test(host)) return 'telegram';
            if (/(^|\.)vk\.(com|ru)$/.test(host)) return 'vk';
            return host ? 'other' : 'direct';
        } catch (_) {
            return 'direct';
        }
    }

    // Only public material IDs and fixed action names leave the browser. The
    // aggregate tree has no UID, session key, free-form value or event timestamp.
    const PUBLIC_PAGES = /^(index|physics|physics-8|physics-10|physics-exam|physics-zachet|chemistry|chemistry-10|geometry|geometry-formulas|math|literature-10|russian-ege|english|likbez|matcenter|duty-10-1)$/;
    const ACTIONS = new Set([
        'studyStart', 'studyResume', 'studyFinish', 'studyPause', 'studyAnswer', 'studyUndo', 'studySource', 'studyEmpty',
        'bookmarkAdd', 'bookmarkRemove', 'bookmarkOpen', 'filter', 'pdfDownload', 'pdfPreview', 'pdfPrint', 'pdfError',
        'offlineSave', 'offlineError', 'copy', 'scriptError', 'promiseError', 'connectionLost'
    ]);
    const SEARCH_ACTION = /^search_(page|section|all)_(formula|text)_(hit|empty|error|open)$/;
    const HOME_DESTINATION = /^(physics|physics-8|physics-10|physics-exam|physics-zachet|chemistry|chemistry-10|geometry|math|literature-10|russian-ege|english|likbez|matcenter|duty-10-1|games)$/;

    function trackPublicCounters(database) {
        const scope = (pagePath().slice(1) || 'index').replace(/\.html$/, '');
        const increment = firebase.database.ServerValue.increment;
        if (!PUBLIC_PAGES.test(scope) || typeof increment !== 'function') return null;
        const pending = new Map();
        let disabled = false;
        let timer = 0;
        let day = '';
        let topic = '';
        let elapsed = 0;
        let reading = false;

        // Small multi-location increments survive simultaneous readers without
        // ever granting them read access. Never replay a possibly committed batch.
        function flush() {
            clearTimeout(timer);
            timer = 0;
            if (disabled || !pending.size) return;
            const update = {};
            pending.forEach((value, key) => { update[key] = increment(value); });
            pending.clear();
            database.ref('usageCounters').update(update).catch(error => {
                if (error?.code === 'PERMISSION_DENIED') disabled = true;
            });
        }
        function add(key, delta = 1) {
            if (disabled || delta <= 0) return;
            const path = day + '/' + scope + '/' + key;
            pending.set(path, (pending.get(path) || 0) + delta);
            if (pending.size >= 24 || pending.get(path) >= 80) flush();
            else if (!timer) timer = setTimeout(flush, 1500);
        }
        function ensureDay() {
            const today = counterDay();
            if (day === today) return;
            day = today;
            add('samples');
            elapsed = 0;
            if (topic) add('view_' + topic);
        }
        function isReading() {
            return !document.body.classList.contains('kc-dialog-open') && !document.querySelector('dialog[open]');
        }
        function measureTopic(ms) {
            // Carry fractions between heartbeats. A glance and 15 seconds of
            // foreground time are deliberately distinct signals.
            if (topic && reading && ms > 0) {
                const before = Math.floor(elapsed / 1000);
                elapsed += ms;
                const after = Math.floor(elapsed / 1000);
                add('seconds_' + topic, after - before);
                if (before < 15 && after >= 15) add('engaged_' + topic);
            }
        }
        function advance(ms) {
            const afterMidnight = day !== counterDay() ? Math.min(ms, reportTime() % 86400000) : 0;
            measureTopic(ms - afterMidnight);
            ensureDay();
            measureTopic(afterMidnight);
            reading = isReading();
        }
        function selectTopic(element) {
            const id = element?.matches('.content-section > .topic[id]') ? element.id : '';
            const next = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,89}$/.test(id) ? id : '';
            if (next === topic) return;
            topic = next;
            elapsed = 0;
            if (topic) add('view_' + topic);
        }
        function count(name, times = 1) {
            if (typeof name !== 'string' || (!ACTIONS.has(name) && !SEARCH_ACTION.test(name))) return;
            if (!Number.isSafeInteger(times) || times < 1 || times > 50) return;
            ensureDay();
            add(name, times);
            if (name.endsWith('_open') || name === 'studyFinish') flush();
        }
        function homeClick(event) {
            if (scope !== 'index' || document.hidden) return;
            const link = event.target.closest?.('a.subject-card[href]');
            if (!link || link.origin !== location.origin) return;
            const target = link.pathname.replace(/\/$/, '').split('/').pop().replace(/\.html$/, '');
            if (!HOME_DESTINATION.test(target)) return;
            const section = link.closest('#homeQuickGrid') ? 'quick' : link.closest('.subjects-section') ? 'subjects' : 'extra';
            ensureDay();
            add('home_' + section + '_' + target);
            flush();
        }
        ensureDay();
        return { count, advance, selectTopic, flush, homeClick };
    }

    function trackUsageSession() {
        const database = db;
        const meta = identityMeta();
        const today = reportDate();
        const ref = database.ref('analyticsSessions/' + today + '/' + meta.visitorId).push();
        usageSessionRef = ref;
        const actions = trackPublicCounters(database);
        const timestamp = firebase.database.ServerValue.TIMESTAMP;
        let day = '';
        let active = true;
        let visible = true;
        let start = performance.now();
        let totalMs = 0;
        let lastSeconds = 0;
        let writable = true;

        function updateDay() {
            const current = reportDate();
            if (day === current) return;
            day = current;
            database.ref('dailyStats/' + day + '/' + meta.visitorId).set({
                ...meta, lastVisit: timestamp
            }).catch(() => { if (day === current) day = ''; });
        }
        function advance() {
            const now = performance.now();
            // The interval is 30 s. Do not turn a suspended laptop into hours
            // of reading. The monotonic clock also ignores wall-clock changes.
            const ms = visible ? Math.max(0, Math.min(45000, now - start)) : 0;
            start = now;
            totalMs += ms;
            if (visible) {
                updateDay();
                actions?.advance(ms);
            }
        }
        function save() {
            const seconds = Math.min(86400, Math.round(totalMs / 1000));
            if (!writable || seconds === lastSeconds) return;
            lastSeconds = seconds;
            ref.update({ durationSeconds: seconds, lastActive: timestamp }).catch(() => {});
        }
        function suspend() {
            if (!visible) return;
            advance();
            visible = false;
            save();
            actions?.flush();
        }
        function resume() {
            if (visible || document.hidden) return;
            start = performance.now();
            visible = true;
            advance();
            actions?.selectTopic(document.querySelector('.topic.exp-reader-current'));
        }
        function visibility() { if (document.hidden) suspend(); else resume(); }
        function changeTopic(event) {
            if (!visible || !actions) return;
            advance();
            actions.selectTopic(event.detail?.topic);
        }
        // Opening a study session or search should stop the lesson's clock
        // immediately, even when the dialog lives for less than a heartbeat.
        const modalObserver = actions && typeof MutationObserver === 'function' ? new MutationObserver(advance) : null;
        modalObserver?.observe(document.body, { attributes: true, attributeFilter: ['class'] });
        document.addEventListener('toggle', advance, true);
        if (actions) document.addEventListener('click', actions.homeClick, true);
        function count(name) {
            if (!active || !actions || !visible) return;
            advance();
            actions.count(name);
        }
        function onFilter(event) { if (event.detail?.userChange) count('filter'); }
        function onError(event) { if (event.target === window) count('scriptError'); }
        function onRejection() { count('promiseError'); }
        function onOffline() { count('connectionLost'); }

        ref.set({
            ...meta, page: pagePath(), pageTitle: 'Almanion', startedAt: timestamp, lastActive: timestamp,
            durationSeconds: 0, device: getUsageDevice(), referrerHost: getReferrerHost()
        }).catch(() => { writable = false; });
        advance();
        actions?.selectTopic(document.querySelector('.topic.exp-reader-current'));
        const early = window.AlmanionCount?.takePending?.() || [];
        window.AlmanionCount = count;
        for (const [name, times] of early) actions?.count(name, times);
        usageIntervalId = setInterval(() => {
            if (!visible || document.hidden) return;
            advance();
            save();
            actions?.flush();
        }, 30000);
        const handlers = [
            [document, 'visibilitychange', visibility], [window, 'pagehide', suspend], [window, 'pageshow', resume],
            [window, 'almanion:topic-visible', changeTopic], [window, 'almanion:note-filter-changed', onFilter],
            [window, 'error', onError], [window, 'unhandledrejection', onRejection], [window, 'offline', onOffline]
        ];
        handlers.forEach(([target, type, fn]) => target.addEventListener(type, fn));
        identityCleanup.push(() => {
            active = false;
            suspend();
            modalObserver?.disconnect();
            document.removeEventListener('toggle', advance, true);
            if (actions) document.removeEventListener('click', actions.homeClick, true);
            if (window.AlmanionCount === count) delete window.AlmanionCount;
            handlers.forEach(([target, type, fn]) => target.removeEventListener(type, fn));
        });
        trackPerformanceMetrics(today);
    }

    // ============================================
    // ПРИЁМ ОПРОСОВ ОТ АДМИНИСТРАТОРА
    // ============================================

    function listenForPolls() {
        const pollsRef = db.ref('polls');
        const query = pollsRef.orderByChild('active').equalTo(true);
        const handlePolls = (snapshot) => {
            snapshot.forEach((childSnap) => {
                const poll = childSnap.val();
                const pollId = childSnap.key;

                // Проверяем, не отвечали ли уже
                let answeredPolls = {};
                try { answeredPolls = JSON.parse(safeGet('almanion_answered_polls') || '{}'); } catch (_) { answeredPolls = {}; }
                if (answeredPolls[pollId]) return;

                // Показываем опрос
                showPoll(pollId, poll);
            });
        };
        query.on('value', handlePolls);
        identityCleanup.push(function () { query.off('value', handlePolls); });
    }

    function showPoll(pollId, poll) {
        // Удаляем предыдущий опрос, если есть
        const existing = document.getElementById('almanion-poll-overlay');
        if (existing) existing.remove();

        const overlay = document.createElement('div');
        overlay.id = 'almanion-poll-overlay';
        overlay.style.cssText = `
            position: fixed; top: 0; left: 0; right: 0; bottom: 0;
            background: rgba(0,0,0,0.6); z-index: 100000;
            display: flex; align-items: center; justify-content: center;
            padding: 1rem; backdrop-filter: blur(4px);
            animation: pollFadeIn 0.3s ease;
        `;

        const isDark = document.body.classList.contains('dark-theme');

        const modal = document.createElement('div');
        modal.style.cssText = `
            background: ${isDark ? '#1e293b' : '#ffffff'};
            border-radius: 16px; padding: 2rem; max-width: 480px; width: 100%;
            box-shadow: 0 20px 60px rgba(0,0,0,0.3);
            color: ${isDark ? '#f1f5f9' : '#1e293b'};
            position: relative;
        `;

        const title = document.createElement('h3');
        title.textContent = poll.question || 'Опрос';
        title.style.cssText = `
            margin: 0 0 0.5rem 0; font-size: 1.3rem; font-weight: 700;
            color: ${isDark ? '#f1f5f9' : '#1e293b'};
        `;

        const subtitle = document.createElement('p');
        subtitle.textContent = poll.description || '';
        subtitle.style.cssText = `
            margin: 0 0 1.5rem 0; font-size: 0.95rem;
            color: ${isDark ? '#a8b8cc' : '#6c757d'};
        `;

        const optionsContainer = document.createElement('div');
        optionsContainer.style.cssText = 'display: flex; flex-direction: column; gap: 0.75rem;';

        const options = poll.options || [];
        options.forEach((option, index) => {
            const btn = document.createElement('button');
            btn.textContent = option;
            btn.style.cssText = `
                padding: 0.85rem 1.25rem; border: 2px solid ${isDark ? '#334155' : '#e2e8f0'};
                border-radius: 12px; background: ${isDark ? '#0f172a' : '#f8fafc'};
                color: ${isDark ? '#f1f5f9' : '#1e293b'};
                font-size: 1rem; cursor: pointer; transition: all 0.2s ease;
                text-align: left; font-family: inherit;
            `;
            btn.addEventListener('mouseenter', () => {
                btn.style.borderColor = '#3b82f6';
                btn.style.background = isDark ? '#1e3a5f' : '#eff6ff';
            });
            btn.addEventListener('mouseleave', () => {
                btn.style.borderColor = isDark ? '#334155' : '#e2e8f0';
                btn.style.background = isDark ? '#0f172a' : '#f8fafc';
            });
            btn.addEventListener('click', () => {
                submitPollResponse(pollId, index, option, overlay);
            });
            optionsContainer.appendChild(btn);
        });

        // Кнопка "Пропустить"
        const skipBtn = document.createElement('button');
        skipBtn.textContent = 'Пропустить';
        skipBtn.style.cssText = `
            margin-top: 1rem; padding: 0.6rem; border: none;
            background: transparent; color: ${isDark ? '#64748b' : '#94a3b8'};
            font-size: 0.9rem; cursor: pointer; font-family: inherit;
            transition: color 0.2s;
        `;
        skipBtn.addEventListener('mouseenter', () => { skipBtn.style.color = isDark ? '#a8b8cc' : '#6c757d'; });
        skipBtn.addEventListener('mouseleave', () => { skipBtn.style.color = isDark ? '#64748b' : '#94a3b8'; });
        skipBtn.addEventListener('click', () => {
            markPollAnswered(pollId);
            overlay.remove();
        });

        modal.appendChild(title);
        if (poll.description) modal.appendChild(subtitle);
        modal.appendChild(optionsContainer);
        modal.appendChild(skipBtn);
        overlay.appendChild(modal);

        // Добавляем CSS анимацию
        if (!document.getElementById('poll-animation-style')) {
            const style = document.createElement('style');
            style.id = 'poll-animation-style';
            style.textContent = `
                @keyframes pollFadeIn {
                    from { opacity: 0; }
                    to { opacity: 1; }
                }
                @keyframes pollSlideUp {
                    from { opacity: 0; transform: translateY(20px); }
                    to { opacity: 1; transform: translateY(0); }
                }
            `;
            document.head.appendChild(style);
        }
        modal.style.animation = 'pollSlideUp 0.3s ease';

        document.body.appendChild(overlay);
    }

    function submitPollResponse(pollId, optionIndex, optionText, overlay) {
        // Сохраняем ответ в Firebase
        db.ref('pollResponses/' + pollId + '/' + visitorId).set(Object.assign(identityMeta(), {
            optionIndex: optionIndex,
            optionText: optionText,
            timestamp: firebase.database.ServerValue.TIMESTAMP,
            page: location.pathname
        }));

        markPollAnswered(pollId);

        // Показываем благодарность
        const modal = overlay.querySelector('div');
        modal.innerHTML = `
            <div style="text-align: center; padding: 2rem 0;">
                <div style="font-size: 3rem; margin-bottom: 1rem;"><span class="eic eic-check" aria-hidden="true"></span></div>
                <h3 style="margin: 0 0 0.5rem 0; color: inherit;">Спасибо!</h3>
                <p style="margin: 0; opacity: 0.7;">Ваш ответ записан</p>
            </div>
        `;

        setTimeout(() => {
            overlay.style.opacity = '0';
            overlay.style.transition = 'opacity 0.3s ease';
            setTimeout(() => overlay.remove(), 300);
        }, 1500);
    }

    function markPollAnswered(pollId) {
        let answered = {};
        try { answered = JSON.parse(safeGet('almanion_answered_polls') || '{}'); } catch (_) { answered = {}; }
        answered[pollId] = Date.now();
        safeSet('almanion_answered_polls', JSON.stringify(answered));
    }

    // ============================================
    // ЛИЧНЫЕ СООБЩЕНИЯ ОТ АДМИНИСТРАТОРА
    // ============================================

    function listenForDirectMessages() {
        const dmRef = db.ref('directMessages/' + visitorId);
        const handleMessage = (snapshot) => {
            const msg = snapshot.val();
            const msgId = snapshot.key;
            if (!msg || msg.read) return;

            // Помечаем как прочитанное
            dmRef.child(msgId).update({ read: true, readAt: firebase.database.ServerValue.TIMESTAMP });

            // Если это опрос — показываем как опрос
            if (msg.options && msg.options.length > 0) {
                showPoll('dm_' + msgId, {
                    question: msg.message,
                    description: msg.description || null,
                    options: msg.options
                });
            } else {
                // Простое сообщение — показываем уведомление
                showDirectMessage(msgId, msg);
            }
        };
        dmRef.on('child_added', handleMessage);
        identityCleanup.push(function () { dmRef.off('child_added', handleMessage); });
    }

    function showDirectMessage(msgId, msg) {
        const existing = document.getElementById('almanion-dm-overlay');
        if (existing) existing.remove();

        const overlay = document.createElement('div');
        overlay.id = 'almanion-dm-overlay';
        overlay.style.cssText = `
            position: fixed; top: 0; left: 0; right: 0; bottom: 0;
            background: rgba(0,0,0,0.6); z-index: 100000;
            display: flex; align-items: center; justify-content: center;
            padding: 1rem; backdrop-filter: blur(4px);
            animation: pollFadeIn 0.3s ease;
        `;

        const isDark = document.body.classList.contains('dark-theme');

        const modal = document.createElement('div');
        modal.style.cssText = `
            background: ${isDark ? '#1e293b' : '#ffffff'};
            border-radius: 16px; padding: 2rem; max-width: 480px; width: 100%;
            box-shadow: 0 20px 60px rgba(0,0,0,0.3);
            color: ${isDark ? '#f1f5f9' : '#1e293b'};
            text-align: center;
        `;

        const icon = document.createElement('div');
        icon.style.cssText = 'font-size: 2rem; margin-bottom: 1rem;';
        icon.innerHTML = '<span class="eic eic-chat" aria-hidden="true"></span>';

        const heading = document.createElement('h3');
        heading.style.cssText = 'margin: 0 0 1rem 0; font-size: 1.2rem; font-weight: 700;';
        heading.textContent = 'Сообщение от администратора';

        const message = document.createElement('p');
        message.style.cssText = `margin: 0 0 1.5rem 0; font-size: 1rem; line-height: 1.6; white-space: pre-line; color: ${isDark ? '#cbd5e1' : '#374151'};`;
        message.textContent = String(msg && msg.message || '');

        const closeButton = document.createElement('button');
        closeButton.style.cssText = `
            padding: 0.7rem 2rem; border: none; border-radius: 10px;
            background: #3b82f6; color: white; font-size: 1rem;
            cursor: pointer; font-family: inherit; font-weight: 600;
        `;
        closeButton.textContent = 'Понятно';

        modal.append(icon, heading, message, closeButton);

        closeButton.addEventListener('click', () => {
            overlay.style.opacity = '0';
            overlay.style.transition = 'opacity 0.3s ease';
            setTimeout(() => overlay.remove(), 300);
        });

        // Добавляем CSS анимацию если нет
        if (!document.getElementById('poll-animation-style')) {
            const style = document.createElement('style');
            style.id = 'poll-animation-style';
            style.textContent = `
                @keyframes pollFadeIn { from { opacity: 0; } to { opacity: 1; } }
                @keyframes pollSlideUp { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }
            `;
            document.head.appendChild(style);
        }
        modal.style.animation = 'pollSlideUp 0.3s ease';

        overlay.appendChild(modal);
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) {
                overlay.style.opacity = '0';
                overlay.style.transition = 'opacity 0.3s ease';
                setTimeout(() => overlay.remove(), 300);
            }
        });

        document.body.appendChild(overlay);
    }

    // ============================================
    // ЗАПУСК
    // ============================================

    function trackPerformanceMetrics(day) {
        if (!window.performance?.getEntriesByType || !usageSessionRef) return;
        const values = { lcp: 0, cls: 0, inp: 0, failedResources: 0 };
        let shiftStart = -Infinity;
        let lastShift = -Infinity;
        let shiftWindow = 0;
        const interactions = new Map();
        const observers = [];
        const onResourceError = function (event) {
            const target = event && event.target;
            if (target && target !== window && (target.src || target.href)) values.failedResources += 1;
        };
        window.addEventListener('error', onResourceError, true);

        function observe(type, callback) {
            if (typeof PerformanceObserver !== 'function') return false;
            if (PerformanceObserver.supportedEntryTypes && !PerformanceObserver.supportedEntryTypes.includes(type)) return false;
            try {
                const observer = new PerformanceObserver(function (list) {
                    list.getEntries().forEach(callback);
                });
                observer.observe(type === 'event' ? { type, buffered: true, durationThreshold: 16 } : { type, buffered: true });
                observers.push(observer);
                return true;
            } catch (_) { return false; }
        }

        observe('largest-contentful-paint', function (entry) {
            values.lcp = Math.max(values.lcp, Math.round(entry.startTime || 0));
        });
        const clsSupported = observe('layout-shift', function (entry) {
            if (entry.hadRecentInput) return;
            if (entry.startTime - lastShift >= 1000 || entry.startTime - shiftStart >= 5000) {
                shiftStart = entry.startTime;
                shiftWindow = 0;
            }
            lastShift = entry.startTime;
            shiftWindow += Number(entry.value) || 0;
            values.cls = Math.max(values.cls, shiftWindow);
        });
        observe('event', function (entry) {
            if (!entry.interactionId) return;
            const duration = Math.round(entry.duration || 0);
            interactions.set(entry.interactionId, Math.max(duration, interactions.get(entry.interactionId) || 0));
            // Only the slowest events affect the estimate. Bound memory on long reads.
            if (interactions.size > 200) {
                const top = [...interactions.entries()].sort((a, b) => b[1] - a[1]).slice(0, 100);
                interactions.clear();
                top.forEach(([id, ms]) => interactions.set(id, ms));
            }
        });

        let deployment = 'unknown';
        fetch('/_build.json', { cache: 'force-cache' })
            .then(function (response) { return response.ok ? response.json() : null; })
            .then(function (metadata) {
                const revision = metadata && metadata.source && metadata.source.revision;
                if (revision) deployment = String(revision).slice(0, 40);
            })
            .catch(function () {});

        const metricRef = db.ref('webVitals/' + day + '/' + visitorId + '/' + usageSessionRef.key);
        const metricIdentity = identityMeta();
        let previous = '';
        function send() {
            const slowest = [...interactions.values()].sort((a, b) => b - a);
            const rank = Math.floor((performance.interactionCount || slowest.length) / 50);
            values.inp = slowest[Math.min(rank, slowest.length - 1)] || 0;
            const navigation = performance.getEntriesByType('navigation')[0];
            const sample = Object.assign({}, metricIdentity, {
                page: pagePath(),
                deployment: deployment,
                lcp: Math.max(0, Math.min(120000, Math.round(values.lcp))),
                cls: Math.max(0, Math.min(100, Math.round(values.cls * 10000) / 10000)),
                inp: Math.max(0, Math.min(120000, Math.round(values.inp))),
                navigationMs: Math.max(0, Math.min(120000, Math.round(navigation && navigation.duration || 0))),
                failedResources: Math.max(0, Math.min(100, values.failedResources))
            });
            // A measured zero is meaningful. Don't let unsupported browsers
            // silently make the CLS distribution look better.
            if (!clsSupported) sample.clsSupported = false;
            const key = JSON.stringify(sample);
            if (key === previous) return;
            previous = key;
            metricRef.set({ ...sample, recordedAt: firebase.database.ServerValue.TIMESTAMP }).catch(() => {
                if (previous === key) previous = '';
            });
        }

        const timer = window.setTimeout(send, 10000);
        const onHidden = () => { if (document.hidden) send(); };
        document.addEventListener('visibilitychange', onHidden);
        window.addEventListener('pagehide', send);
        identityCleanup.push(function () {
            window.clearTimeout(timer);
            window.removeEventListener('error', onResourceError, true);
            document.removeEventListener('visibilitychange', onHidden);
            window.removeEventListener('pagehide', send);
            observers.forEach(function (observer) { observer.disconnect(); });
            send();
        });
    }

    function stopIdentityTracking() {
        if (presenceIntervalId) clearInterval(presenceIntervalId);
        if (usageIntervalId) clearInterval(usageIntervalId);
        presenceIntervalId = null;
        usageIntervalId = null;
        identityCleanup.splice(0).forEach(function (cleanup) {
            try { cleanup(); } catch (_) {}
        });
        usageSessionRef = null;
        visitorId = '';
        db = null;
        delete window.AlmanionAnalyticsIdentity;
    }

    function startTracking(selection) {
        identityProvider = selection.provider || providerFor(selection.user);
        identityContext = getBrowserContext();
        visitorId = selection.user.uid;
        db = selection.database;
        safeSet(VISITOR_ID_KEY, visitorId);
        const offset = db.ref('.info/serverTimeOffset');
        const updateClock = snap => { clockOffset = Number(snap.val()) || 0; };
        offset.on('value', updateClock);
        identityCleanup.push(() => offset.off('value', updateClock));
        trackPresence();
        function beginView() {
            if (document.hidden) return;
            document.removeEventListener('visibilitychange', beginView);
            registerVisitor();
            trackUsageSession();
        }
        if (document.hidden) {
            document.addEventListener('visibilitychange', beginView);
            identityCleanup.push(() => document.removeEventListener('visibilitychange', beginView));
        } else beginView();
        listenForPolls();
        listenForDirectMessages();
        window.AlmanionAnalyticsIdentity = Object.freeze({
            id: visitorId,
            provider: identityProvider,
            context: identityContext,
            isAccount: identityProvider !== 'anonymous'
        });
        window.dispatchEvent(new CustomEvent('almanion:analytics-identity', {
            detail: window.AlmanionAnalyticsIdentity
        }));
    }

    async function selectIdentity(account) {
        if (account && !account.isAnonymous) {
            const token = await account.getIdTokenResult?.().catch(() => null);
            return { user: account, database: primaryApp.database(), provider: token?.signInProvider || providerFor(account) };
        }
        return getAnonymousIdentity();
    }

    function init() {
        if (primaryAuth) {
            primaryAuth.onAuthStateChanged(async function (account) {
                const generation = ++identityGeneration;
                stopIdentityTracking();
                try {
                    const selection = await selectIdentity(account);
                    if (generation !== identityGeneration) return;
                    startTracking(selection);
                } catch (error) {
                    console.warn('Almanion analytics: authenticated telemetry is unavailable.', error);
                }
            });
            return;
        }
        console.warn('Almanion analytics: Firebase Auth is unavailable; telemetry is disabled.');
    }

    // Ждём загрузки DOM
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
