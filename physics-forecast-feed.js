(function () {
    'use strict';
    const M = window.PhysicsForecast, ledger = window.ForecastLedger;
    const { pointAt, stepPath } = window.ForecastSeries;
    const $ = id => document.getElementById(id);
    const shortDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'Europe/Moscow' });
    const plural = new Intl.PluralRules('ru');
    const people = { one: 'участник', few: 'участника', many: 'участников' };
    const batch = 24;

    // The title, date and outcomes belong to the immutable opening record.
    // Index them only when someone actually searches, without rescanning the tape.
    const searchIndex = new WeakMap();
    const normalize = value => value.toLocaleLowerCase('ru').replaceAll('ё', 'е').trim();
    const searchTerms = query => normalize(query).split(/\s+/u).filter(Boolean);
    function matchedOutcomes(m, query) {
        const title = normalize(m.question);
        const terms = searchTerms(query).filter(word => !title.includes(word));
        return Object.values(m.answers).filter(label => terms.some(word => normalize(label).includes(word)));
    }
    function matcher(query) {
        const words = searchTerms(query);
        if (!words.length) return () => true;
        return m => {
            if (!searchIndex.has(m)) {
                const date = m.date.split('-').reverse().join('.');
                const topic = M.TOPICS[m.category || ledger.topic(m.question)];
                searchIndex.set(m, normalize([m.question, ...Object.values(m.answers), topic, ledger.date(m.date), date, m.date].join(' ')));
            }
            const value = searchIndex.get(m);
            return words.every(word => value.includes(word));
        };
    }

    function movement(m, at) {
        const end = m.closedAt ?? Math.min(m.endAt, Math.max(at, m.openedAt));
        const start = Math.max(end - M.DAY, m.openedAt);
        return m.sides.map(side => {
            const line = m.series[side], first = start === m.openedAt ? 0 : pointAt(line, start);
            const p = line.at(-1).p;
            return { side, line, first, start, end, p, delta: p - line[first].p };
        });
    }

    function spark({ line, first, start, end }) {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        const path = document.createElementNS(svg.namespaceURI, 'path');
        svg.setAttribute('viewBox', '0 0 64 24');
        svg.setAttribute('aria-hidden', 'true');
        let low = line[first].p, high = low;
        for (let i = first + 1; i < line.length; i++) {
            low = Math.min(low, line[i].p);
            high = Math.max(high, line[i].p);
        }
        // Keep small moves proportionate; a flat assessment is a flat line.
        const center = (low + high) / 2;
        const x = t => end === start ? 0 : 2 + 60 * (t - start) / (end - start);
        const y = p => 12 - (p - center) * 18 / Math.max(12, high - low);
        path.setAttribute('d', stepPath(line, first, line.length - 1, x, y, start, end, 60) + 'H62');
        svg.append(path);
        if (high === low) svg.classList.add('is-flat');
        return svg;
    }

    function summary(m, at, uid) {
        const phase = M.status(m, at);
        const active = phase === 'open' || phase === 'lock';
        const pos = M.position(m, uid);
        const qty = active ? m.sides.reduce((sum, side) => sum + pos[side], 0) : 0;
        const orders = phase === 'open' ? m.orders.filter(o => o.actor === uid).length : 0;
        // A position is created on the first execution, even if later sold in full.
        const { participants, label } = window.ForecastAnalytics.activity(m);
        const lines = movement(m, at);
        const change = Math.max(...lines.map(row => Math.abs(row.delta)));
        return { m, active, phase, qty, orders, participants, label, lines, change, category: m.category || ledger.topic(m.question) };
    }

    function compare(sort, a, b) {
        const group = row => row.phase === 'open' ? 0 : row.phase === 'lock' ? 1 : 2;
        const rank = group(a) - group(b);
        if (rank) return rank;
        if (sort === 'popular') return b.participants - a.participants || b.m.trades.length - a.m.trades.length;
        if (sort === 'change') return b.change - a.change;
        if (sort === 'recent') return (b.m.resolution?.at ?? b.m.openedAt) - (a.m.resolution?.at ?? a.m.openedAt);
        // Input is already ordered by deadline, with the most recent results first.
        return 0;
    }

    window.createForecastFeed = function ({ node, shares, percentFmt, now, navigate, hasDraft }) {
        const feed = $('eventFeed'), cards = $('feedCards'), favorite = $('favoriteEvent');
        const category = $('feedCategory'), sort = $('feedSort');
        const searchBox = $('feedSearchBox'), search = $('feedSearch'), searchToggle = $('feedSearchToggle');
        const clearSearch = $('feedSearchClear'), matches = $('feedMatches');
        let emptyAction = '', resetTopic = false;
        const filters = $('feedFilterToggle'), clear = $('feedClearFilters');
        const tabs = [...feed.querySelectorAll('button[data-view]')];
        ledger.fillTopics(category);
        let view = '', rows = [], limit = batch, saved = new Set(), storageKey = '', volatile = false;
        let activeSort = 'popular', archiveSort = 'recent';
        let current;
        let rendered = new Map();
        filters.addEventListener('click', () => {
            filters.setAttribute('aria-expanded', String(filters.getAttribute('aria-expanded') !== 'true'));
        });
        clear.addEventListener('click', () => {
            category.value = 'all';
            if (view === 'finished') archiveSort = 'recent';
            else activeSort = 'popular';
            setView(view);
            draw();
            filters.focus();
        });

        function showSearch(open) {
            searchBox.hidden = !open;
            searchToggle.setAttribute('aria-expanded', String(open));
            if (!open) search.value = '';
        }
        function changeQuery() {
            limit = batch;
            draw();
        }
        function clearQuery() {
            search.value = '';
            changeQuery();
            search.focus();
        }
        searchToggle.addEventListener('click', () => {
            const opening = searchBox.hidden;
            showSearch(opening);
            if (opening) search.focus();
            else changeQuery();
        });
        clearSearch.addEventListener('click', clearQuery);
        search.addEventListener('input', changeQuery);
        search.addEventListener('keydown', event => {
            if (event.isComposing) return;
            if (event.key === 'Escape') {
                event.preventDefault();
                if (search.value) clearQuery();
                else { showSearch(false); searchToggle.focus(); }
            } else if (event.key === 'Enter') {
                event.preventDefault();
                const link = cards.querySelector('a');
                if (cards.childElementCount === 1) link.click();
                else (link || $('feedReset')).focus();
            }
        });

        function readSaved() {
            try {
                const list = JSON.parse(localStorage.getItem(storageKey) || '[]');
                return new Set(Array.isArray(list) ? list.filter(id => typeof id === 'string') : []);
            } catch { return new Set(); }
        }

        function star(button, m) {
            const pressed = saved.has(m.id);
            button.setAttribute('aria-pressed', String(pressed));
            button.title = (pressed ? 'Убрать из избранного' : 'В избранное') + (button === favorite ? '' : ' · ' + m.question);
            button.setAttribute('aria-label', button.title);
        }

        function toggle(m) {
            if (!m || !storageKey) return;
            if (!volatile) saved = readSaved();
            if (saved.has(m.id)) saved.delete(m.id);
            else saved.add(m.id);
            try { localStorage.setItem(storageKey, JSON.stringify([...saved])); }
            catch { volatile = true; }
            window.dispatchEvent(new CustomEvent('forecast-preferences',{detail:storageKey.split(':').at(-1)}));
            if (current) star(favorite, current);
            else draw();
        }

        window.addEventListener('storage', event => {
            if (!storageKey || (event.key !== storageKey && event.key !== null)) return;
            saved = readSaved();
            if (current) star(favorite, current);
            else if (!feed.hidden) draw();
        });
        favorite.addEventListener('click', () => toggle(current));

        function card(row, today) {
            const { m, phase, active, category, lines, participants, qty, orders } = row;
            const li = $('feedCard').content.firstElementChild.cloneNode(true);
            li.dataset.event = m.id;
            li.dataset.phase = phase;
            li.dataset.topic = category;
            li.querySelector('.forecast-category').textContent = M.TOPICS[category];
            const time = li.querySelector('time'), link = li.querySelector('a');
            // Midnight is the end of the event's Moscow day, not the next day's forecast.
            const midnight = m.endAt === m.eventEnd;
            const on = midnight ? m.endAt - 1 : m.endAt;
            const deadline = M.dayKey(on) === today ? 'До ' : shortDate.format(on) + ' · ' + (midnight ? 'до ' : '');
            time.textContent = phase === 'open' ? deadline + (midnight ? 'полуночи' : ledger.time.format(m.endAt)) + ' мск'
                : phase === 'lock' ? 'Ждём итог' : (phase === 'void' ? 'Отменён' : 'Итог') + ' · ' + shortDate.format(m.resolution.at);
            time.dateTime = new Date(m.resolution?.at ?? m.closedAt ?? m.endAt).toISOString();
            link.href = ledger.eventUrl(location.href, m.id).href;
            link.textContent = m.question;
            star(li.querySelector('button'), m);
            const list = li.querySelector('.forecast-card-outcomes');
            list.setAttribute('aria-label', phase === 'open' ? 'Оценка рынка за последние 24 часа' : 'Оценка рынка за 24 часа перед закрытием');
            for (const line of lines) {
                const { side, p, delta } = line;
                const outcome = node('li');
                outcome.style.setProperty('--outcome', 'var(--' + side + ')');
                const name = node('span', m.answers[side], 'forecast-card-label');
                if (phase === side) {
                    outcome.classList.add('is-winner');
                    name.prepend(node('strong', 'Итог · '));
                }
                const value = node('strong', percentFmt.format(p) + '%', 'forecast-card-probability');
                if (Math.abs(delta) >= .05) {
                    const change = node('small', (delta > 0 ? '+' : '−') + percentFmt.format(Math.abs(delta)) + ' п.п.');
                    change.className = delta > 0 ? 'is-up' : 'is-down';
                    value.append(change);
                }
                outcome.append(name, spark(line), value);
                list.append(outcome);
            }
            li.querySelector('.forecast-people span').textContent = participants + ' ' + people[plural.select(participants)];
            li.querySelector('.forecast-people').title = 'Участники, совершившие хотя бы одну сделку';
            if (active && participants && row.label) li.querySelector('.forecast-sample').textContent = row.label;
            const exposure = li.querySelector('.forecast-exposure');
            if (qty || orders || row.draft) {
                exposure.textContent = [qty && 'У тебя ' + shares(qty), orders && 'Заявки · ' + orders, row.draft && 'Черновик'].filter(Boolean).join(' · ');
            }
            else if (active && !participants) exposure.textContent = 'До первой сделки';
            else if (row.change >= .05) exposure.textContent = phase === 'open' ? 'За 24 ч' : 'За 24 ч до закрытия';
            exposure.classList.toggle('is-mine', !!(qty || orders || row.draft));
            return li;
        }

        function emptyState(found, inView) {
            const filtered = category.value !== 'all';
            emptyAction = ''; resetTopic = false;
            if (search.value.trim()) {
                const inTopic = found.find(row => !filtered || category.value === row.category);
                const other = inTopic || found[0];
                const widen = filtered && found.some(inView);
                resetTopic = !inTopic && !!other;
                emptyAction = widen ? 'topic' : other ? (other.active ? 'active' : 'finished') : 'clear';
                $('feedEmptyTitle').textContent = 'Совпадений в списке нет';
                $('feedEmptyHint').textContent = widen ? 'Есть совпадения в других темах.'
                    : resetTopic ? (other.active ? 'Есть текущие события в другой теме.' : 'Есть итоги в другой теме.')
                    : other ? (other.active ? 'Есть совпадения среди текущих событий.' : 'Есть совпадения среди завершённых событий.')
                    : 'Проверь написание или введи часть вопроса, исхода или даты.';
                $('feedReset').textContent = widen ? 'Искать во всех темах' : other ? (other.active ? 'Все события' : 'Посмотреть итоги') : 'Очистить поиск';
                return;
            }
            const archive = view === 'active' && !filtered && rows.some(row => !row.active);
            const [title, hint] = filtered
                ? ['В этой теме событий нет', 'Выбери другую тему или посмотри все.']
                : view === 'mine' ? ['Пока нет своих прогнозов', 'Здесь появятся события с долями, открытыми заявками или черновиками сделок.']
                : view === 'saved' ? ['Избранное пока пусто', 'Нажми на звезду рядом с вопросом, чтобы сохранить событие.']
                : view === 'finished' ? ['Завершённых прогнозов пока нет', 'После объявления результата или отмены событие появится здесь.']
                : ['Открытых прогнозов пока нет', 'Можно посмотреть итоги прошлых событий.'];
            $('feedEmptyTitle').textContent = title;
            $('feedEmptyHint').textContent = hint;
            $('feedReset').textContent = filtered ? 'Все темы' : archive ? 'Посмотреть итоги' : 'Все события';
        }

        function renderCards(visible) {
            const today = M.dayKey(now());
            const next = new Map();
            // Journal updates are frequent. Reuse unchanged links and focused controls.
            for (const [i, row] of visible.entries()) {
                const { m, phase, participants, qty, orders, lines } = row;
                const key = JSON.stringify([phase, participants, row.label, qty, orders, row.draft, m.endAt, today, saved.has(m.id),
                    lines.map(({ line, first, end, p, delta }) => [line.length, first, Math.floor(end / 60000), p, delta])]);
                const previous = rendered.get(m.id);
                const item = previous?.key === key ? previous : { key, element: card(row, today) };
                // A new price should not detach every following card from the document.
                if (previous && item !== previous) previous.element.replaceWith(item.element);
                next.set(m.id, item);
                if (cards.children[i] !== item.element) cards.insertBefore(item.element, cards.children[i] || null);
            }
            while (cards.childElementCount > next.size) cards.lastElementChild.remove();
            rendered = next;
        }

        function draw(revealId) {
            const applied = [];
            if (category.value !== 'all') applied.push(category.selectedOptions[0].textContent);
            if (sort.value !== (view === 'finished' ? 'recent' : 'popular')) applied.push(sort.selectedOptions[0].textContent);
            clear.hidden = !applied.length;
            clear.textContent = applied.join(' · ') + '  ×';
            clear.setAttribute('aria-label', 'Сбросить фильтры и сортировку. ' + applied.join(', '));
            const match = matcher(search.value);
            const found = search.value.trim() ? rows.filter(row => match(row.m)) : rows;
            const inView = row => {
                if (view === 'saved') return saved.has(row.m.id);
                if (view === 'mine') return row.qty || row.orders || row.draft;
                return view === 'finished' ? !row.active : row.active;
            };
            const visible = found.filter(row => (category.value === 'all' || category.value === row.category) && inView(row))
                .sort((a, b) => compare(sort.value, a, b));
            clearSearch.hidden = !search.value;
            matches.textContent = search.value.trim() ? String(visible.length) : '';
            if (revealId) {
                const index = visible.findIndex(row => row.m.id === revealId);
                if (index >= limit) limit = batch * (1 + Math.floor(index / batch));
            }
            const focus = document.activeElement, focusedCard = focus?.closest('#feedCards > li');
            const index = focusedCard ? [...cards.children].indexOf(focusedCard) : -1;
            renderCards(visible.slice(0, limit));
            $('feedEmpty').hidden = !!visible.length;
            if (!visible.length) emptyState(found, inView);
            $('feedMore').hidden = visible.length <= limit;
            const status = 'Событий в списке · ' + visible.length;
            if ($('feedStatus').textContent !== status) $('feedStatus').textContent = status;
            const hint = $('feedHint');
            hint.textContent = volatile ? 'Браузер запретил сохранение. Избранное доступно до перезагрузки.'
                : view === 'saved' ? 'Избранное сохраняется для твоего аккаунта в этом браузере.'
                : sort.value === 'change' ? 'Сначала события с самым большим изменением оценки одного из исходов за 24 часа.' : '';
            hint.hidden = !hint.textContent;
            if (focusedCard && document.activeElement !== focus) {
                const match = rendered.get(focusedCard.dataset.event)?.element || cards.children[Math.min(index, cards.childElementCount - 1)];
                (match?.querySelector(focus.matches('a') ? 'a' : 'button') || $('feedReset')).focus({ preventScroll: true });
            }
        }

        function setView(next) {
            view = next;
            for (const button of tabs) button.setAttribute('aria-pressed', String(button.dataset.view === view));
            const finished = view === 'finished';
            sort.querySelector('[value="closing"]').disabled = finished;
            sort.value = finished ? archiveSort : activeSort;
            limit = batch;
        }

        for (const button of tabs) button.addEventListener('click', () => {
            setView(button.dataset.view);
            draw();
        });
        category.addEventListener('change', () => { limit = batch; draw(); });
        sort.addEventListener('change', () => {
            if (view === 'finished') archiveSort = sort.value;
            else activeSort = sort.value;
            limit = batch;
            draw();
        });
        $('feedReset').addEventListener('click', () => {
            if (emptyAction === 'clear') { clearQuery(); return; }
            if (emptyAction === 'active' || emptyAction === 'finished') {
                if (resetTopic) category.value = 'all';
                setView(emptyAction);
            }
            else if (category.value !== 'all') category.value = 'all';
            else setView(view === 'active' ? 'finished' : 'active');
            draw();
            tabs.find(tab => tab.dataset.view === view).focus();
        });
        $('feedMore').addEventListener('click', () => {
            const next = limit;
            limit += batch;
            draw();
            cards.children[next]?.querySelector('a').focus({ preventScroll: true });
        });
        cards.addEventListener('click', e => {
            const button = e.target.closest('button, a');
            if (!button) return;
            const id = button.closest('[data-event]').dataset.event;
            if (button.matches('button')) {
                // Safari does not focus a button when it was tapped. Keep the
                // same focus destination when the card is replaced or removed.
                button.focus({ preventScroll: true });
                toggle(rows.find(row => row.m.id === id)?.m);
            }
            else if (!(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button)) {
                e.preventDefault();
                navigate(id);
            }
        });

        function update(markets, at, uid, market, showFeed) {
            if (!storageKey) {
                storageKey = 'almanion:forecast:favorites:v1:' + uid;
                saved = readSaved();
            }
            current = market;
            favorite.hidden = !market;
            if (market) star(favorite, market);
            searchToggle.hidden = feed.hidden = !showFeed;
            if (!showFeed) return;
            if (history.state?.forecastSelection !== '') {
                history.replaceState({ ...history.state, forecastSelection: '' }, '');
            }
            rows = markets.map(m => ({ ...summary(m, at, uid), draft:hasDraft(m.id) }));
            if (!view) setView(rows.some(row => row.active) ? 'active' : 'finished');
            draw();
        }

        // Keep only navigation information on the history entry. Recompute the
        // list from the current journal (rank, holdings and availability can change).
        function capture(id) {
            const card = rendered.get(id)?.element;
            return {
                owner: storageKey, view, activeSort, archiveSort, category: category.value, limit,
                query: search.value, searching: !searchBox.hidden,
                expanded: filters.getAttribute('aria-expanded') === 'true',
                id, index: card ? [...cards.children].indexOf(card) : -1,
                top: card?.getBoundingClientRect().top, scroll: scrollY
            };
        }

        // Browsers can freeze history.state before pagehide. Hand off this entry
        // through tab storage once, without putting search terms into the URL.
        const resumeKey = 'almanion:forecast:feed:v1:' + location.pathname;
        try {
            const raw = sessionStorage.getItem(resumeKey);
            sessionStorage.removeItem(resumeKey);
            const navigation = performance.getEntriesByType?.('navigation')[0];
            if (raw && history.state?.forecastSelection === '' && (!navigation || navigation.type === 'reload')) {
                const forecastFeed = JSON.parse(raw);
                if (forecastFeed?.resume && !new URLSearchParams(location.search).has('event')) {
                    history.scrollRestoration = 'manual';
                    history.replaceState({ ...history.state, forecastSelection: '', forecastFeed }, '');
                }
            }
        } catch { /* Reload with the existing history entry if storage is blocked. */ }
        function remember() {
            if (feed.hidden || !storageKey || !view) {
                try { sessionStorage.removeItem(resumeKey); } catch { /* Storage is optional. */ }
                return;
            }
            const edge = $('portfolio').getBoundingClientRect().bottom;
            const anchor = scrollY > 0 && !location.hash ? [...cards.children].find(card => {
                const rect = card.getBoundingClientRect();
                return rect.bottom > edge + 30 && rect.top < innerHeight;
            }) : null;
            const forecastFeed = { ...capture(anchor?.dataset.event), resume: true };
            try { sessionStorage.setItem(resumeKey, JSON.stringify(forecastFeed)); }
            catch { /* Navigation back to an event still works through history.state. */ }
        }
        window.addEventListener('pagehide', remember);
        document.addEventListener('visibilitychange', () => { if (document.hidden) remember(); });

        function restore(state) {
            if (state?.owner !== storageKey || !tabs.some(tab => tab.dataset.view === state.view)) return;
            const valid = (field, value) => [...field.options].some(option => option.value === value);
            activeSort = valid(sort, state.activeSort) ? state.activeSort : 'popular';
            archiveSort = valid(sort, state.archiveSort) && state.archiveSort !== 'closing' ? state.archiveSort : 'recent';
            category.value = valid(category, state.category) ? state.category : 'all';
            filters.setAttribute('aria-expanded', String(!!state.expanded));
            showSearch(state.searching === true);
            if (!searchBox.hidden && typeof state.query === 'string') search.value = state.query.slice(0, search.maxLength);
            setView(state.view);
            if (Number.isSafeInteger(state.limit)) limit = Math.max(batch, Math.min(state.limit, rows.length));
            draw(state.id);
            if (location.hash) return;

            const original = rendered.get(state.id)?.element;
            const card = original || cards.children[Math.min(state.index, cards.childElementCount - 1)];
            const link = card?.querySelector('a');
            if (!state.resume) (link || (!cards.childElementCount ? $('feedReset') : $('lessonQuestion'))).focus({ preventScroll: true });
            let top = state.scroll || 0;
            if (card && Number.isFinite(state.top)) top = scrollY + card.getBoundingClientRect().top - state.top;
            window.scrollTo({ top, behavior: 'instant' });
            if (!link || state.resume) return;
            const rect = link.getBoundingClientRect();
            if (rect.top < $('portfolio').getBoundingClientRect().bottom || rect.bottom > innerHeight) {
                link.scrollIntoView({ block: 'center', behavior: 'instant' });
            }
            if (original && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
                original.animate([{ borderColor:'var(--signal)' }, { borderColor:'var(--rule)' }], { duration: 1400 });
            }
        }

        function reset() {
            storageKey = view = '';
            current = null;
            rows = [];
            saved.clear();
            volatile = false;
            activeSort = 'popular'; archiveSort = 'recent'; category.value = 'all';
            filters.setAttribute('aria-expanded', 'false');
            rendered.clear();
            cards.replaceChildren();
            showSearch(false);
            searchToggle.hidden = clearSearch.hidden = true;
            matches.textContent = $('feedStatus').textContent = '';
            favorite.hidden = feed.hidden = true;
            favorite.removeAttribute('title');
            favorite.setAttribute('aria-label', 'В избранное');
            favorite.setAttribute('aria-pressed', 'false');
        }

        return { update, capture, restore, reset, matcher, matchedOutcomes };
    };
}());
