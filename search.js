// Поиск по конспектам Almanion: один результат на тему, с ранжированием
// по заголовкам и возможностью перейти на другую страницу.
(function () {
    'use strict';

    const { plainText, mathParts, formulaKey, formulaRows, writtenFormulas, formulaQuery, formulaScore, loadMath } = window.AlmanionSearchText;
    const { blockKind, blockSelector, wordQuery, matchedWords, bestBlock } = window.AlmanionSearchText;
    const FALLBACK_INDEX_VERSION = '2026-10-02';
    const CACHE_KEY = 'almanion_search_prebuilt_v5';
    const PAGES = [
        { path: 'physics.html', label: 'Физика' },
        { path: 'chemistry.html', label: 'Химия' },
        { path: 'math.html', label: 'Алгебра' },
        { path: 'geometry.html', label: 'Геометрия' },
        { path: 'geometry-formulas.html', label: 'Формулы по геометрии' },
        { path: 'likbez.html', label: 'Ликбезы' },
        { path: 'physics-exam.html', label: 'Билеты по физике' },
        { path: 'physics-8.html', label: 'Физика · 8 класс' },
        { path: 'physics-10.html', label: 'Физика · 10 класс' },
        { path: 'chemistry-10.html', label: 'Химия · 10 класс' },
        { path: 'literature-10.html', label: 'Литература · 10 класс' },
        { path: 'russian-ege.html', label: 'Русский язык ЕГЭ' }
    ];
    const state = {
        input: null,
        panel: null,
        list: null,
        count: null,
        scope: 'page',
        request: 0,
        index: [],
        indexPromise: null,
        results: [],
        matches: [],
        selected: -1,
        query: '',
        debounce: 0,
        initialized: false
    };
    let localCache = new WeakMap();
    const formulaCache = new WeakMap();
    const blockCache = new WeakMap();
    let restoredEntry = false;
    let searchMeasurement = null;
    // Measure a settled results list or an explicit selection, never keystrokes,
    // an automatic focus refresh, pagination or history restoration.
    function measureResults(request, formula, outcome) {
        const key = 'search_' + state.scope + '_' + (formula ? 'formula' : 'text') + '_';
        let reported = false;
        searchMeasurement = opened => {
            if (request !== state.request || !window.AlmanionCount) return;
            if (!reported) window.AlmanionCount(key + outcome);
            reported = true;
            if (opened && outcome === 'hit') window.AlmanionCount(key + 'open');
        };
        window.setTimeout(searchMeasurement, 1100);
    }
    const home = document.body.classList.contains('home-page');
    const currentPath = pagePath(location.href);

    function normalize(value) {
        return String(value || '')
            .normalize('NFKC')
            .toLocaleLowerCase('ru-RU')
            .replace(/ё/g, 'е')
            .replace(/[‐‑‒–—−]/g, '-')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function pagePath(value) {
        try {
            const pathname = new URL(value, location.href).pathname;
            return pathname.split('/').pop() || 'index.html';
        } catch (_) {
            return String(value || '').split('/').pop();
        }
    }

    function textFromNode(node) {
        const clone = node.cloneNode(true);
        clone.querySelectorAll('.katex, mjx-container').forEach(math => {
            const tex = math.querySelector('annotation[encoding="application/x-tex"]')?.textContent;
            if (tex) {
                const display = math.closest('.katex-display') || math.getAttribute('display') === 'true';
                math.replaceWith(document.createTextNode(display ? '\\[' + tex + '\\]' : '\\(' + tex + '\\)'));
            }
        });
        clone.querySelectorAll([
            'script', 'style', '.bookmark-btn', '.copy-block-btn', '.formula-copy-btn',
            'button', '[data-print-exclude]', '.toggle-derivation', '.toggle-proof', '.katex-html', '.MathJax_Preview'
        ].join(',')).forEach(item => item.remove());
        clone.querySelectorAll('p, div, li, h1, h2, h3, h4, td, th, br, figcaption, summary, svg text, svg title, svg desc').forEach(block => {
            block.before(' ');
            block.after(' ');
        });
        const compact = el => el.textContent.replace(/\s+/g, ' ').trim();
        const source = compact(clone);
        const blocks = [];
        let start = 0;
        for (const element of clone.querySelectorAll(blockSelector)) {
            const text = compact(element);
            if (!text) continue;
            // Advance past the start only: a proof can be nested in a theorem.
            const position = source.indexOf(text, start);
            if (position < 0) continue;
            blocks.push([position, position + text.length, blockKind(element.classList)]);
            start = position + 1;
        }
        return { source, blocks };
    }

    function entriesFromDocument(doc, page) {
        let nodes = Array.from(doc.querySelectorAll('.topic[id], .accent-word-card[id]'))
            .filter(node => !node.matches('.topic') || !node.querySelector('.accent-word-card'));
        if (!nodes.length) nodes = doc.matches?.('.content-section[id]') ? [doc] : Array.from(doc.querySelectorAll('.content-section[id]'));

        return nodes.map((node, order) => {
            const heading = node.matches('.accent-word-card')
                ? node.querySelector('.accent-word')
                : node.querySelector('.topic-title, .part-title, h1, h2, h3');
            const title = plainText(heading?.textContent) || `Раздел ${order + 1}`;
            const { source, blocks } = textFromNode(node);
            const text = plainText(source);
            return {
                page: page.path,
                subject: page.label,
                id: node.id,
                title,
                text, source, blocks,
                normalizedTitle: normalize(title),
                normalizedText: normalize(text)
            };
        }).filter(entry => entry.id && entry.text);
    }

    function readCache() {
        try {
            const parsed = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
            if (Array.isArray(parsed)) return parsed;
            return parsed && Array.isArray(parsed.entries) ? parsed.entries : null;
        } catch (_) {
            return null;
        }
    }

    function writeCache(entries, version) {
        try {
            sessionStorage.setItem(CACHE_KEY, JSON.stringify({
                schemaVersion: 1,
                version: String(version || FALLBACK_INDEX_VERSION),
                entries
            }));
        } catch (_) {}
    }

    function normalizeIndexEntry(entry) {
        const title = plainText(entry?.title);
        const source = String(entry?.source || entry?.text || '');
        const text = plainText(source);
        return {
            page: pagePath(entry?.page),
            subject: String(entry?.subject || ''),
            source,
            blocks: Array.isArray(entry?.blocks) ? entry.blocks : [],
            id: String(entry?.id || ''),
            title,
            text,
            normalizedTitle: normalize(title),
            normalizedText: normalize(text)
        };
    }

    async function loadBuiltIndex() {
        const url = location.protocol === 'file:' ? 'https://almanion.github.io/search-index.json' : new URL('search-index.json', location.href);
        const response = await fetch(url, {
            credentials: 'omit'
        });
        if (!response.ok) throw new Error(`Search index HTTP ${response.status}`);
        const document = await response.json();
        if (document?.schemaVersion !== 1 || !Array.isArray(document.entries)) {
            throw new Error('Unsupported search index');
        }
        const entries = document.entries.map(normalizeIndexEntry)
            .filter(entry => entry.page && entry.id && entry.title && entry.text);
        if (!entries.length) throw new Error('Search index is empty');
        const cache = () => writeCache(document.entries, document.version);
        if (window.requestIdleCallback) window.requestIdleCallback(cache);
        else setTimeout(cache, 0);
        return entries;
    }

    async function loadPage(page) {
        const current = pagePath(location.pathname);
        if (current === page.path) return entriesFromDocument(document, page);

        const response = await fetch(new URL(page.path, location.href), { credentials: 'same-origin' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const html = await response.text();
        const doc = new DOMParser().parseFromString(html, 'text/html');
        return entriesFromDocument(doc, page);
    }

    function ensureIndex() {
        if (state.index.length) return Promise.resolve(state.index);
        if (state.indexPromise) return state.indexPromise;

        state.indexPromise = loadBuiltIndex()
            .catch(async () => {
                const cached = readCache();
                if (cached?.length) return cached.map(normalizeIndexEntry);
                if (location.protocol === 'file:') return [];
                const results = await Promise.allSettled(PAGES.map(loadPage));
                const entries = results.flatMap(result => result.status === 'fulfilled' ? result.value : []);
                if (entries.length && results.every(result => result.status === 'fulfilled')) writeCache(entries, FALLBACK_INDEX_VERSION);
                return entries;
            })
            .then(entries => {
                state.index = entries;
                return state.index;
            })
            .finally(() => {
                state.indexPromise = null;
            });
        return state.indexPromise;
    }

    function currentSection() {
        const reading = document.querySelector('.content-section.exp-reader-section-current');
        if (reading) return reading;
        const sections = Array.from(document.querySelectorAll('.main-content .content-section:not(.notes-empty-state)'));
        return sections.find(section => section.getBoundingClientRect().bottom > innerHeight * 0.25) || sections.at(-1);
    }

    function createPanel() {
        const existing = document.getElementById('searchResultsPanel');
        if (existing) existing.remove();

        const panel = document.createElement('div');
        panel.id = 'searchResultsPanel';
        panel.className = 'search-results-panel hidden site-search-panel';
        panel.setAttribute('role', 'region');
        panel.setAttribute('aria-label', 'Результаты поиска');
        const section = currentSection();
        state.scope = home ? 'all' : (section ? 'section' : 'page');
        const scopes = [];
        if (section) scopes.push(['section', 'Этот раздел']);
        if (!home && (!section || document.querySelectorAll('.main-content .content-section:not(.notes-empty-state)').length > 1)) scopes.push(['page', 'Эта страница']);
        scopes.push(['all', 'Весь сайт']);
        panel.innerHTML = `
            <div class="search-results-head">
                <strong class="site-search-count">Поиск по конспектам</strong>
                <button type="button" class="search-results-close" aria-label="Закрыть">×</button>
            </div>
            <div class="site-search-scope" role="group" aria-label="Область поиска">
                ${scopes.map(([id, label]) => `<button type="button" class="${id === state.scope ? 'active' : ''}" data-search-scope="${id}" aria-pressed="${id === state.scope}">${label}</button>`).join('')}
            </div>
            <div class="search-results-list" id="siteSearchOptions" role="listbox" aria-label="Найденные темы"></div>
            <button type="button" class="search-results-more" hidden>Показать ещё</button>`;

        const box = state.input.closest('.search-box');
        const readerDialog = box?.closest('.reader-search-dialog');
        if (readerDialog) readerDialog.append(panel);
        else (box?.parentElement || state.input.parentElement).insertBefore(panel, box?.nextSibling || state.input.nextSibling);
        state.panel = panel;
        state.list = panel.querySelector('.search-results-list');
        state.count = panel.querySelector('.site-search-count');
        state.more = panel.querySelector('.search-results-more');
        state.more.addEventListener('click', () => {
            const firstNew = state.results.length;
            state.results = state.matches.slice(0, firstNew + 36);
            render(tokensFor(state.query));
            state.input.focus({ preventScroll: true });
            select(firstNew, true);
        });

        panel.querySelector('.search-results-close').addEventListener('click', close);
        panel.querySelectorAll('[data-search-scope]').forEach(button => {
            button.addEventListener('click', () => {
                setScope(button.dataset.searchScope);
                run(state.input.value);
            });
        });
    }

    function setScope(scope) {
        state.panel.querySelectorAll('[data-search-scope]').forEach(button => {
            const active = button.dataset.searchScope === scope;
            if (active) state.scope = scope;
            button.classList.toggle('active', active);
            button.setAttribute('aria-pressed', String(active));
        });
    }

    function resetScope() {
        if (!state.panel) return;
        const scope = home ? 'all' : currentSection() ? 'section' : 'page';
        if (state.scope === scope) return;
        setScope(scope);
        if (state.input.value.trim()) run(state.input.value, 36, false);
    }

    function show() {
        state.panel?.classList.remove('hidden');
        state.input?.setAttribute('aria-expanded', 'true');
    }

    function close() {
        if (restoredEntry) {
            restoredEntry = false;
            if (history.state?.searchReturn?.url === location.href) {
                const next = { ...history.state };
                delete next.searchReturn;
                history.replaceState(next, '');
            }
        }
        state.request++;
        clearTimeout(state.debounce);
        state.panel?.classList.add('hidden');
        state.input?.setAttribute('aria-expanded', 'false');
        state.input?.removeAttribute('aria-activedescendant');
        state.results = [];
        state.matches = [];
        state.selected = -1;
    }

    function tokensFor(query) {
        return normalize(plainText(query)).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    }

    function blocksFor(entry) {
        if (blockCache.has(entry)) return blockCache.get(entry);
        const blocks = [];
        for (const range of entry.blocks || []) {
            if (!Array.isArray(range)) continue;
            const [start, end, kind] = range;
            if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end > entry.source.length) continue;
            const source = entry.source.slice(start, end);
            const text = plainText(source);
            blocks.push({ kind, source, text, normalizedText: normalize(text) });
        }
        blockCache.set(entry, blocks);
        return blocks;
    }

    function oneEdit(a, b) {
        if (a === b || Math.abs(a.length - b.length) > 1) return false;
        let i = 0;
        while (i < a.length && a[i] === b[i]) i++;
        if (a.length !== b.length) {
            const [short, long] = a.length < b.length ? [a, b] : [b, a];
            return short.slice(i) === long.slice(i + 1);
        }
        return a.slice(i + 1) === b.slice(i + 1) ||
            (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
    }

    function suggestedQuery(entries, tokens) {
        if (tokens.length > 8) return '';
        for (const entry of entries) {
            const words = entry.title.match(/[\p{L}]+/gu) || [];
            // Many terms (e.g. «Диффузия») are defined only in the body.
            for (const block of blocksFor(entry)) {
                if (block.kind !== 'definition') continue;
                const headword = block.text.slice(0, 60).split(/[—–:]/, 1)[0];
                words.push(...(headword.match(/[а-яё]+/giu) || []));
            }
            for (let i = 0; i < tokens.length; i++) {
                if (tokens[i].length < 4 || entry.normalizedTitle.includes(tokens[i])) continue;
                const word = words.find(word => oneEdit(tokens[i], normalize(word)));
                if (!word) continue;
                const corrected = tokens.slice(); corrected[i] = word;
                if (matchedWords(entry.normalizedText, wordQuery(corrected.map(normalize)))) return corrected.join(' ');
            }
        }
        return '';
    }

    function rankText(entry, query) {
        const words = matchedWords(entry.normalizedText, query);
        if (!words) return null;
        let score = currentPath === entry.page ? 4 : 0;
        const title = entry.normalizedTitle.replace(/^\d+(?:\.\d+)*\.?\s+/, '');
        if (title.split(/[.:]\s+/).includes(query.phrase)) score += 40;
        for (const { word: token, abbreviation, forms, exact } of query.terms) {
            if (abbreviation?.test(title)) score += 85 + (title.includes('основные положения') ? 25 : 0);
            if (title === token) score += 120;
            else if (title.startsWith(token)) score += 72;
            else if (exact ? exact.test(title) : title.includes(token)) score += 44;
            else if (forms?.test(title)) score += 36;
            else score += 4;
            const first = entry.normalizedText.indexOf(token);
            if (first >= 0) score += Math.max(0, 12 - first / 250);
        }
        const hit = bestBlock(blocksFor(entry), query);
        if (!hit) return { entry: { ...entry, matchedWords: words }, score };
        return { entry: { ...entry, ...hit.block, matchedWords: hit.words }, score: score + hit.score };
    }

    function addTex(candidates, tex, display, location) {
        for (const row of formulaRows(tex)) {
            const key = formulaKey(row);
            if (key) candidates.push({ key, text: row, tex: true, display, location });
        }
    }

    function sourceFormulas(candidates, source, node) {
        let start = 0;
        const parts = mathParts(source);
        for (const [index, part] of parts.entries()) {
            const end = start + part.text.length;
            if (part.tex !== undefined) {
                addTex(candidates, part.tex, part.display, node ? { node, start, end } : { parts, index });
            } else {
                for (const match of writtenFormulas(part.text)) {
                    const text = match[0], from = start + match.index;
                    candidates.push({ key: formulaKey(text), text, tex: false,
                        location: node && { node, start: from, end: from + text.length } });
                }
            }
            start = end;
        }
    }

    function formulasInEntry(entry) {
        if (!formulaCache.has(entry)) {
            const candidates = [];
            sourceFormulas(candidates, entry.source);
            formulaCache.set(entry, candidates);
        }
        return formulaCache.get(entry);
    }

    function bestFormula(candidates, query) {
        let best = null;
        for (const formula of candidates) {
            const similarity = formulaScore(formula.key, query);
            if (!similarity) continue;
            const score = similarity + (formula.display ? 2 : 0) + (formula.text.includes('\\boxed{') ? 3 : 0);
            if (!best || score > best.score) best = { formula, score };
        }
        return best;
    }

    function formulaPreview(tex) {
        return '<span data-search-tex="' + encodeURIComponent(tex) + '">' + escapeHtml(plainText(tex)) + '</span>';
    }

    // Keep nearby words and inline equations together, stopping at a display equation.
    // TeX is always included as a whole; only the surrounding prose may be shortened.
    function formulaContext(entry, before, available) {
        const { parts, index } = entry.formula.location;
        const step = before ? -1 : 1;
        let html = '';
        for (let i = index + step; i >= 0 && i < parts.length && available > 0; i += step) {
            const part = parts[i];
            if (part.display) break;
            let label = part.tex === undefined ? part.text : plainText(part.tex);
            if (i === 0 && part.tex === undefined && label.startsWith(entry.title)) label = label.slice(entry.title.length).trimStart();
            let fragment;
            if (label.length <= available) {
                fragment = part.tex === undefined ? escapeHtml(label) : formulaPreview(part.tex);
            } else if (part.tex !== undefined) break;
            else {
                const edge = before ? label.slice(-available).replace(/^\S*\s/, '') : label.slice(0, available).replace(/\s\S*$/, '');
                fragment = before ? '…' + escapeHtml(edge.trimStart()) : escapeHtml(edge.trimEnd()) + '…';
            }
            html = before ? fragment + html : html + fragment;
            available -= label.length;
        }
        return html;
    }

    function snippetFor(entry, tokens, rich = false) {
        if (entry.matchedWords) tokens = entry.matchedWords;
        if (entry.formula) {
            const formula = entry.formula;
            if (!rich) return plainText(formula.text);
            if (!formula.tex) return escapeHtml(formula.text);
            const primary = formulaPreview(formula.text);
            if (formula.display) return primary;
            return formulaContext(entry, true, 44)
                + '<mark class="search-result-term">' + primary + '</mark>'
                + formulaContext(entry, false, 84);
        }
        const beginsWithTitle = entry.normalizedText.startsWith(entry.normalizedTitle);
        const body = beginsWithTitle ? entry.text.slice(entry.title.length).trimStart() : entry.text;
        const lower = beginsWithTitle ? entry.normalizedText.slice(entry.normalizedTitle.length).trimStart() : entry.normalizedText;
        let position = lower.indexOf(tokens.join(' '));
        if (position < 0) tokens.forEach(token => {
            const found = lower.indexOf(token);
            if (found >= 0 && (position < 0 || found < position)) position = found;
        });
        if (position < 0) position = 0;
        const start = Math.max(0, position - 72);
        const end = Math.min(body.length, position + 170);
        if (rich) {
            const source = entry.source || entry.text;
            const offset = beginsWithTitle ? entry.text.length - body.length : 0;
            const parts = mathParts(source);
            if (parts.some(part => part.tex !== undefined)) {
                let cursor = 0, html = '';
                for (const part of parts) {
                    const label = part.tex === undefined ? part.text : plainText(part.tex);
                    const next = cursor + label.length;
                    if (next > start + offset && cursor < end + offset) {
                        html += part.tex === undefined
                            ? highlight(label.slice(Math.max(0, start + offset - cursor), end + offset - cursor), tokens)
                            : formulaPreview(part.tex);
                    }
                    cursor = next;
                    if (cursor >= end + offset) break;
                }
                return (start ? '…' : '') + html + (end < body.length ? '…' : '');
            }
            return highlight(snippetFor(entry, tokens), tokens);
        }
        return `${start ? '…' : ''}${body.slice(start, end).trim()}${end < body.length ? '…' : ''}`;
    }

    function escapeHtml(value) {
        return String(value || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function tokenPattern(token) {
        return [...token].map(ch => {
                if (ch === 'е') return '[её]';
                if (/\d/.test(ch)) return '[' + ch + '₀₁₂₃₄₅₆₇₈₉'[ch] + '⁰¹²³⁴⁵⁶⁷⁸⁹'[ch] + ']';
                return ch;
        }).join('');
    }
    function highlight(value, tokens) {
        const pattern = tokens.slice().sort((a, b) => b.length - a.length).map(tokenPattern).join('|');
        if (!pattern) return escapeHtml(value);
        return value.split(new RegExp(`(${pattern})`, 'giu')).map((part, index) =>
            index % 2 ? '<mark class="search-result-term">' + escapeHtml(part) + '</mark>' : escapeHtml(part)).join('');
    }

    function render(tokens) {
        state.more.hidden = state.matches.length <= state.results.length;
        if (!state.results.length) {
            state.count.textContent = 'Ничего не найдено';
            state.list.innerHTML = '<div class="site-search-empty">Попробуйте более короткий запрос или другое написание.</div>';
            if (state.suggestion) {
                const choice = document.createElement('button');
                choice.type = 'button'; choice.className = 'search-result-item';
                choice.textContent = 'Искать «' + state.suggestion + '»';
                choice.onclick = () => {
                    state.input.value = state.suggestion;
                    state.input.focus(); run(state.input.value);
                };
                state.list.replaceChildren(choice);
            }
            return;
        }

        const total = state.matches.length;
        state.count.textContent = total > state.results.length
            ? `Первые ${state.results.length} из ${total}` : `${total} ${resultWord(total)}`;
        state.list.innerHTML = state.results.map((entry, index) => `
            <a href="${escapeHtml(resultUrl(entry))}" class="search-result-item" role="option" tabindex="-1" id="siteSearchOption${index}" aria-selected="false" data-search-index="${index}">
                <span class="search-result-meta">
                    <strong>${highlight(entry.title, tokens)}</strong>
                    <small>${escapeHtml(entry.subject)}</small>
                </span>
                <span class="${entry.formula ? 'search-result-formula' : 'search-result-snippet'}">${snippetFor(entry, tokens, true)}</span>
            </a>`).join('');

        const equations = [...state.list.querySelectorAll('[data-search-tex]')];
        if (equations.length) loadMath().then(engine => {
            if (!engine) return;
            for (const node of equations) {
                if (!node.isConnected) continue;
                try { engine.render(decodeURIComponent(node.dataset.searchTex), node, {
                    trust: false, throwOnError: true,
                    macros: typeof KATEX_OPTIONS === 'undefined' ? {} : { ...KATEX_OPTIONS.macros }
                }); } catch (_) { /* Keep the readable text fallback. */ }
            }
        });
        state.list.querySelectorAll('[data-search-index]').forEach(button => {
            const result = state.results[Number(button.dataset.searchIndex)];
            button.addEventListener('click', event => {
                if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                openResult(result);
            });
            button.addEventListener('mouseenter', () => select(Number(button.dataset.searchIndex), false));
        });
    }

    function resultWord(count) {
        const mod100 = count % 100;
        const mod10 = count % 10;
        if (mod100 >= 11 && mod100 <= 14) return 'результатов';
        if (mod10 === 1) return 'результат';
        if (mod10 >= 2 && mod10 <= 4) return 'результата';
        return 'результатов';
    }

    async function run(query, limit = 36, measure = true) {
        searchMeasurement = null;
        state.query = String(query || '').trim();
        const formula = formulaQuery(state.query);
        const tokens = tokensFor(state.query);
        if (!formula && (!tokens.length || state.query.length < 2)) {
            state.results = [];
            close();
            return;
        }

        show();
        const request = ++state.request;
        let entries;
        if (state.scope === 'all') {
            if (!state.index.length) {
                state.more.hidden = true;
                state.count.textContent = 'Загружаем поиск…';
                state.list.replaceChildren();
            }
            entries = await ensureIndex();
            if (request !== state.request) return;
            if (!entries.length) {
                if (measure) measureResults(request, formula, 'error');
                state.count.textContent = 'Поиск по сайту недоступен';
                state.list.innerHTML = '<button type="button" class="search-result-item">Повторить поиск</button>';
                state.list.firstElementChild.onclick = () => run(state.query);
                return;
            }
        } else {
            const root = state.scope === 'section' ? currentSection() || document : document;
            if (!localCache.has(root)) localCache.set(root, entriesFromDocument(root, { path: pagePath(location.pathname), label: document.querySelector('.page-header h1')?.textContent || document.title }));
            entries = localCache.get(root);
        }
        const words = wordQuery(formula ? tokensFor(formula.words) : tokens);
        const ranked = entries
            .map(entry => {
                if (!formula) return rankText(entry, words);
                const context = words.terms.length ? rankText(entry, words)?.score ?? -1 : 0;
                const match = context < 0 ? null : bestFormula(formulasInEntry(entry), formula);
                return match ? { entry: { ...entry, formula: match.formula }, score: match.score + Math.min(context / 15, 5) } : null;
            })
            .filter(item => item && item.score >= 0)
            .sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title, 'ru'));
        const seenContexts = new Set();
        const distinct = ranked.filter(item => {
            const context = normalize(snippetFor(item.entry, tokens))
                .replace(item.entry.normalizedTitle, '')
                .slice(0, 135);
            const key = `${item.entry.page}:${item.entry.normalizedTitle}:${context}`;
            if (seenContexts.has(key)) return false;
            seenContexts.add(key);
            return true;
        });
        state.matches = distinct.map(item => item.entry);
        state.suggestion = distinct.length || formula ? '' : suggestedQuery(entries, tokens);
        state.results = state.matches.slice(0, limit);
        state.selected = -1;
        render(tokens);
        if (measure) measureResults(request, formula, distinct.length ? 'hit' : 'empty');
    }

    function select(index, scroll) {
        if (!state.results.length) return;
        state.selected = (index + state.results.length) % state.results.length;
        state.list.querySelectorAll('.search-result-item').forEach((item, itemIndex) => {
            const active = itemIndex === state.selected;
            item.classList.toggle('active', active);
            item.setAttribute('aria-selected', String(active));
            if (active) state.input.setAttribute('aria-activedescendant', item.id);
            if (active && scroll) item.scrollIntoView({ block: 'nearest' });
        });
    }

    function resultUrl(entry) {
        const url = new URL(entry.page, location.href);
        url.searchParams.set('find', state.query);
        url.hash = entry.id;
        return url.href;
    }

    function passageWalker(root, diagrams = false) {
        return document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, node => {
            if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
            if (node.matches('button,script,style,template,.katex-html,.note-filter-empty,[data-print-exclude]') || (!diagrams && node.matches('svg'))) return NodeFilter.FILTER_REJECT;
            return NodeFilter.FILTER_SKIP;
        });
    }

    function findFormulaPassage(root, query) {
        const candidates = [];
        const walker = passageWalker(root, true);
        for (let node; (node = walker.nextNode());) {
            const math = node.parentElement.closest('.katex,mjx-container');
            if (math) {
                if (node.parentElement.matches('annotation[encoding="application/x-tex"]')) {
                    addTex(candidates, node.data, !!math.closest('.katex-display') || math.getAttribute('display') === 'true', { math });
                }
                continue;
            }
            sourceFormulas(candidates, node.data, node);
        }
        const hit = bestFormula(candidates, query)?.formula.location;
        if (!hit) return null;
        const range = document.createRange();
        // A diagram description is accessible text; its visible counterpart is the SVG.
        const graphic = hit.math || hit.node.parentElement.closest('svg title, svg desc')?.closest('svg');
        if (graphic) range.selectNode(graphic);
        else {
            range.setStart(hit.node, hit.start);
            range.setEnd(hit.node, hit.end);
        }
        return { range, el: graphic || hit.node.parentElement, sourceNode: graphic || hit.node };
    }

    // Keep ranges in the original DOM so emphasis, formulas and buttons retain their behavior.
    function findPassage(root, query) {
        const request = wordQuery(tokensFor(query));
        const blocks = Array.from(root.querySelectorAll(blockSelector), el => ({
            el, kind: blockKind(el.classList), normalizedText: normalize(plainText(textFromNode(el).source))
        }));
        const hit = bestBlock(blocks, request);
        if (hit) root = hit.block.el;
        const words = hit?.words || matchedWords(normalize(plainText(textFromNode(root).source)), request);
        const tokens = (words || tokensFor(query)).map(tokenPattern);
        if (!tokens.length) return null;
        const phrase = new RegExp(tokens.join('[\\s\\p{P}]+'), 'iu');
        const terms = tokens.map(token => new RegExp(token, 'iu'));
        const groups = new Map();
        const walker = passageWalker(root);
        for (let node; (node = walker.nextNode());) {
            const math = node.parentElement.closest('.katex');
            if (math && !node.parentElement.closest('annotation')) continue;
            const el = node.parentElement.closest('p,li,td,th,h2,h3,h4,h5,figcaption,summary,div,section,article');
            if (!el || !root.contains(el)) continue;
            if (!groups.has(el)) groups.set(el, { text: '', runs: [] });
            const group = groups.get(el);
            group.runs.push({ node, math, start: group.text.length });
            group.text += math ? plainText(node.data) : node.data;
        }
        let best = null, bestScore = 0;
        for (const group of groups.values()) {
            const full = phrase.exec(group.text);
            const matches = full ? [full] : terms.map(term => term.exec(group.text)).filter(Boolean);
            const score = full ? terms.length + 1 : matches.length;
            if (score <= bestScore) continue;
            const match = matches[0], end = match.index + match[0].length;
            const first = group.runs.findLast(run => run.start <= match.index);
            const last = group.runs.findLast(run => run.start < end);
            const range = document.createRange();
            if (first.math) range.setStartBefore(first.math);
            else range.setStart(first.node, match.index - first.start);
            if (last.math) range.setEndAfter(last.math);
            else range.setEnd(last.node, end - last.start);
            best = { range, el: first.math || first.node.parentElement };
            bestScore = score;
            if (full) break;
        }
        return best;
    }

    let releaseHighlight = () => {};
    function landOn(id, query, incoming = false) {
        const root = document.getElementById(id);
        if (!root) return;
        const options = { source: 'search', scroll: false, updateHash: !incoming, find: query };
        if (!window.experimentalReader?.goToId(id, options) && !incoming) {
            const url = new URL(location.href);
            url.hash = id;
            if (location.protocol !== 'file:') url.searchParams.set('find', query);
            if (url.href !== location.href) history.pushState(null, '', url);
        }
        releaseHighlight();
        const formula = formulaQuery(query);
        let match = formula ? findFormulaPassage(root, formula) : findPassage(root, query);
        const target = match?.el || root;
        for (let el = target; el; el = el.parentElement) if (el.matches('details')) el.open = true;
        window.AlmanionNoteFilter?.revealMatch(target);
        const block = target.closest('p,li,td,th,[data-note-block],.accent-word-card,h3,h4') || target;
        const highlights = window.CSS?.highlights;
        if (match && highlights) highlights.set('note-search-match', new Highlight(match.range));
        block.classList.add('search-target-pulse');
        let frame = 0;
        function align() {
            frame = 0;
            if (formula && match?.sourceNode && !match.sourceNode.isConnected) {
                match = findFormulaPassage(root, formula);
                if (match && highlights) highlights.set('note-search-match', new Highlight(match.range));
            }
            const anchor = match?.el || target;
            if (!anchor.getClientRects().length) return;
            const controls = document.querySelector('.note-reader-controls');
            const offset = (controls?.offsetHeight || 0) + (parseFloat(controls && getComputedStyle(controls).top) || 0) + 20;
            const rect = match?.range.getClientRects()[0] || anchor.getBoundingClientRect();
            if (Math.abs(rect.top - offset) > 2) window.scrollTo({ top: scrollY + rect.top - offset, behavior: 'instant' });
        }
        // Images and rendered formulas above a deep match can change the topic height after landing.
        function schedule() { if (!frame) frame = requestAnimationFrame(align); }
        const observer = new ResizeObserver(schedule);
        observer.observe(root);
        const stop = new AbortController();
        const timer = setTimeout(clear, 3000);
        function clear() {
            clearTimeout(timer);
            stop.abort();
            observer.disconnect();
            cancelAnimationFrame(frame);
            block.classList.remove('search-target-pulse');
            highlights?.delete('note-search-match');
        }
        for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown', 'popstate', 'almanion:topic-visible']) {
            window.addEventListener(event, clear, { capture: true, passive: true, signal: stop.signal });
        }
        // WebKit can apply #topic again *after* load without a resize. Correct
        // only that fragment jump, and stop on the very first reader gesture.
        if (incoming && match) {
            const inset = parseFloat(getComputedStyle(root).scrollMarginTop) || 0;
            window.addEventListener('scroll', () => {
                if (Math.abs(root.getBoundingClientRect().top - inset) <= 2) schedule();
            }, { passive: true, signal: stop.signal });
        }
        document.fonts?.ready.then(() => { if (!stop.signal.aborted) schedule(); });
        releaseHighlight = clear;
        schedule();
    }

    function rememberResults(result) {
        const dialog = state.input.closest('dialog');
        const searchReturn = {
            url: location.href, query: state.query, scope: state.scope, limit: state.results.length,
            readerDialog: dialog?.id === 'readerSearchDialog',
            page: result.page, id: result.id, listTop: state.list.scrollTop,
            panelTop: state.panel.scrollTop, dialogTop: dialog?.scrollTop || 0
        };
        restoredEntry = false;
        history.replaceState({ ...history.state, searchReturn }, '');
    }

    async function restoreResults() {
        const saved = history.state?.searchReturn;
        if (!saved || saved.url !== location.href || restoredEntry) return;
        restoredEntry = true;
        const dialog = document.getElementById('homeSearchDialog');
        if (dialog) {
            if (!dialog.open) dialog.showModal();
            document.getElementById('homeSearchClose').focus({ preventScroll: true });
        } else if (window.innerWidth <= 768) {
            window.openReaderSearch?.(document.querySelector('#expBottomNav [aria-controls="readerSearchDialog"]'), false);
        } else if (document.getElementById('sidebar')?.inert) {
            // History can be restored before the deferred rail styles arrive.
            if (saved.readerDialog) window.openReaderSearch?.(null, false);
            else window.expandSidebar?.(null, false);
        }
        state.input.value = saved.query;
        setScope(saved.scope);
        await run(saved.query, saved.limit, false);
        if (!restoredEntry || state.query !== saved.query || state.scope !== saved.scope) return;
        const index = state.results.findIndex(entry => entry.page === saved.page && entry.id === saved.id);
        if (index >= 0) select(index, false);
        const option = state.list.querySelector('[aria-selected="true"]');
        if (option) option.focus({ preventScroll: true });
        state.list.scrollTop = saved.listTop;
        state.panel.scrollTop = saved.panelTop;
        const activeDialog = state.input.closest('dialog');
        if (activeDialog) activeDialog.scrollTop = saved.dialogTop;
    }

    function openResult(result) {
        if (!result) return;
        searchMeasurement?.(true);
        rememberResults(result);
        const currentPage = pagePath(location.pathname);
        state.input.closest('.reader-search-dialog[open]')?.close();
        close();
        if (result.page !== currentPage) {
            location.href = resultUrl(result);
            return;
        }

        closeMobileMenuIfAvailable();
        const previousUrl = location.href;
        landOn(result.id, state.query);
        // Opening the exact same match is still a visit the reader can return from.
        if (location.href === previousUrl && document.getElementById(result.id)) {
            const next = { ...history.state };
            delete next.searchReturn;
            history.pushState(next, '', previousUrl);
        }
    }

    function closeMobileMenuIfAvailable() {
        if (typeof usesTabletDrawer === 'function' && usesTabletDrawer()) collapseSidebar();
        else if (typeof window.closeMobileMenu === 'function') window.closeMobileMenu();
        else {
            document.querySelector('.sidebar')?.classList.remove('open');
            document.querySelector('.sidebar-overlay')?.classList.remove('active');
        }
    }

    function restoreTarget() {
        const url = new URL(location.href);
        const query = url.searchParams.get('find');
        if (query && url.hash) landOn(decodeURIComponent(url.hash.slice(1)), query, true);
    }

    function init() {
        if (state.initialized || document.body.classList.contains('matcenter-page')) return;
        state.input = document.getElementById('searchInput');
        if (!state.input) return;
        state.initialized = true;
        createPanel();
        state.input.setAttribute('autocomplete', 'off');
        state.input.setAttribute('role', 'combobox');
        state.input.setAttribute('aria-autocomplete', 'list');
        state.input.setAttribute('aria-controls', 'siteSearchOptions');
        state.input.setAttribute('aria-expanded', 'false');

        state.input.addEventListener('input', () => {
            state.request++;
            state.results = [];
            state.more.hidden = true;
            state.input.removeAttribute('aria-activedescendant');
            window.clearTimeout(state.debounce);
            state.debounce = window.setTimeout(() => run(state.input.value), 80);
        });
        state.input.addEventListener('focus', () => {
            if (state.input.value.trim() && state.panel.classList.contains('hidden')) run(state.input.value, 36, false);
        });
        state.input.addEventListener('keydown', event => {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                if (!state.results.length) return;
                event.preventDefault();
                select(state.selected + (event.key === 'ArrowDown' ? 1 : -1), true);
            } else if (event.key === 'Enter' && state.results.length) {
                event.preventDefault();
                openResult(state.results[Math.max(0, state.selected)]);
            } else if (event.key === 'Escape' && !home) {
                if (state.input.closest('.reader-search-dialog')) return;
                event.preventDefault();
                state.input.value = '';
                state.query = '';
                close();
                state.input.focus();
            }
        });
        if (!home) document.addEventListener('click', event => {
            if (state.panel?.classList.contains('hidden')) return;
            if (event.target.closest('.search-box, .site-search-panel')) return;
            close();
        });
        const main = document.querySelector('.main-content');
        if (main) new MutationObserver(() => { localCache = new WeakMap(); })
            .observe(main, { childList: true, characterData: true, subtree: true });
        const dialog = document.getElementById('homeSearchDialog');
        dialog?.addEventListener('close', () => { if (!dialog.open) close(); });
        window.addEventListener('pageshow', event => { if (event.persisted) restoreResults(); });
        window.addEventListener('popstate', () => {
            if (history.state?.searchReturn?.url === location.href) restoreResults();
            else if (restoredEntry) {
                state.input.closest('dialog[open]')?.close();
                close();
            }
        });
        if (history.state?.searchReturn?.url === location.href && performance.getEntriesByType('navigation')[0]?.type === 'back_forward') {
            restoreResults();
            return;
        }
        restoreTarget();
        // The first input event may precede this intent-loaded script.
        if (state.input.value.trim()) run(state.input.value);
    }

    window.AlmanionSearch = { init, close, resetScope };
})();
