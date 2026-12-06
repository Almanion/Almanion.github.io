(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root && root.document) {
        root.AlmanionHomeDashboard = api;
        api.init(root);
    }
}(typeof window !== 'undefined' ? window : null, function () {
    'use strict';

    const SETTINGS_KEY = 'homeQuickAccessByUser';
    const MAX_ITEMS = 5;
    const MAX_PHONE_ITEMS = 3;
    const DEFAULT_PUBLIC = ['physics-10', 'matcenter', 'duty-10-1'];
    const CATALOG = [
        { id: 'physics-10', href: 'physics-10.html', title: 'Физика', context: '10 класс', subject: 'physics', icon: 'academic-physics', category: 'grade-10' },
        { id: 'chemistry-10', href: 'chemistry-10.html', title: 'Химия', context: '10 класс', subject: 'chemistry', icon: 'academic-chemistry', category: 'grade-10' },
        { id: 'literature-10', href: 'literature-10.html', title: 'Литература', context: '10 класс', subject: 'literature', icon: 'academic-literature', category: 'grade-10' },
        { id: 'russian-ege', href: 'russian-ege.html', title: 'Русский язык ЕГЭ', pinTitle: 'Русский ЕГЭ', context: '10–11 классы', subject: 'russian', icon: 'academic-russian', category: 'grade-10-11' },
        { id: 'physics-9', href: 'physics.html', title: 'Физика', context: '9 класс', subject: 'physics', icon: 'academic-physics', category: 'grade-9' },
        { id: 'chemistry-9', href: 'chemistry.html', title: 'Химия', context: '9 класс', subject: 'chemistry', icon: 'academic-chemistry', category: 'grade-9' },
        { id: 'math-9', href: 'math.html', title: 'Алгебра', context: '9 класс', subject: 'math', icon: 'academic-algebra', category: 'grade-9' },
        { id: 'geometry-9', href: 'geometry.html', title: 'Геометрия', context: '9 класс', subject: 'geometry', icon: 'academic-geometry', category: 'grade-9' },
        { id: 'physics-exam-9', href: 'physics-exam.html', title: 'Физика: билеты', pinTitle: 'Билеты', context: '9 класс', subject: 'physics-exam', icon: 'academic-physics-exam', category: 'grade-9' },
        { id: 'matcenter', href: 'matcenter.html', title: 'МатЦентр', context: 'Задачи', subject: 'matcenter', icon: 'academic-matcenter', category: 'services' },
        { id: 'likbez', href: 'likbez.html', title: 'Ликбезы', context: '', subject: 'likbez', icon: 'academic-likbez', category: 'services' },
        { id: 'games', href: 'games/', title: 'Игры', context: '', subject: 'games', icon: 'academic-games', category: 'services' },
        { id: 'geography', href: 'geography/', title: 'География', context: 'Страны и столицы', subject: 'geography', icon: 'academic-geography', category: 'services', restricted: true },
        { id: 'contests', href: 'contests.html', title: 'Контесты', context: '', subject: 'contests', icon: 'academic-contests', category: 'services', restricted: true },
        { id: 'english', href: 'english.html', title: 'Английский', context: 'Vocabulary', subject: 'english', icon: 'academic-english', category: 'services', requiresEnglish: true },
        { id: 'duty-10-1', href: 'duty-10-1.html', title: 'Дежурство', context: '10‑1', subject: 'duty', icon: 'academic-duty', category: 'class-10-1' },
        { id: 'tour-10-1', href: 'tour-10-1.html', title: 'Туристический слёт', pinTitle: 'Турслёт', context: 'Архив', subject: 'tour', icon: 'academic-tour', category: 'archive' }
    ];

    let controller = null;

    function surnames(people) {
        return (people || []).map(function (person) {
            const parts = String(person || '').trim().split(/\s+/);
            // Published pairs use “first name + surname”; tolerate full names too.
            return parts.length > 2 && /(?:ович|евич|овна|евна)$/i.test(parts[parts.length - 1])
                ? parts[0] : parts[parts.length - 1];
        }).filter(Boolean).join(', ');
    }

    function schoolDate(date) {
        const parts = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit'
        }).formatToParts(date || new Date());
        const part = type => parts.find(item => item.type === type).value;
        return part('year') + '-' + part('month') + '-' + part('day');
    }

    function weekDuty(duty, entries, date) {
        const current = duty.scheduleState(entries, date).current;
        if (current) return current;
        // On Sunday the caption still belongs to the week that is ending.
        return new Date(date + 'T12:00:00Z').getUTCDay() === 0
            ? duty.scheduleState(entries, duty.addDays(date, -1)).current : null;
    }

    function normalizeSelection(value, allowedIds) {
        if (!Array.isArray(value)) return [];
        const allowed = new Set(allowedIds || CATALOG.map(function (item) { return item.id; }));
        const seen = new Set();
        return value.reduce(function (result, entry) {
            const id = String(entry || '');
            if (id && allowed.has(id) && !seen.has(id) && result.length < MAX_ITEMS) {
                seen.add(id);
                result.push(id);
            }
            return result;
        }, []);
    }

    function availableItems(englishAllowed) {
        return CATALOG.filter(function (item) { return !item.restricted && (!item.requiresEnglish || englishAllowed); });
    }

    function selectionFromSettings(settings, uid, englishAllowed) {
        const allowed = availableItems(englishAllowed).map(function (item) { return item.id; });
        const map = settings && settings[SETTINGS_KEY];
        const stored = uid && map && typeof map === 'object' && !Array.isArray(map) ? map[uid] : null;
        const selected = normalizeSelection(stored, allowed);
        return selected.length ? selected : DEFAULT_PUBLIC.slice();
    }

    function init(win) {
        const doc = win.document;
        doc.querySelectorAll('.grade-panel > .subjects-grid').forEach(function (subjects) {
            const cards = Array.from(subjects.children);
            cards.sort((a, b) => Number(!!b.querySelector('.status-active')) - Number(!!a.querySelector('.status-active')));
            cards.forEach(card => subjects.append(card));
        });
        const grid = doc.getElementById('homeQuickGrid');
        const customize = doc.getElementById('homeQuickCustomize');
        if (!grid || !customize || grid.dataset.dashboardReady === 'true') return;
        grid.dataset.dashboardReady = 'true';

        let user = null;
        let englishAllowed = false;
        let accessGeneration = 0;
        let editorPromise = null;
        let editorStyles = null;
        let renderedSelection = '';
        let dutySchedule = null;
        let dutyRef = null;
        let dutyHandler = null;
        let dutyDate = '';

        function renderDuty() {
            const duty = win.AlmanionDuty;
            if (!duty || !dutySchedule) return;
            dutyDate = schoolDate(new Date());
            const entry = weekDuty(duty, dutySchedule.entries, dutyDate);
            const text = entry ? surnames(entry.people) : 'Нет дежурства';
            doc.querySelectorAll('[data-duty-summary]').forEach(function (element) {
                element.textContent = text;
                element.hidden = false;
                element.title = entry ? entry.people.join(', ') : '';
            });
        }

        function watchDuty() {
            const duty = win.AlmanionDuty;
            const database = win.AlmanionAccount?.database;
            if (!duty || !database || dutyRef) return;
            dutyRef = database.ref(duty.DATA_PATH);
            dutyHandler = function (snapshot) {
                const raw = snapshot.val() || duty.DEFAULT_SCHEDULE;
                const next = duty.normalizeSchedule(raw);
                if (!next.entries.length) return;
                dutySchedule = next;
                try { win.localStorage.setItem(duty.CACHE_KEY, JSON.stringify(raw)); } catch (_) {}
                renderDuty();
            };
            dutyRef.on('value', dutyHandler, function () { renderDuty(); });
        }

        function initDuty() {
            const ready = function () {
                const duty = win.AlmanionDuty;
                if (!duty) return;
                let cached;
                try { cached = JSON.parse(win.localStorage.getItem(duty.CACHE_KEY) || 'null'); } catch (_) {}
                const normalized = duty.normalizeSchedule(cached);
                dutySchedule = normalized.entries.length ? normalized : duty.normalizeSchedule(duty.DEFAULT_SCHEDULE);
                renderDuty();
                watchDuty();
            };
            if (win.AlmanionDuty) ready();
            else {
                const script = doc.createElement('script');
                script.src = 'duty.js?v=20261114-2';
                script.onload = ready;
                doc.head.appendChild(script);
            }
            win.addEventListener('almanion-account-ready', watchDuty);
            doc.addEventListener('visibilitychange', function () { if (!doc.hidden) renderDuty(); });
            win.setInterval(function () {
                if (!doc.hidden && dutyDate !== schoolDate(new Date())) renderDuty();
            }, 60000);
            win.addEventListener('pagehide', function () {
                if (dutyRef) dutyRef.off('value', dutyHandler);
                dutyRef = null;
            });
            win.addEventListener('pageshow', function (event) { if (event.persisted) { renderDuty(); watchDuty(); } });
        }

        function settingsApi() {
            return win.AlmanionSettings && win.AlmanionSettings.ready ? win.AlmanionSettings : null;
        }

        function readSettings() {
            const api = settingsApi();
            return api && typeof api.get === 'function' ? api.get() : (win.siteSettings || {});
        }

        const phoneNav = doc.getElementById('homePhoneNav');
        const contestsLink = doc.querySelector('.home-additional-grid [data-contests-link]');

        function startingSelection() {
            return selectionFromSettings(readSettings(), user?.uid, englishAllowed);
        }

        function visibleItems() {
            const items = availableItems(englishAllowed);
            if (canSeeGeography(user)) items.push(CATALOG.find(item => item.id === 'geography'));
            if (user && contestsLink && !contestsLink.hidden) items.push(CATALOG.find(item => item.id === 'contests'));
            return items;
        }

        function selected(items) {
            const allowed = items.map(item => item.id);
            const recent = win.AlmanionHomeRecents?.read(user?.uid, allowed) || [];
            const selection = normalizeSelection([...recent, ...startingSelection()], allowed);
            return phoneNav && !phoneNav.hidden ? selection.slice(0, MAX_PHONE_ITEMS) : selection;
        }

        function quickCard(item) {
            const card = doc.createElement('a');
            card.href = item.href;
            card.tabIndex = 0;
            card.className = 'subject-card home-quick-card';
            card.dataset.subject = item.subject;
            card.dataset.quickId = item.id;
            card.title = [item.title, item.context].filter(Boolean).join(' · ');
            let title = item.title;
            if (item.pinTitle) {
                card.setAttribute('aria-label', card.title);
                title = '<span class="home-full-title">' + item.title + '</span><span class="home-pin-title">' + item.pinTitle + '</span>';
            }
            const context = item.id === 'duty-10-1'
                ? '<span class="home-quick-context home-duty-summary" data-duty-summary hidden></span>'
                : item.context ? '<span class="home-quick-context">' + item.context + '</span>' : '';
            card.innerHTML = '<div class="card-header"><div class="subject-icon">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="#' + item.icon + '"/></svg>' +
                '</div></div><div class="card-body"><div class="home-quick-copy"><h2>' + title +
                '</h2>' + context +
                '</div><svg class="home-quick-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></div>';
            return card;
        }

        function canSeeGeography(account) {
            return !!(account?.uid && String(account.email || '').trim().toLowerCase() === 'dmb23930@gmail.com');
        }

        function renderGeographyLink(account) {
            const card = doc.getElementById('homeAdditionalGeography');
            if (!card) return;
            const allowed = canSeeGeography(account);
            card.hidden = !allowed;
            if (allowed) card.href = 'geography/';
            else card.removeAttribute('href');
        }

        function render() {
            const available = visibleItems();
            const byId = new Map(available.map(item => [item.id, item]));
            const ids = selected(available);
            const selectionKey = ids.join(',');
            if (renderedSelection !== selectionKey) {
                const previous = new Map(Array.from(grid.children, card => [card.dataset.quickId, card]));
                const focused = grid.contains(doc.activeElement) ? doc.activeElement.dataset.quickId : null;
                const items = ids.map(id => byId.get(id));
                items.forEach((item, index) => {
                    const card = previous.get(item.id) || quickCard(item);
                    const sharedIcon = items.some(other => other !== item && other.icon === item.icon);
                    const grade = card.querySelector('.home-quick-grade');
                    if (sharedIcon && !grade) {
                        const badge = doc.createElement('span');
                        badge.className = 'home-quick-grade';
                        badge.setAttribute('aria-hidden', 'true');
                        badge.textContent = item.context.split(' ')[0];
                        card.appendChild(badge);
                    } else if (!sharedIcon) grade?.remove();
                    if (grid.children[index] !== card) grid.insertBefore(card, grid.children[index] || null);
                });
                while (grid.childElementCount > ids.length) grid.lastElementChild.remove();
                if (focused && !grid.contains(doc.activeElement)) {
                    const nextFocus = Array.from(grid.children).find(card => card.dataset.quickId === focused);
                    (nextFocus || grid.firstElementChild)?.focus({ preventScroll: true });
                }
                renderedSelection = selectionKey;
            }
            grid.dataset.count = String(grid.childElementCount);
            renderDuty();
            renderGeographyLink(user);
            const englishCard = doc.getElementById('homeAdditionalEnglish');
            if (englishCard) {
                englishCard.hidden = !englishAllowed;
                if (englishAllowed) englishCard.href = byId.get('english').href;
                else englishCard.removeAttribute('href');
            }
        }

        function setAccount(account) {
            user = account || null;
            englishAllowed = false;
            customize.hidden = !user;
            if (!user && win.AlmanionHomeQuickEditor) win.AlmanionHomeQuickEditor.close();
            render();
            const generation = ++accessGeneration;
            const accountApi = win.AlmanionAccount;
            if (!user || !accountApi || typeof accountApi.hasEnglishAccess !== 'function') return;
            Promise.resolve(accountApi.hasEnglishAccess(user)).then(function (allowed) {
                if (generation !== accessGeneration || !user || user.uid !== account.uid) return;
                englishAllowed = allowed === true;
                render();
            }).catch(function () {
                if (generation !== accessGeneration) return;
                render();
            });
        }

        function saveSelection(ids) {
            const api = settingsApi();
            if (!user || !api || typeof api.update !== 'function') return false;
            const settings = api.get();
            const oldMap = settings[SETTINGS_KEY];
            const map = oldMap && typeof oldMap === 'object' && !Array.isArray(oldMap) ? { ...oldMap } : {};
            map[user.uid] = normalizeSelection(ids, availableItems(englishAllowed).map(function (item) { return item.id; }));
            if (!map[user.uid].length) return false;
            api.update({ [SETTINGS_KEY]: map }, { apply: false });
            render();
            return true;
        }

        function loadEditor() {
            if (win.AlmanionHomeQuickEditor) return Promise.resolve(win.AlmanionHomeQuickEditor);
            if (editorPromise) return editorPromise;
            editorPromise = new Promise(function (resolve, reject) {
                const script = doc.createElement('script');
                script.src = 'home-quick-editor.js?v=20261206-3';
                script.onload = function () { resolve(win.AlmanionHomeQuickEditor); };
                script.onerror = function () { editorPromise = null; reject(new Error('Quick access editor failed to load')); };
                doc.head.appendChild(script);
            });
            return editorPromise;
        }

        function loadEditorStyles() {
            if (doc.getElementById('homeQuickEditorStyle')) return Promise.resolve();
            if (!editorStyles) editorStyles = new Promise((resolve, reject) => {
                const link = doc.createElement('link');
                link.rel = 'stylesheet';
                link.href = 'styles/home-quick-editor.css?v=20261204-2';
                link.onload = resolve;
                link.onerror = () => { link.remove(); editorStyles = null; reject(new Error('Quick access styles failed to load')); };
                doc.head.append(link);
            });
            return editorStyles;
        }

        customize.addEventListener('click', function () {
            if (!user) return;
            loadEditor().then(async editor => {
                await loadEditorStyles();
                if (editor && user && customize.getClientRects().length) editor.open(customize);
            }).catch(function () {
                if (win.AlmanionToast) win.AlmanionToast.show('Не удалось открыть настройку. Обновите страницу.', { type: 'error' });
            });
        });
        win.addEventListener('almanion-account-ready', function (event) { setAccount(event && event.detail && event.detail.user); });
        win.addEventListener('storage', event => {
            if (win.AlmanionHomeRecents?.isVisitKey(event.key)) render();
        });
        const visibilityObserver = new MutationObserver(render);
        for (const element of [phoneNav, contestsLink]) {
            if (element) visibilityObserver.observe(element, { attributes: true, attributeFilter: ['hidden'] });
        }
        win.addEventListener('almanion-settings-changed', render);
        win.addEventListener('almanion-settings-applied', render);
        win.addEventListener('pagehide', function () { renderGeographyLink(null); });
        win.addEventListener('pageshow', function (event) {
            if (event.persisted) {
                const api = win.AlmanionAccount;
                setAccount(api && api.getUser ? api.getUser() : null);
            } else render();
        });

        controller = {
            getState: function () { return { user: user, englishAllowed: englishAllowed, selection: selected(visibleItems()), startingSelection: startingSelection() }; },
            getAvailableItems: function () { return availableItems(englishAllowed).slice(); },
            saveSelection: saveSelection
        };
        const accountApi = win.AlmanionAccount;
        setAccount(accountApi && accountApi.getUser ? accountApi.getUser() : null);
        initDuty();
    }

    return {
        init: init,
        catalog: CATALOG.slice(),
        maxItems: MAX_ITEMS,
        surnames: surnames,
        schoolDate: schoolDate,
        weekDuty: weekDuty,
        normalizeSelection: normalizeSelection,
        selectionFromSettings: selectionFromSettings,
        getState: function () { return controller && controller.getState(); },
        getAvailableItems: function () { return controller ? controller.getAvailableItems() : []; },
        saveSelection: function (ids) { return !!(controller && controller.saveSelection(ids)); }
    };
}));
